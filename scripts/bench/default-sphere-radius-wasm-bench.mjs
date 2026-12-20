#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: default sphere/particle display
 * radius (`defaultSphereRadius`), TypeScript vs Rust/WASM, on a 1,000,000
 * particle lattice (100 x 100 x 100, unit spacing).
 *
 * Usage: npm run build:tests && node scripts/bench/default-sphere-radius-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/sphereElementsHost.js"));
const ts = require(path.join(root, "out/parser/sphereElements.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmDefaultSphereRadius) {
  console.error("mdpa-core WASM (with WasmDefaultSphereRadius) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const G = 100;
const N = G * G * G;
const G2 = G * G;
const ids = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
for (let k = 0; k < G; k++) {
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const id = k * G2 + j * G + i;
      coords[id * 3] = i;
      coords[id * 3 + 1] = j;
      coords[id * 3 + 2] = k;
    }
  }
}
const model = {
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
  fields: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [G - 1, G - 1, G - 1] },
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
const [wasmMs, wasmRadius] = run(() => host.defaultSphereRadius(model));
const [tsMs, tsRadius] = run(() => ts.defaultSphereRadiusTs(model));
console.log(JSON.stringify({
  particles: N,
  results: {
    wasm: { radius: wasmRadius },
    ts: { radius: tsRadius },
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  },
}, null, 2));
