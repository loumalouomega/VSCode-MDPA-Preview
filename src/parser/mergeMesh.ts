/**
 * Merges one or more meshes into the current one: appends their nodes and cells
 * with ids offset past the current model's own, adds one SubModelPart per
 * merged-in source, and optionally welds coincident nodes across the seams.
 *
 * Pure module: no vscode / DOM / vtk.js imports so it stays Node-testable, and
 * deliberately **filesystem-free** — it takes already-parsed models, so path →
 * SubModelPart-name derivation stays in `operations.ts`. The inputs are never
 * mutated; a fresh MdpaModel is returned.
 *
 * The offsetting is the same idea `vtkMultiblock.ts`'s `parseVtm` already uses
 * to combine several files into one scene (nodes/entities offset past what came
 * before, fields concatenated by (kind, variable), one SubModelPart per source)
 * — this is that merge exposed as a mesh operation instead of a multiblock-file
 * reader. Welding reuses `mergeNodes.ts` OUTRIGHT rather than reimplementing its
 * tolerance grid: once the node sets are concatenated into one model, "weld
 * coincident nodes across the seam" and "weld coincident nodes" are the same
 * problem.
 *
 * ## Why N sources in one call, and one weld at the end
 *
 * Merging N files as N sequential operations re-offsets from scratch each time
 * and runs N weld passes over a monotonically growing model — `mergeNodes`
 * rebuilds its whole grid hash every call — reporting a sum across passes whose
 * intermediate representative choices are not observable. Welding is transitive
 * over the final coordinate grid, so one pass at the end gives the same result
 * set and one honest number.
 *
 * ## Per-kind id offsets
 *
 * Elements, Conditions and Geometries are offset past their OWN maxima, not one
 * shared maximum. Kratos gives each kind its own id space (every real `.mdpa`
 * already has an `Element 1` beside a `Condition 1`), and a shared offset would
 * re-open, on every merge, the gap the `renumber` operation exists to close.
 */

import {
  EntityBlock,
  EntityKind,
  FieldData,
  MdpaDiagnostic,
  MdpaModel,
  SubModelPart,
} from "./types";
import { checkCompatible } from "./fieldDimensions";
import {
  ConstraintBlock,
  countConstraints,
  definedConstraintIds,
  maxDefinedConstraintId,
  offsetConstraints,
} from "./constraintsParser";
import { PropertySet } from "./propertiesParser";
import { mergeNodes } from "./mergeNodesHost";
import { rebasePaths } from "./subModelPartTree";

export interface MergeMeshParams {
  /** Weld nodes that coincide across the seams (reuses mergeNodes' grid). */
  weld?: boolean;
  tolerance?: number;
  /**
   * Name for the SubModelPart wrapping the merged-in geometry. With several
   * sources this names their shared PARENT, and each source keeps its own
   * child part; without it each source becomes a top-level part of its own.
   */
  name?: string;
}

export interface MergeMeshResult {
  model: MdpaModel;
  addedNodes: number;
  addedCells: number;
  /** Nodes welded away across the seams (0 unless `weld` was set). */
  welded: number;
}

/** One already-parsed mesh to merge in, plus the part name it should land under. */
export interface MergeSource {
  model: MdpaModel;
  /** Usually the source file's stem — the caller owns that derivation. */
  name: string;
}

export interface MergeManyResult extends MergeMeshResult {
  /** The wrapper paths actually created, in source order, after de-duplication. */
  wrapperPaths: string[];
  /** Sources that carried no nodes and no cells. */
  skipped: number;
  /** Both sides' own diagnostics plus everything the merge could not preserve. */
  diagnostics: MdpaDiagnostic[];
}

const ENTITY_KINDS: readonly EntityKind[] = ["Elements", "Conditions", "Geometries"];

/** Ids in an incoming mesh are shifted past the accumulator's own, per space. */
interface IdOffsets {
  node: number;
  Elements: number;
  Conditions: number;
  Geometries: number;
  constraint: number;
}

// --- small typed-array helpers ---------------------------------------------
// Spreading a typed array into a JS array (`Int32Array.from([...a, ...b])`)
// boxes every element; on a million-node mesh that is millions of boxed numbers
// per merge, and an N-ary merge multiplies it.

function concatI32(a: Int32Array, b: Int32Array): Int32Array {
  const out = new Int32Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function concatF32(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function concatF64(a: Float64Array, b: Float64Array): Float64Array {
  const out = new Float64Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/**
 * Fixity flags are per-record and optional, so a concat has to materialize the
 * missing half rather than carry the surviving one at the wrong length — which
 * is what a `{...existing}` spread used to do.
 */
function concatFixed(
  a: Uint8Array | undefined,
  na: number,
  b: Uint8Array | undefined,
  nb: number
): Uint8Array | undefined {
  if (!a && !b) return undefined;
  const out = new Uint8Array(na + nb);
  if (a) out.set(a.subarray(0, na), 0);
  if (b) out.set(b.subarray(0, nb), na);
  return out;
}

function shifted(ids: Int32Array, by: number): Int32Array {
  if (by === 0) return Int32Array.from(ids);
  const out = new Int32Array(ids.length);
  for (let i = 0; i < ids.length; i++) out[i] = ids[i] + by;
  return out;
}

// --- id-space maxima --------------------------------------------------------

function maxId(ids: Int32Array): number {
  let max = 0;
  for (const id of ids) if (id > max) max = id;
  return max;
}

function entityOffsets(blocks: EntityBlock[]): Record<EntityKind, number> {
  const out = { Elements: 0, Conditions: 0, Geometries: 0 } as Record<EntityKind, number>;
  for (const b of blocks) {
    const m = maxId(b.entityIds);
    if (m > out[b.kind]) out[b.kind] = m;
  }
  return out;
}

/**
 * The highest constraint id in play — over the DEFINED constraints as well as
 * the SubModelPart lists.
 *
 * Both are needed: a base file may define constraints that no SubModelPart
 * lists (`test_model_part_io_read.mdpa` does exactly that), and taking only the
 * list maximum would then hand the incoming file a colliding id.
 */
function maxConstraintId(parts: SubModelPart[], blocks?: readonly ConstraintBlock[]): number {
  return Math.max(maxPartConstraintId(parts), maxDefinedConstraintId(blocks));
}

function maxPartConstraintId(parts: SubModelPart[]): number {
  let max = 0;
  for (const p of parts) {
    const m = maxId(p.constraintIds);
    if (m > max) max = m;
    const c = maxPartConstraintId(p.children);
    if (c > max) max = c;
  }
  return max;
}

function countConstraintIds(parts: SubModelPart[]): number {
  let n = 0;
  for (const p of parts) n += p.constraintIds.length + countConstraintIds(p.children);
  return n;
}

// --- part offsetting --------------------------------------------------------

function offsetPart(part: SubModelPart, off: IdOffsets): SubModelPart {
  return {
    ...part,
    nodeIds: shifted(part.nodeIds, off.node),
    elementIds: shifted(part.elementIds, off.Elements),
    conditionIds: shifted(part.conditionIds, off.Conditions),
    geometryIds: shifted(part.geometryIds, off.Geometries),
    constraintIds: shifted(part.constraintIds, off.constraint),
    children: part.children.map((c) => offsetPart(c, off)),
  };
}

/** `MergedMesh`, `MergedMesh_2`, … — never silently a second part of one name. */
function uniquePath(taken: Set<string>, base: string): string {
  if (!taken.has(base)) {
    taken.add(base);
    return base;
  }
  for (let n = 2; ; n++) {
    const candidate = `${base}_${n}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
}

/** Same-kind field names share one selector/writer key, so collisions need a new variable name. */
function uniqueFieldName(fields: FieldData[], kind: FieldData["kind"], base: string): string {
  const taken = new Set(fields.filter((f) => f.kind === kind).map((f) => f.variable));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}_${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function unionIds(parts: SubModelPart[], pick: (p: SubModelPart) => Int32Array): Int32Array {
  const set = new Set<number>();
  for (const p of parts) for (const id of pick(p)) set.add(id);
  return Int32Array.from([...set].sort((a, b) => a - b));
}

function isEmptyModel(m: MdpaModel): boolean {
  return m.nodeCount === 0 && m.blocks.every((b) => b.count === 0);
}

/**
 * Merges global SPECS across a merge: the base keeps its own, each source
 * contributes non-colliding names, and a same-name collision keeps the BASE
 * spec with a diagnostic. Fields use a different policy: compatible
 * same-name data concatenates, while incompatible imported data is renamed. An
 * identical spec (same variable/kind/reduction) merges silently.
 */
function mergeGlobals(
  base: MdpaModel,
  usable: MergeSource[],
  diagnostics: MdpaDiagnostic[]
): MdpaModel["globals"] {
  const out: Record<string, import("./globalReduce").GlobalSpec> = { ...(base.globals ?? {}) };
  let any = Object.keys(out).length > 0;
  for (const s of usable) {
    for (const [name, spec] of Object.entries(s.model.globals ?? {})) {
      const kept = out[name];
      if (!kept) {
        out[name] = spec;
        any = true;
        continue;
      }
      if (
        kept.variable !== spec.variable ||
        kept.kind !== spec.kind ||
        kept.reduction !== spec.reduction
      ) {
        diagnostics.push({
          line: 0,
          message:
            `Global "${name}" from "${s.name}" was skipped: the base mesh already ` +
            `defines it differently (kept the base definition).`,
        });
      }
    }
  }
  return any ? out : undefined;
}

// --- the merge ---------------------------------------------------------------

interface Accumulator {
  nodeIds: Int32Array;
  coords: Float32Array;
  blocks: EntityBlock[];
  fields: FieldData[];
  subModelParts: SubModelPart[];
  constraints: ConstraintBlock[];
  properties: PropertySet[];
  is3D: boolean;
}

/**
 * Highest Properties id in play. Properties are their own id space (like
 * constraints, unlike entities): `block.propertyIds` points into it, and a
 * base file may define sets no block references.
 */
function maxPropertyId(sets: readonly PropertySet[]): number {
  let max = 0;
  for (const s of sets) if (s.id > max) max = s.id;
  return max;
}

/**
 * Merging must be idempotent with respect to the wrapper: a source part
 * already named `<wrapper>.<rest>` (a dotted zone or group from a previous
 * merge round trip, e.g. a region file's `fluid.fluidCells` zone) nests as
 * `<rest>`, not `<wrapper>/<wrapper>.<rest>`. Only the wrapper's own prefix
 * is stripped, once; anything else keeps its name verbatim.
 */
function stripWrapperPrefix(part: SubModelPart, wrapperName: string): SubModelPart {
  const prefix = `${wrapperName}.`;
  if (!part.name.startsWith(prefix) || part.name.length === prefix.length) return part;
  return { ...part, name: part.name.slice(prefix.length) };
}

/** Folds one source into the accumulator; returns the wrapper it created. */
function appendModel(
  acc: Accumulator,
  source: MergeSource,
  wrapperName: string,
  diagnostics: MdpaDiagnostic[]
): SubModelPart {
  const other = source.model;
  const eOff = entityOffsets(acc.blocks);
  const off: IdOffsets = {
    node: maxId(acc.nodeIds),
    Elements: eOff.Elements,
    Conditions: eOff.Conditions,
    Geometries: eOff.Geometries,
    constraint: maxConstraintId(acc.subModelParts, acc.constraints),
  };

  acc.nodeIds = concatI32(acc.nodeIds, shifted(other.nodeIds, off.node));
  acc.coords = concatF32(acc.coords, other.coords);
  acc.is3D = acc.is3D || other.is3D;

  // Properties rebase in their OWN id space (never the entity offsets): an
  // incoming set keeps its id unless the accumulator already holds one, in
  // which case it takes the next fresh id past the maximum. Appended blocks
  // are rewritten through the same map; a `propertyIds` entry the incoming
  // file does not define is left alone to resolve against the base's table.
  const propMap = new Map<number, number>();
  {
    const taken = new Set(acc.properties.map((s) => s.id));
    let propMax = maxPropertyId(acc.properties);
    for (const set of other.properties ?? []) {
      let id = set.id;
      if (taken.has(id)) id = ++propMax;
      else if (id > propMax) propMax = id;
      propMap.set(set.id, id);
      taken.add(id);
      acc.properties.push({ id, variables: set.variables, tables: set.tables });
    }
  }

  for (const b of other.blocks) {
    acc.blocks.push({
      ...b,
      entityIds: shifted(b.entityIds, off[b.kind]),
      connectivity: shifted(b.connectivity, off.node),
      ...(b.propertyIds
        ? { propertyIds: Int32Array.from(b.propertyIds, (p) => propMap.get(p) ?? p) }
        : {}),
    });
  }

  for (const f of other.fields) {
    const by = f.kind === "Nodal" ? off.node : f.kind === "Elemental" ? off.Elements : off.Conditions;
    let incoming: FieldData = { ...f, ids: shifted(f.ids, by) };
    const idx = acc.fields.findIndex((e) => e.kind === f.kind && e.variable === f.variable);
    if (idx < 0) {
      acc.fields.push(incoming);
      continue;
    }
    const existing = acc.fields[idx];
    if (existing.components !== incoming.components) {
      // The field surface and MDPA writer are keyed by (kind, variable), so
      // preserving two differently-shaped arrays under the same key would
      // make one silently replace the other on a write. Rename the incoming
      // field instead of dropping its data.
      const renamed = uniqueFieldName(acc.fields, incoming.kind, incoming.variable);
      diagnostics.push({
        line: 0,
        message:
          `Field "${f.variable}" from "${source.name}" has inconsistent component counts ` +
          `(${existing.components} vs ${incoming.components}); renamed the imported field to "${renamed}".`,
      });
      incoming = { ...incoming, variable: renamed };
      acc.fields.push(incoming);
      continue;
    }
    // Dimensions (former roadmap item 12): two known, different sets cannot share one
    // field name, so preserve the imported rows under a unique name rather than
    // lending either side's units to the other. Known + unknown still merges
    // to UNKNOWN rather than borrowing units from the known side.
    const dimCheck = checkCompatible(existing, incoming);
    if (dimCheck.status === "mismatch") {
      const renamed = uniqueFieldName(acc.fields, incoming.kind, incoming.variable);
      diagnostics.push({
        line: 0,
        message:
          `Field "${f.variable}" from "${source.name}" has different dimensions ` +
          `([${dimCheck.a}] vs [${dimCheck.b}]); renamed the imported field to "${renamed}".`,
      });
      incoming = { ...incoming, variable: renamed };
      acc.fields.push(incoming);
      continue;
    }
    const merged: FieldData = {
      ...existing,
      ids: concatI32(existing.ids, incoming.ids),
      values: concatF64(existing.values, incoming.values),
      fixed: concatFixed(
        existing.fixed,
        existing.ids.length,
        incoming.fixed,
        incoming.ids.length
      ),
    };
    if (!(existing.dimensions && incoming.dimensions)) delete merged.dimensions;
    acc.fields[idx] = merged;
  }

  const byKind = (kind: EntityKind): Int32Array =>
    Int32Array.from(
      other.blocks
        .filter((b) => b.kind === kind)
        .flatMap((b) => Array.from(b.entityIds, (id) => id + off[kind]))
    );

  // Constraints carry over with BOTH shifts applied: their own id continues the
  // accumulator's constraint run, and their master/slave columns follow the
  // nodes they now name. A row that could not be parsed has no located columns,
  // so it cannot be shifted at all — it is kept and reported rather than
  // silently written against the base's node ids.
  const incoming = other.constraints ? offsetConstraints(other.constraints, off.constraint, off.node) : [];
  acc.constraints.push(...incoming);
  const incomingConstraintIds = Int32Array.from(definedConstraintIds(incoming));

  const wrapper: SubModelPart = {
    name: wrapperName,
    path: wrapperName,
    nodeIds: shifted(other.nodeIds, off.node),
    elementIds: byKind("Elements"),
    conditionIds: byKind("Conditions"),
    geometryIds: byKind("Geometries"),
    constraintIds: incomingConstraintIds,
    // rebasePaths is what makes a merged-in `Inlet` addressable as
    // `<wrapper>/Inlet`: SubModelParts are looked up by `path`, so a child that
    // keeps its old top-level path is unreachable from the outline, from
    // findSubModelPart and from every op that targets a part.
    children: other.subModelParts.map((p) => rebasePaths(offsetPart(stripWrapperPrefix(p, wrapperName), off), wrapperName)),
  };

  // Fidelity losses that are real and cannot be repaired here — reported rather
  // than hidden. ModelPartData / Table have no parsed representation (only a
  // line count), so they still cannot cross; Properties now can, since the
  // writer emits them from the model instead of copying the base verbatim.
  const droppedMeta = other.meta.filter((m) => /^(ModelPartData|Table)/i.test(m.label));
  if (droppedMeta.length > 0) {
    diagnostics.push({
      line: 0,
      message:
        `${droppedMeta.length} ModelPartData / Table block(s) from "${source.name}" ` +
        `were not merged — the writer copies the base file's ModelPartData/Table verbatim.`,
    });
  }
  const rebased: string[] = [];
  for (const [from, to] of propMap) if (from !== to) rebased.push(`${from}→${to}`);
  if (rebased.length > 0) {
    const shown = rebased.slice(0, 8).join(", ") + (rebased.length > 8 ? ", …" : "");
    diagnostics.push({
      line: 0,
      message:
        `${rebased.length} Properties set(s) from "${source.name}" were merged with ` +
        `rebased id(s) (${shown}) to avoid colliding with the base mesh's Properties.`,
    });
  }
  const propIds = new Set<number>();
  for (const b of other.blocks) for (const p of b.propertyIds ?? []) {
    if (!propMap.has(p)) propIds.add(p);
  }
  if (propIds.size > 0) {
    const listed = [...propIds].sort((a, b) => a - b);
    const shown = listed.slice(0, 8).join(", ") + (listed.length > 8 ? ", …" : "");
    diagnostics.push({
      line: 0,
      message:
        `Cells merged from "${source.name}" keep property id(s) ${shown}, which now resolve ` +
        `against the base mesh's Properties.`,
    });
  }
  const rawRows = countConstraints(other.constraints).raw;
  if (rawRows > 0) {
    diagnostics.push({
      line: 0,
      message:
        `${rawRows} constraint row(s) from "${source.name}" could not be parsed, so their node ` +
        `ids were not offset and now resolve against the base mesh's nodes.`,
    });
  }
  const listedOnly = other.constraints ? 0 : countConstraintIds(other.subModelParts);
  if (listedOnly > 0) {
    diagnostics.push({
      line: 0,
      message:
        `${listedOnly} SubModelPart constraint id(s) from "${source.name}" were offset, but the ` +
        `file defines no Constraints block for them.`,
    });
  }

  return wrapper;
}

export function mergeManyModelsTs(
  base: MdpaModel,
  sources: MergeSource[],
  params: MergeMeshParams = {}
): MergeManyResult {
  const usable = sources.filter((s) => !isEmptyModel(s.model));
  const skipped = sources.length - usable.length;
  const baseDiagnostics = [...base.diagnostics];

  if (usable.length === 0) {
    return {
      model: base,
      addedNodes: 0,
      addedCells: 0,
      welded: 0,
      wrapperPaths: [],
      skipped,
      diagnostics: baseDiagnostics,
    };
  }

  const diagnostics: MdpaDiagnostic[] = [...baseDiagnostics];
  for (const s of usable) {
    for (const d of s.model.diagnostics) {
      diagnostics.push({ ...d, message: `[${s.name}] ${d.message}` });
    }
  }

  const acc: Accumulator = {
    nodeIds: Int32Array.from(base.nodeIds),
    coords: Float32Array.from(base.coords),
    blocks: [...base.blocks],
    fields: [...base.fields],
    subModelParts: [...base.subModelParts],
    constraints: [...(base.constraints ?? [])],
    properties: [...(base.properties ?? [])],
    is3D: base.is3D,
  };

  // A wrapper must not collide with an existing top-level part (a nested path
  // can never collide with a top-level one, so only those need seeding).
  const taken = new Set(base.subModelParts.map((p) => p.path));
  const grouped = params.name !== undefined && usable.length > 1;
  const groupPath = grouped ? uniquePath(taken, params.name as string) : "";
  const childTaken = grouped ? new Set<string>() : taken;

  const wrappers: SubModelPart[] = [];
  for (const source of usable) {
    // With a single source `name` IS the wrapper's name (that is the binary
    // merge's contract); with several it names their shared parent instead, and
    // each source keeps its own.
    const desired = usable.length === 1 && params.name !== undefined ? params.name : source.name;
    const name = uniquePath(childTaken, desired);
    const wrapper = appendModel(acc, source, name, diagnostics);
    wrappers.push(grouped ? rebasePaths(wrapper, groupPath) : wrapper);
  }

  if (grouped) {
    // Kratos requires a child's entities to be a subset of its parent's, and
    // subModelPartTree.ts maintains that rule rather than validating it — so the
    // group carries the union of its children.
    acc.subModelParts.push({
      name: params.name as string,
      path: groupPath,
      nodeIds: unionIds(wrappers, (p) => p.nodeIds),
      elementIds: unionIds(wrappers, (p) => p.elementIds),
      conditionIds: unionIds(wrappers, (p) => p.conditionIds),
      geometryIds: unionIds(wrappers, (p) => p.geometryIds),
      constraintIds: unionIds(wrappers, (p) => p.constraintIds),
      children: wrappers,
    });
  } else {
    acc.subModelParts.push(...wrappers);
  }

  // One pass over the final coords: always right, and it removes the
  // ±Infinity edge case a fold over each source's own bounds would carry.
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < acc.coords.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = acc.coords[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  if (acc.coords.length === 0) {
    min[0] = min[1] = min[2] = 0;
    max[0] = max[1] = max[2] = 0;
  }

  const merged: MdpaModel = {
    nodeCount: acc.nodeIds.length,
    nodeIds: acc.nodeIds,
    coords: acc.coords,
    blocks: acc.blocks,
    subModelParts: acc.subModelParts,
    meta: base.meta,
    properties: acc.properties.length > 0 ? acc.properties : undefined,
    constraints: acc.constraints.length > 0 ? acc.constraints : undefined,
    // Base specs win on a same-name collision (the field path reports its own
    // collision separately); recompute-on-read keeps every carried spec fresh.
    globals: mergeGlobals(base, usable, diagnostics),
    fields: acc.fields,
    diagnostics,
    is3D: acc.is3D,
    bounds: { min, max },
  };

  const addedNodes = usable.reduce((n, s) => n + s.model.nodeCount, 0);
  const addedCells = usable.reduce(
    (n, s) => n + s.model.blocks.reduce((c, b) => c + b.count, 0),
    0
  );
  const wrapperPaths = wrappers.map((w) => w.path);

  if (!params.weld) {
    return { model: merged, addedNodes, addedCells, welded: 0, wrapperPaths, skipped, diagnostics };
  }

  const { model: welded, merged: weldedCount } = mergeNodes(merged, params.tolerance ?? 1e-6);
  return {
    model: { ...welded, diagnostics },
    addedNodes: addedNodes - weldedCount,
    addedCells,
    welded: weldedCount,
    wrapperPaths,
    skipped,
    diagnostics,
  };
}

export interface MergeMeshKernel {
  /** No-weld multi-mesh merge; the shared wrapper applies the optional weld tail. */
  mergeManyModels(
    base: MdpaModel,
    sources: MergeSource[],
    params: MergeMeshParams
  ): MergeManyResult;
}

function applyMergeWeldTail(
  result: MergeManyResult,
  params: MergeMeshParams
): MergeManyResult {
  if (!params.weld || result.wrapperPaths.length === 0) return result;
  const { model: welded, merged: weldedCount } = mergeNodes(
    result.model,
    params.tolerance ?? 1e-6
  );
  return {
    model: { ...welded, diagnostics: result.diagnostics },
    addedNodes: result.addedNodes - weldedCount,
    addedCells: result.addedCells,
    welded: weldedCount,
    wrapperPaths: result.wrapperPaths,
    skipped: result.skipped,
    diagnostics: result.diagnostics,
  };
}

export function mergeManyModels(
  base: MdpaModel,
  sources: MergeSource[],
  params: MergeMeshParams = {},
  kernel?: MergeMeshKernel
): MergeManyResult {
  if (!kernel) return mergeManyModelsTs(base, sources, params);
  return applyMergeWeldTail(kernel.mergeManyModels(base, sources, params), params);
}

/** Binary merge — the one-source case, kept as its own entry point. */
export function mergeModelsTs(
  base: MdpaModel,
  other: MdpaModel,
  params: MergeMeshParams = {}
): MergeMeshResult {
  const { model, addedNodes, addedCells, welded } = mergeManyModelsTs(
    base,
    [{ model: other, name: params.name ?? "MergedMesh" }],
    params
  );
  return { model, addedNodes, addedCells, welded };
}

export function mergeModels(
  base: MdpaModel,
  other: MdpaModel,
  params: MergeMeshParams = {},
  kernel?: MergeMeshKernel
): MergeMeshResult {
  if (!kernel) return mergeModelsTs(base, other, params);
  const { model, addedNodes, addedCells, welded } = mergeManyModels(
    base,
    [{ model: other, name: params.name ?? "MergedMesh" }],
    params,
    kernel
  );
  return { model, addedNodes, addedCells, welded };
}
