/**
 * Worker-thread entry that traces ranges of streamline seeds for
 * `streamlinePool.ts`. It builds its own cell locator once and then answers one
 * range per message. Bundled as dist/streamlineSeedWorker.js. No vscode imports.
 */

import { parentPort, workerData } from "node:worker_threads";
import { loadMdpaWasm } from "./parser/mdpaWasm";
import { streamlineKernel } from "./parser/geomKernels";
import { createPreparedTracer, traceSigns } from "./parser/streamlines";
import type { StreamlineKernelResult } from "./parser/streamlines";
import type { SeedRange, SeedWorkerData } from "./streamlinePool";
import { transferables } from "./workerPool";
import type { PoolReply } from "./workerPool";

if (parentPort) {
  const port = parentPort;
  const { model, prepared } = workerData as SeedWorkerData;
  const Ctor = loadMdpaWasm()?.WasmStreamlineTracer;
  if (!Ctor) throw new Error("The Rust/WASM core is not available in a seed worker.");
  const tracer = createPreparedTracer(model, prepared, streamlineKernel(Ctor));
  const signs = traceSigns(prepared);
  port.on("message", ({ from, to }: SeedRange) => {
    try {
      const out: StreamlineKernelResult[] = [];
      for (let i = from; i < to; i++) for (const sign of signs) out.push(tracer.traceSeed(sign, prepared.seeds[i]));
      port.postMessage({ ok: true, value: out } satisfies PoolReply, transferables(out));
    } catch (err) {
      port.postMessage({ ok: false, message: err instanceof Error ? err.message : String(err) } satisfies PoolReply);
    }
  });
}
