/**
 * Worker-thread entry that loads single steps of a time series for
 * `seriesStepPool.ts`. The scan itself stays with the caller; only the file parse
 * runs here, and the parsed model's arrays are transferred back, not copied.
 * Bundled as its own entry (dist/seriesStepWorker.js). No vscode imports.
 */

import { parentPort, workerData } from "node:worker_threads";
import { stepsForSource } from "./seriesScanJob";
import type { SeriesScanSource } from "./seriesScanJob";
import { transferables } from "./workerPool";
import type { PoolReply } from "./workerPool";

if (parentPort) {
  const port = parentPort;
  const steps = stepsForSource((workerData as { source: SeriesScanSource }).source);
  port.on("message", (index: number) => {
    void (async () => {
      try {
        const model = await steps[index].load();
        port.postMessage({ ok: true, value: model } satisfies PoolReply, transferables(model));
      } catch (err) {
        port.postMessage({ ok: false, message: err instanceof Error ? err.message : String(err) } satisfies PoolReply);
      }
    })();
  });
}
