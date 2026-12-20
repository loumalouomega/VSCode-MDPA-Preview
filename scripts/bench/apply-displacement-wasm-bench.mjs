#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: nodal displacement application and
 * bounds recomputation (`applyDisplacementModel`), TypeScript vs Rust/WASM, on
 * 1,000,000 nodes with a 3-component Nodal field.
 *
 * Usage: npm run build:tests && node scripts/bench/apply-displacement-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const {
  applyDisplacementModel,
  applyDisplacementModelTs,
} = require(path.join(root, "out/parser/applyDisplacementHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmApplyDisplacement) {
  console.error("mdpa-core WASM (with WasmApplyDisplacement) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  coords[i * 3] = i % 100;
  coords[i * 3 + 1] = (i % 1000) * 0.1;
  coords[i * 3 + 2] = (i % 7) * 0.01;
}
const values = new Float64Array(N * 3);
for (let i = 0; i < N; i++) {
  values[i * 3] = 0.1;
  values[i * 3 + 1] = -0.2;
  values[i * 3 + 2] = 0.05;
}
const model = {
  nodeCount: N,
  nodeIds,
  coords,
  blocks: [],
  subModelParts: [],
  meta: [],
  fields: [
    {
      kind: "Nodal", variable: "U", components: 3, ids: nodeIds, values,
    },
  ],
  diagnostics: [],
  is3D: true,
  bounds: { min: [-2, -2, 0], max: [2, 2, 0] },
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
  moved: r.result.moved,
  coords: r.model.coords.length,
  firstCoord: r.model.coords[0],
  lastCoord: r.model.coords.at(-1),
  bounds: r.model.bounds,
  summary: r.result.summary,
});

const [tWasm, rWasm] = run(() => applyDisplacementModel(model, { variable: "U", scale: 2 }));
const [tTs, rTs] = run(() => applyDisplacementModelTs(model, { variable: "U", scale: 2 }));
console.log(JSON.stringify({
  nodes: N,
  wasm: summary(rWasm),
  ts: summary(rTs),
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
