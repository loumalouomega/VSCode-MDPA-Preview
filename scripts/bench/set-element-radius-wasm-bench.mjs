#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: sphere-element radius setting and
 * rescaling (`setElementRadius`), TypeScript vs Rust/WASM, on 1,000,000
 * one-node particle elements.
 *
 * Usage: npm run build:tests && node scripts/bench/set-element-radius-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/setElementRadiusHost.js"));
const ts = require(path.join(root, "out/parser/setElementRadius.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmSetElementRadius) {
  console.error("mdpa-core WASM (with WasmSetElementRadius) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const ids = Int32Array.from({ length: N }, (_, i) => i + 1);
const base = {
  nodeCount: N,
  nodeIds: ids,
  coords: new Float32Array(N * 3),
  blocks: [{
    kind: "Elements",
    name: "vertex",
    vtkCellType: 1,
    count: N,
    stride: 1,
    entityIds: ids,
    connectivity: ids,
  }],
  subModelParts: [],
  meta: [],
  diagnostics: [],
  fields: [],
  is3D: false,
  bounds: { min: [0, 0, 0], max: [1, 0, 0] },
};
const radiusValues = new Float64Array(N);
for (let i = 0; i < N; i++) radiusValues[i] = 0.5 + (i % 10) * 0.01;
const withRadius = {
  ...base,
  fields: [{
    kind: "Elemental",
    variable: "RADIUS",
    components: 1,
    ids,
    values: radiusValues,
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
const summary = (r) => {
  const f = r.model.fields.at(-1);
  return {
    changed: r.changed,
    created: r.created,
    fields: r.model.fields.length,
    rows: f?.ids.length,
    firstId: f?.ids[0],
    lastId: f?.ids.at(-1),
    first: f?.values[0],
    last: f?.values.at(-1),
  };
};
const cases = [
  ["absolute-create", base, 2, "absolute"],
  ["multiply-existing", withRadius, 2, "multiply"],
  ["absolute-overwrite", withRadius, 2, "absolute"],
];
const results = {};
for (const [name, model, value, mode] of cases) {
  const [wasmMs, wasmResult] = run(() => host.setElementRadius(model, value, mode));
  const [tsMs, tsResult] = run(() => ts.setElementRadiusTs(model, value, mode));
  results[name] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ rows: N, results }, null, 2));
