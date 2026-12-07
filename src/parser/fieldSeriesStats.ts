/**
 * Temporal statistics over a field time series (roadmap item 52a).
 *
 * Pure module (no vscode / DOM / fs imports). Streams one frame at a time via
 * `SeriesStep[]` so peak memory is one frame plus the per-entity accumulators.
 * Missing frames or missing/non-finite entity rows are counted as gaps and
 * excluded from min/max/mean/std/rms (never silently replaced with 0).
 */

import { componentScalar, FieldComponent } from "./fieldScalars";
import type { SeriesStep } from "./fieldSeries";
import type { FieldBlockKind, FieldData, FieldDimensions } from "./types";

export interface TemporalStatsSpec {
  kind: FieldBlockKind;
  variable: string;
  /** Which scalar of a vector/tensor field to reduce (default `"mag"`). */
  component?: FieldComponent;
  /** Inclusive 0-based start frame index within `steps` (default 0). */
  startFrame?: number;
  /** Inclusive 0-based end frame index within `steps` (default `steps.length - 1`). */
  endFrame?: number;
  /** Prefix for derived field names (default `${variable}_`). */
  prefix?: string;
}

export interface TemporalStatsResult {
  kind: FieldBlockKind;
  variable: string;
  component: FieldComponent;
  frameCount: number;
  times: number[];
  /** Total missing/non-finite entity-frame samples across all entities and frames. */
  gapCount: number;
  /** Frames where the requested field was absent altogether. */
  missingFieldFrames: number;
  fields: FieldData[];
  summary: string;
}

function stepTime(step: SeriesStep, fallbackIndex: number): number {
  const parsed = Number(step.label);
  if (step.label !== "" && Number.isFinite(parsed)) return parsed;
  return Number.isFinite(step.frameIndex) ? step.frameIndex : fallbackIndex;
}

function trapezoidalWeights(times: readonly number[]): number[] {
  const n = times.length;
  if (n === 0) return [];
  if (n === 1) return [1];
  const weights = new Array<number>(n);
  let valid = true;
  for (let i = 0; i < n; i++) {
    const w =
      i === 0
        ? 0.5 * (times[1] - times[0])
        : i === n - 1
        ? 0.5 * (times[n - 1] - times[n - 2])
        : 0.5 * (times[i + 1] - times[i - 1]);
    if (!(w > 0) || !Number.isFinite(w)) {
      valid = false;
      break;
    }
    weights[i] = w;
  }
  if (!valid) return new Array<number>(n).fill(1);
  return weights;
}

interface EntityAccum {
  min: number;
  max: number;
  timeOfMax: number;
  wSum: number;
  wValSum: number;
  wValSqSum: number;
  present: number;
}

/**
 * Computes per-entity temporal statistics (`min`, `max`, `timeOfMax`,
 * time-weighted `mean`, `std`, `rms`, and `gaps`) across `steps`.
 */
export async function temporalStatisticsSeries(
  steps: SeriesStep[],
  spec: TemporalStatsSpec,
  opts: {
    signal?: AbortSignal;
    onProgress?(done: number, total: number, label: string): void;
  } = {}
): Promise<TemporalStatsResult> {
  if (steps.length === 0) throw new Error("No steps in series.");
  const start = Math.max(0, Math.floor(spec.startFrame ?? 0));
  const end = Math.min(steps.length - 1, Math.floor(spec.endFrame ?? steps.length - 1));
  if (end < start) throw new Error(`Invalid frame range [${start}, ${end}].`);

  const window = steps.slice(start, end + 1);
  const component: FieldComponent = spec.component ?? "mag";
  const times = window.map((s, i) => stepTime(s, start + i));
  const weights = trapezoidalWeights(times);

  const entityOrder: number[] = [];
  const accums = new Map<number, EntityAccum>();
  let dims: FieldDimensions | undefined;
  let missingFieldFrames = 0;
  let framesProcessed = 0;

  for (let f = 0; f < window.length; f++) {
    if (opts.signal?.aborted) break;
    const step = window[f];
    opts.onProgress?.(f, window.length, step.label);
    const model = await step.load(opts.signal);
    framesProcessed++;
    const t = times[f];
    const w = weights[f];
    const field = model.fields.find((x) => x.kind === spec.kind && x.variable === spec.variable);
    if (!field) {
      missingFieldFrames++;
      continue;
    }
    if (!dims && field.dimensions) dims = field.dimensions;

    for (let i = 0; i < field.ids.length; i++) {
      const id = field.ids[i];
      const val = componentScalar(field, i, component);
      if (!Number.isFinite(val)) continue;
      let acc = accums.get(id);
      if (!acc) {
        acc = {
          min: val,
          max: val,
          timeOfMax: t,
          wSum: 0,
          wValSum: 0,
          wValSqSum: 0,
          present: 0,
        };
        accums.set(id, acc);
        entityOrder.push(id);
      }
      if (val < acc.min) acc.min = val;
      if (val > acc.max) {
        acc.max = val;
        acc.timeOfMax = t;
      }
      acc.wSum += w;
      acc.wValSum += w * val;
      acc.wValSqSum += w * val * val;
      acc.present++;
    }
  }
  opts.onProgress?.(framesProcessed, window.length, window[framesProcessed - 1]?.label ?? "");

  const n = entityOrder.length;
  const ids = Int32Array.from(entityOrder);
  const minArr = new Float64Array(n);
  const maxArr = new Float64Array(n);
  const timeOfMaxArr = new Float64Array(n);
  const meanArr = new Float64Array(n);
  const stdArr = new Float64Array(n);
  const rmsArr = new Float64Array(n);
  const gapsArr = new Float64Array(n);

  let totalGaps = missingFieldFrames * n;
  for (let i = 0; i < n; i++) {
    const acc = accums.get(entityOrder[i])!;
    const entityGaps = Math.max(0, framesProcessed - acc.present);
    totalGaps += Math.max(0, framesProcessed - missingFieldFrames - acc.present);
    gapsArr[i] = entityGaps;
    if (acc.present === 0 || !(acc.wSum > 0)) {
      minArr[i] = NaN;
      maxArr[i] = NaN;
      timeOfMaxArr[i] = NaN;
      meanArr[i] = NaN;
      stdArr[i] = NaN;
      rmsArr[i] = NaN;
      continue;
    }
    const mean = acc.wValSum / acc.wSum;
    const meanSq = acc.wValSqSum / acc.wSum;
    const variance = Math.max(0, meanSq - mean * mean);
    minArr[i] = acc.min;
    maxArr[i] = acc.max;
    timeOfMaxArr[i] = acc.timeOfMax;
    meanArr[i] = mean;
    stdArr[i] = Math.sqrt(variance);
    rmsArr[i] = Math.sqrt(Math.max(0, meanSq));
  }

  const prefix = spec.prefix ?? `${spec.variable}_`;
  const mk = (suffix: string, values: Float64Array, withDims = true): FieldData => ({
    kind: spec.kind,
    variable: `${prefix}${suffix}`,
    components: 1,
    ids: new Int32Array(ids),
    values,
    ...(withDims && dims ? { dimensions: dims } : {}),
  });

  const fields: FieldData[] = [
    mk("min", minArr),
    mk("max", maxArr),
    mk("timeOfMax", timeOfMaxArr, false),
    mk("mean", meanArr),
    mk("std", stdArr),
    mk("rms", rmsArr),
    mk("gaps", gapsArr, false),
  ];

  return {
    kind: spec.kind,
    variable: spec.variable,
    component,
    frameCount: framesProcessed,
    times: times.slice(0, framesProcessed),
    gapCount: totalGaps,
    missingFieldFrames,
    fields,
    summary: `${spec.variable} over ${framesProcessed} frame(s): ${fields.map((f) => f.variable).join(", ")} (${totalGaps} gap(s))`,
  };
}
