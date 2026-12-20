#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: gapless per-kind id relabelling
 * (`renumberModel`), TypeScript vs Rust/WASM, on a 55^3-cube tet mesh
 * (998,250 tetrahedra, 175,616 nodes) with gappy node/element ids and Nodal +
 * Elemental fields.
 *
 * Usage: npm run build:tests && node scripts/bench/renumber-mesh-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { renumberModel, renumberModelTs } = require(path.join(root, "out/parser/renumberMeshHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmRenumber) {
  console.error("mdpa-core WASM (with WasmRenumber) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 55;
const np = (n + 1) ** 3;
const nodeId = (idx0) => (idx0 + 1) * 2;
const idx = (i, j, k) => nodeId(i + j * (n + 1) + k * (n + 1) * (n + 1));
const nodeIds = Int32Array.from({ length: np }, (_, i) => nodeId(i));
const coords = new Float32Array(np * 3);
for (let k = 0; k <= n; k++)
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const p = i + j * (n + 1) + k * (n + 1) * (n + 1);
      coords[p * 3] = i / n;
      coords[p * 3 + 1] = j / n;
      coords[p * 3 + 2] = k / n;
    }
const tl = [
  [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6],
  [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6],
];
const nc = n ** 3 * 6;
const entityIds = Int32Array.from({ length: nc }, (_, i) => (i + 1) * 2);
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
  fields: [
    {
      kind: "Nodal", variable: "T", components: 1, ids: nodeIds,
      values: Float64Array.from({ length: np }, (_, i) => i * 0.01),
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
  nodesRenumbered: r.nodesRenumbered,
  entitiesRenumbered: r.entitiesRenumbered.Elements,
  spans: r.spans,
  lastNode: r.model.nodeIds.at(-1),
  lastEntity: r.model.blocks[0].entityIds.at(-1),
  lastConn: r.model.blocks[0].connectivity.at(-1),
  nodalLast: r.model.fields[0].values.at(-1),
  elemLast: r.model.fields[1].values.at(-1),
  danglingRefs: r.danglingRefs,
});

const [tWasm, rWasm] = run(() => renumberModel(model, { target: "all" }));
const [tTs, rTs] = run(() => renumberModelTs(model, { target: "all" }));
console.log(JSON.stringify({
  cells: nc,
  nodes: np,
  wasm: summary(rWasm),
  ts: summary(rTs),
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
