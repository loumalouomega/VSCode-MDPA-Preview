#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: field histogram range/bin counting
 * (`computeFieldHistogram`), TypeScript vs Rust/WASM, on 1,000,000 rows for
 * scalar fields and 6-component vector fields (magnitude and component).
 *
 * Usage: npm run build:tests && node scripts/bench/field-histogram-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const {
  computeFieldHistogram,
  computeFieldHistogramTs,
} = require(path.join(root, "out/parser/fieldHistogramHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmFieldHistogram) {
  console.error("mdpa-core WASM (with WasmFieldHistogram) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const ids = Int32Array.from({ length: N }, (_, i) => i + 1);
const scalarValues = new Float64Array(N);
const vecValues = new Float64Array(N * 6);
for (let i = 0; i < N; i++) {
  for (let k = 0; k < 6; k++) {
    vecValues[i * 6 + k] = Math.sin(i * 0.001 + k) * 100 + (i % 7);
  }
  scalarValues[i] = Math.sin(i * 0.001) * 100 + (i % 7);
}
const scalar = {
  kind: "Nodal", variable: "S", components: 1, ids, values: scalarValues,
};
const vector = {
  kind: "Nodal", variable: "V", components: 6, ids, values: vecValues,
};
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => {
  f();
  const times = [];
  let result;
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    result = f();
    times.push(performance.now() - t);
  }
  return [med(times), result];
};
const summary = (r) => ({
  total: r.total,
  gaps: r.gaps,
  min: r.min,
  max: r.max,
  bins: r.counts.length,
  counts: r.counts.slice(0, 5),
  edges: r.edges.slice(0, 3),
});
const cases = [
  ["scalar-40", scalar, "mag", 40],
  ["scalar-200", scalar, "mag", 200],
  ["vector-mag-40", vector, "mag", 40],
  ["vector-mag-200", vector, "mag", 200],
  ["vector-comp-40", vector, 2, 40],
  ["vector-comp-200", vector, 2, 200],
];
const results = {};
for (const [name, field, component, bins] of cases) {
  const [wasmMs, wasmResult] = run(() => computeFieldHistogram(field, component, bins));
  const [tsMs, tsResult] = run(() => computeFieldHistogramTs(field, component, bins));
  results[name] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ rows: N, results }, null, 2));
