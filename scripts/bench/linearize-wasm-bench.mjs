#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: quadratic-to-linear conversion
 * (`linearize`), TypeScript vs Rust/WASM, on 998,250 quadratic tetrahedra
 * (55^3 cubes) with 100,000 orphaned mid-side nodes and Nodal + Elemental
 * fields.
 *
 * Usage: npm run build:tests && node scripts/bench/linearize-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { linearize } = require(path.join(root, "out/parser/linearizeHost.js"));
const { linearizeTs } = require(path.join(root, "out/parser/linearize.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmLinearize) {
  console.error("mdpa-core WASM (with WasmLinearize) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 55;
const np = (n + 1) ** 3;
const extra = 100_000;
const totalNodes = np + extra;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const nodeIds = Int32Array.from({ length: totalNodes }, (_, i) => i + 1);
const coords = new Float32Array(totalNodes * 3);
for (let k = 0; k <= n; k++)
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const p = idx(i, j, k) - 1;
      coords[p * 3] = i / n;
      coords[p * 3 + 1] = j / n;
      coords[p * 3 + 2] = k / n;
    }
const tl = [
  [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6],
  [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6],
];
const nc = n ** 3 * 6;
const entityIds = Int32Array.from({ length: nc }, (_, i) => i + 1);
const connectivity = new Int32Array(nc * 10);
let c = 0;
for (let k = 0; k < n; k++)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const v = [
        idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
        idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
      ];
      for (const t of tl) {
        const base = c * 10;
        for (let q = 0; q < 4; q++) connectivity[base + q] = v[t[q]];
        for (let q = 0; q < 6; q++) connectivity[base + 4 + q] = np + 1 + ((c * 6 + q) % extra);
        c++;
      }
    }
const model = {
  nodeCount: totalNodes,
  nodeIds,
  coords,
  blocks: [{
    kind: "Elements", name: "Tet10", vtkCellType: 24, count: nc, stride: 10,
    entityIds, connectivity, propertyIds: new Int32Array(nc),
  }],
  subModelParts: [],
  meta: [],
  fields: [
    {
      kind: "Nodal", variable: "T", components: 1, ids: nodeIds,
      values: Float64Array.from({ length: totalNodes }, (_, i) => i * 0.01),
    },
    {
      kind: "Elemental", variable: "E", components: 1, ids: entityIds,
      values: Float64Array.from({ length: nc }, (_, i) => i * 0.5),
    },
  ],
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
  convertedCells: r.convertedCells,
  removedNodes: r.removedNodes,
  droppedConstraints: r.droppedConstraints,
  skippedBlocks: r.skippedBlocks,
  nodes: r.model.nodeCount,
  cells: r.model.blocks[0].count,
  type: r.model.blocks[0].vtkCellType,
  stride: r.model.blocks[0].stride,
  name: r.model.blocks[0].name,
  connLength: r.model.blocks[0].connectivity.length,
  lastConn: r.model.blocks[0].connectivity.at(-1),
  nodalLength: r.model.fields[0].values.length,
  elemLast: r.model.fields[1].values.at(-1),
});

const [tWasm, rWasm] = run(() => linearize(model));
const [tTs, rTs] = run(() => linearizeTs(model));
console.log(JSON.stringify({
  cells: nc,
  nodes: totalNodes,
  wasm: summary(rWasm),
  ts: summary(rTs),
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
