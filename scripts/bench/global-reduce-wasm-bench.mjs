#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: field global reductions
 * (`computeGlobal`/`reduceValues`), TypeScript vs Rust/WASM, on 1,000,000
 * scalar rows and 3-component vector rows across all reductions.
 *
 * Usage: npm run build:tests && node scripts/bench/global-reduce-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/globalReduceHost.js"));
const ts = require(path.join(root, "out/parser/globalReduce.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.reduceFieldValues) {
  console.error("mdpa-core WASM (with reduceFieldValues) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const scalarValues = new Float64Array(N);
const vectorValues = new Float64Array(N * 3);
for (let i = 0; i < N; i++) {
  const v = Math.sin(i * 0.001) * 100 + (i % 7);
  scalarValues[i] = v;
  vectorValues[i * 3] = v;
  vectorValues[i * 3 + 1] = 1;
  vectorValues[i * 3 + 2] = 2;
}
const makeModel = (variable, components, values) => ({
  nodeCount: N,
  nodeIds,
  coords: new Float32Array(N * 3),
  blocks: [],
  subModelParts: [],
  meta: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  fields: [{
    kind: "Nodal", variable, components, ids: nodeIds, values,
  }],
});
const models = {
  scalar: makeModel("T", 1, scalarValues),
  vector: makeModel("V", 3, vectorValues),
};
const reductions = [
  "min", "max", "minAbs", "maxAbs", "mean", "std",
  "median", "sum", "count", "q1", "q3", "iqr",
];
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
const results = {};
for (const [kind, model] of Object.entries(models)) {
  const variable = kind === "scalar" ? "T" : "V";
  const perReduction = {};
  for (const reduction of reductions) {
    const spec = { kind: "Nodal", variable, reduction };
    const [wasmMs, wasmValue] = run(() => host.computeGlobal(model, spec));
    const [tsMs, tsValue] = run(() => ts.computeGlobalTs(model, spec));
    perReduction[reduction] = {
      value: wasmValue,
      tsValue,
      tsMs: Math.round(tsMs),
      wasmMs: Math.round(wasmMs),
      speedup: +(tsMs / wasmMs).toFixed(2),
    };
  }
  results[kind] = perReduction;
}
console.log(JSON.stringify({ rows: N, results }, null, 2));
