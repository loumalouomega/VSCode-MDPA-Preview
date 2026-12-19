#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: ASME stress linearisation along a
 * two-point path (barycentric nodal sampling, membrane/bending/peak split and
 * von Mises summaries), TypeScript vs Rust/WASM, on a 998,250-tetrahedron
 * mesh (55^3 cubes, 175,616 nodes, 6-component nodal stress field) with 51
 * samples along the path.
 *
 * Usage: npm run build:tests && node scripts/bench/stress-linearize-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { linearizeStressAlongPath, linearizeStressAlongPathTs } = require(path.join(root, "out/parser/sectionResultantHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmStressLinearization) {
  console.error("mdpa-core WASM (with WasmStressLinearization) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 55;
const np = (n + 1) ** 3;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
const stress = new Float64Array(np * 6);
for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
  const p = idx(i, j, k) - 1;
  const x = i / n, y = j / n, z = k / n;
  coords[p * 3] = x; coords[p * 3 + 1] = y; coords[p * 3 + 2] = z;
  stress[p * 6] = 10 + x; stress[p * 6 + 1] = 2 + y; stress[p * 6 + 2] = -1 + z;
  stress[p * 6 + 3] = 0.5; stress[p * 6 + 4] = 0.2; stress[p * 6 + 5] = 0.3;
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
const model = {
  nodeCount: np,
  nodeIds,
  coords,
  blocks: [{ kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4, entityIds, connectivity }],
  subModelParts: [],
  meta: [],
  fields: [{ kind: "Nodal", variable: "STRESS", components: 6, ids: nodeIds, values: stress }],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const params = { points: [[0.2, 0.5, 0.5], [0.8, 0.5, 0.5]], variable: "STRESS", samples: 51 };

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

const [tWasm, rWasm] = await run(() => linearizeStressAlongPath(model, params));
const [tTs, rTs] = await run(() => linearizeStressAlongPathTs(model, params));
console.log(JSON.stringify({
  cells: nc,
  nodes: np,
  samples: rWasm.sampleCount,
  coveredWasm: rWasm.covered,
  coveredTs: rTs.covered,
  membraneWasm: rWasm.membrane.components,
  membraneTs: rTs.membrane.components,
  peakMaxWasm: rWasm.peakMaxVonMises,
  peakMaxTs: rTs.peakMaxVonMises,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
