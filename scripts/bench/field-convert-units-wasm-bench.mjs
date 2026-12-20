#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: kinematic-pressure unit conversion
 * (`convertFieldUnits`), TypeScript vs Rust/WASM, on 1,000,000 scalar rows with
 * explicit density and per-entity density-field multiplication.
 *
 * Usage: npm run build:tests && node scripts/bench/field-convert-units-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/fieldDimensionsHost.js"));
const ts = require(path.join(root, "out/parser/fieldDimensions.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmFieldConvertUnits) {
  console.error("mdpa-core WASM (with WasmFieldConvertUnits) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const ids = Int32Array.from({ length: N }, (_, i) => i + 1);
const values = new Float64Array(N);
const rhoValues = new Float64Array(N);
for (let i = 0; i < N; i++) {
  values[i] = (i % 100) + 1;
  rhoValues[i] = 1.2 + (i % 10) * 0.1;
}
const src = {
  kind: "Nodal",
  variable: "p",
  components: 1,
  ids,
  values,
  dimensions: { exponents: [0, 2, -2, 0, 0, 0, 0] },
};
const rho = {
  kind: "Nodal",
  variable: "RHO",
  components: 1,
  ids,
  values: rhoValues,
  dimensions: { exponents: [1, -3, 0, 0, 0, 0, 0] },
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
const summary = (r) => {
  const f = r.fields.at(-1);
  return {
    changed: r.changed,
    fields: r.fields.length,
    output: f?.variable,
    rows: f?.ids.length,
    firstId: f?.ids[0],
    lastId: f?.ids.at(-1),
    first: f?.values[0],
    last: f?.values.at(-1),
    message: r.message,
  };
};
const cases = [
  ["scalar-density", [src], { variable: "p", density: 1.2 }],
  ["density-field", [src, rho], { variable: "p", densityField: { variable: "RHO" } }],
];
const results = {};
for (const [name, fields, params] of cases) {
  const [wasmMs, wasmResult] = run(() => host.convertFieldUnits(fields, params));
  const [tsMs, tsResult] = run(() => ts.convertFieldUnitsTs(fields, params));
  results[name] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ rows: N, results }, null, 2));
