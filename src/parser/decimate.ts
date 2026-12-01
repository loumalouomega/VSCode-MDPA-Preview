/**
 * Surface simplification (quadric-error-metric edge collapse) through meshio++'s
 * `decimate`, as a derived COPY of the surface (see deriveMesh.ts) — never an
 * in-place edit, because decimation is lossy by intent.
 *
 * Pure module (no vscode / DOM). meshio++ is an ORACLE for the geometry and
 * the survivor bookkeeping (`returnMaps: true`), and the result is rebuilt
 * NATIVELY from those maps rather than adopted, so what survives keeps the
 * source's identity:
 *
 * - **cells** — a collapse removes one or two faces and leaves every other face
 *   in place with one corner redirected, so a surviving face IS the source face:
 *   it keeps its entity id, kind, block name and property id, and every
 *   Elemental/Conditional field value it had (never averaged — there is nothing
 *   to average, the cell is the same cell);
 * - **nodes** — `pointMap` sends every SOURCE point to the output point it was
 *   merged into (measured: it is many-to-one and never −1), so an output point
 *   takes the id of the LOWEST source node merged into it, at upstream's placed
 *   position; Nodal fields at a collapsed vertex are upstream's blend of the
 *   endpoints (an approximation for `optimal` placement, exact for
 *   `midpoint`/`endpoint` — upstream's own statement);
 * - **SubModelParts** — element/condition ids narrowed to survivors, node lists
 *   mapped through `pointMap` (deduplicated); constraints are dropped with a
 *   stated warning (the topology changed, like MMG).
 *
 * Scope is upstream's, enforced by name before the wasm runs: a mesh made ONLY
 * of triangles. Volume cells point at Export skin, quads at Simplexify (upstream
 * would triangulate them first, giving no 1:1 cell identity), higher-order at
 * Quadratic → Linear, and lines/points cannot be mixed in (their nodes would
 * dangle after a collapse).
 */

import { EntityBlock, EntityKind, FieldData, MdpaDiagnostic, MdpaModel, SubModelPart } from "./types";
import { modelToMeshio, meshioBlockOrder, sanitizeVariable } from "./meshioConvert";
import { loadMeshio } from "./meshio";
import { expectCount } from "./meshioAdapter";
import { VtkCellType } from "./geometryMap";
import { cellCategory } from "./writers/writerCommon";
import { findSubModelPart, sliceField } from "./subModelPartExtract";
import { carryFieldMeta } from "./fieldDimensions";

export type DecimatePlacement = "optimal" | "midpoint" | "endpoint";
export const DECIMATE_PLACEMENTS: readonly DecimatePlacement[] = ["optimal", "midpoint", "endpoint"];

export interface DecimateParams {
  /** Fraction of the faces to KEEP, in (0, 1]. Exactly one of ratio / targetFaces / maxError. */
  ratio?: number;
  /** Absolute face count to stop at. */
  targetFaces?: number;
  /** Collapse only while the cheapest candidate's quadric error is at most this (squared mesh units). */
  maxError?: number;
  placement?: DecimatePlacement;
  /** Pin boundary vertices (default true): an open patch keeps its outline exactly. */
  preserveBoundary?: boolean;
  /** Pin vertices on creases (default true). */
  preserveFeatures?: boolean;
  /** Dihedral angle in degrees above which a vertex is a feature (default 30). */
  featureAngle?: number;
  /** Stop on a MEASURED deviation: the largest distance the simplified surface may lie from the original (meshio++ >= 20.0.0). */
  maxDeviation?: number;
  /** The share of the original that must lie within maxDeviation (default 1). */
  coverage?: number;
  /** Never keep more than this many faces. */
  maxFaces?: number;
  /** The nodes of this SubModelPart (and its subtree) are never moved or removed. */
  frozenPart?: string;
}

export interface DecimateResult {
  model: MdpaModel;
  facesBefore: number;
  facesAfter: number;
  pointsBefore: number;
  pointsAfter: number;
  /** Fraction of the faces removed. */
  reduction: number;
  /** Largest quadric error of any collapse applied, in squared mesh units; sqrt is a length. */
  maxErrorApplied: number;
  /** As a fraction of the bounding-box diagonal (a scale-free reading of the same length). */
  relativeError: number;
  collapsesRejected: number;
  /** With a deviation bound: the measured deviation, whether the bound was met and the rounds taken. */
  deviation?: number;
  deviationMet?: boolean;
  rounds?: number;
  droppedConstraints: number;
  warnings: string[];
}

export interface DecimateOpParams extends DecimateParams {
  mode?: "surface" | "volume";
}

export function decimateProblem(p: DecimateOpParams): string | undefined {
  if (p.mode !== undefined && p.mode !== "surface" && p.mode !== "volume") {
    return "mode must be surface or volume";
  }
  const given = [p.ratio, p.targetFaces, p.maxError, p.maxDeviation].filter((v) => v !== undefined);
  if (given.length !== 1) return "give exactly one of ratio, targetFaces, maxError or maxDeviation";
  if (p.ratio !== undefined && !(typeof p.ratio === "number" && Number.isFinite(p.ratio) && p.ratio > 0 && p.ratio <= 1)) {
    return "ratio must be in (0, 1]";
  }
  if (p.targetFaces !== undefined && !(typeof p.targetFaces === "number" && Number.isInteger(p.targetFaces) && p.targetFaces >= 1)) {
    return "targetFaces must be a positive integer";
  }
  if (p.maxError !== undefined && !(typeof p.maxError === "number" && Number.isFinite(p.maxError) && p.maxError > 0)) {
    return "maxError must be positive";
  }
  if (p.maxDeviation !== undefined && !(typeof p.maxDeviation === "number" && Number.isFinite(p.maxDeviation) && p.maxDeviation > 0)) {
    return "maxDeviation must be positive";
  }
  if (p.coverage !== undefined && !(typeof p.coverage === "number" && Number.isFinite(p.coverage) && p.coverage > 0 && p.coverage <= 1)) {
    return "coverage must be in (0, 1]";
  }
  if (p.maxFaces !== undefined && !(typeof p.maxFaces === "number" && Number.isInteger(p.maxFaces) && p.maxFaces >= 1)) {
    return "maxFaces must be a positive integer";
  }
  if (p.featureAngle !== undefined && !(typeof p.featureAngle === "number" && Number.isFinite(p.featureAngle) && p.featureAngle >= 0 && p.featureAngle <= 180)) {
    return "featureAngle must be in [0, 180]";
  }
  if (p.placement !== undefined && !DECIMATE_PLACEMENTS.includes(p.placement)) {
    return `placement must be ${DECIMATE_PLACEMENTS.join(", ")}`;
  }
  if (p.mode === "volume" && (p.maxDeviation !== undefined || p.coverage !== undefined || p.maxFaces !== undefined)) {
    return "maxDeviation, coverage and maxFaces apply to surface decimation only";
  }
  return undefined;
}

export function decimateFromMessage(msg: Record<string, unknown>): DecimateOpParams | undefined {
  const out: DecimateOpParams = {};
  if (msg.mode !== undefined && msg.mode !== "") {
    if (msg.mode !== "surface" && msg.mode !== "volume") return undefined;
    out.mode = msg.mode;
  }
  for (const k of ["ratio", "maxError", "maxDeviation", "coverage", "featureAngle"] as const) {
    if (msg[k] === undefined || msg[k] === "") continue;
    const v = Number(msg[k]);
    if (!Number.isFinite(v)) return undefined;
    out[k] = v;
  }
  for (const k of ["targetFaces", "maxFaces"] as const) {
    if (msg[k] === undefined || msg[k] === "") continue;
    const v = Number(msg[k]);
    if (!Number.isInteger(v)) return undefined;
    out[k] = v;
  }
  if (msg.placement !== undefined && msg.placement !== "") {
    if (!DECIMATE_PLACEMENTS.includes(msg.placement as DecimatePlacement)) return undefined;
    out.placement = msg.placement as DecimatePlacement;
  }
  for (const k of ["preserveBoundary", "preserveFeatures"] as const) {
    if (msg[k] !== undefined) out[k] = Boolean(msg[k]);
  }
  if (msg.frozenPart !== undefined && msg.frozenPart !== "") {
    if (typeof msg.frozenPart !== "string") return undefined;
    out.frozenPart = msg.frozenPart;
  }
  return decimateProblem(out) ? undefined : out;
}

/** Refuses anything the volume kernel cannot decimate (linear tetrahedra only), by name, before the wasm runs. */
function volumeScopeProblem(model: MdpaModel): string | undefined {
  const elements = model.blocks.filter((b) => b.kind === "Elements");
  if (elements.length === 0) return "The mesh has no Elements to decimate.";
  const bad = elements.filter((b) => b.vtkCellType !== VtkCellType.TETRA);
  if (bad.length > 0) return `Volume decimation needs linear tetrahedra; ${bad.map((b) => b.name).join(", ")} is not. Run Simplexify (or Quadratic → Linear) first.`;
  return undefined;
}

/** Refuses anything upstream cannot decimate, by name, before the wasm runs. */
function scopeProblem(model: MdpaModel): string | undefined {
  if (model.blocks.length === 0) return "The mesh has no cells to decimate.";
  const volume = model.blocks.filter((b) => cellCategory(b.vtkCellType) === "volume");
  if (volume.length > 0) {
    return "Decimation works on a triangle surface; this mesh has volume cells. Use File ▸ Export skin… to get its boundary surface, Simplexify quads if it has any, then decimate that.";
  }
  const bad = model.blocks.filter((b) => b.vtkCellType !== VtkCellType.TRIANGLE);
  if (bad.length === 0) return undefined;
  const lower = bad.filter((b) => cellCategory(b.vtkCellType) === "line" || cellCategory(b.vtkCellType) === "point");
  if (lower.length > 0) return `Decimation cannot keep line or point cells (${lower.map((b) => b.name).join(", ")}): their nodes would dangle after a collapse. Remove them first.`;
  const quad = bad.filter((b) => b.vtkCellType === VtkCellType.QUAD);
  if (quad.length > 0) return `Decimation needs triangles; ${quad.map((b) => b.name).join(", ")} is quadrilateral. Run Simplexify first.`;
  return `Decimation needs linear triangles; ${bad.map((b) => b.name).join(", ")} is not (higher-order cells: run Quadratic → Linear first).`;
}

function partNodes(part: SubModelPart, into = new Set<number>()): Set<number> {
  for (const id of part.nodeIds) into.add(id);
  for (const c of part.children) partNodes(c, into);
  return into;
}

/**
 * Volume simplification (meshio++ `decimateVolume`, 20.1.0): the same survivor-map rebuild as the surface
 * decimation, over linear tetrahedra. `targetFaces` is read as the target CELL count. Only the Elements go to
 * the kernel (it refuses a mesh with other blocks). Conditions and Geometries are carried across ONLY when the
 * boundary is pinned (the default): no boundary vertex can then move or merge, so every boundary face is still
 * a face of the result with the same node ids; otherwise they are dropped with a stated warning.
 */
export async function decimateVolumeModel(model: MdpaModel, params: DecimateParams, diagnostics: MdpaDiagnostic[] = []): Promise<DecimateResult> {
  if (params.maxDeviation !== undefined || params.coverage !== undefined || params.maxFaces !== undefined) {
    throw new Error("maxDeviation, coverage and maxFaces apply to surface decimation only.");
  }
  return decimateModel(model, params, diagnostics, "volume");
}

export async function decimateModel(
  model: MdpaModel,
  params: DecimateParams,
  diagnostics: MdpaDiagnostic[] = [],
  mode: "surface" | "volume" = "surface"
): Promise<DecimateResult> {
  const volume = mode === "volume";
  const full = model;
  const aside = volume ? model.blocks.filter((b) => b.kind !== "Elements") : [];
  if (volume) model = { ...model, blocks: model.blocks.filter((b) => b.kind === "Elements") };
  const given = [params.ratio, params.targetFaces, params.maxError, params.maxDeviation].filter((v) => v !== undefined);
  if (given.length !== 1) throw new Error("Give exactly one of ratio, targetFaces, maxError or maxDeviation.");
  if (params.ratio !== undefined && !(params.ratio > 0 && params.ratio <= 1)) throw new Error("ratio (the fraction of faces to KEEP) must be in (0, 1].");
  if (params.targetFaces !== undefined && !(Number.isInteger(params.targetFaces) && params.targetFaces >= 1)) throw new Error("targetFaces must be a positive integer.");
  if (params.maxError !== undefined && !(params.maxError > 0 && Number.isFinite(params.maxError))) throw new Error("maxError must be positive.");
  const problem = volume ? volumeScopeProblem(model) : scopeProblem(model);
  if (problem) throw new Error(problem);

  let frozen: number[] | null = null;
  if (params.frozenPart) {
    const part = findSubModelPart(model, params.frozenPart);
    if (!part) throw new Error(`SubModelPart "${params.frozenPart}" (the nodes to freeze) was not found.`);
    const ids = partNodes(part);
    const index = new Map<number, number>();
    for (let i = 0; i < model.nodeCount; i++) index.set(model.nodeIds[i], i);
    frozen = [...ids].map((id) => index.get(id)).filter((i): i is number => i !== undefined);
  }

  const mesh = modelToMeshio(model, diagnostics, { dim: 3 });
  const order = meshioBlockOrder(model);
  if (order.length !== mesh.cells.length) throw new Error("decimate: block correspondence failed; the result was discarded.");
  const m = await loadMeshio();
  const r = volume
    ? { ...m.decimateVolume(mesh, params.ratio ?? -1, params.targetFaces ?? -1, params.maxError ?? -1, params.placement ?? "optimal", params.preserveBoundary ?? true, params.preserveFeatures ?? true, params.featureAngle ?? 30, frozen, true), facesRemoved: 0, deviation: undefined as number | undefined, deviationMet: undefined as boolean | undefined, rounds: undefined as number | undefined }
    : m.decimate(
    mesh,
    params.ratio ?? -1,
    params.targetFaces ?? -1,
    params.maxError ?? -1,
    params.placement ?? "optimal",
    params.preserveBoundary ?? true,
    params.preserveFeatures ?? true,
    params.featureAngle ?? 30,
    frozen,
    true,
    Object.fromEntries(Object.entries({ maxDeviation: params.maxDeviation, coverage: params.coverage, maxFaces: params.maxFaces }).filter(([, v]) => v !== undefined))
  );
  if (!r.pointMap || !r.cellMaps) throw new Error("decimate returned no survivor maps; the result was discarded.");
  const pointMap: Int32Array = r.pointMap;
  const cellMaps: Int32Array[] = r.cellMaps;
  const out = r.mesh;
  expectCount("decimate", "node", pointMap.length, model.nodeCount);
  if (cellMaps.length !== order.length || out.cells.length !== order.length) {
    throw new Error("decimate changed the block structure; the result was discarded.");
  }

  // Output point j takes the id of the LOWEST source node merged into it.
  const outPoints = out.points.length / 3;
  const repIndex = new Int32Array(outPoints).fill(-1);
  for (let i = 0; i < pointMap.length; i++) {
    const j = pointMap[i];
    if (j >= 0 && (repIndex[j] === -1 || model.nodeIds[i] < model.nodeIds[repIndex[j]])) repIndex[j] = i;
  }
  if (repIndex.some((v) => v === -1)) throw new Error("An output point has no source node; the result was discarded.");
  const nodeIds = Int32Array.from(repIndex, (i) => model.nodeIds[i]);
  const coords = new Float32Array(outPoints * 3);
  for (let i = 0; i < coords.length; i++) coords[i] = out.points[i];

  // Blocks: survivors in OUTPUT order, original entity ids / property ids / names kept.
  const keep: Record<EntityKind, Set<number>> = { Elements: new Set(), Conditions: new Set(), Geometries: new Set() };
  const blocks: EntityBlock[] = [];
  let facesBefore = 0;
  let facesAfter = 0;
  for (let bi = 0; bi < order.length; bi++) {
    const src = order[bi];
    facesBefore += src.count;
    const cellMap = cellMaps[bi];
    const outCells = out.cells[bi] as { data: Int32Array; nodesPerCell: number };
    const n = outCells.nodesPerCell > 0 ? Math.floor(outCells.data.length / outCells.nodesPerCell) : 0;
    const entityIds = new Int32Array(n);
    const propertyIds = src.propertyIds ? new Int32Array(n) : undefined;
    const filled = new Uint8Array(n);
    for (let c = 0; c < src.count; c++) {
      const j = cellMap[c];
      if (j < 0) continue;
      entityIds[j] = src.entityIds[c];
      if (propertyIds && src.propertyIds) propertyIds[j] = src.propertyIds[c];
      filled[j] = 1;
      keep[src.kind].add(src.entityIds[c]);
    }
    if (filled.some((v) => v === 0)) throw new Error("A surviving face has no source face; the result was discarded.");
    const connectivity = new Int32Array(n * src.stride);
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < src.stride; k++) connectivity[j * src.stride + k] = nodeIds[outCells.data[j * outCells.nodesPerCell + k]];
    }
    facesAfter += n;
    if (n > 0) blocks.push({ ...src, count: n, entityIds, propertyIds, connectivity });
  }

  const repOfSourceNode = new Map<number, number>();
  for (let i = 0; i < pointMap.length; i++) repOfSourceNode.set(model.nodeIds[i], nodeIds[pointMap[i]]);

  // Volume mode: boundary Conditions/Geometries rode aside. With the boundary pinned no boundary vertex moved or
  // merged, so every one is still a face of the result under the same node ids; otherwise they cannot be kept.
  const asideWarnings: string[] = [];
  if (volume && aside.length > 0) {
    const stable = (params.preserveBoundary ?? true) && aside.every((b) => b.connectivity.every((id) => repOfSourceNode.get(id) === id));
    if (stable) {
      for (const b of aside) {
        blocks.push(b);
        for (const id of b.entityIds) keep[b.kind].add(id);
      }
    } else {
      asideWarnings.push(`${aside.map((b) => b.name).join(", ")} ${aside.length === 1 ? "was" : "were"} dropped: the boundary was not pinned, so its faces no longer match the simplified volume (re-derive them with Export skin).`);
    }
  }

  // Fields. Nodal: upstream's values at the output points (blended at collapsed vertices).
  const fields: FieldData[] = [];
  const dropped: string[] = [];
  for (const f of model.fields) {
    if (f.kind === "Nodal") {
      const raw = out.point_data?.[sanitizeVariable(f.variable)];
      const comps = out.point_data_components?.[sanitizeVariable(f.variable)] ?? 1;
      if (!raw || (raw as ArrayLike<number>).length !== outPoints * comps) {
        dropped.push(`Nodal:${f.variable}`);
        continue;
      }
      const values = Float64Array.from(raw as ArrayLike<number | bigint>, Number);
      fields.push(carryFieldMeta(f, { kind: "Nodal", variable: f.variable, components: comps, ids: Int32Array.from(nodeIds), values }));
    } else {
      const sliced = sliceField(f, keep[f.kind === "Conditional" ? "Conditions" : "Elements"]);
      if (sliced) fields.push(sliced);
    }
  }

  // SubModelParts: node lists follow the merge, entity lists narrow to survivors.
  const mapPart = (p: SubModelPart): SubModelPart => ({
    ...p,
    nodeIds: Int32Array.from(new Set([...p.nodeIds].map((id) => repOfSourceNode.get(id)).filter((v): v is number => v !== undefined))).sort(),
    elementIds: p.elementIds.filter((id) => keep.Elements.has(id)),
    conditionIds: p.conditionIds.filter((id) => keep.Conditions.has(id)),
    geometryIds: p.geometryIds.filter((id) => keep.Geometries.has(id)),
    constraintIds: new Int32Array(0),
    children: p.children.map(mapPart),
  });

  const droppedConstraints = (model.constraints ?? []).reduce((s, b) => s + b.rows.length, 0);
  const warnings: string[] = [...asideWarnings];
  if (droppedConstraints > 0) warnings.push(`${droppedConstraints} constraint row(s) were dropped: decimation changes the topology, so there is nothing to maintain them against.`);
  if (dropped.length > 0) warnings.push(`Dropped field(s) upstream did not return: ${dropped.join(", ")}.`);
  if (facesAfter > (params.targetFaces ?? 0) + 2 && params.targetFaces !== undefined) {
    warnings.push(`Stopped at ${facesAfter} faces, above the target ${params.targetFaces}: pinned boundary and feature vertices left no collapsible edge.`);
  }
  if (r.collapsesRejected > 0) warnings.push(`${r.collapsesRejected} collapse(s) were rejected by the validity guards (link condition, normal flip).`);

  const b = model.bounds;
  const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  const bounds = { min: [Infinity, Infinity, Infinity] as [number, number, number], max: [-Infinity, -Infinity, -Infinity] as [number, number, number] };
  for (let i = 0; i < outPoints; i++) for (let k = 0; k < 3; k++) {
    const v = coords[i * 3 + k];
    if (v < bounds.min[k]) bounds.min[k] = v;
    if (v > bounds.max[k]) bounds.max[k] = v;
  }
  const result: MdpaModel = {
    ...full,
    nodeCount: outPoints,
    nodeIds,
    coords,
    bounds,
    blocks,
    fields,
    subModelParts: model.subModelParts.map(mapPart),
    constraints: undefined,
  };
  const err = Math.sqrt(Math.max(0, r.maxErrorApplied));
  return {
    model: result,
    facesBefore,
    facesAfter,
    pointsBefore: model.nodeCount,
    pointsAfter: outPoints,
    reduction: facesBefore > 0 ? 1 - facesAfter / facesBefore : 0,
    maxErrorApplied: r.maxErrorApplied,
    relativeError: diag > 0 ? err / diag : 0,
    collapsesRejected: r.collapsesRejected,
    deviation: r.deviation,
    deviationMet: r.deviationMet,
    rounds: r.rounds,
    droppedConstraints,
    warnings,
  };
}
