#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: field transfer across a remesh
 * (Nodal barycentric + Elemental containing-cell lookup), TypeScript vs
 * Rust/WASM, from a 998,250-tetrahedron source mesh (55^3 cubes, 175,616
 * nodes) with a 3-component Nodal field and a 1-component Elemental field to
 * a scaled target of the same size.
 *
 * Usage: npm run build:tests && node scripts/bench/remesh-fields-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { remapFieldsOntoRemesh, remapFieldsOntoRemeshTs } = require(path.join(root, "out/parser/remeshFieldsHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmRemeshFields) {
  console.error("mdpa-core WASM (with WasmRemeshFields) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

function makeMesh(n, scale, withFields) {
  const np = (n + 1) ** 3;
  const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
  const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
  const coords = new Float32Array(np * 3);
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const p = idx(i, j, k) - 1;
    coords[p * 3] = 0.5 + (i / n - 0.5) * scale;
    coords[p * 3 + 1] = 0.5 + (j / n - 0.5) * scale;
    coords[p * 3 + 2] = 0.5 + (k / n - 0.5) * scale;
  }
  const tetLocal = [[0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6]];
  const nc = n ** 3 * 6;
  const entityIds = new Int32Array(nc);
  const connectivity = new Int32Array(nc * 4);
  let c = 0;
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = [
      idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
      idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
    ];
    for (const t of tetLocal) {
      entityIds[c] = c + 1;
      for (let q = 0; q < 4; q++) connectivity[c * 4 + q] = v[t[q]];
      c++;
    }
  }
  const fields = withFields ? [
    { kind: "Nodal", variable: "D", components: 3, ids: Int32Array.from(nodeIds), values: Float64Array.from({ length: np * 3 }, (_, i) => Math.sin(i * 0.01)) },
    { kind: "Elemental", variable: "E", components: 1, ids: Int32Array.from(entityIds), values: Float64Array.from({ length: nc }, (_, i) => i * 0.5) },
  ] : [];
  return {
    nodeCount: np,
    nodeIds,
    coords,
    blocks: [{ kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4, entityIds, connectivity }],
    subModelParts: [],
    fields,
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

const n = 55;
const source = makeMesh(n, 1, true);
const target = makeMesh(n, 0.98, false);
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = async (f) => {
  await f();
  const ts = [];
  let r;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    r = await f();
    ts.push(performance.now() - t);
  }
  return [med(ts), r];
};

const [tWasm, rWasm] = await run(() => remapFieldsOntoRemesh(target, source));
const [tTs, rTs] = await run(() => remapFieldsOntoRemeshTs(target, source));
const fieldSummary = (r) => r.model.fields.map((f) => ({
  kind: f.kind,
  variable: f.variable,
  ids: f.ids.length,
  values: f.values.length,
  first: f.values[0],
  last: f.values[f.values.length - 1],
}));
console.log(JSON.stringify({
  cells: source.blocks[0].count,
  nodes: source.nodeCount,
  sourceFields: source.fields.length,
  transferredWasm: rWasm.transferred.map((t) => t.name),
  transferredTs: rTs.transferred.map((t) => t.name),
  droppedWasm: rWasm.dropped.length,
  droppedTs: rTs.dropped.length,
  nearestFallbacksWasm: rWasm.nearestFallbacks,
  nearestFallbacksTs: rTs.nearestFallbacks,
  fieldsWasm: fieldSummary(rWasm),
  fieldsTs: fieldSummary(rTs),
  tsMs: Math.round(tTs),
  wasmMs: Math.round(tWasm),
  speedup: +(tTs / tWasm).toFixed(2),
}, null, 2));
