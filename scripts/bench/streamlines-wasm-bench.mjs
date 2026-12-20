#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: steady streamline tracing (cell
 * locator build + RK4 arc-length integration), TypeScript vs Rust/WASM, on a
 * 998,250-tetrahedron mesh (55^3 cubes) with 175,616 nodes, 100 seeds,
 * maxSteps 50 and maxLength 0.5.
 *
 * Usage: npm run build:tests && node scripts/bench/streamlines-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { traceStreamlines } = require(path.join(root, "out/parser/streamlinesHost.js"));
const { traceStreamlinesTs } = require(path.join(root, "out/parser/streamlines.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmStreamlineTracer) {
  console.error("mdpa-core WASM (with WasmStreamlineTracer) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 55;
const np = (n + 1) ** 3;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
const values = new Float64Array(np * 3);
for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
  const p = idx(i, j, k) - 1;
  coords[p * 3] = i / n; coords[p * 3 + 1] = j / n; coords[p * 3 + 2] = k / n;
  values[p * 3] = 1; values[p * 3 + 1] = 0.2 * Math.sin(j * 0.5); values[p * 3 + 2] = 0.1;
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
const model = {
  nodeCount: np,
  nodeIds,
  coords,
  blocks: [{ kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4, entityIds, connectivity }],
  subModelParts: [],
  meta: [],
  fields: [{ kind: "Nodal", variable: "VELOCITY", components: 3, ids: nodeIds, values }],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const seeds = Array.from({ length: 100 }, (_, i) => [0.01, ((i % 10) + 0.5) / 10, (Math.floor(i / 10) + 0.5) / 10]);
const params = { variable: "VELOCITY", seeds: { kind: "points", points: seeds }, maxSteps: 50, maxLength: 0.5 };

const time = async (f) => { const t = performance.now(); const r = await f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = async (f) => { await f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = await time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = await run(() => traceStreamlines(model, params));
const [tTs, rTs] = await run(() => traceStreamlinesTs(model, params));
console.log(JSON.stringify({
  cells: nc,
  nodes: np,
  seeds: rWasm.seeds.length,
  linesWasm: rWasm.lines.length,
  linesTs: rTs.lines.length,
  pointsWasm: rWasm.lines.reduce((s, l) => s + l.speed.length, 0),
  pointsTs: rTs.lines.reduce((s, l) => s + l.speed.length, 0),
  terminationWasm: rWasm.terminationCounts,
  terminationTs: rTs.terminationCounts,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
