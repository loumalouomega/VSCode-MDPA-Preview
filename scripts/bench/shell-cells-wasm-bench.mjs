#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: shell surface cell extraction
 * (`shellCells`), TypeScript vs Rust/WASM, on ~1,000,000 nodes and 998,001
 * quad Elements from a 1000x1000 grid.
 *
 * Usage: npm run build:tests && node scripts/bench/shell-cells-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/render/sectionsHost.js"));
const ts = require(path.join(root, "out/parser/render/sections.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js")).loadMdpaWasm();
if (!wasm?.WasmShellCells) {
  console.error("mdpa-core WASM (with WasmShellCells) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 1000;
const ny = 1000;
const n = nx * ny;
const nodeIds = Int32Array.from({ length: n }, (_, i) => i + 1);
const coords = new Float32Array(n * 3);
for (let i = 0; i < n; i++) {
  coords[i * 3] = i % nx;
  coords[i * 3 + 1] = Math.floor(i / nx);
  coords[i * 3 + 2] = 0;
}
const cellCount = (nx - 1) * (ny - 1);
const entityIds = Int32Array.from({ length: cellCount }, (_, i) => i + 1);
const connectivity = new Int32Array(cellCount * 4);
let c = 0;
for (let y = 0; y < ny - 1; y++) {
  for (let x = 0; x < nx - 1; x++) {
    const i = y * nx + x;
    connectivity[c++] = i + 1;
    connectivity[c++] = i + 2;
    connectivity[c++] = i + nx + 2;
    connectivity[c++] = i + nx + 1;
  }
}
const propertyIds = new Int32Array(cellCount).fill(1);
const model = {
  nodeCount: n,
  nodeIds,
  coords,
  blocks: [
    {
      kind: "Elements",
      name: "Shell",
      vtkCellType: 9,
      count: cellCount,
      stride: 4,
      entityIds,
      connectivity,
      propertyIds,
    },
  ],
  subModelParts: [],
  meta: [],
  diagnostics: [],
  is3D: false,
  bounds: { min: [0, 0, 0], max: [nx - 1, ny - 1, 0] },
  fields: [],
  properties: [
    {
      id: 1,
      variables: { THICKNESS: { kind: "number", value: 0.01 } },
      tables: [],
    },
  ],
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
const [wasmMs, wasmResult] = run(() => host.shellCells(model));
const [tsMs, tsResult] = run(() => ts.shellCellsTs(model));
let match =
  wasmResult.skipped === tsResult.skipped &&
  wasmResult.cells.length === tsResult.cells.length &&
  wasmResult.cells.length === cellCount;
if (match && wasmResult.cells.length > 0) {
  for (let i = 0; match && i < tsResult.cells.length; i += 997) {
    const a = wasmResult.cells[i];
    const b = tsResult.cells[i];
    match =
      a.block === b.block &&
      a.index === b.index &&
      a.entityId === b.entityId &&
      a.thickness === b.thickness &&
      a.offset === b.offset &&
      a.corners.length === b.corners.length &&
      a.corners.every((v, k) => v === b.corners[k]) &&
      a.normal.every((v, k) => Math.abs(v - b.normal[k]) <= 1e-12 * Math.max(1, Math.abs(v), Math.abs(b.normal[k])));
  }
}
const summary = (r) => ({
  cells: r.cells.length,
  skipped: r.skipped,
  first: r.cells[0]
    ? {
        index: r.cells[0].index,
        entityId: r.cells[0].entityId,
        corners: r.cells[0].corners,
        normal: r.cells[0].normal,
        thickness: r.cells[0].thickness,
        offset: r.cells[0].offset,
      }
    : null,
  last: r.cells.length
    ? {
        index: r.cells[r.cells.length - 1].index,
        entityId: r.cells[r.cells.length - 1].entityId,
        thickness: r.cells[r.cells.length - 1].thickness,
      }
    : null,
});
console.log(
  JSON.stringify(
    {
      nodes: n,
      cells: cellCount,
      match,
      tsMs: Math.round(tsMs),
      wasmMs: Math.round(wasmMs),
      speedup: +(tsMs / wasmMs).toFixed(2),
      wasm: summary(wasmResult),
      ts: summary(tsResult),
    },
    null,
    2
  )
);
if (!match) process.exit(1);
