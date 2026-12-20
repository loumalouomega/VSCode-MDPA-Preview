#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: dense regular-lattice detection
 * (`detectLattice`), TypeScript vs Rust/WASM, on 1,000,000 nodes
 * (100x100x100 hexahedra with 970,299 cells).
 *
 * Usage: npm run build:tests && node scripts/bench/image-lattice-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = require(path.join(root, "out/parser/render/imageLatticeHost.js"));
const ts = require(path.join(root, "out/parser/render/imageLattice.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js")).loadMdpaWasm();
if (!wasm?.WasmDetectLattice) {
  console.error("mdpa-core WASM (with WasmDetectLattice) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 100;
const ny = 100;
const nz = 100;
const n = nx * ny * nz;
const coords = new Float32Array(n * 3);
const values = new Float64Array(n);
for (let p = 0; p < n; p++) {
  const i = p % nx;
  const j = Math.floor(p / nx) % ny;
  const k = Math.floor(p / (nx * ny));
  coords[p * 3] = 1 + 0.5 * i;
  coords[p * 3 + 1] = 2 + 0.25 * j;
  coords[p * 3 + 2] = 3 + 2 * k;
  values[p] = p;
}
const cellCount = (nx - 1) * (ny - 1) * (nz - 1);
const model = {
  nodeCount: n,
  nodeIds: Int32Array.from({ length: n }, (_, i) => i + 1),
  coords,
  blocks: [
    {
      kind: "Elements",
      name: "hex",
      vtkCellType: 12,
      count: cellCount,
      stride: 8,
      entityIds: Int32Array.from({ length: cellCount }, (_, i) => i + 1),
      connectivity: new Int32Array(0),
    },
  ],
  subModelParts: [],
  meta: [],
  diagnostics: [],
  is3D: true,
  bounds: { min: [1, 2, 3], max: [50.5, 26.75, 201] },
  fields: [
    {
      kind: "Nodal",
      variable: "D",
      components: 1,
      ids: Int32Array.from({ length: n }, (_, i) => i + 1),
      values,
    },
  ],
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
const [wasmMs, wasmResult] = run(() => host.detectLattice(model));
const [tsMs, tsResult] = run(() => ts.detectLatticeTs(model));
let match =
  !!wasmResult &&
  !!tsResult &&
  wasmResult.scalars.length === tsResult.scalars.length &&
  wasmResult.dims.every((v, i) => v === tsResult.dims[i]) &&
  wasmResult.origin.every((v, i) => v === tsResult.origin[i]) &&
  wasmResult.spacing.every((v, i) => v === tsResult.spacing[i]);
if (match) {
  for (let s = 0; s < tsResult.scalars.length && match; s++) {
    const a = wasmResult.scalars[s];
    const b = tsResult.scalars[s];
    match =
      a.name === b.name &&
      a.range[0] === b.range[0] &&
      a.range[1] === b.range[1] &&
      a.values.length === b.values.length;
    for (let i = 0; match && i < b.values.length; i++) {
      if (!Object.is(a.values[i], b.values[i])) match = false;
    }
  }
}
const summary = (r) =>
  r
    ? {
        dims: r.dims,
        origin: r.origin,
        spacing: r.spacing,
        scalars: r.scalars.map((s) => ({
          name: s.name,
          range: s.range,
          first: s.values[0],
          last: s.values[s.values.length - 1],
        })),
      }
    : null;
console.log(
  JSON.stringify(
    {
      nodes: n,
      cells: cellCount,
      match,
      tsMs: Math.round(tsMs),
      wasmMs: Math.round(wasmMs),
      speedup: +(tsMs / wasmMs).toFixed(2),
      wasm: summary(wasmResult),
      ts: summary(tsResult),
    },
    null,
    2
  )
);
if (!match) process.exit(1);
