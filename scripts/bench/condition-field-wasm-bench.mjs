#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: field value conditioning
 * (`conditionFieldModel`), TypeScript vs Rust/WASM, on 1,000,000 Nodal
 * 3-component rows across clamp/normalize/standardize in component and
 * magnitude scopes.
 *
 * Usage: npm run build:tests && node scripts/bench/condition-field-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const {
  conditionFieldModel,
  conditionFieldModelTs,
} = require(path.join(root, "out/parser/fieldManageHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmConditionField) {
  console.error("mdpa-core WASM (with WasmConditionField) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const C = 6;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const values = new Float64Array(N * C);
for (let i = 0; i < N; i++) {
  for (let k = 0; k < C; k++) {
    values[i * C + k] = Math.sin(i * 0.001 + k) * 100 + (i % 7);
  }
}
const model = {
  nodeCount: N,
  nodeIds,
  coords: new Float32Array(N * 3),
  blocks: [],
  subModelParts: [],
  meta: [],
  fields: [{
    kind: "Nodal", variable: "V", components: C, ids: nodeIds, values,
  }],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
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
  conditioned: r.conditioned,
  message: r.message,
  stats: r.stats?.map((s) => ({
    min: s.min, max: s.max, mean: s.mean, std: s.std,
  })),
  first: r.model.fields[0]?.values[0],
  last: r.model.fields[0]?.values.at(-1),
});
const results = {};
const cases = [
  ["clamp", "component", "ignore"],
  ["normalize", "component", "ignore"],
  ["standardize", "component", "ignore"],
  ["clamp", "magnitude", "replace"],
  ["normalize", "magnitude", "replace"],
  ["standardize", "magnitude", "ignore"],
];
for (const [mode, scope, nanPolicy] of cases) {
  const params = {
    kind: "Nodal",
    variable: "V",
    mode,
    scope,
    nanPolicy,
    lo: 0,
    hi: 1,
  };
  const [wasmMs, wasmResult] = run(() => conditionFieldModel(model, params));
  const [tsMs, tsResult] = run(() => conditionFieldModelTs(model, params));
  results[`${mode}-${scope}`] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ rows: N, components: C, results }, null, 2));
