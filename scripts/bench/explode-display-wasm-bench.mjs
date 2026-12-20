#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: exploded-view expansion
 * (`explodeExpand`), TypeScript vs Rust/WASM, on 1,000,000 quad Elements and
 * 1,000,000 nodes split across two top-level SubModelParts.
 *
 * Usage: npm run build:tests && node scripts/bench/explode-display-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/render/explodeDisplayHost.js"));
const ts = require(path.join(root, "out/parser/render/explodeDisplay.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js")).loadMdpaWasm();
if (!wasm?.WasmExplode) {
  console.error("mdpa-core WASM (with WasmExplode) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 1000;
const ny = 1000;
const n = nx * ny;
const nodeIds = Int32Array.from({ length: n }, (_, i) => i + 1);
const coords = new Float32Array(n * 3);
for (let i = 0; i < n; i++) {
  coords[i * 3] = i % nx;
  coords[i * 3 + 1] = Math.floor(i / nx);
  coords[i * 3 + 2] = 0;
}
const cellCount = (nx - 1) * (ny - 1);
const entityIds = Int32Array.from({ length: cellCount }, (_, i) => i + 1);
const connectivity = new Int32Array(cellCount * 4);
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
const half = Math.floor(cellCount / 2);
const mkPart = (name, ids) => ({
  name,
  path: name,
  nodeIds: new Int32Array(0),
  elementIds: ids,
  conditionIds: new Int32Array(0),
  geometryIds: new Int32Array(0),
  constraintIds: new Int32Array(0),
  children: [],
});
const model = {
  nodeCount: n,
  nodeIds,
  coords,
  blocks: [
    {
      kind: "Elements",
      name: "Q",
      vtkCellType: 9,
      count: cellCount,
      stride: 4,
      entityIds,
      connectivity,
      propertyIds: new Int32Array(cellCount).fill(1),
    },
  ],
  subModelParts: [mkPart("A", entityIds.slice(0, half)), mkPart("B", entityIds.slice(half))],
  meta: [],
  diagnostics: [],
  is3D: false,
  bounds: { min: [0, 0, 0], max: [nx - 1, ny - 1, 0] },
  fields: [
    {
      kind: "Nodal",
      variable: "T",
      components: 1,
      ids: nodeIds,
      values: Float64Array.from({ length: n }, (_, i) => i),
    },
  ],
  properties: [{ id: 1, variables: {}, tables: [] }],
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
const spec = { factor: 1 };
const [wasmMs, wasmResult] = run(() => host.explodeExpand(model, spec));
const [tsMs, tsResult] = run(() => ts.explodeExpandTs(model, spec));
let match =
  wasmResult.parts === tsResult.parts &&
  wasmResult.diagnostics.length === tsResult.diagnostics.length &&
  wasmResult.model.nodeCount === tsResult.model.nodeCount &&
  wasmResult.model.nodeIds.length === tsResult.model.nodeIds.length &&
  wasmResult.model.coords.length === tsResult.model.coords.length &&
  wasmResult.model.fields[0].values.length === tsResult.model.fields[0].values.length &&
  wasmResult.model.blocks[0].connectivity.length === tsResult.model.blocks[0].connectivity.length;
for (let i = 0; match && i < tsResult.model.nodeIds.length; i++) {
  if (wasmResult.model.nodeIds[i] !== tsResult.model.nodeIds[i]) match = false;
}
for (let i = 0; match && i < tsResult.model.coords.length; i++) {
  if (wasmResult.model.coords[i] !== tsResult.model.coords[i]) match = false;
}
for (let i = 0; match && i < tsResult.model.blocks[0].connectivity.length; i++) {
  if (wasmResult.model.blocks[0].connectivity[i] !== tsResult.model.blocks[0].connectivity[i]) match = false;
}
for (let i = 0; match && i < tsResult.model.fields[0].values.length; i++) {
  if (wasmResult.model.fields[0].values[i] !== tsResult.model.fields[0].values[i]) match = false;
}
console.log(
  JSON.stringify(
    {
      nodes: n,
      cells: cellCount,
      parts: wasmResult.parts,
      outNodes: wasmResult.model.nodeCount,
      separation: wasmResult.separation,
      match,
      tsMs: Math.round(tsMs),
      wasmMs: Math.round(wasmMs),
      speedup: +(tsMs / wasmMs).toFixed(2),
    },
    null,
    2
  )
);
if (!match) process.exit(1);
