#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, XML-writer phase: TypeScript vs the
 * Rust/WASM VTK XML writers (.vtu) on a structured ~1M-tet model with
 * pointwise and cell data. Median of 3 runs each (first run warms the JIT/WASM).
 *
 * Usage: npm run build:tests && node scripts/bench/vtk-xml-writer-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const writer = require(path.join(root, "out/parser/writers/vtkXmlWriter.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmVtkXmlWriter) {
  console.error("mdpa-core WASM (with WasmVtkXmlWriter) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

// ~63^3 hexes x 5 tets = ~1.25M tets, comparable to the Dec probe's 1M-tet baseline.
const nx = 63, ny = 63, nz = 63;
const id = (i, j, k) => 1 + i + (nx + 1) * (j + (ny + 1) * k);
const nodeCount = (nx + 1) * (ny + 1) * (nz + 1);
const nodeIds = new Int32Array(nodeCount);
const coords = new Float32Array(nodeCount * 3);
for (let k = 0; k <= nz; k++)
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const n = id(i, j, k) - 1;
      nodeIds[n] = n + 1;
      coords.set([i * 0.01, j * 0.01, k * 0.25], n * 3);
    }
const conn = [];
for (let k = 0; k < nz; k++)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const n = [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)];
      for (const t of [[0, 1, 2, 5], [0, 2, 3, 7], [0, 4, 5, 7], [6, 5, 2, 7], [0, 5, 2, 7]]) conn.push(...t.map((x) => n[x]));
    }
const nCells = conn.length / 4;
const cells = (values) => Float64Array.from(values);
const model = {
  nodeCount,
  nodeIds,
  coords,
  blocks: [{
    kind: "Elements",
    name: "Element3D4N",
    vtkCellType: 10,
    count: nCells,
    stride: 4,
    entityIds: Int32Array.from({ length: nCells }, (_, i) => i + 1),
    connectivity: Int32Array.from(conn),
  }],
  subModelParts: [],
  meta: [],
  fields: [
    {
      kind: "Nodal", variable: "TEMPERATURE", components: 1,
      ids: nodeIds,
      values: cells(Array.from({ length: nodeCount }, (_, i) => (i % 1000) * 0.37)),
    },
    {
      kind: "Elemental", variable: "PRESSURE", components: 1,
      ids: Int32Array.from({ length: nCells }, (_, i) => i + 1),
      values: cells(Array.from({ length: nCells }, (_, i) => (i % 977) * -0.125)),
    },
  ],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 25] },
};
console.log(`model: ${nodeCount.toLocaleString()} nodes, ${nCells.toLocaleString()} tets`);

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

const tsMs = time("TS writeVtuTs", () => writer.writeVtuTs(model));
const wasmMs = time("WASM writeVtu (dispatch)", () => writer.writeVtu(model));
console.log(`speedup: ${(tsMs / wasmMs).toFixed(2)}x`);
