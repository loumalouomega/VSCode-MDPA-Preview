#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: revolved (axisymmetric) field
 * integrals, TypeScript vs Rust/WASM, on ~1,000,000 planar triangles
 * (707 x 707 cells x 2 triangles) with an Elemental field and one Body part.
 *
 * Usage: npm run build:tests && node scripts/bench/revolved-integrate-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { integrateRevolved } = require(path.join(root, "out/parser/revolvedIntegrateHost.js"));
const { integrateRevolvedTs } = require(path.join(root, "out/parser/revolvedIntegrate.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmRevolvedIntegrate) {
  console.error("mdpa-core WASM (with WasmRevolvedIntegrate) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 707;
const ny = 707;
const np = (nx + 1) * (ny + 1);
const nc = nx * ny * 2;
const idx = (ix, iy) => ix + iy * (nx + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
for (let iy = 0; iy <= ny; iy++) for (let ix = 0; ix <= nx; ix++) {
  const p = idx(ix, iy);
  coords[p * 3] = ix / nx;
  coords[p * 3 + 1] = iy / ny;
}
const entityIds = new Int32Array(nc);
const connectivity = new Int32Array(nc * 3);
let c = 0;
for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
  const n00 = idx(ix, iy) + 1;
  const n10 = idx(ix + 1, iy) + 1;
  const n11 = idx(ix + 1, iy + 1) + 1;
  const n01 = idx(ix, iy + 1) + 1;
  entityIds[c] = c + 1;
  connectivity.set([n00, n10, n11], c * 3);
  c++;
  entityIds[c] = c + 1;
  connectivity.set([n00, n11, n01], c * 3);
  c++;
}
const values = new Float64Array(nc);
for (let i = 0; i < nc; i++) values[i] = i * 0.01;
const model = {
  nodeCount: np,
  nodeIds,
  coords,
  blocks: [{
    kind: "Elements", name: "Tri3", vtkCellType: 5, count: nc, stride: 3,
    entityIds, connectivity,
  }],
  subModelParts: [{
    name: "Body", path: "Body", nodeIds, elementIds: entityIds,
    conditionIds: new Int32Array(0), geometryIds: new Int32Array(0),
    constraintIds: new Int32Array(0), children: [],
  }],
  meta: [],
  fields: [{ kind: "Elemental", variable: "P", components: 1, ids: entityIds, values }],
  diagnostics: [],
  is3D: false,
  bounds: { min: [0, 0, 0], max: [1, 1, 0] },
};

const time = async (f) => { const t = performance.now(); const r = await f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = async (f) => {
  await f();
  const ts = [];
  let r;
  for (let i = 0; i < 3; i++) { const [t, v] = await time(f); ts.push(t); r = v; }
  return [med(ts), r];
};

const [tWasm, rWasm] = await run(() => integrateRevolved(model, ["P"], "y"));
const [tTs, rTs] = await run(() => integrateRevolvedTs(model, ["P"], "y"));
console.log(JSON.stringify({
  cells: nc,
  totalWasm: rWasm[0].domain.total[0],
  totalTs: rTs[0].domain.total[0],
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
