#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: frequency-response peak evaluation
 * (`frequencyResponseTable`), TypeScript vs Rust/WASM, on 1,000,000
 * node-frame rows (10 frames x 100,000 nodes) with 3-component real/imaginary
 * harmonic fields.
 *
 * Usage: npm run build:tests && node scripts/bench/frequency-response-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/frequencyResponseHost.js"));
const ts = require(path.join(root, "out/parser/frequencyResponse.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmFrequencyPeak) {
  console.error("mdpa-core WASM (with WasmFrequencyPeak) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

function makeFrames(N, F) {
  const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
  const coords = new Float32Array(N * 3);
  const frames = [];
  for (let f = 0; f < F; f++) {
    const re = new Float64Array(N * 3);
    const im = new Float64Array(N * 3);
    for (let i = 0; i < N; i++) {
      const v = Math.sin(i * 0.001 + f * 0.01) + f * 0.001;
      re[i * 3] = v;
      re[i * 3 + 1] = v * 0.5;
      re[i * 3 + 2] = v * 0.2;
      im[i * 3] = 1;
      im[i * 3 + 1] = -1;
      im[i * 3 + 2] = 0.5;
    }
    const model = {
      nodeCount: N,
      nodeIds,
      coords,
      blocks: [],
      subModelParts: [],
      meta: [],
      diagnostics: [],
      is3D: true,
      bounds: { min: [0, 0, 0], max: [1, 1, 1] },
      fields: [
        { kind: "Nodal", variable: "U_REAL", components: 3, ids: nodeIds, values: re },
        { kind: "Nodal", variable: "U_IMAG", components: 3, ids: nodeIds, values: im },
      ],
    };
    frames.push({ label: String(f + 1), frameIndex: f, model });
  }
  return frames;
}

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
  regions: r.length,
  rows: r[0]?.rows.length,
  peakFrame: r[0]?.peak?.frameIndex,
  firstDisp: r[0]?.rows[0]?.displacementPeak,
  lastDisp: r[0]?.rows.at(-1)?.displacementPeak,
  lastAccel: r[0]?.rows.at(-1)?.accelerationPeak,
  frequency: r[0]?.rows.at(-1)?.frequencyHz,
});
const cases = [
  ["10x100k", makeFrames(100000, 10)],
  ["1x1M", makeFrames(1000000, 1)],
];
const results = {};
for (const [name, frames] of cases) {
  const [wasmMs, wasmResult] = run(() => host.frequencyResponseTable(frames, {}));
  const [tsMs, tsResult] = run(() => ts.frequencyResponseTableTs(frames, {}));
  results[name] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ results }, null, 2));
