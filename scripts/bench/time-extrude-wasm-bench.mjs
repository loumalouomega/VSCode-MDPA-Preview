#!/usr/bin/env node
/**
 * Probe for roadmap item 87 follow-up: space-time extrusion
 * (`timeExtrudeExpand`) TypeScript vs the Rust/WASM kernel on 1,000,000
 * node-frame rows (100 frames x 100x100 quads -> 970,299 hexahedra and
 * 7,762,392 connectivity integers).
 *
 * The WASM kernel is probe-only: it lost to the tight TypeScript typed-array
 * loop (bulk output copies dominate), so it is not wired into the host path.
 * Its numbers are kept reproducible here for the recorded skip.
 *
 * Usage: npm run build:tests && node scripts/bench/time-extrude-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ts = require(path.join(root, "out/parser/render/timeExtrudeDisplay.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js")).loadMdpaWasm();
if (!wasm?.WasmTimeExtrude) {
  console.error("mdpa-core WASM (with WasmTimeExtrude) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

function makeFrames(nx, ny, nf) {
  const n = nx * ny;
  const nodeIds = Int32Array.from({ length: n }, (_, i) => i + 1);
  const coords = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    coords[i * 3] = i % nx;
    coords[i * 3 + 1] = Math.floor(i / nx);
    coords[i * 3 + 2] = 0;
  }
  const cells = (nx - 1) * (ny - 1);
  const entityIds = Int32Array.from({ length: cells }, (_, i) => i + 1);
  const connectivity = new Int32Array(cells * 4);
  let c = 0;
  for (let y = 0; y < ny - 1; y++) {
    for (let x = 0; x < nx - 1; x++) {
      const i = y * nx + x;
      connectivity[c++] = i + 1;
      connectivity[c++] = i + 2;
      connectivity[c++] = i + nx + 2;
      connectivity[c++] = i + nx + 1;
    }
  }
  const values = Float64Array.from({ length: n }, (_, i) => i);
  const base = {
    nodeCount: n,
    nodeIds,
    coords,
    blocks: [
      {
        kind: "Elements",
        name: "Quad",
        vtkCellType: 9,
        count: cells,
        stride: 4,
        entityIds,
        connectivity,
      },
    ],
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [nx - 1, ny - 1, 0] },
    fields: [
      {
        kind: "Nodal",
        variable: "TEMP",
        components: 1,
        ids: nodeIds,
        values,
      },
    ],
  };
  const frames = [];
  for (let f = 0; f < nf; f++) frames.push({ time: f * 0.1, label: `t${f}`, model: base });
  return frames;
}

const frames = makeFrames(100, 100, 100);
const n = frames[0].model.nodeCount;
const F = frames.length;
const block = frames[0].model.blocks[0];
const field = frames[0].model.fields[0];
const nodeStride = n + 1;
let maxEntity = 0;
for (const id of block.entityIds) if (id > maxEntity) maxEntity = id;
const entityStride = maxEntity + 1;
const times = Float64Array.from(frames, (f) => f.time);
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (fn) => {
  fn();
  const times = [];
  let result;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    result = fn();
    times.push(performance.now() - t);
  }
  return [med(times), result];
};

function wasmExpand() {
  const handle = new wasm.WasmTimeExtrude(
    F,
    n,
    nodeStride,
    entityStride,
    times,
    1,
    frames[0].model.nodeIds
  );
  try {
    for (let k = 0; k < F; k++) handle.addFrameCoords(k, frames[k].model.coords);
    handle.addBlock(
      block.count,
      block.stride,
      block.entityIds,
      block.propertyIds !== undefined,
      block.connectivity,
      block.propertyIds ?? new Int32Array(0)
    );
    const fi = handle.addField(field.ids.length, field.components);
    for (let k = 0; k < F; k++) {
      const f = frames[k].model.fields[0];
      handle.addFieldFrame(fi, k, f.ids, f.values);
    }
    const nodeIds = handle.nodeIds();
    return {
      nodeIds,
      coords: handle.coords(),
      timeValues: handle.timeValues(),
      entityIds: handle.blockEntityIds(0),
      connectivity: handle.blockConnectivity(0),
      fieldIds: handle.fieldIds(fi),
      fieldValues: handle.fieldValues(fi),
      timeIds: new Int32Array(nodeIds),
    };
  } finally {
    handle.free();
  }
}

const [tsMs, tsResult] = run(() => ts.timeExtrudeExpand(frames, { scale: 1 }));
const [wasmMs, wasmResult] = run(wasmExpand);
let maxDiff = 0;
let match = true;
function near(a, b) {
  if (Object.is(a, b)) return true;
  const d = Math.abs(a - b);
  if (d > maxDiff) maxDiff = d;
  if (Number.isNaN(a) && Number.isNaN(b)) return true;
  return d <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
}
const tsModel = tsResult.model;
const pairs = [
  [tsModel.nodeIds, wasmResult.nodeIds],
  [tsModel.coords, wasmResult.coords],
  [tsModel.blocks[0].entityIds, wasmResult.entityIds],
  [tsModel.blocks[0].connectivity, wasmResult.connectivity],
  [tsModel.fields[0].ids, wasmResult.timeIds],
  [tsModel.fields[0].values, wasmResult.timeValues],
  [tsModel.fields[1].ids, wasmResult.fieldIds],
  [tsModel.fields[1].values, wasmResult.fieldValues],
];
for (const [a, b] of pairs) {
  if (a.length !== b.length) {
    match = false;
    break;
  }
  for (let i = 0; match && i < a.length; i++) if (!near(a[i], b[i])) match = false;
}
const out = {
  frames: F,
  nodes: n,
  nodeFrameRows: n * F,
  outputCells: tsResult.model.blocks[0].count,
  connectivityInts: tsResult.model.blocks[0].connectivity.length,
  match,
  maxDiff,
  tsMs: Math.round(tsMs),
  wasmMs: Math.round(wasmMs),
  speedup: +(tsMs / wasmMs).toFixed(2),
  ported: false,
};
console.log(JSON.stringify(out, null, 2));
if (!match) process.exit(1);
