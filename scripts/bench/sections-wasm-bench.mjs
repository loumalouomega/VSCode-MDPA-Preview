#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: beam drawing/profile assignment and
 * local beam axes (`buildBeamDrawing`, `beamLocalAxes`), TypeScript vs
 * Rust/WASM, on 1,000,000 two-node line Elements.
 *
 * Usage: npm run build:tests && node scripts/bench/sections-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/render/sectionsHost.js"));
const ts = require(path.join(root, "out/parser/render/sections.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmBeamDrawing || !wasm.loadMdpaWasm()?.WasmBeamLocalAxes) {
  console.error(
    "mdpa-core WASM (with WasmBeamDrawing/WasmBeamLocalAxes) is not built: npm run build:mdpa-wasm"
  );
  process.exit(2);
}

const C = 1_000_000;
const N = 1_000_000;
const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
const coords = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  coords[i * 3] = i % 1000;
  coords[i * 3 + 1] = Math.floor(i / 1000) % 1000;
  coords[i * 3 + 2] = i / 1000000;
}
const entityIds = Int32Array.from({ length: C }, (_, i) => i + 1);
const connectivity = new Int32Array(C * 2);
for (let c = 0; c < C; c++) {
  connectivity[c * 2] = (c % N) + 1;
  connectivity[c * 2 + 1] = ((c + 1) % N) + 1;
}
const RECT_I = 8.333333333333334e-6;
const I_AREA = 0.0038;
const I_I22 = 1.6816666666666667e-6;
const I_I33 = 2.2926666666666666e-5;
function prop(id, vars) {
  const variables = {};
  for (const [name, value] of Object.entries(vars)) {
    variables[name] =
      typeof value === "number"
        ? { kind: "number", value }
        : { kind: "string", value };
  }
  return { id, variables, tables: [] };
}
function makeModel(properties, propertyIds) {
  return {
    nodeCount: N,
    nodeIds,
    coords,
    blocks: [
      {
        kind: "Elements",
        name: "beam",
        vtkCellType: 3,
        count: C,
        stride: 2,
        entityIds,
        connectivity,
        propertyIds,
      },
    ],
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1000, 1000, 1] },
    fields: [],
    properties,
  };
}
const uniformProps = new Int32Array(C).fill(1);
const alternatingProps = new Int32Array(C);
for (let i = 0; i < C; i++) alternatingProps[i] = (i & 1) + 1;
const circleModel = makeModel([prop(1, { CROSS_AREA: 0.02 })], uniformProps);
const profileModel = makeModel(
  [
    prop(1, { CROSS_AREA: 0.01, I22: RECT_I, I33: RECT_I, SECTION_TYPE: "RECT" }),
    prop(2, { CROSS_AREA: I_AREA, I22: I_I22, I33: I_I33, SECTION_TYPE: "I" }),
  ],
  alternatingProps
);
const axesModel = makeModel([prop(1, { ANG_ROT: 0.35 })], uniformProps);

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

function drawingMatch(wasmR, tsR) {
  let maxDiff = 0;
  const near = (a, b) => {
    const d = Math.abs(a - b);
    if (d > maxDiff) maxDiff = d;
    return d <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
  };
  let ok =
    wasmR.profiles.length === tsR.profiles.length &&
    wasmR.equivalent === tsR.equivalent &&
    wasmR.skipped === tsR.skipped &&
    wasmR.centers.length === tsR.centers.length &&
    wasmR.axes.length === tsR.axes.length;
  for (let i = 0; ok && i < tsR.centers.length; i++) ok = near(wasmR.centers[i], tsR.centers[i]);
  for (let i = 0; ok && i < tsR.axes.length; i++) ok = near(wasmR.axes[i], tsR.axes[i]);
  for (let i = 0; ok && i < tsR.profiles.length; i++) {
    const a = wasmR.profiles[i];
    const b = tsR.profiles[i];
    ok = a.shape === b.shape && a.equivalent === b.equivalent && near(a.h, b.h) && near(a.w, b.w);
  }
  return { ok, maxDiff };
}

function axesMatch(wasmR, tsR) {
  let maxDiff = 0;
  const near = (a, b) => {
    const d = Math.abs(a - b);
    if (d > maxDiff) maxDiff = d;
    return d <= 1e-6;
  };
  let ok =
    wasmR.order.length === tsR.order.length &&
    wasmR.unresolvable === tsR.unresolvable &&
    wasmR.x.length === tsR.x.length;
  for (let i = 0; ok && i < tsR.x.length; i++) {
    ok = near(wasmR.x[i], tsR.x[i]) && near(wasmR.y[i], tsR.y[i]) && near(wasmR.z[i], tsR.z[i]);
  }
  for (let i = 0; ok && i < tsR.order.length; i++) {
    ok =
      wasmR.order[i].block === tsR.order[i].block &&
      wasmR.order[i].index === tsR.order[i].index;
  }
  return { ok, maxDiff };
}

const results = {};
for (const [name, model, opts, axes] of [
  ["buildBeamDrawing-circle", circleModel, { fallbackDiameter: 2 }, false],
  ["buildBeamDrawing-rect-i", profileModel, { fallbackDiameter: 2 }, false],
  ["beamLocalAxes-roll", axesModel, {}, true],
]) {
  const [wasmMs, wasmResult] = run(() =>
    axes ? host.beamLocalAxes(model, opts) : host.buildBeamDrawing(model, opts)
  );
  const [tsMs, tsResult] = run(() =>
    axes ? ts.beamLocalAxesTs(model, opts) : ts.buildBeamDrawingTs(model, opts)
  );
  const match = axes ? axesMatch(wasmResult, tsResult) : drawingMatch(wasmResult, tsResult);
  results[name] = {
    wasm: axes
      ? { cells: wasmResult.order.length, unresolvable: wasmResult.unresolvable }
      : {
          profiles: wasmResult.profiles.length,
          equivalent: wasmResult.equivalent,
          skipped: wasmResult.skipped,
        },
    match: match.ok,
    maxDiff: match.maxDiff,
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify({ cells: C, nodes: N, results }, null, 2));
if (Object.values(results).some((r) => !r.match)) process.exit(1);
