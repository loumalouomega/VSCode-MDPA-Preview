#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: threshold cell selection
 * (`thresholdCells`), TypeScript vs Rust/WASM, on 1,000,000 four-node Elements
 * with scalar Nodal (all/any) and Elemental fields.
 *
 * Usage: npm run build:tests && node scripts/bench/threshold-cells-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/thresholdCellsHost.js"));
const ts = require(path.join(root, "out/parser/thresholdCells.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmThresholdCells) {
  console.error("mdpa-core WASM (with WasmThresholdCells) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const entityIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const connectivity = new Int32Array(N * 4);
for (let c = 0; c < N; c++) {
  const base = c * 4;
  connectivity[base] = (c % N) + 1;
  connectivity[base + 1] = ((c + 1) % N) + 1;
  connectivity[base + 2] = ((c + 2) % N) + 1;
  connectivity[base + 3] = ((c + 3) % N) + 1;
}
const nodeValues = new Float64Array(N);
const elemValues = new Float64Array(N);
for (let i = 0; i < N; i++) {
  nodeValues[i] = i % 100;
  elemValues[i] = i % 100;
}
const model = {
  nodeCount: N,
  nodeIds,
  coords: new Float32Array(N * 3),
  blocks: [{
    kind: "Elements",
    name: "Tet",
    vtkCellType: 10,
    count: N,
    stride: 4,
    entityIds,
    connectivity,
  }],
  subModelParts: [],
  meta: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  fields: [],
};
const nodalField = {
  kind: "Nodal", variable: "T", components: 1, ids: nodeIds, values: nodeValues,
};
const elemField = {
  kind: "Elemental", variable: "E", components: 1, ids: entityIds, values: elemValues,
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
  elements: r.elementIds.length,
  conditions: r.conditionIds.length,
  first: r.elementIds[0],
  last: r.elementIds.at(-1),
});
const cases = [
  ["nodal-all", nodalField, "mag", [20, 60], "all"],
  ["nodal-any", nodalField, "mag", [20, 60], "any"],
  ["elemental", elemField, "mag", [20, 60], "all"],
];
const results = {};
for (const [name, field, component, range, rule] of cases) {
  const [wasmMs, wasmResult] = run(() => host.thresholdCells(model, field, component, range, rule));
  const [tsMs, tsResult] = run(() => ts.thresholdCellsTs(model, field, component, range, rule));
  results[name] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ cells: N, nodes: N, results }, null, 2));
