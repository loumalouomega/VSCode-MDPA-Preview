#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: structural mesh comparison (nodes,
 * entities, SubModelParts), TypeScript vs Rust/WASM, on ~1,000,000-triangle
 * grids (707 x 707 cells x 2 triangles) with two fields.
 *
 * Usage: npm run build:tests && node scripts/bench/mesh-compare-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { compareMeshes } = require(path.join(root, "out/parser/meshCompareHost.js"));
const { compareMeshesTs } = require(path.join(root, "out/parser/meshCompare.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmMeshCompare) {
  console.error("mdpa-core WASM (with WasmMeshCompare) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 707;
const ny = 707;
const np = (nx + 1) * (ny + 1);
const nc = nx * ny * 2;
const idx = (ix, iy) => ix + iy * (nx + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
const nodal = new Float64Array(np * 3);
for (let iy = 0; iy <= ny; iy++) for (let ix = 0; ix <= nx; ix++) {
  const p = idx(ix, iy);
  const x = ix / nx;
  const y = iy / ny;
  coords[p * 3] = x;
  coords[p * 3 + 1] = y;
  nodal[p * 3] = x;
  nodal[p * 3 + 1] = y;
  nodal[p * 3 + 2] = x + y;
}
const entityIds = new Int32Array(nc);
const propertyIds = new Int32Array(nc);
const connectivity = new Int32Array(nc * 3);
const cellField = new Float64Array(nc);
let c = 0;
for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
  const n00 = idx(ix, iy) + 1;
  const n10 = idx(ix + 1, iy) + 1;
  const n11 = idx(ix + 1, iy + 1) + 1;
  const n01 = idx(ix, iy + 1) + 1;
  entityIds[c] = c + 1; propertyIds[c] = 1;
  connectivity.set([n00, n10, n11], c * 3);
  cellField[c] = c * 0.5; c++;
  entityIds[c] = c + 1; propertyIds[c] = 1;
  connectivity.set([n00, n11, n01], c * 3);
  cellField[c] = c * 0.5; c++;
}
const make = (dx) => {
  const pts = coords.slice();
  pts[3 * 100] += dx;
  const nvals = nodal.slice();
  nvals[3 * 100] += dx;
  return {
    nodeIds, coords: pts, nodeCount: np,
    blocks: [{
      kind: "Elements", name: "Element2D3N", vtkCellType: 5, count: nc, stride: 3,
      entityIds, propertyIds, connectivity,
    }],
    subModelParts: [{
      name: "Body", path: "Body", nodeIds, elementIds: entityIds,
      conditionIds: new Int32Array(0), geometryIds: new Int32Array(0),
      constraintIds: new Int32Array(0), children: [],
    }],
    meta: [],
    fields: [
      { kind: "Nodal", variable: "U", components: 3, ids: nodeIds, values: nvals },
      { kind: "Elemental", variable: "P", components: 1, ids: entityIds, values: cellField },
    ],
    diagnostics: [], is3D: false, bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  };
};
const a = make(0);
const b = make(1e-4);
const opts = { atol: 1e-3 };

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (arr) => arr.slice().sort((x, y) => x - y)[arr.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => compareMeshes(a, b, opts));
const [tTs, rTs] = run(() => compareMeshesTs(a, b, opts));
console.log(JSON.stringify({
  cells: nc,
  verdictWasm: rWasm.verdict,
  verdictTs: rTs.verdict,
  movedWasm: rWasm.nodes.moved,
  movedTs: rTs.nodes.moved,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
