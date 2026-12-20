#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: beam/line element section statistics
 * and default display radius (`beamStats`, `defaultBeamRadius`), TypeScript vs
 * Rust/WASM, on 1,000,000 two-node line Elements.
 *
 * Usage: npm run build:tests && node scripts/bench/beam-elements-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/beamElementsHost.js"));
const ts = require(path.join(root, "out/parser/beamElements.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (
  !wasm.loadMdpaWasm()?.WasmBeamStats ||
  !wasm.loadMdpaWasm()?.WasmBeamSegments ||
  !wasm.loadMdpaWasm()?.WasmDefaultBeamRadius
) {
  console.error("mdpa-core WASM (with beam kernels) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const C = 1_000_000;
const N = 1_000_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  coords[i * 3] = i % 100;
  coords[i * 3 + 1] = (i / 100) % 100;
  coords[i * 3 + 2] = i / 10000;
}
const entityIds = Int32Array.from({ length: C }, (_, i) => i + 1);
const connectivity = new Int32Array(C * 2);
for (let c = 0; c < C; c++) {
  connectivity[c * 2] = (c % N) + 1;
  connectivity[c * 2 + 1] = ((c + 1) % N) + 1;
}
const propertyIds = new Int32Array(C).fill(1);
const areas = new Float64Array(C);
for (let i = 0; i < C; i++) areas[i] = 0.01 + (i % 10) * 0.001;
const base = {
  nodeCount: N,
  nodeIds,
  coords,
  blocks: [{
    kind: "Elements",
    name: "beam",
    vtkCellType: 3,
    count: C,
    stride: 2,
    entityIds,
    connectivity,
    propertyIds,
  }],
  subModelParts: [],
  meta: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [0, 0, 0], max: [100, 100, 100] },
  fields: [],
};
const withField = {
  ...base,
  fields: [{
    kind: "Elemental",
    variable: "CROSS_AREA",
    components: 1,
    ids: entityIds,
    values: areas,
  }],
};
const withProperty = {
  ...base,
  blocks: [{
    ...base.blocks[0],
  }],
  properties: [{
    id: 1,
    variables: { CROSS_AREA: { kind: "number", value: 0.0201 } },
    tables: [],
  }],
};
const noSection = {
  ...base,
  blocks: [{ ...base.blocks[0], propertyIds: undefined }],
};
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => {
  f();
  const times = [];
  let result;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    result = f();
    times.push(performance.now() - t);
  }
  return [med(times), result];
};
const statsOut = (r) => ({
  blocks: r.blocks,
  cells: r.cells,
  withSection: r.withSection,
  elementsWithSection: r.elementsWithSection,
  radiusMin: r.radiusMin,
  radiusMax: r.radiusMax,
});
const results = {};
for (const [name, model] of [
  ["beamStats-field", withField],
  ["beamStats-property", withProperty],
  ["beamStats-no-section", noSection],
]) {
  const [wasmMs, wasmResult] = run(() => host.beamStats(model));
  const [tsMs, tsResult] = run(() => ts.beamStatsTs(model));
  results[name] = {
    wasm: statsOut(wasmResult),
    ts: statsOut(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
{
  const [wasmMs, wasmResult] = run(() => host.defaultBeamRadius(withField));
  const [tsMs, tsResult] = run(() => ts.defaultBeamRadiusTs(withField));
  results["defaultBeamRadius"] = {
    wasm: wasmResult,
    ts: tsResult,
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
{
  const [wasmMs, wasmResult] = run(() => host.buildBeamSegments(withProperty, { fallbackRadius: 1 }));
  const [tsMs, tsResult] = run(() => ts.buildBeamSegmentsTs(withProperty, { fallbackRadius: 1 }));
  const segOut = (r) => ({
    count: r.count,
    skipped: r.skipped,
    firstCenter: Array.from(r.centers.subarray(0, 3)),
    lastAxis: Array.from(r.axes.subarray(r.axes.length - 3)),
    firstRadius: r.radii[0],
    lastRadius: r.radii[r.radii.length - 1],
  });
  results["buildBeamSegments"] = {
    wasm: segOut(wasmResult),
    ts: segOut(tsResult),
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ cells: C, nodes: N, results }, null, 2));
