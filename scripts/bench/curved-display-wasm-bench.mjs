#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, curved-display phase: TypeScript vs the
 * Rust/WASM curved display builder on a structured tri6 sheet (125k
 * quadratic triangles) at curved level 2, in production shape (from the
 * `Cell[]` stage, kernel flattening included). Median of 3 runs each (first
 * run warms the JIT/WASM).
 *
 * Usage: npm run build:tests && node scripts/bench/curved-display-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const R = path.join(root, "out/parser/");
const display = require(R + "render/displayGeometry.js");
const geom = require(R + "geomKernels.js");
const wasm = require(R + "mdpaWasm.js");
if (!wasm.loadMdpaWasm()?.WasmDisplayBuilder) {
  console.error("mdpa-core WASM (with WasmDisplayBuilder) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}
const kernel = geom.displayKernel(wasm.loadMdpaWasm().WasmDisplayBuilder);

// Structured sheet of QUADRATIC_TRIANGLE cells: nx*ny quads, 2 tri6 each.
// Node blocks: corners, horizontal-edge mids, vertical-edge mids, diagonal mids.
const nx = 250, ny = 250;
const corner = (i, j) => 1 + i + (nx + 1) * j;
const nCorner = (nx + 1) * (ny + 1);
const hMid = (i, j) => 1 + nCorner + i + nx * j;
const nH = nx * (ny + 1);
const vMid = (i, j) => 1 + nCorner + nH + i + (nx + 1) * j;
const nV = (nx + 1) * ny;
const dMid = (i, j) => 1 + nCorner + nH + nV + i + nx * j;
const N = nCorner + nH + nV + nx * ny;
const nodeIds = new Int32Array(N);
const coords = new Float32Array(N * 3);
const setNode = (id, x, y, z) => {
  nodeIds[id - 1] = id;
  coords.set([x, y, z], (id - 1) * 3);
};
for (let j = 0; j <= ny; j++)
  for (let i = 0; i <= nx; i++) setNode(corner(i, j), i * 0.1, j * 0.1, 0.01 * Math.sin(i * 0.7) * Math.cos(j * 0.5));
const midOf = (a, b, bulge) => {
  const oa = (a - 1) * 3, ob = (b - 1) * 3;
  return [(coords[oa] + coords[ob]) / 2, (coords[oa + 1] + coords[ob + 1]) / 2, (coords[oa + 2] + coords[ob + 2]) / 2 + bulge];
};
for (let j = 0; j <= ny; j++)
  for (let i = 0; i < nx; i++) setNode(hMid(i, j), ...midOf(corner(i, j), corner(i + 1, j), 0.05));
for (let j = 0; j < ny; j++)
  for (let i = 0; i <= nx; i++) setNode(vMid(i, j), ...midOf(corner(i, j), corner(i, j + 1), 0.05));
for (let j = 0; j < ny; j++)
  for (let i = 0; i < nx; i++) setNode(dMid(i, j), ...midOf(corner(i, j), corner(i + 1, j + 1), -0.04));

const conn = [];
for (let j = 0; j < ny; j++)
  for (let i = 0; i < nx; i++) {
    const a = corner(i, j), b = corner(i + 1, j), c = corner(i + 1, j + 1), d = corner(i, j + 1);
    conn.push(a, b, c, hMid(i, j), vMid(i + 1, j), dMid(i, j));
    conn.push(a, c, d, dMid(i, j), hMid(i, j + 1), vMid(i, j));
  }
const count = conn.length / 6;
const model = {
  nodeCount: N, nodeIds, coords,
  blocks: [{
    kind: "Elements", name: "E", vtkCellType: 22, count, stride: 6,
    entityIds: Int32Array.from({ length: count }, (_, i) => i + 1),
    connectivity: Int32Array.from(conn),
  }],
  subModelParts: [], meta: [], fields: [],
  diagnostics: [], is3D: false, bounds: { min: [0, 0, 0], max: [25, 25, 1] },
};
const prep = display.prepareNodes(model);
const block = model.blocks[0];
const cells = [];
for (let i = 0; i < block.count; i++)
  cells.push({
    cellType: block.vtkCellType,
    nodeIds: block.connectivity.subarray(i * 6, i * 6 + 6),
    entityId: block.entityIds[i],
  });
console.log(`model: ${N.toLocaleString()} nodes, ${count.toLocaleString()} tri6 cells`);

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const time = (label, fn) => {
  const first = fn();
  console.log(`${label} result: ${first.geometry.points.length / 3} points, ${first.geometry.polys.length / 4} triangles`);
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    fn();
    runs.push(performance.now() - t0);
  }
  console.log(`${label}: ${median(runs).toFixed(1)} ms`);
  return median(runs);
};

const opts = { curved: { level: 2 } };
const tsMs = time("TS buildDisplayGeometryTs", () => display.buildDisplayGeometryTs(prep, cells, undefined, opts));
const wasmMs = time("WASM displayKernel.build", () => display.buildDisplayGeometry(prep, cells, undefined, opts, kernel));
console.log(`speedup: ${(tsMs / wasmMs).toFixed(2)}x`);
