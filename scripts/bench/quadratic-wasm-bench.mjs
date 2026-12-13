#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, Phase 3b: Linear -> Quadratic, TypeScript vs
 * Rust/WASM edge kernel, on a conforming ~1M-tet Kuhn grid with one nodal
 * field and one SubModelPart (fields and parts stay in TypeScript either way).
 *
 * Usage: npm run build:tests && node scripts/bench/quadratic-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { linearToQuadratic, linearToQuadraticTs } = require(path.join(root, "out/parser/linearToQuadratic.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmQuadraticBuilder) {
  console.error("mdpa-core WASM (with WasmQuadraticBuilder) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 56;
const id = (i, j, k) => 1 + i + n * (j + n * k);
const N = n ** 3;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) coords.set([i * 0.1, j * 0.1, k * 0.1], (id(i, j, k) - 1) * 3);
const T = [[0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6]];
const count = 6 * (n - 1) ** 3;
const conn = new Int32Array(count * 4);
let o = 0;
for (let k = 0; k < n - 1; k++) for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
  const c = [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)];
  for (const t of T) for (const x of t) conn[o++] = c[x];
}
const empty = new Int32Array(0);
const model = {
  nodeCount: N, nodeIds, coords,
  blocks: [{ kind: "Elements", name: "Element3D4N", vtkCellType: 10, count, stride: 4,
    entityIds: Int32Array.from({ length: count }, (_, i) => i + 1), propertyIds: new Int32Array(count), connectivity: conn }],
  subModelParts: [{ name: "All", path: "All", nodeIds, elementIds: empty, conditionIds: empty, geometryIds: empty, constraintIds: empty, children: [] }],
  meta: [], fields: [{ kind: "Nodal", variable: "TEMPERATURE", components: 1, ids: nodeIds, values: Float64Array.from(nodeIds) }],
  diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [5.5, 5.5, 5.5] },
};

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => linearToQuadratic(model));
const [tTs, rTs] = run(() => linearToQuadraticTs(model));
console.log(JSON.stringify({
  cells: count,
  addedWasm: rWasm.addedNodes,
  addedTs: rTs.addedNodes,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
