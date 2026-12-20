#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: particle/sphere block statistics
 * (`sphereStats`), TypeScript vs Rust/WASM, on 1,000,000 one-node particle
 * elements with an Elemental RADIUS field, a Nodal RADIUS field and no field.
 *
 * Usage: npm run build:tests && node scripts/bench/sphere-stats-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/sphereElementsHost.js"));
const ts = require(path.join(root, "out/parser/sphereElements.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmSphereStats) {
  console.error("mdpa-core WASM (with WasmSphereStats) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const N = 1_000_000;
const ids = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  coords[i * 3] = i % 100;
  coords[i * 3 + 1] = (i / 100) % 100;
  coords[i * 3 + 2] = i / 10000;
}
const values = new Float64Array(N);
for (let i = 0; i < N; i++) values[i] = 0.2 + (i % 5) * 0.01;
const base = {
  nodeCount: N,
  nodeIds: ids,
  coords,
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
  is3D: true,
  bounds: { min: [0, 0, 0], max: [100, 100, 100] },
  fields: [],
};
const makeModel = (kind) => ({
  ...base,
  fields: kind === "none"
    ? []
    : [{
        kind,
        variable: "RADIUS",
        components: 1,
        ids,
        values,
      }],
});
const models = {
  "elemental-radius": makeModel("Elemental"),
  "nodal-radius": makeModel("Nodal"),
  "no-radius": makeModel("none"),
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
const results = {};
for (const [name, model] of Object.entries(models)) {
  const [wasmMs, wasmResult] = run(() => host.sphereStats(model));
  const [tsMs, tsResult] = run(() => ts.sphereStatsTs(model));
  results[name] = {
    wasm: wasmResult,
    ts: tsResult,
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ elements: N, results }, null, 2));
