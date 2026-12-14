#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, OBJ phase: TypeScript vs the Rust/WASM OBJ
 * staging scan on a generated ~1M-face OBJ (plus 300k lines). Median of 3
 * runs each (first run of each warms the JIT/WASM). Both paths share the
 * TypeScript finalizer (buildBlocksFromOffsets), so this measures the scan.
 *
 * Usage: npm run build:tests && node scripts/bench/obj-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const obj = require(path.join(root, "out/parser/objParser.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.parseObjBytes) {
  console.error("mdpa-core WASM (with parseObjBytes) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 500, ny = 500, nz = 4;
const lines = [];
for (let k = 0; k <= nz; k++)
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) lines.push(`v ${i * 0.01} ${j * 0.01} ${k * 0.25}`);
const id = (i, j, k) => 1 + i + (nx + 1) * (j + (ny + 1) * k);
lines.push("g surface");
for (let k = 0; k < nz; k++)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) lines.push(`f ${id(i, j, k)} ${id(i + 1, j, k)} ${id(i + 1, j + 1, k)} ${id(i, j + 1, k)}`);
lines.push("g edges");
for (let i = 0; i < nx * 300; i++) lines.push(`l ${1 + (i % 1000)} ${1 + ((i + 1) % 1000)}`);
const text = lines.join("\n");
const bytes = new TextEncoder().encode(text);
console.log(`OBJ: ${(bytes.length / 1e6).toFixed(1)} MB, ${lines.length.toLocaleString()} lines`);

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const time = (label, fn) => {
  fn(); // warm
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    fn();
    runs.push(performance.now() - t0);
  }
  console.log(`${label}: ${median(runs).toFixed(1)} ms`);
  return median(runs);
};

const tsMs = time("TS oracle parseObjTs", () => obj.parseObjTs(text));
const wasmMs = time("WASM parseObj (staging + normalization)", () => obj.parseObj(bytes));
console.log(`speedup: ${(tsMs / wasmMs).toFixed(2)}x`);
