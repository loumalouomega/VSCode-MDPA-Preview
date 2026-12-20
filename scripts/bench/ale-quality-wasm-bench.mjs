#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: ALE temporal element quality
 * (`aleQualitySeries` measure + compare loops), TypeScript vs Rust/WASM, on a
 * 1,000,000-tetrahedron mesh over 2 frames (125,000 nodes, deformed frame).
 *
 * Usage: npm run build:tests && node scripts/bench/ale-quality-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/aleQualityHost.js"));
const ts = require(path.join(root, "out/parser/aleQuality.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmAleQuality) {
  console.error("mdpa-core WASM (with WasmAleQuality) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const G = 50;
const CELLS = 1_000_000;
const G2 = G * G;
const NODES = G * G * G;
const CUBES = (G - 1) ** 3;
const nodeIds = Int32Array.from({ length: NODES }, (_, i) => i + 1);
const coords = new Float32Array(NODES * 3);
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
const entityIds = Int32Array.from({ length: CELLS }, (_, i) => i + 1);
const connectivity = new Int32Array(CELLS * 4);
for (let c = 0; c < CELLS; c++) {
  const cube = c % CUBES;
  const i = cube % (G - 1);
  const j = Math.floor(cube / (G - 1)) % (G - 1);
  const k = Math.floor(cube / ((G - 1) * (G - 1))) % (G - 1);
  const n0 = (k * G2 + j * G + i) + 1;
  connectivity[c * 4] = n0;
  connectivity[c * 4 + 1] = n0 + 1;
  connectivity[c * 4 + 2] = n0 + G;
  connectivity[c * 4 + 3] = n0 + G2;
}
const values0 = new Float64Array(NODES * 3);
const values1 = new Float64Array(NODES * 3);
for (let n = 0; n < NODES; n++) {
  const x = coords[n * 3];
  const y = coords[n * 3 + 1];
  const z = coords[n * 3 + 2];
  values1[n * 3] = x * 0.01;
  values1[n * 3 + 1] = -y * 0.005;
  values1[n * 3 + 2] = z * 0.002;
}
const makeModel = (values) => ({
  nodeCount: NODES,
  nodeIds,
  coords,
  blocks: [{
    kind: "Elements",
    name: "Tet",
    vtkCellType: 10,
    count: CELLS,
    stride: 4,
    entityIds,
    connectivity,
  }],
  subModelParts: [],
  meta: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  fields: [{
    kind: "Nodal",
    variable: "MESH_DISPLACEMENT",
    components: 3,
    ids: nodeIds,
    values,
  }],
});
const model0 = makeModel(values0);
const model1 = makeModel(values1);
const steps = [
  { label: "t0", frameIndex: 0, load: async () => model0 },
  { label: "t1", frameIndex: 1, load: async () => model1 },
];
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = async (f) => {
  await f();
  const times = [];
  let result;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    result = await f();
    times.push(performance.now() - t);
  }
  return [med(times), result];
};
const summary = (r) => ({
  frames: r.frames.map((f) => ({
    elements: f.elements,
    inverted: f.inverted,
    invertedIds: f.invertedIds?.slice(0, 3),
    minMeasureRatio: f.minMeasureRatio,
    minShapeRatio: f.minShapeRatio,
    worstElementId: f.worstElementId,
    error: f.error,
  })),
  worstFrame: r.worstFrame,
  referenceLabel: r.referenceLabel,
  cancelled: r.cancelled,
});
const [wasmMs, wasmResult] = await run(() => host.aleQualitySeries(steps));
const [tsMs, tsResult] = await run(() => ts.aleQualitySeriesTs(steps));
console.log(JSON.stringify({
  elements: CELLS,
  nodes: NODES,
  frames: steps.length,
  results: {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  },
}, null, 2));
