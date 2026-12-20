#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: coordinate transforms
 * (`scaleCoords`/`translateCoords`/`rotateCoords`), TypeScript vs Rust/WASM,
 * on a 101^3 = 1,030,301-node grid, both full-mesh and partial (100,000
 * selected nodes) paths.
 *
 * Usage: npm run build:tests && node scripts/bench/transform-coords-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const {
  scaleCoords,
  translateCoords,
  rotateCoords,
} = require(path.join(root, "out/parser/transformCoordsHost.js"));
const {
  scaleCoordsTs,
  translateCoordsTs,
  rotateCoordsTs,
} = require(path.join(root, "out/parser/transformCoords.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmTransformCoords) {
  console.error("mdpa-core WASM (with WasmTransformCoords) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 101;
const np = n ** 3;
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
for (let i = 0; i < np; i++) {
  coords[i * 3] = i % n;
  coords[i * 3 + 1] = (i / np) * 100;
  coords[i * 3 + 2] = i * 0.001;
}
const model = {
  nodeCount: np,
  nodeIds,
  coords,
  blocks: [],
  subModelParts: [],
  meta: [],
  fields: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const selection = new Set(Array.from({ length: 100_000 }, (_, i) => i * 7 + 1));

const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => {
  f();
  const times = [];
  let result;
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    result = f();
    times.push(performance.now() - t);
  }
  return [med(times), result];
};
const summary = (r) => ({
  boundsMin: r.bounds.min,
  boundsMax: r.bounds.max,
  coordsLength: r.coords.length,
  lastCoord: r.coords.at(-1),
});
const cases = [
  ["scale", () => scaleCoords(model, 2, 3, 4), () => scaleCoordsTs(model, 2, 3, 4)],
  ["translate", () => translateCoords(model, 1, 2, 3), () => translateCoordsTs(model, 1, 2, 3)],
  ["rotate", () => rotateCoords(model, "z", 30, 1, 2, 3), () => rotateCoordsTs(model, "z", 30, 1, 2, 3)],
  ["scalePartial", () => scaleCoords(model, 2, 3, 4, selection), () => scaleCoordsTs(model, 2, 3, 4, selection)],
  ["translatePartial", () => translateCoords(model, 1, 2, 3, selection), () => translateCoordsTs(model, 1, 2, 3, selection)],
  ["rotatePartial", () => rotateCoords(model, "z", 30, 1, 2, 3, selection), () => rotateCoordsTs(model, "z", 30, 1, 2, 3, selection)],
];
const results = {};
for (const [name, wasmFn, tsFn] of cases) {
  const [wasmMs, wasmResult] = run(wasmFn);
  const [tsMs, tsResult] = run(tsFn);
  results[name] = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ nodes: np, partialNodes: selection.size, results }, null, 2));
