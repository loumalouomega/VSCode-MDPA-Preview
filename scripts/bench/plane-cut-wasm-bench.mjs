#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: welded plane cross-section cut,
 * TypeScript vs Rust/WASM, on a 1,000,000-hexahedron grid.
 *
 * Usage: npm run build:tests && node scripts/bench/plane-cut-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { computePlaneCut } = require(path.join(root, "out/parser/planeCutHost.js"));
const { computePlaneCutTs } = require(path.join(root, "out/parser/planeCut.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmPlaneCut) {
  console.error("mdpa-core WASM (with WasmPlaneCut) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 100;
const np = (n + 1) ** 3, nc = n ** 3;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
  const p = idx(i, j, k) - 1;
  coords[p * 3] = i / n; coords[p * 3 + 1] = j / n; coords[p * 3 + 2] = k / n;
}
const entityIds = new Int32Array(nc);
const connectivity = new Int32Array(nc * 8);
let c = 0;
for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, c++) {
  entityIds[c] = c + 1;
  connectivity.set([
    idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
    idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
  ], c * 8);
}
const model = {
  nodeCount: np, nodeIds, coords,
  blocks: [{ kind: "Elements", name: "Hexa8", vtkCellType: 12, count: nc, stride: 8, entityIds, connectivity }],
  subModelParts: [], meta: [], fields: [], diagnostics: [], is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const origin = [0.5, 0.5, 0.5], normal = [1, 0, 0];

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => computePlaneCut(model, origin, normal));
const [tTs, rTs] = run(() => computePlaneCutTs(model, origin, normal));
console.log(JSON.stringify({
  cells: nc,
  polygonsWasm: rWasm.polyCount,
  polygonsTs: rTs.polyCount,
  pointsWasm: rWasm.points.length / 3,
  pointsTs: rTs.points.length / 3,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
