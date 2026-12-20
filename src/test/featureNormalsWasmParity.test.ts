import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeFeatureNormals,
  computeFeatureNormalsTs,
  type FeatureNormalsResult,
} from "../parser/render/featureNormalsHost";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmFeatureNormals;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmFeatureNormals not built",
};

function equalNumber(a: number, b: number, where: string, tol: number): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function compare(got: FeatureNormalsResult, want: FeatureNormalsResult, label: string): void {
  assert.equal(got.splitCount, want.splitCount, `${label}: splitCount`);
  assert.equal(got.points.length, want.points.length, `${label}: points length`);
  assert.equal(got.polys.length, want.polys.length, `${label}: polys length`);
  assert.equal(got.normals.length, want.normals.length, `${label}: normals length`);
  assert.equal(got.pointSource.length, want.pointSource.length, `${label}: pointSource length`);
  for (let i = 0; i < want.points.length; i++) {
    equalNumber(got.points[i], want.points[i], `${label}: points[${i}]`, 1e-6);
  }
  for (let i = 0; i < want.polys.length; i++) {
    assert.equal(got.polys[i], want.polys[i], `${label}: polys[${i}]`);
  }
  for (let i = 0; i < want.normals.length; i++) {
    equalNumber(got.normals[i], want.normals[i], `${label}: normals[${i}]`, 1e-6);
  }
  for (let i = 0; i < want.pointSource.length; i++) {
    assert.equal(got.pointSource[i], want.pointSource[i], `${label}: pointSource[${i}]`);
  }
}

function check(
  points: Float32Array,
  polys: Uint32Array,
  featureDeg: number,
  label: string
): FeatureNormalsResult {
  const pBefore = Array.from(points);
  const polyBefore = Array.from(polys);
  const got = computeFeatureNormals(points, polys, featureDeg);
  const want = computeFeatureNormalsTs(points, polys, featureDeg);
  compare(got, want, label);
  assert.deepEqual(Array.from(points), pBefore, `${label}: points mutated`);
  assert.deepEqual(Array.from(polys), polyBefore, `${label}: polys mutated`);
  return got;
}

function polysOf(cells: number[][]): Uint32Array {
  const out: number[] = [];
  for (const c of cells) out.push(c.length, ...c);
  return Uint32Array.from(out);
}

const cubePts = new Float32Array([
  0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
  0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
]);
const cubeQuads = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [1, 2, 6, 5],
  [3, 0, 4, 7],
];

test("featureNormals WASM matches TS for cube splitting, degenerate cells, triangles/quads and feature-angle clamping", opts, () => {
  const cubePolys = polysOf(cubeQuads);
  const sharp = check(cubePts, cubePolys, 30, "cube sharp");
  assert.equal(sharp.splitCount, 16);
  const soft = check(cubePts, cubePolys, 180, "cube soft");
  assert.equal(soft.splitCount, 0);
  check(cubePts, cubePolys, 0, "cube 0 degrees");
  check(cubePts, cubePolys, -45, "negative angle clamps to 0");
  check(cubePts, cubePolys, 240, "angle clamps to 180");
  check(cubePts, cubePolys, Number.NaN, "NaN feature angle");

  // Degenerate collinear triangle plus a real triangle sharing point 0;
  // degenerate cell must not yield NaN normals.
  const degeneratePts = Float32Array.from([0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 1]);
  const degenerate = check(
    degeneratePts,
    polysOf([[0, 1, 2], [0, 1, 3]]),
    30,
    "degenerate cell"
  );
  for (const v of degenerate.normals) assert.ok(Number.isFinite(v));

  // Mixed triangles/quads and line cells (`n = 2`) exercise all corner orders.
  const mixedPts = Float32Array.from([
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 1, 1,
  ]);
  check(
    mixedPts,
    polysOf([[0, 1, 2], [1, 2, 3, 4], [0, 3, 5, 6], [2, 4, 6]]),
    60,
    "mixed cell sizes"
  );
  check(mixedPts, polysOf([[0, 1], [1, 2, 3]]), 45, "line plus triangle");
});

test("featureNormals WASM matches TS for dense curved grids, sphere-like splits and immutability", opts, () => {
  // Curved grid with alternating quads/triangles: exercises cluster matching
  // across many points without splitting.
  const nx = 19;
  const ny = 13;
  const pts = new Float32Array(nx * ny * 3);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = (j * nx + i) * 3;
      pts[p] = i * 0.25;
      pts[p + 1] = j * 0.3;
      pts[p + 2] = 0.4 * Math.sin(i * 0.35) * Math.cos(j * 0.27);
    }
  }
  const cells: number[][] = [];
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      if ((i + j) % 3 === 0) cells.push([a, a + 1, a + nx + 1]);
      else cells.push([a, a + 1, a + nx + 1, a + nx]);
    }
  }
  check(pts, polysOf(cells), 30, "curved mixed grid 30deg");
  check(pts, polysOf(cells), 5, "curved mixed grid 5deg");

  // Finely tessellated sphere (no splits at 30 degrees).
  const nu = 16;
  const nv = 10;
  const spherePts: number[] = [];
  for (let v = 1; v < nv; v++) {
    for (let u = 0; u < nu; u++) {
      const th = (v / nv) * Math.PI;
      const ph = (u / nu) * 2 * Math.PI;
      spherePts.push(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th));
    }
  }
  const sphereCells: number[][] = [];
  for (let v = 0; v < nv - 2; v++) {
    for (let u = 0; u < nu; u++) {
      const a = v * nu + u;
      const b = v * nu + ((u + 1) % nu);
      sphereCells.push([a, a + nu, b + nu, b]);
    }
  }
  const sphere = check(
    Float32Array.from(spherePts),
    polysOf(sphereCells),
    30,
    "sphere-like grid"
  );
  assert.equal(sphere.splitCount, 0);
});

test("featureNormals WASM matches TS for split-heavy sharp clusters and malformed-input fallbacks", opts, () => {
  // Closed pyramid-like fan with acute sides splits into multiple clusters.
  const pts = Float32Array.from([
    0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0,
    1, 1, 3, 1, 1, -3,
  ]);
  const cells = [
    [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4],
    [0, 3, 5], [3, 2, 5], [2, 1, 5], [1, 0, 5],
  ];
  const sharp = check(pts, polysOf(cells), 10, "double pyramid sharp");
  assert.ok(sharp.splitCount > 0, "sharp double pyramid should split points");
  check(pts, polysOf(cells), 90, "double pyramid medium");

  // Empty topology: both paths return empty arrays.
  check(new Float32Array(0), new Uint32Array(0), 30, "empty");
  // A points buffer not divisible by 3 falls back to the TS oracle.
  check(
    Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    polysOf([[0, 1, 2]]),
    30,
    "non-multiple-of-3 points fallback"
  );
  // Out-of-range point indices in polys: TS fallback preserves its output.
  check(pts, polysOf([[0, 1, 99]]), 30, "out-of-range point fallback");
  // Truncated poly list (count larger than remaining entries): TS fallback.
  check(pts, Uint32Array.from([5, 0, 1]), 30, "truncated polynomial fallback");
});
