/**
 * Slices a single SubModelPart (and, by default, its whole descendant subtree)
 * out of an `MdpaModel` into a fresh standalone `MdpaModel` that can be handed to
 * the writer layer (`writeMeshFile`) to export the part on its own.
 *
 * Pure module: no vscode / DOM / vtk.js imports so it stays Node-testable.
 *
 * SubModelParts store entity **ids only** — the connectivity lives on
 * `model.blocks`.  So the slice joins the part's id-lists against every block,
 * copies the matching entities, then derives the referenced node set (connectivity
 * closure ∪ the part's own listed nodes) and rebuilds the node arrays.  MDPA
 * connectivity is id-based, so node ids are preserved verbatim — no renumbering.
 */

import {
  EntityBlock,
  EntityKind,
  FieldData,
  MdpaDiagnostic,
  MdpaModel,
  SubModelPart,
} from "./types";
import {
  definedConstraintIds,
  filterConstraintsById,
  filterConstraintsByNode,
  pruneSubModelPartConstraints,
  subModelPartConstraintIds,
} from "./constraintsParser";
import { nodeIndexMap } from "./writers/writerCommon";
import { carryFieldMeta } from "./fieldDimensions";

/** Depth-first lookup of a SubModelPart by its dotted `path`. */
export function findSubModelPart(
  model: MdpaModel,
  path: string
): SubModelPart | undefined {
  const walk = (parts: SubModelPart[]): SubModelPart | undefined => {
    for (const p of parts) {
      if (p.path === path) return p;
      const hit = walk(p.children);
      if (hit) return hit;
    }
    return undefined;
  };
  return walk(model.subModelParts);
}

export interface IdSets {
  elements: Set<number>;
  conditions: Set<number>;
  geometries: Set<number>;
  nodes: Set<number>;
}

/** Recursively unions a part's + descendants' entity/node ids into `sets`. */
export function collectIds(part: SubModelPart, sets: IdSets): void {
  for (const id of part.elementIds) sets.elements.add(id);
  for (const id of part.conditionIds) sets.conditions.add(id);
  for (const id of part.geometryIds) sets.geometries.add(id);
  for (const id of part.nodeIds) sets.nodes.add(id);
  for (const child of part.children) collectIds(child, sets);
}

/**
 * Every node of a SubModelPart's subtree: its listed nodes plus the connectivity
 * closure of its elements/conditions/geometries (Kratos parts may list only
 * elements). Undefined when the path does not exist.
 */
export function subModelPartNodeIds(model: MdpaModel, path: string): Set<number> | undefined {
  const part = findSubModelPart(model, path);
  if (!part) return undefined;
  const sets: IdSets = { elements: new Set(), conditions: new Set(), geometries: new Set(), nodes: new Set() };
  collectIds(part, sets);
  const nodes = sets.nodes;
  for (const block of model.blocks) {
    const keep = setForKind(sets, block.kind);
    if (keep.size === 0) continue;
    for (let c = 0; c < block.count; c++) {
      if (!keep.has(block.entityIds[c])) continue;
      for (let k = 0; k < block.stride; k++) nodes.add(block.connectivity[c * block.stride + k]);
    }
  }
  return nodes;
}

function setForKind(sets: IdSets, kind: EntityKind): Set<number> {
  return kind === "Elements"
    ? sets.elements
    : kind === "Conditions"
      ? sets.conditions
      : sets.geometries;
}

/** Slices `block` down to entities whose id is in `keep`, or undefined if none. */
export function sliceBlock(block: EntityBlock, keep: Set<number>): EntityBlock | undefined {
  const rows: number[] = [];
  for (let i = 0; i < block.count; i++) {
    if (keep.has(block.entityIds[i])) rows.push(i);
  }
  if (rows.length === 0) return undefined;

  const stride = block.stride;
  const entityIds = new Int32Array(rows.length);
  const propertyIds = block.propertyIds ? new Int32Array(rows.length) : undefined;
  const connectivity = new Int32Array(rows.length * stride);
  for (let r = 0; r < rows.length; r++) {
    const src = rows[r];
    entityIds[r] = block.entityIds[src];
    if (propertyIds && block.propertyIds) propertyIds[r] = block.propertyIds[src];
    connectivity.set(
      block.connectivity.subarray(src * stride, src * stride + stride),
      r * stride
    );
  }
  return {
    kind: block.kind,
    name: block.name,
    vtkCellType: block.vtkCellType,
    count: rows.length,
    stride,
    entityIds,
    propertyIds,
    connectivity,
  };
}

/** Slices a FieldData down to records whose id is in `keep`, or undefined. */
/**
 * Rebuilds a field from a list of surviving ROW indices.
 *
 * The `fixed` flags are re-sliced alongside `ids`/`values` — carrying the
 * original-length array next to shortened ones is the invariant every caller
 * has to preserve, so it lives here rather than in each of them.
 */
export function sliceFieldRows(field: FieldData, rows: number[]): FieldData {
  const comps = field.components;
  const ids = new Int32Array(rows.length);
  const values = new Float64Array(rows.length * comps);
  const fixed = field.fixed ? new Uint8Array(rows.length) : undefined;
  for (let r = 0; r < rows.length; r++) {
    const src = rows[r];
    ids[r] = field.ids[src];
    values.set(field.values.subarray(src * comps, src * comps + comps), r * comps);
    if (fixed && field.fixed) fixed[r] = field.fixed[src];
  }
  return carryFieldMeta(field, { kind: field.kind, variable: field.variable, components: comps, ids, values, fixed });
}

export function sliceField(field: FieldData, keep: Set<number>): FieldData | undefined {
  const rows: number[] = [];
  for (let i = 0; i < field.ids.length; i++) {
    if (keep.has(field.ids[i])) rows.push(i);
  }
  return rows.length === 0 ? undefined : sliceFieldRows(field, rows);
}

/** Re-roots `part` so its `path` becomes just its own name (descendants rebased). */
function reroot(part: SubModelPart, parentPath: string): SubModelPart {
  const path = parentPath ? `${parentPath}/${part.name}` : part.name;
  return {
    name: part.name,
    nodeIds: part.nodeIds,
    elementIds: part.elementIds,
    conditionIds: part.conditionIds,
    geometryIds: part.geometryIds,
    constraintIds: part.constraintIds,
    path,
    children: part.children.map((c) => reroot(c, path)),
    ...(part.data !== undefined && part.data.length > 0 ? { data: part.data.map((d) => ({ ...d })) } : {}),
  };
}

/**
 * The source tree restricted to `selected` paths: a selected part keeps its
 * whole subtree, an ancestor of one is kept as a shell, everything else is
 * dropped. Id lists are narrowed to the surviving entities and nodes.
 */
function narrowTree(parts: SubModelPart[], selected: string[], sets: IdSets, nodes: Set<number>): SubModelPart[] {
  const narrow = (p: SubModelPart, inside: boolean): SubModelPart | undefined => {
    const isSelected = inside || selected.includes(p.path);
    const children = p.children
      .map((c) => narrow(c, isSelected))
      .filter((c): c is SubModelPart => c !== undefined);
    const onTheWay = selected.some((q) => q.startsWith(`${p.path}/`));
    if (!isSelected && !onTheWay) return undefined;
    return {
      ...p,
      nodeIds: p.nodeIds.filter((id) => nodes.has(id)),
      elementIds: p.elementIds.filter((id) => sets.elements.has(id)),
      conditionIds: p.conditionIds.filter((id) => sets.conditions.has(id)),
      geometryIds: p.geometryIds.filter((id) => sets.geometries.has(id)),
      children,
    };
  };
  return parts.map((p) => narrow(p, false)).filter((p): p is SubModelPart => p !== undefined);
}

/**
 * Builds a standalone `MdpaModel` containing only the SubModelPart at `path`
 * (including its descendant subtree).  Returns undefined if no such part exists.
 */
export function extractSubModelPart(
  model: MdpaModel,
  path: string
): MdpaModel | undefined {
  return extractSubModelParts(model, [path]);
}

/**
 * Like `extractSubModelPart`, but for the UNION of several SubModelParts (each
 * with its subtree): one standalone model holding all of them, every selected
 * part re-rooted as a top-level part. A path lying inside another selected
 * path's subtree is already included by it and is not repeated; an unknown path
 * is skipped, and `undefined` comes back only when none of them exists. This is
 * how a coupled problemtype slices one mesh into its per-physics meshes.
 */
export function extractSubModelParts(
  model: MdpaModel,
  paths: string[],
  opts: { keepTree?: boolean } = {}
): MdpaModel | undefined {
  const found = [...new Set(paths)]
    .map((p) => findSubModelPart(model, p))
    .filter((p): p is SubModelPart => p !== undefined);
  // Drop a selected part that sits inside another selected part's subtree.
  const selected = found.filter(
    (p) => !found.some((q) => q !== p && p.path.startsWith(`${q.path}/`))
  );
  if (selected.length === 0) return undefined;

  const sets: IdSets = {
    elements: new Set<number>(),
    conditions: new Set<number>(),
    geometries: new Set<number>(),
    nodes: new Set<number>(),
  };
  for (const part of selected) collectIds(part, sets);

  // Slice the geometry blocks.
  const blocks: EntityBlock[] = [];
  for (const block of model.blocks) {
    const kept = sliceBlock(block, setForKind(sets, block.kind));
    if (kept) blocks.push(kept);
  }

  // Node closure: every node referenced by a kept cell, plus the part's own nodes.
  const keptNodes = new Set<number>(sets.nodes);
  for (const block of blocks) {
    for (const id of block.connectivity) keptNodes.add(id);
  }

  const { nodeIds, coords, bounds } = rebuildNodeArrays(model, keptNodes);

  // Slice fields (Nodal → node set, Elemental/Conditional → entity set).
  const fields: FieldData[] = [];
  for (const field of model.fields) {
    const keep =
      field.kind === "Nodal"
        ? keptNodes
        : field.kind === "Elemental"
          ? sets.elements
          : sets.conditions;
    const sliced = sliceField(field, keep);
    if (sliced) fields.push(sliced);
  }

  // Constraints are sliced like everything else, and this closed a real defect:
  // `exportSubModelPart` hands the writer the WHOLE original file as
  // `sourceText`, so while constraints were copied verbatim, extracting one
  // part wrote every `Begin Constraints` block of the parent mesh into a file
  // holding a fraction of its nodes. A constraint comes along only if the
  // extracted subtree claims its id AND every node it names survived; the ids
  // the part listed but can no longer define are pruned so the output never
  // announces a constraint it does not contain.
  const diagnostics: MdpaDiagnostic[] = [];
  let constraints: MdpaModel["constraints"];
  let parts = opts.keepTree
    ? narrowTree(model.subModelParts, selected.map((p) => p.path), sets, keptNodes)
    : selected.map((part) => reroot(part, ""));
  if (model.constraints) {
    const claimed = new Set(subModelPartConstraintIds(parts));
    const byId = filterConstraintsById(model.constraints, (id) => claimed.has(id));
    const narrowed = filterConstraintsByNode(byId, (id) => keptNodes.has(id));
    constraints = narrowed.blocks;
    const keep = new Set(definedConstraintIds(constraints));
    const pruned = pruneSubModelPartConstraints(parts, keep);
    parts = pruned.parts;
    if (pruned.removed > 0) {
      diagnostics.push({
        line: 0,
        message:
          `${pruned.removed} constraint id(s) were dropped from the extracted part: their ` +
          `constraint is not defined in this mesh, or names a node it does not contain.`,
      });
    }
  }

  return {
    nodeCount: nodeIds.length,
    nodeIds,
    coords,
    blocks,
    subModelParts: parts,
    meta: [],
    // Sliced blocks keep their propertyIds (see sliceBlock), so the Properties
    // they point into must come along or every id would dangle.
    properties: model.properties,
    // Specs ride along: recompute-on-read makes them subset-correct for free —
    // a global of the extracted part aggregates the part, not the whole mesh.
    globals: model.globals,
    constraints,
    fields,
    diagnostics,
    is3D: model.is3D,
    bounds,
  };
}

/**
 * Rebuilds a standalone node array from a subset of a model's nodes, in the
 * model's own order and keeping ORIGINAL ids — the shape every model-slicing
 * extraction (SubModelPart, skin) needs, since the point of an extraction is
 * that the surviving geometry is still recognizably the same nodes.
 */
export function rebuildNodeArrays(
  model: MdpaModel,
  keep: Set<number>
): { nodeIds: Int32Array; coords: Float32Array; bounds: MdpaModel["bounds"] } {
  const idx = nodeIndexMap(model);
  const ordered: number[] = [];
  for (let i = 0; i < model.nodeCount; i++) {
    if (keep.has(model.nodeIds[i])) ordered.push(model.nodeIds[i]);
  }
  const nodeIds = Int32Array.from(ordered);
  const coords = new Float32Array(nodeIds.length * 3);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nodeIds.length; i++) {
    const s = idx.get(nodeIds[i])! * 3;
    for (let k = 0; k < 3; k++) {
      const v = model.coords[s + k];
      coords[i * 3 + k] = v;
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  if (nodeIds.length === 0) {
    min[0] = min[1] = min[2] = 0;
    max[0] = max[1] = max[2] = 0;
  }
  return { nodeIds, coords, bounds: { min, max } };
}
