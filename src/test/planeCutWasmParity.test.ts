import { test } from "node:test";
import assert from "node:assert/strict";
import { computePlaneCut } from "../parser/planeCutHost";
import { computePlaneCutTs, type PlaneCutResult, type Vec3 } from "../parser/planeCut";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import type { EntityBlock, MdpaModel } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmPlaneCut;
const opts = { skip: available ? false : "mdpa-core WASM with WasmPlaneCut not built" };

function near(a: number, b: number, label: string, tol = 1e-5): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), `${label}: ${a} vs ${b}`);
}

function compareCuts(got: PlaneCutResult, want: PlaneCutResult, label: string): void {
  assert.equal(got.polyCount, want.polyCount, `${label} polyCount`);
  assert.deepEqual(got.polys, want.polys, `${label} polys`);
  assert.deepEqual(got.cellIds, want.cellIds, `${label} cellIds`);
  assert.deepEqual(got.edgeNodeA, want.edgeNodeA, `${label} edgeNodeA`);
  assert.deepEqual(got.edgeNodeB, want.edgeNodeB, `${label} edgeNodeB`);
  assert.equal(got.points.length, want.points.length, `${label} points length`);
  for (let i = 0; i < want.points.length; i++) near(got.points[i], want.points[i], `${label} point[${i}]`);
  assert.equal(got.edgeT.length, want.edgeT.length, `${label} edgeT length`);
  for (let i = 0; i < want.edgeT.length; i++) near(got.edgeT[i], want.edgeT[i], `${label} edgeT[${i}]`);
}

function check(model: MdpaModel, origin: Vec3, normal: Vec3, label: string): void {
  const got = computePlaneCut(model, origin, normal);
  const want = computePlaneCutTs(model, origin, normal);
  compareCuts(got, want, label);
}

function block(
  vtkCellType: number | undefined,
  stride: number,
  cells: number[][],
  baseId = 1,
  kind: EntityBlock["kind"] = "Elements",
  name = "Cell"
): EntityBlock {
  return {
    kind,
    name,
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count: cells.length,
    stride,
    entityIds: Int32Array.from({ length: cells.length }, (_, i) => baseId + i),
    propertyIds: new Int32Array(cells.length),
    connectivity: Int32Array.from(cells.flat()),
  };
}

function cellModel(
  pts: number[][],
  blocks: EntityBlock[],
  extra = {}
): MdpaModel {
  const coords = Float32Array.from(pts.flat());
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let d = 0; d < 3; d++) {
    min[d] = Math.min(min[d], p[d]);
    max[d] = Math.max(max[d], p[d]);
  }
  return {
    nodeCount: pts.length,
    nodeIds: Int32Array.from({ length: pts.length }, (_, i) => i + 1),
    coords,
    blocks,
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min, max },
    ...extra,
  };
}

test("plane cut WASM matches TS for every linear volume cell family and skips non-volume blocks", opts, () => {
  // Four unit cells spaced apart: tet, pyramid, wedge and hex.
  const pts: number[][] = [];
  const addCell = (origin: Vec3, verts: Vec3[]) => {
    const base = pts.length;
    for (const v of verts) pts.push([v[0] + origin[0], v[1] + origin[1], v[2] + origin[2]]);
    return verts.map((_, i) => base + i + 1);
  };
  const tet = addCell([0, 0, 0], [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  const pyr = addCell([3, 0, 0], [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, 1]]);
  const wedge = addCell([6, 0, 0], [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]]);
  const hex = addCell([9, 0, 0], [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]);
  const m = cellModel(pts, [
    block(10, 4, [tet], 10),
    block(14, 5, [pyr], 20),
    block(13, 6, [wedge], 30),
    block(12, 8, [hex], 40),
    // Non-volume and unknown blocks are ignored; a Conditions block with a volume type still cuts.
    block(5, 3, [[1, 2, 3]], 50, "Conditions", "Surface"),
    block(999, 4, [[1, 2, 3, 4]], 60),
    block(undefined, 4, [[1, 2, 3, 4]], 70),
    block(12, 8, [hex.map((v) => v - 9 + 1)], 80, "Conditions", "CondHex"),
  ]);
  check(m, [0.3, 0.2, 0.15], [1, 0, 0], "families x");
  check(m, [0, 0, 0.4], [0, 0, 1], "families z");
  check(m, [0.5, 0.5, 2.5], [1, 1, 1], "families miss");
});

test("plane cut WASM matches TS on quadratic volume types, stride offsets and shared grid edges", opts, () => {
  // Shared 2x2x2 hex grid: vertices shared, multiple cells cut, edges welded once.
  const n = 2;
  const coord: Vec3[] = [];
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    coord.push([i * 1.1 + (j === 1 ? 0.05 : 0), j * 0.9, k * 1.3]);
  }
  const idx = (i: number, j: number, k: number) => i + j * (n + 1) + k * (n + 1) * (n + 1) + 1;
  const pts = coord;
  const cells: number[][] = [];
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    cells.push([
      idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
      idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
    ]);
  }
  const m = cellModel(pts, [block(12, 8, cells, 100)]);
  check(m, [1.07, 0.9, 0.65], [1, 0.2, 0.1], "shared grid angled");
  check(m, [1.1, 0.9, 0.65], [0.70710678, 0, 0.70710678], "shared grid plane through nodes");
  check(m, [0, 0, 0], [1, 0, 0], "shared grid touching corner");

  // Quadratic VTK types are matched to their linear corner tables; stride skips mid nodes.
  const qpts = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
    [0.5, 0, 0], [1, 0.5, 0], [0.5, 1, 0], [0, 0.5, 0], [0.5, 0, 1], [1, 0.5, 1],
  ];
  const qm = cellModel(qpts, [
    block(24, 10, [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 1),
    block(27, 13, [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]], 2),
    block(26, 14, [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]], 3),
    block(25, 15, [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 9]], 4),
    block(29, 15, [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 9]], 5),
  ]);
  check(qm, [0.4, 0.4, 0.4], [1, 0.3, -0.2], "quadratic types");
});
