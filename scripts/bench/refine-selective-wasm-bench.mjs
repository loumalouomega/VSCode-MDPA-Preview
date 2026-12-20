#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: selective red/green simplex
 * refinement (`refineModel` with a `select` selector), TypeScript vs Rust/WASM,
 * on a 998,250-tetrahedron mesh (55^3 cubes, 175,616 nodes) selecting 100,
 * 1,000 and 10,000 scattered Element ids.
 *
 * Usage: npm run build:tests && node scripts/bench/refine-selective-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { refineModel, refineModelTs } = require(path.join(root, "out/parser/refineMeshHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmRefineSelective) {
  console.error("mdpa-core WASM (with WasmRefineSelective) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 55;
const np = (n + 1) ** 3;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
for (let k = 0; k <= n; k++)
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const p = idx(i, j, k) - 1;
      coords[p * 3] = i / n;
      coords[p * 3 + 1] = j / n;
      coords[p * 3 + 2] = k / n;
    }
const tetLocal = [
  [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6],
  [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6],
];
const nc = n ** 3 * 6;
const entityIds = new Int32Array(nc);
const connectivity = new Int32Array(nc * 4);
let c = 0;
for (let k = 0; k < n; k++)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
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
  blocks: [{
    kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4,
    entityIds, connectivity,
  }],
  subModelParts: [],
  meta: [],
  fields: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};

const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => {
  f();
  const ts = [];
  let r;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    r = f();
    ts.push(performance.now() - t);
  }
  return [med(ts), r];
};
const summary = (r) => ({
  selectedCells: r.selectedCells,
  redCells: r.redCells,
  greenCells: r.greenCells,
  producedCells: r.producedCells,
  addedNodes: r.addedNodes,
  closurePasses: r.closurePasses,
  degeneratedToUniform: r.degeneratedToUniform,
  outNodes: r.model.nodeCount,
  outCells: r.model.blocks[0].count,
  lastConn: r.model.blocks[0].connectivity.at(-1),
});

const cases = [];
for (const selCount of [100, 1000, 10000]) {
  const ids = [];
  for (let i = 0; i < selCount; i++) ids.push(1 + Math.floor((i * nc) / selCount));
  const params = { select: { by: "ids", kind: "Elements", ids } };
  const [tWasm, rWasm] = run(() => refineModel(model, params));
  const [tTs, rTs] = run(() => refineModelTs(model, params));
  cases.push({
    selected: selCount,
    wasm: summary(rWasm),
    ts: summary(rTs),
    tsMs: Math.round(tTs),
    wasmMs: Math.round(tWasm),
    speedup: +(tTs / tWasm).toFixed(2),
  });
}
console.log(JSON.stringify({ cells: nc, nodes: np, cases }, null, 2));
