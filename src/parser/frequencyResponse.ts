/**
 * Frequency-response peaks from a harmonic sweep (roadmap item 110).
 *
 * Pure module: for each frequency frame of a complex (real/imaginary) result,
 * the peak displacement amplitude (and acceleration amplitude ω²·|u|) over a
 * region, plus — when a tensor layout is supplied — the peak von Mises
 * amplitude |σ_vm| defined as sqrt(vm(re)² + vm(im)²) over the region's
 * entities (a derived display quantity, stated as such). Frequencies come
 * from the step labels via item 89's parser. Nothing here is solved: the
 * harmonic run that produced the frames is the user's.
 */

import { modeFrequencyHz } from "./modalMass";
import { pairComplexFields } from "./render/modeAnimation";
import { invariantOf, tensorFromTuple, validateTensorSpec, type TensorLayout, type TensorShear } from "./tensorInvariants";
import { subModelPartNodeIds } from "./subModelPartExtract";
import { emptyPlotRecipe, validatePlotRecipe } from "./plot/recipe";
import type { PlotRecipe } from "./plot/types";
import type { FieldData, MdpaModel } from "./types";

export interface FrequencyFrame {
  label: string;
  frameIndex: number;
  model: MdpaModel;
}

export interface FrequencyResponseOptions {
  /** Complex-pair base variable (auto-discovered from the first frame when absent). */
  variable?: string;
  /**
   * Phase field for a modal amplitude/phase series (single DISPLACEMENT
   * field whose values are signed magnitudes, phase packed per component in
   * REACTION by Kratos's modal strategy). Default: REACTION for DISPLACEMENT.
   */
  phaseVariable?: string;
  /** Stress tensor variable for von Mises peaks (requires layout; never inferred). */
  stressVariable?: string;
  layout?: TensorLayout;
  shear?: TensorShear;
  /** Region SubModelPart paths; absent = whole mesh. One row set per region. */
  regions?: string[];
  /** Known eigenfrequencies [Hz] for nearest-mode reporting. */
  eigenFrequencies?: number[];
  /**
   * Explicit sweep frequencies [Hz], one per frame in order (VTK series carry
   * step-number labels, not times, so a VTK sweep needs its axis supplied).
   * Takes precedence over label-derived frequencies.
   */
  frequencies?: number[];
}

export interface FrequencyResponseKernel {
  displacementPeak(
    re: FieldData,
    im: FieldData | undefined,
    nodeSet: Set<number> | null,
    omega: number,
    phaseField?: FieldData
  ): { disp: number; accel: number; phaseRad?: number };
}

export interface FrequencyPeakRow {
  label: string;
  frameIndex: number;
  frequencyHz?: number;
  /** Peak |u| amplitude over the region. */
  displacementPeak?: number;
  /** Peak acceleration amplitude ω²·|u| (same node). */
  accelerationPeak?: number;
  /** Peak von Mises amplitude (layout supplied only). */
  vonMisesPeak?: number;
  /** Phase [rad] of the largest displacement component at the peak node (modal series only). */
  phasePeakRad?: number;
  nearestEigenHz?: number;
}

export interface FrequencyRegionResult {
  region: string;
  rows: FrequencyPeakRow[];
  peak: FrequencyPeakRow | undefined;
  beyondHighestMode: boolean;
  notes: string[];
}

function findPair(model: MdpaModel, base: string | undefined): { re: string; im: string; base: string } | undefined {
  const names = model.fields.filter((f) => f.kind === "Nodal").map((f) => f.variable);
  const pairs = pairComplexFields(names);
  if (base) {
    const p = pairs.find((x) => x.base === base);
    return p ? { re: p.real, im: p.imag, base: p.base } : undefined;
  }
  const p = pairs[0];
  return p ? { re: p.real, im: p.imag, base: p.base } : undefined;
}

function fieldOf(model: MdpaModel, kind: FieldData["kind"], variable: string): FieldData | undefined {
  return model.fields.find((f) => f.kind === kind && f.variable === variable);
}

/**
 * The modal amplitude/phase spelling (Kratos's ModalHarmonicAnalysisStrategy
 * writes signed magnitudes into DISPLACEMENT and the per-component phase
 * angle into REACTION): used only when no real/imaginary pair exists.
 */
function findModal(
  model: MdpaModel, base: string | undefined, phaseVariable: string | undefined
): { base: string; phase: string } | undefined {
  const names = new Set(model.fields.filter((f) => f.kind === "Nodal").map((f) => f.variable));
  const baseName = base ?? (names.has("DISPLACEMENT") ? "DISPLACEMENT" : undefined);
  if (!baseName || !names.has(baseName)) return undefined;
  const phase = phaseVariable ?? (baseName === "DISPLACEMENT" ? "REACTION" : undefined);
  return phase && names.has(phase) ? { base: baseName, phase } : undefined;
}

/** Peak |u| (and its ω²-scaled acceleration) over `nodeSet` (null = all nodes). */
function displacementPeak(
  re: FieldData, im: FieldData | undefined, nodeSet: Set<number> | null, omega: number,
  phaseField?: FieldData
): { disp: number; accel: number; phaseRad?: number } {
  const w = re.components;
  const wi = im?.components ?? w;
  const imRow = new Map<number, number>();
  if (im) for (let i = 0; i < im.ids.length; i++) imRow.set(im.ids[i], i);
  const phaseRow = new Map<number, number>();
  if (phaseField) for (let i = 0; i < phaseField.ids.length; i++) phaseRow.set(phaseField.ids[i], i);
  let best = 0;
  let bestPhase: number | undefined;
  for (let i = 0; i < re.ids.length; i++) {
    if (nodeSet && !nodeSet.has(re.ids[i])) continue;
    let s = 0;
    let domComp = 0;
    let domVal = -1;
    for (let c = 0; c < w; c++) {
      const rv = re.values[i * w + c] ?? 0;
      const ivv = im ? (im.values[(imRow.get(re.ids[i]) ?? -1) * wi + c] ?? 0) : 0;
      s += rv * rv + ivv * ivv;
      if (Math.abs(rv) > domVal) { domVal = Math.abs(rv); domComp = c; }
    }
    const amp = Math.sqrt(s);
    if (amp > best) {
      best = amp;
      if (phaseField) {
        const pi = phaseRow.get(re.ids[i]) ?? -1;
        const pv = pi >= 0 ? phaseField.values[pi * phaseField.components + domComp] : undefined;
        bestPhase = pv !== undefined && Number.isFinite(pv) ? pv : undefined;
      }
    }
  }
  return { disp: best, accel: omega * omega * best, ...(bestPhase !== undefined ? { phaseRad: bestPhase } : {}) };
}

function vonMisesPeak(
  model: MdpaModel,
  stressBase: string,
  layout: TensorLayout,
  shear: TensorShear | undefined,
  entitySet: Set<number> | null
): number | undefined {
  const pair = findPair(model, stressBase);
  const reF = pair ? fieldOf(model, "Elemental", pair.re) ?? fieldOf(model, "Nodal", pair.re) : fieldOf(model, "Elemental", stressBase) ?? fieldOf(model, "Nodal", stressBase);
  const imF = pair ? fieldOf(model, "Elemental", pair.im) ?? fieldOf(model, "Nodal", pair.im) : undefined;
  if (!reF) return undefined;
  const vm = (f: FieldData): Map<number, number> => {
    const out = new Map<number, number>();
    try {
      for (let i = 0; i < f.ids.length; i++) {
        if (entitySet && !entitySet.has(f.ids[i])) continue;
        const tuple = Float64Array.from(f.values.subarray(i * f.components, (i + 1) * f.components));
        const t9 = tensorFromTuple(tuple, layout, shear ?? "tensor");
        if (!t9) continue;
        out.set(f.ids[i], invariantOf(Array.from(t9), "vonMises"));
      }
    } catch {
      return out;
    }
    return out;
  };
  const reVm = vm(reF);
  const imVm = imF ? vm(imF) : undefined;
  let best = 0;
  for (const [id, v] of reVm) {
    const iv = imVm?.get(id) ?? 0;
    best = Math.max(best, Math.hypot(v, iv));
  }
  return best;
}

/** Per-region peak tables over a harmonic sweep's frames. */
export function frequencyResponseTable(
  frames: FrequencyFrame[],
  opts: FrequencyResponseOptions = {},
  kernel?: FrequencyResponseKernel
): FrequencyRegionResult[] {
  return runFrequencyResponseTable(frames, opts, kernel);
}

/** Pure TypeScript oracle/fallback for `frequencyResponseTable`. */
export function frequencyResponseTableTs(
  frames: FrequencyFrame[],
  opts: FrequencyResponseOptions = {}
): FrequencyRegionResult[] {
  return runFrequencyResponseTable(frames, opts);
}

function runFrequencyResponseTable(
  frames: FrequencyFrame[],
  opts: FrequencyResponseOptions = {},
  kernel?: FrequencyResponseKernel
): FrequencyRegionResult[] {
  if (frames.length === 0) throw new Error("frequency response needs at least one frame.");
  const first = frames[0].model;
  const pair0 = findPair(first, opts.variable);
  // Modal amplitude/phase series (single DISPLACEMENT field + REACTION phase)
  // is the fallback spelling when no real/imaginary pair exists.
  const modal0 = pair0 ? undefined : findModal(first, opts.variable, opts.phaseVariable);
  if (!pair0 && !modal0) {
    throw new Error(
      opts.variable
        ? `No real/imaginary pair for "${opts.variable}" (rules: _REAL/_IMAG, _real/_imag, _RE/_IM, _re/_im pairs of Nodal fields), and no modal amplitude/phase pair for it either.`
        : "No real/imaginary field pair found in the first frame (rules: _REAL/_IMAG, _real/_imag, _RE/_IM, _re/_im), and no modal DISPLACEMENT+REACTION amplitude/phase pair either."
    );
  }
  if (opts.stressVariable) {
    if (!opts.layout) throw new Error("von Mises peaks need an explicit tensor layout (never inferred) — pass layout.");
    const problem = validateTensorSpec({ layout: opts.layout, invariant: "vonMises", ...(opts.shear ? { shear: opts.shear } : {}) });
    if (problem) throw new Error(problem);
  }
  const regions = opts.regions?.length ? opts.regions : [""];
  const results: FrequencyRegionResult[] = [];
  for (const region of regions) {
    const rows: FrequencyPeakRow[] = [];
    const notes: string[] = [];
    for (const fr of frames) {
      const pair = pair0 ? (findPair(fr.model, pair0.base) ?? pair0) : undefined;
      const modal = pair ? undefined : (findModal(fr.model, modal0!.base, modal0!.phase) ?? modal0);
      const re = fieldOf(fr.model, "Nodal", pair ? pair.re : modal!.base);
      if (!re) {
        notes.push(`Frame "${fr.label}": no "${pair ? pair.re : modal!.base}" field — skipped.`);
        continue;
      }
      const im = pair ? fieldOf(fr.model, "Nodal", pair.im) : undefined;
      const phaseField = modal ? fieldOf(fr.model, "Nodal", modal.phase) : undefined;
      let freq = opts.frequencies?.[fr.frameIndex];
      if (freq !== undefined && !Number.isFinite(freq)) freq = undefined;
      if (freq === undefined) freq = modeFrequencyHz(fr.label);
      if (freq === undefined && modal) {
        // Modal series label their frames by TIME, which is the angular
        // frequency omega the strategy sweeps. Integer labels are filename
        // step numbers (VTK series), not times — only a non-integer bare
        // numeric label reads as omega; supply `frequencies` for VTK series.
        const bare = Number(fr.label.trim());
        if (Number.isFinite(bare) && !Number.isInteger(bare)) freq = bare / (2 * Math.PI);
      }
      const nodeSet = region ? (subModelPartNodeIds(fr.model, region) ?? new Set<number>()) : null;
      const omega = freq !== undefined ? 2 * Math.PI * freq : 0;
      const { disp, accel, phaseRad } = kernel
        ? kernel.displacementPeak(re, im, nodeSet, omega, phaseField)
        : displacementPeak(re, im, nodeSet, omega, phaseField);
      let nearest: number | undefined;
      if (opts.eigenFrequencies?.length && freq !== undefined) {
        nearest = opts.eigenFrequencies.reduce((best, f) => (Math.abs(f - freq) < Math.abs(best - freq) ? f : best), opts.eigenFrequencies[0]);
      }
      const row: FrequencyPeakRow = {
        label: fr.label,
        frameIndex: fr.frameIndex,
        ...(freq !== undefined ? { frequencyHz: freq } : {}),
        displacementPeak: disp,
        accelerationPeak: accel,
        ...(phaseRad !== undefined ? { phasePeakRad: phaseRad } : {}),
        ...(nearest !== undefined ? { nearestEigenHz: nearest } : {}),
      };
      if (opts.stressVariable && opts.layout) {
        let entitySet: Set<number> | null = null;
        if (region) {
          const part = fr.model.subModelParts.find((p) => p.path === region);
          entitySet = new Set(part ? [...part.elementIds, ...part.conditionIds] : []);
        }
        const vm = vonMisesPeak(fr.model, opts.stressVariable, opts.layout, opts.shear, entitySet);
        if (vm !== undefined) row.vonMisesPeak = vm;
      }
      rows.push(row);
    }
    const peak = rows.reduce<FrequencyPeakRow | undefined>((best, r) => {
      if (r.displacementPeak === undefined) return best;
      return !best || r.displacementPeak > (best.displacementPeak ?? -Infinity) ? r : best;
    }, undefined);
    const freqs = rows.map((r) => r.frequencyHz).filter((f): f is number => f !== undefined);
    const beyondHighestMode =
      !!opts.eigenFrequencies?.length && freqs.length > 0 && freqs.some((f) => f > Math.max(...opts.eigenFrequencies!));
    if (beyondHighestMode) {
      notes.push(`The sweep reaches ${Math.max(...freqs).toPrecision(5)} Hz, past the highest known eigenfrequency ${Math.max(...opts.eigenFrequencies!).toPrecision(5)} Hz — response there is extrapolation of the modal basis, not resolution.`);
    }
    if (modal0) {
      notes.push(`Amplitude/phase series: "${modal0.base}" magnitudes with phase from "${modal0.phase}" (modal harmonic packing); peak displacement is the vector magnitude and phasePeakRad the phase of its largest component at the peak node. Bare numeric frame labels were read as angular frequency omega.`);
    }
    results.push({ region: region || "(whole mesh)", rows, peak, beyondHighestMode, notes });
  }
  return results;
}

/**
 * The log–log frequency-response recipe (roadmap item 110): one inline table
 * (frequency × per-region peak displacement / acceleration [/ von Mises]),
 * series per quantity. Gaps stay gaps (rows without a frequency are dropped
 * and counted in the notes).
 */
export function frequencyResponseRecipe(results: FrequencyRegionResult[]): { recipe: PlotRecipe; notes: string[] } {
  const notes: string[] = [];
  const quantities: { key: "displacementPeak" | "accelerationPeak" | "vonMisesPeak"; label: string }[] = [
    { key: "displacementPeak", label: "Peak displacement" },
    { key: "accelerationPeak", label: "Peak acceleration" },
    { key: "vonMisesPeak", label: "Peak von Mises amplitude" },
  ];
  const active = quantities.filter((q) => results.some((r) => r.rows.some((row) => row[q.key] !== undefined)));
  const columns = [
    { id: "frequency", label: "Frequency [Hz]", type: "number" as const, domain: "physicalTime" as const },
    ...results.flatMap((r) => active.map((q) => ({ id: `${q.key}:${r.region}`, label: `${q.label} · ${r.region}`, type: "number" as const }))),
  ];
  const freqs = [...new Set(results.flatMap((r) => r.rows.map((row) => row.frequencyHz).filter((f): f is number => f !== undefined)))].sort((a, b) => a - b);
  if (freqs.length === 0) throw new Error("No frame label states a frequency — the sweep cannot be plotted against frequency.");
  const rows = freqs.map((f) => {
    const row: (number | string | null)[] = [f];
    for (const r of results) {
      const match = r.rows.find((x) => x.frequencyHz === f);
      for (const q of active) row.push(match?.[q.key] ?? null);
    }
    return row;
  });
  const dropped = results.reduce((n, r) => n + r.rows.filter((x) => x.frequencyHz === undefined).length, 0);
  if (dropped > 0) notes.push(`${dropped} frame row(s) state no frequency and were dropped (never plotted at 0).`);
  const recipe = emptyPlotRecipe();
  recipe.sources.push({ id: "frequencyResponse", type: "inline", table: { columns, rows, diagnostics: [] } });
  for (const r of results) {
    for (const q of active) {
      recipe.series.push({ id: `${q.key}:${r.region}`, source: "frequencyResponse", name: `${q.label} · ${r.region}`, x: "frequency", y: `${q.key}:${r.region}` });
    }
  }
  recipe.presentation.family = "line";
  recipe.presentation.title = `Frequency response (${results.map((r) => r.region).join(", ")})`;
  recipe.presentation.xLabel = "Frequency [Hz]";
  recipe.presentation.xScale = "log";
  recipe.presentation.yScale = "log";
  return { recipe: validatePlotRecipe(recipe), notes };
}
