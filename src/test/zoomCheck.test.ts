import { test } from "node:test";
import assert from "node:assert/strict";

import { applyOp } from "../parser/operations";
import { VtkCellType } from "../parser/geometryMap";
import { describeZoomCheck, inwardTurn, zoomCheck } from "../parser/zoomCheck";
import type { MdpaModel } from "../parser/types";

/** Unit cells on a grid, without those `keep` refuses; flat when it has no layers. */
function grid(n: [number, number, number], keep: (i: number, j: number, k: number) => boolean = () => true): MdpaModel {
  const flat = n[2] === 0, at = (i: number, j: number, k: number) => 1 + i + (n[0] + 1) * (j + (n[1] + 1) * k);
  const coords: number[] = [], cells: number[] = [], elements: number[] = [];
  for (let k = 0; k <= n[2]; k++) for (let j = 0; j <= n[1]; j++) for (let i = 0; i <= n[0]; i++) coords.push(i, j, k);
  for (let k = 0; k < Math.max(1, n[2]); k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    if (!keep(i, j, k)) continue;
    const low = [at(i, j, k), at(i + 1, j, k), at(i + 1, j + 1, k), at(i, j + 1, k)];
    cells.push(...low, ...(flat ? [] : low.map((id) => id + (n[0] + 1) * (n[1] + 1))));
    elements.push(elements.length + 1);
  }
  const used = new Set(cells), ids = Array.from({ length: coords.length / 3 }, (_, i) => i + 1).filter((id) => used.has(id));
  const stride = flat ? 4 : 8;
  return {
    nodeCount: ids.length, nodeIds: Int32Array.from(ids), coords: Float32Array.from(ids.flatMap((id) => coords.slice(3 * (id - 1), 3 * id))), is3D: !flat,
    bounds: { min: [0, 0, 0], max: n },
    blocks: [{ kind: "Elements", name: flat ? "Element2D4N" : "Element3D8N", stride, count: elements.length, entityIds: Int32Array.from(elements), propertyIds: new Int32Array(elements.length), connectivity: Int32Array.from(cells), vtkCellType: flat ? VtkCellType.QUAD : VtkCellType.HEXAHEDRON }],
    subModelParts: [], fields: [], diagnostics: [],
  } as unknown as MdpaModel;
}

/** A uniaxial stress along x that falls with the distance from a point, times `factor`. */
function stressed(model: MdpaModel, peak: number[], factor = 1): MdpaModel {
  const values: number[] = [];
  for (let i = 0; i < model.nodeCount; i++) values.push(factor * (20 - Math.abs(model.coords[3 * i] - peak[0]) - Math.abs(model.coords[3 * i + 1] - peak[1]) - Math.abs(model.coords[3 * i + 2] - peak[2])), 0, 0, 0, 0, 0);
  return { ...model, fields: [{ kind: "Nodal", variable: "RECOVERED_STRESS", components: 6, ids: model.nodeIds, values: Float64Array.from(values) }] };
}

const whole = grid([8, 8, 4]);
const region = applyOp(applyOp(whole, { op: "cutOut", kind: "bbox", lo: [-1, 2.5, -1], hi: [2.5, 5.5, 5] }).model, { op: "refine", levels: 1 }).model;

test("two runs that agree on the cut faces show the peak and its change", async () => {
  const peak = [0, 4, 2];
  const r = await zoomCheck(region, { ...stressed(region, peak), subModelParts: [] }, stressed(whole, peak));
  assert.equal(r.variable, "RECOVERED_STRESS");
  assert.deepEqual(r.highest.at, peak);
  assert.ok(Math.abs(r.highest.value - 20) < 1e-5 && Math.abs(r.before.value - 20) < 1e-5);
  assert.ok(r.onCut.nodes > 0 && r.onCut.share < 1e-6);
  assert.deepEqual([r.tooSmall, r.peakAtCut, r.innerCorner, r.outside], [false, false, undefined, 0]);
});

test("a region whose cut faces carry another stress is too small", async () => {
  const r = await zoomCheck(region, stressed(region, [0, 4, 2], 1.1), stressed(whole, [0, 4, 2]));
  assert.ok(Math.abs(r.onCut.share - 0.09) < 0.02, String(r.onCut.share));
  assert.ok(r.tooSmall);
  assert.match(describeZoomCheck(r), /take a larger region/);
});

test("a peak on the cut faces is not an answer", async () => {
  const r = await zoomCheck(region, stressed(region, [3, 4, 2]), stressed(whole, [3, 4, 2]));
  assert.ok(r.peakAtCut);
  assert.match(describeZoomCheck(r), /does not hold the peak/);
});

test("results of another mesh, and a mesh without cut faces, are refused", async () => {
  const good = stressed(region, [0, 4, 2]);
  await assert.rejects(zoomCheck(region, stressed(whole, [0, 4, 2]), stressed(whole, [0, 4, 2])), /Choose the mesh this case was solved on/);
  await assert.rejects(zoomCheck({ ...region, subModelParts: [] }, good, stressed(whole, [0, 4, 2])), /no SubModelPart "Cut"/);
  await assert.rejects(zoomCheck(region, good, whole), /no nodal stress in common/);
});

test("an inner corner is told from an outer one and from a flat face", async () => {
  const notch = (i: number, j: number): boolean => i < 4 || j < 4;
  for (const model of [grid([8, 8, 2], notch), grid([8, 8, 0], notch)]) {
    const z = model.is3D ? 1 : 0, turn = (x: number, y: number) => Math.round((inwardTurn(model, [x, y, z]) * 180) / Math.PI);
    assert.deepEqual([turn(4, 4), turn(8, 4), turn(4, 6), turn(0, 0)], [90, 0, 0, 0], model.is3D ? "solid" : "flat");
  }
  const bracket = grid([8, 8, 2], notch), refined = applyOp(applyOp(bracket, { op: "cutOut", kind: "bbox", lo: [2.5, 2.5, -1], hi: [5.5, 5.5, 3] }).model, { op: "refine", levels: 1 }).model;
  const r = await zoomCheck(refined, stressed(refined, [4, 4, 1]), stressed(bracket, [4, 4, 1]));
  assert.equal(r.innerCorner, 90);
  assert.match(describeZoomCheck(r), /sharp inner corner/);
});
