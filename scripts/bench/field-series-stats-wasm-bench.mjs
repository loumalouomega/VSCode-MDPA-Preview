#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: streaming temporal field statistics
 * (`temporalStatisticsSeries`), TypeScript vs Rust/WASM, on 1,000,000
 * entity-frame rows (10 frames x 100,000 entities) for scalar, vector-magnitude
 * and vector-component fields.
 *
 * Usage: npm run build:tests && node scripts/bench/field-series-stats-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/fieldSeriesStatsHost.js"));
const ts = require(path.join(root, "out/parser/fieldSeriesStats.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmTemporalStats) {
  console.error("mdpa-core WASM (with WasmTemporalStats) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const FRAMES = 10;
const ENTITIES = 100_000;
const ROWS = FRAMES * ENTITIES;

function buildSteps(components) {
  const ids = Int32Array.from({ length: ENTITIES }, (_, i) => i + 1);
  const steps = [];
  for (let f = 0; f < FRAMES; f++) {
    const values = new Float64Array(ENTITIES * components);
    for (let i = 0; i < ENTITIES; i++) {
      for (let k = 0; k < components; k++) {
        values[i * components + k] = Math.sin(i * 0.001 + f * 0.1 + k) + f;
      }
    }
    const frame = {
      nodeCount: ENTITIES,
      nodeIds: ids,
      coords: new Float32Array(ENTITIES * 3),
      blocks: [],
      subModelParts: [],
      meta: [],
      diagnostics: [],
      is3D: true,
      bounds: { min: [0, 0, 0], max: [1, 1, 1] },
      fields: [{
        kind: "Nodal", variable: "T", components, ids, values,
      }],
    };
    steps.push({
      label: String(f * 0.1),
      frameIndex: f,
      load: async () => frame,
    });
  }
  return steps;
}

const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = async (f, iterations = 3) => {
  await f();
  const times = [];
  let result;
  for (let i = 0; i < iterations; i++) {
    const t = performance.now();
    result = await f();
    times.push(performance.now() - t);
  }
  return [med(times), result];
};
const summary = (r) => ({
  frameCount: r.frameCount,
  gapCount: r.gapCount,
  missingFieldFrames: r.missingFieldFrames,
  fields: r.fields.length,
  firstMin: r.fields[0]?.values[0],
  firstMean: r.fields[3]?.values[0],
  firstRms: r.fields[5]?.values[0],
  lastMax: r.fields[1]?.values.at(-1),
  summary: r.summary,
});
const cases = [
  ["scalar-1M", buildSteps(1), "mag"],
  ["vector-mag-1M", buildSteps(3), "mag"],
  ["vector-comp-1M", buildSteps(3), 1],
];
const results = {};
for (const [name, steps, component] of cases) {
  const spec = { kind: "Nodal", variable: "T", component };
  const [wasmMs, wasmResult] = await run(() => host.temporalStatisticsSeries(steps, spec));
  const [tsMs, tsResult] = await run(() => ts.temporalStatisticsSeriesTs(steps, spec));
  results[name] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ frames: FRAMES, entities: ENTITIES, rows: ROWS, results }, null, 2));
