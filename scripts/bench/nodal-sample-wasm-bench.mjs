#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: barycentric Nodal field sampling
 * (`sampleNodalFieldAt`) and the path probe built on it (`probeAlongPath`),
 * TypeScript vs Rust/WASM, on a 998,250-tetrahedron mesh (55^3 cubes, 175,616
 * nodes, 3-component Nodal field) sampled at 101 points along a path.
 *
 * Usage: npm run build:tests && node scripts/bench/nodal-sample-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/meshCompareHost.js"));
const pathProbe = require(path.join(root, "out/parser/pathProbe.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmNodalFieldSample) {
  console.error("mdpa-core WASM (with WasmNodalFieldSample) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 55;
const np = (n + 1) ** 3;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
const values = new Float64Array(np * 3);
for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
  const p = idx(i, j, k) - 1;
  coords[p * 3] = i / n; coords[p * 3 + 1] = j / n; coords[p * 3 + 2] = k / n;
  values[p * 3] = Math.sin(i * 0.05);
  values[p * 3 + 1] = Math.cos(j * 0.04);
  values[p * 3 + 2] = 1 + k / n;
}
const tetLocal = [[0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6]];
const nc = n ** 3 * 6;
const entityIds = new Int32Array(nc);
const connectivity = new Int32Array(nc * 4);
let c = 0;
for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const v = [
    idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
    idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
  ];
  for (const t of tetLocal) {
    entityIds[c] = c + 1;
    for (let q = 0; q < 4; q++) connectivity[c * 4 + q] = v[t[q]];
    c++;
  }
}
const field = { kind: "Nodal", variable: "VELOCITY", components: 3, ids: nodeIds, values };
const model = {
  nodeCount: np,
  nodeIds,
  coords,
  blocks: [{ kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4, entityIds, connectivity }],
  subModelParts: [],
  meta: [],
  fields: [field],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const sampleCount = 101;
const points = new Float64Array(sampleCount * 3);
for (let i = 0; i < sampleCount; i++) {
  const t = i / (sampleCount - 1);
  points[i * 3] = 0.2 + 0.6 * t; points[i * 3 + 1] = 0.5; points[i * 3 + 2] = 0.5;
}
const probeParams = { points: [[0.2, 0.5, 0.5], [0.8, 0.5, 0.5]], samples: sampleCount, variable: "VELOCITY" };

const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = async (f) => {
  await f();
  const ts = [];
  let r;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    r = await f();
    ts.push(performance.now() - t);
  }
  return [med(ts), r];
};

const [tSampleWasm, sWasm] = await run(() => host.sampleNodalFieldAt(model, field, points));
const [tSampleTs, sTs] = await run(() => host.sampleNodalFieldAtTs(model, field, points));
const [tProbeWasm, pWasm] = await run(() => pathProbe.probeAlongPath(model, probeParams));
const [tProbeTs, pTs] = await run(() => pathProbe.probeAlongPathTs(model, probeParams));
const covered = (a) => Array.from(a).reduce((x, y) => x + y, 0);
console.log(JSON.stringify({
  cells: nc,
  nodes: np,
  samples: sampleCount,
  components: 3,
  coveredSampleWasm: covered(sWasm.covered),
  coveredSampleTs: covered(sTs.covered),
  coveredProbeWasm: pWasm.covered,
  coveredProbeTs: pTs.covered,
  sampleTsMs: Math.round(tSampleTs),
  sampleWasmMs: Math.round(tSampleWasm),
  sampleSpeedup: +(tSampleTs / tSampleWasm).toFixed(2),
  probeTsMs: Math.round(tProbeTs),
  probeWasmMs: Math.round(tProbeWasm),
  probeSpeedup: +(tProbeTs / tProbeWasm).toFixed(2),
}, null, 2));
