import { test } from "node:test";
import assert from "node:assert/strict";
import { freeQuietly, isWasmFault, wasmOrFallback } from "../parser/mdpaWasm";

// A WASM trap (a Rust panic under panic = "abort", including allocation failure
// at wasm32's 4 GB) must fall back to TypeScript instead of surfacing as an
// "unreachable" error, and must not be hidden by the borrow-guard error that a
// later free() of the trapped handle throws. Measured 2026-12-13: the skin
// extractor trapped on 13.4M tetrahedra and free() replaced the real error.

const RuntimeErrorCtor = (globalThis as unknown as { WebAssembly: { RuntimeError: new (m: string) => Error } }).WebAssembly.RuntimeError;

test("isWasmFault recognises traps and borrow-guard errors only", () => {
  assert.ok(isWasmFault(new RuntimeErrorCtor("unreachable")));
  assert.ok(isWasmFault(new Error("attempted to take ownership of Rust value while it was borrowed")));
  assert.ok(!isWasmFault(new Error("cancelled")));
  assert.ok(!isWasmFault(Object.assign(new Error("no such file"), { code: "ENOENT" })));
});

test("freeQuietly swallows a throwing free", () => {
  freeQuietly({ free: () => { throw new Error("borrowed"); } });
  freeQuietly(undefined);
});

test("wasmOrFallback: ordinary errors propagate, faults fall back", () => {
  assert.throws(() => wasmOrFallback(() => { throw new Error("cancelled"); }, () => 1), /cancelled/);
  assert.equal(wasmOrFallback(() => 2, () => 1), 2);
  // Last, because a fault retires the module for the rest of this process.
  assert.equal(wasmOrFallback(() => { throw new RuntimeErrorCtor("unreachable"); }, () => 1), 1);
});
