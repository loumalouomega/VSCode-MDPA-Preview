#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: cell/part measures, TypeScript vs
 * Rust/WASM, on a 1,000,000-hexahedron grid with a nested SubModelPart tree.
 *
 * Usage: npm run build:tests && node scripts/bench/part-measures-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { computePartMeasures } = require(path.join(root, "out/parser/partMeasuresHost.js"));
const { computePartMeasures: computePartMeasuresTs } = require(path.join(root, "out/parser/partMeasures.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmPartMeasures) {
  console.error("mdpa-core WASM (with WasmPartMeasures) is not built: npm run build:mdpa-wasm");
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
let c = 0;
for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, c++) {
  const q = [idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k), idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1)];
  conn.set(q, c * 8);
  eids[c] = c + 1;
}
const empty = new Int32Array(0);
const half = nc >> 1;
const model = {
  nodeCount: np, nodeIds, coords,
  blocks: [{
    kind: "Elements", name: "E", vtkCellType: 12, count: nc, stride: 8,
    entityIds: eids, propertyIds: new Int32Array(nc), connectivity: conn,
  }],
  subModelParts: [
    {
      name: "Body", path: "Body", nodeIds: nodeIds.slice(0, np >> 1),
      elementIds: eids.slice(0, half), conditionIds: empty, geometryIds: empty, constraintIds: empty,
      children: [{
        name: "Half", path: "Body/Half", nodeIds: nodeIds.slice(0, 1000),
        elementIds: eids.slice(0, half >> 1), conditionIds: empty, geometryIds: empty, constraintIds: empty, children: [],
      }],
    },
  ],
  meta: [], fields: [], diagnostics: [], is3D: true,
  bounds: { min: [0, 0, 0], max: [10, 10, 10] },
};

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => computePartMeasures(model));
const [tTs, rTs] = run(() => computePartMeasuresTs(model));
console.log(JSON.stringify({
  cells: nc,
  totalWasm: rWasm.total,
  totalTs: rTs.total,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
