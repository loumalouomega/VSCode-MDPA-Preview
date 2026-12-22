#!/usr/bin/env node
/**
 * ASCII `<DataArray>` decoding, TypeScript byte scanner vs Rust/WASM, on the
 * array shapes a 1M-tetrahedron `.vtu` holds.
 *
 * Usage: npm run build:tests && node scripts/bench/ascii-numbers-wasm-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { parseAsciiNumbersTs } = require(path.join(root, "out/parser/vtkXmlCore.js"));
const kernel = require(path.join(root, "out/parser/mdpaWasm.js")).loadMdpaWasm()?.parseAsciiNumbers;
if (!kernel) {
  console.error("mdpa-core WASM (with parseAsciiNumbers) is not built: npm run build:mdpa-wasm");
  process.exit(2);
}
const list = (n, f) => Buffer.from(Array.from({ length: n }, (_, i) => f(i)).join(" "));
const arrays = {
  "coordinates (7 digits)": list(600_000, (i) => String(parseFloat((Math.sin(i) * 10).toPrecision(7)))),
  "connectivity": list(4_000_000, (i) => String((i * 7919) % 200_000)),
  "field (17 digits)": list(600_000, (i) => String(Math.cos(i))),
};
const median = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];
for (const [name, buf] of Object.entries(arrays)) {
  const ts = [], wasm = [];
  let a, b;
  for (let i = 0; i < 7; i++) {
    let t = performance.now(); a = parseAsciiNumbersTs(buf); ts.push(performance.now() - t);
    t = performance.now(); b = kernel(buf); wasm.push(performance.now() - t);
  }
  if (Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer))) throw new Error(`${name}: results differ`);
  console.log(`${name.padEnd(24)} TS ${median(ts).toFixed(0)} ms  WASM ${median(wasm).toFixed(0)} ms  ${(median(ts) / median(wasm)).toFixed(2)}x`);
}
