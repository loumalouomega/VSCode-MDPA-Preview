/**
 * Reads the next few files of a time series ahead of the scan that consumes
 * them, one file per worker thread.
 *
 * It wraps `SeriesStep[]` and nothing else: each wrapped `load()` returns the
 * same model the plain step would, in whatever order the scan asks, so every
 * collector keeps its own ordering, gaps, per-step errors and partial results.
 * No vscode imports.
 */

import * as fs from "node:fs";
import * as path from "node:path";

import type { SeriesStep } from "./parser/fieldSeries";
import type { MdpaModel } from "./parser/types";
import type { SeriesScan, SeriesScanSource } from "./seriesScanJob";
import { PoolUnavailableError, WorkerPool, poolSize } from "./workerPool";

/** Below this much input the threads cost as much as they save (measured break-even: about 40 MB of ASCII `.vtu`). */
export const MIN_PARALLEL_BYTES = 64 * 1024 * 1024;

/** Peak memory of reading a file, relative to its size on disk (measured on `.vtu`: about 6x for ASCII, 15x for zlib). */
const PARSE_MEMORY_FACTOR = 16;

/** Which steps a scan will ask for next: every `stride`-th, up to `last` (inclusive). */
export interface StepPlan {
  stride?: number;
  last?: number;
}

export interface PooledSteps {
  steps: SeriesStep[];
  /** Worker threads in use; 1 = the steps were left as they are. */
  workers: number;
  close(): void;
}

/** The read-ahead pattern of a scan, from its own spec. */
export function planForScan(scan: SeriesScan): StepPlan {
  if (scan.kind === "timeExtrude" || scan.kind === "shapeHistory") return { stride: scan.spec.stride, last: scan.spec.to };
  if (scan.kind === "stats") return { last: scan.spec.endFrame };
  return {};
}

/**
 * `source` must rebuild exactly the steps in `steps` (or, with `offset`, the
 * window starting there). Anything the pool cannot help with — steps inside one
 * file, few or small files, one core, a missing worker bundle — comes back unchanged.
 */
export function poolSeriesSteps(
  source: SeriesScanSource | undefined,
  steps: SeriesStep[],
  opts: { plan?: StepPlan; offset?: number; workers?: number; minBytes?: number } = {}
): PooledSteps {
  const plain: PooledSteps = { steps, workers: 1, close: () => undefined };
  if (!source || source.kind !== "group" || steps.length < 2) return plain;
  const script = path.join(__dirname, "seriesStepWorker.js");
  if (!fs.existsSync(script)) return plain;

  const stride = Math.max(1, Math.floor(opts.plan?.stride ?? 1));
  const last = Math.min(steps.length - 1, opts.plan?.last ?? steps.length - 1);
  const wanted = Math.floor(last / stride) + 1;
  const bytes = largestFile(source);
  if (bytes * wanted < (opts.minBytes ?? MIN_PARALLEL_BYTES)) return plain;
  const workers = opts.workers ?? poolSize(wanted, bytes * PARSE_MEMORY_FACTOR);
  if (workers < 2) return plain;

  const pool = new WorkerPool<number, MdpaModel>(script, workers, { source });
  const offset = opts.offset ?? 0;
  const ahead = new Map<number, Promise<MdpaModel>>();
  const fetch = (i: number): Promise<MdpaModel> => {
    let p = ahead.get(i);
    if (!p) {
      p = pool.run(offset + i);
      p.catch(() => undefined); // a read-ahead the scan never asks for must not surface as unhandled
      ahead.set(i, p);
    }
    return p;
  };
  return {
    workers,
    close: () => { ahead.clear(); pool.close(); },
    steps: steps.map((step, i) => ({
      ...step,
      load: async (signal) => {
        if (signal?.aborted) throw new Error("cancelled");
        for (let k = 0; k < workers; k++) if (i + k * stride <= last || k === 0) fetch(i + k * stride);
        const model = ahead.get(i)!;
        // A model is handed over once: the scan may keep or drop it, the pool must not hold it.
        ahead.delete(i);
        try {
          return await orCancelled(model, signal);
        } catch (err) {
          if (err instanceof PoolUnavailableError && !signal?.aborted) return step.load(signal);
          throw err;
        }
      },
    })),
  };
}

function orCancelled<T>(p: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return p;
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new Error("cancelled"));
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/** Largest of the series' files; a file that vanished counts as empty. */
function largestFile(source: Extract<SeriesScanSource, { kind: "group" }>): number {
  let max = 0;
  for (const [, file] of source.group.fileMap) {
    try {
      max = Math.max(max, fs.statSync(path.join(source.dir, file)).size);
    } catch { /* the step itself will report it */ }
  }
  return max;
}
