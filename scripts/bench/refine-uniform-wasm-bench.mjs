#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: uniform same-type mesh refinement
 * (`refineModel`), TypeScript vs Rust/WASM, on a 998,250-tetrahedron mesh
 * (55^3 cubes, 175,616 nodes, 8 children per parent -> 7,986,000 tetrahedra)
 * with Nodal and Elemental fields.
 *
 * Usage: npm run build:tests && node scripts/bench/refine-uniform-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { refineModel } = require(path.join(root, "out/parser/refineMeshHost.js"));
const { refineModelTs } = require(path.join(root, "out/parser/refineMesh.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmRefineUniform) {
  console.error("mdpa-core WASM (with WasmRefineUniform) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 55;
const np = (n + 1) ** 3;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
  const p = idx(i, j, k) - 1;
  coords[p * 3] = i / n; coords[p * 3 + 1] = j / n; coords[p * 3 + 2] = k / n;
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
const nodalValues = new Float64Array(np);
for (let i = 0; i < np; i++) nodalValues[i] = Math.sin(i * 0.01);
const elemValues = new Float64Array(nc);
for (let i = 0; i < nc; i++) elemValues[i] = i * 0.5;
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
    { kind: "Nodal", variable: "T", components: 1, ids: nodeIds, values: nodalValues },
    { kind: "Elemental", variable: "E", components: 1, ids: entityIds, values: elemValues },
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

const [tWasm, rWasm] = run(() => refineModel(model, 1));
const [tTs, rTs] = run(() => refineModelTs(model, 1));
const summary = (r) => ({
  outCells: r.producedCells,
  outNodes: r.model.nodeCount,
  addedNodes: r.addedNodes,
  redCells: r.redCells,
  nodalLength: r.model.fields.find((f) => f.variable === "T").values.length,
  nodalLast: r.model.fields.find((f) => f.variable === "T").values.at(-1),
  elemLength: r.model.fields.find((f) => f.variable === "E").values.length,
  elemLast: r.model.fields.find((f) => f.variable === "E").values.at(-1),
});
console.log(JSON.stringify({
  cells: nc,
  nodes: np,
  wasm: summary(rWasm),
  ts: summary(rTs),
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
