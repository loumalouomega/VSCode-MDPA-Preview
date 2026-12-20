#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: restrictToCells,
 * restrictToElements and deleteEntities, TypeScript vs Rust/WASM, on a
 * 998,250-tetrahedron mesh (55^3 cubes, 175,616 nodes) selecting half the
 * Elements, with Nodal + Elemental fields.
 *
 * Usage: npm run build:tests && node scripts/bench/select-cells-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/selectCellsHost.js"));
const pure = require(path.join(root, "out/parser/selectCells.js"));
const { deleteSubModelPart } = require(path.join(root, "out/parser/deleteSubModelPartHost.js"));
const { deleteSubModelPartTs } = require(path.join(root, "out/parser/deleteSubModelPart.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmSelectCells || !wasm.loadMdpaWasm()?.WasmDeleteSubModelPart) {
  console.error("mdpa-core WASM (with WasmSelectCells/WasmDeleteSubModelPart) is not built: npm run build:mdpa-wasm");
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
const model = {
  nodeCount: np,
  nodeIds,
  coords,
  blocks: [{
    kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4,
    entityIds, connectivity, propertyIds: new Int32Array(nc),
  }],
  subModelParts: [{
    name: "Half", path: "Half", nodeIds: Int32Array.from({ length: Math.floor(np / 2) }, (_, i) => i + 1),
    elementIds: entityIds.slice(0, Math.floor(nc / 2)),
    conditionIds: new Int32Array(0), geometryIds: new Int32Array(0),
    constraintIds: new Int32Array(0), children: [],
  }],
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
const half = Math.floor(nc / 2);
const keepElements = new Set();
for (let i = 0; i < half; i++) keepElements.add(i + 1);
const keepAll = { Elements: keepElements, Conditions: new Set(), Geometries: new Set() };
const deadIds = Array.from({ length: nc - half }, (_, i) => half + i + 1);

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
  keptElements: r.keptElements,
  keptConditions: r.keptConditions,
  droppedElements: r.droppedElements,
  droppedConstraints: r.droppedConstraints,
  nodes: r.model.nodeCount,
  cells: r.model.blocks.reduce((s, b) => s + b.count, 0),
  lastConn: r.model.blocks.at(-1).connectivity.at(-1),
  nodalLength: r.model.fields[0].values.length,
  elemLength: r.model.fields[1].values.length,
});
const cases = [];
for (const [name, wh, wp, args] of [
  ["restrictToCells", host.restrictToCells, pure.restrictToCellsTs, keepAll],
  ["restrictToElements", host.restrictToElements, pure.restrictToElementsTs, keepElements],
  ["deleteEntities", host.deleteEntities, pure.deleteEntitiesTs, { Elements: deadIds }],
]) {
  const [tWasm, rWasm] = run(() => wh(model, args));
  const [tTs, rTs] = run(() => wp(model, args));
  cases.push({
    case: name,
    wasm: summary(rWasm),
    ts: summary(rTs),
    tsMs: Math.round(tTs),
    wasmMs: Math.round(tWasm),
    speedup: +(tTs / tWasm).toFixed(2),
  });
}
{
  const [tWasm, rWasm] = run(() => deleteSubModelPart(model, "Half"));
  const [tTs, rTs] = run(() => deleteSubModelPartTs(model, "Half"));
  const sum = (r) => ({
    deleted: r.deleted,
    nodes: r.model.nodeCount,
    cells: r.model.blocks.reduce((s, b) => s + b.count, 0),
    lastConn: r.model.blocks.at(-1).connectivity.at(-1),
    nodalLength: r.model.fields[0].values.length,
    elemLength: r.model.fields[1].values.length,
  });
  cases.push({
    case: "deleteSubModelPart",
    wasm: sum(rWasm),
    ts: sum(rTs),
    tsMs: Math.round(tTs),
    wasmMs: Math.round(tWasm),
    speedup: +(tTs / tWasm).toFixed(2),
  });
}
console.log(JSON.stringify({ cells: nc, nodes: np, cases }, null, 2));
