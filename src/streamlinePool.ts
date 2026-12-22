/**
 * Streamline tracing over several threads. Seeds are independent, so ranges of
 * them go to worker threads and the lines are put back in seed order: the result
 * is the one `traceStreamlinesWithKernel` gives, vertex ceiling included.
 *
 * Tracing starts on this thread and moves to workers only once the measured pace
 * shows that they would pay for their own start-up and cell locators.
 * No vscode imports.
 */

import * as fs from "node:fs";
import * as path from "node:path";

import type { EntityBlock, MdpaModel } from "./parser/types";
import {
  STREAM_MAX_POINTS,
  createPreparedTracer,
  initialStreamlineResult,
  prepareStreamlineTrace,
  recordTrace,
  traceSigns,
  yieldToLoop,
} from "./parser/streamlines";
import type {
  PreparedStreamlineTrace,
  StreamlineKernel,
  StreamlineKernelResult,
  StreamlineOptions,
  StreamlineParams,
  StreamlineResult,
} from "./parser/streamlines";
import { WorkerPool, poolSize } from "./workerPool";

export interface SeedRange {
  from: number;
  to: number;
}

export interface SeedWorkerData {
  model: MdpaModel;
  prepared: PreparedStreamlineTrace;
}

/** Decide after this long: enough seeds have run for their pace to mean something. */
const PROBE_MS = 120;
/** What starting threads costs before they build a locator. */
const STARTUP_MS = 150;
/** Locator memory per cell in one worker (a decomposed hexahedron holds six tetrahedra). */
const BYTES_PER_CELL = 1200;

export interface StreamlinePoolOptions {
  /** Overrides the measured decision; 1 = never leave this thread. */
  workers?: number;
}

export async function traceStreamlinesPooled(
  model: MdpaModel,
  params: StreamlineParams,
  opts: StreamlineOptions,
  kernel: StreamlineKernel,
  pooling: StreamlinePoolOptions = {}
): Promise<StreamlineResult> {
  const prepared = prepareStreamlineTrace(model, params);
  const signs = traceSigns(prepared);
  const result = initialStreamlineResult(params, prepared);
  const seeds = result.seeds;
  const script = path.join(__dirname, "streamlineSeedWorker.js");
  const cells = model.blocks.reduce((n, b) => n + b.count, 0);
  const size = !fs.existsSync(script) ? 1 : pooling.workers ?? poolSize(Math.ceil(seeds.length / 8), cells * BYTES_PER_CELL);

  let vertices = 0;
  /** Stops exactly where the single-threaded loop would. */
  const stopped = (): boolean => {
    if (opts.signal?.aborted) result.cancelled = true;
    else if (vertices >= STREAM_MAX_POINTS) result.truncated = true;
    return result.cancelled || result.truncated;
  };
  const record = (i: number, outs: StreamlineKernelResult[]): void => {
    outs.forEach((out, k) => {
      recordTrace(result, i, seeds[i], signs[k], out);
      if (out.line) vertices += out.line.speed.length;
    });
    opts.onProgress?.(i + 1, seeds.length);
  };

  let next = 0;
  if (size < 2 || pooling.workers === undefined) {
    const began = performance.now();
    const tracer = createPreparedTracer(model, prepared, kernel);
    const ready = performance.now();
    try {
      let lastYield = Date.now();
      let decided = size < 2;
      for (; next < seeds.length; next++) {
        if (stopped()) return result;
        const spent = performance.now() - ready;
        if (!decided && spent > PROBE_MS) {
          decided = true;
          const left = (spent / next) * (seeds.length - next);
          const pooled = STARTUP_MS + (ready - began) * 1.5 + left / size;
          if (pooled * 1.5 < left) break;
        }
        record(next, signs.map((sign) => tracer.traceSeed(sign, seeds[next])));
        // By count too: a fast trace could otherwise end without ever seeing a cancel message.
        if (Date.now() - lastYield > 40 || (next + 1) % 64 === 0) {
          await yieldToLoop();
          lastYield = Date.now();
        }
      }
    } finally {
      tracer.free?.();
    }
    if (next >= seeds.length) return result;
  }

  const pool = new WorkerPool<SeedRange, StreamlineKernelResult[]>(script, size, {
    model: sharedGeometry(model),
    prepared: { ...prepared, field: { ...prepared.field, ids: shared(prepared.field.ids), values: shared(prepared.field.values), fixed: undefined } },
  } satisfies SeedWorkerData);
  const onAbort = new Promise<"aborted">((resolve) => {
    if (opts.signal?.aborted) resolve("aborted");
    opts.signal?.addEventListener("abort", () => resolve("aborted"), { once: true });
  });
  try {
    // Small ranges keep the threads evenly busy; twice as many as threads are in flight.
    const step = Math.max(1, Math.min(32, Math.ceil((seeds.length - next) / (size * 8))));
    const inFlight: { range: SeedRange; out: Promise<StreamlineKernelResult[]> }[] = [];
    let sent = next;
    while (next < seeds.length) {
      while (sent < seeds.length && inFlight.length < size * 2) {
        const range = { from: sent, to: Math.min(seeds.length, sent + step) };
        const out = pool.run(range);
        out.catch(() => undefined); // awaited below, in order
        inFlight.push({ range, out });
        sent = range.to;
      }
      if (stopped()) return result;
      const { range, out } = inFlight.shift()!;
      const lines = await Promise.race([out.catch(() => undefined), onAbort]);
      if (!lines) break; // a lost worker, or a WASM fault in one
      if (lines === "aborted") {
        result.cancelled = true;
        return result;
      }
      for (; next < range.to; next++) {
        if (stopped()) return result;
        const at = (next - range.from) * signs.length;
        record(next, lines.slice(at, at + signs.length));
      }
    }
  } finally {
    pool.close();
  }
  if (next >= seeds.length) return result;
  // The pool failed: finish the remaining seeds on this thread.
  const tracer = createPreparedTracer(model, prepared, kernel);
  try {
    for (; next < seeds.length && !stopped(); next++) {
      record(next, signs.map((sign) => tracer.traceSeed(sign, seeds[next])));
      if (next % 16 === 0) await yieldToLoop();
    }
  } finally {
    tracer.free?.();
  }
  return result;
}

/** The same numbers in memory every worker can see, so N threads do not mean N copies. */
function shared<T extends Int32Array | Float32Array | Float64Array>(a: T): T {
  const Type = a.constructor as new (b: SharedArrayBuffer) => T;
  const out = new Type(new SharedArrayBuffer(a.byteLength));
  out.set(a);
  return out;
}

/** Only what a tracer reads: nodes and connectivity. */
function sharedGeometry(model: MdpaModel): MdpaModel {
  return {
    nodeCount: model.nodeCount,
    nodeIds: shared(model.nodeIds),
    coords: shared(model.coords),
    blocks: model.blocks.map((b): EntityBlock => ({
      kind: b.kind, name: b.name, vtkCellType: b.vtkCellType, count: b.count, stride: b.stride,
      entityIds: new Int32Array(0), connectivity: shared(b.connectivity),
    })),
    subModelParts: [], meta: [], fields: [], diagnostics: [], is3D: model.is3D, bounds: model.bounds,
  };
}
