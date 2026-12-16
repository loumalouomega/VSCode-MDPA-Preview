/**
 * CSV serializers for the three analysis panels (Quality, Mesh Size, Field
 * integrals) — the export half of the roadmap item the Data table and Plot
 * over time already closed for themselves.
 *
 * Pure (no vscode/DOM/fs/wasm) and bundled into BOTH runtimes, the same
 * arrangement as `dataTable.ts`: the panels serialize what they already hold
 * and post finished text for the host to save (the `menuExportSeries`
 * direction, not the Data table's host-rebuild — these payloads are kilobytes
 * already on screen, and rebuilding them host-side would re-run a full-mesh
 * scan or a wasm `dataIntegrate` for nothing).
 *
 * Two rules, both inherited:
 *  - File precision is RAW (`String(v)` — the shortest decimal that
 *    round-trips a double; NaN/Infinity print verbatim), never the panels'
 *    display rounding. Same split `dataTable.ts` draws between `row(i)` and
 *    its writers: the file must not disagree with the panel about the number.
 *  - Id lists are CAPPED (`ANALYSIS_EXPORT_ID_LIMIT`, with a `…(+N more)`
 *    trailer): a whole mesh can be bad, and a megabyte-long spreadsheet cell
 *    is not data. Counts stay complete — only the listing is cut, which is
 *    what the in-scene highlight is for.
 */

import { csvField } from "./dataTable";
import type { FieldIntegral, IntegralTotals } from "./fieldIntegrate";
import type { FlowBalance, FlowSeries } from "./flowBalance";
import type { BoxStats, MeshSizeResult } from "./meshSize";
import type { MetricResult, QualityBand, QualityReport } from "./meshQuality";

/**
 * Id lists longer than this export as `…(+N more)`. Beyond it you need the
 * in-scene highlight, not a spreadsheet cell.
 */
export const ANALYSIS_EXPORT_ID_LIMIT = 100;

/** Space-separated ids (no commas, so no quoting), capped with a trailer. */
export function exportIdList(ids: readonly number[]): string {
  const shown = ids.slice(0, ANALYSIS_EXPORT_ID_LIMIT).join(" ");
  return ids.length > ANALYSIS_EXPORT_ID_LIMIT
    ? `${shown} …(+${ids.length - ANALYSIS_EXPORT_ID_LIMIT} more)`
    : shown;
}

/** One component vector as a single cell: scalars plain, vectors as tuples. */
function tup(values: number[]): string {
  return values.length === 1 ? String(values[0]) : `(${values.map(String).join(",")})`;
}

const BANDS: QualityBand[] = ["good", "acceptable", "bad", "unacceptable"];

/** One row per metric: aggregates, band counts + shares, thresholds, bad ids. */
export function qualityToCsv(report: QualityReport): string {
  const header = [
    "metric", "unit", "min", "mean", "max", "count", "failed",
    ...BANDS,
    ...BANDS.map((b) => `pct_${b}`),
    "threshold_1", "threshold_2", "threshold_3",
    "bad_entity_ids",
  ].join(",");
  const lines = [header];
  for (const m of report.metrics) lines.push(qualityRow(m));
  return lines.join("\n") + "\n";
}

function qualityRow(m: MetricResult): string {
  return [
    csvField(m.label),
    csvField(m.unit ?? ""),
    String(m.min),
    String(m.mean),
    String(m.max),
    String(m.count),
    String(m.failed),
    ...BANDS.map((b) => String(m.bands[b])),
    ...BANDS.map((b) => String(m.bandPct[b])),
    ...m.thresholds.map(String),
    csvField(exportIdList(m.badEntityIds)),
  ].join(",");
}

function boxRow(field: string, s: BoxStats, smallIds: string, bigIds: string): string {
  return [
    field,
    String(s.count),
    String(s.min),
    String(s.q1),
    String(s.median),
    String(s.q3),
    String(s.max),
    String(s.mean),
    String(s.std),
    String(s.iqr),
    String(s.whiskerLo),
    String(s.whiskerHi),
    csvField(smallIds),
    csvField(bigIds),
  ].join(",");
}

/** Two rows — nodal stats, then element stats with the outlier id lists. */
export function meshSizeToCsv(result: MeshSizeResult): string {
  const header = [
    "field", "count", "min", "q1", "median", "q3", "max", "mean", "std", "iqr",
    "whisker_lo", "whisker_hi", "small_ids", "big_ids",
  ].join(",");
  return [
    header,
    boxRow("nodal", result.nodalStats, "", ""),
    boxRow(
      "element",
      result.elementStats,
      exportIdList(result.smallElementIds),
      exportIdList(result.bigElementIds)
    ),
  ].join("\n") + "\n";
}

function integralRow(
  variable: string,
  components: number,
  label: string,
  t: IntegralTotals
): string {
  return [
    csvField(variable),
    String(components),
    csvField(label),
    csvField(tup(t.total)),
    csvField(tup(t.mean)),
    csvField(tup(t.measure)),
    String(t.numCells),
    String(t.numSkipped),
  ].join(",");
}

/** One row per variable for the whole mesh, plus one row per named region. */
export function integralsToCsv(integrals: FieldIntegral[]): string {
  const lines = ["variable,components,region,total,mean,measure,cells,skipped"];
  for (const it of integrals) {
    lines.push(integralRow(it.variable, it.components, "whole mesh", it.domain));
    for (const g of it.regions) lines.push(integralRow(it.variable, it.components, g.name, g));
  }
  return lines.join("\n") + "\n";
}

// ---- flow balance ----------------------------------------------------------

const flowCell = (v: number | null | undefined): string => (v === null || v === undefined ? "" : String(v));

/** One balance as CSV: a row per section, then a `net` row. A gap is blank, never 0. */
export function flowBalanceToCsv(r: FlowBalance): string {
  const lines = [["section", "part", "area", "flux", "mass_flux", "mean_pressure", "facets", "unoriented", "internal", "flux_uncovered_area", "pressure_uncovered_area", "pressure_unit", "mean_pressure_Pa", "non_manifold"].join(",")];
  const paOf = (name: string): string => {
    const m = r.pressureConversion?.means.find((x) => x.section === name);
    return flowCell(m?.value);
  };
  for (const s of r.sections) {
    lines.push([csvField(s.name), csvField(s.part), flowCell(s.area), flowCell(s.flux), flowCell(s.massFlux), flowCell(s.meanPressure), s.facets, s.unoriented, s.internal, flowCell(s.fluxUncoveredArea), flowCell(s.pressureUncoveredArea), csvField(r.pressureUnit ?? ""), paOf(s.name), s.nonManifold ?? 0].join(","));
  }
  lines.push(["net", "", "", flowCell(r.netFlux), "", "", "", "", "", "", "", "", ""].join(","));
  lines.push(["imbalance", "", "", flowCell(r.imbalance), "", "", "", "", "", "", "", "", ""].join(","));
  if (r.pressureDrop) lines.push([csvField(`pressure_drop ${r.pressureDrop.from} -> ${r.pressureDrop.to}`), "", "", "", "", flowCell(r.pressureDrop.value), "", "", "", "", "", "", flowCell(r.pressureConversion?.drop)].join(","));
  return lines.join("\n") + "\n";
}

/** A series as CSV: one row per step with a flux column per section, net, imbalance and pressure drop. */
export function aleSeriesToCsv(series: { frames: { label: string; elements?: number; inverted?: number; minMeasureRatio?: number; minShapeRatio?: number; worstElementId?: number; error?: string }[] }): string {
  const lines = ["frame,elements,inverted,min_measure_ratio,min_shape_ratio,worst_element,error"];
  const c = (v: number | undefined): string => (v === undefined || !Number.isFinite(v) ? "" : String(v));
  for (const f of series.frames)
    lines.push([csvField(f.label), c(f.elements), c(f.inverted), c(f.minMeasureRatio), c(f.minShapeRatio), c(f.worstElementId), csvField(f.error ?? "")].join(","));
  return lines.join("\n") + "\n";
}

/** Shape history as CSV: one row per drawn frame, plus the skipped ones (roadmap item 83). */
export function shapeHistoryToCsv(series: {
  part?: string;
  iso?: { field: string; component?: number | "mag"; value: number };
  variable?: string;
  scale: number;
  frames: { label: string; frameIndex: number; time: number; segments: number }[];
  skipped: { label: string; frameIndex: number; reason: string }[];
}): string {
  const head = series.iso
    ? `mode,isovalue,field,${csvField(series.iso.field)},component,${csvField(series.iso.component === undefined ? "mag" : String(series.iso.component))},iso,${series.iso.value},variable,${csvField(series.variable ?? "")},scale,${series.scale}`
    : `mode,part,part,${csvField(series.part ?? "")},variable,${csvField(series.variable ?? "")},scale,${series.scale}`;
  const lines = [head, "frame,frame_index,time,segments,status,reason"];
  for (const f of series.frames) lines.push([csvField(f.label), String(f.frameIndex), String(f.time), String(f.segments), "drawn", ""].join(","));
  for (const f of series.skipped) lines.push([csvField(f.label), String(f.frameIndex), "", "", "skipped", csvField(f.reason)].join(","));
  return lines.join("\n") + "\n";
}

/** A series as CSV: one row per step with a flux column per section, net, imbalance and pressure drop. */
export function flowSeriesToCsv(series: FlowSeries): string {
  const first = series.rows.find((r) => r.result)?.result;
  if (!first) return "step\n";
  const head = ["step", ...first.sections.map((s) => `flux:${s.name}`), "net", "imbalance"];
  if (first.pressureDrop) head.push("pressure_drop");
  const showPa = first.pressureConversion !== undefined;
  if (showPa) head.push("pressure_drop_Pa");
  const lines = [head.map(csvField).join(",")];
  for (const row of series.rows) {
    const r = row.result;
    if (!r) {
      lines.push([csvField(row.label), ...first.sections.map(() => ""), "", "", ...(first.pressureDrop ? [""] : []), ...(showPa ? [""] : [])].join(","));
      continue;
    }
    lines.push([csvField(row.label), ...r.sections.map((s) => flowCell(s.flux)), flowCell(r.netFlux), flowCell(r.imbalance), ...(first.pressureDrop ? [flowCell(r.pressureDrop?.value)] : []), ...(showPa ? [flowCell(r.pressureConversion?.drop)] : [])].join(","));
  }
  return lines.join("\n") + "\n";
}
