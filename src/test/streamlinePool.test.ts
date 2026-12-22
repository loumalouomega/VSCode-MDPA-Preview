/**
 * Streamlines traced on several threads must be the single-threaded result, line
 * for line and in the same order, including when the run is cut short.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { flowDuct } from "./fixtures/shapes";
import { loadMdpaWasm } from "../parser/mdpaWasm";
import { streamlineKernel } from "../parser/geomKernels";
import { traceStreamlinesWithKernel } from "../parser/streamlines";
import type { StreamlineKernel, StreamlineParams } from "../parser/streamlines";
import { traceStreamlinesPooled } from "../streamlinePool";

const Ctor = loadMdpaWasm()?.WasmStreamlineTracer;
const opts = { skip: Ctor ? false : "mdpa-core WASM not built" };
const kernel = (): StreamlineKernel => streamlineKernel(Ctor!);

const model = flowDuct({ velocity: () => [1, 0, 0], pressure: () => 0 });
{
  // A swirling field, so the lines curve and end for different reasons.
  const v = model.fields.find((f) => f.variable === "VELOCITY")!;
  for (let i = 0; i < model.nodeCount; i++) {
    const [x, y, z] = model.coords.subarray(i * 3, i * 3 + 3);
    v.values.set([1, 0.3 * Math.sin(3 * x + z), 0.2 * Math.cos(2 * y)], i * 3);
  }
}
const [lo, hi] = [model.bounds.min, model.bounds.max];
/** Seeds in and around the duct; those outside are rejected ones. */
const points = Array.from({ length: 90 }, (_, i) => [0.618, 0.414, 0.271].map((f, a) => lo[a] + (hi[a] - lo[a]) * (((i + 1) * f) % 1.1)) as [number, number, number]);

for (const direction of ["both", "forward", "backward"] as const) {
  test(`three threads give the single-threaded ${direction} lines`, opts, async () => {
    const params: StreamlineParams = { variable: "VELOCITY", seeds: { kind: "points", points }, direction };
    const serial = await traceStreamlinesWithKernel(model, params, {}, kernel());
    const done: number[] = [];
    const pooled = await traceStreamlinesPooled(model, params, { onProgress: (n) => done.push(n) }, kernel(), { workers: 3 });
    assert.ok(serial.lines.length > 20 && serial.rejected.length > 0);
    assert.deepEqual(pooled, serial);
    assert.deepEqual(done, points.map((_, i) => i + 1));
  });
}

test("a small trace never leaves this thread and gives the same lines", opts, async () => {
  const params: StreamlineParams = { variable: "VELOCITY", seeds: { kind: "points", points: points.slice(0, 5) } };
  assert.deepEqual(await traceStreamlinesPooled(model, params, {}, kernel()), await traceStreamlinesWithKernel(model, params, {}, kernel()));
});

test("cancelling keeps the leading lines", opts, async () => {
  const params: StreamlineParams = { variable: "VELOCITY", seeds: { kind: "points", points }, direction: "forward" };
  const abort = new AbortController();
  const cut = await traceStreamlinesPooled(model, params, { signal: abort.signal, onProgress: (n) => { if (n === 20) abort.abort(); } }, kernel(), { workers: 3 });
  const serial = await traceStreamlinesWithKernel(model, params, {}, kernel());
  assert.equal(cut.cancelled, true);
  assert.deepEqual(cut.lines, serial.lines.filter((l) => l.seedIndex < 20));
});

test("the same refusals as one thread", opts, async () => {
  await assert.rejects(traceStreamlinesPooled(model, { variable: "NOPE", seeds: { kind: "points", points } }, {}, kernel(), { workers: 3 }), /NOPE/);
});

test("a cancel from outside is seen even when the trace is too fast for the timed yield", opts, async (t) => {
  t.mock.method(Date, "now", () => 0);
  const abort = new AbortController();
  const params: StreamlineParams = { variable: "VELOCITY", seeds: { kind: "points", points }, direction: "forward" };
  // Delivered as a worker's cancel message is: only once the trace yields.
  const cut = await traceStreamlinesPooled(model, params, { signal: abort.signal, onProgress: (n) => { if (n === 2) setTimeout(() => abort.abort(), 0); } }, kernel());
  assert.equal(cut.cancelled, true);
  assert.ok(cut.lines.every((l) => l.seedIndex < 64));
});
