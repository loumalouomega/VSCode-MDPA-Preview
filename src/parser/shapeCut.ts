/**
 * Cut/slice results with a cylinder, sphere, or box (roadmap item 134).
 *
 * Marching tetrahedra over the shape's signed distance. Each crossing is solved
 * along its mesh edge, so every cut point lies ON the shape; nodal fields are
 * interpolated along that edge (exact for linear fields) and the cut area
 * converges to the analytical value (e.g. 2πrL for a cylinder).
 *
 * Pure module (no fs, no DOM, no vscode).
 */

import { EntityBlock, FieldData, MdpaModel } from "./types";
import { VtkCellType } from "./geometryMap";
import { cornerCount, nodeIndexMap } from "./writers/writerCommon";
import type { PlaneCutResult } from "./planeCut";

export type Vec3 = [number, number, number];

export type CutShape =
  | { kind: "cylinder"; origin: Vec3; axis: Vec3; radius: number }
  | { kind: "sphere"; center: Vec3; radius: number }
  | { kind: "box"; center: Vec3; halfExtents: Vec3 };

export type CutMode = "surface" | "inside" | "outside";

export interface ShapeCutOptions {
  shape: CutShape;
  mode?: CutMode;
}

export interface ShapeCutResult {
  model: MdpaModel;
  empty: boolean;
  area: number;
  cellCount: number;
  /** When `empty` is true, minimum |distance| from the cut shape to the nearest cell node. */
  nearestCellDistance?: number;
  summary: string;
}

function norm3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len <= 1e-12) throw new Error("Axis vector must be non-zero.");
  return [v[0] / len, v[1] / len, v[2] / len];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Exact signed distance to the cut shape (negative inside, zero on surface, positive outside). */
export function shapeSignedDistance(shape: CutShape, p: Vec3): number {
  if (shape.kind === "sphere") {
    return Math.hypot(p[0] - shape.center[0], p[1] - shape.center[1], p[2] - shape.center[2]) - shape.radius;
  }
  if (shape.kind === "cylinder") {
    const a = norm3(shape.axis);
    const d = sub3(p, shape.origin);
    const proj = dot3(d, a);
    const rx = d[0] - proj * a[0];
    const ry = d[1] - proj * a[1];
    const rz = d[2] - proj * a[2];
    return Math.hypot(rx, ry, rz) - shape.radius;
  }
  // Box SDF (axis-aligned around center).
  const qx = Math.abs(p[0] - shape.center[0]) - shape.halfExtents[0];
  const qy = Math.abs(p[1] - shape.center[1]) - shape.halfExtents[1];
  const qz = Math.abs(p[2] - shape.center[2]) - shape.halfExtents[2];
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
  const inside = Math.min(Math.max(qx, qy, qz), 0);
  return outside + inside;
}

function validateShape(shape: CutShape): void {
  if (shape.kind === "sphere") {
    if (!(shape.radius > 0 && Number.isFinite(shape.radius))) throw new Error("Sphere radius must be positive.");
  } else if (shape.kind === "cylinder") {
    if (!(shape.radius > 0 && Number.isFinite(shape.radius))) throw new Error("Cylinder radius must be positive.");
    norm3(shape.axis);
  } else if (shape.kind === "box") {
    if (!shape.halfExtents.every((h) => h > 0 && Number.isFinite(h))) {
      throw new Error("Box halfExtents must all be positive.");
    }
  }
}

/**
 * The cut in the shape `planeCut.ts` returns, so the viewer draws and colours a
 * round section with the code that already draws a flat one. Every polygon is a
 * triangle; `cellIds` names the element it came from.
 */
export interface ShapeCutSurface extends PlaneCutResult {
  area: number;
  /** |distance| from the shape to the nearest node. Infinity without nodes. */
  nearest: number;
  /** Volume elements looked at; 0 = nothing this cut can work on. */
  volumeCells: number;
}

/** Decompose common volume cells into tetrahedra (corner node indices). */
function cellTets(vtkCellType: number, c: number[]): number[][] {
  if (vtkCellType === VtkCellType.TETRA || vtkCellType === VtkCellType.QUADRATIC_TETRA) {
    return [[c[0], c[1], c[2], c[3]]];
  }
  if (vtkCellType === VtkCellType.HEXAHEDRON || vtkCellType === VtkCellType.QUADRATIC_HEXAHEDRON) {
    // 6-tet Kuhn decomposition (no Steiner points, conforming across shared faces).
    return [
      [c[0], c[1], c[2], c[6]],
      [c[0], c[2], c[3], c[6]],
      [c[0], c[3], c[7], c[6]],
      [c[0], c[7], c[4], c[6]],
      [c[0], c[4], c[5], c[6]],
      [c[0], c[5], c[1], c[6]],
    ];
  }
  if (vtkCellType === VtkCellType.WEDGE) {
    return [
      [c[0], c[1], c[2], c[5]],
      [c[0], c[1], c[5], c[4]],
      [c[0], c[4], c[5], c[3]],
    ];
  }
  if (vtkCellType === VtkCellType.PYRAMID) {
    return [
      [c[0], c[1], c[2], c[4]],
      [c[0], c[2], c[3], c[4]],
    ];
  }
  return [];
}

function triArea(a: Vec3, b: Vec3, c: Vec3): number {
  const cr = cross3(sub3(b, a), sub3(c, a));
  return 0.5 * Math.hypot(cr[0], cr[1], cr[2]);
}

function emptyModelLike(model: MdpaModel): MdpaModel {
  return {
    ...model,
    nodeCount: 0,
    nodeIds: new Int32Array(0),
    coords: new Float32Array(0),
    blocks: [],
    subModelParts: [],
    fields: [],
  };
}

/**
 * Cut a volume mesh by a cylinder, sphere, or box.
 * - `mode: "surface"` (default): marching-tetrahedra cut surface at SDF = 0.
 * - `mode: "inside" | "outside"`: keeps original cells on that side of SDF = 0.
 */
export function cutModelWithShape(model: MdpaModel, options: ShapeCutOptions): ShapeCutResult {
  const { shape, mode = "surface" } = options;
  validateShape(shape);
  const nIdx = nodeIndexMap(model);
  const sdf = new Float64Array(model.nodeCount);
  let nearestDist = Infinity;
  for (let i = 0; i < model.nodeCount; i++) {
    const d = shapeSignedDistance(shape, [
      model.coords[i * 3],
      model.coords[i * 3 + 1],
      model.coords[i * 3 + 2],
    ]);
    sdf[i] = d;
    if (Math.abs(d) < nearestDist) nearestDist = Math.abs(d);
  }

  if (mode === "inside" || mode === "outside") {
    const keepBlocks: EntityBlock[] = [];
    const keptElemIds = new Set<number>();
    const keptNodes = new Set<number>();
    let totalCells = 0;
    for (const block of model.blocks) {
      if (block.kind !== "Elements") continue;
      const nc = cornerCount(block.vtkCellType ?? -1);
      const keepRows: number[] = [];
      for (let c = 0; c < block.count; c++) {
        const off = c * block.stride;
        let sum = 0;
        let valid = 0;
        for (let k = 0; k < nc; k++) {
          const i = nIdx.get(block.connectivity[off + k]);
          if (i !== undefined) { sum += sdf[i]; valid++; }
        }
        if (valid === 0) continue;
        const mean = sum / valid;
        if (mode === "inside" ? mean <= 0 : mean >= 0) {
          keepRows.push(c);
          keptElemIds.add(block.entityIds[c]);
          for (let k = 0; k < block.stride; k++) keptNodes.add(block.connectivity[off + k]);
        }
      }
      if (keepRows.length === 0) continue;
      const eids = new Int32Array(keepRows.length);
      const pids = new Int32Array(keepRows.length);
      const conn = new Int32Array(keepRows.length * block.stride);
      keepRows.forEach((row, out) => {
        eids[out] = block.entityIds[row];
        pids[out] = block.propertyIds ? block.propertyIds[row] : 0;
        conn.set(block.connectivity.subarray(row * block.stride, (row + 1) * block.stride), out * block.stride);
      });
      keepBlocks.push({ ...block, count: keepRows.length, entityIds: eids, propertyIds: pids, connectivity: conn });
      totalCells += keepRows.length;
    }
    if (totalCells === 0) {
      return {
        model: emptyModelLike(model),
        empty: true,
        area: 0,
        cellCount: 0,
        nearestCellDistance: Number.isFinite(nearestDist) ? nearestDist : undefined,
        summary: `No cells lie ${mode} the ${shape.kind} (nearest cell distance: ${Number.isFinite(nearestDist) ? nearestDist.toPrecision(4) : "unknown"}).`,
      };
    }
    const keptNodeList: number[] = [];
    const outCoords: number[] = [];
    for (let i = 0; i < model.nodeCount; i++) {
      const nid = model.nodeIds[i];
      if (!keptNodes.has(nid)) continue;
      keptNodeList.push(nid);
      outCoords.push(model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]);
    }
    const fields = model.fields.map((f) => {
      const keepIdx: number[] = [];
      for (let i = 0; i < f.ids.length; i++) {
        if (f.kind === "Nodal" ? keptNodes.has(f.ids[i]) : keptElemIds.has(f.ids[i])) keepIdx.push(i);
      }
      const ids = new Int32Array(keepIdx.length);
      const vals = new Float64Array(keepIdx.length * f.components);
      keepIdx.forEach((src, out) => {
        ids[out] = f.ids[src];
        vals.set(f.values.subarray(src * f.components, (src + 1) * f.components), out * f.components);
      });
      return { ...f, ids, values: vals };
    }).filter((f) => f.ids.length > 0);
    return {
      model: {
        ...model,
        nodeCount: keptNodeList.length,
        nodeIds: Int32Array.from(keptNodeList),
        coords: Float32Array.from(outCoords),
        blocks: keepBlocks,
        subModelParts: [],
        fields,
      },
      empty: false,
      area: 0,
      cellCount: totalCells,
      summary: `Kept ${totalCells} cell(s) ${mode} the ${shape.kind}.`,
    };
  }

  const cut = cutSurfaceWithShape(model, shape);
  if (cut.polyCount === 0) {
    const nearest = Number.isFinite(cut.nearest) ? cut.nearest : undefined;
    return {
      model: emptyModelLike(model),
      empty: true,
      area: 0,
      cellCount: 0,
      nearestCellDistance: nearest,
      summary: describeShapeCut(shape, cut),
    };
  }

  const nodeCount = cut.points.length / 3;
  const nodeIds = Int32Array.from({ length: nodeCount }, (_, i) => i + 1);
  const entityIds = Int32Array.from({ length: cut.polyCount }, (_, i) => i + 1);
  const connectivity = new Int32Array(cut.polyCount * 3);
  for (let p = 0; p < cut.polyCount; p++) for (let k = 0; k < 3; k++) connectivity[p * 3 + k] = cut.polys[p * 4 + 1 + k] + 1;

  const fields: FieldData[] = [];
  for (const f of model.fields) {
    if (f.kind !== "Nodal" && f.kind !== "Elemental") continue;
    const row = new Map<number, number>();
    for (let i = 0; i < f.ids.length; i++) row.set(f.ids[i], i);
    const n = f.components;
    const nodal = f.kind === "Nodal";
    const values = new Float64Array((nodal ? nodeCount : cut.polyCount) * n).fill(NaN);
    for (let i = 0; i * n < values.length; i++) {
      const ra = row.get(nodal ? cut.edgeNodeA[i] : cut.cellIds[i]);
      const rb = nodal ? row.get(cut.edgeNodeB[i]) : ra;
      if (ra === undefined || rb === undefined) continue;
      const t = nodal ? cut.edgeT[i] : 0;
      for (let k = 0; k < n; k++) values[i * n + k] = f.values[ra * n + k] + t * (f.values[rb * n + k] - f.values[ra * n + k]);
    }
    fields.push({
      kind: f.kind,
      variable: f.variable,
      components: n,
      ids: Int32Array.from(nodal ? nodeIds : entityIds),
      values,
      ...(f.dimensions ? { dimensions: f.dimensions } : {}),
    });
  }

  return {
    model: {
      ...model,
      nodeCount,
      nodeIds,
      coords: cut.points,
      blocks: [
        {
          kind: "Elements",
          name: "Element2D3N",
          vtkCellType: VtkCellType.TRIANGLE,
          count: cut.polyCount,
          stride: 3,
          entityIds,
          propertyIds: new Int32Array(cut.polyCount),
          connectivity,
        },
      ],
      subModelParts: [],
      fields,
    },
    empty: false,
    area: cut.area,
    cellCount: cut.polyCount,
    summary: describeShapeCut(shape, cut),
  };
}

/** One line for the panel, the assistant tool and the export. */
export function describeShapeCut(shape: CutShape, cut: ShapeCutSurface): string {
  if (cut.volumeCells === 0) return `The mesh has no volume elements a ${shape.kind} can cut.`;
  if (cut.polyCount === 0) {
    return `The ${shape.kind} misses the mesh (nearest cell distance: ${Number.isFinite(cut.nearest) ? cut.nearest.toPrecision(4) : "unknown"}).`;
  }
  return `Cut ${cut.polyCount} triangle(s) on ${shape.kind} surface (area ${cut.area.toPrecision(5)}).`;
}

/** Cut the volume elements of `model` by the shape's surface. */
export function cutSurfaceWithShape(model: MdpaModel, shape: CutShape): ShapeCutSurface {
  validateShape(shape);
  const nIdx = nodeIndexMap(model);
  const at = (i: number): Vec3 => [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]];
  const sdf = new Float64Array(model.nodeCount);
  let nearest = Infinity;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < model.nodeCount; i++) {
    const p = at(i);
    sdf[i] = shapeSignedDistance(shape, p);
    nearest = Math.min(nearest, Math.abs(sdf[i]));
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  // Nodes on the shape go to one side, coherently for every cell around them:
  // a cut exactly on a face of the mesh is otherwise decided by rounding.
  const eps = 1e-6 * diag;
  for (let i = 0; i < sdf.length; i++) if (Math.abs(sdf[i]) < eps) sdf[i] = 0;
  const minArea = 1e-14 * diag * diag;

  const points: number[] = [], polys: number[] = [], cellIds: number[] = [];
  const edgeNodeA: number[] = [], edgeNodeB: number[] = [], edgeT: number[] = [];
  const edgePoint = new Map<string, number>();
  let area = 0;
  let volumeCells = 0;

  const crossing = (a: number, b: number): number => {
    const low = Math.min(a, b), high = Math.max(a, b);
    const key = `${low}_${high}`;
    const known = edgePoint.get(key);
    if (known !== undefined) return known;
    const ia = nIdx.get(low)!, ib = nIdx.get(high)!;
    const pa = at(ia), pb = at(ib);
    const on = (t: number): Vec3 => [pa[0] + t * (pb[0] - pa[0]), pa[1] + t * (pb[1] - pa[1]), pa[2] + t * (pb[2] - pa[2])];
    // Regula falsi with a bisection guard. The distance along an edge is curved,
    // so the linear guess alone would sit off the shape by a chord height.
    let t0 = 0, t1 = 1, d0 = sdf[ia], d1 = sdf[ib];
    let t = d0 === 0 ? 0 : d1 === 0 ? 1 : d0 / (d0 - d1);
    for (let i = 0; i < 40 && d0 !== 0 && d1 !== 0; i++) {
      const d = shapeSignedDistance(shape, on(t));
      if (Math.abs(d) < 1e-10 * diag) break;
      if (d < 0 === d0 < 0) { t0 = t; d0 = d; } else { t1 = t; d1 = d; }
      t = i % 3 === 2 ? (t0 + t1) / 2 : t0 + ((t1 - t0) * d0) / (d0 - d1);
    }
    const id = points.length / 3;
    points.push(...on(t));
    edgeNodeA.push(low);
    edgeNodeB.push(high);
    edgeT.push(t);
    edgePoint.set(key, id);
    return id;
  };
  const point = (v: number): Vec3 => [points[v * 3], points[v * 3 + 1], points[v * 3 + 2]];
  const pushTri = (cellId: number, a: number, b: number, c: number): void => {
    const size = triArea(point(a), point(b), point(c));
    if (size <= minArea) return;
    area += size;
    polys.push(3, a, b, c);
    cellIds.push(cellId);
  };

  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    const nc = cornerCount(block.vtkCellType ?? -1);
    if (cellTets(block.vtkCellType ?? -1, Array.from({ length: nc }, (_, k) => k)).length === 0) continue;
    volumeCells += block.count;
    for (let c = 0; c < block.count; c++) {
      const off = c * block.stride;
      const corners: number[] = [];
      let below = 0;
      for (let k = 0; k < nc; k++) {
        const nid = block.connectivity[off + k];
        const i = nIdx.get(nid);
        if (i === undefined) break;
        corners.push(nid);
        if (sdf[i] < 0) below++;
      }
      if (corners.length < nc || below === 0 || below === nc) continue;
      const id = block.entityIds[c];
      for (const tet of cellTets(block.vtkCellType!, corners)) {
        const inside = tet.filter((n) => sdf[nIdx.get(n)!] < 0);
        const outside = tet.filter((n) => sdf[nIdx.get(n)!] >= 0);
        if (inside.length === 1) pushTri(id, crossing(inside[0], outside[0]), crossing(inside[0], outside[1]), crossing(inside[0], outside[2]));
        else if (inside.length === 3) pushTri(id, crossing(outside[0], inside[0]), crossing(outside[0], inside[2]), crossing(outside[0], inside[1]));
        else if (inside.length === 2) {
          const v = [crossing(inside[0], outside[0]), crossing(inside[0], outside[1]), crossing(inside[1], outside[1]), crossing(inside[1], outside[0])];
          pushTri(id, v[0], v[1], v[2]);
          pushTri(id, v[0], v[2], v[3]);
        }
      }
    }
  }
  return {
    points: Float32Array.from(points),
    polys: Uint32Array.from(polys),
    polyCount: cellIds.length,
    cellIds: Int32Array.from(cellIds),
    edgeNodeA: Int32Array.from(edgeNodeA),
    edgeNodeB: Int32Array.from(edgeNodeB),
    edgeT: Float32Array.from(edgeT),
    area,
    nearest,
    volumeCells,
  };
}

/** Where 0 degrees points on an unrolled cylinder: +X, or +Y when the axis runs along X. */
export function cylinderFrame(axis: Vec3): { axis: Vec3; zero: Vec3; quarter: Vec3 } {
  const a = norm3(axis);
  const ref: Vec3 = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const d = dot3(ref, a);
  const zero = norm3([ref[0] - d * a[0], ref[1] - d * a[1], ref[2] - d * a[2]]);
  return { axis: a, zero, quarter: cross3(a, zero) };
}

export interface UnrolledCut {
  /** Per triangle corner (3 per triangle): angle in degrees, 0..360 and past either end where a triangle crosses 0. */
  angles: Float32Array;
  /** Per triangle corner: position along the axis from the cylinder's origin. */
  lengths: Float32Array;
  lengthRange: [number, number];
}

/** Lay a cylinder cut out flat, triangle by triangle. A triangle over the 0/360 seam is kept whole. */
export function unrollCut(cut: ShapeCutSurface, cylinder: Extract<CutShape, { kind: "cylinder" }>): UnrolledCut {
  const f = cylinderFrame(cylinder.axis);
  const n = cut.points.length / 3;
  const angle = new Float32Array(n), length = new Float32Array(n);
  const range: [number, number] = [Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const d = sub3([cut.points[i * 3], cut.points[i * 3 + 1], cut.points[i * 3 + 2]], cylinder.origin);
    length[i] = dot3(d, f.axis);
    angle[i] = ((Math.atan2(dot3(d, f.quarter), dot3(d, f.zero)) * 180) / Math.PI + 360) % 360;
    range[0] = Math.min(range[0], length[i]);
    range[1] = Math.max(range[1], length[i]);
  }
  const angles = new Float32Array(cut.polyCount * 3), lengths = new Float32Array(cut.polyCount * 3);
  for (let p = 0; p < cut.polyCount; p++) {
    const first = angle[cut.polys[p * 4 + 1]];
    for (let k = 0; k < 3; k++) {
      const v = cut.polys[p * 4 + 1 + k];
      const turn = angle[v] - first > 180 ? -360 : angle[v] - first < -180 ? 360 : 0;
      angles[p * 3 + k] = angle[v] + turn;
      lengths[p * 3 + k] = length[v];
    }
  }
  return { angles, lengths, lengthRange: n ? range : [0, 0] };
}

/** Every point of a cylinder cut as angle, length and value, for a plot or a table. */
export function unrollCylinderCut(
  cutModel: MdpaModel,
  cylinder: Extract<CutShape, { kind: "cylinder" }>,
  variable: string,
  component = 0
): { anglesDeg: number[]; lengths: number[]; values: number[] } {
  const field = cutModel.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
  if (!field) throw new Error(`No Nodal field "${variable}" on cylinder cut.`);
  const frame = cylinderFrame(cylinder.axis);
  const nIdx = nodeIndexMap(cutModel);
  const anglesDeg: number[] = [];
  const lengths: number[] = [];
  const values: number[] = [];
  for (let i = 0; i < field.ids.length; i++) {
    const ni = nIdx.get(field.ids[i]);
    if (ni === undefined) continue;
    const d = sub3([cutModel.coords[ni * 3], cutModel.coords[ni * 3 + 1], cutModel.coords[ni * 3 + 2]], cylinder.origin);
    lengths.push(dot3(d, frame.axis));
    anglesDeg.push(((Math.atan2(dot3(d, frame.quarter), dot3(d, frame.zero)) * 180) / Math.PI + 360) % 360);
    values.push(field.values[i * field.components + component]);
  }
  return { anglesDeg, lengths, values };
}
