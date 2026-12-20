#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: vector/tensor field coordinate-frame
 * transforms (`transformFieldModel`), TypeScript vs Rust/WASM, on 1,000,000
 * Nodal rows (vector 3-component and 6-component tensor fields).
 *
 * Usage: npm run build:tests && node scripts/bench/transform-field-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const {
  transformFieldModel,
  transformFieldModelTs,
} = require(path.join(root, "out/parser/transformFieldHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmTransformField) {
  console.error("mdpa-core WASM (with WasmTransformField) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  const r = 1 + (i % 100) / 100;
  const th = (i / N) * Math.PI * 2;
  coords[i * 3] = r * Math.cos(th);
  coords[i * 3 + 1] = r * Math.sin(th);
  coords[i * 3 + 2] = (i % 7) * 0.01;
}
const vecVals = new Float64Array(N * 3);
const tenVals = new Float64Array(N * 6);
for (let i = 0; i < N; i++) {
  vecVals[i * 3] = 50;
  vecVals[i * 3 + 1] = -20;
  vecVals[i * 3 + 2] = 10;
  tenVals[i * 6] = 100;
  tenVals[i * 6 + 1] = 50;
  tenVals[i * 6 + 2] = 10;
  tenVals[i * 6 + 3] = 5;
  tenVals[i * 6 + 4] = 2;
  tenVals[i * 6 + 5] = 1;
}
const model = {
  nodeCount: N,
  nodeIds,
  coords,
  blocks: [],
  subModelParts: [],
  meta: [],
  fields: [
    { kind: "Nodal", variable: "U", components: 3, ids: nodeIds, values: vecVals },
    { kind: "Nodal", variable: "S", components: 6, ids: nodeIds, values: tenVals },
  ],
  diagnostics: [],
  is3D: true,
  bounds: { min: [-2, -2, 0], max: [2, 2, 0] },
};
const VOIGT = { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 };
const cases = [
  ["vectorCartesian", { variable: "U", frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0], name: "g" } }],
  ["vectorCylindrical", { variable: "U", frame: { type: "cylindrical", origin: [0, 0, 0], axis: [0, 0, 1], name: "c" } }],
  ["tensorCartesian", { variable: "S", layout: VOIGT, frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0], name: "g" } }],
  ["tensorCylindrical", { variable: "S", layout: VOIGT, frame: { type: "cylindrical", origin: [0, 0, 0], axis: [0, 0, 1], name: "c" } }],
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
const summary = (r) => ({
  output: r.result.output,
  components: r.result.components,
  transformed: r.result.transformed,
  gaps: r.result.gaps,
  lastValue: r.model.fields.at(-1)?.values.at(-1),
  idsLength: r.model.fields.at(-1)?.ids.length,
});
const results = {};
for (const [name, params] of cases) {
  const [wasmMs, wasmResult] = run(() => transformFieldModel(model, params));
  const [tsMs, tsResult] = run(() => transformFieldModelTs(model, params));
  results[name] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ nodes: N, results }, null, 2));
