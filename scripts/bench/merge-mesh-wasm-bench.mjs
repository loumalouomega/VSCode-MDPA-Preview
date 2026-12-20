#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: no-weld multi-mesh merge
 * (`mergeManyModels`/`mergeModels`), TypeScript vs Rust/WASM, on two 45^3-cube
 * tetrahedral grids (1,093,500 cells / 194,672 nodes total) with Nodal +
 * Elemental fields, block propertyIds and a SubModelPart per source.
 *
 * Usage: npm run build:tests && node scripts/bench/merge-mesh-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { mergeModels } = require(path.join(root, "out/parser/mergeMeshHost.js"));
const { mergeModelsTs } = require(path.join(root, "out/parser/mergeMesh.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmMergeMesh) {
  console.error("mdpa-core WASM (with WasmMergeMesh) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

function grid(n) {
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
  const tl = [
    [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6],
    [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6],
  ];
  const nc = n ** 3 * 6;
  const entityIds = Int32Array.from({ length: nc }, (_, i) => i + 1);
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
      entityIds, propertyIds: new Int32Array(nc), connectivity,
    }],
    subModelParts: [{
      name: "Body", path: "Body", nodeIds: Int32Array.from(nodeIds),
      elementIds: Int32Array.from(entityIds), conditionIds: new Int32Array(0),
      geometryIds: new Int32Array(0), constraintIds: new Int32Array(0), children: [],
    }],
    meta: [],
    fields: [
      {
        kind: "Nodal", variable: "T", components: 1, ids: Int32Array.from(nodeIds),
        values: Float64Array.from({ length: np }, (_, i) => i * 0.01),
      },
      {
        kind: "Elemental", variable: "E", components: 1, ids: Int32Array.from(entityIds),
        values: Float64Array.from({ length: nc }, (_, i) => i * 0.5),
      },
    ],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

const n = 45;
const base = grid(n);
const other = grid(n);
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
  nodes: r.model.nodeCount,
  cells: r.model.blocks.reduce((sum, b) => sum + b.count, 0),
  blocks: r.model.blocks.length,
  parts: r.model.subModelParts.map((p) => ({ path: p.path, nodes: p.nodeIds.length })),
  fieldLengths: r.model.fields.map((f) => f.ids.length),
  lastConn: r.model.blocks.at(-1)?.connectivity.at(-1),
  bounds: r.model.bounds,
});

const [tWasm, rWasm] = run(() => mergeModels(base, other, { weld: false }));
const [tTs, rTs] = run(() => mergeModelsTs(base, other, { weld: false }));
console.log(JSON.stringify({
  cells: base.blocks[0].count * 2,
  nodes: base.nodeCount * 2,
  wasm: summary(rWasm),
  ts: summary(rTs),
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
