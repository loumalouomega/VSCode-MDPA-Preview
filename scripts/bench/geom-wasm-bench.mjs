#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, Phase 3c: computeMeshQuality / computeMeshSize,
 * TypeScript vs Rust/WASM, on a ~1M-tet structured mesh.
 *
 * Usage: npm run build:tests && node scripts/bench/geom-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ts = { q: require(path.join(root, "out/parser/meshQuality.js")).computeMeshQuality, s: require(path.join(root, "out/parser/meshSize.js")).computeMeshSize };
const host = require(path.join(root, "out/parser/meshGeometryHost.js"));
if (!require(path.join(root, "out/parser/mdpaWasm.js")).loadMdpaWasm()?.WasmGeomMesh) {
  console.error("mdpa-core WASM (with WasmGeomMesh) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 60, ny = 60, nz = 59;
const id = (i, j, k) => 1 + i + nx * (j + ny * k);
const N = nx * ny * nz;
const nodeIds = new Int32Array(N);
const coords = new Float32Array(N * 3);
for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
  const n = id(i, j, k) - 1;
  nodeIds[n] = n + 1;
  coords.set([i * 0.1 + 0.01 * Math.sin(j + k), j * 0.1 + 0.01 * Math.cos(i), k * 0.1], n * 3);
}
const conn = [];
for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
  const n = [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)];
  for (const t of [[0, 1, 2, 5], [0, 2, 3, 7], [0, 4, 5, 7], [6, 5, 2, 7], [0, 5, 2, 7]]) for (const x of t) conn.push(n[x]);
}
const count = conn.length / 4;
const model = {
  nodeCount: N, nodeIds, coords,
  blocks: [{ kind: "Elements", name: "E", vtkCellType: 10, count, stride: 4,
    entityIds: Int32Array.from({ length: count }, (_, i) => i + 1), propertyIds: new Int32Array(count), connectivity: Int32Array.from(conn) }],
  subModelParts: [], meta: [], fields: [], diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [6, 6, 6] },
};

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const out = { cells: count };
for (const [name, tsFn, wasmFn] of [["quality", ts.q, host.computeMeshQuality], ["size", ts.s, host.computeMeshSize]]) {
  const [tW] = run(() => wasmFn(model));
  const [tT] = run(() => tsFn(model));
  out[name] = { tsMs: Math.round(tT), wasmMs: Math.round(tW), speedup: +(tT / tW).toFixed(2) };
}
console.log(JSON.stringify(out, null, 2));
