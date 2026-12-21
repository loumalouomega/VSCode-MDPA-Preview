import { compareProfiles } from "./profileCompare";
import { dimensionsEqual, exponentsForUnitName } from "../fieldDimensions";
import { PLOT_MAX_ROWS } from "./importTable";
import type { PlotColumn, PlotDataset, PlotPoint, PlotRecipe, PlotSeriesData, PlotSeriesSpec, PlotTable, PlotTransform } from "./types";

const numeric = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  const at = (sorted.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
  const weight = at - lo;
  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}
export function plotStatistics(points: PlotPoint[]): PlotSeriesData["statistics"] {
  const values = points.map(p => p.y).filter(numeric).sort((a, b) => a - b);
  // Welford avoids catastrophic cancellation and argument spreading on large tables.
  let mean = 0, m2 = 0, n = 0;
  const scale = Math.max(Math.abs(values[0] ?? 0), Math.abs(values[values.length - 1] ?? 0)) || 1;
  for (const raw of values) { const v=raw/scale; n++; const d = v - mean; mean += d / n; m2 += d * (v - mean); }
  const avg=mean*scale,std=Math.sqrt(Math.max(0,m2/n))*scale;
  return { count: n, missing: points.length - n, min: values[0] ?? null, max: values[values.length - 1] ?? null, mean: n && numeric(avg) ? avg : null, std: n && numeric(std) ? std : null, q1: quantile(values, .25), median: quantile(values, .5), q3: quantile(values, .75) };
}
function index(table: PlotTable, id: string): number {
  const i = table.columns.findIndex(c => c.id === id);
  if (i < 0) throw new Error(`Missing column "${id}".`);
  return i;
}
function segments(points: PlotPoint[], callback: (start: number, end: number) => void): void {
  let start = 0;
  while (start < points.length) {
    if (!numeric(points[start].x) || !numeric(points[start].y)) { start++; continue; }
    let end = start + 1;
    while (end < points.length && numeric(points[end].x) && numeric(points[end].y)) end++;
    callback(start, end); start = end;
  }
}
function changingUnits(y: PlotColumn, x: PlotColumn, power: number): PlotColumn {
  const d = y.dimensions && x.dimensions ? y.dimensions.map((e, i) => e + power * x.dimensions![i]) : undefined;
  // Dimension exponents do not encode scale: kPa/ms must never be relabelled Pa/s.
  return { ...y, dimensions: d, unit: y.unit && x.unit ? power < 0 ? `(${y.unit})/(${x.unit})` : `(${y.unit})·(${x.unit})` : undefined };
}
function transform(data: PlotSeriesData, t: PlotTransform): void {
  const old = data.points;
  let points = old.map(p => ({ ...p }));
  if (t.op === "convert" || t.op === "normalize") {
    const inputUnit = data.yColumn.unit;
    const factor = t.op === "convert" ? t.factor : 1 / t.divisor;
    const targetDimensions = t.op === "convert" ? t.dimensions ?? exponentsForUnitName(t.unit) : undefined;
    if (t.op === "convert" && targetDimensions && data.yColumn.dimensions && !dimensionsEqual(targetDimensions, data.yColumn.dimensions)) throw new Error("Unit conversion cannot change physical dimensions.");
    for (const p of points) { if (numeric(p.y)) p.y *= factor; if (numeric(p.error)) p.error *= Math.abs(factor); }
    data.yColumn = t.op === "convert" ? { ...data.yColumn, unit: t.unit, dimensions: targetDimensions ?? data.yColumn.dimensions } : { ...data.yColumn, unit: "1", dimensions: [0, 0, 0, 0, 0, 0, 0] };
    if (t.op === "normalize") data.diagnostics.push(`Normalized by ${t.divisor} in the input Y unit (${inputUnit ?? "unknown"}); result is an explicitly chosen ratio.`);
  } else if (t.op === "regression") {
    const good = points.filter(p => numeric(p.x) && numeric(p.y));
    if (good.length < 2) throw new Error("Regression needs at least two finite paired samples.");
    let mx = 0, my = 0;
    for (const p of good) { mx += (p.x as number) / good.length; my += p.y! / good.length; }
    let xx = 0, xy = 0, yy = 0;
    for (const p of good) { const x = (p.x as number) - mx, y = p.y! - my; xx += x*x; xy += x*y; yy += y*y; }
    if (!(xx > 0)) throw new Error("Regression X values are constant.");
    const slope = xy / xx, intercept = my - slope * mx;
    data.regression = { slope, intercept, rSquared: yy ? xy*xy/(xx*yy) : null };
    for (const p of points) if (numeric(p.x) && numeric(p.y)) { p.y = slope * p.x + intercept; p.error = undefined; }
    data.diagnostics.push("Linear least-squares fit over finite original pairs; coefficients and R² recorded. Gaps retained.");
  } else if (t.op === "spectrum") {
    if (data.xColumn.type !== "number") throw new Error("spectrum requires numeric X; supply physical times.");
    if (old.some((p) => !numeric(p.x) || !numeric(p.y))) {
      throw new Error("Spectrum requires a complete series without gaps or missing frames.");
    }
    const n = old.length;
    if (n < 4) throw new Error("Spectrum requires at least 4 samples.");
    let minDt = Infinity, maxDt = -Infinity, sumDt = 0;
    for (let i = 1; i < n; i++) {
      const dt = (old[i].x as number) - (old[i - 1].x as number);
      if (!(dt > 0)) throw new Error("Spectrum requires strictly increasing X values.");
      if (dt < minDt) minDt = dt;
      if (dt > maxDt) maxDt = dt;
      sumDt += dt;
    }
    const dtMean = sumDt / (n - 1);
    const spread = (maxDt - minDt) / dtMean;
    if (spread > 1e-3) {
      throw new Error(
        `Spectrum requires uniform sampling (no silent resampling); measured Δt spread ${(spread * 100).toFixed(2)}% (min ${minDt.toPrecision(4)}, max ${maxDt.toPrecision(4)}).`
      );
    }

    const mode = t.mode ?? "amplitude";
    const win = t.window ?? "rectangular";
    const detrend = t.detrend ?? "none";

    const yVals = old.map((p) => p.y as number);
    if (detrend === "mean") {
      const m = yVals.reduce((a, b) => a + b, 0) / n;
      for (let i = 0; i < n; i++) yVals[i] -= m;
    }

    const w = new Float64Array(n);
    let sumW = 0, sumW2 = 0;
    for (let i = 0; i < n; i++) {
      const wi = win === "hann" ? 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1))) : 1;
      w[i] = wi;
      sumW += wi;
      sumW2 += wi * wi;
    }
    const half = Math.floor(n / 2);
    const df = 1 / (n * dtMean);
    const specPoints: PlotPoint[] = [];
    for (let k = 0; k <= half; k++) {
      let re = 0, im = 0;
      const omega = (2 * Math.PI * k) / n;
      for (let j = 0; j < n; j++) {
        const yw = yVals[j] * w[j];
        re += yw * Math.cos(omega * j);
        im -= yw * Math.sin(omega * j);
      }
      const mag2 = re * re + im * im;
      const oneSided = k > 0 && (n % 2 === 1 || k < half) ? 2 : 1;
      const val =
        mode === "psd"
          ? (oneSided * mag2 * dtMean) / sumW2
          : (oneSided * Math.sqrt(mag2)) / sumW;
      specPoints.push({ x: k * df, y: val });
    }

    const peaks: { frequency: number; value: number }[] = [];
    for (let k = 1; k < specPoints.length - 1; k++) {
      const v = specPoints[k].y!;
      if (v >= specPoints[k - 1].y! && v >= specPoints[k + 1].y! && v > 0) {
        peaks.push({ frequency: specPoints[k].x as number, value: v });
      }
    }
    peaks.sort((a, b) => b.value - a.value);
    const topPeaks = peaks.slice(0, 5);

    const xUnit = data.xColumn.unit;
    const freqUnit = xUnit === "s" ? "Hz" : xUnit ? `1/(${xUnit})` : undefined;
    data.xColumn = {
      ...data.xColumn,
      label: "Frequency",
      ...(freqUnit ? { unit: freqUnit } : { unit: undefined }),
      dimensions: xUnit === "s" ? [0, 0, -1, 0, 0, 0, 0] : undefined,
    };
    const yUnit = data.yColumn.unit;
    data.yColumn = {
      ...data.yColumn,
      label: mode === "psd" ? `${data.yColumn.label} PSD` : `${data.yColumn.label} amplitude`,
      ...(mode === "psd"
        ? { unit: yUnit && freqUnit ? `(${yUnit})²/${freqUnit}` : undefined, dimensions: undefined }
        : {}),
    };
    data.spectrum = { dt: dtMean, df, window: win, mode, peaks: topPeaks };
    data.points = specPoints;
    data.statistics = plotStatistics(specPoints);
    data.diagnostics.push(
      `spectrum (${mode}, ${win} window): Δt=${dtMean.toPrecision(4)}, Δf=${df.toPrecision(4)}${topPeaks.length ? `, peak at ${topPeaks[0].frequency.toPrecision(4)}` : ""}.`
    );
    return;
  } else if (t.op === "resample") {
    if (data.xColumn.type !== "number") throw new Error("resample requires numeric X; supply physical times or select a numeric column.");
    if (!(numeric(t.spacing) && t.spacing > 0)) throw new Error("Resampling spacing must be finite and positive.");
    const method = t.method ?? "linear";
    if (!["linear", "nearest", "step"].includes(method)) throw new Error('Resampling method must be "linear", "nearest" or "step".');
    const numericX = old.filter(p => numeric(p.x));
    let lastX = -Infinity;
    for (const p of numericX) {
      const x = p.x as number;
      if (!(x > lastX)) throw new Error("resample requires strictly increasing numeric X without duplicates; sort or resolve duplicates explicitly.");
      lastX = x;
    }
    const covered = old.filter(p => numeric(p.x) && numeric(p.y));
    if (!covered.length) throw new Error("Resampling needs at least one finite numeric X/Y sample.");
    const start = t.start ?? (covered[0].x as number), end = t.end ?? (covered[covered.length - 1].x as number);
    if (!(start <= end)) throw new Error("Resampling start must not exceed end.");
    if (t.start !== undefined && t.end !== undefined && !(t.start <= t.end)) throw new Error("Resampling start must not exceed end.");
    const count = Math.floor((end - start) / t.spacing + 1e-9) + 1;
    if (!Number.isFinite(count) || count < 1 || count > PLOT_MAX_ROWS) throw new Error(`Resampling with spacing ${t.spacing} over [${start}, ${end}] needs ${count} points, exceeding the ${PLOT_MAX_ROWS}-point budget.`);
    // Segments are maximal runs of finite numeric X/Y samples. A missing row
    // splits coverage: no interpolation or hold crosses a recorded gap.
    const segments: { xs: number[]; ys: number[] }[] = [];
    let current: { xs: number[]; ys: number[] } | undefined;
    for (const p of old) {
      if (numeric(p.x) && numeric(p.y)) {
        if (!current) { current = { xs: [], ys: [] }; segments.push(current); }
        current.xs.push(p.x as number); current.ys.push(p.y as number);
      } else current = undefined;
    }
    const output: PlotPoint[] = [];
    let segIndex = 0, gapCount = 0;
    for (let k = 0; k < count; k++) {
      const gx = start + k * t.spacing;
      while (segIndex + 1 < segments.length && segments[segIndex + 1].xs[0] <= gx) segIndex++;
      const seg = segments[segIndex];
      let y: number | null = null;
      if (seg && gx >= seg.xs[0] && gx <= seg.xs[seg.xs.length - 1]) {
        const xs = seg.xs;
        let lo = 0, hi = xs.length - 1;
        while (lo < hi) { const mid = (lo + hi) >>> 1; if (xs[mid] < gx) lo = mid + 1; else hi = mid; }
        if (xs[lo] === gx) y = seg.ys[lo];
        else if (lo > 0) {
          const a = lo - 1, b = lo;
          if (method === "linear") {
            const w = (gx - xs[a]) / (xs[b] - xs[a]);
            y = seg.ys[a] * (1 - w) + seg.ys[b] * w;
          } else if (method === "step") {
            y = seg.ys[a];
          } else {
            // Deterministic tie rule: the earlier (lower-X) sample wins.
            y = gx - xs[a] <= xs[b] - gx ? seg.ys[a] : seg.ys[b];
          }
        }
      }
      if (!numeric(y)) { y = null; gapCount++; }
      output.push({ x: gx, y });
    }
    points = output;
    data.diagnostics.push(`resample (${method}): spacing ${t.spacing} in the input X unit from ${start} to ${end}; ${output.length} uniform X samples, ${gapCount} gaps. No extrapolation or interpolation across recorded gaps; resampled rows carry no entity/frame origin (derived samples, not original observations).`);
  } else {
    if (data.xColumn.type !== "number") throw new Error(`${t.op} requires numeric X; supply physical times or select a numeric column.`);
    segments(old, (start, end) => {
      if (t.op === "smooth") {
        // Prefix sum within each covered segment: O(N), regardless of the window.
        const sums = [0]; for (let i = start; i < end; i++) sums.push(sums[sums.length - 1] + old[i].y!);
        const half = Math.floor(t.window / 2);
        for (let i = start; i < end; i++) {
          const lo = Math.max(start, i - half), hi = Math.min(end, i + half + 1);
          points[i].y = (sums[hi - start] - sums[lo - start]) / (hi - lo); points[i].error = undefined;
        }
      } else {
        for (let i = start + 1; i < end; i++) if ((old[i].x as number) <= (old[i-1].x as number)) throw new Error(`${t.op} requires strictly increasing X within each covered segment; sort or resolve duplicates explicitly.`);
        if (t.op === "integral") {
          let sum = 0; points[start].y = 0;
          for (let i = start + 1; i < end; i++) { sum += ((old[i].x as number) - (old[i-1].x as number)) * (old[i].y! + old[i-1].y!) / 2; points[i].y = sum; }
        } else {
          for (let i = start; i < end; i++) {
            const lo = Math.max(start, i - 1), hi = Math.min(end - 1, i + 1);
            points[i].y = hi === lo ? null : (old[hi].y! - old[lo].y!) / ((old[hi].x as number) - (old[lo].x as number));
          }
        }
        for (let i = start; i < end; i++) points[i].error = undefined;
      }
    });
    if (t.op !== "smooth") { data.yColumn = changingUnits(data.yColumn, data.xColumn, t.op === "derivative" ? -1 : 1); data.diagnostics.push(`${t.op}: one-sided endpoint differences / trapezoids; each gap starts a new segment.`); }
  }
  if (!["convert", "normalize"].includes(t.op) && old.some(p => p.error !== undefined)) data.diagnostics.push("Error bars are not propagated through this transformation; original supplied errors retained in raw samples.");
  const overflow = points.filter(p=>p.y!==null&&!numeric(p.y)||p.error!==null&&p.error!==undefined&&!numeric(p.error)).length;
  if (overflow) data.diagnostics.push(`${t.op}: ${overflow} nonfinite results retained as diagnosed gaps.`);
  data.points = points.map(p => ({ ...p, y: numeric(p.y) ? p.y : null, ...(p.error!==undefined?{error:numeric(p.error)?p.error:null}:{}) }));
}

/** No sorting, dropped samples or point/cell conversion hidden inside a chart. */
function seriesFromTable(table: PlotTable, spec: PlotSeriesSpec): PlotSeriesData[] {
  const xi = index(table, spec.x), yi = index(table, spec.y);
  const zi = spec.z ? index(table, spec.z) : -1, gi = spec.group ? index(table, spec.group) : -1;
  const fi = spec.filter ? index(table, spec.filter.column) : -1;
  const ei = spec.uncertainty ? index(table, spec.uncertainty.column) : -1;
  const si = spec.size ? index(table, spec.size) : -1;
  if (si >= 0 && table.columns[si].type !== "number") throw new Error("Bubble size needs a supplied numeric column.");
  if (ei >= 0 && (table.columns[ei].type !== "number" || table.columns[ei].unit !== table.columns[yi].unit)) throw new Error("Supplied errors must be numeric and use the same supplied Y units (unknown is not a known unit); correct or convert the source column explicitly.");
  const components = spec.component ? spec.components!.map(c => index(table, c)) : [];
  for (const ci of components) {
    const a = table.columns[components[0]], b = table.columns[ci];
    if (b.type !== "number" || a.unit !== b.unit || a.dimensions && b.dimensions && !dimensionsEqual(a.dimensions, b.dimensions)) throw new Error("Magnitude requires numeric components in the same supplied units/dimensions.");
  }
  if (table.columns[yi].type !== "number") throw new Error(`Y column ${spec.y} is not numeric; correct the import mapping.`);
  const groups = new Map<string, PlotPoint[]>();
  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i];
    if (fi >= 0) {
      const f = spec.filter!, v = row[fi];
      if (f.equals !== undefined && String(v) !== f.equals) continue;
      if ((f.min !== undefined || f.max !== undefined) && (!numeric(v) || (f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max))) continue;
    }
    const key = gi < 0 ? "" : String(row[gi] ?? "(missing group)");
    if (!groups.has(key)) { if (groups.size >= 1000) throw new Error("Grouping is limited to 1000 groups."); groups.set(key, []); }
    const tuple = components.map(k => row[k]);
    const y = components.length ? tuple.every(numeric) ? Math.hypot(...tuple as number[]) : null : numeric(row[yi]) ? row[yi] as number : null;
    const x = numeric(row[xi]) || typeof row[xi] === "string" ? row[xi] : null;
    const error = ei >= 0 && numeric(row[ei]) && (row[ei] as number) >= 0 ? row[ei] as number : null;
    groups.get(key)!.push({ x, y, ...(tuple.length ? {components:tuple.map(v=>numeric(v)?v:null)} : {}), ...(zi >= 0 ? { z: numeric(row[zi]) ? row[zi] as number : null } : {}), ...(si >= 0 ? { size: numeric(row[si]) ? row[si] as number : null } : {}), ...(ei >= 0 ? { error } : {}), origin: table.origins?.[i] });
  }
  return [...groups].map(([group, points]) => {
    const diagnostics = [...table.diagnostics];
    if (!table.columns[yi].unit) diagnostics.push("Y units are unknown.");
    if (!table.columns[xi].unit) diagnostics.push("X units are unknown (not assumed seconds).");
    if (ei >= 0) diagnostics.push(`Supplied error bars: ${spec.uncertainty!.meaning}; negative/missing errors are not drawn.`);
    const baseY = table.columns[components[0] ?? yi];
    const yc = components.length ? {...baseY,label:`Magnitude (${spec.components!.join(", ")})`} : baseY;
    const data: PlotSeriesData = { id: group ? `${spec.id}:${group}` : spec.id, name: group ? `${spec.name} — ${group}` : spec.name, xColumn: { ...table.columns[xi] }, yColumn: { ...yc }, originalXColumn: { ...table.columns[xi] }, originalYColumn: { ...yc }, ...(zi >= 0 ? { zColumn: { ...table.columns[zi] } } : {}), ...(si >= 0 ? { sizeColumn: { ...table.columns[si] } } : {}), /* shared until a transform replaces `points` with copies (transform() never mutates in place) */ original: points, points, diagnostics, statistics: plotStatistics(points) };
    for (const t of spec.transforms ?? []) transform(data, t);
    return data;
  });
}

function align(data: PlotSeriesData, ref: PlotSeriesData, spec: NonNullable<PlotSeriesSpec["alignment"]>): void {
  for (const c of [data.xColumn, ref.xColumn]) if (c.domain === "frameIndex" || c.domain === "stepLabel") throw new Error("Step labels/frame indices are not physical time; supply explicit physical times before reference alignment.");
  if (data.xColumn.dimensions && ref.xColumn.dimensions && !dimensionsEqual(data.xColumn.dimensions, ref.xColumn.dimensions)) throw new Error("Reference X dimensions differ; convert explicitly first.");
  if (data.xColumn.unit !== ref.xColumn.unit) throw new Error("Reference X units differ; supply a common physical-time mapping first.");
  let last = -Infinity;
  for (const p of data.points) { if (!numeric(p.x) || p.x <= last) throw new Error("Alignment requires finite, strictly increasing X; categorical/step labels need explicit physical times."); last = p.x; }
  const source = data.points;
  const xs = source.map(p => p.x as number);
  data.points = ref.points.map(r => {
    if (!numeric(r.x)) return { x: r.x, y: null };
    let lo = 0, hi = xs.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (xs[mid] < r.x) lo = mid + 1; else hi = mid; }
    const next = lo, prev = next - 1;
    if (xs[next] === r.x) return { ...source[next] };
    if (spec.method === "exact") return { x: r.x, y: null };
    const chosen = prev < 0 ? next : next >= xs.length ? prev : r.x - xs[prev] <= xs[next] - r.x ? prev : next;
    // Never extrapolate, and never interpolate across a recorded gap.
    if (prev < 0 || next >= xs.length) return { x: r.x, y: null };
    if (spec.method === "nearest") return Math.abs(xs[chosen] - r.x) <= spec.tolerance ? { ...source[chosen], x: r.x } : { x: r.x, y: null };
    const a = source[prev], b = source[next];
    if (r.x - xs[prev] > spec.tolerance || xs[next] - r.x > spec.tolerance || a.y === null || b.y === null) return { x: r.x, y: null };
    const w = (r.x - xs[prev]) / (xs[next] - xs[prev]);
    return { x: r.x, y: a.y * (1-w) + b.y * w }; // interpolated rows have no invented entity/frame identity
  });
  data.diagnostics.push(`Aligned to ${ref.name}: ${spec.method}, tolerance ${spec.tolerance}; no extrapolation. Interpolated samples are not linked to an invented mesh frame.`);
}

/** Categorical aggregation is host-side; missing categories never become zero. */
function categories(data: PlotSeriesData, spec: PlotSeriesSpec, circular: boolean): void {
  if (circular && !spec.statistic) throw new Error("Pie/doughnut charts require an explicit category statistic (sum, count, mean, min or max).");
  const statistic = spec.statistic ?? "mean";
  const groups = new Map<string | number, PlotPoint[]>();
  let missing = 0;
  for (const p of data.points) {
    if (p.x === null) { missing++; continue; }
    if (!groups.has(p.x)) { if (groups.size >= 1000) throw new Error("Category charts are limited to 1000 categories; filter or aggregate explicitly."); groups.set(p.x, []); }
    groups.get(p.x)!.push(p);
    if (!numeric(p.y)) missing++;
    if (circular && statistic !== "count" && numeric(p.y) && p.y < 0) throw new Error("Pie/doughnut weights cannot be negative; choose an explicit filter or a different chart. Absolute values are not inferred.");
  }
  data.points = [...groups].map(([x, samples]) => {
    const values = samples.map(p => p.y).filter(numeric);
    if (!values.length) return { x, y: null };
    let min = Infinity, max = -Infinity;
    for (const v of values) { min = Math.min(min, v); max = Math.max(max, v); }
    const scale = Math.max(Math.abs(min), Math.abs(max)) || 1;
    let scaledSum = 0; for (const v of values) scaledSum += v / scale;
    const y = statistic === "count" ? values.length : statistic === "sum" ? scaledSum * scale : statistic === "min" ? min : statistic === "max" ? max : scaledSum / values.length * scale;
    return { x, y: numeric(y) ? y : null, ...(samples.length === 1 ? { origin: samples[0].origin } : {}) };
  });
  if (statistic === "count") data.yColumn = { id: "count", label: "Count", type: "number", unit: "1", dimensions: [0,0,0,0,0,0,0] };
  else data.yColumn = { ...data.yColumn, label: `${statistic} (${data.yColumn.label})` };
  data.diagnostics.push(`Category aggregation: ${statistic}; ${missing} missing category/value samples excluded explicitly; empty categories remain gaps, not zero.`);
  if (data.original.some(p => p.error !== undefined)) data.diagnostics.push("Supplied uncertainty is not propagated through category aggregation; raw errors remain in original samples.");
  if (circular) {
    let total = 0; for (const p of data.points) if (numeric(p.y)) total += p.y;
    if (!(total > 0) || !numeric(total) || data.points.some(p => p.y === null && groups.get(p.x!)!.some(v => numeric(v.y)))) throw new Error("Pie/doughnut charts require a finite positive total; zero-total or overflowing weights cannot define shares.");
    data.categoryTotal = total;
    for (const point of data.points) point.share = point.y === null ? null : point.y / total;
    data.diagnostics.push("Shares describe only the finite category weights in this series. Missing categories are omitted from shares; zero weights have no slice. Separate series are separate pies. Overlapping SubModelParts are not an exclusive physical partition.");
  }
}

function grid(data: PlotSeriesData, spec: PlotSeriesSpec): void {
  if (!spec.grid) throw new Error("Heatmaps/contours require an explicit regular grid or nearest interpolation choice.");
  const locations = data.points.filter(p => numeric(p.x) && numeric(p.y));
  const samples = locations.filter(p => numeric(p.z));
  if (!samples.length) throw new Error("Grid needs finite numeric X, Y and Z samples.");
  const seen = new Set<string>();
  for (const p of locations) { const key = `${p.x},${p.y}`; if (seen.has(key)) throw new Error(`Duplicate grid sample at ${key}; aggregate explicitly first.`); seen.add(key); }
  const xs = [...new Set(samples.map(p => p.x as number))].sort((a,b) => a-b), ys = [...new Set(samples.map(p => p.y!))].sort((a,b) => a-b);
  if (spec.grid.method === "regular") {
    if (xs.length * ys.length > 65536) throw new Error("Grid exceeds the 65536-cell display budget.");
    const x = [...new Set(locations.map(p => p.x as number))].sort((a,b) => a-b), y = [...new Set(locations.map(p => p.y!))].sort((a,b) => a-b);
    if (x.length * y.length > 65536) throw new Error("Grid exceeds the 65536-cell display budget.");
    const values = new Map(locations.map(p => [`${p.x},${p.y}`, p.z ?? null]));
    data.grid = { x, y, z: y.map(v => x.map(u => values.get(`${u},${v}`) ?? null)) };
  } else {
    // Convex hull + explicit radius masks unsupported areas; not a domain-hole oracle.
    const sorted = samples.map(p => [p.x as number, p.y!] as [number,number]).sort((a,b) => a[0]-b[0] || a[1]-b[1]);
    const cross = (a: number[], b: number[], c: number[]) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    const half = (v: [number,number][]) => { const h: [number,number][] = []; for (const p of v) { while(h.length > 1 && cross(h[h.length-2],h[h.length-1],p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
    const hull = [...half(sorted), ...half([...sorted].reverse())];
    if (hull.length < 3) throw new Error("Scattered contour samples must span a two-dimensional region.");
    if (samples.length * spec.grid.nx! * spec.grid.ny! > 50_000_000) throw new Error("Nearest gridding exceeds the operation budget; reduce grid resolution or samples.");
    const x = Array.from({length:spec.grid.nx!},(_,i)=>xs[0]+(xs[xs.length-1]-xs[0])*i/(spec.grid!.nx!-1));
    const y = Array.from({length:spec.grid.ny!},(_,i)=>ys[0]+(ys[ys.length-1]-ys[0])*i/(spec.grid!.ny!-1));
    const z = y.map(v => x.map(u => {
      if (hull.some((p,i) => cross(p,hull[(i+1)%hull.length],[u,v]) < -1e-12)) return null;
      let d = spec.grid!.radius! ** 2, value: number | null = null;
      for (const p of samples) { const dd = ((p.x as number)-u)**2+(p.y!-v)**2; if (dd <= d) { d=dd; value=p.z!; } }
      return value;
    }));
    data.grid = { x, y, z }; data.diagnostics.push(`Nearest gridding: ${x.length}×${y.length}, radius ${spec.grid.radius}; convex-hull and coverage masks, no extrapolation.`);
  }
  const missing = data.grid.z.reduce((n,row)=>n+row.filter(v=>v===null).length,0);
  if (missing) data.diagnostics.push(`${missing} uncovered grid cells are masked.`);
}

export function evaluatePlot(recipe: PlotRecipe, tables: Record<string, PlotTable>): PlotDataset {
  const result: PlotDataset = { version: 1, series: [], diagnostics: [], sources: [], recipe, partial: false, fullCount: 0 };
  const bySpec = new Map<string, PlotSeriesData[]>();
  for (const s of recipe.sources) {
    const t = tables[s.id];
    if (!t) { result.diagnostics.push(`Source ${s.id} is unavailable.`); result.partial = true; continue; }
    result.sources.push({ id:s.id,revision:t.revision,rows:t.rows.length,columns:t.columns,partial:!!t.partial }); result.partial ||= !!t.partial;
  }
  for (const spec of recipe.series) {
    try {
      if (!tables[spec.source]) throw new Error(`Missing source ${spec.source}.`);
      const data = seriesFromTable(tables[spec.source], spec); bySpec.set(spec.id,data); result.series.push(...data);
    } catch (e) { result.diagnostics.push(`Series ${spec.name} (${spec.id}): ${String(e instanceof Error ? e.message : e)}`);for(const diagnostic of tables[spec.source]?.diagnostics.slice(0,8)??[])result.diagnostics.push(`Source ${spec.source}: ${diagnostic}`);result.partial = true; }
  }
  // Snapshot each reference BEFORE alignment; list order must not change results.
  const references = new Map([...bySpec].map(([k,v]) => [k,v.map(d => ({...d,points:d.points.map(p=>({...p}))}))]));
  for (const spec of recipe.series) for (const data of bySpec.get(spec.id) ?? []) {
    try {
      if (spec.alignment) {
        const ref = references.get(spec.alignment.reference);
        if (ref?.length !== 1) throw new Error("Alignment reference must resolve to one ungrouped series.");
        align(data,ref[0],spec.alignment);
      }
      const family = recipe.presentation.family;
      const circular = family === "pie" || family === "doughnut";
      if (circular && (recipe.presentation.xScale === "log" || recipe.presentation.yScale === "log")) throw new Error("Pie/doughnut charts have no log axes; select linear scales explicitly.");
      if (circular && (recipe.presentation.annotations?.length || recipe.presentation.xRange || recipe.presentation.yRange)) data.diagnostics.push("Pie/doughnut charts have no Cartesian axes; axis limits and XY annotations are retained in the recipe but not drawn.");
      if (recipe.presentation.xScale === "log" && (data.xColumn.type === "text" || family === "bar" || family === "box")) throw new Error("Categorical X cannot use a log scale; choose numeric X and a line/scatter plot, or use a linear category axis.");
      if (family === "bubble") {
        if (!spec.size || !data.sizeColumn) throw new Error("Bubble charts require an explicit supplied size column; size is never inferred from Y.");
        let maximum = 0, invalid = 0;
        for (const p of data.points) { if (numeric(p.size) && p.size > 0) maximum = Math.max(maximum, p.size); else invalid++; }
        data.sizeMaximum = maximum;
        data.diagnostics.push(`Bubble marker area is proportional to ${data.sizeColumn.label} [${data.sizeColumn.unit ?? "unknown"}]; ${invalid} missing, negative or zero sizes are not drawn. Maximum diameter ${spec.sizeMax ?? 36} px; full-resolution area scale retained.`);
      }
      if (family === "step") data.diagnostics.push("Step view holds each value to the next X sample (horizontal then vertical); missing intervals remain gaps. This is a display convention, not temporal interpolation.");
      if (family === "area") data.diagnostics.push("Area view fills to the zero baseline; it is not a computed integral or supplied uncertainty band.");
      if (family === "heatmap" || family === "contour") grid(data,spec);
      if (family === "histogram") {
        const values = data.points.map(p=>p.y).filter(numeric), stats = plotStatistics(data.points);
        const bins = spec.bins ?? 20, lo = stats.min ?? 0, hi = stats.max ?? 1, width = hi > lo ? (hi-lo)/bins : 1;
        const counts = new Array<number>(bins).fill(0);
        for (const v of values) counts[Math.min(bins-1,Math.floor((v-lo)/width))]++;
        data.xColumn = {...data.yColumn}; data.yColumn = {id:"count",label:"Count",type:"number",unit:"1",dimensions:[0,0,0,0,0,0,0]};
        data.points = counts.map((n,i)=>({x:lo+(i+.5)*width,y:n})); data.diagnostics.push(`Histogram: ${bins} equal-width bins; last bin includes the upper endpoint. ${stats.missing} missing samples excluded explicitly.`);
      }
      if (family === "bar" || circular) categories(data, spec, circular);
      if (family === "bar" && recipe.presentation.barMode === "stack") data.diagnostics.push("Stacked bars add displayed category values in common supplied units; stacking is not proof of disjoint regions or an exclusive physical partition.");
      data.statistics = plotStatistics(data.grid ? data.points.map(p=>({...p,y:p.z??null})) : data.points);
      if(["line","step","area","scatter","bubble"].includes(family))for(const point of data.points)if(numeric(point.y)&&(!data.peak||point.y>data.peak.y!))data.peak={...point};
      if (data.grid) data.diagnostics.push("Grid statistics describe source Z samples, not repeated interpolated cells.");
      if (family === "box" && data.statistics.count) {
        const st=data.statistics, lo=st.q1!-1.5*(st.q3!-st.q1!),hi=st.q3!+1.5*(st.q3!-st.q1!);
        const v=data.points.map(p=>p.y).filter(numeric).filter(n=>n>=lo&&n<=hi).sort((a,b)=>a-b);
        data.box=[v[0],st.q1!,st.median!,st.q3!,v[v.length-1]];
        data.diagnostics.push("Box: linear-interpolated quartiles, whiskers at samples within 1.5 IQR; distribution is not uncertainty.");
      }
      let invalid=0;
      for (const p of data.points) if ((recipe.presentation.xScale==="log" && numeric(p.x) && p.x<=0)||(recipe.presentation.yScale==="log"&&numeric(p.y)&&p.y<=0)) { invalid++; }
      if (invalid) data.diagnostics.push(`${invalid} nonpositive samples cannot be displayed on log axes; retained in numeric export, drawn as gaps.`);
    } catch (e) { result.diagnostics.push(`Series ${spec.name} (${spec.id}): ${e instanceof Error?e.message:String(e)}`); result.series=result.series.filter(d=>d!==data); result.partial=true; }
  }
  // Comparable overlays must state common units; a relabel is never a conversion.
  for (let i=0;i<recipe.series.length;i++) for (let j=0;j<i;j++) {
    const a=recipe.series[i],b=recipe.series[j]; if ((a.panel??0)!==(b.panel??0)) continue;
    const da=bySpec.get(a.id)?.find(d=>result.series.includes(d)), db=bySpec.get(b.id)?.find(d=>result.series.includes(d)); if(!da||!db)continue;
    for (const axis of ["xColumn", "yColumn"] as const) if (da[axis].dimensions && db[axis].dimensions && !dimensionsEqual(da[axis].dimensions!,db[axis].dimensions!) || da[axis].unit !== db[axis].unit || da[axis].type !== db[axis].type) {
      result.diagnostics.push(`Series ${a.name}: ${axis === "xColumn" ? "X" : "Y"} units/dimensions differ from ${b.name}; convert explicitly or place in a separate panel.`); result.series=result.series.filter(d=>!bySpec.get(a.id)?.includes(d)); result.partial=true;
    }
  }
  result.fullCount=result.series.reduce((n,s)=>n+(s.grid?s.grid.x.length*s.grid.y.length:s.points.length),0);
  const baselineId = recipe.presentation.compare?.baseline;
  if (baselineId) {
    const baseline = bySpec.get(baselineId)?.find(d => result.series.includes(d));
    if (!baseline) { result.diagnostics.push("Profile comparison: the baseline series is not available."); result.partial = true; }
    else result.comparisons = result.series.filter(d => d !== baseline).map(d => compareProfiles(baseline, d));
  }
  return result;
}

/** Gap-aware display sampling only; statistics/exports use the unsampled dataset. */
export function displayPlot(dataset: PlotDataset, budget=5000): PlotDataset {
  const per=Math.max(8,Math.floor(budget/Math.max(1,dataset.series.length)));
  const series=dataset.series.map(s=> {
    const family = dataset.recipe.presentation.family;
    if (family === "box" || family === "heatmap" || family === "contour") return {...s,points:s.points.slice(0,Math.min(100,per)),original:[]};
    if(s.points.length<=per || ["histogram", "bar", "pie", "doughnut"].includes(family))return s;
    const step=Math.ceil(s.points.length/Math.max(1,Math.floor(per/5))),points:PlotPoint[]=[];
    for(let i=0;i<s.points.length;i+=step){
      const end=Math.min(s.points.length,i+step);let min=i,max=i,largest=i,gap=-1;
      for(let j=i;j<end;j++){const p=s.points[j];if(p.x===null||p.y===null){gap=j;continue;}if(s.points[min].y===null||p.y<s.points[min].y!)min=j;if(s.points[max].y===null||p.y>s.points[max].y!)max=j;if((p.size??0)>(s.points[largest].size??0))largest=j;}
      // Preserve source order. Buckets with any gap are entirely masked: never bridge a missing interval.
      if(gap>=0)points.push({x:null,y:null});
      else for(const j of [...new Set([i,min,max,...(family==="bubble"?[largest]:[]),end-1])].sort((a,b)=>a-b))points.push(s.points[j]);
    }
    return {...s,points,original:[],diagnostics:[...s.diagnostics,`Display sampling: ${points.length} of ${s.points.length}; gap and bucket extrema retained. Numeric export/statistics remain full resolution.`]};
  });
  // The renderer needs mappings/style, not a second copy of an inline source's raw rows.
  const recipe = {...dataset.recipe,sources:dataset.recipe.sources.map(s=>s.type==="inline"?{...s,table:{...s.table,rows:[],origins:undefined,diagnostics:[...(s.table.diagnostics??[]),"Inline rows omitted from display delivery; the host/recipe retains full data."]}}:s)};
  return {...dataset,recipe,series:series.map(s=>({...s,original:[]})),displayCount:series.reduce((n,s)=>n+(s.grid?s.grid.x.length*s.grid.y.length:s.points.length),0)};
}
