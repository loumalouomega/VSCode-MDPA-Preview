#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: MMG harvest regrouping/model rebuild
 * (`rebuildModel`), TypeScript vs Rust/WASM, on a synthetic 998,250-tetrahedron
 * harvest (175,616 nodes, one original block + one SubModelPart).
 *
 * Usage: npm run build:tests && node scripts/bench/remesh-rebuild-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const {
  rebuildModel,
  rebuildModelTs,
} = require(path.join(root, "out/parser/remeshHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmRemeshRebuild) {
  console.error("mdpa-core WASM (with WasmRemeshRebuild) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 55;
const np = (n + 1) ** 3;
const nc = n ** 3 * 6;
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
const entityIds = Int32Array.from({ length: nc }, (_, i) => i + 1);
const connectivity = new Int32Array(nc * 4);
const tl = [
  [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6],
  [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6],
];
let c = 0;
for (let k = 0; k < n; k++)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const v = [
        idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
        idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
      ];
      for (const t of tl) {
        for (let q = 0; q < 4; q++) connectivity[c * 4 + q] = v[t[q]];
        c++;
      }
    }
const block = {
  kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4,
  entityIds, connectivity,
};
const model = {
  nodeCount: np,
  nodeIds,
  coords,
  blocks: [block],
  subModelParts: [{
    name: "All", path: "All", nodeIds: Int32Array.from(nodeIds),
    elementIds: Int32Array.from(entityIds),
    conditionIds: new Int32Array(0), geometryIds: new Int32Array(0),
    constraintIds: new Int32Array(0), children: [],
  }],
  meta: [],
  fields: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const staged = {
  kind: "mmg3d",
  np,
  coords: new Float64Array(np * 3),
  origIds: nodeIds,
  cats: {},
  refInfo: new Map([[1, { block, smpPaths: ["All"] }]]),
  maxRef: 1,
  z0: 0,
  warnings: [],
};
const harvest = {
  np,
  coords: Float64Array.from(coords),
  cats: {
    tets: { conn: connectivity, refs: new Int32Array(nc).fill(1) },
  },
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
  nodes: r.model.nodeCount,
  blocks: r.model.blocks.length,
  cells: r.model.blocks.reduce((sum, b) => sum + b.count, 0),
  firstBlock: r.model.blocks[0]?.name,
  lastConn: r.model.blocks.at(-1)?.connectivity.at(-1),
  partElements: r.model.subModelParts[0]?.elementIds.length,
  partNodes: r.model.subModelParts[0]?.nodeIds.length,
  counts: r.counts,
  bounds: r.model.bounds,
});

const [tWasm, rWasm] = run(() => rebuildModel(model, staged, harvest, undefined));
const [tTs, rTs] = run(() => rebuildModelTs(model, staged, harvest, undefined));
console.log(JSON.stringify({
  cells: nc,
  nodes: np,
  wasm: summary(rWasm),
  ts: summary(rTs),
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
