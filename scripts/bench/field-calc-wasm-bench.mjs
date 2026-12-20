#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: expression field calculator
 * (`fieldCalcModel`), TypeScript vs Rust/WASM, on a 998,250-tetrahedron mesh
 * (55^3 cubes, 175,616 nodes) with 3-component Nodal and Elemental fields.
 *
 * Usage: npm run build:tests && node scripts/bench/field-calc-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { fieldCalcModel, fieldCalcModelTs } = require(path.join(root, "out/parser/fieldCalcHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmFieldCalc) {
  console.error("mdpa-core WASM (with WasmFieldCalc) is not built: npm run build:mdpa-wasm");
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
const nodalValues = new Float64Array(np * 3);
for (let i = 0; i < np; i++) {
  nodalValues[i * 3] = Math.sin(i * 0.01);
  nodalValues[i * 3 + 1] = i * 0.001;
  nodalValues[i * 3 + 2] = 1;
}
const elemValues = new Float64Array(nc * 3);
for (let i = 0; i < nc; i++) {
  elemValues[i * 3] = i * 0.5;
  elemValues[i * 3 + 1] = Math.cos(i * 0.01);
  elemValues[i * 3 + 2] = 2;
}
const model = {
  nodeCount: np,
  nodeIds,
  coords,
  blocks: [{ kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4, entityIds, connectivity }],
  subModelParts: [],
  meta: [],
  fields: [
    { kind: "Nodal", variable: "D", components: 3, ids: nodeIds, values: nodalValues },
    { kind: "Elemental", variable: "E", components: 3, ids: entityIds, values: elemValues },
  ],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const nodalParams = { expr: "2*x + d_x - y + sin(z)", location: "Nodal", output: "C" };
const elemParams = { expr: "2*x + e_x + 1 - y + cos(z)", location: "Elemental", output: "F" };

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

const [tNodalWasm, rNodalWasm] = run(() => fieldCalcModel(model, nodalParams));
const [tNodalTs, rNodalTs] = run(() => fieldCalcModelTs(model, nodalParams));
const [tElemWasm, rElemWasm] = run(() => fieldCalcModel(model, elemParams));
const [tElemTs, rElemTs] = run(() => fieldCalcModelTs(model, elemParams));
const summary = (r, variable) => {
  const f = r.model.fields.find((x) => x.variable === variable);
  return {
    computed: r.computed,
    ids: f?.ids.length,
    values: f?.values.length,
    first: f?.values[0],
    last: f?.values[f.values.length - 1],
  };
};
console.log(JSON.stringify({
  cells: nc,
  nodes: np,
  nodalWasm: summary(rNodalWasm, "C"),
  nodalTs: summary(rNodalTs, "C"),
  nodalTsMs: Math.round(tNodalTs),
  nodalWasmMs: Math.round(tNodalWasm),
  nodalSpeedup: +(tNodalTs / tNodalWasm).toFixed(2),
  elementalWasm: summary(rElemWasm, "F"),
  elementalTs: summary(rElemTs, "F"),
  elementalTsMs: Math.round(tElemTs),
  elementalWasmMs: Math.round(tElemWasm),
  elementalSpeedup: +(tElemTs / tElemWasm).toFixed(2),
}, null, 2));
