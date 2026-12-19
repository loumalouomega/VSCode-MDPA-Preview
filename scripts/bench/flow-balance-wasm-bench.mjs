#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: exterior/boundary quadrature and
 * flow-balance sections, TypeScript vs Rust/WASM, on a 1,000,000-hexahedron
 * grid with 20,000 boundary-quad Conditions (Inlet/Outlet) and nodal
 * VELOCITY/PRESSURE fields.
 *
 * Usage: npm run build:tests && node scripts/bench/flow-balance-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/flowBalanceHost.js"));
const ts = require(path.join(root, "out/parser/flowBalance.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmFlowBalance) {
  console.error("mdpa-core WASM (with WasmFlowBalance) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 100;
const np = (n + 1) ** 3, nc = n ** 3;
const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
const velocity = new Float64Array(np * 3);
const pressure = new Float64Array(np);
for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
  const p = idx(i, j, k) - 1;
  coords[p * 3] = i / n; coords[p * 3 + 1] = j / n; coords[p * 3 + 2] = k / n;
  velocity[p * 3] = 1;
  pressure[p] = 100 - 5 * (i / n);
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
const condIds = [];
const condConn = [];
let cid = 1;
for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
  condIds.push(cid++);
  condConn.push(idx(0, j, k), idx(0, j, k + 1), idx(0, j + 1, k + 1), idx(0, j + 1, k));
}
const inletEnd = cid;
for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
  condIds.push(cid++);
  condConn.push(idx(n, j, k), idx(n, j + 1, k), idx(n, j + 1, k + 1), idx(n, j, k + 1));
}
const condEntityIds = Int32Array.from(condIds);
const condConnectivity = Int32Array.from(condConn);
const inletIds = condEntityIds.slice(0, inletEnd - 1);
const outletIds = condEntityIds.slice(inletEnd - 1);
const model = {
  nodeCount: np, nodeIds, coords,
  blocks: [
    { kind: "Elements", name: "Hexa8", vtkCellType: 12, count: nc, stride: 8, entityIds, connectivity },
    { kind: "Conditions", name: "Quad4", vtkCellType: 9, count: condEntityIds.length, stride: 4, entityIds: condEntityIds, connectivity: condConnectivity },
  ],
  subModelParts: [
    { name: "Inlet", path: "Inlet", nodeIds: new Int32Array(0), elementIds: new Int32Array(0), conditionIds: inletIds, geometryIds: new Int32Array(0), constraintIds: new Int32Array(0), children: [] },
    { name: "Outlet", path: "Outlet", nodeIds: new Int32Array(0), elementIds: new Int32Array(0), conditionIds: outletIds, geometryIds: new Int32Array(0), constraintIds: new Int32Array(0), children: [] },
  ],
  meta: [],
  fields: [
    { kind: "Nodal", variable: "VELOCITY", components: 3, ids: nodeIds, values: velocity },
    { kind: "Nodal", variable: "PRESSURE", components: 1, ids: nodeIds, values: pressure },
  ],
  diagnostics: [], is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
};
const sections = [{ name: "in", part: "Inlet" }, { name: "out", part: "Outlet" }];
const flowSpec = { sections, pressureDrop: { from: "in", to: "out" } };

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tExtW, extW] = run(() => host.exteriorQuadrature(model));
const [tExtT, extT] = run(() => ts.exteriorQuadratureTs(model));
const [tBndW, bndW] = run(() => host.boundaryQuadrature(model, "Inlet", "outward"));
const [tBndT, bndT] = run(() => ts.boundaryQuadratureTs(model, "Inlet", "outward"));
const [tFlowW, flowW] = run(() => host.flowBalance(model, flowSpec));
const [tFlowT, flowT] = run(() => ts.flowBalanceTs(model, flowSpec));
console.log(JSON.stringify({
  cells: nc,
  conditions: condEntityIds.length,
  exterior: {
    samplesWasm: extW.samples.length, samplesTs: extT.samples.length,
    measureWasm: extW.measure, measureTs: extT.measure,
    tsMs: Math.round(tExtT), wasmMs: Math.round(tExtW), speedup: +(tExtT / tExtW).toFixed(2),
  },
  boundary: {
    samplesWasm: bndW.samples.length, samplesTs: bndT.samples.length,
    measureWasm: bndW.measure, measureTs: bndT.measure,
    tsMs: Math.round(tBndT), wasmMs: Math.round(tBndW), speedup: +(tBndT / tBndW).toFixed(2),
  },
  flowBalance: {
    fluxWasm: flowW.sections.map((s) => s.flux),
    fluxTs: flowT.sections.map((s) => s.flux),
    tsMs: Math.round(tFlowT), wasmMs: Math.round(tFlowW), speedup: +(tFlowT / tFlowW).toFixed(2),
  },
}, null, 2));
