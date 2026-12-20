#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: boundary flux recovery from nodal
 * reactions, TypeScript vs Rust/WASM, on a 1,000,000-hexahedron grid with
 * 60,000 boundary-quad Conditions and 60,002 part nodes.
 *
 * Usage: npm run build:tests && node scripts/bench/boundary-flux-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { recoverBoundaryFlux } = require(path.join(root, "out/parser/boundaryFluxHost.js"));
const { recoverBoundaryFluxTs } = require(path.join(root, "out/parser/boundaryFlux.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmBoundaryFlux) {
  console.error("mdpa-core WASM (with WasmBoundaryFlux) is not built: npm run build:mdpa-wasm");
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
const condIds = [], condConn = [], surf = new Set();
let cid = 1;
const quad = (ids) => { condIds.push(cid++); condConn.push(...ids); for (const id of ids) surf.add(id); };
for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
  quad([idx(0, j, k), idx(0, j, k + 1), idx(0, j + 1, k + 1), idx(0, j + 1, k)]);
  quad([idx(n, j, k), idx(n, j + 1, k), idx(n, j + 1, k + 1), idx(n, j, k + 1)]);
  quad([idx(j, 0, k), idx(j + 1, 0, k), idx(j + 1, 0, k + 1), idx(j, 0, k + 1)]);
  quad([idx(j, n, k), idx(j, n, k + 1), idx(j + 1, n, k + 1), idx(j + 1, n, k)]);
  quad([idx(j, k, 0), idx(j, k + 1, 0), idx(j + 1, k + 1, 0), idx(j + 1, k, 0)]);
  quad([idx(j, k, n), idx(j + 1, k, n), idx(j + 1, k + 1, n), idx(j, k + 1, n)]);
}
const cids = Int32Array.from(condIds);
const snodes = Int32Array.from(surf);
const loadValues = new Float64Array(snodes.length * 3);
for (let i = 0; i < snodes.length; i++) {
  const id = snodes[i];
  loadValues[i * 3] = Math.sin(id * 0.37) * 10;
  loadValues[i * 3 + 1] = Math.cos(id * 0.21) * 7;
  loadValues[i * 3 + 2] = Math.sin(id * 0.11) * 3;
}
const model = {
  nodeCount: np, nodeIds, coords,
  blocks: [
    { kind: "Elements", name: "Hexa8", vtkCellType: 12, count: nc, stride: 8, entityIds, connectivity },
    { kind: "Conditions", name: "Quad", vtkCellType: 9, count: cids.length, stride: 4, entityIds: cids, connectivity: Int32Array.from(condConn) },
  ],
  subModelParts: [{
    name: "Surface", path: "Surface", nodeIds: snodes, elementIds: new Int32Array(0),
    conditionIds: cids, geometryIds: new Int32Array(0), constraintIds: new Int32Array(0), children: [],
  }],
  meta: [],
  fields: [{ kind: "Nodal", variable: "REACTION", components: 3, ids: snodes, values: loadValues }],
  diagnostics: [], is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const params = { part: "Surface", variable: "REACTION" };

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => recoverBoundaryFlux(model, params));
const [tTs, rTs] = run(() => recoverBoundaryFluxTs(model, params));
console.log(JSON.stringify({
  cells: nc,
  faces: rWasm.faces,
  nodes: rWasm.nodes,
  areaWasm: rWasm.area,
  areaTs: rTs.area,
  integralWasm: rWasm.integral,
  integralTs: rTs.integral,
  iterationsWasm: rWasm.iterations,
  iterationsTs: rTs.iterations,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
