#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: formula cell selection
 * (`formulaCells`), TypeScript vs Rust/WASM, on 1,000,000 nodes and 250,000
 * four-node Elements for all/any/centroid rules.
 *
 * Usage: npm run build:tests && node scripts/bench/formula-select-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/formulaSelectHost.js"));
const ts = require(path.join(root, "out/parser/formulaSelect.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmFormulaSelect) {
  console.error("mdpa-core WASM (with WasmFormulaSelect) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const CELLS = 250_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
const temp = new Float64Array(N);
for (let i = 0; i < N; i++) {
  coords[i * 3] = i % 100;
  coords[i * 3 + 1] = (i / 100) % 100;
  coords[i * 3 + 2] = i / 10000;
  temp[i] = i % 300;
}
const entityIds = Int32Array.from({ length: CELLS }, (_, i) => i + 1);
const connectivity = new Int32Array(CELLS * 4);
for (let c = 0; c < CELLS; c++) {
  const b = c * 4;
  connectivity[b] = (c % N) + 1;
  connectivity[b + 1] = ((c + 1) % N) + 1;
  connectivity[b + 2] = ((c + 2) % N) + 1;
  connectivity[b + 3] = ((c + 3) % N) + 1;
}
const model = {
  nodeCount: N,
  nodeIds,
  coords,
  blocks: [{
    kind: "Elements",
    name: "Tet",
    vtkCellType: 10,
    count: CELLS,
    stride: 4,
    entityIds,
    connectivity,
  }],
  subModelParts: [],
  meta: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [100, 100, 100] },
  fields: [{
    kind: "Nodal", variable: "TEMP", components: 1, ids: nodeIds, values: temp,
  }],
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
const summary = (r) => ({
  nodes: r.nodes.size,
  elements: r.kinds.Elements.size,
  conditions: r.kinds.Conditions.size,
  geometries: r.kinds.Geometries.size,
  reason: r.reason,
});
const cases = [
  ["all-x", "x < 50", "all"],
  ["any-x-temp", "x < 50 && TEMP > 100", "any"],
  ["centroid-x", "x > 20 && x < 80", "centroid"],
];
const results = {};
for (const [name, expr, rule] of cases) {
  const [wasmMs, wasmResult] = run(() => host.formulaCells(model, expr, rule));
  const [tsMs, tsResult] = run(() => ts.formulaCellsTs(model, expr, rule));
  results[name] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ nodes: N, cells: CELLS, results }, null, 2));
