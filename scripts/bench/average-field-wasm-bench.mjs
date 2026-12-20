#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: nodal <-> elemental field averaging
 * (`averageField`), TypeScript vs Rust/WASM, on a 998,250-tetrahedron mesh
 * (55^3 cubes, 175,616 nodes) with 3-component Nodal and Elemental fields.
 *
 * Usage: npm run build:tests && node scripts/bench/average-field-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { averageField, averageFieldTs } = require(path.join(root, "out/parser/fieldCalcHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmAverageField) {
  console.error("mdpa-core WASM (with WasmAverageField) is not built: npm run build:mdpa-wasm");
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
const values = new Float64Array(np * 3);
for (let i = 0; i < np; i++) {
  values[i * 3] = Math.sin(i * 0.01);
  values[i * 3 + 1] = i * 0.001;
  values[i * 3 + 2] = 1;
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
    { kind: "Nodal", variable: "D", components: 3, ids: nodeIds, values },
    { kind: "Elemental", variable: "E", components: 3, ids: entityIds, values: elemValues },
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

const [tN2eWasm, rN2eWasm] = run(() => averageField(model, { variable: "D", direction: "nodalToElemental", output: "A" }));
const [tN2eTs, rN2eTs] = run(() => averageFieldTs(model, { variable: "D", direction: "nodalToElemental", output: "A" }));
const [tE2nWasm, rE2nWasm] = run(() => averageField(model, { variable: "E", direction: "elementalToNodal", output: "B" }));
const [tE2nTs, rE2nTs] = run(() => averageFieldTs(model, { variable: "E", direction: "elementalToNodal", output: "B" }));
const summary = (r) => {
  const f = r.model.fields.find((x) => x.kind === (r.computed === nc ? "Elemental" : "Nodal") && (x.variable === "A" || x.variable === "B"));
  return { computed: r.computed, ids: f?.ids.length, values: f?.values.length, first: f?.values[0], last: f?.values[f.values.length - 1] };
};
console.log(JSON.stringify({
  cells: nc,
  nodes: np,
  components: 3,
  nodalToElementalWasm: summary(rN2eWasm),
  nodalToElementalTs: summary(rN2eTs),
  nodalToElementalTsMs: Math.round(tN2eTs),
  nodalToElementalWasmMs: Math.round(tN2eWasm),
  nodalToElementalSpeedup: +(tN2eTs / tN2eWasm).toFixed(2),
  elementalToNodalWasm: summary(rE2nWasm),
  elementalToNodalTs: summary(rE2nTs),
  elementalToNodalTsMs: Math.round(tE2nTs),
  elementalToNodalWasmMs: Math.round(tE2nWasm),
  elementalToNodalSpeedup: +(tE2nTs / tE2nWasm).toFixed(2),
}, null, 2));
