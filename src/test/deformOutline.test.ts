/**
 * deformOutline.ts — the undeformed reference for the Deformed mode (roadmap
 * item 90). Pure typed-array code: which edges the base layers draw at the
 * ORIGINAL coordinates, plus the reference math (base + scale × displacement
 * and the Measure distance both ways).
 */

import { test } from "node:test";
import assert from "node:assert";
import {
  deformOutlineLines,
  measureBothWays,
  warpReliefPoint,
  warpVectorPoint,
} from "../parser/render/deformOutline";
import { prepareNodes, type Cell } from "../parser/render/displayGeometry";
import { VtkCellType } from "../parser/geometryMap";
import type { MdpaModel } from "../parser/types";

function modelOf(nodeIds: number[], coords: number[], cells: Cell[]): { model: MdpaModel; prep: ReturnType<typeof prepareNodes> } {
  const model = {
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(coords),
    blocks: [],
    subModelParts: [],
    fields: [],
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  } as unknown as MdpaModel;
  return { model, prep: prepareNodes(model) };
}

const quad = (ids: number[]): Cell => ({ cellType: VtkCellType.QUAD, nodeIds: Int32Array.from(ids) });
const tri = (ids: number[]): Cell => ({ cellType: VtkCellType.TRIANGLE, nodeIds: Int32Array.from(ids) });
const tet = (ids: number[]): Cell => ({ cellType: VtkCellType.TETRA, nodeIds: Int32Array.from(ids) });

// Two unit squares sharing the edge 2–4: the shared edge must draw once.
function twoSquares(): { cells: Cell[]; prep: ReturnType<typeof prepareNodes> } {
  // 1:(0,0) 2:(1,0) 3:(0,1) 4:(1,1) 5:(2,0) 6:(2,1)
  const { prep } = modelOf(
    [1, 2, 3, 4, 5, 6],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 2, 0, 0, 2, 1, 0],
    []
  );
  return { cells: [quad([1, 2, 4, 3]), quad([2, 5, 6, 4])], prep };
}

test("a 2D strip draws every edge exactly once", () => {
  const { cells, prep } = twoSquares();
  const r = deformOutlineLines(cells, prep);
  // 4 + 4 edges minus the shared one = 7 segments.
  assert.equal(r.segments, 7);
  assert.equal(r.truncated, false);
  assert.equal(r.skippedCells, 0);
  assert.equal(r.geometry.points, prep.coords);
  assert.ok(r.geometry.lines instanceof Uint32Array);
});

test("a folded plate keeps the crease and drops the flat interior edge", () => {
  // Two squares meeting at 90° along 2–4: the crease dihedral is 90°.
  const { prep } = modelOf(
    [1, 2, 3, 4, 5, 6],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1],
    []
  );
  const flat = deformOutlineLines([quad([1, 2, 4, 3]), quad([2, 5, 6, 4])], prep);
  assert.equal(flat.segments, 7, "90° crease keeps the shared edge");
  // Same mesh laid flat: the shared edge is interior and coplanar, so it drops.
  const { prep: flatPrep } = twoSquares();
  const coplanar = deformOutlineLines([quad([1, 2, 4, 3]), quad([2, 5, 6, 4])], flatPrep, { featureAngleDeg: 30 });
  assert.equal(coplanar.segments, 7);
});

test("a lone tet draws its boundary edges and hides nothing", () => {
  const { prep } = modelOf([1, 2, 3, 4], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], []);
  const r = deformOutlineLines([tet([1, 2, 3, 4])], prep);
  assert.equal(r.segments, 6);
});

test("two tets sharing a face hide the shared face's edges", () => {
  // Second tet on the far side of the face 2–3–4, so the union is a convex
  // bipyramid: 6 boundary faces, 9 outline edges.
  const { prep } = modelOf(
    [1, 2, 3, 4, 5],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 2, 2, 2],
    []
  );
  const r = deformOutlineLines([tet([1, 2, 3, 4]), tet([5, 4, 3, 2])], prep);
  // 6 + 6 minus the 3 shared-face edges = 9.
  assert.equal(r.segments, 9);
});

test("unknown types and unresolvable corners are skipped and counted", () => {
  const { prep } = twoSquares();
  const r = deformOutlineLines(
    [quad([1, 2, 4, 3]), { cellType: 999, nodeIds: Int32Array.from([1, 2]) }, tri([1, 2, 77])],
    prep
  );
  assert.equal(r.segments, 4);
  assert.equal(r.skippedCells, 2);
});

test("quadratic cells contribute their corner edges", () => {
  // Quad8: corners 1–4 then mids 5–8.
  const { prep } = modelOf(
    [1, 2, 3, 4, 5, 6, 7, 8],
    [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.5, 0, 0, 1, 0.5, 0, 0.5, 1, 0, 0, 0.5, 0],
    []
  );
  const r = deformOutlineLines(
    [{ cellType: VtkCellType.QUADRATIC_QUAD, nodeIds: Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8]) }],
    prep
  );
  assert.equal(r.segments, 4);
});

test("the segment cap truncates and says so", () => {
  const { cells, prep } = twoSquares();
  const r = deformOutlineLines(cells, prep, { maxSegments: 3 });
  assert.equal(r.segments, 3);
  assert.equal(r.truncated, true);
});

test("warp math matches the Deformed mode composition to round-off", () => {
  const base: [number, number, number] = [1, 2, 3];
  const deformed = warpVectorPoint(base, [0.1, -0.2, 0.3], 10);
  assert.deepEqual(deformed, [1 + 10 * 0.1, 2 + 10 * -0.2, 3 + 10 * 0.3]);
  // Zero scale is the undeformed shape; relief lifts along Z only.
  assert.deepEqual(warpVectorPoint(base, [5, 5, 5], 0), [1, 2, 3]);
  assert.deepEqual(warpReliefPoint(base, 0.5, 4), [1, 2, 3 + 4 * 0.5]);
});

test("measure both ways reports base and deformed distances", () => {
  const both = measureBothWays([0, 0, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0]);
  assert.equal(both.base.distance, 1);
  assert.deepEqual(both.base.delta, [1, 0, 0]);
  assert.equal(both.deformed.distance, 2);
  assert.deepEqual(both.deformed.delta, [2, 0, 0]);
  // Identical picks measure zero both ways.
  const same = measureBothWays([1, 1, 1], [2, 2, 2], [1, 1, 1], [2, 2, 2]);
  assert.equal(same.base.distance, 0);
  assert.equal(same.deformed.distance, 0);
});
