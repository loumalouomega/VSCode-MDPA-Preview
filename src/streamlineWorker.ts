/**
 * Worker-thread entry point for streamline tracing (former roadmap item 9).
 *
 * `traceStreamlines` yields to the event loop between seeds but is otherwise
 * synchronous arithmetic — on the extension host a large seed set would freeze
 * every panel until it finishes. The providers run it here instead (one worker
 * per trace, spawned by src/streamlineWorkerClient.ts). Cancellation arrives
 * as a `cancel` message and aborts the run's own controller, so the trace
 * resolves its partial result (`cancelled: true`) rather than rejecting —
 * the same honest-partial contract `flowBalanceSeries` keeps. A `cancel`
 * arriving before its trace arms a pending flag, so a pre-aborted request
 * still validates its parameters and then stops at the first seed.
 *
 * Bundled by esbuild as its own entry (dist/streamlineWorker.js). No vscode;
 * the host dispatcher uses the Rust/WASM core when present and falls back to
 * the pure TypeScript tracer.
 */

import { parentPort } from "node:worker_threads";
import { configureStreamlineRunner, traceStreamlines, StreamlineParams, StreamlineResult } from "./parser/streamlinesHost";
import { traceStreamlinesPooled } from "./streamlinePool";
import { traceParticlesFromPath } from "./parser/particleSeries";
import type { ParticleTraceParams, ParticleTraceResult } from "./parser/particleTrace";
import type { MdpaModel } from "./parser/types";

export type StreamlineWorkRequest =
  | { type: "trace"; model: MdpaModel; params: StreamlineParams }
  | { type: "particles"; path: string; params: ParticleTraceParams }
  | { type: "cancel" };

export type StreamlineWorkResponse =
  | { type: "progress"; done: number; total: number }
  | { type: "done"; result: StreamlineResult }
  | { type: "doneParticles"; result: ParticleTraceResult }
  | { type: "error"; message: string };

if (parentPort) {
  configureStreamlineRunner(traceStreamlinesPooled);
  const port = parentPort;
  const post = (msg: StreamlineWorkResponse) => port.postMessage(msg);
  let abort: AbortController | undefined;
  let cancelPending = false;
  port.on("message", (req: StreamlineWorkRequest) => {
    if (req.type === "cancel") {
      if (abort) abort.abort();
      else cancelPending = true;
      return;
    }
    void (async () => {
      abort = new AbortController();
      if (cancelPending) {
        cancelPending = false;
        abort.abort();
      }
      try {
        const signal = abort.signal;
        if (req.type === "particles") {
          const result = await traceParticlesFromPath(req.path, req.params, {
            signal,
            onProgress: (done, total) => post({ type: "progress", done, total }),
          });
          post({ type: "doneParticles", result });
        } else {
          const result = await traceStreamlines(req.model, req.params, {
            signal,
            onProgress: (done, total) => post({ type: "progress", done, total }),
          });
          post({ type: "done", result });
        }
      } catch (err) {
        post({ type: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        abort = undefined;
      }
    })();
  });
}
