import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { parseStl, parseStlTs } from "../parser/stlParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

// Roadmap item 87, Phase 3a: the Rust STL parser must give the same model as
// the TypeScript one, which stays as the oracle and the fallback. The weld key
// is the delicate part: it reproduces `toFixed(6)` exactly.

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.parseStlBytes;
const opts = { skip: available ? false : "mdpa-core WASM with parseStlBytes not built" };

function same(buf: Buffer, label: string): void {
  assert.deepStrictEqual(parseStl(buf), parseStlTs(buf), label);
}

function binaryStl(facets: number[][], declared = facets.length / 3): Buffer {
  const buf = Buffer.alloc(84 + (facets.length / 3) * 50);
  buf.writeUInt32LE(declared, 80);
  let off = 84;
  for (let f = 0; f < facets.length; f += 3) {
    off += 12;
    for (let v = 0; v < 3; v++) {
      const p = facets[f + v];
      buf.writeFloatLE(p[0], off);
      buf.writeFloatLE(p[1], off + 4);
      buf.writeFloatLE(p[2], off + 8);
      off += 12;
    }
    off += 2;
  }
  return buf;
}

test("example STL files parse identically", opts, () => {
  const dir = path.join(__dirname, "../../example/Geometry");
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".stl"))) {
    same(fs.readFileSync(path.join(dir, f)), f);
  }
});

test("binary weld edge cases: ties, signed zero, tiny negatives, NaN, large", opts, () => {
  const v = [
    0.0078125, -0.0078125, 0, -0, -1e-9, 1e-9, 1.5e-6, -1.5e-6, 0.5, 1e10, -1e10, 3.4e38, NaN,
    Infinity, -Infinity, 0.1, 0.30000001192092896, 123.4567890,
  ];
  const facets: number[][] = [];
  // Every ordered triple of a subset, so welds and near-welds interleave.
  for (const a of v) for (const b of v) facets.push([a, b, 0.25]);
  while (facets.length % 3) facets.push([0, 0, 0]);
  same(binaryStl(facets), "edge cases");
});

test("binary: random coordinates near the 6-decimal grid", opts, () => {
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const facets: number[][] = [];
  for (let i = 0; i < 30000; i++) {
    const g = () => Math.round((rnd() - 0.5) * 2000) / 1e6 + (rnd() < 0.3 ? 5e-7 : 0);
    facets.push([g(), g(), g()]);
  }
  same(binaryStl(facets), "random grid");
});

test("binary: declared count mismatch and empty file", opts, () => {
  same(binaryStl([[0, 0, 0], [1, 0, 0], [0, 1, 0]], 7), "declared > fits");
  same(Buffer.alloc(0), "empty");
  same(Buffer.alloc(84), "header only");
});

test("ASCII: solids, malformed lines, CRLF, specials and fallbacks", opts, () => {
  const ascii = [
    "solid first",
    "  facet normal 0 0 1",
    "    outer loop",
    "      vertex 0 0 0",
    "      vertex 1 0 0",
    "      vertex 0 1 0",
    "    endloop",
    "  endfacet",
    "  facet normal 0 0 1",
    "      vertex 1 0 0",
    "      vertex 1 1 nope",
    "      vertex 0 1 0",
    "  endfacet",
    "endsolid first",
    "facet",
    "vertex 0 0 0",
    "vertex 1 0 0",
    "vertex 0 1 0",
    "endfacet",
    "SOLID",
    "facet normal 0 0 1",
    "\tvertex 1e0 +0 .5",
    "\tvertex Infinity -Infinity 1.",
    "\tvertex 0.0000005 -0 5E-1",
    "endfacet",
    "facet normal 0 0 1",
    "vertex 1 0",
    "vertex 1 0 0",
    "vertex 0 1 0",
    "endfacet",
    "endsolid",
  ];
  same(Buffer.from(ascii.join("\n")), "LF");
  same(Buffer.from(ascii.join("\r\n")), "CRLF");
  // Fallback inputs: the WASM parser refuses them, so these exercise the TS path.
  same(Buffer.from(ascii.join("\n").replace("vertex 1 0 0", "vertex 0x1 0 0")), "hex");
  same(Buffer.from(ascii.join("\n").replace("solid first", "solid primero ñ")), "non-ASCII");
});

test("parseStl uses the WASM path for plain input", opts, () => {
  const wasm = loadMdpaWasm()!;
  const r = wasm.parseStlBytes!(binaryStl([[0, 0, 0], [1, 0, 0], [0, 1, 0]]));
  assert.ok(r);
  r.free();
  assert.equal(wasm.parseStlBytes!(Buffer.from("solid x\nfacet\nvertex 0x1 0 0\n")), undefined);
});
