#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: tensor invariants, cylindrical
 * transforms and principal-direction glyphs, TypeScript vs Rust/WASM, on
 * 1,000,000 nodal 6-component stress tensors.
 *
 * Usage: npm run build:tests && node scripts/bench/tensor-invariants-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { computeTensorInvariants } = require(path.join(root, "out/parser/tensorInvariantsHost.js"));
const { computeTensorInvariantsTs } = require(path.join(root, "out/parser/tensorInvariants.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmTensorInvariants) {
  console.error("mdpa-core WASM (with WasmTensorInvariants) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const n = 100;
const count = n ** 3;
const nodeIds = Int32Array.from({ length: count }, (_, i) => i + 1);
const coords = new Float32Array(count * 3);
const values = new Float64Array(count * 6);
let p = 0;
for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, p++) {
  coords[p * 3] = i * 0.1;
  coords[p * 3 + 1] = j * 0.1;
  coords[p * 3 + 2] = k * 0.1;
  values[p * 6] = 2 + i * 0.01;
  values[p * 6 + 1] = -1 + j * 0.01;
  values[p * 6 + 2] = 0.25 + k * 0.01;
  values[p * 6 + 3] = 0.3;
  values[p * 6 + 4] = -0.2;
  values[p * 6 + 5] = 0.4;
}
const model = {
  nodeCount: count,
  nodeIds,
  coords,
  blocks: [],
  subModelParts: [],
  fields: [{ kind: "Nodal", variable: "STRESS", components: 6, ids: nodeIds, values }],
  meta: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [9.9, 9.9, 9.9] },
};
const params = {
  variable: "STRESS",
  invariants: ["vonMises", "tresca", "principalMax", "principalMin"],
  cylindrical: { axis: [0, 0, 1], origin: [5, 5, 0] },
  includePrincipalGlyphs: true,
};

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const [tWasm, rWasm] = run(() => computeTensorInvariants(model, params));
const [tTs, rTs] = run(() => computeTensorInvariantsTs(model, params));
console.log(JSON.stringify({
  tensors: count,
  fieldsWasm: rWasm.fields.length,
  fieldsTs: rTs.fields.length,
  glyphsWasm: rWasm.principalGlyphs?.count ?? 0,
  glyphsTs: rTs.principalGlyphs?.count ?? 0,
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
