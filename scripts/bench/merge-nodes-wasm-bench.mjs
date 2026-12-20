#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: coincident-node welding
 * (`mergeNodes`), TypeScript vs Rust/WASM, on two 45^3-cube tet meshes
 * (1,093,500 tetrahedra, 194,672 nodes, Nodal + Elemental fields). Two cases:
 * disjoint (no nodes welded) and coincident (97,336 nodes welded away).
 *
 * Usage: npm run build:tests && node scripts/bench/merge-nodes-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { mergeNodes } = require(path.join(root, "out/parser/mergeNodesHost.js"));
const { mergeNodesTs } = require(path.join(root, "out/parser/mergeNodes.js"));
const { mergeModels } = require(path.join(root, "out/parser/mergeMesh.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmMergeNodes) {
  console.error("mdpa-core WASM (with WasmMergeNodes) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

function grid(n, xoff) {
  const np = (n + 1) ** 3;
  const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
  const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
  const coords = new Float32Array(np * 3);
  for (let k = 0; k <= n; k++)
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const p = idx(i, j, k) - 1;
        coords[p * 3] = i / n + xoff;
        coords[p * 3 + 1] = j / n;
        coords[p * 3 + 2] = k / n;
      }
  const tl = [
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
        for (const t of tl) {
          entityIds[c] = c + 1;
          for (let q = 0; q < 4; q++) connectivity[c * 4 + q] = v[t[q]];
          c++;
        }
      }
  return {
    nodeCount: np,
    nodeIds,
    coords,
    blocks: [{
      kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4,
      entityIds, connectivity,
    }],
    subModelParts: [],
    meta: [],
    fields: [
      {
        kind: "Nodal", variable: "D", components: 3, ids: nodeIds,
        values: Float64Array.from({ length: np * 3 }, (_, i) => i * 0.001),
      },
      {
        kind: "Elemental", variable: "E", components: 1, ids: entityIds,
        values: Float64Array.from({ length: nc }, (_, i) => i * 0.5),
      },
    ],
    diagnostics: [],
    is3D: true,
    bounds: { min: [xoff, 0, 0], max: [xoff + 1, 1, 1] },
  };
}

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

const n = 45;
const base = grid(n, 0);
const disjointCombined = mergeModels(base, grid(n, 1.2), { weld: false }).model;
const coincidentCombined = mergeModels(base, grid(n, 0), { weld: false }).model;
const totalCells = (m) => m.blocks.reduce((n, b) => n + b.count, 0);
const summary = (r) => ({
  merged: r.merged,
  nodes: r.model.nodeCount,
  cells: totalCells(r.model),
  length: r.model.blocks.reduce((n, b) => n + b.connectivity.length, 0),
  lastConn: r.model.blocks.at(-1).connectivity.at(-1),
  nodalLength: r.model.fields[0].ids.length,
  nodalLast: r.model.fields[0].values.at(-1),
  bounds: r.model.bounds,
});
for (const [name, model] of [
  ["disjoint", disjointCombined],
  ["coincident", coincidentCombined],
]) {
  const [tWasm, rWasm] = run(() => mergeNodes(model, 1e-6));
  const [tTs, rTs] = run(() => mergeNodesTs(model, 1e-6));
  console.log(JSON.stringify({
    case: name,
    inNodes: model.nodeCount,
    inCells: totalCells(model),
    wasm: summary(rWasm),
    ts: summary(rTs),
    tsMs: Math.round(tTs),
    wasmMs: Math.round(tWasm),
    speedup: +(tTs / tWasm).toFixed(2),
  }, null, 2));
}
