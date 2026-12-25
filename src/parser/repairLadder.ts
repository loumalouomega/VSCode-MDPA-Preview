/**
 * meshio++ 22.0.0 diagnosis and repair ladder (`diagnose`, `repairLadder`,
 * and individual repair steps), adopted in place through `adoptOp.ts`.
 *
 * Pure module (no vscode / DOM).
 *
 * New faces emitted by `repairLadder`, `fillHoles`, or `resolveSelfIntersections`
 * arrive in a trailing cell block flagged by `cell_data["repair:created"]`
 * (or legacy `repair:hole`). Just like `repairSurface.ts`, we give them the
 * dominant surface `EntityKind`, merge them into the source block of the same
 * cell type so Kratos keeps a valid element/condition name, and collect them
 * into a `Repair_Fill` SubModelPart.
 */

import { EntityBlock, EntityKind, MdpaDiagnostic, MdpaModel, SubModelPart } from "./types";
import { cellCategory } from "./writers/writerCommon";
import { runAdoptingOp, describeFidelity } from "./adoptOp";
import { modelToMeshio, type MeshioMesh } from "./meshioConvert";
import {
  loadMeshio,
  type MeshioDiagnoseOptions,
  type MeshioDiagnoseReport,
  type MeshioFillHolesOptions,
  type MeshioFixCellOrientationOptions,
  type MeshioRemoveDegenerateFacesOptions,
  type MeshioRepairLadderOptions,
  type MeshioRepairLadderReport,
  type MeshioRepairStepReport,
  type MeshioResolveSelfIntersectionsOptions,
  type MeshioSplitNonManifoldOptions,
  type MeshioStitchOptions,
  type MeshioWrapOptions,
} from "./meshio";
import { REPAIR_FILL_PART } from "./repairSurface";

export type RepairStepName =
  | "splitNonManifold"
  | "fillHoles"
  | "fixCellOrientation"
  | "stitch"
  | "removeDegenerateFaces"
  | "resolveSelfIntersections"
  | "wrap";

export interface RepairLadderParams {
  steps?: string[];
  maxRounds?: number;
  weldTolerance?: number;
  relative?: boolean;
  checkIntersections?: boolean;
  resolveSelfIntersections?: boolean;
  removeIslands?: boolean;
  stitchTolerance?: number;
  maxHoleEdges?: number;
  maxHoleSize?: number;
  fillStyle?: "fan" | "flat" | "curved";
  needleRatio?: number;
  capAngle?: number;
  featureAngle?: number;
  ring?: number;
  minIslandDiagonal?: number;
  fallback?: "none" | "local" | "full";
  fallbackCellSize?: number;
  fallbackSharpEdges?: boolean;
}

export interface RepairStepParams {
  step: RepairStepName;
  // Shared / per-step options (passed straight to the matching meshio++ call).
  vertices?: boolean;
  edges?: boolean;
  maxHoleEdges?: number;
  maxHoleSize?: number;
  relative?: boolean;
  fillStyle?: "fan" | "flat" | "curved";
  refine?: boolean;
  density?: number;
  tolerance?: number;
  tJunctions?: boolean;
  onlyWithinComponent?: boolean;
  needleRatio?: number;
  capAngle?: number;
  maxIterations?: number;
  preserveBoundary?: boolean;
  preserveFeatures?: boolean;
  featureAngle?: number;
  ring?: number;
  cellSize?: number;
  offset?: number;
  isovalue?: number;
  project?: boolean;
  maxCells?: number;
  sharpEdges?: boolean;
  closeGaps?: number;
  transferData?: boolean;
  local?: boolean;
  rings?: number;
}

export interface DiagnoseDefectCount {
  key: string;
  label: string;
  count: number;
  /** Example ids from `report.examples[key]` (nodes, edges or cell indices). */
  exampleCount: number;
}

export interface DiagnoseSummary {
  verdict: "clean" | "repairable" | "defective";
  hasSurface: boolean;
  hasVolume: boolean;
  isWatertight: boolean | null;
  isManifold: boolean | null;
  isOriented: boolean | null;
  defects: DiagnoseDefectCount[];
  skipped: { what: string; reason: string }[];
  warnings: string[];
  report: MeshioDiagnoseReport;
}

export interface RepairLadderResult {
  model: MdpaModel;
  changed: boolean;
  message: string;
  before: DiagnoseSummary;
  after: DiagnoseSummary;
  rounds: number;
  fullyRepaired: boolean;
  steps: { round: number; step: string; defectsRemain: boolean; skipped: { what: string; reason: string }[]; warnings: string[] }[];
  facesAdded: number;
}

export interface RepairStepResult {
  model: MdpaModel;
  changed: boolean;
  message: string;
  step: RepairStepName;
  report: MeshioRepairStepReport;
  facesAdded: number;
}

const KIND_CODE: Record<EntityKind, number> = { Elements: 0, Conditions: 1, Geometries: 2 };

function dominantSurfaceKind(model: MdpaModel): EntityKind {
  const n: Record<EntityKind, number> = { Elements: 0, Conditions: 0, Geometries: 0 };
  for (const b of model.blocks) if (cellCategory(b.vtkCellType) === "surface") n[b.kind] += b.count;
  let best: EntityKind = "Conditions";
  for (const k of ["Conditions", "Elements", "Geometries"] as EntityKind[]) if (n[k] > n[best]) best = k;
  return best;
}

function setEntry(arr: unknown, i: number, v: number): void {
  const a = arr as { [k: number]: number | bigint };
  a[i] = arr instanceof BigInt64Array || arr instanceof BigUint64Array ? BigInt(v) : v;
}

function uniqueName(existing: SubModelPart[], base: string): string {
  const taken = new Set(existing.map((p) => p.name));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}_${i}`)) return `${base}_${i}`;
}

function dominantProperty(b: EntityBlock): number {
  if (!b.propertyIds) return 0;
  const n = new Map<number, number>();
  let best = 0;
  let bestN = 0;
  for (const p of b.propertyIds) {
    const c = (n.get(p) ?? 0) + 1;
    n.set(p, c);
    if (c > bestN) {
      best = p;
      bestN = c;
    }
  }
  return best;
}

const SURFACE_DEFECT_LABELS: readonly [string, string, string][] = [
  ["num_boundary_loops", "boundary_edges", "Holes (open loops)"],
  ["num_boundary_edges", "boundary_edges", "Open boundary edges"],
  ["num_non_manifold_edges", "non_manifold_edges", "Non-manifold edges"],
  ["num_non_manifold_vertices", "non_manifold_vertices", "Non-manifold vertices"],
  ["num_inconsistent_edges", "inconsistent_edges", "Inconsistent winding edges"],
  ["num_inside_out_components", "inside_out_components", "Inside-out components"],
  ["num_unorientable_components", "unorientable_components", "Unorientable components"],
  ["num_degenerate_cells", "degenerate_cells", "Degenerate faces"],
  ["num_zero_area_cells", "zero_area_cells", "Zero-area faces"],
  ["num_needles", "needles", "Needle triangles"],
  ["num_caps", "caps", "Cap triangles"],
  ["num_duplicate_cells", "duplicate_cells", "Duplicate faces"],
  ["num_duplicate_points", "duplicate_points", "Duplicate points"],
  ["num_unreferenced_points", "unreferenced_points", "Unreferenced points"],
  ["num_self_intersecting_pairs", "self_intersecting_pairs", "Self-intersections"],
  ["num_t_junctions", "t_junctions", "T-junctions"],
];

const VOLUME_DEFECT_LABELS: readonly [string, string, string][] = [
  ["num_inverted_cells", "inverted_cells", "Inverted cells"],
  ["num_tangled_cells", "tangled_cells", "Tangled cells"],
  ["num_zero_volume_cells", "zero_volume_cells", "Zero-volume cells"],
  ["num_hanging_nodes", "hanging_nodes", "Hanging nodes"],
];

/** Convert a raw meshio++ `DiagnoseReport` into a UI- and MCP-friendly summary. */
export function summarizeDiagnoseReport(report: MeshioDiagnoseReport): DiagnoseSummary {
  const defects: DiagnoseDefectCount[] = [];
  const ex = report.examples ?? {};
  const s = report.surface;
  if (s) {
    for (const [countKey, exKey, label] of SURFACE_DEFECT_LABELS) {
      const val = s[countKey];
      const count = typeof val === "number" ? val : 0;
      if (count > 0) {
        const list = ex[exKey];
        defects.push({ key: exKey, label, count, exampleCount: Array.isArray(list) ? list.length : 0 });
      }
    }
  }
  const v = report.volume;
  if (v) {
    for (const [countKey, exKey, label] of VOLUME_DEFECT_LABELS) {
      const val = v[countKey];
      const count = typeof val === "number" ? val : 0;
      if (count > 0) {
        const list = ex[exKey];
        defects.push({ key: exKey, label, count, exampleCount: Array.isArray(list) ? list.length : 0 });
      }
    }
  }
  return {
    verdict: report.verdict,
    hasSurface: s !== null,
    hasVolume: v !== null,
    isWatertight: s && typeof s.is_watertight === "boolean" ? s.is_watertight : null,
    isManifold: s && typeof s.is_manifold === "boolean" ? s.is_manifold : null,
    isOriented: s && typeof s.is_oriented === "boolean" ? s.is_oriented : null,
    defects,
    skipped: report.skipped ?? [],
    warnings: report.warnings ?? [],
    report,
  };
}

/** Run read-only meshio++ 22.0.0 `diagnose` on an `MdpaModel`. */
export async function diagnoseMeshModel(
  model: MdpaModel,
  options: MeshioDiagnoseOptions = {},
  diagnostics: MdpaDiagnostic[] = []
): Promise<DiagnoseSummary> {
  const mesh = modelToMeshio(model, diagnostics);
  const k = await loadMeshio();
  const report = k.diagnose(mesh, {
    quality: options.quality ?? false,
    checkIntersections: options.checkIntersections ?? true,
    ...(options.tolerance !== undefined ? { tolerance: options.tolerance } : {}),
    ...(options.relative !== undefined ? { relative: options.relative } : {}),
    ...(options.needleRatio !== undefined ? { needleRatio: options.needleRatio } : {}),
    ...(options.capAngle !== undefined ? { capAngle: options.capAngle } : {}),
    ...(options.maxListed !== undefined ? { maxListed: options.maxListed } : {}),
  });
  return summarizeDiagnoseReport(report);
}

/** Tag newly created cells (`repair:created` / `repair:hole`) with the dominant surface kind. */
function patchCreatedKinds(mesh: { cell_data?: Record<string, ArrayLike<number | bigint>[]> }, kind: EntityKind): void {
  const created = mesh.cell_data?.["repair:created"] ?? mesh.cell_data?.["repair:hole"];
  const kinds = mesh.cell_data?.["kratos:kind"];
  if (!created || !kinds) return;
  const isFlag = !!mesh.cell_data?.["repair:created"];
  for (let bi = 0; bi < created.length; bi++) {
    const arr = created[bi];
    const kArr = kinds[bi];
    if (!arr || !kArr) continue;
    for (let i = 0; i < arr.length; i++) {
      const v = Number(arr[i]);
      if (isFlag ? v > 0 : v >= 0) setEntry(kArr, i, KIND_CODE[kind]);
    }
  }
}

/** Merge trailing generated fill blocks into source blocks and list them in `Repair_Fill`. */
function mergeFillBlocks(
  base: MdpaModel,
  out: MdpaModel
): { model: MdpaModel; facesAdded: number; notes: string[] } {
  const baseNames = new Set(base.blocks.map((b) => b.name));
  const fillBlocks = out.blocks.filter((b) => !baseNames.has(b.name));
  if (!fillBlocks.length) return { model: out, facesAdded: 0, notes: [] };

  const fillEntities: Record<EntityKind, number[]> = { Elements: [], Conditions: [], Geometries: [] };
  const fillNodes = new Set<number>();
  let blocks = out.blocks;
  const notes: string[] = [];

  for (const fb of fillBlocks) {
    for (let i = 0; i < fb.count; i++) fillEntities[fb.kind].push(fb.entityIds[i]);
    for (const n of fb.connectivity) fillNodes.add(n);
    let target: EntityBlock | undefined;
    for (const b of blocks) {
      if (b === fb || !baseNames.has(b.name)) continue;
      if (b.kind === fb.kind && b.vtkCellType === fb.vtkCellType && b.stride === fb.stride) {
        if (!target || b.count > target.count) target = b;
      }
    }
    if (!target) {
      notes.push(
        `no block of the same cell type to join, so the ${fb.count} new face(s) form a block named "${fb.name}"`
      );
      continue;
    }
    const prop = dominantProperty(target);
    const merged: EntityBlock = {
      ...target,
      count: target.count + fb.count,
      entityIds: Int32Array.from([...target.entityIds, ...fb.entityIds]),
      connectivity: Int32Array.from([...target.connectivity, ...fb.connectivity]),
      propertyIds: target.propertyIds
        ? Int32Array.from([...target.propertyIds, ...new Array<number>(fb.count).fill(prop)])
        : undefined,
    };
    blocks = blocks.filter((b) => b !== fb).map((b) => (b === target ? merged : b));
  }

  let subModelParts = out.subModelParts;
  const facesAdded = fillEntities.Elements.length + fillEntities.Conditions.length + fillEntities.Geometries.length;
  if (facesAdded > 0) {
    const name = uniqueName(subModelParts, REPAIR_FILL_PART);
    const part: SubModelPart = {
      name,
      path: name,
      nodeIds: Int32Array.from([...fillNodes].sort((a, b) => a - b)),
      elementIds: Int32Array.from(fillEntities.Elements),
      conditionIds: Int32Array.from(fillEntities.Conditions),
      geometryIds: Int32Array.from(fillEntities.Geometries),
      constraintIds: new Int32Array(0),
      children: [],
    };
    subModelParts = [...subModelParts, part];
  }
  return { model: { ...out, blocks, subModelParts }, facesAdded, notes };
}

function buildLadderOptions(params: RepairLadderParams): MeshioRepairLadderOptions {
  const opts: MeshioRepairLadderOptions = {};
  if (params.steps !== undefined) opts.steps = params.steps;
  if (params.maxRounds !== undefined) opts.maxRounds = params.maxRounds;
  if (params.weldTolerance !== undefined) opts.weldTolerance = params.weldTolerance;
  if (params.relative !== undefined) opts.relative = params.relative;
  if (params.checkIntersections !== undefined) opts.checkIntersections = params.checkIntersections;
  if (params.resolveSelfIntersections !== undefined) opts.resolveSelfIntersections = params.resolveSelfIntersections;
  if (params.removeIslands !== undefined) opts.removeIslands = params.removeIslands;
  if (params.stitchTolerance !== undefined) opts.stitchTolerance = params.stitchTolerance;
  if (params.maxHoleEdges !== undefined) opts.maxHoleEdges = params.maxHoleEdges;
  if (params.maxHoleSize !== undefined) opts.maxHoleSize = params.maxHoleSize;
  if (params.fillStyle !== undefined) opts.fillStyle = params.fillStyle;
  if (params.needleRatio !== undefined) opts.needleRatio = params.needleRatio;
  if (params.capAngle !== undefined) opts.capAngle = params.capAngle;
  if (params.featureAngle !== undefined) opts.featureAngle = params.featureAngle;
  if (params.ring !== undefined) opts.ring = params.ring;
  if (params.minIslandDiagonal !== undefined) opts.minIslandDiagonal = params.minIslandDiagonal;
  if (params.fallback !== undefined) opts.fallback = params.fallback;
  if (params.fallbackCellSize !== undefined) opts.fallbackCellSize = params.fallbackCellSize;
  if (params.fallbackSharpEdges !== undefined) opts.fallbackSharpEdges = params.fallbackSharpEdges;
  return opts;
}

/** Run meshio++ 22.0.0 `repairLadder` on an `MdpaModel` and adopt the result. */
export async function repairLadderModel(
  model: MdpaModel,
  params: RepairLadderParams = {},
  diagnostics: MdpaDiagnostic[] = []
): Promise<RepairLadderResult | { model: MdpaModel; changed: false; message: string }> {
  if (!model.blocks.some((b) => cellCategory(b.vtkCellType) === "surface" || cellCategory(b.vtkCellType) === "volume")) {
    return { model, changed: false, message: "No surface or volume cells to repair." };
  }
  const kind = dominantSurfaceKind(model);
  const run = await runAdoptingOp<{ mesh: MeshioMesh; report: MeshioRepairLadderReport }>(
    model,
    diagnostics,
    "repairLadder",
    (m, mesh) => m.repairLadder(mesh, buildLadderOptions(params)),
    {
      recoverBlockNames: true,
      patchResult: (result) => patchCreatedKinds(result.mesh, kind),
    }
  );
  if (!run) return { model, changed: false, message: "Nothing to repair." };
  const r = run.result.report;
  const before = summarizeDiagnoseReport(r.before);
  const after = summarizeDiagnoseReport(r.after);
  const merged = mergeFillBlocks(model, run.model);
  const beforeCount = before.defects.reduce((a, d) => a + d.count, 0);
  const afterCount = after.defects.reduce((a, d) => a + d.count, 0);
  const changed =
    merged.facesAdded > 0 ||
    before.verdict !== after.verdict ||
    beforeCount !== afterCount ||
    run.model.nodeIds.length !== model.nodeIds.length;

  const steps = r.steps.map((s) => ({
    round: s.round,
    step: s.step,
    defectsRemain: s.report.defects_remain,
    skipped: s.report.skipped ?? [],
    warnings: s.report.warnings ?? [],
  }));

  if (!changed) {
    return {
      model,
      changed: false,
      message: before.verdict === "clean"
        ? "Mesh is already clean."
        : `No further repairs applied (${before.verdict} → ${after.verdict}).`,
      before,
      after,
      rounds: r.rounds,
      fullyRepaired: r.fully_repaired,
      steps,
      facesAdded: 0,
    };
  }

  const parts: string[] = [
    `Repaired: ${before.verdict} → ${after.verdict} (${r.rounds} round${r.rounds === 1 ? "" : "s"}).`,
  ];
  if (merged.facesAdded > 0) parts.push(`Added ${merged.facesAdded} face(s) in SubModelPart ${REPAIR_FILL_PART}.`);
  const fid = describeFidelity(run);
  if (fid) parts.push(fid);
  if (merged.notes.length) parts.push(merged.notes.join("; ") + ".");
  return {
    model: merged.model,
    changed: true,
    message: parts.join(" "),
    before,
    after,
    rounds: r.rounds,
    fullyRepaired: r.fully_repaired,
    steps,
    facesAdded: merged.facesAdded,
  };
}

/** Run a single meshio++ 22.0.0 repair step (used by the Advanced fold and CLI/MCP). */
export async function repairStepModel(
  model: MdpaModel,
  params: RepairStepParams,
  diagnostics: MdpaDiagnostic[] = []
): Promise<RepairStepResult | { model: MdpaModel; changed: false; message: string }> {
  const { step } = params;
  const kind = dominantSurfaceKind(model);
  const run = await runAdoptingOp<{ mesh: MeshioMesh; report: MeshioRepairStepReport }>(
    model,
    diagnostics,
    "repairStep",
    (m, mesh) => {
      switch (step) {
        case "splitNonManifold": {
          const opts: MeshioSplitNonManifoldOptions = {
            ...(params.vertices !== undefined ? { vertices: params.vertices } : {}),
            ...(params.edges !== undefined ? { edges: params.edges } : {}),
          };
          return m.splitNonManifold(mesh, opts);
        }
        case "fillHoles": {
          const opts: MeshioFillHolesOptions = {
            ...(params.maxHoleEdges !== undefined ? { maxHoleEdges: params.maxHoleEdges } : {}),
            ...(params.maxHoleSize !== undefined ? { maxHoleSize: params.maxHoleSize } : {}),
            ...(params.relative !== undefined ? { relative: params.relative } : {}),
            ...(params.fillStyle !== undefined ? { fillStyle: params.fillStyle } : {}),
            ...(params.refine !== undefined ? { refine: params.refine } : {}),
            ...(params.density !== undefined ? { density: params.density } : {}),
          };
          return m.fillHoles(mesh, opts);
        }
        case "fixCellOrientation": {
          const opts: MeshioFixCellOrientationOptions = {};
          return m.fixCellOrientation(mesh, opts);
        }
        case "stitch": {
          const opts: MeshioStitchOptions = {
            ...(params.tolerance !== undefined ? { tolerance: params.tolerance } : {}),
            ...(params.relative !== undefined ? { relative: params.relative } : {}),
            ...(params.tJunctions !== undefined ? { tJunctions: params.tJunctions } : {}),
            ...(params.onlyWithinComponent !== undefined ? { onlyWithinComponent: params.onlyWithinComponent } : {}),
          };
          return m.stitch(mesh, opts);
        }
        case "removeDegenerateFaces": {
          const opts: MeshioRemoveDegenerateFacesOptions = {
            ...(params.needleRatio !== undefined ? { needleRatio: params.needleRatio } : {}),
            ...(params.capAngle !== undefined ? { capAngle: params.capAngle } : {}),
            ...(params.maxIterations !== undefined ? { maxIterations: params.maxIterations } : {}),
            ...(params.preserveBoundary !== undefined ? { preserveBoundary: params.preserveBoundary } : {}),
            ...(params.preserveFeatures !== undefined ? { preserveFeatures: params.preserveFeatures } : {}),
            ...(params.featureAngle !== undefined ? { featureAngle: params.featureAngle } : {}),
          };
          return m.removeDegenerateFaces(mesh, opts);
        }
        case "resolveSelfIntersections": {
          const opts: MeshioResolveSelfIntersectionsOptions = {
            ...(params.ring !== undefined ? { ring: params.ring } : {}),
            ...(params.maxIterations !== undefined ? { maxIterations: params.maxIterations } : {}),
            ...(params.maxHoleEdges !== undefined ? { maxHoleEdges: params.maxHoleEdges } : {}),
          };
          return m.resolveSelfIntersections(mesh, opts);
        }
        case "wrap": {
          const opts: MeshioWrapOptions = {
            ...(params.cellSize !== undefined ? { cellSize: params.cellSize } : {}),
            ...(params.offset !== undefined ? { offset: params.offset } : {}),
            ...(params.relative !== undefined ? { relative: params.relative } : {}),
            ...(params.isovalue !== undefined ? { isovalue: params.isovalue } : {}),
            ...(params.project !== undefined ? { project: params.project } : {}),
            ...(params.maxCells !== undefined ? { maxCells: params.maxCells } : {}),
            ...(params.sharpEdges !== undefined ? { sharpEdges: params.sharpEdges } : {}),
            ...(params.featureAngle !== undefined ? { featureAngle: params.featureAngle } : {}),
            ...(params.closeGaps !== undefined ? { closeGaps: params.closeGaps } : {}),
            ...(params.transferData !== undefined ? { transferData: params.transferData } : {}),
            ...(params.local !== undefined ? { local: params.local } : {}),
            ...(params.rings !== undefined ? { rings: params.rings } : {}),
            ...(params.maxHoleSize !== undefined ? { maxHoleSize: params.maxHoleSize } : {}),
          };
          return m.wrap(mesh, opts);
        }
      }
    },
    {
      recoverBlockNames: true,
      patchResult: (result) => patchCreatedKinds(result.mesh, kind),
    }
  );
  if (!run) return { model, changed: false, message: `Nothing to run for ${step}.` };
  const merged = mergeFillBlocks(model, run.model);
  const report = run.result.report;
  const status = report.defects_remain ? "some defects remain" : "clean for this step";
  const parts: string[] = [`${step}: ${status}.`];
  if (merged.facesAdded > 0) parts.push(`Added ${merged.facesAdded} face(s) in SubModelPart ${REPAIR_FILL_PART}.`);
  if (report.warnings?.length) parts.push(report.warnings.join(" "));
  const fid = describeFidelity(run);
  if (fid) parts.push(fid);
  return {
    model: merged.model,
    changed: true,
    message: parts.join(" "),
    step,
    report,
    facesAdded: merged.facesAdded,
  };
}
