#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: safety-factor / utilisation stress
 * checks (`limitCheckModel`), TypeScript vs Rust/WASM, on 1,000,000 Nodal rows
 * with a 6-component stress tensor, full-node SubModelPart allowable and all
 * three equivalent-stress measures.
 *
 * Usage: npm run build:tests && node scripts/bench/limit-check-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const {
  limitCheckModel,
  limitCheckModelTs,
} = require(path.join(root, "out/parser/limitCheckHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmLimitCheck) {
  console.error("mdpa-core WASM (with WasmLimitCheck) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
const values = new Float64Array(N * 6);
for (let i = 0; i < N; i++) {
  values[i * 6] = 100 + (i % 10);
  values[i * 6 + 1] = 50;
  values[i * 6 + 2] = 10;
  values[i * 6 + 3] = 5;
  values[i * 6 + 4] = 2;
  values[i * 6 + 5] = 1;
}
const model = {
  nodeCount: N,
  nodeIds,
  coords,
  blocks: [],
  subModelParts: [{
    name: "All", path: "All", nodeIds: Int32Array.from(nodeIds),
    elementIds: new Int32Array(0), conditionIds: new Int32Array(0),
    geometryIds: new Int32Array(0), constraintIds: new Int32Array(0), children: [],
  }],
  meta: [],
  fields: [{
    kind: "Nodal", variable: "S", components: 6, ids: nodeIds, values,
  }],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const VOIGT = { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 };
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
  safety: r.model.fields.at(-2)?.values[0],
  utilisation: r.model.fields.at(-1)?.values[0],
  safetyLast: r.model.fields.at(-2)?.values.at(-1),
  result: {
    computed: r.result.computed,
    capped: r.result.capped,
    gaps: r.result.gaps,
    exceeding: r.result.exceeding,
    minSafetyFactor: r.result.minSafetyFactor,
    maxUtilisation: r.result.maxUtilisation,
  },
});
const results = {};
for (const measure of ["vonMises", "tresca", "principalMax"]) {
  const params = {
    variable: "S",
    layout: VOIGT,
    allowables: { All: 100 },
    measure,
  };
  const [wasmMs, wasmResult] = run(() => limitCheckModel(model, params));
  const [tsMs, tsResult] = run(() => limitCheckModelTs(model, params));
  results[measure] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ nodes: N, results }, null, 2));
