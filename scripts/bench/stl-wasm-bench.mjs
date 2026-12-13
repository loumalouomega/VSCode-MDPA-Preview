#!/usr/bin/env node
/**
 * Benchmark for roadmap item 87, Phase 3a: STL parsing, TypeScript vs
 * Rust/WASM, on a 1,000,000-facet welded grid surface (binary) and a
 * 250,000-facet ASCII copy.
 *
 * Usage: npm run build:tests && node scripts/bench/stl-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { parseStl, parseStlTs } = require(path.join(root, "out/parser/stlParser.js"));
const wasm = require(path.join(root, "out/parser/mdpaWasm.js"));
if (!wasm.loadMdpaWasm()?.parseStlBytes) {
  console.error("mdpa-core WASM (with parseStlBytes) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}

function grid(n) {
  const tris = [];
  const p = (i, j) => [i * 0.013, j * 0.017, Math.sin(i * 0.05) * Math.cos(j * 0.05)];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    tris.push([p(i, j), p(i + 1, j), p(i + 1, j + 1)], [p(i, j), p(i + 1, j + 1), p(i, j + 1)]);
  }
  return tris;
}

function binary(tris) {
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.writeUInt32LE(tris.length, 80);
  let off = 84;
  for (const t of tris) {
    off += 12;
    for (const v of t) { buf.writeFloatLE(v[0], off); buf.writeFloatLE(v[1], off + 4); buf.writeFloatLE(v[2], off + 8); off += 12; }
    off += 2;
  }
  return buf;
}

function ascii(tris) {
  const out = ["solid bench"];
  for (const t of tris) {
    out.push(" facet normal 0 0 1", "  outer loop");
    for (const v of t) out.push(`   vertex ${v[0]} ${v[1]} ${v[2]}`);
    out.push("  endloop", " endfacet");
  }
  out.push("endsolid bench");
  return Buffer.from(out.join("\n"));
}

const time = (f) => { const t = performance.now(); const r = f(); return [performance.now() - t, r]; };
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const run = (f) => { f(); const ts = []; let r; for (let i = 0; i < 3; i++) { const [t, v] = time(f); ts.push(t); r = v; } return [med(ts), r]; };

const report = {};
for (const [label, buf] of [["binary", binary(grid(708))], ["ascii", ascii(grid(354))]]) {
  const [tWasm, rWasm] = run(() => parseStl(buf));
  const [tTs, rTs] = run(() => parseStlTs(buf));
  report[label] = {
    bytes: buf.length,
    facets: rTs.blocks.reduce((s, b) => s + b.count, 0),
    nodesTs: rTs.nodeCount,
    nodesWasm: rWasm.nodeCount,
    tsMs: Math.round(tTs),
    wasmMs: Math.round(tWasm),
    speedup: +(tTs / tWasm).toFixed(2),
  };
}
console.log(JSON.stringify(report, null, 2));
