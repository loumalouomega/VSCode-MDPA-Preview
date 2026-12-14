#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, legacy-VTK phase: TypeScript vs the
 * Rust/WASM ASCII legacy VTK parser on a generated ~1M-cell unstructured grid
 * with point/cell data. Median of 3 runs each (first run warms the JIT/WASM).
 *
 * Usage: npm run build:tests && node scripts/bench/vtk-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const vtk = require(path.join(root, "out/parser/vtkLegacyParser.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.parseVtkBytes) {
  console.error("mdpa-core WASM (with parseVtkBytes) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 100, ny = 100, nz = 100;
const id = (i, j, k) => i + (nx + 1) * (j + (ny + 1) * k); // 0-based
const nVerts = (nx + 1) * (ny + 1) * (nz + 1);
const lines = [
  "# vtk DataFile Version 3.0",
  "bench",
  "ASCII",
  "DATASET UNSTRUCTURED_GRID",
  `POINTS ${nVerts} float`,
];
for (let k = 0; k <= nz; k++)
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) lines.push(`${i * 0.01} ${j * 0.01} ${k * 0.25}`);
const hexes = [];
for (let k = 0; k < nz; k++)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      hexes.push([
        id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k),
        id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1),
      ]);
    }
lines.push(`CELLS ${hexes.length} ${hexes.length * 9}`);
for (const h of hexes) lines.push(`8 ${h.join(" ")}`);
lines.push(`CELL_TYPES ${hexes.length}`);
for (let i = 0; i < hexes.length; i++) lines.push("12");
lines.push(`POINT_DATA ${nVerts}`, "SCALARS temp float", "LOOKUP_TABLE default");
for (let v = 0; v < nVerts; v++) lines.push(String(v % 1000));
const text = lines.join("\n");
console.log(`VTK ascii ${(text.length / 1e6).toFixed(1)} MB, ${nVerts.toLocaleString()} points, ${hexes.length.toLocaleString()} hexes`);

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const time = (label, fn) => {
  fn();
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    fn();
    runs.push(performance.now() - t0);
  }
  console.log(`${label}: ${median(runs).toFixed(1)} ms`);
  return median(runs);
};

const tsMs = time("TS parseVtkTs", () => vtk.parseVtkTs(text));
const wasmMs = time("WASM parseVtk (dispatch)", () => vtk.parseVtk(text));
console.log(`speedup: ${(tsMs / wasmMs).toFixed(2)}x`);
