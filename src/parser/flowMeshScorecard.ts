/**
 * Flow mesh scorecard (roadmap item 160).
 *
 * Evaluates whether a flow mesh has adequate resolution where CFD needs it
 * (not just cell shape): wall cell size, cells across the thinnest part,
 * first-layer height, neighbour growth ratio, near-field size, wake size,
 * and (after a run) the wall-area share in each y+ band.
 *
 * Default limits follow SimWB's practical starting rules — they are not a
 * proof of numerical accuracy, and every limit can be overridden.
 * Pure module (no fs, no DOM, no vscode).
 */

import { EntityBlock, FieldData, MdpaModel, SubModelPart } from "./types";
import { IdIndex } from "./idIndex";
import { cellCategory, cornerCount, nodeIndexMap, volumeFaces } from "./writers/writerCommon";
import { findSubModelPart } from "./subModelPartExtract";

export interface FlowScorecardLimits {
  /** Max wall cell size as a fraction of body length (default 0.015 = 1.5%). */
  wallSizeFraction: number;
  /** Minimum cells across the thinnest body dimension (default 4). */
  minCellsAcrossThin: number;
  /** Max 99th-percentile size growth ratio between adjacent cells (default 1.6). */
  growthP99: number;
  /** Max near-field cell size as a fraction of body length (default 0.05 = 5%). */
  nearFieldSizeFraction: number;
  /** Max wake cell size as a fraction of body length (default 0.08 = 8%). */
  wakeSizeFraction: number;
}

export const DEFAULT_FLOW_SCORECARD_LIMITS: FlowScorecardLimits = {
  wallSizeFraction: 0.015,
  minCellsAcrossThin: 4,
  growthP99: 1.6,
  nearFieldSizeFraction: 0.05,
  wakeSizeFraction: 0.08,
};

export interface FlowScorecardOptions {
  /** SubModelPart path naming the body wall surface. */
  bodyPart?: string;
  /** Unit/non-unit flow direction vector (default [1, 0, 0]). */
  flowDirection?: [number, number, number];
  /** Optional explicit y+ variable name. */
  yPlusVariable?: string;
  /** Override any default limit. */
  limits?: Partial<FlowScorecardLimits>;
}

export type ScorecardStatus = "pass" | "fail" | "not_checked";

export interface FlowScorecardRow {
  id:
    | "wallCellSize"
    | "cellsAcrossThinnest"
    | "firstLayerHeight"
    | "growthRatio"
    | "nearFieldSize"
    | "wakeSize"
    | "yPlusBands";
  label: string;
  value?: number;
  unit?: string;
  limit?: number;
  status: ScorecardStatus;
  detail: string;
}

export interface YPlusBands {
  below5: number;
  from5to30: number;
  from30to300: number;
  above300: number;
  location: "cellCentre" | "nodal";
  variable: string;
}

export interface FlowScorecardResult {
  bodyPart?: string;
  bodyLength?: number;
  flowDirection: [number, number, number];
  limits: FlowScorecardLimits;
  rows: FlowScorecardRow[];
  passed: boolean;
  yPlusBands?: YPlusBands;
  summary: string;
}

interface CellGeom {
  id: number;
  block: EntityBlock;
  c: number;
  corners: number[];
  centroid: [number, number, number];
  size: number;
  area: number;
}

function normalizeVec(v: [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [1, 0, 0];
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function collectPartIds(part: SubModelPart, elems: Set<number>, conds: Set<number>, nodes: Set<number>): void {
  for (const id of part.elementIds) elems.add(id);
  for (const id of part.conditionIds) conds.add(id);
  for (const id of part.nodeIds) nodes.add(id);
  for (const c of part.children) collectPartIds(c, elems, conds, nodes);
}

function cellSizeAndCentroid(
  model: MdpaModel,
  nIdx: IdIndex,
  block: EntityBlock,
  c: number
): { corners: number[]; centroid: [number, number, number]; size: number; area: number } {
  const nc = cornerCount(block.vtkCellType ?? -1);
  const off = c * block.stride;
  const corners: number[] = [];
  const pts: [number, number, number][] = [];
  let cx = 0, cy = 0, cz = 0;
  for (let k = 0; k < nc; k++) {
    const nid = block.connectivity[off + k];
    corners.push(nid);
    const i = nIdx.get(nid);
    const p: [number, number, number] =
      i !== undefined
        ? [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]]
        : [0, 0, 0];
    pts.push(p);
    cx += p[0]; cy += p[1]; cz += p[2];
  }
  const n = Math.max(1, pts.length);
  const centroid: [number, number, number] = [cx / n, cy / n, cz / n];
  let maxEdge = 0;
  for (let a = 0; a < pts.length; a++) {
    for (let b = a + 1; b < pts.length; b++) {
      const d = Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1], pts[a][2] - pts[b][2]);
      if (d > maxEdge) maxEdge = d;
    }
  }
  let area = 0;
  if (cellCategory(block.vtkCellType ?? -1) === "surface" && pts.length >= 3) {
    const p0 = pts[0];
    for (let i = 1; i + 1 < pts.length; i++) {
      const ax = pts[i][0] - p0[0], ay = pts[i][1] - p0[1], az = pts[i][2] - p0[2];
      const bx = pts[i + 1][0] - p0[0], by = pts[i + 1][1] - p0[1], bz = pts[i + 1][2] - p0[2];
      area += 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
    }
  }
  return { corners, centroid, size: maxEdge, area };
}

function findYPlusField(model: MdpaModel, explicit?: string): FieldData | undefined {
  if (explicit) {
    return model.fields.find((f) => f.variable === explicit && f.components === 1);
  }
  const names = new Set(["y_plus", "yplus"]);
  return model.fields.find((f) => f.components === 1 && names.has(f.variable.toLowerCase()));
}

export function computeFlowMeshScorecard(
  model: MdpaModel,
  options: FlowScorecardOptions = {}
): FlowScorecardResult {
  const limits: FlowScorecardLimits = {
    ...DEFAULT_FLOW_SCORECARD_LIMITS,
    ...options.limits,
  };
  const flowDir = normalizeVec(options.flowDirection ?? [1, 0, 0]);
  const nIdx = nodeIndexMap(model);

  // Separate volume and surface cells.
  const volumeCells: CellGeom[] = [];
  const allSurfaceCells: CellGeom[] = [];
  for (const block of model.blocks) {
    const cat = cellCategory(block.vtkCellType ?? -1);
    if (cat !== "volume" && cat !== "surface") continue;
    for (let c = 0; c < block.count; c++) {
      const g = cellSizeAndCentroid(model, nIdx, block, c);
      const cell: CellGeom = { id: block.entityIds[c], block, c, ...g };
      if (cat === "volume") volumeCells.push(cell);
      else allSurfaceCells.push(cell);
    }
  }

  // Growth ratio between face-adjacent volume cells (or edge-adjacent surface cells).
  const growthBasis = volumeCells.length > 0 ? volumeCells : allSurfaceCells;
  const facetOwners = new Map<string, number[]>();
  for (let i = 0; i < growthBasis.length; i++) {
    const cell = growthBasis[i];
    const vf = volumeFaces(cell.block.vtkCellType ?? -1);
    const facets = vf
      ? vf.map((f) => f.map((k) => cell.corners[k]))
      : cell.corners.map((id, k) => [id, cell.corners[(k + 1) % cell.corners.length]]);
    for (const f of facets) {
      const key = [...f].sort((a, b) => a - b).join(",");
      const list = facetOwners.get(key);
      if (list) list.push(i);
      else facetOwners.set(key, [i]);
    }
  }
  const ratios: number[] = [];
  for (const owners of facetOwners.values()) {
    if (owners.length < 2) continue;
    const s0 = growthBasis[owners[0]].size;
    const s1 = growthBasis[owners[1]].size;
    if (s0 > 1e-12 && s1 > 1e-12) ratios.push(Math.max(s0, s1) / Math.min(s0, s1));
  }
  ratios.sort((a, b) => a - b);

  const rows: FlowScorecardRow[] = [];

  // Resolve optional body SubModelPart.
  const bodyPart = options.bodyPart ? findSubModelPart(model, options.bodyPart) : undefined;
  let bodyLength: number | undefined;
  let wallCells: CellGeom[] = [];
  const bodyNodeSet = new Set<number>();

  if (bodyPart) {
    const bodyElems = new Set<number>();
    const bodyConds = new Set<number>();
    collectPartIds(bodyPart, bodyElems, bodyConds, bodyNodeSet);
    wallCells = allSurfaceCells.filter((cell) =>
      cell.block.kind === "Conditions" ? bodyConds.has(cell.id) : bodyElems.has(cell.id)
    );
    for (const wc of wallCells) for (const nid of wc.corners) bodyNodeSet.add(nid);
  }

  if (!bodyPart || bodyNodeSet.size === 0) {
    const why = options.bodyPart
      ? `Body SubModelPart "${options.bodyPart}" was not found or has no nodes.`
      : "No body SubModelPart was named.";
    rows.push(
      { id: "wallCellSize", label: "Wall cell size", status: "not_checked", detail: why },
      { id: "cellsAcrossThinnest", label: "Cells across thinnest part", status: "not_checked", detail: why },
      { id: "firstLayerHeight", label: "First-layer height", status: "not_checked", detail: why }
    );
  } else {
    // Bounding box of body nodes.
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const nid of bodyNodeSet) {
      const i = nIdx.get(nid);
      if (i === undefined) continue;
      const x = model.coords[i * 3], y = model.coords[i * 3 + 1], z = model.coords[i * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
    const dims = [dx, dy, dz].filter((d) => d > 1e-12);
    const minDim = dims.length > 0 ? Math.min(...dims) : 0;
    bodyLength = dims.length > 0 ? Math.max(...dims) : 0;

    // 1. Wall cell size (95th percentile).
    const wallSizes = wallCells.map((c) => c.size).filter((s) => s > 0).sort((a, b) => a - b);
    if (wallSizes.length === 0 || bodyLength <= 0) {
      rows.push({
        id: "wallCellSize",
        label: "Wall cell size",
        status: "not_checked",
        detail: "No surface cells found on the named body.",
      });
      rows.push({
        id: "cellsAcrossThinnest",
        label: "Cells across thinnest part",
        status: "not_checked",
        detail: "No surface cells found on the named body.",
      });
    } else {
      const p95 = percentile(wallSizes, 95);
      const limitAbs = limits.wallSizeFraction * bodyLength;
      rows.push({
        id: "wallCellSize",
        label: "Wall cell size",
        value: p95,
        unit: "m",
        limit: limitAbs,
        status: p95 <= limitAbs ? "pass" : "fail",
        detail: `95th percentile wall edge ${p95.toPrecision(4)} vs limit ${limitAbs.toPrecision(4)} (${(limits.wallSizeFraction * 100).toFixed(2)}% of body length ${bodyLength.toPrecision(4)}).`,
      });
      const medianWall = percentile(wallSizes, 50);
      const cellsAcross = medianWall > 1e-12 ? minDim / medianWall : 0;
      rows.push({
        id: "cellsAcrossThinnest",
        label: "Cells across thinnest part",
        value: cellsAcross,
        limit: limits.minCellsAcrossThin,
        status: cellsAcross >= limits.minCellsAcrossThin ? "pass" : "fail",
        detail: `Thinnest extent ${minDim.toPrecision(4)} / median wall edge ${medianWall.toPrecision(4)} = ${cellsAcross.toFixed(1)} cells (min ${limits.minCellsAcrossThin}).`,
      });
    }

    // 3. First-layer height (volume cells touching body nodes).
    const firstLayerHeights: number[] = [];
    for (const vc of volumeCells) {
      const onBody = vc.corners.filter((nid) => bodyNodeSet.has(nid));
      const offBody = vc.corners.filter((nid) => !bodyNodeSet.has(nid));
      if (onBody.length === 0 || offBody.length === 0) continue;
      let minDist = Infinity;
      for (const a of onBody) {
        const ia = nIdx.get(a);
        if (ia === undefined) continue;
        for (const b of offBody) {
          const ib = nIdx.get(b);
          if (ib === undefined) continue;
          const d = Math.hypot(
            model.coords[ia * 3] - model.coords[ib * 3],
            model.coords[ia * 3 + 1] - model.coords[ib * 3 + 1],
            model.coords[ia * 3 + 2] - model.coords[ib * 3 + 2]
          );
          if (d < minDist) minDist = d;
        }
      }
      if (Number.isFinite(minDist)) firstLayerHeights.push(minDist);
    }
    firstLayerHeights.sort((a, b) => a - b);
    if (firstLayerHeights.length === 0) {
      rows.push({
        id: "firstLayerHeight",
        label: "First-layer height",
        status: "not_checked",
        detail: "No volume cells touch the named body.",
      });
    } else {
      const medH = percentile(firstLayerHeights, 50);
      rows.push({
        id: "firstLayerHeight",
        label: "First-layer height",
        value: medH,
        unit: "m",
        status: "pass",
        detail: `Median height of ${firstLayerHeights.length} wall-adjacent volume cell(s): ${medH.toPrecision(4)}.`,
      });
    }

    // 4. Growth ratio row (placed after first layer for readable order).
    const growthVal = ratios.length > 0 ? percentile(ratios, 99) : undefined;
    rows.push(
      growthVal === undefined
        ? { id: "growthRatio", label: "Growth between neighbours", status: "not_checked", detail: "No adjacent cells to compare." }
        : {
            id: "growthRatio",
            label: "Growth between neighbours",
            value: growthVal,
            limit: limits.growthP99,
            status: growthVal <= limits.growthP99 ? "pass" : "fail",
            detail: `99th percentile ratio ${growthVal.toFixed(2)} vs limit ${limits.growthP99.toFixed(2)}.`,
          }
    );

    // 5. Near-field and 6. Wake sizes (volume cells relative to body bbox and flow direction).
    const bodyCenter: [number, number, number] = [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2];
    const bodyProjHalf =
      0.5 * (Math.abs(flowDir[0]) * dx + Math.abs(flowDir[1]) * dy + Math.abs(flowDir[2]) * dz);
    const padNear = 0.5 * bodyLength;
    const wakeMax = 2.5 * bodyLength;
    const nearSizes: number[] = [];
    const wakeSizes: number[] = [];
    const fieldCells = volumeCells.length > 0 ? volumeCells : allSurfaceCells;

    for (const cell of fieldCells) {
      if (cell.size <= 0) continue;
      const rx = cell.centroid[0] - bodyCenter[0];
      const ry = cell.centroid[1] - bodyCenter[1];
      const rz = cell.centroid[2] - bodyCenter[2];
      const along = rx * flowDir[0] + ry * flowDir[1] + rz * flowDir[2];
      const px = rx - along * flowDir[0];
      const py = ry - along * flowDir[1];
      const pz = rz - along * flowDir[2];
      const lateral = Math.hypot(px, py, pz);
      const latBound = 0.5 * bodyLength + padNear;

      if (along > bodyProjHalf && along <= bodyProjHalf + wakeMax && lateral <= latBound) {
        wakeSizes.push(cell.size);
      } else if (
        cell.centroid[0] >= minX - padNear &&
        cell.centroid[0] <= maxX + padNear &&
        cell.centroid[1] >= minY - padNear &&
        cell.centroid[1] <= maxY + padNear &&
        cell.centroid[2] >= minZ - padNear &&
        cell.centroid[2] <= maxZ + padNear
      ) {
        nearSizes.push(cell.size);
      }
    }
    nearSizes.sort((a, b) => a - b);
    wakeSizes.sort((a, b) => a - b);

    const nearLimit = limits.nearFieldSizeFraction * bodyLength;
    rows.push(
      nearSizes.length === 0
        ? { id: "nearFieldSize", label: "Near-field cell size", status: "not_checked", detail: "No cells found in the near-field box." }
        : {
            id: "nearFieldSize",
            label: "Near-field cell size",
            value: percentile(nearSizes, 95),
            unit: "m",
            limit: nearLimit,
            status: percentile(nearSizes, 95) <= nearLimit ? "pass" : "fail",
            detail: `95th percentile near-field edge ${percentile(nearSizes, 95).toPrecision(4)} vs limit ${nearLimit.toPrecision(4)} (${(limits.nearFieldSizeFraction * 100).toFixed(2)}% of body length).`,
          }
    );
    const wakeLimit = limits.wakeSizeFraction * bodyLength;
    rows.push(
      wakeSizes.length === 0
        ? { id: "wakeSize", label: "Wake cell size", status: "not_checked", detail: "No cells found downstream in the wake box." }
        : {
            id: "wakeSize",
            label: "Wake cell size",
            value: percentile(wakeSizes, 95),
            unit: "m",
            limit: wakeLimit,
            status: percentile(wakeSizes, 95) <= wakeLimit ? "pass" : "fail",
            detail: `95th percentile wake edge ${percentile(wakeSizes, 95).toPrecision(4)} vs limit ${wakeLimit.toPrecision(4)} (${(limits.wakeSizeFraction * 100).toFixed(2)}% of body length).`,
          }
    );
  }

  // If body was absent, still report growth ratio and mark near/wake as not_checked.
  if (!bodyPart || bodyNodeSet.size === 0) {
    const growthVal = ratios.length > 0 ? percentile(ratios, 99) : undefined;
    rows.push(
      growthVal === undefined
        ? { id: "growthRatio", label: "Growth between neighbours", status: "not_checked", detail: "No adjacent cells to compare." }
        : {
            id: "growthRatio",
            label: "Growth between neighbours",
            value: growthVal,
            limit: limits.growthP99,
            status: growthVal <= limits.growthP99 ? "pass" : "fail",
            detail: `99th percentile ratio ${growthVal.toFixed(2)} vs limit ${limits.growthP99.toFixed(2)}.`,
          }
    );
    rows.push(
      { id: "nearFieldSize", label: "Near-field cell size", status: "not_checked", detail: "Requires a named body SubModelPart." },
      { id: "wakeSize", label: "Wake cell size", status: "not_checked", detail: "Requires a named body SubModelPart." }
    );
  }

  // 7. y+ area bands on the body wall.
  let yPlusBands: YPlusBands | undefined;
  const ypField = findYPlusField(model, options.yPlusVariable);
  if (!ypField || wallCells.length === 0) {
    const detail = !ypField
      ? "No y+ field found on this mesh."
      : "No body wall surface cells available for y+ area weighting.";
    rows.push({ id: "yPlusBands", label: "y+ wall-area bands", status: "not_checked", detail });
  } else {
    const byId = new Map<number, number>();
    for (let i = 0; i < ypField.ids.length; i++) {
      const v = ypField.values[i * ypField.components];
      if (Number.isFinite(v)) byId.set(ypField.ids[i], v);
    }
    const location: "cellCentre" | "nodal" = ypField.kind === "Nodal" ? "nodal" : "cellCentre";
    let totalArea = 0;
    let b5 = 0, b30 = 0, b300 = 0, bOver = 0;
    for (const wc of wallCells) {
      if (wc.area <= 0) continue;
      let val: number | undefined;
      if (location === "cellCentre") {
        val = byId.get(wc.id);
      } else {
        const vs = wc.corners.map((nid) => byId.get(nid)).filter((v): v is number => v !== undefined);
        if (vs.length > 0) val = vs.reduce((a, b) => a + b, 0) / vs.length;
      }
      if (val === undefined) continue;
      totalArea += wc.area;
      if (val < 5) b5 += wc.area;
      else if (val < 30) b30 += wc.area;
      else if (val < 300) b300 += wc.area;
      else bOver += wc.area;
    }
    if (totalArea <= 0) {
      rows.push({
        id: "yPlusBands",
        label: "y+ wall-area bands",
        status: "not_checked",
        detail: `Field "${ypField.variable}" covers none of the body wall cells.`,
      });
    } else {
      yPlusBands = {
        below5: b5 / totalArea,
        from5to30: b30 / totalArea,
        from30to300: b300 / totalArea,
        above300: bOver / totalArea,
        location,
        variable: ypField.variable,
      };
      const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
      rows.push({
        id: "yPlusBands",
        label: "y+ wall-area bands",
        status: "pass",
        detail: `${ypField.variable} (${location === "cellCentre" ? "cell centre" : "first node"}): <5 ${pct(yPlusBands.below5)}, 5–30 ${pct(yPlusBands.from5to30)}, 30–300 ${pct(yPlusBands.from30to300)}, >300 ${pct(yPlusBands.above300)}.`,
      });
    }
  }

  const failed = rows.filter((r) => r.status === "fail");
  const unchecked = rows.filter((r) => r.status === "not_checked");
  const passed = failed.length === 0;
  const summary =
    `Flow mesh scorecard: ${passed ? "PASS" : `FAIL (${failed.map((r) => r.id).join(", ")})`}` +
    (unchecked.length > 0 ? `, ${unchecked.length} row(s) not checked` : "") +
    ".";

  return {
    ...(bodyPart ? { bodyPart: bodyPart.name } : {}),
    ...(bodyLength !== undefined ? { bodyLength } : {}),
    flowDirection: flowDir,
    limits,
    rows,
    passed,
    ...(yPlusBands ? { yPlusBands } : {}),
    summary,
  };
}
