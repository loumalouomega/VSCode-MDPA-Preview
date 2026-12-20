#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: predicted-vs-reference field
 * comparison, TypeScript vs Rust/WASM, on 1,000,000 three-component Nodal
 * rows.
 *
 * Usage: npm run build:tests && node scripts/bench/predicted-field-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { comparePredictionModels } = require(path.join(root, "out/parser/predictedFieldHost.js"));
const { comparePredictionModelsTs } = require(path.join(root, "out/parser/predictedField.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmPredictionCompare) {
  console.error("mdpa-core WASM (with WasmPredictionCompare) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 1000000;
const ids = Int32Array.from({ length: n }, (_, i) => i + 1);
const refValues = new Float64Array(n * 3);
const predValues = new Float64Array(n * 3);
for (let i = 0; i < n; i++) {
  refValues[i * 3] = i * 0.001;
  refValues[i * 3 + 1] = (i % 1000) * 0.01;
  refValues[i * 3 + 2] = (i % 97) * 0.1;
  predValues[i * 3] = refValues[i * 3] + (i % 7) * 1e-5;
  predValues[i * 3 + 1] = refValues[i * 3 + 1] - (i % 3) * 1e-4;
  predValues[i * 3 + 2] = refValues[i * 3 + 2] + 0.001;
}
const make = (field) => ({
  nodeCount: n, nodeIds: ids, coords: new Float32Array(0),
  blocks: [], subModelParts: [], meta: [], fields: [field],
  diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [1, 1, 1] },
});
const reference = make({ kind: "Nodal", variable: "T", components: 3, ids, values: refValues });
const predicted = make({ kind: "Nodal", variable: "T_pred", components: 3, ids, values: predValues });
const spec = { variable: "T" };

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => comparePredictionModels(reference, predicted, spec));
const [tTs, rTs] = run(() => comparePredictionModelsTs(reference, predicted, spec));
console.log(JSON.stringify({
  rows: n,
  matchedWasm: rWasm.comparison.metrics?.matchedEntities,
  matchedTs: rTs.comparison.metrics?.matchedEntities,
  rmseWasm: rWasm.comparison.metrics?.rmse,
  rmseTs: rTs.comparison.metrics?.rmse,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
