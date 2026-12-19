#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: polyhedral cell decomposition to
 * tetrahedra, TypeScript vs Rust/WASM. A 40x40x40 grid of 64,000 hexahedral
 * polyhedra with shared face apexes produces 1,536,000 tetrahedra.
 *
 * Usage: npm run build:tests && node scripts/bench/polyhedron-decompose-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { decomposePolyhedronBlock } = require(path.join(root, "out/parser/polyhedronDecomposeHost.js"));
const { decomposePolyhedronBlockTs } = require(path.join(root, "out/parser/polyhedronDecompose.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmPolyhedronDecompose) {
  console.error("mdpa-core WASM (with WasmPolyhedronDecompose) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 40;
const np = (n + 1) ** 3;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const points = new Float64Array(np * 3);
for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
  points.set([i, j, k], (idx(i, j, k) - 1) * 3);
}
const data = [];
const faceOffsets = [0];
const cellOffsets = [0];
const face = (a, b, c, d) => { data.push(a, b, c, d); faceOffsets.push(data.length); };
for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const v = [
    idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
    idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
  ];
  face(v[0], v[3], v[2], v[1]); face(v[4], v[5], v[6], v[7]);
  face(v[0], v[1], v[5], v[4]); face(v[1], v[2], v[6], v[5]);
  face(v[2], v[3], v[7], v[6]); face(v[3], v[0], v[4], v[7]);
  cellOffsets.push(faceOffsets.length - 1);
}
const block = {
  type: "polyhedron",
  data: Int32Array.from(data),
  faceOffsets: Int32Array.from(faceOffsets),
  cellOffsets: Int32Array.from(cellOffsets),
};

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => decomposePolyhedronBlock(block, points, 3, np));
const [tTs, rTs] = run(() => decomposePolyhedronBlockTs(block, points, 3, np));
console.log(JSON.stringify({
  polyhedra: n ** 3,
  tetsWasm: rWasm.tetRow.length,
  tetsTs: rTs.tetRow.length,
  apexesWasm: rWasm.addedParents.length,
  apexesTs: rTs.addedParents.length,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
