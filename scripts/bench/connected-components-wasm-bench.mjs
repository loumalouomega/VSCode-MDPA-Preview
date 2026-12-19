#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: connected components, TypeScript vs
 * Rust/WASM, on a 1,000,000-hexahedron grid.
 *
 * Usage: npm run build:tests && node scripts/bench/connected-components-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { connectedComponents } = require(path.join(root, "out/parser/splitComponentsHost.js"));
const { connectedComponentsTs } = require(path.join(root, "out/parser/splitComponents.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmConnectedComponents) {
  console.error("mdpa-core WASM (with WasmConnectedComponents) is not built: npm run build:mdpa-wasm");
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
const model = {
  nodeCount: np, nodeIds, coords,
  blocks: [{
    kind: "Elements", name: "E", vtkCellType: 12, count: nc, stride: 8,
    entityIds: eids, propertyIds: new Int32Array(nc), connectivity: conn,
  }],
  subModelParts: [], meta: [], fields: [], diagnostics: [], is3D: true,
  bounds: { min: [0, 0, 0], max: [10, 10, 10] },
};

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => connectedComponents(model));
const [tTs, rTs] = run(() => connectedComponentsTs(model));
console.log(JSON.stringify({
  cells: nc,
  componentsWasm: rWasm.components.length,
  componentsTs: rTs.components.length,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
