/**
 * The meshio++ 18.1.0 in-place operations: `untangle`, `morph`, `registerRigid`
 * (coordinate-only) and `geodesicDistance`, `laplacianEigenmodes`,
 * `convertCoordinates`, `prepareMetric` (they attach ordinary Nodal fields).
 *
 * Pure module (no vscode / DOM). ORACLES in the smoothMesh.ts sense: the kernel
 * computes something whose shape survives losslessly (moved points, one value
 * per existing node, a 4x4 matrix) and it is applied onto OUR model; meshio++'s
 * returned mesh is never adopted, so node and entity ids, blocks, Properties,
 * SubModelParts and every other field keep their identity.
 *
 * One module for seven small operations: each is a record `{op, ...options}`
 * validated by the `SPECS` table (the parse used by the webview/MCP and the
 * recipe loader is the same code), with its own `apply` below.
 */

import type { FieldData, MdpaDiagnostic, MdpaModel, SubModelPart } from "./types";
import { modelToMeshio, meshioBlockOrder, MeshioMesh } from "./meshioConvert";
import { loadMeshio } from "./meshio";
import { attachNodalField, attachCellField, expectCount } from "./meshioAdapter";
import { meshioDataToNumbers, MeshioDataArray } from "./meshioConvert";

const flat1 = (a: unknown): ArrayLike<number> => (a ? meshioDataToNumbers(a as MeshioDataArray) : new Float64Array(0));
import { findSubModelPart } from "./subModelPartExtract";
import { movedModel, partNodeIds } from "./deform";
import { invertedCells, describeInverted } from "./cellInversionHost";
import { cellCategory } from "./writers/writerCommon";
import { isValidFieldName } from "./fieldManage";
import { runAdoptingOp, describeFidelity } from "./adoptOp";
import { MESHIO_PART_PREFIX } from "./meshioFormats";
import { fvmQuality, fvmStats, FVM_METRICS } from "./surfaceAnalysis";
import { deformFfdModel, deformRbfModel, type FfdParams, type RbfParams } from "./morphCage";

// The first seven are meshio++ 18.1.0; the next six are meshio++ 20.0.0 (scan metrology and surface editing); `computeNormals` is 20.1.0.
export const OPS_181 = ["untangle", "morph", "registerRigid", "geodesicDistance", "laplacianEigenmodes", "convertCoordinates", "prepareMetric", "flipNormals", "removeIslands", "offsetSurface", "autoAlign", "deviation", "deviationRegions", "registerLandmarks", "computeNormals", "denoiseSurface", "smoothField", "subdivideSurface", "deformFfd", "deformRbf", "geodesicVoronoi", "fvmQuality"] as const;
export type Op181Name = (typeof OPS_181)[number];

export const is181Op = (op: unknown): op is Op181Name => (OPS_181 as readonly unknown[]).includes(op);

/** The record of any of the seven: `{op}` plus the options its spec lists (all optional unless required). */
export type Op181Record = { op: Op181Name } & Record<string, unknown>;

type KeyKind = "nums" | "num" | "pos" | "int" | "bool" | "str" | "name" | "nums3" | "strs" | "ids" | "rows6" | "partRows" | { enum: readonly string[] };
interface Spec { keys: Record<string, KeyKind>; required?: string[] }

const SPECS: Record<Op181Name, Spec> = {
  untangle: { keys: { fixBoundary: "bool", frozenPart: "str", rings: "int", smooth: "bool", maxSweeps: "int" } },
  morph: { keys: { variable: "name", fixBoundary: "bool", constrainedPart: "str", stiffening: "num", steps: "int", allowInverted: "bool", tolerance: "pos", maxIterations: "int" }, required: ["variable"] },
  registerRigid: { keys: { path: "str", method: { enum: ["point_to_point", "point_to_plane"] }, maxIterations: "int", tolerance: "pos", maxDistance: "pos", part: "str", autoInit: "bool", symmetricCheck: "bool", symmetricTolerance: "pos", adaptiveTrim: "pos" }, required: ["path"] },
  geodesicDistance: { keys: { sourceNodes: "ids", sourcePart: "str", timeFactor: "pos", tolerance: "pos", maxIterations: "int", output: "name" } },
  laplacianEigenmodes: { keys: { numModes: "int", tolerance: "pos", maxIterations: "int", output: "name" } },
  convertCoordinates: { keys: { system: { enum: ["cylindrical", "spherical"] }, axis: "nums3", origin: "nums3", reference: "nums3", arrays: "strs", inverse: "bool", recordCoordinates: "bool" }, required: ["arrays"] },
  flipNormals: { keys: { part: "str" } },
  removeIslands: { keys: { connectivity: { enum: ["edge", "point"] }, minDiagonal: "pos", minArea: "pos", minCells: "int", relative: "bool", dryRun: "bool" } },
  offsetSurface: { keys: { distance: "num", smoothIterations: "int" }, required: ["distance"] },
  autoAlign: { keys: { angleTolerance: "pos", subdivisions: "int", rotateVectorData: "bool" } },
  deviation: { keys: { path: "str", primitive: { enum: ["plane", "sphere", "cylinder", "cone", "torus"] }, primitiveParams: "nums", tolerance: "pos", bins: "int", maxNormalAngle: "pos", register: "bool", output: "name" } },
  registerLandmarks: { keys: { source: "nums", target: "nums", weights: "nums" }, required: ["source", "target"] },
  deviationRegions: { keys: { tolerance: "pos", field: "name", prefix: "name", minArea: "pos" }, required: ["tolerance"] },
  denoiseSurface: { keys: { method: { enum: ["bilateral_normal"] }, normalIterations: "int", vertexIterations: "int", sigmaSpatial: "pos", sigmaNormal: "pos", fixBoundary: "bool", guardFoldover: "bool" } },
  smoothField: { keys: { variable: "name", length: "pos", tolerance: "pos", maxIterations: "int", output: "name" }, required: ["variable", "length"] },
  subdivideSurface: { keys: { scheme: { enum: ["loop", "catmull_clark"] }, levels: "int", creaseAngle: "pos", preserveBoundary: "bool" } },
  deformFfd: { keys: { grid: "nums3", degrees: "nums3", moves: "rows6", part: "str", onInversion: { enum: ["warn", "refuse"] } }, required: ["moves"] },
  deformRbf: { keys: { controls: "rows6", movedParts: "partRows", fixedParts: "strs", kernel: { enum: ["tps", "wendland_c2"] }, radius: "pos", regularization: "pos", onInversion: { enum: ["warn", "refuse"] } } },
  geodesicVoronoi: { keys: { seeds: "ids", createParts: "bool", output: "name", prefix: "name" }, required: ["seeds"] },
  fvmQuality: { keys: {} },
  computeNormals: { keys: { weight: { enum: ["angle", "area"] }, output: "name" } },
  prepareMetric: { keys: { arrays: "strs", output: "name", targetVertices: "pos", norm: "pos", hmin: "pos", hmax: "pos", gradation: "pos", maxSweeps: "int" }, required: ["arrays"] },
};

const asList = (v: unknown): unknown[] | undefined =>
  Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\s,;]+/).filter(Boolean) : undefined;

/** Rows from an array, or from text split on `;`, `|` or new lines. */
const asRows = (v: unknown): unknown[] | undefined =>
  Array.isArray(v) ? v : typeof v === "string" ? v.split(/[;|\n]+/).map((r) => r.trim()).filter(Boolean) : undefined;

/** Coerces one value by its kind; `undefined` means refused. */
function coerce(kind: KeyKind, v: unknown): unknown {
  if (typeof kind === "object") return typeof v === "string" && kind.enum.includes(v) ? v : undefined;
  switch (kind) {
    case "bool": return typeof v === "boolean" ? v : v === "true" ? true : v === "false" ? false : undefined;
    case "num": { const x = Number(v); return Number.isFinite(x) ? x : undefined; }
    case "pos": { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : undefined; }
    case "int": { const x = Number(v); return Number.isInteger(x) && x >= 0 ? x : undefined; }
    case "str": return typeof v === "string" && v.trim() ? v.trim() : undefined;
    case "name": return typeof v === "string" && isValidFieldName(v.trim()) ? v.trim() : undefined;
    case "nums": { const l = asList(v)?.map(Number); return l && l.length > 0 && l.every(Number.isFinite) ? l : undefined; }
    case "nums3": { const l = asList(v)?.map(Number); return l && l.length === 3 && l.every(Number.isFinite) ? l : undefined; }
    case "strs": { const l = asList(v)?.map(String); return l && l.length > 0 && l.every((s) => isValidFieldName(s)) ? l : undefined; }
    case "rows6": {
      const rows = asRows(v)?.map((r) => asList(r)?.map(Number));
      return rows && rows.length > 0 && rows.every((r) => r !== undefined && r.length === 6 && r.every(Number.isFinite)) ? rows : undefined;
    }
    case "partRows": {
      // `[part, dx, dy, dz]`; in text the path is everything before the last three tokens.
      const rows = asRows(v)?.map((r) => {
        const t = Array.isArray(r) ? r : String(r).trim().split(/[\s,]+/);
        if (t.length < 4) return undefined;
        const d = t.slice(-3).map(Number);
        const path = t.slice(0, -3).join(" ");
        return path && d.every(Number.isFinite) ? [path, ...d] : undefined;
      });
      return rows && rows.length > 0 && rows.every(Boolean) ? rows : undefined;
    }
    case "ids": { const l = asList(v)?.map(Number); return l && l.length > 0 && l.every((x) => Number.isInteger(x) && x > 0) ? l : undefined; }
  }
}

/** Builds a validated record from a raw message / recipe entry, or undefined when any given value is invalid. */
export function parse181(op: Op181Name, msg: Record<string, unknown>): Op181Record | undefined {
  const spec = SPECS[op];
  const rec: Op181Record = { op };
  for (const [key, kind] of Object.entries(spec.keys)) {
    const raw = msg[key];
    if (raw === undefined || raw === null || raw === "") continue;
    const v = coerce(kind, raw);
    if (v === undefined) return undefined;
    rec[key] = v;
  }
  for (const r of spec.required ?? []) if (rec[r] === undefined) return undefined;
  if (op === "geodesicDistance" && rec.sourceNodes === undefined && rec.sourcePart === undefined) return undefined;
  if (op === "registerLandmarks") {
    const a = rec.source as number[], b = rec.target as number[];
    if (a.length % 3 !== 0 || a.length < 9 || a.length !== b.length) return undefined;
    if (rec.weights !== undefined && (rec.weights as number[]).length !== a.length / 3) return undefined;
  }
  if (op === "deformRbf" && rec.controls === undefined && rec.movedParts === undefined) return undefined;
  if (op === "deviation") {
    // Exactly one reference: a file, or a fitted primitive with its ten parameters.
    const hasPrim = rec.primitive !== undefined;
    if ((rec.path !== undefined) === hasPrim) return undefined;
    if (hasPrim && (rec.primitiveParams as number[] | undefined)?.length !== 10) return undefined;
  }
  return rec;
}

export interface Op181Outcome { model: MdpaModel; noop?: boolean; message: string }
const noop = (model: MdpaModel, message: string): Op181Outcome => ({ model, noop: true, message });
const g = (x: number) => (Number.isFinite(x) ? String(+x.toPrecision(4)) : "n/a");

/** A mesh the kernel can take with only what the operation needs on it. */
function bare(model: MdpaModel, diagnostics: MdpaDiagnostic[], pointData: Record<string, { data: ArrayLike<number>; width: number }> = {}): MeshioMesh {
  const mesh = modelToMeshio(model, diagnostics, { dim: 3 });
  mesh.point_data = Object.fromEntries(Object.entries(pointData).map(([k, v]) => [k, Float64Array.from(v.data)])) as unknown as MeshioMesh["point_data"];
  mesh.point_data_components = Object.fromEntries(Object.entries(pointData).filter(([, v]) => v.width > 1).map(([k, v]) => [k, v.width]));
  mesh.cell_data = {};
  mesh.cell_data_components = {};
  mesh.regions = [];
  return mesh;
}

/** True when every surface block is a linear triangle one and there is at least one (lines and points ride along). */
function trianglesOnly(model: MdpaModel): boolean {
  const surf = model.blocks.filter((b) => b.count > 0 && cellCategory(b.vtkCellType) === "surface");
  return surf.length > 0 && surf.every((b) => b.vtkCellType === 5) && !model.blocks.some((b) => b.count > 0 && cellCategory(b.vtkCellType) === "volume");
}

const nodeIndexOf = (model: MdpaModel): Map<number, number> => new Map(Array.from(model.nodeIds, (id, i) => [id, i] as [number, number]));

/** 0-based indices of the nodes of a SubModelPart subtree, or a failure sentence. */
function partIndices(model: MdpaModel, path: string, what: string): number[] | string {
  const part = findSubModelPart(model, path);
  if (!part) return `SubModelPart "${path}" (${what}) was not found.`;
  const idx = nodeIndexOf(model);
  return [...partNodeIds(part)].map((id) => idx.get(id)).filter((i): i is number => i !== undefined);
}

/** A Nodal field's `width`-component rows in nodeIds order (0 where it has no record); `uncovered` counts those. */
function nodalRows(model: MdpaModel, f: FieldData, width: number): { data: Float64Array; uncovered: number } {
  const at = nodeIndexOf(model);
  const data = new Float64Array(model.nodeCount * width);
  let seen = 0;
  for (let r = 0; r < f.ids.length; r++) {
    const i = at.get(f.ids[r]);
    if (i === undefined) continue;
    seen++;
    for (let k = 0; k < Math.min(width, f.components); k++) data[i * width + k] = f.values[r * f.components + k];
  }
  return { data, uncovered: model.nodeCount - seen };
}

/** The kernel carries point regions over unchanged; a part must also list the new nodes of its own cells. */
function closeNodeList(model: MdpaModel, part: SubModelPart): SubModelPart {
  const elements = new Set(part.elementIds);
  const conditions = new Set(part.conditionIds);
  const geometries = new Set(part.geometryIds);
  const nodes = new Set(part.nodeIds);
  for (const b of model.blocks) {
    const members = b.kind === "Elements" ? elements : b.kind === "Conditions" ? conditions : geometries;
    if (members.size === 0) continue;
    for (let c = 0; c < b.count; c++) {
      if (!members.has(b.entityIds[c])) continue;
      for (let k = 0; k < b.stride; k++) nodes.add(b.connectivity[c * b.stride + k]);
    }
  }
  return { ...part, nodeIds: Int32Array.from([...nodes].sort((a, b) => a - b)), children: part.children.map((child) => closeNodeList(model, child)) };
}

/** Fields written by an op: one value per kernel point, NaN a gap. */
function writeNodal(model: MdpaModel, variable: string, width: number, raw: ArrayLike<number | bigint> | undefined): { model: MdpaModel; gaps: number } | undefined {
  if (!raw) return undefined;
  const flat = flat1(raw);
  expectCount(variable, "node", flat.length / width, model.nodeCount);
  const ids: number[] = [];
  const values: number[] = [];
  let gaps = 0;
  for (let i = 0; i < model.nodeCount; i++) {
    let ok = true;
    for (let k = 0; k < width; k++) if (!Number.isFinite(flat[i * width + k])) ok = false;
    if (!ok) { gaps++; continue; }
    ids.push(model.nodeIds[i]);
    for (let k = 0; k < width; k++) values.push(flat[i * width + k]);
  }
  if (ids.length === 0) return undefined;
  return { model: attachNodalField(model, { variable, components: width, ids: Int32Array.from(ids), values: Float64Array.from(values) }).model, gaps };
}

/** Rotates the 3- and 9-component fields of the model by the 3x3 `R` (row-major); reports the widths it cannot rotate. */
function rotateFields(model: MdpaModel, R: number[]): { fields: FieldData[]; rotated: string[]; skipped: string[] } {
  const rotated: string[] = [];
  const skipped: string[] = [];
  const fields = model.fields.map((f) => {
    if (f.components !== 3 && f.components !== 9) {
      if (f.components > 1) skipped.push(f.variable);
      return f;
    }
    const values = Float64Array.from(f.values);
    for (let r = 0; r < f.ids.length; r++) {
      const o = r * f.components;
      if (f.components === 3) {
        const v = [values[o], values[o + 1], values[o + 2]];
        for (let i = 0; i < 3; i++) values[o + i] = R[i * 3] * v[0] + R[i * 3 + 1] * v[1] + R[i * 3 + 2] * v[2];
      } else {
        const A = Array.from(values.subarray(o, o + 9));
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          let s = 0;
          for (let k = 0; k < 3; k++) for (let l = 0; l < 3; l++) s += R[i * 3 + k] * A[k * 3 + l] * R[j * 3 + l];
          values[o + i * 3 + j] = s;
        }
      }
    }
    rotated.push(f.variable);
    return { ...f, values };
  });
  return { fields, rotated, skipped };
}

/** Everything the second mesh of `registerRigid` needs from the caller (a file read stays out of this pure module). */
export interface Op181Deps { loadTarget?: (path: string) => Promise<MdpaModel> }

export async function apply181(model: MdpaModel, rec: Op181Record, deps: Op181Deps = {}, diagnostics: MdpaDiagnostic[] = []): Promise<Op181Outcome> {
  if (model.nodeCount === 0) return noop(model, "The mesh has no nodes.");
  try {
    return await run181(model, rec, deps, diagnostics);
  } catch (err) {
    // The kernel names what it refuses (a mesh with no tetrahedron, an array of the wrong width, …).
    return noop(model, `${rec.op}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function run181(model: MdpaModel, rec: Op181Record, deps: Op181Deps, diagnostics: MdpaDiagnostic[]): Promise<Op181Outcome> {
  const m = await loadMeshio();
  switch (rec.op) {
    case "untangle": {
      const options: Record<string, unknown> = {};
      for (const k of ["fixBoundary", "rings", "smooth", "maxSweeps"]) if (rec[k] !== undefined) options[k] = rec[k];
      if (typeof rec.frozenPart === "string") {
        const idx = partIndices(model, rec.frozenPart, "the nodes to hold fixed");
        if (typeof idx === "string") return noop(model, idx);
        options.frozen = Int32Array.from(idx);
      }
      const r = m.untangle(bare(model, diagnostics), options);
      expectCount("untangle", "node", Math.floor(r.mesh.points.length / 3), model.nodeCount);
      if (r.moves === 0 && r.numInvertedBefore === 0) return noop(model, "No tetrahedron or hexahedron has an inverted corner; nothing was moved.");
      const next = movedModel(model, r.mesh.points);
      const tail = r.numInvertedAfter > 0 ? ` ${r.numInvertedAfter} corner(s) are still inverted (a frozen or boundary node may be what blocks them).` : "";
      return { model: next, message: `Untangled: ${r.numInvertedBefore} → ${r.numInvertedAfter} inverted element(s), worst quality ${g(r.minQualityBefore)} → ${g(r.minQualityAfter)}, ${r.moves} move(s) in ${r.sweeps} sweep(s). Connectivity, ids and fields are unchanged.${tail}` };
    }
    case "deformFfd":
      return deformFfdModel(model, rec as unknown as FfdParams);
    case "deformRbf":
      return deformRbfModel(model, rec as unknown as RbfParams);
    case "morph": {
      const f = model.fields.find((x) => x.kind === "Nodal" && x.variable === rec.variable);
      if (!f) return noop(model, `No nodal field named "${rec.variable}".`);
      if (f.components < 2 || f.components > 3) return noop(model, `"${rec.variable}" has ${f.components} component(s); a displacement needs 2 or 3.`);
      const d = nodalRows(model, f, 3);
      const options: Record<string, unknown> = { array: "morph_d" };
      for (const k of ["fixBoundary", "stiffening", "steps", "allowInverted", "tolerance", "maxIterations"]) if (rec[k] !== undefined) options[k] = rec[k];
      if (typeof rec.constrainedPart === "string") {
        const idx = partIndices(model, rec.constrainedPart, "the nodes that follow the displacement");
        if (typeof idx === "string") return noop(model, idx);
        options.constrained = Int32Array.from(idx);
      }
      const r = m.morph(bare(model, diagnostics, { morph_d: { data: d.data, width: 3 } }), options) as unknown as {
        mesh: MeshioMesh; numConstrained: number; numFree: number; numInverted: number; iterations: number; maxDisplacement: number; converged: boolean;
      };
      expectCount("morph", "node", Math.floor(r.mesh.points.length / 3), model.nodeCount);
      if (r.numConstrained === 0) return noop(model, "No node is constrained, so nothing drives the morph (the boundary is free and no part was named).");
      const next = movedModel(model, r.mesh.points);
      const inv = describeInverted(invertedCells(model, next));
      return { model: next, message: `Morphed: ${r.numConstrained} constrained / ${r.numFree} free node(s), max displacement ${g(r.maxDisplacement)}, ${r.iterations} iteration(s)${r.converged ? "" : " (NOT converged)"}.${d.uncovered > 0 ? ` ${d.uncovered} node(s) without a value in "${rec.variable}" were driven by 0.` : ""}${inv ? ` ${inv}` : ""}` };
    }
    case "registerRigid": {
      if (!deps.loadTarget) return noop(model, "Reading the target mesh needs the file reader, which this runner does not have.");
      let target: MdpaModel;
      try { target = await deps.loadTarget(String(rec.path)); } catch (err) { return noop(model, `Could not read "${rec.path}": ${err instanceof Error ? err.message : String(err)}`); }
      let moving: number[] | undefined;
      if (typeof rec.part === "string") {
        const idx = partIndices(model, rec.part, "the nodes to register");
        if (typeof idx === "string") return noop(model, idx);
        moving = idx;
      }
      const sourcePoints = new Float64Array((moving ?? Array.from({ length: model.nodeCount }, (_, i) => i)).length * 3);
      (moving ?? Array.from({ length: model.nodeCount }, (_, i) => i)).forEach((n, j) => { for (let k = 0; k < 3; k++) sourcePoints[j * 3 + k] = model.coords[n * 3 + k]; });
      const source = { dim: 3, points: sourcePoints, cells: [], point_data: {}, cell_data: {}, field_data: {} } as unknown as MeshioMesh;
      const options: Record<string, unknown> = {};
      for (const k of ["method", "maxIterations", "tolerance", "maxDistance", "symmetricCheck", "symmetricTolerance", "adaptiveTrim"]) if (rec[k] !== undefined) options[k] = rec[k];
      // meshio++ 20.0.0: the best of 24 principal-frame starts instead of the identity.
      if (rec.autoInit === true) options.initial = "auto";
      const r = m.registerRigid(source, modelToMeshio(target, diagnostics, { dim: 3 }), options);
      if (r.numPairs === 0) return noop(model, "No source point found a partner on the target, so there is no transform to apply.");
      const T = r.matrix;
      const coords = new Float32Array(model.coords);
      const moveSet = moving ? new Set(moving) : undefined;
      for (let i = 0; i < model.nodeCount; i++) {
        if (moveSet && !moveSet.has(i)) continue;
        const x = model.coords[i * 3], y = model.coords[i * 3 + 1], z = model.coords[i * 3 + 2];
        for (let a = 0; a < 3; a++) coords[i * 3 + a] = T[a * 4] * x + T[a * 4 + 1] * y + T[a * 4 + 2] * z + T[a * 4 + 3];
      }
      const base = movedModel(model, coords);
      // A rigid motion of the WHOLE mesh turns its vectors and tensors with it; a partial one cannot say which rows to turn.
      let note = "";
      let next = base;
      if (!moving) {
        const rot = rotateFields(base, [T[0], T[1], T[2], T[4], T[5], T[6], T[8], T[9], T[10]]);
        next = { ...base, fields: rot.fields };
        note = (rot.rotated.length ? ` Rotated ${rot.rotated.join(", ")} with the mesh.` : "") + (rot.skipped.length ? ` Not rotated (width is neither 3 nor 9): ${rot.skipped.join(", ")}.` : "");
      } else note = " Vector and tensor fields were left as they are (only part of the mesh moved).";
      return { model: next, message: `Registered rigidly: rms ${g(r.initialRms)} → ${g(r.rms)} over ${r.numPairs} pair(s), ${r.iterations} iteration(s)${r.converged ? "" : " (NOT converged)"}. Matrix ${T.map(g).join(" ")}.${(r.numRejected ?? 0) > 0 ? ` ${r.numRejected} pair(s) rejected by the trim.` : ""}${rec.autoInit === true ? ` Start ${r.chosenCandidate} of ${r.candidateRms?.length ?? 24} principal-frame candidates.` : ""}${r.warnings?.length ? ` ${r.warnings.join(" ")}` : ""}${note}` };
    }
    case "flipNormals": {
      if (!model.blocks.some((b) => b.count > 0 && (cellCategory(b.vtkCellType) === "surface"))) return noop(model, "The mesh has no surface cells (triangles or quadrilaterals) to flip.");
      let region = "";
      if (typeof rec.part === "string") {
        if (!findSubModelPart(model, rec.part)) return noop(model, `SubModelPart "${rec.part}" was not found.`);
        region = `${MESHIO_PART_PREFIX}${rec.part}`;
      }
      const run = await runAdoptingOp(model, diagnostics, "flipNormals", (k, mesh) => k.flipNormals(mesh, region), { recoverBlockNames: true });
      if (!run) return noop(model, "Nothing to flip.");
      if (run.result.numFlipped === 0) return noop(model, "No cell was flipped.");
      return { model: run.model, message: `Flipped the winding of ${run.result.numFlipped} cell(s)${rec.part ? ` of "${rec.part}"` : ""}; no point moved.${describeFidelity(run) ? ` ${describeFidelity(run)}` : ""}` };
    }
    case "removeIslands": {
      const options: Record<string, unknown> = {};
      for (const k of ["connectivity", "minDiagonal", "minArea", "minCells", "relative", "dryRun"]) if (rec[k] !== undefined) options[k] = rec[k];
      if (options.minDiagonal === undefined && options.minArea === undefined && options.minCells === undefined) return noop(model, "Give at least one threshold: minDiagonal, minArea or minCells.");
      const run = await runAdoptingOp(model, diagnostics, "removeIslands", (k, mesh) => k.removeIslands(mesh, options), { recoverBlockNames: true });
      if (!run) return noop(model, "Nothing to remove.");
      const r = run.result;
      if (rec.dryRun === true) return noop(model, `Dry run: ${r.numRemoved} of ${r.numComponents} component(s) would go (${r.numCellsRemoved} cell(s), ${r.numPointsRemoved} point(s)); nothing was changed.`);
      if (r.numRemoved === 0) return noop(model, `No island is below the threshold (${r.numComponents} component(s)).`);
      return { model: run.model, message: `Removed ${r.numRemoved} of ${r.numComponents} component(s): ${r.numCellsRemoved} cell(s), ${r.numPointsRemoved} point(s).${describeFidelity(run) ? ` ${describeFidelity(run)}` : ""}` };
    }
    case "offsetSurface": {
      const options: Record<string, unknown> = {};
      if (rec.smoothIterations !== undefined) options.smoothIterations = rec.smoothIterations;
      const r = m.offsetSurface(bare(model, diagnostics), Number(rec.distance), options);
      expectCount("offsetSurface", "node", Math.floor(r.mesh.points.length / 3), model.nodeCount);
      const next = movedModel(model, r.mesh.points);
      const inv = describeInverted(invertedCells(model, next));
      return { model: next, message: `Offset the surface by ${g(Number(rec.distance))}: largest move ${g(r.maxMove)}${r.numClamped + r.numFolded + r.numNotVisible > 0 ? `; ${r.numClamped} clamped, ${r.numFolded} folded, ${r.numNotVisible} without a visible offset` : ""}. Connectivity, ids and fields are unchanged.${r.warnings.length ? ` ${r.warnings.join(" ")}` : ""}${inv ? ` ${inv}` : ""}` };
    }
    case "autoAlign": {
      const options: Record<string, unknown> = {};
      for (const k of ["angleTolerance", "subdivisions"]) if (rec[k] !== undefined) options[k] = rec[k];
      const r = m.autoAlign(bare(model, diagnostics), options);
      expectCount("autoAlign", "node", Math.floor(r.mesh.points.length / 3), model.nodeCount);
      const base = movedModel(model, r.mesh.points);
      const T = r.matrix;
      let next = base;
      let note = "";
      if (rec.rotateVectorData !== false) {
        const rot = rotateFields(base, [T[0], T[1], T[2], T[4], T[5], T[6], T[8], T[9], T[10]]);
        next = { ...base, fields: rot.fields };
        note = (rot.rotated.length ? ` Rotated ${rot.rotated.join(", ")} with the mesh.` : "") + (rot.skipped.length ? ` Not rotated (width is neither 3 nor 9): ${rot.skipped.join(", ")}.` : "");
      }
      return { model: next, message: `Aligned on its ${r.mode === "face" ? "largest flat face" : "cylinder axis"} (${g(100 * r.share)}% of the surface): matrix ${T.map(g).join(" ")}.${note}${r.warnings.length ? ` ${r.warnings.join(" ")}` : ""}` };
    }
    case "deviation": {
      if (!model.blocks.some((b) => b.count > 0 && cellCategory(b.vtkCellType) === "surface")) return noop(model, "Deviation is measured on a surface mesh; this one has no triangles or quadrilaterals.");
      const options: Record<string, unknown> = {};
      for (const k of ["tolerance", "bins", "maxNormalAngle"]) if (rec[k] !== undefined) options[k] = rec[k];
      if (rec.primitive !== undefined) options.primitive = { type: rec.primitive, params: rec.primitiveParams };
      else {
        if (!deps.loadTarget) return noop(model, "Reading the reference mesh needs the file reader, which this runner does not have.");
        let ref: MdpaModel;
        try { ref = await deps.loadTarget(String(rec.path)); } catch (err) { return noop(model, `Could not read "${rec.path}": ${err instanceof Error ? err.message : String(err)}`); }
        options.reference = modelToMeshio(ref, diagnostics, { dim: 3 });
      }
      if (rec.register === true) return noop(model, "register would move the scan onto the reference; use the Register (rigid ICP) operation first, then measure the deviation.");
      const r = m.deviation(bare(model, diagnostics), options);
      const variable = typeof rec.output === "string" ? rec.output : "DEVIATION";
      const w = writeNodal(model, variable, 1, r.mesh.point_data?.["deviation:distance"] as never);
      if (!w) return noop(model, "No scan point could be measured against the reference.");
      const share = Number.isFinite(r.shareWithin) ? `, ${g(100 * r.shareWithin)}% within ±${g(Number(rec.tolerance))}` : "";
      return { model: w.model, message: `Wrote ${variable} (signed, positive outside the reference): ${r.numMeasured} of ${r.numPoints} point(s) measured, range ${g(r.min)} to ${g(r.max)}, mean ${g(r.mean)}, rms ${g(r.rms)}, sigma ${g(r.sigma)}, 95th percentile ${g(r.percentiles.p95)}${share}. Suggested colour range ±${g(r.suggestedRange)}; ${w.gaps} point(s) are gaps, not zeros.${r.warnings.length ? ` ${r.warnings.join(" ")}` : ""}` };
    }
    case "deviationRegions": {
      const field = typeof rec.field === "string" ? rec.field : "DEVIATION";
      const f = model.fields.find((x) => x.kind === "Nodal" && x.variable === field && x.components === 1);
      if (!f) return noop(model, `No scalar nodal field named "${field}"; run Deviation first.`);
      const rows = nodalRows(model, f, 1);
      const prefix = typeof rec.prefix === "string" ? rec.prefix : "DEV_";
      const options: Record<string, unknown> = { tolerance: rec.tolerance, field: "deviation:distance", prefix: `${MESHIO_PART_PREFIX}${prefix}` };
      if (rec.minArea !== undefined) options.minArea = rec.minArea;
      // Gaps (no value) are NaN for the kernel, never 0.
      const data = rows.data;
      const have = new Set(f.ids);
      model.nodeIds.forEach((id, i) => { if (!have.has(id)) data[i] = NaN; });
      const run = await runAdoptingOp(model, diagnostics, "deviationRegions", (k, mesh) => {
        (mesh.point_data as Record<string, unknown>)["deviation:distance"] = data;
        return k.deviationRegions(mesh, options as { tolerance: number });
      }, { recoverBlockNames: true });
      if (!run) return noop(model, "Nothing to analyse.");
      const r = run.result;
      if (r.regions.length === 0) return noop(model, `No cell lies beyond ±${g(Number(rec.tolerance))}; no region was made.`);
      const top = r.regions.slice(0, 3).map((x) => `${String(x.name).replace(MESHIO_PART_PREFIX, "")} (${g(Number(x.area))} area, extreme ${g(Number(x.extreme))})`).join("; ");
      return { model: run.model, message: `Found ${r.numExcess} excess and ${r.numMissing} missing-material region(s)${r.numDropped > 0 ? `, ${r.numDropped} below the minimum area dropped` : ""}, each a SubModelPart "${prefix}excess_k" / "${prefix}missing_k". Largest: ${top}.${r.warnings.length ? ` ${r.warnings.join(" ")}` : ""}` };
    }
    case "registerLandmarks": {
      const r = m.registerLandmarks(rec.source as number[], rec.target as number[], (rec.weights as number[] | undefined) ?? null);
      const T = r.matrix;
      const coords = new Float32Array(model.coords);
      for (let i = 0; i < model.nodeCount; i++) {
        const x = model.coords[i * 3], y = model.coords[i * 3 + 1], z = model.coords[i * 3 + 2];
        for (let a = 0; a < 3; a++) coords[i * 3 + a] = T[a * 4] * x + T[a * 4 + 1] * y + T[a * 4 + 2] * z + T[a * 4 + 3];
      }
      const base = movedModel(model, coords);
      const rot = rotateFields(base, [T[0], T[1], T[2], T[4], T[5], T[6], T[8], T[9], T[10]]);
      return { model: { ...base, fields: rot.fields }, message: `Registered on ${(rec.source as number[]).length / 3} landmark pair(s): rms ${g(r.rms)}. Matrix ${T.map(g).join(" ")}.${rot.rotated.length ? ` Rotated ${rot.rotated.join(", ")} with the mesh.` : ""}` };
    }
    case "geodesicDistance": {
      const surfaceOnly = trianglesOnly(model);
      if (!surfaceOnly) return noop(model, "Geodesic distance needs a linear triangle surface (use Simplexify / Quadratic → Linear, or export the skin of a solid first).");
      const idx = nodeIndexOf(model);
      const sources = new Set<number>();
      const missing: number[] = [];
      for (const id of (rec.sourceNodes as number[] | undefined) ?? []) { const i = idx.get(id); if (i === undefined) missing.push(id); else sources.add(i); }
      if (typeof rec.sourcePart === "string") {
        const p = partIndices(model, rec.sourcePart, "the source nodes");
        if (typeof p === "string") return noop(model, p);
        p.forEach((i) => sources.add(i));
      }
      if (sources.size === 0) return noop(model, `No source node was found${missing.length ? ` (ids ${missing.slice(0, 5).join(", ")} are not in the mesh)` : ""}.`);
      const options: Record<string, unknown> = {};
      for (const k of ["timeFactor", "tolerance", "maxIterations"]) if (rec[k] !== undefined) options[k] = rec[k];
      const r = m.geodesicDistance(bare(model, diagnostics), Int32Array.from(sources), options);
      const variable = typeof rec.output === "string" ? rec.output : "GEODESIC_DISTANCE";
      const w = writeNodal(model, variable, 1, r.mesh.point_data?.["geodesic:distance"] as never);
      if (!w) return noop(model, "The distance is undefined everywhere (no triangle reaches a source).");
      return { model: w.model, message: `Wrote ${variable}: geodesic distance from ${sources.size} source(s), max ${g(r.maxDistance)}${r.converged ? "" : " (NOT converged)"}.${r.numUnreached > 0 || w.gaps > 0 ? ` ${Math.max(r.numUnreached, w.gaps)} node(s) are unreachable and are gaps, not zeros.` : ""}${missing.length ? ` ${missing.length} source id(s) are not in the mesh.` : ""}` };
    }
    case "geodesicVoronoi": {
      if (!trianglesOnly(model)) return noop(model, "Geodesic regions need a linear triangle surface (use Simplexify, or export the skin of a solid first).");
      const idx = nodeIndexOf(model);
      const ids = rec.seeds as number[];
      const sources = ids.map((id) => idx.get(id));
      if (sources.some((i) => i === undefined)) return noop(model, `Seed node ${ids[sources.indexOf(undefined)]} is not in the mesh.`);
      if (new Set(sources).size < 2) return noop(model, "Give at least two different seed nodes.");
      const mesh = bare(model, diagnostics);
      const r = m.geodesicVoronoi(mesh, { sources: sources as number[], attachCellLabels: true });
      const variable = typeof rec.output === "string" ? rec.output : "GEODESIC_REGION";
      const nearest = flat1((r.mesh.point_data?.["geodesic:nearest_source"] ?? []) as never);
      expectCount("geodesicVoronoi", "node", nearest.length, model.nodeCount);
      const w = writeNodal(model, variable, 1, Float64Array.from(nearest, (v) => (v >= 0 ? Number(v) + 1 : NaN)) as never);
      if (!w) return noop(model, "No node is reachable from a seed.");
      let next = w.model;
      let made = "";
      if (rec.createParts !== false) {
        const prefix = typeof rec.prefix === "string" ? rec.prefix : "Voronoi";
        const taken = new Set(next.subModelParts.map((part) => part.name));
        const labels = (r.mesh.cell_data?.["geodesic:nearest_source"] ?? []) as ArrayLike<number | bigint>[];
        const order = meshioBlockOrder(model);
        const parts = ids.map(() => ({ nodes: new Set<number>(), Elements: [] as number[], Conditions: [] as number[], Geometries: [] as number[] }));
        order.forEach((b, bi) => {
          for (let c = 0; c < b.count; c++) {
            const at = Number(labels[bi]?.[c] ?? -1);
            if (at < 0 || !parts[at]) continue;
            parts[at][b.kind].push(b.entityIds[c]);
            for (let k = 0; k < b.stride; k++) parts[at].nodes.add(b.connectivity[c * b.stride + k]);
          }
        });
        const added: SubModelPart[] = [];
        parts.forEach((part, i) => {
          if (part.nodes.size === 0) return;
          let name = `${prefix}_${i + 1}`;
          for (let k = 2; taken.has(name); k++) name = `${prefix}_${i + 1}_${k}`;
          const sorted = (a: Iterable<number>): Int32Array => Int32Array.from(a).sort();
          added.push({ name, path: name, nodeIds: sorted(part.nodes), elementIds: sorted(part.Elements), conditionIds: sorted(part.Conditions), geometryIds: sorted(part.Geometries), constraintIds: new Int32Array(0), children: [] });
        });
        next = { ...next, subModelParts: [...next.subModelParts, ...added] };
        made = ` and ${added.length} SubModelPart(s) ${added.map((p) => p.name).join(", ")}`;
      }
      const lost = Math.max(r.numUnreached, w.gaps);
      return { model: next, message: `Wrote ${variable} (1 = first seed)${made}: each node belongs to its nearest seed along the surface.${lost > 0 ? ` ${lost} node(s) are unreachable and are gaps.` : ""}` };
    }
    case "fvmQuality": {
      if (!model.blocks.some((b) => b.count > 0 && b.kind === "Elements" && cellCategory(b.vtkCellType) === "volume")) return noop(model, "Finite-volume face quality needs volume Elements.");
      const q = await fvmQuality(model);
      let next = model;
      for (const metric of FVM_METRICS) {
        const keep: number[] = [];
        for (let i = 0; i < q.ids.length; i++) if (Number.isFinite(q.values[metric.key][i])) keep.push(i);
        next = attachCellField(next, { kind: "Elemental", variable: metric.field, components: 1, ids: Int32Array.from(keep, (i) => q.ids[i]), values: Float64Array.from(keep, (i) => q.values[metric.key][i]) }).model;
      }
      const stats = fvmStats(q, 1);
      return { model: next, message: `Wrote FVM_NON_ORTHOGONALITY, FVM_SKEWNESS and FVM_VOLUME_RATIO: max non-orthogonality ${g(stats.nonOrthogonality.max)} deg, max skewness ${g(stats.skewness.max)}, max volume ratio ${g(stats.volumeRatio.max)}.${q.numNegativePyramids > 0 ? ` ${q.numNegativePyramids} face pyramid(s) are negative (folded cells).` : ""}` };
    }
    case "denoiseSurface": {
      if (!model.blocks.some((b) => b.count > 0 && cellCategory(b.vtkCellType) === "surface") || model.blocks.some((b) => b.count > 0 && cellCategory(b.vtkCellType) === "volume")) {
        return noop(model, "Denoising needs a surface mesh (triangles or quadrilaterals) and no volume cells; export the skin of a solid first.");
      }
      const options: Record<string, unknown> = {};
      for (const k of ["method", "normalIterations", "vertexIterations", "sigmaSpatial", "sigmaNormal", "fixBoundary", "guardFoldover"]) if (rec[k] !== undefined) options[k] = rec[k];
      const r = m.denoiseSurface(bare(model, diagnostics), options);
      expectCount("denoiseSurface", "node", Math.floor(r.mesh.points.length / 3), model.nodeCount);
      if (r.numNodesMoved === 0) return noop(model, "No node moved; the surface is already smooth for these settings.");
      const next = movedModel(model, r.mesh.points);
      const inverted = describeInverted(invertedCells(model, next));
      const held = r.numSkippedFoldover > 0 ? ` ${r.numSkippedFoldover} move(s) were refused to avoid a fold-over.` : "";
      return { model: next, message: `Denoised: moved ${r.numNodesMoved} node(s), at most ${g(r.maxDisplacement)} (spatial sigma ${g(r.sigmaSpatialUsed)}). Connectivity, ids and fields are unchanged.${held}${inverted ? ` ${inverted}` : ""}` };
    }
    case "smoothField": {
      if (model.blocks.some((b) => b.count > 0 && cellCategory(b.vtkCellType) === "volume")) {
        return noop(model, "Field smoothing works on a surface (or line) mesh; export the skin of a solid first.");
      }
      const variable = String(rec.variable);
      const f = model.fields.find((x) => x.kind === "Nodal" && x.variable === variable);
      if (!f) return noop(model, `No nodal field named "${variable}".`);
      const rows = nodalRows(model, f, f.components);
      if (rows.uncovered > 0) return noop(model, `${variable} has no value on ${rows.uncovered} node(s); smoothing needs a value everywhere.`);
      const options: Record<string, unknown> = { array: variable, output: "smoothed", length: rec.length };
      for (const k of ["tolerance", "maxIterations"]) if (rec[k] !== undefined) options[k] = rec[k];
      const r = m.smoothField(bare(model, diagnostics, { [variable]: { data: rows.data, width: f.components } }), options as { array: string });
      const output = typeof rec.output === "string" ? rec.output : `${variable}_SMOOTH`;
      const w = writeNodal(model, output, f.components, r.mesh.point_data?.["smoothed"] as never);
      if (!w) return noop(model, "The kernel returned no smoothed values.");
      return {
        model: w.model,
        message: `Wrote ${output}: ${variable} smoothed over a length of ${g(Number(rec.length))} (${r.iterations} iteration(s)${r.converged ? "" : ", NOT converged"}). Geometry and ids are unchanged.${r.numDegenerate ? ` ${r.numDegenerate} degenerate cell(s) were skipped.` : ""}`,
      };
    }
    case "subdivideSurface": {
      const options: Record<string, unknown> = {};
      for (const k of ["scheme", "levels", "creaseAngle", "preserveBoundary"]) if (rec[k] !== undefined) options[k] = rec[k];
      const run = await runAdoptingOp(model, diagnostics, "subdivideSurface", (k, mesh) => k.subdivideSurface(mesh, options), { recoverBlockNames: true });
      if (!run) return noop(model, "Nothing to subdivide.");
      const next = { ...run.model, subModelParts: run.model.subModelParts.map((part) => closeNodeList(run.model, part)) };
      const cells = (x: MdpaModel) => x.blocks.reduce((n, b) => n + b.count, 0);
      const warnings = run.result.warnings.length ? ` ${run.result.warnings.join(" ")}` : "";
      return {
        model: next,
        message: `Subdivided the surface: ${cells(model)} → ${cells(next)} cells, ${model.nodeCount} → ${next.nodeCount} nodes. ${describeFidelity(run)}${warnings}`.trim(),
      };
    }
    case "computeNormals": {
      const surf = model.blocks.filter((b) => b.count > 0 && cellCategory(b.vtkCellType) === "surface");
      if (surf.length === 0 || model.blocks.some((b) => b.count > 0 && cellCategory(b.vtkCellType) === "volume")) {
        return noop(model, "Normals need a surface mesh (triangles or quadrilaterals) and no volume cells; export the skin of a solid first.");
      }
      // Point normals only and no point splitting, so the result is one vector per EXISTING node.
      const r = m.computeNormals(bare(model, diagnostics), true, false, (rec.weight as "angle" | "area" | undefined) ?? "angle");
      const variable = typeof rec.output === "string" ? rec.output : "NORMAL";
      const raw = r.mesh.point_data?.["normals"];
      const w = writeNodal(model, variable, 3, raw as never);
      if (!w) return noop(model, "The kernel returned no point normals.");
      const notes: string[] = [];
      if (r.numIsolated > 0) notes.push(`${r.numIsolated} node(s) belong to no surface cell`);
      if (r.numDegenerate > 0) notes.push(`${r.numDegenerate} degenerate cell(s) were skipped`);
      if (r.numUndefined > 0) notes.push(`${r.numUndefined} node(s) have no defined normal`);
      return {
        model: w.model,
        message: `Wrote ${variable}: unit point normals weighted by ${(rec.weight as string | undefined) ?? "angle"}, following the cell winding (a uniformly inside-out surface points inward).${notes.length ? " " + notes.join("; ") + " (left as gaps)." : ""}`,
      };
    }
    case "laplacianEigenmodes": {
      const surfaceOnly = trianglesOnly(model);
      if (!surfaceOnly) return noop(model, "Laplace-Beltrami modes need a linear triangle surface.");
      const k = typeof rec.numModes === "number" && rec.numModes > 0 ? rec.numModes : 6;
      const options: Record<string, unknown> = { numModes: k };
      for (const key of ["tolerance", "maxIterations"]) if (rec[key] !== undefined) options[key] = rec[key];
      const r = m.laplacianEigenmodes(bare(model, diagnostics), options);
      const flat = flat1(r.mesh.point_data?.["laplacian:modes"]);
      const modes = r.eigenvalues.length;
      if (modes === 0 || flat.length !== modes * model.nodeCount) return noop(model, "The kernel returned no modes of the expected shape; the result was discarded.");
      const prefix = typeof rec.output === "string" ? rec.output : "LAPLACE_MODE";
      let out = model;
      for (let j = 0; j < modes; j++) {
        const col = new Float64Array(model.nodeCount);
        for (let i = 0; i < model.nodeCount; i++) col[i] = flat[i * modes + j];
        out = attachNodalField(out, { variable: `${prefix}_${j}`, components: 1, ids: Int32Array.from(model.nodeIds), values: col }).model;
      }
      return { model: out, message: `Wrote ${prefix}_0…${prefix}_${modes - 1}: eigenvalues ${r.eigenvalues.map(g).join(", ")}${r.converged ? "" : " (NOT converged)"}. Mode 0 is the constant; the modes are mass-orthonormal.` };
    }
    case "convertCoordinates": {
      const names = rec.arrays as string[];
      const pd: Record<string, { data: Float64Array; width: number }> = {};
      for (const name of names) {
        const f = model.fields.find((x) => x.kind === "Nodal" && x.variable === name);
        if (!f) return noop(model, `No nodal field named "${name}".`);
        if (f.components !== 3 && f.components !== 9) return noop(model, `"${name}" has ${f.components} component(s); only 3-D vectors (3) and tensors (9) can be converted.`);
        pd[name] = { data: nodalRows(model, f, f.components).data, width: f.components };
      }
      const options: Record<string, unknown> = { arrays: names, recordCoordinates: rec.recordCoordinates ?? true };
      for (const key of ["system", "axis", "origin", "reference", "inverse"]) if (rec[key] !== undefined) options[key] = rec[key];
      const system = (rec.system as string | undefined) ?? "cylindrical";
      const r = m.convertCoordinates(bare(model, diagnostics, pd), options);
      let out = model;
      const wrote: string[] = [];
      if (options.recordCoordinates) {
        const w = writeNodal(out, system === "spherical" ? "COORDS_SPHERICAL" : "COORDS_CYLINDRICAL", 3, r.mesh.point_data?.[`coords:${system}`] as never);
        if (w) { out = w.model; wrote.push(system === "spherical" ? "COORDS_SPHERICAL" : "COORDS_CYLINDRICAL"); }
      }
      // New names: the Cartesian originals are kept, so the conversion is never destructive.
      const suffix = rec.inverse ? "_CART" : system === "spherical" ? "_SPH" : "_CYL";
      for (const name of names) {
        const w = writeNodal(out, `${name}${suffix}`, pd[name].width, r.mesh.point_data?.[name] as never);
        if (w) { out = w.model; wrote.push(`${name}${suffix}`); }
      }
      if (wrote.length === 0) return noop(model, "The kernel produced no field.");
      return { model: out, message: `Wrote ${wrote.join(", ")} (${system}${rec.inverse ? ", back to Cartesian" : ""}); the original fields are kept.${r.numSingular > 0 ? ` ${r.numSingular} point(s) on the axis have no defined local basis.` : ""}` };
    }
    case "prepareMetric": {
      const names = rec.arrays as string[];
      const is3 = model.is3D;
      const width = is3 ? 6 : 3;
      const pd: Record<string, { data: Float64Array; width: number }> = {};
      for (const name of names) {
        const f = model.fields.find((x) => x.kind === "Nodal" && x.variable === name);
        if (!f) return noop(model, `No nodal field named "${name}".`);
        if (f.components !== width) return noop(model, `"${name}" has ${f.components} component(s); a metric of this ${is3 ? "3-D" : "2-D"} mesh has ${width}.`);
        pd[name] = { data: nodalRows(model, f, width).data, width };
      }
      const mesh = modelToMeshio(model, diagnostics, { dim: is3 ? 3 : 2 });
      mesh.point_data = Object.fromEntries(Object.entries(pd).map(([k, v]) => [k, v.data])) as unknown as MeshioMesh["point_data"];
      mesh.point_data_components = Object.fromEntries(Object.keys(pd).map((k) => [k, width]));
      mesh.cell_data = {}; mesh.cell_data_components = {}; mesh.regions = [];
      const output = typeof rec.output === "string" ? rec.output : "METRIC";
      const options: Record<string, unknown> = { arrays: names, output };
      for (const k of ["targetVertices", "norm", "hmin", "hmax", "gradation", "maxSweeps"]) if (rec[k] !== undefined) options[k] = rec[k];
      const r = m.prepareMetric(mesh, options);
      const w = writeNodal(model, output, width, r.mesh.point_data?.[output] as never);
      if (!w) return noop(model, "The kernel produced no metric.");
      return { model: w.model, message: `Wrote ${output}: complexity ${g(r.complexityBefore)} → ${g(r.complexityAfter)}, ${r.numGraded} node(s) graded in ${r.sweeps} sweep(s). Feed it to an MMG adapt (mesh_derive adapt) as the metric.` };
    }
  }
}
