/**
 * Host half of the multi-file series scans (Plot over time, Flow balance ▸ All
 * steps; roadmap item 2). No vscode imports, so it is Node-testable: a provider
 * hands in `post`, the edit-history depth and a source resolver.
 *
 * It replaces three near-identical copies in the VTK, MDPA and empty-preview
 * providers. The rules each copy kept are kept here once: the request is raw
 * webview input and is validated, the source is SNAPSHOT before the first
 * `await` (a watcher-driven `discover()` reassigns the group on a 500 ms
 * debounce), one scan per panel, abort on dispose, a partial series on cancel,
 * and a `historyNote` because the scan reads files as they are on disk and does
 * not replay applied edits per step.
 *
 * The scan runs in a worker thread (src/seriesScanWorker.ts). A source that
 * carries closures — a resampled timeline — cannot cross a thread and runs
 * in-process instead, the previous behaviour for that one source.
 */

import type { SeriesStep } from "./parser/fieldSeries";
import { runSeriesScan } from "./seriesScanJob";
import type { SeriesScan, SeriesScanOptions, SeriesScanResult, SeriesScanSource } from "./seriesScanJob";
import { runSeriesScanInWorker } from "./seriesScanWorkerClient";
import type { FlowBalanceSpec } from "./parser/flowBalance";

/** What to scan: plain data for the worker, or already-built steps for the in-process fallback. */
export type SeriesScanInput = { source: SeriesScanSource } | { steps: SeriesStep[] };

export interface SeriesScanHostDeps {
  /** Posts to the webview; the controller never posts after `dispose()`. */
  post(message: Record<string, unknown>): void;
  /** Applied edit operations, for the `historyNote`. */
  appliedCount(): number;
  /** Test seam; defaults to the real worker client. */
  runInWorker?: (source: SeriesScanSource, scan: SeriesScan, opts?: SeriesScanOptions) => Promise<SeriesScanResult>;
}

export interface SeriesScanController {
  /** `fieldSeries` request. `resolve` is called synchronously, before any await. */
  field(msg: Record<string, unknown>, resolve: () => SeriesScanInput | undefined): Promise<void>;
  /** `flowSeries` request. */
  flow(msg: Record<string, unknown>, resolve: () => SeriesScanInput | undefined): Promise<void>;
  /** `aleSeries` request (ALE mesh quality over the timeline). */
  ale(msg: Record<string, unknown>, resolve: () => SeriesScanInput | undefined): Promise<void>;
  /** `timeExtrudeSeries` request (space-time extrusion, roadmap item 82). */
  timeExtrude(msg: Record<string, unknown>, resolve: () => SeriesScanInput | undefined): Promise<void>;
  /** `shapeHistorySeries` request (boundary outlines over time, roadmap item 83). */
  shapeHistory(msg: Record<string, unknown>, resolve: () => SeriesScanInput | undefined): Promise<void>;
  /** `modesSeries` request (effective modal mass table, roadmap item 89). */
  modes(msg: Record<string, unknown>, resolve: () => SeriesScanInput | undefined): Promise<void>;
  cancelField(): void;
  cancelFlow(): void;
  cancelAle(): void;
  cancelTimeExtrude(): void;
  cancelShapeHistory(): void;
  cancelModes(): void;
  /** Aborts both scans (their workers are terminated) and silences further posts. */
  dispose(): void;
}

const FIELD_KINDS = ["Nodal", "Elemental", "Conditional"];

export function createSeriesScanController(deps: SeriesScanHostDeps): SeriesScanController {
  const inWorker = deps.runInWorker ?? runSeriesScanInWorker;
  let disposed = false;
  const aborts: { field?: AbortController; flow?: AbortController; ale?: AbortController; timeExtrude?: AbortController; shapeHistory?: AbortController; modes?: AbortController } = {};
  const killer = new AbortController();

  const run = async (
    which: "field" | "flow" | "ale" | "timeExtrude" | "shapeHistory" | "modes",
    scan: SeriesScan,
    input: SeriesScanInput,
    labels: { progress: string; result: string }
  ): Promise<void> => {
    const post = (m: Record<string, unknown>): void => {
      if (!disposed) deps.post(m);
    };
    const abort = new AbortController();
    aborts[which] = abort;
    const opts: SeriesScanOptions = {
      signal: abort.signal,
      kill: killer.signal,
      onProgress: (done, total, label) => post({ type: labels.progress, done, total, label }),
    };
    try {
      const series = "source" in input
        ? await inWorker(input.source, scan, opts)
        : await runSeriesScan(input.steps, scan, opts);
      const applied = deps.appliedCount();
      post({
        type: labels.result,
        series,
        historyNote: applied > 0 ? `${applied} edit operation(s) are not applied to these values.` : undefined,
      });
    } catch (err) {
      post({ type: labels.result, message: err instanceof Error ? err.message : String(err) });
    } finally {
      aborts[which] = undefined;
    }
  };

  return {
    async field(msg, resolve) {
      const refuse = (message: string): void => {
        if (!disposed) deps.post({ type: "fieldSeriesResult", message });
      };
      if (aborts.field) return refuse("A time-series scan is already running.");
      // Same trust boundary as applyOp: the message is raw webview input.
      const kind = String(msg.kind ?? "");
      const variable = String(msg.variable ?? "");
      const entityId = Number(msg.entityId);
      if (!FIELD_KINDS.includes(kind) || !variable || !Number.isFinite(entityId)) {
        return refuse("Invalid time-series request.");
      }
      const input = resolve();
      if (!input) return refuse("This file has no time series to plot.");
      if ("steps" in input && input.steps.length === 0) return refuse("This file has no time series to plot.");
      await run(
        "field",
        { kind: "field", spec: { kind: kind as "Nodal" | "Elemental" | "Conditional", variable, entityId } },
        input,
        { progress: "fieldSeriesProgress", result: "fieldSeriesResult" }
      );
    },
    async flow(msg, resolve) {
      const refuse = (message: string): void => {
        if (!disposed) deps.post({ type: "flowSeriesResult", message });
      };
      if (aborts.flow) return refuse("A flow-balance scan is already running.");
      const flow = msg.flow as FlowBalanceSpec | undefined;
      if (!flow || !Array.isArray(flow.sections)) return refuse("Choose the sections to balance first.");
      const input = resolve();
      if (!input) return refuse("This file has no time series to balance.");
      if ("steps" in input && input.steps.length === 0) return refuse("This file has no time series to balance.");
      await run("flow", { kind: "flow", spec: flow }, input, {
        progress: "flowSeriesProgress",
        result: "flowSeriesResult",
      });
    },
    async ale(msg, resolve) {
      const refuse = (message: string): void => {
        if (!disposed) deps.post({ type: "aleSeriesResult", message });
      };
      if (aborts.ale) return refuse("An ALE quality scan is already running.");
      const variable = msg.variable === undefined || msg.variable === "" ? undefined : String(msg.variable);
      if (variable !== undefined && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(variable)) return refuse("Invalid displacement variable name.");
      const input = resolve();
      if (!input || ("steps" in input && input.steps.length === 0)) return refuse("This file has no time series to analyse.");
      await run("ale", { kind: "ale", spec: { variable } }, input, { progress: "aleSeriesProgress", result: "aleSeriesResult" });
    },
    async timeExtrude(msg, resolve) {
      const refuse = (message: string): void => {
        if (!disposed) deps.post({ type: "timeExtrudeSeriesResult", message });
      };
      if (aborts.timeExtrude) return refuse("A time-extrude scan is already running.");
      const scale = Number(msg.scale);
      if (!Number.isFinite(scale) || scale <= 0) return refuse("timeExtrude scale must be a finite positive number.");
      const stride = msg.stride === undefined ? 1 : Number(msg.stride);
      if (!Number.isInteger(stride) || stride < 1) return refuse("timeExtrude stride must be an integer >= 1.");
      const input = resolve();
      if (!input || ("steps" in input && input.steps.length === 0)) return refuse("This file has no time series to extrude.");
      await run(
        "timeExtrude",
        { kind: "timeExtrude", spec: { scale, stride } },
        input,
        { progress: "timeExtrudeSeriesProgress", result: "timeExtrudeSeriesResult" }
      );
    },
    async shapeHistory(msg, resolve) {
      const refuse = (message: string): void => {
        if (!disposed) deps.post({ type: "shapeHistorySeriesResult", message });
      };
      if (aborts.shapeHistory) return refuse("A shape-history scan is already running.");
      const mode = msg.mode === undefined ? "part" : String(msg.mode);
      if (mode !== "part" && mode !== "isovalue") return refuse("shapeHistory mode must be \"part\" or \"isovalue\".");
      const part = typeof msg.part === "string" ? msg.part.trim() : "";
      let iso: { field: string; component?: number | "mag"; value: number } | undefined;
      if (mode === "isovalue") {
        const field = typeof msg.field === "string" ? msg.field.trim() : "";
        if (!field) return refuse("shapeHistory isovalue needs a field name.");
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(field)) return refuse("Invalid isovalue field name.");
        const value = Number(msg.isoValue);
        if (!Number.isFinite(value)) return refuse("shapeHistory isovalue must be a finite number.");
        let component: number | "mag" | undefined;
        if (msg.component !== undefined && msg.component !== "" && msg.component !== "mag") {
          const c = Number(msg.component);
          if (!Number.isInteger(c) || c < 0) return refuse("shapeHistory component must be \"mag\" or a non-negative integer.");
          component = c;
        } else if (msg.component === "mag") {
          component = "mag";
        }
        iso = { field, value, ...(component !== undefined ? { component } : {}) };
      } else if (!part) {
        return refuse("shapeHistory needs a SubModelPart path.");
      }
      const variable = msg.variable === undefined || msg.variable === "" ? undefined : String(msg.variable);
      if (variable !== undefined && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(variable)) return refuse("Invalid displacement variable name.");
      const scale = msg.scale === undefined ? 1 : Number(msg.scale);
      if (!Number.isFinite(scale)) return refuse("shapeHistory scale must be a finite number.");
      const stride = msg.stride === undefined ? 1 : Number(msg.stride);
      if (!Number.isInteger(stride) || stride < 1) return refuse("shapeHistory stride must be an integer >= 1.");
      const from = msg.from === undefined ? undefined : Number(msg.from);
      const to = msg.to === undefined ? undefined : Number(msg.to);
      if ((from !== undefined && (!Number.isInteger(from) || from < 0)) || (to !== undefined && (!Number.isInteger(to) || to < 0))) {
        return refuse("shapeHistory from/to must be non-negative frame indices.");
      }
      if (from !== undefined && to !== undefined && to < from) return refuse("shapeHistory: to is before from.");
      const input = resolve();
      if (!input || ("steps" in input && input.steps.length === 0)) return refuse("This file has no time series for a shape history.");
      await run(
        "shapeHistory",
        { kind: "shapeHistory", spec: { ...(iso ? { iso } : { part }), ...(variable ? { variable } : {}), scale, stride, ...(from !== undefined ? { from } : {}), ...(to !== undefined ? { to } : {}) } },
        input,
        { progress: "shapeHistorySeriesProgress", result: "shapeHistorySeriesResult" }
      );
    },
    async modes(msg, resolve) {
      const refuse = (message: string): void => {
        if (!disposed) deps.post({ type: "modesSeriesResult", message });
      };
      if (aborts.modes) return refuse("A modal-mass scan is already running.");
      const variable = msg.variable === undefined || msg.variable === "" ? undefined : String(msg.variable);
      if (variable !== undefined && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(variable)) return refuse("Invalid mode-shape variable name.");
      const density = msg.density === undefined ? undefined : Number(msg.density);
      if (density !== undefined && !(density > 0)) return refuse("density must be a positive number.");
      const band = Array.isArray(msg.band) && msg.band.length === 2 ? ([Number(msg.band[0]), Number(msg.band[1])] as [number, number]) : undefined;
      if (band && (!(band[0] >= 0) || !(band[1] > band[0]))) return refuse("band must be [lo, hi] in Hz with hi > lo.");
      const input = resolve();
      if (!input || ("steps" in input && input.steps.length === 0)) return refuse("This file has no time series to read as modes.");
      await run(
        "modes",
        { kind: "modes", spec: { ...(variable ? { variable } : {}), ...(density !== undefined ? { density } : {}), ...(band ? { band } : {}) } },
        input,
        { progress: "modesSeriesProgress", result: "modesSeriesResult" }
      );
    },
    cancelAle: () => aborts.ale?.abort(),
    cancelField: () => aborts.field?.abort(),
    cancelFlow: () => aborts.flow?.abort(),
    cancelTimeExtrude: () => aborts.timeExtrude?.abort(),
    cancelShapeHistory: () => aborts.shapeHistory?.abort(),
    cancelModes: () => aborts.modes?.abort(),
    dispose() {
      disposed = true;
      killer.abort();
      aborts.field?.abort();
      aborts.flow?.abort();
      aborts.ale?.abort();
      aborts.timeExtrude?.abort();
      aborts.shapeHistory?.abort();
      aborts.modes?.abort();
    },
  };
}
