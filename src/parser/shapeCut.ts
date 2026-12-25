/**
 * Cut/slice results with a cylinder, sphere, or box (roadmap item 134).
 *
 * Uses exact marching-tetrahedra cutting on the shape's signed distance field
 * so nodal fields are linearly interpolated (exact for linear fields) and cut
 * surface area converges to the analytical value (e.g. 2πrL for a cylinder).
 *
 * Pure module (no fs, no DOM, no vscode).
 */

import { EntityBlock, FieldData, MdpaModel } from "./types";
import { VtkCellType } from "./geometryMap";
import { cornerCount, nodeIndexMap } from "./writers/writerCommon";
import { findSubModelPart } from "./subModelPartExtract";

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

  // mode === "surface": marching tetrahedra at sdf === 0 with edge deduplication.
  const nodalFields = model.fields.filter((f) => f.kind === "Nodal");
  const nodalMaps = nodalFields.map((f) => {
    const m = new Map<number, number>();
    for (let i = 0; i < f.ids.length; i++) m.set(f.ids[i], i);
    return m;
  });

  const edgeVertex = new Map<string, number>();
  const outCoords: number[] = [];
  const outFieldVals: number[][] = nodalFields.map(() => []);
  const outTris: number[] = [];
  let totalArea = 0;

  const getInterpVertex = (nidA: number, nidB: number): number => {
    const key = nidA < nidB ? `${nidA}_${nidB}` : `${nidB}_${nidA}`;
    const existing = edgeVertex.get(key);
    if (existing !== undefined) return existing;
    const ia = nIdx.get(nidA)!;
    const ib = nIdx.get(nidB)!;
    const da = sdf[ia];
    const db = sdf[ib];
    const denom = db - da;
    const t = Math.abs(denom) > 1e-15 ? Math.min(1, Math.max(0, -da / denom)) : 0.5;
    const x = model.coords[ia * 3] + t * (model.coords[ib * 3] - model.coords[ia * 3]);
    const y = model.coords[ia * 3 + 1] + t * (model.coords[ib * 3 + 1] - model.coords[ia * 3 + 1]);
    const z = model.coords[ia * 3 + 2] + t * (model.coords[ib * 3 + 2] - model.coords[ia * 3 + 2]);
    const vid = outCoords.length / 3 + 1;
    outCoords.push(x, y, z);
    nodalFields.forEach((f, fi) => {
      const ra = nodalMaps[fi].get(nidA);
      const rb = nodalMaps[fi].get(nidB);
      for (let k = 0; k < f.components; k++) {
        if (ra !== undefined && rb !== undefined) {
          outFieldVals[fi].push(f.values[ra * f.components + k] + t * (f.values[rb * f.components + k] - f.values[ra * f.components + k]));
        } else {
          outFieldVals[fi].push(NaN);
        }
      }
    });
    edgeVertex.set(key, vid);
    return vid;
  };

  const pushTri = (v0: number, v1: number, v2: number) => {
    if (v0 === v1 || v1 === v2 || v0 === v2) return;
    const p = (v: number): Vec3 => {
      const o = (v - 1) * 3;
      return [outCoords[o], outCoords[o + 1], outCoords[o + 2]];
    };
    const a = triArea(p(v0), p(v1), p(v2));
    if (a <= 1e-15) return;
    totalArea += a;
    outTris.push(v0, v1, v2);
  };

  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    const nc = cornerCount(block.vtkCellType ?? -1);
    for (let c = 0; c < block.count; c++) {
      const off = c * block.stride;
      const corners = Array.from(block.connectivity.subarray(off, off + nc));
      for (const tet of cellTets(block.vtkCellType ?? -1, corners)) {
        const inside: number[] = [];
        const outside: number[] = [];
        for (const nid of tet) {
          const idx = nIdx.get(nid);
          if (idx === undefined) continue;
          if (sdf[idx] < 0) inside.push(nid);
          else outside.push(nid);
        }
        if (inside.length === 0 || outside.length === 0) continue;
        if (inside.length === 1 && outside.length === 3) {
          const i0 = inside[0];
          pushTri(
            getInterpVertex(i0, outside[0]),
            getInterpVertex(i0, outside[1]),
            getInterpVertex(i0, outside[2])
          );
        } else if (inside.length === 3 && outside.length === 1) {
          const o0 = outside[0];
          pushTri(
            getInterpVertex(o0, inside[0]),
            getInterpVertex(o0, inside[2]),
            getInterpVertex(o0, inside[1])
          );
        } else if (inside.length === 2 && outside.length === 2) {
          const v0 = getInterpVertex(inside[0], outside[0]);
          const v1 = getInterpVertex(inside[0], outside[1]);
          const v2 = getInterpVertex(inside[1], outside[1]);
          const v3 = getInterpVertex(inside[1], outside[0]);
          pushTri(v0, v1, v2);
          pushTri(v0, v2, v3);
        }
      }
    }
  }

  const triCount = outTris.length / 3;
  if (triCount === 0) {
    return {
      model: emptyModelLike(model),
      empty: true,
      area: 0,
      cellCount: 0,
      nearestCellDistance: Number.isFinite(nearestDist) ? nearestDist : undefined,
      summary: `The ${shape.kind} misses the mesh (nearest cell distance: ${Number.isFinite(nearestDist) ? nearestDist.toPrecision(4) : "unknown"}).`,
    };
  }

  const nodeCount = outCoords.length / 3;
  const nodeIds = new Int32Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) nodeIds[i] = i + 1;
  const entityIds = new Int32Array(triCount);
  for (let i = 0; i < triCount; i++) entityIds[i] = i + 1;
  const propertyIds = new Int32Array(triCount);

  const fields: FieldData[] = nodalFields.map((f, fi) => ({
    kind: "Nodal",
    variable: f.variable,
    components: f.components,
    ids: new Int32Array(nodeIds),
    values: Float64Array.from(outFieldVals[fi]),
    ...(f.dimensions ? { dimensions: f.dimensions } : {}),
  }));

  return {
    model: {
      ...model,
      nodeCount,
      nodeIds,
      coords: Float32Array.from(outCoords),
      blocks: [
        {
          kind: "Elements",
          name: "Element2D3N",
          vtkCellType: VtkCellType.TRIANGLE,
          count: triCount,
          stride: 3,
          entityIds,
          propertyIds,
          connectivity: Int32Array.from(outTris),
        },
      ],
      subModelParts: [],
      fields,
    },
    empty: false,
    area: totalArea,
    cellCount: triCount,
    summary: `Cut ${triCount} triangle(s) on ${shape.kind} surface (area ${totalArea.toPrecision(5)}).`,
  };
}

/** Build an unrolled angle-vs-length plot series from a cylinder cut surface. */
export function unrollCylinderCut(
  cutModel: MdpaModel,
  cylinder: Extract<CutShape, { kind: "cylinder" }>,
  variable: string,
  component = 0
): { anglesDeg: number[]; lengths: number[]; values: number[] } {
  const field = cutModel.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
  if (!field) throw new Error(`No Nodal field "${variable}" on cylinder cut.`);
  const a = norm3(cylinder.axis);
  const ref: Vec3 = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = norm3(cross3(a, ref));
  const v = cross3(a, u);
  const nIdx = nodeIndexMap(cutModel);
  const anglesDeg: number[] = [];
  const lengths: number[] = [];
  const values: number[] = [];
  for (let i = 0; i < field.ids.length; i++) {
    const ni = nIdx.get(field.ids[i]);
    if (ni === undefined) continue;
    const p: Vec3 = [cutModel.coords[ni * 3], cutModel.coords[ni * 3 + 1], cutModel.coords[ni * 3 + 2]];
    const d = sub3(p, cylinder.origin);
    lengths.push(dot3(d, a));
    anglesDeg.push((Math.atan2(dot3(d, v), dot3(d, u)) * 180) / Math.PI);
    values.push(field.values[i * field.components + component]);
  }
  return { anglesDeg, lengths, values };
}

/** Estimate a cylinder (origin, axis, radius) from the nodes of a picked round SubModelPart. */
export function fitCylinderFromPart(
  model: MdpaModel,
  partPath: string
): Extract<CutShape, { kind: "cylinder" }> {
  const part = findSubModelPart(model, partPath);
  if (!part) throw new Error(`SubModelPart "${partPath}" not found.`);
  const nIdx = nodeIndexMap(model);
  const pts: Vec3[] = [];
  for (const nid of part.nodeIds) {
    const i = nIdx.get(nid);
    if (i !== undefined) pts.push([model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]]);
  }
  if (pts.length < 4) throw new Error(`SubModelPart "${partPath}" needs at least 4 nodes to fit a cylinder.`);
  const origin: Vec3 = [0, 0, 0];
  for (const p of pts) { origin[0] += p[0]; origin[1] += p[1]; origin[2] += p[2]; }
  origin[0] /= pts.length; origin[1] /= pts.length; origin[2] /= pts.length;

  // Use the axis of largest spread among x/y/z as initial axis estimate.
  let vx = 0, vy = 0, vz = 0;
  for (const p of pts) {
    vx += (p[0] - origin[0]) ** 2;
    vy += (p[1] - origin[1]) ** 2;
    vz += (p[2] - origin[2]) ** 2;
  }
  const axis: Vec3 = vx >= vy && vx >= vz ? [1, 0, 0] : vy >= vz ? [0, 1, 0] : [0, 0, 1];
  let radius = 0;
  for (const p of pts) {
    const d = sub3(p, origin);
    const proj = dot3(d, axis);
    radius += Math.hypot(d[0] - proj * axis[0], d[1] - proj * axis[1], d[2] - proj * axis[2]);
  }
  radius /= pts.length;
  return { kind: "cylinder", origin, axis, radius };
}
