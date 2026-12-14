#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, OBJ+PLY writer phase: TypeScript vs the
 * Rust/WASM OBJ and PLY writers on the Phase 3d model (~1M tets). Both paths
 * share the `surfaceTrianglesHost` walk (already Rust when built), so the
 * difference is the routing/formatting loop. Median of 3 runs each (first
 * run warms the JIT/WASM).
 *
 * Usage: npm run build:tests && node scripts/bench/objply-writer-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const R = path.join(root, "out/parser/");
const obj = require(R + "writers/objWriter.js");
const ply = require(R + "writers/plyWriter.js");
const wasm = require(R + "mdpaWasm.js");
if (!wasm.loadMdpaWasm()?.WasmObjPlyWriter) {
  console.error("mdpa-core WASM (with WasmObjPlyWriter) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

// The Phase 3d bench model: 60x60x59 nodes, ~1M tets.
const nx = 60, ny = 60, nz = 59;
const id = (i, j, k) => 1 + i + nx * (j + ny * k);
const N = nx * ny * nz;
const nodeIds = new Int32Array(N), coords = new Float32Array(N * 3);
for (let k = 0; k < nz; k++)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const n = id(i, j, k) - 1;
      nodeIds[n] = n + 1;
      coords.set([i * 0.1 + 0.013, j * 0.1, k * 0.1], n * 3);
    }
const conn = [];
for (let k = 0; k < nz - 1; k++)
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const n = [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)];
      for (const t of [[0, 1, 2, 5], [0, 2, 3, 7], [0, 4, 5, 7], [6, 5, 2, 7], [0, 5, 2, 7]])
        for (const x of t) conn.push(n[x]);
    }
const count = conn.length / 4;
const model = {
  nodeCount: N, nodeIds, coords,
  blocks: [{
    kind: "Elements", name: "E", vtkCellType: 10, count, stride: 4,
    entityIds: Int32Array.from({ length: count }, (_, i) => i + 1),
    propertyIds: new Int32Array(count),
    connectivity: Int32Array.from(conn),
  }],
  subModelParts: [], meta: [],
  fields: [{ kind: "Nodal", variable: "T", components: 1, ids: nodeIds, values: Float64Array.from(nodeIds, (v) => v * 0.37) }],
  diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [6, 6, 6] },
};
console.log(`model: ${N.toLocaleString()} nodes, ${count.toLocaleString()} tets`);

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const time = (label, fn) => {
  fn();
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    fn();
    runs.push(performance.now() - t0);
  }
  console.log(`${label}: ${median(runs).toFixed(1)} ms`);
  return median(runs);
};

const tsObj = time("TS writeObjTs", () => obj.writeObjTs(model));
const wasmObj = time("WASM writeObj (dispatch)", () => obj.writeObj(model));
console.log(`obj speedup: ${(tsObj / wasmObj).toFixed(2)}x`);
const tsPly = time("TS writePlyTs", () => ply.writePlyTs(model));
const wasmPly = time("WASM writePly (dispatch)", () => ply.writePly(model));
console.log(`ply speedup: ${(tsPly / wasmPly).toFixed(2)}x`);
