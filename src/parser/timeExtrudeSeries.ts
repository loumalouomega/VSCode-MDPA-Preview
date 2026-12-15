/**
 * Time-extrude series collection (roadmap item 82).
 *
 * Pure runner (no vscode/worker imports): loads the chosen steps through the
 * same SeriesStep closures the other scans use, then runs the pure
 * timeExtrudeExpand kernel. Returns plain data (no closures) so it
 * structured-clones across the series-scan worker.
 */

import type { SeriesStep } from "./fieldSeries";
import {
  TIME_EXTRUDE_MAX_CELLS,
  timeExtrudeExpand,
  type TimeExtrudeFrame,
} from "./render/timeExtrudeDisplay";

export interface TimeExtrudeSpec {
  /** Length units per physical time unit (> 0). */
  scale: number;
  /** Take every Nth frame (default 1). */
  stride?: number;
  /** First frame index inclusive (default 0). */
  from?: number;
  /** Last frame index inclusive (default last). */
  to?: number;
  /** Cell budget guard (default TIME_EXTRUDE_MAX_CELLS). */
  maxCells?: number;
}

export interface TimeExtrudeSeriesResult {
  /** Extruded display model. */
  model: import("./types").MdpaModel;
  nodeStride: number;
  entityStride: number;
  frameCount: number;
  frameTimes: number[];
  axisLabel: string;
  diagnostics: string[];
  cancelled: boolean;
}

export interface TimeExtrudeScanOptions {
  signal?: AbortSignal;
  onProgress?(done: number, total: number, label: string): void;
}

function parseTime(label: string, fallback: number): number {
  const v = Number(label);
  return Number.isFinite(v) ? v : fallback;
}

export async function collectTimeExtrudeSeries(
  steps: SeriesStep[],
  spec: TimeExtrudeSpec,
  opts: TimeExtrudeScanOptions = {}
): Promise<TimeExtrudeSeriesResult> {
  if (!Number.isFinite(spec.scale) || spec.scale <= 0) {
    throw new Error("timeExtrude scale must be a finite positive number.");
  }
  const stride = spec.stride ?? 1;
  if (!Number.isInteger(stride) || stride < 1) throw new Error("timeExtrude stride must be an integer >= 1.");
  const from = spec.from ?? 0;
  const to = spec.to ?? steps.length - 1;
  const picked = steps.filter((s) => s.frameIndex >= from && s.frameIndex <= to).filter((_, i) => i % stride === 0);
  if (picked.length < 2) throw new Error("timeExtrude needs at least 2 frames in the chosen range.");
  const frames: TimeExtrudeFrame[] = [];
  for (let i = 0; i < picked.length; i++) {
    if (opts.signal?.aborted) {
      throw new Error("cancelled");
    }
    const st = picked[i];
    opts.onProgress?.(i, picked.length, st.label);
    const model = await st.load(opts.signal);
    frames.push({ time: parseTime(st.label, st.frameIndex), label: st.label, model });
  }
  opts.onProgress?.(picked.length, picked.length, "extruding");
  const expanded = timeExtrudeExpand(frames, { scale: spec.scale, maxCells: spec.maxCells ?? TIME_EXTRUDE_MAX_CELLS });
  return {
    model: expanded.model,
    nodeStride: expanded.nodeStride,
    entityStride: expanded.entityStride,
    frameCount: expanded.frameCount,
    frameTimes: frames.map((f) => f.time),
    axisLabel: expanded.axisLabel,
    diagnostics: expanded.diagnostics,
    cancelled: false,
  };
}
