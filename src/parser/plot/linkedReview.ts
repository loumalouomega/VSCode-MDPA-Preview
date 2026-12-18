/** Pure linked contour/curve review: resolve the active recorded sample from
 * the owning run's physical time, never by matching a plotted X value (which can
 * repeat on a load–unload branch). No DOM, renderer or VS Code. */
import { matchPlotTime } from "./timeCursor";
import type { PlotDataset, PlotOrigin, PlotPoint, PlotRecipe, PlotSeriesData, PlotSeriesSpec, PlotSource } from "./types";

export interface LinkedReviewContext {
  /** The owning preview's exact source path. Standalone/other previews do not link. */
  path?: string;
  frameIndex: number;
  hasTimeline?: boolean;
  /** Owning preview's physical time when the provider knows it (in-file time). */
  time?: number;
  timeUnit?: string;
  stepLabel?: string;
  stepLabelKind?: "time" | "step";
}

export interface LinkedReviewSummary {
  /** True only when the active series is bound to a run in this owning preview. */
  active: boolean;
  status: "ready" | "gap" | "unresolved";
  /** Recipe series spec id (active control). */
  seriesId?: string;
  /** PlotDataset series id (may carry a group suffix). */
  dataSeriesId?: string;
  pointIndex?: number;
  field: string;
  component: string;
  time: { value: number | null; unit?: string };
  value: { value: number | null; unit?: string };
  origin?: PlotOrigin;
  point?: PlotPoint;
  canJump: boolean;
  reason?: string;
}

const inactive = (reason?: string): LinkedReviewSummary => ({
  active: false,
  status: "unresolved",
  field: "",
  component: "",
  time: { value: null },
  value: { value: null },
  canJump: false,
  ...(reason ? { reason } : {}),
});

const cleanPath = (value: string) => value.replace(/\\/g, "/");
const windowsDrive = (value: string) => /^[a-z]:\//i.test(value);
function sameSourcePath(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const left = cleanPath(a), right = cleanPath(b);
  return left === right || (windowsDrive(left) && windowsDrive(right) && left.toLowerCase() === right.toLowerCase());
}

function specForSeries(dataset: PlotDataset, spec: PlotSeriesSpec): PlotSeriesData[] {
  return dataset.series.filter((series) => series.id === spec.id || series.id.startsWith(`${spec.id}:`));
}

function componentFor(spec: PlotSeriesSpec, data: PlotSeriesData, field: string): string {
  if (spec.component === "magnitude") return "Magnitude";
  const label = data.yColumn.label?.trim();
  if (label && label !== field) {
    if (label.startsWith(`${field}_`)) return label.slice(field.length + 1);
    return label;
  }
  const component = /^v(\d+)$/.exec(spec.y)?.[1];
  if (component !== undefined && Number(component) > 0) return ["X", "Y", "Z"][Number(component)] ?? `Component ${Number(component) + 1}`;
  return "Scalar";
}

function fieldFor(source: PlotSource, spec: PlotSeriesSpec): string {
  if ("variable" in source && typeof source.variable === "string" && source.variable.trim()) return source.variable;
  return spec.name || "Value";
}

function sourceLabelUnit(source: PlotSource): string | undefined {
  return "timeUnit" in source ? source.timeUnit : undefined;
}

/** Resolve the active recorded sample for one plot dataset. */
export function resolveLinkedReview(
  dataset: PlotDataset | undefined,
  context: LinkedReviewContext | undefined,
  activeSeriesId?: string
): LinkedReviewSummary {
  if (!dataset || !context || context.path === undefined) return inactive();
  const recipe: PlotRecipe = dataset.recipe;
  const boundSpecs = recipe.series.filter((spec) => {
    const source = recipe.sources.find((candidate) => candidate.id === spec.source);
    return !!source?.run && source.type !== "inline" && source.type !== "table" && sameSourcePath(source.path, context.path);
  });
  if (!boundSpecs.length) return inactive();
  const spec = activeSeriesId ? recipe.series.find((item) => item.id === activeSeriesId) : boundSpecs[0];
  if (!spec) return inactive();
  const source = recipe.sources.find((candidate) => candidate.id === spec.source);
  if (!source || !source.run || source.type === "inline" || source.type === "table" || !sameSourcePath(source.path, context.path)) {
    return inactive();
  }
  const field = fieldFor(source, spec);
  const matching = specForSeries(dataset, spec);
  if (!matching.length) return inactive();

  const base = (): LinkedReviewSummary => ({
    active: true,
    status: "unresolved",
    seriesId: spec.id,
    field,
    component: componentFor(spec, matching[0], field),
    time: { value: null },
    value: { value: null },
    canJump: false,
  });
  const unresolved = (reason: string, extra: Partial<LinkedReviewSummary> = {}): LinkedReviewSummary => ({
    ...base(),
    status: "unresolved",
    canJump: false,
    reason,
    ...extra,
  });

  if (!Number.isInteger(context.frameIndex) || context.frameIndex < 0) return unresolved("The current frame index is unavailable; physical time cannot be resolved.");

  let time: number | undefined;
  let timeUnit = sourceLabelUnit(source);
  let reason: string | undefined;
  const mappedTimes = source.type === "history" || source.type === "region" ? source.times : undefined;
  if (mappedTimes && mappedTimes.length > 0) {
    if (context.frameIndex >= mappedTimes.length) reason = "The current frame is outside the source's physical-time mapping.";
    else time = mappedTimes[context.frameIndex];
  } else if (context.stepLabelKind === "time") {
    const value = context.time !== undefined ? context.time : context.stepLabel !== undefined && context.stepLabel.trim() !== "" ? Number(context.stepLabel) : NaN;
    if (!Number.isFinite(value)) reason = "The current frame's physical time is not a finite value.";
    else {
      time = value;
      const contextUnit = context.timeUnit?.trim() || undefined;
      if (contextUnit && timeUnit && contextUnit !== timeUnit) reason = `Physical time units differ (${timeUnit} vs ${contextUnit}); no conversion is inferred.`;
      if (!timeUnit) timeUnit = contextUnit;
    }
  } else {
    reason = "Physical time cannot be resolved for this frame; supply physical times for the source.";
  }
  if (reason !== undefined || !Number.isFinite(time)) return unresolved(reason ?? "Physical time cannot be resolved for this frame.");

  const originTimeUnit = matching.flatMap((series) => series.points).map((point) => point.origin?.timeUnit).find((unit) => unit !== undefined);
  if (originTimeUnit && timeUnit && originTimeUnit !== timeUnit) {
    return unresolved(`Recorded sample time units (${originTimeUnit}) differ from the owning run's time unit (${timeUnit}); no conversion is inferred.`);
  }
  if (!timeUnit && originTimeUnit) timeUnit = originTimeUnit;

  const candidates: { time: number; dataSeriesId: string; data: PlotSeriesData; pointIndex: number; point: PlotPoint; origin: PlotOrigin }[] = [];
  const seenTimeUnits = new Set<string>();
  for (const data of matching) {
    for (const [pointIndex, point] of data.points.entries()) {
      const origin = point.origin;
      if (!origin) continue;
      if (origin.runId !== undefined && origin.runId !== source.run.runId) return unresolved("The recorded sample belongs to another run.");
      if (origin.sourceRevision !== undefined && origin.sourceRevision !== source.run.sourceRevision) return unresolved("The recorded sample's source revision does not match the bound run.");
      if (origin.timeUnit) seenTimeUnits.add(origin.timeUnit);
      const originTime = origin.time;
      if (originTime === undefined || !Number.isFinite(originTime)) continue;
      if (!Number.isInteger(origin.frameIndex) || origin.frameIndex! < 0) continue;
      candidates.push({ time: originTime, dataSeriesId: data.id, data, pointIndex, point, origin });
    }
  }
  if (seenTimeUnits.size > 1) return unresolved("Recorded samples have conflicting physical-time units.");
  if (!candidates.length) return unresolved("The bound source has no recorded physical-time samples for this frame.");

  const match = matchPlotTime(candidates.map((candidate) => candidate.time), time!, "exact", 0);
  if (!match.matched) return unresolved(match.diagnostic ?? "No recorded sample matches the owning run's physical time.", { time: { value: time!, ...(timeUnit ? { unit: timeUnit } : {}) } });
  const selected = candidates[match.index!];
  const pointUnit = selected.data.yColumn.unit?.trim() || undefined;
  const summary: LinkedReviewSummary = {
    ...base(),
    status: selected.point.y === null || !Number.isFinite(selected.point.y) ? "gap" : "ready",
    dataSeriesId: selected.dataSeriesId,
    pointIndex: selected.pointIndex,
    component: componentFor(spec, selected.data, field),
    time: { value: time!, ...(timeUnit ? { unit: timeUnit } : {}) },
    value: { value: selected.point.y, ...(pointUnit ? { unit: pointUnit } : {}) },
    origin: selected.origin,
    point: selected.point,
    canJump: selected.origin.frameIndex !== undefined,
    ...(selected.point.y === null || !Number.isFinite(selected.point.y) ? { reason: "The recorded sample is a gap (missing value)." } : {}),
  };
  return summary;
}

export interface PlotLegendEntry {
  seriesId: string;
  name: string;
  unit: string;
  visible: boolean;
  color?: string;
  marker?: string;
}

export interface PlotLegendModel {
  title: string;
  compactTitle: string;
  items: PlotLegendEntry[];
}

export const COMPACT_LEGEND_TITLE_LENGTH = 24;

export function compactPlotTitle(title: string, max = COMPACT_LEGEND_TITLE_LENGTH): string {
  const normalized = title.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) return normalized;
  const first = normalized.split(" · ")[0]?.trim() ?? "";
  if (first.length >= 8 && first.length <= max) return `${first}…`;
  return `${normalized.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

/** Legend data rendered as an HTML block outside the plot bounds, so the
 * title and units never rely on Plotly's in-canvas legend. */
export function plotLegend(dataset: PlotDataset | undefined, recipe?: PlotRecipe): PlotLegendModel {
  const sourceRecipe = dataset?.recipe ?? recipe;
  const title = sourceRecipe?.presentation.title?.trim() || "Plot";
  const dataSeries = dataset?.series ?? [];
  const items: PlotLegendEntry[] = [];
  for (const spec of sourceRecipe?.series ?? []) {
    if (dataset) {
      const matching = dataSeries.filter((series) => series.id === spec.id || series.id.startsWith(`${spec.id}:`));
      for (const series of matching) {
        items.push({
          seriesId: spec.id,
          name: series.name,
          unit: series.yColumn.unit?.trim() || "unknown",
          visible: spec.visible !== false,
          ...(spec.color ? { color: spec.color } : {}),
          ...(spec.marker ? { marker: spec.marker } : {}),
        });
      }
    } else {
      items.push({ seriesId: spec.id, name: spec.name, unit: "unknown", visible: spec.visible !== false, ...(spec.color ? { color: spec.color } : {}) });
    }
  }
  return { title, compactTitle: compactPlotTitle(title), items };
}
