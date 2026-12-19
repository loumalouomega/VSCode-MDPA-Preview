#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: transient particle tracing
 * (pathlines and streaklines), TypeScript vs Rust/WASM, on a 2-frame series
 * of 998,250-tetrahedron meshes (55^3 cubes, 175,616 nodes each), 100 seeds,
 * 5 substeps per frame and releaseCount 8 for streaklines.
 *
 * Usage: npm run build:tests && node scripts/bench/particle-trace-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { traceParticles, traceParticlesTs } = require(path.join(root, "out/parser/particleTraceHost.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.WasmParticleTracer) {
  console.error("mdpa-core WASM (with WasmParticleTracer) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

function makeFrame(n, vfn) {
  const np = (n + 1) ** 3;
  const idx = (i, j, k) => 1 + i + j * (n + 1) + k * (n + 1) * (n + 1);
  const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
  const coords = new Float32Array(np * 3);
  const values = new Float64Array(np * 3);
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const p = idx(i, j, k) - 1;
    const x = i / n, y = j / n, z = k / n;
    coords[p * 3] = x; coords[p * 3 + 1] = y; coords[p * 3 + 2] = z;
    const v = vfn(x, y, z);
    values[p * 3] = v[0]; values[p * 3 + 1] = v[1]; values[p * 3 + 2] = v[2];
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
  return {
    nodeCount: np,
    nodeIds,
    coords,
    blocks: [{ kind: "Elements", name: "Tet4", vtkCellType: 10, count: nc, stride: 4, entityIds, connectivity }],
    subModelParts: [],
    meta: [],
    fields: [{ kind: "Nodal", variable: "VELOCITY", components: 3, ids: nodeIds, values }],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

const n = 55;
const frames = [
  makeFrame(n, (x, y) => [1, 0.1 * Math.sin(x), 0.05]),
  makeFrame(n, (x, y, z) => [0.8, 0.4 + 0.1 * y, 0.05 + 0.1 * z]),
];
const seeds = Array.from({ length: 100 }, (_, i) => [0.01, ((i % 10) + 0.5) / 10, (Math.floor(i / 10) + 0.5) / 10]);
const provider = () => ({ times: [0, 1], loadFrame: async (i) => frames[i] });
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

const result = { cells: n ** 3 * 6, frames: 2, nodes: (n + 1) ** 3, seeds: seeds.length, substeps: 5 };
for (const mode of ["pathline", "streakline"]) {
  const params = mode === "pathline"
    ? { mode, variable: "VELOCITY", seeds: { kind: "points", points: seeds }, substepsPerFrame: 5 }
    : { mode, variable: "VELOCITY", seeds: { kind: "points", points: seeds }, substepsPerFrame: 5, releaseCount: 8 };
  const [tWasm, rWasm] = await run(() => traceParticles(provider(), params));
  const [tTs, rTs] = await run(() => traceParticlesTs(provider(), params));
  result[mode] = {
    linesWasm: rWasm.lines.length,
    linesTs: rTs.lines.length,
    pointsWasm: rWasm.lines.reduce((s, l) => s + l.points.length / 3, 0),
    pointsTs: rTs.lines.reduce((s, l) => s + l.points.length / 3, 0),
    cancelledWasm: rWasm.cancelled,
    cancelledTs: rTs.cancelled,
    tsMs: Math.round(tTs),
    wasmMs: Math.round(tWasm),
    speedup: +(tTs / tWasm).toFixed(2),
  };
}
console.log(JSON.stringify(result, null, 2));
