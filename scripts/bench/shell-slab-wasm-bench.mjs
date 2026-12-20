#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: shell slab prism generation
 * (`buildShellSlab`), TypeScript vs Rust/WASM, on 250,000 quads
 * (~1,000,000 cell corners; 6,000,000 output point floats and 7,500,000
 * poly integers).
 *
 * Usage: npm run build:tests && node scripts/bench/shell-slab-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/render/shellSlabHost.js"));
const ts = require(path.join(root, "out/parser/render/shellSlab.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js")).loadMdpaWasm();
if (!wasm?.WasmShellSlab) {
  console.error("mdpa-core WASM (with WasmShellSlab) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 501;
const ny = 501;
const n = nx * ny;
const coords = new Float32Array(n * 3);
for (let i = 0; i < n; i++) {
  coords[i * 3] = i % nx;
  coords[i * 3 + 1] = Math.floor(i / nx);
  coords[i * 3 + 2] = 0.25 * Math.sin((i % nx) * 0.1);
}
const cells = [];
const block = { kind: "Elements", name: "Shell" };
const cellCount = (nx - 1) * (ny - 1);
for (let y = 0; y < ny - 1; y++) {
  for (let x = 0; x < nx - 1; x++) {
    const i = y * nx + x;
    cells.push({
      block,
      index: cells.length,
      entityId: cells.length + 1,
      corners: [i + 1, i + 2, i + nx + 2, i + nx + 1],
      normal: [0, 0, 1],
      thickness: 0.01,
      offset: 0.002,
    });
  }
}
const coordOf = (id) => {
  const o = (id - 1) * 3;
  return [coords[o], coords[o + 1], coords[o + 2]];
};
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
const [wasmMs, wasmResult] = run(() => host.buildShellSlab(cells, coordOf, { exaggeration: 1 }));
const [tsMs, tsResult] = run(() => ts.buildShellSlabTs(cells, coordOf, { exaggeration: 1 }));
let maxPointDiff = 0;
let match =
  wasmResult.skipped === tsResult.skipped &&
  wasmResult.geometry.points.length === tsResult.geometry.points.length &&
  wasmResult.geometry.polys.length === tsResult.geometry.polys.length;
for (let i = 0; match && i < tsResult.geometry.points.length; i++) {
  const d = Math.abs(wasmResult.geometry.points[i] - tsResult.geometry.points[i]);
  if (d > maxPointDiff) maxPointDiff = d;
  if (d > 1e-5) match = false;
}
for (let i = 0; match && i < tsResult.geometry.polys.length; i++) {
  if (wasmResult.geometry.polys[i] !== tsResult.geometry.polys[i]) match = false;
}
console.log(
  JSON.stringify(
    {
      cells: cellCount,
      corners: cellCount * 4,
      pointFloats: wasmResult.geometry.points.length,
      polyInts: wasmResult.geometry.polys.length,
      match,
      maxPointDiff,
      skipped: wasmResult.skipped,
      tsMs: Math.round(tsMs),
      wasmMs: Math.round(wasmMs),
      speedup: +(tsMs / wasmMs).toFixed(2),
    },
    null,
    2
  )
);
if (!match) process.exit(1);
