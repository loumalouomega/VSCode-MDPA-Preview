import assert from "node:assert/strict";
import test from "node:test";

import { computeFeatureNormals } from "../parser/render/featureNormals";

// Unit cube: 8 points, 6 quads.
const cubePts = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]);
const cubeQuads = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [1, 2, 6, 5],
  [3, 0, 4, 7],
];
function polysOf(cells: number[][]): Uint32Array {
  const out: number[] = [];
  for (const c of cells) out.push(c.length, ...c);
  return Uint32Array.from(out);
}

test("a cube splits into 24 points at 30 degrees and stays 8 at 180", () => {
  const polys = polysOf(cubeQuads);
  const sharp = computeFeatureNormals(cubePts, polys, 30);
  assert.equal(sharp.points.length / 3, 24);
  assert.equal(sharp.splitCount, 16);
  // Every face's four corners now share that face's exact normal.
  for (let c = 0; c < 6; c++) {
    const idx = [1, 2, 3, 4].map((k) => sharp.polys[c * 5 + k]);
    const n0 = [sharp.normals[idx[0] * 3], sharp.normals[idx[0] * 3 + 1], sharp.normals[idx[0] * 3 + 2]];
    assert.ok(Math.abs(Math.hypot(...n0) - 1) < 1e-5);
    for (const i of idx) {
      for (let a = 0; a < 3; a++) assert.ok(Math.abs(sharp.normals[i * 3 + a] - n0[a]) < 1e-5);
    }
  }
  const soft = computeFeatureNormals(cubePts, polys, 180);
  assert.equal(soft.points.length / 3, 8);
  assert.equal(soft.splitCount, 0);
  // Corner normal of the averaged cube points along the diagonal.
  const d = 1 / Math.sqrt(3);
  for (let a = 0; a < 3; a++) assert.ok(Math.abs(Math.abs(soft.normals[a]) - d) < 1e-5);
});

test("cell order and count are preserved, originals keep their index, copies are appended", () => {
  const polys = polysOf(cubeQuads);
  const r = computeFeatureNormals(cubePts, polys, 30);
  assert.equal(r.polys.length, polys.length);
  for (let c = 0; c < 6; c++) assert.equal(r.polys[c * 5], 4);
  assert.deepEqual(Array.from(r.points.subarray(0, 24)), Array.from(cubePts));
  for (let i = 0; i < 8; i++) assert.equal(r.pointSource[i], i);
  for (let i = 8; i < 24; i++) {
    const s = r.pointSource[i];
    assert.ok(s < 8);
    for (let a = 0; a < 3; a++) assert.equal(r.points[i * 3 + a], cubePts[s * 3 + a]);
  }
});

test("a flat grid never splits", () => {
  const pts: number[] = [];
  const cells: number[][] = [];
  for (let j = 0; j <= 3; j++) for (let i = 0; i <= 3; i++) pts.push(i, j, 0);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) cells.push([j * 4 + i, j * 4 + i + 1, (j + 1) * 4 + i + 1, (j + 1) * 4 + i]);
  const r = computeFeatureNormals(Float32Array.from(pts), polysOf(cells), 5);
  assert.equal(r.splitCount, 0);
  for (let i = 0; i < 16; i++) assert.ok(Math.abs(r.normals[i * 3 + 2] - 1) < 1e-6);
});

test("a finely tessellated sphere does not split at 30 degrees", () => {
  const nu = 24;
  const nv = 12;
  const pts: number[] = [];
  for (let v = 1; v < nv; v++) {
    for (let u = 0; u < nu; u++) {
      const th = (v / nv) * Math.PI;
      const ph = (u / nu) * 2 * Math.PI;
      pts.push(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th));
    }
  }
  const cells: number[][] = [];
  for (let v = 0; v < nv - 2; v++) {
    for (let u = 0; u < nu; u++) {
      const a = v * nu + u;
      const b = v * nu + ((u + 1) % nu);
      cells.push([a, a + nu, b + nu, b]);
    }
  }
  const r = computeFeatureNormals(Float32Array.from(pts), polysOf(cells), 30);
  assert.equal(r.splitCount, 0);
});

test("point scalars follow pointSource and degenerate cells give no NaN", () => {
  const pts = Float32Array.from([0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 1]);
  // A zero-area triangle (collinear) plus a real one sharing point 0.
  const r = computeFeatureNormals(pts, polysOf([[0, 1, 2], [0, 1, 3]]), 30);
  for (const v of r.normals) assert.ok(Number.isFinite(v));
  const scalar = Float32Array.from([10, 20, 30, 40]);
  const mapped = Array.from(r.pointSource, (s) => scalar[s]);
  assert.equal(mapped.length, r.points.length / 3);
  for (let i = 0; i < 4; i++) assert.equal(mapped[i], scalar[i]);
});
