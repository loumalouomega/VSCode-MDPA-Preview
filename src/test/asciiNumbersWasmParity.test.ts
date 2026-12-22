import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMdpaWasm } from "../parser/mdpaWasm";
import { parseAsciiNumbers, parseAsciiNumbersTs } from "../parser/vtkXmlCore";

// ASCII DataArray decoding: the byte scanner and the Rust kernel must both give
// exactly what `split(/\s+/).map(Number)` gives, NaN tokens dropped.

const kernel = loadMdpaWasm()?.parseAsciiNumbers;
const opts = { skip: kernel ? false : "mdpa-core WASM with parseAsciiNumbers not built" };

function reference(text: string): Float64Array {
  return Float64Array.from(text.split(/\s+/).filter(Boolean).map(Number).filter((v) => !isNaN(v)));
}
const bits = (a: Float64Array): string => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("hex");

/** Deterministic mix of spellings, ordinary and awkward. */
function plainText(count: number): string {
  let state = 7;
  const rand = (): number => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const spellings = [
    () => String(Math.floor(rand() * 1e6)),
    () => String(-rand() * 1e3),
    () => ((rand() - 0.5) * 100).toPrecision(7),
    () => (rand() * 10 ** Math.floor(rand() * 60 - 30)).toExponential(Math.floor(rand() * 20)),
    () => (rand() * 1e-3).toFixed(20),
    () => String(Math.floor(rand() * 2 ** 53)) + String(Math.floor(rand() * 1e4)),
    () => ["-0", "+7", ".5", "5.", "0.000", "1e400", "5e-324", "1e-400", "00012", "1E+2"][Math.floor(rand() * 10)],
    () => ["1e", "--2", ".", "-", "1-2", "1.2.3", "e5", "+-1"][Math.floor(rand() * 8)],
  ];
  const gaps = [" ", "\n", "  ", "\t", "\r\n", "\v", "\f", "\u00a0"];
  let out = "";
  for (let i = 0; i < count; i++) {
    out += spellings[Math.floor(rand() * spellings.length)]() + gaps[Math.floor(rand() * gaps.length)];
  }
  return out;
}

test("the byte scanner decodes ASCII arrays exactly as Number does", () => {
  const odd = ["", "  ", "1", " nan 3 NaN", "Infinity -Infinity +Infinity inf", "0x10 0b11 1_0 1n", "7\u0000 8"];
  for (const text of [plainText(40000), ...odd]) {
    assert.equal(bits(parseAsciiNumbersTs(Buffer.from(text, "latin1"))), bits(reference(text)));
  }
});

test("the Rust ASCII decoder matches, and declines what only Number can read", opts, () => {
  const text = plainText(40000);
  const got = kernel!(Buffer.from(text, "latin1"));
  assert.ok(got);
  assert.equal(bits(got), bits(reference(text)));
  for (const token of ["nan", "Infinity", "inf", "0x10", "1_0"]) {
    assert.equal(kernel!(Buffer.from(`1 ${token} 2`)), undefined, token);
  }
});

test("a large array holding such a token still decodes through the dispatcher", () => {
  const text = `${plainText(2000)} Infinity nan 0x10 4`;
  assert.equal(bits(parseAsciiNumbers(Buffer.from(text, "latin1"))), bits(reference(text)));
});
