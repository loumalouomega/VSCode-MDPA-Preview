#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: load-case geometry hash, linear
 * combination and envelope (`computeMeshGeometryHash`, `combineLoadCases`,
 * `computeLoadEnvelope`), TypeScript vs Rust/WASM, on 1,000,000 nodes/rows
 * with 3-component Nodal fields.
 *
 * Usage: npm run build:tests && node scripts/bench/load-case-combine-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/loadCaseCombineHost.js"));
const ts = require(path.join(root, "out/parser/loadCaseCombine.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
const core = wasm.loadMdpaWasm();
if (!core?.meshGeometryHash || !core?.WasmLoadCaseTarget) {
  console.error(
    "mdpa-core WASM (with meshGeometryHash/WasmLoadCaseTarget) is not built: npm run build:mdpa-wasm"
  );
  process.exit(2);
}

const N = 1_000_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  coords[i * 3] = i * 0.001;
  coords[i * 3 + 1] = i * 0.002;
  coords[i * 3 + 2] = i * 0.003;
}
const valuesA = new Float64Array(N * 3);
const valuesB = new Float64Array(N * 3);
for (let i = 0; i < N; i++) {
  valuesA[i * 3] = 1 + (i % 10);
  valuesA[i * 3 + 1] = 2;
  valuesA[i * 3 + 2] = 3;
  valuesB[i * 3] = 10 + (i % 10);
  valuesB[i * 3 + 1] = 20;
  valuesB[i * 3 + 2] = 30;
}
const makeModel = (values) => ({
  nodeCount: N,
  nodeIds,
  coords,
  blocks: [],
  subModelParts: [],
  meta: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  fields: [{
    kind: "Nodal", variable: "U", components: 3, ids: nodeIds, values,
  }],
});
const modelA = makeModel(valuesA);
const modelB = makeModel(valuesB);
const baseHash = ts.computeMeshGeometryHashTs(modelA);
const caseA = { label: "A", path: "a.vtu", model: modelA, meshHash: baseHash };
const caseB = { label: "B", path: "b.vtu", model: modelB, meshHash: baseHash };
const combineTerms = [
  { term: { path: "a.vtu", factor: 2 }, caseData: caseA },
  { term: { path: "b.vtu", factor: 3 }, caseData: caseB },
];
const combineDef = {
  name: "2A+3B",
  terms: [{ path: "a.vtu", factor: 2 }, { path: "b.vtu", factor: 3 }],
};
const envelopeDef = {
  name: "Env",
  mode: "absMax",
  sources: [{ path: "a.vtu" }, { path: "b.vtu" }],
};

const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f, iterations = 3) => {
  f();
  const times = [];
  let result;
  for (let i = 0; i < iterations; i++) {
    const t = performance.now();
    result = f();
    times.push(performance.now() - t);
  }
  return [med(times), result];
};
const results = {};

{
  const [wasmMs, wasmResult] = run(() => host.computeMeshGeometryHash(modelA), 5);
  const [tsMs, tsResult] = run(() => ts.computeMeshGeometryHashTs(modelA), 3);
  results.hash = {
    wasm: { hash: wasmResult },
    ts: { hash: tsResult },
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
{
  const [wasmMs, wasmResult] = run(() => host.combineLoadCases(modelA, combineTerms, combineDef));
  const [tsMs, tsResult] = run(() => ts.combineLoadCasesTs(modelA, combineTerms, combineDef));
  const summary = (r) => ({
    baseHash: r.baseHash,
    fields: r.fields.length,
    gaps: r.gaps,
    first: r.fields[0]?.values[0],
    last: r.fields[0]?.values.at(-1),
    summary: r.summary,
  });
  results.combine = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
{
  const [wasmMs, wasmResult] = run(() => host.computeLoadEnvelope(modelA, [caseA, caseB], envelopeDef));
  const [tsMs, tsResult] = run(() => ts.computeLoadEnvelopeTs(modelA, [caseA, caseB], envelopeDef));
  const summary = (r) => ({
    baseHash: r.baseHash,
    fields: r.fields.length,
    governing: r.governingFields.length,
    gaps: r.gaps,
    first: r.fields[0]?.values[0],
    last: r.fields[0]?.values.at(-1),
    firstGov: r.governingFields[0]?.values[0],
    lastGov: r.governingFields[0]?.values.at(-1),
    summary: r.summary,
  });
  results.envelope = {
    wasm: summary(wasmResult),
    ts: summary(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ nodes: N, components: 3, results }, null, 2));
