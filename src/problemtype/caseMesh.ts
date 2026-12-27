/**
 * Decides which mesh file the solver reads for a case.
 *
 * A Kratos solve always reads an `.mdpa` file (`input_filename`). When the
 * source mesh already is one, it can be referenced directly — unless the
 * problemtype's mesh-name adaptation renames a block, in which case a
 * `<stem>_case.mdpa` copy is written and the original stays untouched. When
 * the source is anything else (`.vtu`, `.msh`, `.med`, …), there is no `.mdpa`
 * to reference, so the conversion this flow performs anyway becomes the case
 * mesh: `<stem>_case.mdpa` is always written.
 *
 * Pure module: no vscode / DOM / fs imports so it stays Node-testable. Both
 * `PtController.generate` and the MCP `case_generate` tool delegate to
 * `planCaseMesh`, so the two cannot drift apart again.
 */

import { enabledState } from "./enabled";
import { orientBoundaryConditions } from "../parser/orientBoundary";
import { MdpaModel, SubModelPart, SubModelPartDataEntry } from "../parser/types";
import { extractSubModelParts } from "../parser/subModelPartExtract";
import { Assignment, CaseState, ConditionEmitSpec, ConditionSpec, FieldSpec, JsonValue, ProblemtypeRuntime, SplitMeshFileSpec, SplitMeshSmpDataLine } from "./types";
import { meshShapeKey } from "./meshNaming";
import { asStr, fieldDefault, flattenValues, resolveMeshNaming } from "./api";
import { isFieldSourceValue } from "./fieldSource";
import { domainOfLaw, resolveDomainSize } from "./generate";
import { isFieldVisible } from "./layout";
import { adaptMeshNames, BlockRename, MeshAdaptProblem } from "./meshAdapt";
import { addInterfacePointLoads } from "./interfacePointLoad";
import { emitLoadConditions, LoadEmitRequest } from "./emitLoadConditions";
import { discreteEmitRequests, emitDiscreteConditions } from "./emitDiscreteConditions";
import { CONTACT_LAYER_CONDITION, emitContactLayers, type ContactLayerRequest } from "./emitContactLayer";
import { STRUCTURAL_ROTATION_FORMULATIONS } from "./builtins/structural";

/** One physics domain's own mesh file, sliced from the source (coupled problemtypes). */
export interface DomainMesh {
  domainId: string;
  /** The file is `<stem>.mdpa`. */
  stem: string;
  model: MdpaModel;
  renames: BlockRename[];
}

export interface CaseMeshPlan {
  /** The model to generate from (adapted when renames occurred). */
  caseModel: MdpaModel;
  /** Stem the generator uses for `input_filename` (no extension). */
  caseStem: string;
  /** Whether the caller must write `<caseStem>.mdpa` before generating. */
  shouldWriteMesh: boolean;
  domainSize: 2 | 3;
  renames: BlockRename[];
  warnings: string[];
  /**
   * For a problemtype with domains: one sliced mesh per domain, each written as
   * `<stem>.mdpa`. The solver reads these (never `caseModel`), so
   * `shouldWriteMesh` is false and `caseStem` stays the source stem.
   */
  domainMeshes: DomainMesh[];
  /**
   * For a problemtype with `splitMeshFiles` (DEM, roadmap item 69): one sliced
   * mesh per declared file, written as `<stem><tag>.mdpa` beside the case
   * documents. The solver reads these (never a single case mesh), so
   * `shouldWriteMesh` is false and `caseStem` stays the source stem — the
   * split files are named from it.
   */
  splitMeshes: DomainMesh[];
}

/**
 * Runs load-condition emission (point, moment and moving loads) over `model`:
 * every assignment whose condition declares `emit` synthesizes the Kratos
 * conditions into a sibling part. `values` are the flattened case values the
 * formulation field is read from; `prefix` labels the warnings per domain.
 */
function emitLoads(
  model: MdpaModel,
  decl: { conditions: { id: string; emit?: ConditionEmitSpec }[] },
  values: Record<string, JsonValue>,
  assignments: { smpPath: string; conditionId: string }[],
  domainSize: 2 | 3,
  prefix = ""
): { model: MdpaModel; warnings: string[] } {
  const requests: LoadEmitRequest[] = [];
  for (const a of assignments) {
    if (decl.conditions.some((c) => c.id === a.conditionId && c.emit !== undefined)) {
      requests.push({ smpPath: a.smpPath, conditionId: a.conditionId });
    }
  }
  if (requests.length === 0) return { model, warnings: [] };
  const emitOf = (id: string) => decl.conditions.find((c) => c.id === id)?.emit;
  const applied = emitLoadConditions(model, requests, {
    domainSize,
    emitOf,
    formulationOf: (id: string) => {
      const field = emitOf(id)?.formulationField;
      return field ? asStr(values[field], "") : "";
    },
  });
  return {
    model: applied.model,
    warnings: applied.warnings.map((w) => (prefix ? `${prefix}: ${w}` : w)),
  };
}

/** Applies `decl.caseMeshNegate` to the case mesh; returns the same model when no rule applies. */
function negateCaseFields(
  model: MdpaModel,
  decl: ProblemtypeRuntime["decl"],
  values: Record<string, JsonValue>
): { model: MdpaModel; warnings: string[] } {
  const rules = (decl.caseMeshNegate ?? []).filter((r) => !r.when || isFieldVisible({ visibleWhen: r.when } as FieldSpec, values));
  if (rules.length === 0) return { model, warnings: [] };
  const warnings: string[] = [];
  let changed = false;
  const fields = model.fields.map((f) => {
    if (f.kind !== "Nodal" || f.components !== 1 || !rules.some((r) => r.variable === f.variable)) return f;
    changed = true;
    warnings.push(`The case mesh carries ${f.variable} with its sign flipped, the convention the solver reads; the source mesh is unchanged.`);
    return { ...f, values: f.values.map((x) => -x) };
  });
  return { model: changed ? { ...model, fields } : model, warnings };
}

/**
 * Throws the Generate refusal for blocks the resolved naming cannot name, one
 * bullet per block, so preflight reports each as its own error finding.
 */
function refuseMesh(problems: MeshAdaptProblem[], domain?: string): void {
  if (problems.length === 0) return;
  const bullets = problems.map((p) => (domain ? `Domain "${domain}": ${p.message}` : p.message));
  throw new Error(
    `The mesh cannot be adapted to the selected formulation, so no case files were written:\n- ${bullets.join("\n- ")}`
  );
}

/** Spells one resolved SMP-data value the way the DEM reader expects it. */
function formatSmpDataValue(raw: JsonValue): { value: string } | { problem: string } {
  if (typeof raw === "boolean") return { value: raw ? "1" : "0" };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { problem: `value ${String(raw)} is not finite` };
    return { value: String(raw) };
  }
  if (typeof raw === "string") return { value: raw };
  if (Array.isArray(raw)) {
    const items: string[] = [];
    for (const v of raw) {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        return { problem: `vector item ${JSON.stringify(v)} is not a finite number` };
      }
      items.push(String(v));
    }
    return { value: `[${items.length}] (${items.join(", ")})` };
  }
  return { problem: `value ${JSON.stringify(raw)} cannot be written as SubModelPartData` };
}

/**
 * Resolves one stamped SMP-data row for one part assignment: the assignment's
 * field value (falling back to the field's declared default), else the
 * literal `value` / `valueByDim`; `"$partName"` resolves to the part's leaf
 * name. Refusals name the reason; the caller names the part and the key.
 */
function resolveSmpDataLine(
  line: SplitMeshSmpDataLine,
  assignment: Assignment,
  condById: Map<string, ConditionSpec>,
  domainSize: 2 | 3,
  partLeaf: string
): { value: string } | { problem: string } {
  let raw: JsonValue | undefined;
  if (line.field !== undefined) {
    const spec = condById.get(assignment.conditionId)?.fields.find((f) => f.id === line.field);
    const fromField =
      assignment.values[line.field] !== undefined
        ? assignment.values[line.field]
        : spec
          ? fieldDefault(spec)
          : undefined;
    raw = fromField ?? line.valueByDim?.[domainSize] ?? line.value;
  } else {
    raw = line.valueByDim?.[domainSize] ?? line.value;
  }
  if (raw === undefined) return { problem: "no value (no field value, default or literal)" };
  if (raw === "$partName") return { value: partLeaf };
  if (line.format === "basename" && typeof raw === "string") {
    const segments = raw.split(/[\\/]/);
    return { value: segments[segments.length - 1] ?? raw };
  }
  return formatSmpDataValue(raw);
}

/**
 * Stamps the spec's `smpData` rows onto the slice's parts from each part's own
 * assignment (ancestors without an assignment keep whatever data they had,
 * usually none). Resolution problems are collected, not thrown, so one
 * message names each bad row.
 */
function stampSmpData(
  parts: SubModelPart[],
  byPath: Map<string, Assignment>,
  condById: Map<string, ConditionSpec>,
  spec: SplitMeshFileSpec,
  domainSize: 2 | 3,
  problems: string[]
): SubModelPart[] {
  if (!spec.smpData || spec.smpData.length === 0) return parts;
  const walk = (part: SubModelPart): SubModelPart => {
    const assignment = byPath.get(part.path);
    let data = part.data;
    if (assignment) {
      const leaf = part.path.split("/").pop() ?? part.path;
      const fieldValue = (fieldId: string): JsonValue | undefined => {
        if (assignment.values[fieldId] !== undefined) return assignment.values[fieldId];
        const specField = condById.get(assignment.conditionId)?.fields.find((f) => f.id === fieldId);
        return specField ? fieldDefault(specField) : undefined;
      };
      const whenHolds = (line: SplitMeshSmpDataLine): boolean => {
        if (!line.when) return true;
        const v = fieldValue(line.when.field);
        if (line.when.notEmpty) {
          return v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
        }
        return JSON.stringify(v ?? null) === JSON.stringify(line.when.equals ?? null);
      };
      const rows: SubModelPartDataEntry[] = [];
      const emitted = new Set<string>();
      for (const line of spec.smpData!) {
        if (emitted.has(line.key)) continue;
        if (!whenHolds(line)) continue;
        const r = resolveSmpDataLine(line, assignment, condById, domainSize, leaf);
        if ("problem" in r) problems.push(`"${part.path}": SubModelPartData "${line.key}": ${r.problem}.`);
        else {
          rows.push({ key: line.key, value: r.value + (line.suffix ?? "") });
          emitted.add(line.key);
        }
      }
      data = rows;
    }
    return { ...part, ...(data !== undefined ? { data: data.map((d) => ({ ...d })) } : {}), children: part.children.map(walk) };
  };
  return parts.map(walk);
}

/**
 * Adapts one split slice to its solver file (roadmap item 69): renames blocks
 * by the spec's shape tables, optionally flips element blocks to conditions
 * (DEM walls: surface cells become `RigidFace*` conditions, and the
 * SubModelPart lists follow them), optionally derives a Nodal `RADIUS`
 * from the Elemental one the particle seeding wrote, and stamps the spec's
 * `smpData` rows onto each part from its assignment. A shape with no declared
 * name, or a particle without a radius, refuses by name.
 */
function adaptSplitMesh(
  model: MdpaModel,
  spec: SplitMeshFileSpec,
  domainSize: 2 | 3,
  splitCtx: { assignments: Assignment[]; condById: Map<string, ConditionSpec> }
): { model: MdpaModel; renames: BlockRename[] } {
  const problems: string[] = [];
  const renames: BlockRename[] = [];
  const flippedIds = new Set<number>();
  const droppedElementIds = new Set<number>();
  const droppedConditionIds = new Set<number>();
  const drop = (block: import("../parser/types").EntityBlock): null => {
    const into = block.kind === "Elements" ? droppedElementIds : droppedConditionIds;
    for (const id of block.entityIds) into.add(id);
    return null;
  };
  const mapped = model.blocks.map((block) => {
    const shape = meshShapeKey(domainSize, block.stride);
    let kind = block.kind;
    let name = block.name;
    if (spec.flipElementsToConditions && block.kind === "Elements") {
      const target = spec.blockNames?.conditions?.[shape];
      if (target === undefined) {
        if (spec.dropUnnamedBlocks) return drop(block);
        problems.push(`Element block "${block.name}" (${shape}) cannot become a wall condition: no condition name is declared for that shape in the "${spec.label}" file.`);
        return block;
      }
      kind = "Conditions";
      for (const id of block.entityIds) flippedIds.add(id);
      name = target;
    } else if (block.kind === "Elements" && spec.blockNames?.elements) {
      const target = spec.blockNames.elements[shape];
      if (target === undefined) {
        if (spec.dropUnnamedBlocks) return drop(block);
        problems.push(`Element block "${block.name}" (${shape}) has no name in the "${spec.label}" file — only the declared particle elements belong there.`);
        return block;
      }
      name = target;
    } else if (block.kind === "Conditions" && spec.blockNames?.conditions) {
      const target = spec.blockNames.conditions[shape];
      if (target === undefined) {
        if (spec.dropUnnamedBlocks) return drop(block);
        problems.push(`Condition block "${block.name}" (${shape}) has no name in the "${spec.label}" file.`);
        return block;
      }
      name = target;
    }
    if (name !== block.name || kind !== block.kind) {
      renames.push({ kind: kind as BlockRename["kind"], from: block.name, to: name });
    }
    return kind === block.kind && name === block.name ? block : { ...block, kind, name };
  });
  const blocks = mapped.filter((b): b is NonNullable<typeof b> => b !== null);

  let fields = model.fields;
  if (spec.nodalRadiusFromElemental) {
    const nodal = fields.find((f) => f.kind === "Nodal" && f.variable === "RADIUS");
    const elemental = fields.find((f) => f.kind === "Elemental" && f.variable === "RADIUS");
    if (!nodal && !elemental) {
      problems.push(`The "${spec.label}" part carries no RADIUS: seed it with the particle seeding operation or add a NodalData RADIUS block.`);
    } else if (!nodal && elemental) {
      const radiusOf = new Map<number, number>();
      elemental.ids.forEach((id, i) => radiusOf.set(id, elemental.values[i]));
      const ids: number[] = [];
      const values: number[] = [];
      for (const block of blocks) {
        if (block.kind !== "Elements" || block.stride !== 1) continue;
        for (let c = 0; c < block.count; c++) {
          const entityId = block.entityIds[c];
          const radius = radiusOf.get(entityId);
          if (radius === undefined || !(radius > 0)) {
            problems.push(`Particle element ${entityId} has no positive RADIUS.`);
            continue;
          }
          ids.push(block.connectivity[c]);
          values.push(radius);
        }
      }
      if (problems.length === 0) {
        fields = [
          ...fields.filter((f) => f !== elemental),
          {
            kind: "Nodal",
            variable: "RADIUS",
            components: 1,
            numericType: "float",
            ids: Int32Array.from(ids),
            values: Float64Array.from(values),
          },
        ];
      }
    } else if (elemental) {
      fields = fields.filter((f) => f !== elemental);
    }
  }

  if (problems.length > 0) {
    throw new Error(
      `The "${spec.label}" mesh file cannot be written, so no case files were written:\n- ${[...new Set(problems)].join("\n- ")}`
    );
  }

  // Prune to what survived: dropped blocks take their SubModelPart listings
  // and (with dropUnnamedBlocks) their now-orphan nodes with them, so a
  // particles file holds exactly the seeded spheres' nodes.
  const referencedNodes = new Set<number>();
  const keptElementIds = new Set<number>();
  const keptConditionIds = new Set<number>();
  for (const block of blocks) {
    for (const id of block.entityIds) (block.kind === "Elements" ? keptElementIds : keptConditionIds).add(id);
    for (const id of block.connectivity) referencedNodes.add(id);
  }
  if (spec.keepListedNodes) {
    const collectListed = (parts: SubModelPart[]): void => {
      for (const p of parts) {
        for (const id of p.nodeIds) referencedNodes.add(id);
        collectListed(p.children);
      }
    };
    collectListed(model.subModelParts);
  }
  const pruneTree = (part: SubModelPart): SubModelPart => ({
    ...part,
    nodeIds: Int32Array.from([...part.nodeIds].filter((id) => referencedNodes.has(id))),
    elementIds: Int32Array.from(
      [...part.elementIds].filter((id) => !droppedElementIds.has(id) && (!spec.flipElementsToConditions || !flippedIds.has(id))),
    ),
    conditionIds: Int32Array.from(
      [...new Set([...part.conditionIds.filter((id) => !droppedConditionIds.has(id)), ...[...part.elementIds].filter((id) => flippedIds.has(id))])],
    ),
    ...(part.data !== undefined ? { data: part.data.map((d) => ({ ...d })) } : {}),
    children: part.children.map(pruneTree),
  });
  let nodeIds = model.nodeIds;
  let coords = model.coords;
  if (spec.dropUnnamedBlocks && (droppedElementIds.size > 0 || droppedConditionIds.size > 0)) {
    const keepRows: number[] = [];
    for (let i = 0; i < model.nodeCount; i++) {
      if (referencedNodes.has(model.nodeIds[i])) keepRows.push(i);
    }
    nodeIds = Int32Array.from(keepRows.map((i) => model.nodeIds[i]));
    coords = Float32Array.from(keepRows.flatMap((i) => [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]]));
    const filterField = (f: (typeof fields)[number]) => {
      const keep = f.kind === "Nodal" ? referencedNodes : f.kind === "Elemental" ? keptElementIds : keptConditionIds;
      const rows: number[] = [];
      f.ids.forEach((id, i) => {
        if (keep.has(id)) rows.push(i);
      });
      if (rows.length === f.ids.length) return f;
      return {
        ...f,
        ids: Int32Array.from(rows.map((i) => f.ids[i])),
        values: Float64Array.from(rows.flatMap((i) => [...f.values.subarray(i * f.components, (i + 1) * f.components)])),
        ...(f.fixed ? { fixed: Uint8Array.from(rows.map((i) => f.fixed![i])) } : {}),
      };
    };
    fields = fields.map(filterField).filter((f) => f.ids.length > 0);
  }
  const byPath = new Map(splitCtx.assignments.map((a) => [a.smpPath, a]));
  const stamped = stampSmpData(
    model.subModelParts.map(pruneTree),
    byPath,
    splitCtx.condById,
    spec,
    domainSize,
    problems
  );
  if (problems.length > 0) {
    throw new Error(
      `The "${spec.label}" mesh file cannot be written, so no case files were written:\n- ${[...new Set(problems)].join("\n- ")}`
    );
  }
  return {
    model: {
      ...model,
      nodeCount: nodeIds.length,
      nodeIds,
      coords,
      blocks,
      subModelParts: stamped,
      fields,
    },
    renames,
  };
}

/**
 * Plans the case mesh for a source mesh of stem `stem`.
 *
 * `isMdpaSource` selects the policy: an `.mdpa` source is referenced directly
 * when no rename occurred (`shouldWriteMesh: false`), while any other source
 * is always converted (`shouldWriteMesh: true`, `caseStem: "<stem>_case"`).
 * Writing the file itself stays with the caller (it owns fs + the verbatim
 * source text, which only an `.mdpa` source has).
 */
export function planCaseMesh(
  runtime: ProblemtypeRuntime,
  model: MdpaModel,
  state: CaseState,
  stem: string,
  isMdpaSource: boolean
): CaseMeshPlan {
  const scratch: string[] = []; // generateCase re-reports these warnings
  const decl = runtime.decl;
  state = enabledState(state);
  const values = flattenValues(decl, state);
  const domainSize = resolveDomainSize(runtime, model, scratch, values.elementBase);
  const naming = resolveMeshNaming(decl, values, domainSize);
  const adapted = adaptMeshNames(model, naming, domainSize);
  // Generic line adaptation selects the primary beam for every two-node block.
  // Axial braces must keep their truss DOFs in a mixed portal model.
  if (decl.id === "structural" && state.values.problem?.portal) {
    adapted.model.blocks.forEach((block, i) => {
      if (model.blocks[i].name === "TrussLinearElement3D2N") block.name = model.blocks[i].name;
    });
  }
  refuseMesh(adapted.problems);
  const warnings = [...adapted.warnings];
  // Point, moment and moving loads synthesize their Kratos conditions from
  // the assigned parts into sibling parts (the mesh rarely carries them).
  const emitted = emitLoads(adapted.model, decl, values, state.assignments, domainSize);
  warnings.push(...emitted.warnings);
  // Springs, point masses and rigid links synthesize their elements/constraints
  // the same way (roadmap item 95); standalone problemtypes and shared-mesh
  // coupled ones (one case mesh — roadmap item 68), not sliced domains.
  const discreteRequests =
    decl.domains && decl.domains.length > 0 && !decl.sharedMesh ? [] : discreteEmitRequests(decl.conditions, state.assignments);
  const hasSpring = discreteRequests.some((r) => r.conditionId === "spring");
  const discrete = discreteRequests.length
    ? emitDiscreteConditions(emitted.model, discreteRequests, {
        domainSize,
        // SpringDamperElement checks ROTATION DOFs on its nodes even when only
        // translation is configured, so the case must carry them too.
        rotationDofs: STRUCTURAL_ROTATION_FORMULATIONS.has(String(values.elementBase ?? "")) || hasSpring,
        reservedPropertyIds: state.materials.length,
      })
    : { model: emitted.model, warnings: [] as string[] };
  warnings.push(...discrete.warnings);
  // Thermal contact thin layers (roadmap item 109): duplicate the partner's
  // interface nodes and fill the gap with a layer the materials hook then
  // assigns k = t/R. Collected by condition id, values with field defaults.
  const contactCond = decl.conditions.find((c) => c.id === CONTACT_LAYER_CONDITION);
  const contactRequests: ContactLayerRequest[] = [];
  if (contactCond) {
    const fieldDefaultOf = (id: string): JsonValue | undefined => {
      const f = contactCond.fields.find((x) => x.id === id);
      return f ? fieldDefault(f) : undefined;
    };
    for (const a of state.assignments) {
      if (a.conditionId !== CONTACT_LAYER_CONDITION) continue;
      const partner = a.values.partnerPart ?? fieldDefaultOf("partnerPart");
      const thickness = a.values.thickness ?? fieldDefaultOf("thickness");
      const resistance = a.values.resistance ?? fieldDefaultOf("resistance");
      contactRequests.push({
        smpPath: a.smpPath,
        partnerPath: typeof partner === "string" ? partner : "",
        thickness: typeof thickness === "number" ? thickness : Number.NaN,
        resistance: typeof resistance === "number" ? resistance : Number.NaN,
        domainSize,
      });
    }
  }
  const caseModel = contactRequests.length ? emitContactLayers(discrete.model, contactRequests).model : discrete.model;
  if (
    model.subModelParts.length === 0 &&
    (state.assignments.length > 0 || state.materials.length > 0)
  ) {
    warnings.push(
      "The mesh declares no SubModelParts, so the assigned conditions and materials have " +
        "nothing to attach to — the solver will see an unloaded model."
    );
  }
  if (decl.domains && decl.domains.length > 0 && !decl.sharedMesh) {
    // Slice the source into one mesh per domain by the SubModelParts assigned
    // there (its conditions' and its materials'), keeping the original paths so
    // a path assigned in the source still addresses the same part in the slice.
    const domainMeshes: DomainMesh[] = [];
    for (const d of decl.domains) {
      const own = state.assignments.filter((a) => d.conditionIds.includes(a.conditionId));
      const paths = [
        ...own.map((a) => a.smpPath),
        ...state.materials.filter((m) => domainOfLaw(decl, m.lawId)?.id === d.id).map((m) => m.smpPath),
      ];
      const slice = extractSubModelParts(model, paths, { keepTree: true });
      if (!slice) {
        warnings.push(`Domain "${d.label}": none of its assigned SubModelParts exist in the mesh, so its mesh file is empty.`);
      }
      const base = slice ?? { ...model, nodeCount: 0, nodeIds: new Int32Array(0), coords: new Float32Array(0), blocks: [], subModelParts: [], fields: [] };
      const naming = resolveMeshNaming({ ...decl, meshNaming: d.meshNaming ?? decl.meshNaming }, values, domainSize);
      const renamed = adaptMeshNames(base, naming, domainSize);
      refuseMesh(renamed.problems, d.label);
      warnings.push(...renamed.warnings.map((w) => `${d.label}: ${w}`));
      let domainModel = renamed.model;
      // The domain's own point, moment and moving loads, before the mapped
      // interface load tops the same sibling up (see interfacePointLoad.ts).
      const loads = emitLoads(domainModel, decl, values, own, domainSize, d.label);
      domainModel = loads.model;
      warnings.push(...loads.warnings);
      if (d.pointLoadInterface) {
        // The coupling's mapped POINT_LOAD is assembled by one-node point
        // conditions in a sibling of the interface part (see interfacePointLoad.ts).
        const paths = state.assignments
          .filter((a) => a.conditionId === d.pointLoadInterface!.conditionId)
          .map((a) => a.smpPath);
        const applied = addInterfacePointLoads(domainModel, paths, domainSize);
        domainModel = applied.model;
        warnings.push(...applied.warnings.map((w) => `${d.label}: ${w}`));
      }
      domainMeshes.push({ domainId: d.id, stem: `${stem}_${d.mdpaSuffix}`, model: domainModel, renames: renamed.renames });
    }
    return {
      caseModel: model,
      caseStem: stem,
      shouldWriteMesh: false,
      domainSize,
      renames: domainMeshes.flatMap((m) => m.renames),
      warnings,
      domainMeshes,
      splitMeshes: [],
    };
  }
  if (decl.splitMeshFiles && decl.splitMeshFiles.length > 0) {
    // Roadmap item 69 (DEM): the solver reads several files named from the
    // case stem, one slice per declared tag. A tag whose conditions have no
    // assignment is skipped — the solver treats a missing file as absent
    // input, so an all-particles case writes no walls file.
    const splitMeshes: DomainMesh[] = [];
    for (const spec of decl.splitMeshFiles) {
      const own = state.assignments.filter((a) => spec.conditionIds.includes(a.conditionId));
      if (own.length === 0) continue;
      const paths = own.map((a) => a.smpPath);
      const slice = extractSubModelParts(caseModel, paths, { keepTree: true });
      if (!slice) {
        warnings.push(`"${spec.label}": none of its assigned SubModelParts exist in the mesh, so its mesh file is empty.`);
      }
      const base = slice ?? { ...model, nodeCount: 0, nodeIds: new Int32Array(0), coords: new Float32Array(0), blocks: [], subModelParts: [], fields: [] };
      const adaptedSlice = adaptSplitMesh(base, spec, domainSize, {
        assignments: own,
        condById: new Map(decl.conditions.map((c) => [c.id, c])),
      });
      splitMeshes.push({ domainId: spec.id, stem: `${stem}${spec.tag}`, model: adaptedSlice.model, renames: adaptedSlice.renames });
    }
    return {
      caseModel,
      caseStem: stem,
      shouldWriteMesh: false,
      domainSize,
      renames: [...adapted.renames, ...splitMeshes.flatMap((m) => m.renames)],
      warnings,
      domainMeshes: [],
      splitMeshes,
    };
  }
  // An initial condition sampled from a field is written as NodalData in the
  // case's own input (roadmap item 58), so the user's file is never touched:
  // the copy is forced even for an .mdpa source with no renames.
  const needsFieldCopy = state.assignments.some((a) =>
    Object.values(a.values).some(
      (v) => isFieldSourceValue(v as import("./types").JsonValue) || (Array.isArray(v) && (v as unknown[]).some((c) => isFieldSourceValue(c as import("./types").JsonValue)))
    )
  );
  const negated = negateCaseFields(caseModel, decl, values);
  warnings.push(...negated.warnings);
  const oriented = decl.caseMeshOrientBoundary ? orientBoundaryConditions(negated.model) : { model: negated.model, flipped: 0 };
  if (oriented.flipped) {
    warnings.push(`The case mesh reorders ${oriented.flipped} boundary condition(s) to match their element's edge or face, as the solver requires; the source mesh is unchanged.`);
  }
  const shouldWriteMesh =
    !isMdpaSource || adapted.renames.length > 0 || caseModel !== adapted.model || needsFieldCopy || oriented.model !== caseModel;
  return {
    caseModel: oriented.model,
    caseStem: shouldWriteMesh ? `${stem}_case` : stem,
    shouldWriteMesh,
    domainSize,
    renames: adapted.renames,
    warnings,
    domainMeshes: [],
    splitMeshes: [],
  };
}
