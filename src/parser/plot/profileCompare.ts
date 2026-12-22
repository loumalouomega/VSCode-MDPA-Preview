/**
 * Difference metrics between profiles that share an arc-length axis (roadmap
 * item 118). Pure. Each other curve is evaluated at the baseline's own X
 * positions by linear interpolation inside its covered segments: a gap on
 * either side is excluded from every metric, never interpolated across and never
 * counted as a zero difference.
 */
import type { PlotPoint, PlotSeriesData, ProfileComparison } from "./types";

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Maximal runs of consecutive samples with finite X and Y. */
function segments(points: PlotPoint[]): { x: number[]; y: number[] }[] {
  const out: { x: number[]; y: number[] }[] = [];
  let run: { x: number[]; y: number[] } | undefined;
  for (const p of points) {
    if (finite(p.x) && finite(p.y)) {
      if (!run) out.push((run = { x: [], y: [] }));
      run.x.push(p.x);
      run.y.push(p.y);
    } else run = undefined;
  }
  return out;
}

/** The curve's value at `x`, or undefined where it has no covered segment. */
function sample(runs: { x: number[]; y: number[] }[], x: number): number | undefined {
  for (const { x: xs, y: ys } of runs) {
    const last = xs.length - 1;
    // Arc lengths computed separately agree to rounding only.
    const slack = 1e-9 * Math.max(1, Math.abs(xs[last]));
    if (x < xs[0] - slack || x > xs[last] + slack) continue;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[last]) return ys[last];
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    const w = (x - xs[lo]) / (xs[hi] - xs[lo] || 1);
    return ys[lo] + w * (ys[hi] - ys[lo]);
  }
  return undefined;
}

/**
 * `other - baseline` over the baseline's positions. L2 is the root-mean-square
 * over the covered arc length (trapezoids between consecutive covered samples),
 * so it does not depend on how densely the line was sampled.
 */
export function compareProfiles(baseline: PlotSeriesData, other: PlotSeriesData): ProfileComparison {
  const head = { series: other.id, name: other.name, baseline: baseline.id, baselineName: baseline.name };
  const refuse = (message: string): ProfileComparison => ({ ...head, pairs: 0, skipped: 0, coveredLength: 0, l2: null, maxAbs: null, meanAbs: null, relativeL2: null, message });
  if (baseline.xColumn.type !== "number" || other.xColumn.type !== "number") return refuse("Comparison needs a numeric arc-length axis on both curves.");
  if (baseline.yColumn.unit !== other.yColumn.unit) return refuse(`Units differ (${baseline.yColumn.unit ?? "unknown"} and ${other.yColumn.unit ?? "unknown"}); no difference is computed.`);
  let previous = -Infinity;
  for (const p of baseline.points) {
    if (!finite(p.x)) continue;
    if (!(p.x > previous)) return refuse("The baseline positions must be strictly increasing.");
    previous = p.x;
  }
  const runs = segments(other.points);
  let skipped = 0;
  let pairs = 0;
  let maxAbs = 0;
  let sumAbs = 0;
  let squared = 0;
  let reference = 0;
  let length = 0;
  let last: { x: number; d: number; b: number } | undefined;
  for (const p of baseline.points) {
    const value = finite(p.x) && finite(p.y) ? sample(runs, p.x) : undefined;
    if (value === undefined) {
      skipped++;
      last = undefined;
      continue;
    }
    const x = p.x as number;
    const b = p.y as number;
    const d = value - b;
    pairs++;
    maxAbs = Math.max(maxAbs, Math.abs(d));
    sumAbs += Math.abs(d);
    if (last) {
      const h = x - last.x;
      length += h;
      squared += (h * (d * d + last.d * last.d)) / 2;
      reference += (h * (b * b + last.b * last.b)) / 2;
    }
    last = { x, d, b };
  }
  if (!pairs) return refuse("The two curves never cover the same position.");
  return {
    ...head,
    pairs,
    skipped,
    coveredLength: length,
    l2: length > 0 ? Math.sqrt(squared / length) : null,
    maxAbs,
    meanAbs: sumAbs / pairs,
    relativeL2: length > 0 && reference > 0 ? Math.sqrt(squared / reference) : null,
  };
}

/** The point at arc length `distance` along a polyline, clamped to its ends. */
export function pointAlongLine(line: [number, number, number][], distance: number): [number, number, number] | undefined {
  if (line.length < 2 || !Number.isFinite(distance)) return undefined;
  let rest = Math.max(0, distance);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (rest <= length || i === line.length - 1) {
      const w = length > 0 ? Math.min(1, rest / length) : 0;
      return [a[0] + w * (b[0] - a[0]), a[1] + w * (b[1] - a[1]), a[2] + w * (b[2] - a[2])];
    }
    rest -= length;
  }
  return undefined;
}
