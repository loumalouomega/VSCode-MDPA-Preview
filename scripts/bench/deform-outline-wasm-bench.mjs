#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87 follow-up: undeformed outline extraction
 * (`deformOutlineLines`), TypeScript vs Rust/WASM, on ~1M cell corners:
 *  - 501x501 surface grid: 250,000 quads / 1,000,000 corners, full edge output;
 *  - 50x50x50 hex grid: 117,649 hexes / 941,192 corners, default segment cap.
 *
 * Usage: npm run build:tests && node scripts/bench/deform-outline-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { prepareNodes } = require(path.join(root, "out/parser/render/displayGeometry.js"));
const host = require(path.join(root, "out/parser/render/deformOutlineHost.js"));
const ts = require(path.join(root, "out/parser/render/deformOutline.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js")).loadMdpaWasm();
if (!wasm?.WasmDeformOutline) {
  console.error("mdpa-core WASM (with WasmDeformOutline) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

function prepOf(nodeIds, coords) {
  return prepareNodes({
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(coords),
    blocks: [],
    subModelParts: [],
    fields: [],
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  });
}

// Surface 501x501 grid.
const snx = 501;
const sny = 501;
const scur = [];
for (let i = 0; i < snx * sny; i++) {
  scur.push(i % snx, Math.floor(i / snx), 0.2 * Math.sin((i % snx) * 0.1));
}
const surfacePrep = prepOf(Array.from({ length: snx * sny }, (_, i) => i + 1), scur);
const surfaceCells = [];
for (let y = 0; y < sny - 1; y++) {
  for (let x = 0; x < snx - 1; x++) {
    const i = x + snx * y;
    surfaceCells.push({ cellType: 9, nodeIds: new Int32Array([i + 1, i + 2, i + snx + 2, i + snx + 1]) });
  }
}

// Volume 50^3 hex grid.
const vnx = 50;
const vny = 50;
const vnz = 50;
const vcoords = [];
for (let i = 0; i < vnx * vny * vnz; i++) {
  vcoords.push(i % vnx, Math.floor(i / vnx) % vny, Math.floor(i / (vnx * vny)));
}
const volumePrep = prepOf(Array.from({ length: vnx * vny * vnz }, (_, i) => i + 1), vcoords);
const volumeCells = [];
for (let z = 0; z < vnz - 1; z++) {
  for (let y = 0; y < vny - 1; y++) {
    for (let x = 0; x < vnx - 1; x++) {
      const b = x + vnx * (y + vny * z) + 1;
      volumeCells.push({
        cellType: 12,
        nodeIds: new Int32Array([
          b, b + 1, b + 1 + vnx, b + vnx,
          b + vnx * vny, b + 1 + vnx * vny, b + 1 + vnx + vnx * vny, b + vnx + vnx * vny,
        ]),
      });
    }
  }
}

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
const results = {};
for (const [name, cells, prep, opts] of [
  ["surface-full", surfaceCells, surfacePrep, { maxSegments: 2_000_000 }],
  ["volume-hex-default", volumeCells, volumePrep, {}],
]) {
  const [wasmMs, wasmResult] = run(() => host.deformOutlineLines(cells, prep, opts));
  const [tsMs, tsResult] = run(() => ts.deformOutlineLinesTs(cells, prep, opts));
  let match =
    wasmResult.segments === tsResult.segments &&
    wasmResult.truncated === tsResult.truncated &&
    wasmResult.skippedCells === tsResult.skippedCells &&
    wasmResult.geometry.points === prep.coords;
  const gl = wasmResult.geometry.lines;
  const tl = tsResult.geometry.lines;
  if ((gl === undefined) !== (tl === undefined)) match = false;
  if (match && tl) {
    if (gl.length !== tl.length) match = false;
    for (let i = 0; match && i < tl.length; i++) if (gl[i] !== tl[i]) match = false;
  }
  results[name] = {
    corners: cells.reduce((n, c) => n + c.nodeIds.length, 0),
    segments: wasmResult.segments,
    truncated: wasmResult.truncated,
    skipped: wasmResult.skippedCells,
    match,
    tsMs: Math.round(tsMs),
    wasmMs: Math.round(wasmMs),
    speedup: +(tsMs / wasmMs).toFixed(2),
  };
}
console.log(JSON.stringify(results, null, 2));
if (Object.values(results).some((r) => !r.match)) process.exit(1);
