#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: feature-angle smooth-shading point
 * normals (`computeFeatureNormals`), TypeScript vs Rust/WASM, on 250,000
 * quads (~1,000,000 cell corners) from a 501x501 curved grid.
 *
 * Usage: npm run build:tests && node scripts/bench/feature-normals-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/render/featureNormalsHost.js"));
const ts = require(path.join(root, "out/parser/render/featureNormals.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js")).loadMdpaWasm();
if (!wasm?.WasmFeatureNormals) {
  console.error("mdpa-core WASM (with WasmFeatureNormals) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 501;
const ny = 501;
const points = new Float32Array(nx * ny * 3);
for (let i = 0; i < nx * ny; i++) {
  const x = i % nx;
  const y = Math.floor(i / nx);
  points[i * 3] = x;
  points[i * 3 + 1] = y;
  points[i * 3 + 2] = 0.2 * Math.sin(x * 0.1);
}
const cells = (nx - 1) * (ny - 1);
const polys = new Uint32Array(cells * 5);
let p = 0;
for (let y = 0; y < ny - 1; y++) {
  for (let x = 0; x < nx - 1; x++) {
    const i = x + nx * y;
    polys[p++] = 4;
    polys[p++] = i;
    polys[p++] = i + 1;
    polys[p++] = i + nx + 1;
    polys[p++] = i + nx;
  }
}

const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => {
  f();
  const times = [];
  let result;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    result = f();
    times.push(performance.now() - t);
  }
  return [med(times), result];
};
const [wasmMs, wasmResult] = run(() => host.computeFeatureNormals(points, polys, 30));
const [tsMs, tsResult] = run(() => ts.computeFeatureNormalsTs(points, polys, 30));
let maxDiff = 0;
let match =
  wasmResult.splitCount === tsResult.splitCount &&
  wasmResult.points.length === tsResult.points.length &&
  wasmResult.polys.length === tsResult.polys.length &&
  wasmResult.normals.length === tsResult.normals.length &&
  wasmResult.pointSource.length === tsResult.pointSource.length;
for (let i = 0; match && i < tsResult.points.length; i++) {
  if (wasmResult.points[i] !== tsResult.points[i]) match = false;
}
for (let i = 0; match && i < tsResult.polys.length; i++) {
  if (wasmResult.polys[i] !== tsResult.polys[i]) match = false;
}
for (let i = 0; match && i < tsResult.pointSource.length; i++) {
  if (wasmResult.pointSource[i] !== tsResult.pointSource[i]) match = false;
}
for (let i = 0; match && i < tsResult.normals.length; i++) {
  const d = Math.abs(wasmResult.normals[i] - tsResult.normals[i]);
  if (d > maxDiff) maxDiff = d;
  if (d > 1e-6) match = false;
}
console.log(
  JSON.stringify(
    {
      points: points.length / 3,
      quads: cells,
      corners: cells * 4,
      match,
      maxNormalDiff: maxDiff,
      splitCount: wasmResult.splitCount,
      tsMs: Math.round(tsMs),
      wasmMs: Math.round(wasmMs),
      speedup: +(tsMs / wasmMs).toFixed(2),
    },
    null,
    2
  )
);
if (!match) process.exit(1);
