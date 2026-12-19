#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: simplexification plus Elemental
 * field / SubModelPart replication, TypeScript vs Rust/WASM, on a
 * 1,000,000-hexahedron grid (6,000,000 tetrahedra produced).
 *
 * Usage: npm run build:tests && node scripts/bench/simplexify-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { simplexifyModel } = require(path.join(root, "out/parser/simplexifyHost.js"));
const { simplexifyModelTs } = require(path.join(root, "out/parser/simplexify.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmSimplexify) {
  console.error("mdpa-core WASM (with WasmSimplexify) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 100;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const np = (n + 1) ** 3;
const nc = n ** 3;
const coords = new Float32Array(np * 3);
for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
  coords.set([i * 0.1, j * 0.1, k * 0.1], (idx(i, j, k) - 1) * 3);
}
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const conn = new Int32Array(nc * 8);
const eids = new Int32Array(nc);
const props = new Int32Array(nc);
let c = 0;
for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, c++) {
  const q = [idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k), idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1)];
  conn.set(q, c * 8);
  eids[c] = c + 1;
  props[c] = 1 + (c % 4);
}
const fieldValues = new Float64Array(nc);
for (let i = 0; i < nc; i++) fieldValues[i] = i * 0.25;
const model = {
  nodeCount: np,
  nodeIds,
  coords,
  blocks: [{
    kind: "Elements", name: "Element3D8N", vtkCellType: 12, count: nc, stride: 8,
    entityIds: eids, propertyIds: props, connectivity: conn,
  }],
  subModelParts: [{
    name: "Body", path: "Body", nodeIds, elementIds: eids,
    conditionIds: new Int32Array(0), geometryIds: new Int32Array(0), constraintIds: new Int32Array(0),
    children: [{
      name: "Half", path: "Body/Half", nodeIds: nodeIds.slice(0, 1000),
      elementIds: eids.slice(0, nc >> 1),
      conditionIds: new Int32Array(0), geometryIds: new Int32Array(0), constraintIds: new Int32Array(0),
      children: [],
    }],
  }],
  meta: [],
  fields: [{ kind: "Elemental", variable: "MAT", components: 1, ids: eids, values: fieldValues }],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [10, 10, 10] },
};

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => simplexifyModel(model));
const [tTs, rTs] = run(() => simplexifyModelTs(model));
console.log(JSON.stringify({
  cells: nc,
  tetsWasm: rWasm.model.blocks[0].count,
  tetsTs: rTs.model.blocks[0].count,
  fieldRowsWasm: rWasm.model.fields[0].ids.length,
  fieldRowsTs: rTs.model.fields[0].ids.length,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
