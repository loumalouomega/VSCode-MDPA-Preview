#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, PLY phase: TypeScript vs the Rust/WASM PLY
 * parser on a generated ~1M-face PLY in both flavours (ascii token stream and
 * binary_little_endian). Median of 3 runs each (first run warms the JIT/WASM).
 *
 * Usage: npm run build:tests && node scripts/bench/ply-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ply = require(path.join(root, "out/parser/plyParser.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.parsePlyBytes) {
  console.error("mdpa-core WASM (with parsePlyBytes) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

const nx = 500, ny = 500, nz = 4;
const id = (i, j, k) => i + (nx + 1) * (j + (ny + 1) * k); // 0-based
const nVerts = (nx + 1) * (ny + 1) * (nz + 1);

const asciiLines = [
  "ply",
  "format ascii 1.0",
  `element vertex ${nVerts}`,
  "property float x",
  "property float y",
  "property float z",
  "property float temp",
  `element face ${nx * ny * nz * 2}`,
  "property list uchar int vertex_indices",
  "end_header",
];
for (let k = 0; k <= nz; k++)
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) asciiLines.push(`${i * 0.01} ${j * 0.01} ${k * 0.25} ${i + j + k}`);
const faces = [];
for (let k = 0; k < nz; k++)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = id(i, j, k), b = id(i + 1, j, k), c = id(i + 1, j + 1, k), d = id(i, j + 1, k);
      faces.push([a, b, c], [a, c, d]);
    }
for (const f of faces) asciiLines.push(`3 ${f[0]} ${f[1]} ${f[2]}`);
const asciiBuf = Buffer.from(asciiLines.join("\n"), "latin1");

const header = Buffer.from(
  [
    "ply",
    "format binary_little_endian 1.0",
    `element vertex ${nVerts}`,
    "property float x",
    "property float y",
    "property float z",
    "property float temp",
    `element face ${faces.length}`,
    "property list uchar int vertex_indices",
    "end_header",
    "",
  ].join("\n"),
  "latin1"
);
const binBody = Buffer.alloc(nVerts * 16 + faces.length * 13);
let off = 0;
for (let k = 0; k <= nz; k++)
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      binBody.writeFloatLE(i * 0.01, off);
      binBody.writeFloatLE(j * 0.01, off + 4);
      binBody.writeFloatLE(k * 0.25, off + 8);
      binBody.writeFloatLE(i + j + k, off + 12);
      off += 16;
    }
for (const f of faces) {
  binBody.writeUInt8(3, off); off += 1;
  for (const v of f) { binBody.writeInt32LE(v, off); off += 4; }
}
const binBuf = Buffer.concat([header, binBody]);
console.log(`ascii ${(asciiBuf.length / 1e6).toFixed(1)} MB, binary ${(binBuf.length / 1e6).toFixed(1)} MB, ${nVerts.toLocaleString()} verts, ${faces.length.toLocaleString()} faces`);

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

for (const [label, buf] of [["ascii", asciiBuf], ["binary", binBuf]]) {
  const tsMs = time(`${label} TS parsePlyTs`, () => ply.parsePlyTs(buf));
  const wasmMs = time(`${label} WASM parsePly`, () => ply.parsePly(buf));
  console.log(`${label} speedup: ${(tsMs / wasmMs).toFixed(2)}x`);
}
