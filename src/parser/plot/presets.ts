/** Named plot presets: pure recipe builders over existing sources, plus a read-only threshold check. No numerics of their own, no DOM or I/O. */
import { MEMBER_COMPONENTS, MEMBER_RESULTS_HINT } from "../../sections/memberTable";
import { emptyPlotRecipe, validatePlotRecipe } from "./recipe";
import type { PlotRecipe, PlotRegionSource, PlotSource, PlotSeriesData, PlotSeriesSpec } from "./types";
import type { FieldBlockKind } from "../types";
import { TENSOR_INVARIANTS, validateTensorSpec } from "./tensorInvariants";
import type { TensorInvariant, TensorLayout, TensorShear } from "./tensorInvariants";

const COLORS = ["#4e9af1", "#f29d49", "#57bf8a", "#bb86fc", "#e56b8a"];

export interface SectionComparisonParams {
  path: string; variable: string; kind?: FieldBlockKind;
  /** SubModelPart paths compared on one chart; at least two. */
  sections: string[];
  /** Scalar mean over the section's boundary (default) or its entities. */
  operation?: "boundaryMean" | "mean";
  component?: number | "magnitude";
  /** Explicit physical times (one per frame); without them the axis is a step label, not time. */
  times?: number[]; timeUnit?: string;
  /** kg/m³; converts a field recording SI kinematic pressure (m²/s²) to Pa so the sections can be subtracted. Never inferred. */
  pressureDensity?: number;
}
export interface TableRelationshipParams {
  /** `x`/`y` are the importer's column ids (`c0`, `c1`, … in file order; see plot_table_read). */
  path: string; x: string; y: string; xLabel?: string; yLabel?: string;
  /** Supplied units per column id (`c0`, …); unknown stays unknown. */
  units?: Record<string, string>;
  family?: "line" | "scatter";
}

/** Several sections of one field over time (for example inlet and outlet pressure). Differences are not derived: read them from the curves or the exported table. */
export function sectionComparisonPreset(p: SectionComparisonParams): PlotRecipe {
  if (!Array.isArray(p.sections) || p.sections.length < 2 || new Set(p.sections).size !== p.sections.length) throw new Error("Section comparison needs at least two distinct SubModelParts.");
  const recipe = emptyPlotRecipe();
  const operation = p.operation ?? "boundaryMean";
  p.sections.forEach((section, i) => {
    const source: PlotRegionSource = { id: `section:${i}`, type: "region", path: p.path, kind: p.kind ?? "Nodal", variable: p.variable, submodelpart: section, scope: "history", operation, ...(p.component !== undefined ? { component: p.component } : {}), ...(p.pressureDensity !== undefined ? { pressureDensity: p.pressureDensity } : {}), ...(p.times ? { times: p.times } : {}), ...(p.timeUnit ? { timeUnit: p.timeUnit } : {}) };
    recipe.sources.push(source);
    const spec: PlotSeriesSpec = { id: `curve:${source.id}`, source: source.id, name: `${p.variable} · ${section}`, x: "time", y: "v0", color: COLORS[i % COLORS.length] };
    recipe.series.push(spec);
  });
  recipe.presentation.title = `${p.variable}: ${p.sections.join(" vs ")}`;
  return validatePlotRecipe(recipe);
}

/** One supplied analysis-table column against another (load–displacement, pressure–flow, …). Units are only those the table supplies. */
export function tableRelationshipPreset(p: TableRelationshipParams): PlotRecipe {
  if (!p.x || !p.y || p.x === p.y) throw new Error("Choose two different table columns.");
  const recipe = emptyPlotRecipe({ id: "table", type: "table", path: p.path, ...(p.units ? { options: { units: p.units } } : {}) });
  recipe.series.push({ id: "relation", source: "table", name: `${p.y} vs ${p.x}`, x: p.x, y: p.y, color: COLORS[0] });
  recipe.presentation.family = p.family ?? "line";
  recipe.presentation.title = `${p.y} vs ${p.x}`;
  if (p.xLabel) recipe.presentation.xLabel = p.xLabel;
  if (p.yLabel) recipe.presentation.yLabel = p.yLabel;
  return validatePlotRecipe(recipe);
}

export interface MemberForcesParams {
  /** The run's `beam-results.jsonl`. */
  path: string;
  /** N, Vy and Mz; in space also Vz, T and My. */
  component: string;
  /** Saved frame, from 1; the last one when absent. */
  frame?: number;
  /** One run of connected members, from 1; all when absent. */
  member?: number;
}
/** Shear, axial force or bending moment against the distance along each run of connected beam members. */
export function memberForcesPreset(p: MemberForcesParams): PlotRecipe {
  if (!/\.jsonl$/i.test(p.path ?? "")) throw new Error(MEMBER_RESULTS_HINT);
  if (!MEMBER_COMPONENTS.includes(p.component)) throw new Error(`Choose a component: ${MEMBER_COMPONENTS.join(", ")}.`);
  const recipe = emptyPlotRecipe({ id: "members", type: "table", path: p.path, options: { frame: p.frame ?? "last" } });
  recipe.series.push({ id: "force", source: "members", name: p.component, x: "station", y: p.component, group: "member", ...(p.member !== undefined ? { filter: { column: "member", equals: String(p.member) } } : {}), color: COLORS[0] });
  recipe.presentation.title = `${p.component} along members`;
  return validatePlotRecipe(recipe);
}

export interface VolumeTotalParams {
  path: string; variable: string;
  /** SubModelParts to total; none = the whole mesh. */
  regions?: string[];
  scope?: "current" | "history";
  times?: number[]; timeUnit?: string;
}
/** Measure-weighted total (sum of value x length/area/volume) of a scalar Elemental field per region. */
export function volumeTotalPreset(p: VolumeTotalParams): PlotRecipe {
  const scope = p.scope ?? "current";
  const regions = p.regions?.length ? p.regions : [""];
  if (new Set(regions).size !== regions.length) throw new Error("Volume total regions must be distinct.");
  const recipe = emptyPlotRecipe();
  regions.forEach((region, i) => {
    const source: PlotRegionSource = { id: `total:${i}`, type: "region", path: p.path, kind: "Elemental", variable: p.variable, ...(region ? { submodelpart: region } : {}), scope, operation: "measureIntegral", ...(scope === "history" && p.times ? { times: p.times } : {}), ...(scope === "history" && p.timeUnit ? { timeUnit: p.timeUnit } : {}) };
    recipe.sources.push(source);
    recipe.series.push({ id: `curve:${source.id}`, source: source.id, name: `${p.variable} total · ${region || "whole mesh"}`, x: scope === "history" ? "time" : "region", y: "v0", color: COLORS[i % COLORS.length] });
  });
  recipe.presentation.family = scope === "history" ? "line" : "bar";
  recipe.presentation.title = `${p.variable} measure-weighted total`;
  return validatePlotRecipe(recipe);
}

export interface TensorComponentsParams {
  path: string; variable: string; kind?: FieldBlockKind;
  /** SubModelPart whose entities (mean) or boundary (boundaryMean) are sampled. */
  submodelpart: string;
  operation?: "mean" | "boundaryMean";
  /** Component indices to plot (row-major as stored). Give these or `width`. */
  components?: number[];
  /** Field width: plots components 0..width-1. */
  width?: number;
  times?: number[]; timeUnit?: string;
}
/** One curve per supplied component of a tensor (or any vector) field over time. Components are named by index only: the file does not state a Voigt order, so no stress/strain meaning is inferred. */
export function tensorComponentsPreset(p: TensorComponentsParams): PlotRecipe {
  const comps = p.components ?? (p.width !== undefined ? Array.from({ length: p.width }, (_, i) => i) : undefined);
  if (!p.submodelpart) throw new Error("Choose the SubModelPart to sample.");
  if (!comps || comps.length < 1 || !comps.every(c => Number.isInteger(c) && c >= 0 && c < 9) || new Set(comps).size !== comps.length) throw new Error("Give distinct component indices (0-8) or a field width of 1-9.");
  const recipe = emptyPlotRecipe();
  const operation = p.operation ?? "mean";
  comps.forEach((component, i) => {
    const source: PlotRegionSource = { id: `component:${component}`, type: "region", path: p.path, kind: p.kind ?? "Nodal", variable: p.variable, submodelpart: p.submodelpart, scope: "history", operation, component, ...(p.times ? { times: p.times } : {}), ...(p.timeUnit ? { timeUnit: p.timeUnit } : {}) };
    recipe.sources.push(source);
    recipe.series.push({ id: `curve:${source.id}`, source: source.id, name: `${p.variable} [${component}] · ${p.submodelpart}`, x: "time", y: "v0", color: COLORS[i % COLORS.length] });
  });
  recipe.presentation.title = `${p.variable} components: ${p.submodelpart}`;
  return validatePlotRecipe(recipe);
}

export interface TensorInvariantsParams {
  path: string; variable: string; kind?: FieldBlockKind;
  submodelpart: string;
  operation?: "mean" | "min" | "max";
  /** REQUIRED: how the stored components map to xx, yy, zz, xy, yz, xz. Never inferred from the field name or width. */
  layout: TensorLayout;
  shear?: TensorShear;
  /** One curve per invariant. */
  invariants: TensorInvariant[];
  times?: number[]; timeUnit?: string;
}
/** Derived tensor quantities (invariants, von Mises, principal values) over time for a field whose component layout the caller supplies. */
export function tensorInvariantsPreset(p: TensorInvariantsParams): PlotRecipe {
  if (!p.submodelpart) throw new Error("Choose the SubModelPart to sample.");
  if (!Array.isArray(p.invariants) || p.invariants.length < 1 || new Set(p.invariants).size !== p.invariants.length) throw new Error(`Give at least one distinct invariant (${TENSOR_INVARIANTS.join(", ")}).`);
  const recipe = emptyPlotRecipe();
  p.invariants.forEach((invariant, i) => {
    const tensor = { layout: p.layout, invariant, ...(p.shear ? { shear: p.shear } : {}) };
    const problem = validateTensorSpec(tensor);
    if (problem) throw new Error(problem);
    const source: PlotRegionSource = { id: `tensor:${invariant}`, type: "region", path: p.path, kind: p.kind ?? "Nodal", variable: p.variable, submodelpart: p.submodelpart, scope: "history", operation: p.operation ?? "mean", tensor, ...(p.times ? { times: p.times } : {}), ...(p.timeUnit ? { timeUnit: p.timeUnit } : {}) };
    recipe.sources.push(source);
    recipe.series.push({ id: `curve:${source.id}`, source: source.id, name: `${p.variable} ${invariant} · ${p.submodelpart}`, x: "time", y: "v0", color: COLORS[i % COLORS.length] });
  });
  recipe.presentation.title = `${p.variable} invariants: ${p.submodelpart}`;
  return validatePlotRecipe(recipe);
}

export interface HeatFluxBalanceParams {
  path: string;
  /** A supplied 2/3-component Nodal heat-flux vector field. */
  variable: string;
  /** Boundary SubModelParts, one curve each; at least one. */
  sections: string[];
  orientation?: "outward" | "winding";
  thickness?: number;
  times?: number[]; timeUnit?: string;
}
/** Flux of a supplied nodal heat-flux vector through boundary SubModelParts over time. Positive is out of the domain (outward normals); no conductivity or temperature gradient is used or inferred. */
export function heatFluxBalancePreset(p: HeatFluxBalanceParams): PlotRecipe {
  if (!Array.isArray(p.sections) || p.sections.length < 1 || new Set(p.sections).size !== p.sections.length) throw new Error("Heat-flux balance needs at least one distinct boundary SubModelPart.");
  const recipe = emptyPlotRecipe();
  p.sections.forEach((section, i) => {
    const source: PlotRegionSource = { id: `flux:${i}`, type: "region", path: p.path, kind: "Nodal", variable: p.variable, submodelpart: section, scope: "history", operation: "flux", ...(p.orientation ? { orientation: p.orientation } : {}), ...(p.thickness !== undefined ? { thickness: p.thickness } : {}), ...(p.times ? { times: p.times } : {}), ...(p.timeUnit ? { timeUnit: p.timeUnit } : {}) };
    recipe.sources.push(source);
    recipe.series.push({ id: `curve:${source.id}`, source: source.id, name: `${p.variable} flux · ${section}`, x: "time", y: "v0", color: COLORS[i % COLORS.length] });
  });
  recipe.presentation.title = `${p.variable} flux: ${p.sections.join(", ")}`;
  return validatePlotRecipe(recipe);
}

export interface SectionDifference {
  from: string; to: string;
  /** x values present in both series with a value on both sides. */
  matched: number;
  /** x values in either series that could not produce a difference (unmatched or a gap on one side). */
  gaps: number;
  unit?: string;
  points: { x: number | string | null; y: number | null }[];
}
/** `from - to` at exactly matching x. Unmatched x or a gap on either side is a gap, never 0; differing units are refused. */
export function sectionDifference(from: Pick<PlotSeriesData, "id" | "points" | "yColumn">, to: Pick<PlotSeriesData, "id" | "points" | "yColumn">): SectionDifference {
  if ((from.yColumn.unit ?? "") !== (to.yColumn.unit ?? "")) throw new Error(`Cannot subtract ${to.id} from ${from.id}: units differ (${from.yColumn.unit ?? "unknown"} vs ${to.yColumn.unit ?? "unknown"}).`);
  const right = new Map<string, number | null>(); for (const pt of to.points) right.set(String(pt.x), pt.y);
  const seen = new Set<string>(), points: SectionDifference["points"] = []; let matched = 0, gaps = 0;
  for (const pt of from.points) {
    const k = String(pt.x); seen.add(k);
    const r = right.get(k);
    const ok = r !== undefined && r !== null && pt.y !== null && Number.isFinite(r) && Number.isFinite(pt.y);
    if (ok) { matched++; points.push({ x: pt.x, y: pt.y! - r! }); } else { gaps++; points.push({ x: pt.x, y: null }); }
  }
  for (const k of right.keys()) if (!seen.has(k)) gaps++;
  return { from: from.id, to: to.id, matched, gaps, ...(from.yColumn.unit ? { unit: from.yColumn.unit } : {}), points };
}

export interface ThresholdCheck {
  series: string; limit: number; direction: "above" | "below";
  /** Points that passed through the check (finite y). */
  checked: number;
  /** Points with no value: neither passes nor fails. */
  gaps: number;
  exceedances: number;
  first?: { x: number | string | null; y: number };
  /** Largest violation size (y − limit above, limit − y below); 0 when nothing violates. */
  worstMargin: number;
  worst?: { x: number | string | null; y: number };
  ok: boolean;
}
/** User-supplied limit applied to an evaluated curve. Equality is not a violation; a gap is counted, never treated as pass or fail. */
export function checkThreshold(series: Pick<PlotSeriesData, "id" | "points">, limit: number, direction: "above" | "below"): ThresholdCheck {
  if (!Number.isFinite(limit)) throw new Error("The threshold limit must be a finite number.");
  const out: ThresholdCheck = { series: series.id, limit, direction, checked: 0, gaps: 0, exceedances: 0, worstMargin: 0, ok: true };
  for (const pt of series.points) {
    if (pt.y === null || !Number.isFinite(pt.y)) { out.gaps++; continue; }
    out.checked++;
    const margin = direction === "above" ? pt.y - limit : limit - pt.y;
    if (margin > 0) {
      out.exceedances++;
      out.first ??= { x: pt.x, y: pt.y };
      if (margin > out.worstMargin) { out.worstMargin = margin; out.worst = { x: pt.x, y: pt.y }; }
    }
  }
  out.ok = out.exceedances === 0;
  return out;
}

export interface FieldDistributionParams {
  path: string; variable: string;
  /** Association of the displayed field; the mesh table row kind follows from it. */
  kind?: FieldBlockKind;
  /** Component count of the field (needed only for `magnitude`). */
  components?: number;
  component?: number | "magnitude";
  submodelpart?: string; bins?: number; timeStep?: number;
}
const FIELD_TABLE_KIND = { Nodal: "Nodes", Elemental: "Elements", Conditional: "Conditions" } as const;
/** Histogram of one displayed field over the mesh's own entities (or one SubModelPart). A row the field does not cover is a gap, excluded and counted by the histogram, never a zero. */
export function fieldDistributionPreset(p: FieldDistributionParams): PlotRecipe {
  const kind = p.kind ?? "Nodal";
  const tableKind = FIELD_TABLE_KIND[kind];
  if (!tableKind) throw new Error(`Field distribution supports Nodal, Elemental and Conditional fields, not ${kind}.`);
  if (!p.variable) throw new Error("Choose a field to plot.");
  if (p.bins !== undefined && (!Number.isInteger(p.bins) || p.bins < 1 || p.bins > 1000)) throw new Error("Histogram bins must be an integer between 1 and 1000.");
  const col = (c: number) => `field:${kind}:${encodeURIComponent(p.variable)}:${c}`;
  const width = p.components ?? 1;
  const magnitude = p.component === "magnitude" && width > 1;
  const component = typeof p.component === "number" ? p.component : 0;
  const recipe = emptyPlotRecipe({ id: "mesh", type: "mesh", path: p.path, kind: tableKind, ...(p.submodelpart ? { submodelpart: p.submodelpart } : {}), ...(p.timeStep !== undefined ? { timeStep: p.timeStep } : {}) });
  const name = `${p.variable}${magnitude ? " magnitude" : width > 1 ? `[${component}]` : ""}${p.submodelpart ? ` · ${p.submodelpart}` : ""}`;
  recipe.series.push({
    id: "distribution", source: "mesh", name, x: col(0), y: col(magnitude ? 0 : component),
    ...(magnitude ? { component: "magnitude" as const, components: Array.from({ length: width }, (_, i) => col(i)) } : {}),
    bins: p.bins ?? 20, color: COLORS[0],
  });
  recipe.presentation.family = "histogram";
  recipe.presentation.title = `${name} distribution`;
  return validatePlotRecipe(recipe);
}

export interface WorstUtilisationParams {
  path: string;
  /** Utilisation field name (default "UTILISATION"). */
  variable?: string;
  /** Field association (default "Elemental"). */
  kind?: FieldBlockKind;
  /** Distinct SubModelParts to compare; at least one. */
  regions: string[];
  timeStep?: number;
}
/** Worst (maximum) utilisation per SubModelPart as a bar chart. */
export function worstUtilisationPreset(p: WorstUtilisationParams): PlotRecipe {
  if (!Array.isArray(p.regions) || p.regions.length < 1 || new Set(p.regions).size !== p.regions.length) {
    throw new Error("Worst utilisation needs at least one distinct SubModelPart in regions.");
  }
  const variable = p.variable?.trim() || "UTILISATION";
  const kind = p.kind ?? "Elemental";
  const recipe = emptyPlotRecipe();
  p.regions.forEach((region, i) => {
    const source: PlotRegionSource = {
      id: `util:${i}`,
      type: "region",
      path: p.path,
      kind,
      variable,
      submodelpart: region,
      scope: "current",
      operation: "max",
      ...(p.timeStep !== undefined ? { timeStep: p.timeStep } : {}),
    };
    recipe.sources.push(source);
    recipe.series.push({
      id: `bar:${source.id}`,
      source: source.id,
      name: region,
      x: "region",
      y: "v0",
      color: COLORS[i % COLORS.length],
    });
  });
  recipe.presentation.family = "bar";
  recipe.presentation.title = `Worst ${variable} by SubModelPart`;
  recipe.presentation.yLabel = variable;
  return validatePlotRecipe(recipe);
}

export const PLOT_PRESETS = [
  { id: "profileComparison", label: "Line-probe profile comparison", params: ["results", "variable", "points", "samples?", "component?", "components?", "reference?", "baseline?"] },
  { id: "fieldDistribution", label: "Distribution of a displayed field", params: ["path", "variable", "kind?", "components?", "component?", "submodelpart?", "bins?", "timeStep?"] },
  { id: "sectionComparison", label: "Section comparison over time", params: ["path", "variable", "sections", "kind?", "operation?", "component?", "pressureDensity?", "times?", "timeUnit?"] },
  { id: "volumeTotal", label: "Measure-weighted total of an Elemental field", params: ["path", "variable", "regions?", "scope?", "times?", "timeUnit?"] },
  { id: "tensorComponents", label: "Components of a tensor/vector field over time", params: ["path", "variable", "submodelpart", "components?", "width?", "kind?", "operation?", "times?", "timeUnit?"] },
  { id: "tensorInvariants", label: "Tensor invariants (von Mises, principal) from a supplied layout", params: ["path", "variable", "submodelpart", "layout", "invariants", "shear?", "kind?", "operation?", "times?", "timeUnit?"] },
  { id: "heatFluxBalance", label: "Heat-flux balance through boundary sections", params: ["path", "variable", "sections", "orientation?", "thickness?", "times?", "timeUnit?"] },
  { id: "tableRelationship", label: "Table column relationship", params: ["path", "x", "y", "units?", "family?", "xLabel?", "yLabel?"] },
  { id: "worstUtilisation", label: "Worst utilisation per SubModelPart", params: ["path", "regions", "variable?", "kind?", "timeStep?"] },
  { id: "memberForces", label: "Section force along beam members", params: ["path", "component", "frame?", "member?"] },
] as const;
export type PlotPresetId = typeof PLOT_PRESETS[number]["id"];
export interface ProfileResult {
  /** Result file the line is sampled on. */
  path: string;
  timeStep?: number;
  label?: string;
  run?: PlotSource["run"];
}
export interface ProfileComparisonParams {
  results: ProfileResult[];
  variable: string;
  /** The shared polyline, at least two XYZ points. */
  points: [number, number, number][];
  samples?: number;
  component?: number | "magnitude";
  /** Value width of the field; needed for "magnitude". */
  components?: number;
  /** Experimental or reference CSV/TSV; `x` is arc length and `y` the value (importer column ids c0, c1, …). */
  reference?: { path: string; x: string; y: string; label?: string; units?: Record<string, string> };
  /** Index into `results` or "reference"; defaults to the reference when given, else the first result. */
  baseline?: number | "reference";
}

/** One line sampled on several results or time steps, optionally against a reference table, with differences (roadmap item 118). */
export function profileComparisonPreset(p: ProfileComparisonParams): PlotRecipe {
  if (!Array.isArray(p.results) || !p.results.length) throw new Error("Profile comparison needs results: a list of {path, timeStep?}.");
  if (p.results.length + (p.reference ? 1 : 0) < 2) throw new Error("Compare at least two curves: two results, or one result and a reference.");
  if (!p.variable) throw new Error("Choose a Nodal field to sample.");
  if (!Array.isArray(p.points) || p.points.length < 2) throw new Error("The line needs at least two XYZ points.");
  const width = p.components ?? 1;
  const magnitude = p.component === "magnitude" && width > 1;
  const component = typeof p.component === "number" ? p.component : 0;
  const recipe = emptyPlotRecipe();
  const names = p.results.map((r, i) => r.label ?? `${r.path.split(/[\\/]/).pop()}${r.timeStep !== undefined ? ` · step ${r.timeStep}` : ""}${p.results.length > 1 && p.results.filter(o => o.path === r.path).length > 1 && r.timeStep === undefined ? ` (${i + 1})` : ""}`);
  p.results.forEach((r, i) => {
    const id = `profile${i + 1}`;
    recipe.sources.push({ id, type: "probe", path: r.path, points: p.points, variable: p.variable, ...(p.samples !== undefined ? { samples: p.samples } : {}), ...(r.timeStep !== undefined ? { timeStep: r.timeStep } : {}), ...(r.run ? { run: r.run } : {}) });
    recipe.series.push({
      id, source: id, name: names[i], x: "distance", y: `v${magnitude ? 0 : component}`,
      ...(magnitude ? { component: "magnitude" as const, components: Array.from({ length: width }, (_, c) => `v${c}`) } : {}),
      color: COLORS[i % COLORS.length],
    });
  });
  if (p.reference) {
    recipe.sources.push({ id: "reference", type: "table", path: p.reference.path, ...(p.reference.units ? { options: { units: p.reference.units } } : {}) });
    recipe.series.push({ id: "reference", source: "reference", name: p.reference.label ?? "Reference", x: p.reference.x, y: p.reference.y, color: "#d8be55", marker: "diamond" });
  }
  const baseline = p.baseline ?? (p.reference ? "reference" : 0);
  const id = baseline === "reference" ? "reference" : `profile${baseline + 1}`;
  if (!recipe.series.some(s => s.id === id)) throw new Error(`Unknown baseline ${String(p.baseline)}.`);
  recipe.presentation.compare = { baseline: id };
  recipe.presentation.title = `${p.variable}${magnitude ? " magnitude" : width > 1 ? `[${component}]` : ""} · line profile comparison`;
  recipe.presentation.xLabel = "Arc length";
  return validatePlotRecipe(recipe);
}

export function buildPlotPreset(id: string, params: any): PlotRecipe {
  if (id === "profileComparison") return profileComparisonPreset(params);
  if (id === "sectionComparison") return sectionComparisonPreset(params);
  if (id === "fieldDistribution") return fieldDistributionPreset(params);
  if (id === "volumeTotal") return volumeTotalPreset(params);
  if (id === "tensorComponents") return tensorComponentsPreset(params);
  if (id === "heatFluxBalance") return heatFluxBalancePreset(params);
  if (id === "tensorInvariants") return tensorInvariantsPreset(params);
  if (id === "tableRelationship") return tableRelationshipPreset(params);
  if (id === "worstUtilisation") return worstUtilisationPreset(params);
  if (id === "memberForces") return memberForcesPreset(params);
  throw new Error(`Unknown plot preset ${id}; available: ${PLOT_PRESETS.map(p => p.id).join(", ")}.`);
}
