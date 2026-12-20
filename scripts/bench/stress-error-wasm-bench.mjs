#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: structural stress-error recovery and
 * energy-norm estimate, TypeScript vs Rust/WASM, on a ~1,000,000-triangle 2D
 * grid (707 x 707 cells x 2 triangles) with one Body SubModelPart.
 *
 * Usage: npm run build:tests && node scripts/bench/stress-error-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { estimateStressErrorModel } = require(path.join(root, "out/parser/stressErrorHost.js"));
const { estimateStressErrorModelTs } = require(path.join(root, "out/parser/stressError.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmStressError) {
  console.error("mdpa-core WASM (with WasmStressError) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 707;
const ny = 707;
const np = (nx + 1) * (ny + 1);
const nc = nx * ny * 2;
const idx = (ix, iy) => ix + iy * (nx + 1);
const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
const coords = new Float32Array(np * 3);
const disp = new Float64Array(np * 3);
for (let iy = 0; iy <= ny; iy++) for (let ix = 0; ix <= nx; ix++) {
  const p = idx(ix, iy);
  const x = ix / nx;
  const y = iy / ny;
  coords[p * 3] = x;
  coords[p * 3 + 1] = y;
  disp[p * 3] = 1e-3 * x;
  disp[p * 3 + 1] = -3e-4 * y;
}
const entityIds = new Int32Array(nc);
const propertyIds = new Int32Array(nc);
const connectivity = new Int32Array(nc * 3);
let c = 0;
for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
  const n00 = idx(ix, iy) + 1;
  const n10 = idx(ix + 1, iy) + 1;
  const n11 = idx(ix + 1, iy + 1) + 1;
  const n01 = idx(ix, iy + 1) + 1;
  entityIds[c] = c + 1; propertyIds[c] = 1;
  connectivity.set([n00, n10, n11], c * 3); c++;
  entityIds[c] = c + 1; propertyIds[c] = 1;
  connectivity.set([n00, n11, n01], c * 3); c++;
}
const model = {
  properties: [{
    id: 1,
    variables: {
      YOUNG_MODULUS: { kind: "number", value: 210e9 },
      POISSON_RATIO: { kind: "number", value: 0.3 },
    },
    tables: [],
  }],
  nodeIds,
  coords,
  nodeCount: np,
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
  is3D: false,
  fields: [{
    kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: nodeIds, values: disp,
  }],
  constraints: [],
  diagnostics: [],
  bounds: { min: [0, 0, 0], max: [1, 1, 0] },
};
const params = { variable: "DISPLACEMENT" };

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => estimateStressErrorModel(model, params));
const [tTs, rTs] = run(() => estimateStressErrorModelTs(model, params));
console.log(JSON.stringify({
  cells: nc,
  evaluatedWasm: rWasm.numEvaluated,
  evaluatedTs: rTs.numEvaluated,
  relativeErrorPercentWasm: rWasm.relativeErrorPercent,
  relativeErrorPercentTs: rTs.relativeErrorPercent,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
