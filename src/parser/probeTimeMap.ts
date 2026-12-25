/**
 * Pure space-time map builder for line probes over a transient run (roadmap item 148).
 *
 * Joins `mesh_probe`'s per-step line samples into a heatmap-ready grid
 * (distance × physical time, coloured by value) with:
 * - pre-read 65,536-cell display budget check offering fewer positions or steps,
 * - uneven time steps preserved on the physical time axis (falling back to step
 *   number when time is unknown),
 * - unreadable steps and outside-mesh positions left as `null` (blank cells),
 * - click lookup mapping `(timeIndex, distanceIndex)` back to `(frameIndex, position)`.
 */

export const MAX_PROBE_HEATMAP_CELLS = 65_536;

export interface ProbeHeatmapBudget {
  ok: boolean;
  positions: number;
  steps: number;
  cells: number;
  limit: number;
  suggestedPositions: number;
  suggestedSteps: number;
  message?: string;
}

/** Check whether `positions × steps` fits inside the 65,536-cell heatmap budget before reading files. */
export function checkProbeHeatmapBudget(
  positions: number,
  steps: number,
  limit = MAX_PROBE_HEATMAP_CELLS
): ProbeHeatmapBudget {
  const p = Math.max(0, Math.floor(positions));
  const s = Math.max(0, Math.floor(steps));
  const cells = p * s;
  const suggestedPositions = s > 0 ? Math.max(2, Math.floor(limit / s)) : p;
  const suggestedSteps = p > 0 ? Math.max(1, Math.floor(limit / p)) : s;
  if (cells <= limit) {
    return { ok: true, positions: p, steps: s, cells, limit, suggestedPositions, suggestedSteps };
  }
  return {
    ok: false,
    positions: p,
    steps: s,
    cells,
    limit,
    suggestedPositions,
    suggestedSteps,
    message:
      `Space-time probe grid (${p} positions × ${s} steps = ${cells}) exceeds the ` +
      `${limit.toLocaleString("en-US")}-cell heatmap limit. Use at most ${suggestedPositions} positions ` +
      `or at most ${suggestedSteps} steps.`,
  };
}

/**
 * Parse a physical time value from a timeline step label (e.g. `"0.25"`, `"t=1.5"`,
 * `"time_0.02"`). Returns `null` when the label carries no unambiguous physical time.
 */
export function parsePhysicalTimeLabel(label: string): number | null {
  const trimmed = label.trim();
  if (!trimmed) return null;
  // Pure numeric label (e.g. in-file time steps from stepsFromInFile: "0.25", "1e-3").
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  // Explicit key=value or key_value label (e.g. "t=0.5", "time=2.0").
  const tagged = /\b(?:t|time)\s*[=_:]\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\b/i.exec(trimmed);
  if (tagged) {
    const n = Number(tagged[1]);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export interface ProbeStepInput {
  label: string;
  frameIndex?: number;
  time?: number | null;
  result?: {
    columns: string[];
    rows: Array<{
      distance: number;
      position: [number, number, number];
      values: Array<number | null>;
    }>;
  };
  error?: string;
}

export interface ProbeSpaceTimeMap {
  /** Axis values along the time axis: physical time when known, else 0-based step index. */
  times: number[];
  /** True when physical time was unavailable and `times` holds step numbers. */
  timeIsStepNumber: boolean;
  /** Axis label for the time axis. */
  timeAxisLabel: string;
  /** Distances along the probe line. */
  distances: number[];
  /** 3D position for each distance sample. */
  positions: Array<[number, number, number]>;
  /** Step labels (for tooltip / table display). */
  stepLabels: string[];
  /** Timeline frame index for each step (for click-to-jump). */
  frameIndices: number[];
  /** Row-major grid `[timeIndex][distanceIndex]`; `null` for unread steps or outside-mesh points. */
  values: Array<Array<number | null>>;
  /** Column name plotted. */
  column: string;
}

export interface ProbeMapPick {
  timeIndex: number;
  distanceIndex: number;
  frameIndex: number;
  label: string;
  time: number;
  timeIsStepNumber: boolean;
  distance: number;
  position: [number, number, number];
  value: number | null;
}

/** Build a heatmap-ready space-time map from `mesh_probe` `allSteps` output. */
export function buildProbeSpaceTimeMap(
  steps: ProbeStepInput[],
  columnIndex = 0
): ProbeSpaceTimeMap {
  const firstGood = steps.find((s) => s.result && s.result.rows.length > 0)?.result;
  const distances = firstGood ? firstGood.rows.map((r) => r.distance) : [];
  const positions = firstGood ? firstGood.rows.map((r) => r.position) : [];
  const column = firstGood?.columns[columnIndex] ?? firstGood?.columns[0] ?? "";
  const col = firstGood && columnIndex >= 0 && columnIndex < firstGood.columns.length ? columnIndex : 0;

  const parsedTimes = steps.map((s) =>
    s.time !== undefined ? s.time : parsePhysicalTimeLabel(s.label)
  );
  const allHaveTime = steps.length > 0 && parsedTimes.every((t): t is number => t !== null && Number.isFinite(t));
  const timeIsStepNumber = !allHaveTime;
  const times = steps.map((_, i) => (allHaveTime ? parsedTimes[i]! : i));
  const stepLabels = steps.map((s) => s.label);
  const frameIndices = steps.map((s, i) => s.frameIndex ?? i);

  const values: Array<Array<number | null>> = steps.map((s) => {
    if (!s.result) return distances.map(() => null);
    return distances.map((_, di) => {
      const row = s.result!.rows[di];
      const v = row ? row.values[col] : null;
      return typeof v === "number" && Number.isFinite(v) ? v : null;
    });
  });

  return {
    times,
    timeIsStepNumber,
    timeAxisLabel: timeIsStepNumber ? "Step" : "Time",
    distances,
    positions,
    stepLabels,
    frameIndices,
    values,
    column,
  };
}

/** Resolve a click at `(timeIndex, distanceIndex)` on the heatmap back to its timeline step and 3D point. */
export function pickProbeSpaceTimeCell(
  map: ProbeSpaceTimeMap,
  timeIndex: number,
  distanceIndex: number
): ProbeMapPick | undefined {
  if (
    timeIndex < 0 ||
    timeIndex >= map.times.length ||
    distanceIndex < 0 ||
    distanceIndex >= map.distances.length
  ) {
    return undefined;
  }
  return {
    timeIndex,
    distanceIndex,
    frameIndex: map.frameIndices[timeIndex],
    label: map.stepLabels[timeIndex],
    time: map.times[timeIndex],
    timeIsStepNumber: map.timeIsStepNumber,
    distance: map.distances[distanceIndex],
    position: map.positions[distanceIndex],
    value: map.values[timeIndex][distanceIndex],
  };
}
