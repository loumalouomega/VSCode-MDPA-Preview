#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: per-ply composite failure indices
 * (`plyFailureModel`), TypeScript vs Rust/WASM, on 1,000,000 Nodal stress rows
 * with 1, 2 and 4 plies.
 *
 * Usage: npm run build:tests && node scripts/bench/ply-failure-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const {
  plyFailureModel,
  plyFailureModelTs,
} = require(path.join(root, "out/parser/plyFailureHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmPlyFailure) {
  console.error("mdpa-core WASM (with WasmPlyFailure) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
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
  coords: new Float32Array(N * 3),
  blocks: [],
  subModelParts: [],
  meta: [],
  fields: [{
    kind: "Nodal", variable: "S", components: 6, ids: nodeIds, values,
  }],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const VOIGT = { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 };
const strength = { Xt: 1000, Xc: 800, Yt: 100, Yc: 120, S: 60 };
const allAngles = [0, 45, -30, 90];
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
  outputs: r.result.outputs.length,
  firstMax: r.model.fields[0]?.values[0],
  firstTw: r.model.fields[1]?.values[0],
  firstRf: r.model.fields[2]?.values[0],
  lastMax: r.model.fields.at(-3)?.values.at(-1),
  idsLength: r.model.fields[0]?.ids.length,
  summary: r.result.summary,
});
const results = {};
for (const plies of [1, 2, 4]) {
  const angles = allAngles.slice(0, plies);
  const params = {
    variable: "S",
    layout: VOIGT,
    angles,
    strengths: angles.map(() => strength),
  };
  const [wasmMs, wasmResult] = run(() => plyFailureModel(model, params));
  const [tsMs, tsResult] = run(() => plyFailureModelTs(model, params));
  results[`${plies}ply`] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ nodes: N, results }, null, 2));
