/**
 * Effective modal mass and excitation-band flags (roadmap item 89).
 *
 * A modal result answers "does anything resonate" only with how much mass each
 * mode moves. Probe (pinned sources): the eigensolver's
 * `normalize_eigenvectors_with_mass_matrix` setting scales each eigenvector so
 * φᵀMφ = 1 (`MassNormalizeEigenvectors` in `eigensolver_strategy.hpp`). With
 * that normalisation the effective modal mass per global direction is
 * Γ_d², Γ_d = Σ_nodes m_node·φ_node,d (influence-vector projection), and its
 * fraction of the total mass. Lumped nodal masses come from element measures
 * × density (per-Properties `DENSITY`, else a caller-supplied density);
 * only 3D meshes are supported (a 2D area is not a volume).
 *
 * A mode whose normalisation cannot be established — |φᵀMφ − 1| beyond the
 * lumped tolerance — gets no mass columns at all, with the reason: an
 * invented number from an arbitrarily scaled shape would be worse than none.
 *
 * Pure module: no vscode / DOM imports.
 */

import { decompositionFor } from "./cellDecomposition";
import { freeQuietly, loadMdpaWasm, wasmOrFallback, type WasmModalMassHandle } from "./mdpaWasm";
import { elementMeasures } from "./selectCells";
import type { FieldData, MdpaModel } from "./types";
import type { SeriesStep } from "./fieldSeries";

export interface ModeFrameInput {
  label: string;
  frameIndex: number;
  field: FieldData;
}

export interface ModalMassOptions {
  /** Density when the mesh properties carry none (kg/m³ in mesh units). */
  density?: number;
  /** Excitation band [lo, hi] in Hz; modes inside ± margin are flagged. */
  band?: [number, number];
  /** Band widening fraction (default 0.1). */
  bandMargin?: number;
  /** Cumulative-fraction rule of thumb (default 0.9). */
  threshold?: number;
  /** Directions the 90%-style warning applies to (default x, y, z). */
  loadedDirections?: readonly ("x" | "y" | "z")[];
  /** |φᵀMφ − 1| within this relative band counts as mass-normalised (lumped tolerance, default 0.25). */
  normalisationTolerance?: number;
}

export interface ModeMassRow {
  label: string;
  frameIndex: number;
  frequencyHz?: number;
  /** φᵀMφ as lumped (the normalisation evidence). */
  modalMassNorm?: number;
  normalised: boolean;
  /** Effective modal mass per global direction; absent entries when unnormalised. */
  effectiveMass?: [number, number, number];
  fraction?: [number, number, number];
  cumulative?: [number, number, number];
  inBand: boolean;
  reason?: string;
}

export interface ModalMassResult {
  totalMass?: number;
  densitySource: string;
  modes: ModeMassRow[];
  warnings: string[];
  cancelled: boolean;
}

const FREQ_RE = /(freq(?:uency)?|f|eigen[ _]?(?:value|freq(?:uency)?)|omega)\s*[=:]\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*([A-Za-z]*)/i;
const KRATOS_EIGENFREQ_RE = /EigenFrequency_\[Hz\]_([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/i;

/** Frequency in Hz from a step label: EIGENVALUE is λ (f = √λ/2π), omega is ω, f/freq is Hz. */
export function modeFrequencyHz(label: string | undefined): number | undefined {
  if (!label) return undefined;
  const k = KRATOS_EIGENFREQ_RE.exec(label);
  if (k) {
    const hz = Number(k[1]);
    return Number.isFinite(hz) ? hz : undefined;
  }
  const m = FREQ_RE.exec(label);
  if (!m) return undefined;
  const word = m[1].toLowerCase();
  const v = Number(m[2]);
  if (!Number.isFinite(v)) return undefined;
  if (word.startsWith("eigenvalue") || word === "eigenvalue") return v >= 0 ? Math.sqrt(v) / (2 * Math.PI) : undefined;
  if (word === "omega") return v / (2 * Math.PI);
  return v;
}

function densityLookup(model: MdpaModel, densityOverride?: number) {
  return (propertyId: number | undefined): number | undefined => {
    if (propertyId === undefined) return densityOverride;
    const set = (model.properties ?? []).find((p) => p.id === propertyId);
    const v = set?.variables.DENSITY;
    if (v?.kind === "number" && v.value > 0) return v.value;
    return densityOverride;
  };
}

/** Lumped nodal masses (nodeId → mass) from element measures × per-element density. */
export function lumpedNodalMassesTs(
  model: MdpaModel,
  densityOverride?: number
): { masses: Map<number, number>; total: number; source: string } {
  const { measure, dimension } = elementMeasures(model);
  if (dimension !== 3) {
    throw new Error(
      `Effective modal mass needs a 3D mesh (element measures are ${dimension === 2 ? "areas" : dimension === 1 ? "lengths" : "nothing"} here, not volumes).`
    );
  }
  const densityOf = densityLookup(model, densityOverride);
  const masses = new Map<number, number>();
  let total = 0;
  let fromProps = false;
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    for (let i = 0; i < block.count; i++) {
      const vol = measure.get(block.entityIds[i]) ?? 0;
      if (!(vol > 0)) continue;
      const density = densityOf(block.propertyIds?.[i]);
      if (density === undefined) {
        throw new Error(
          `No density for element ${block.entityIds[i]} (block "${block.name}" Properties ${block.propertyIds?.[i] ?? "?"}) and none supplied — modal mass needs one.`
        );
      }
      if (block.propertyIds?.[i] !== undefined && densityOverride === undefined) fromProps = true;
      const m = (vol * density) / block.stride;
      total += vol * density;
      for (let k = 0; k < block.stride; k++) {
        const id = block.connectivity[i * block.stride + k];
        masses.set(id, (masses.get(id) ?? 0) + m);
      }
    }
  }
  if (!(total > 0)) throw new Error("The mesh carries no measurable volume, so no mass can be established.");
  return { masses, total, source: fromProps ? "Properties DENSITY" : "supplied density" };
}

function prepareWasm(model: MdpaModel, density?: number, recordOrder = false) {
  const Ctor = loadMdpaWasm()?.WasmModalMass;
  if (!Ctor) return undefined;
  const blocks = model.blocks.filter(b => b.kind === "Elements");
  const handle = new Ctor(model.nodeIds, model.coords, blocks.reduce((n, b) => n + b.count, 0), recordOrder);
  let ready = false;
  try {
    const densityOf = densityLookup(model, density);
    for (const b of blocks) {
      const { corners, tets } = decompositionFor(b.vtkCellType);
      if (!tets) continue;
      const densities = new Float64Array(b.count);
      for (let i = 0; i < b.count; i++) densities[i] = densityOf(b.propertyIds?.[i]) ?? NaN;
      if (!handle.block(b.entityIds, b.connectivity, b.stride, corners, Uint32Array.from(tets.flat()), densities)) return undefined;
    }
    const total = handle.finish();
    if (!(total > 0)) return undefined;
    ready = true;
    return { handle, total, source: density === undefined ? "Properties DENSITY" : "supplied density" };
  } finally {
    if (!ready) freeQuietly(handle);
  }
}

export function lumpedNodalMasses(model: MdpaModel, density?: number) {
  const fallback = () => lumpedNodalMassesTs(model, density);
  return wasmOrFallback(() => {
    const prepared = prepareWasm(model, density, true);
    if (!prepared) return fallback();
    const { handle, total, source } = prepared;
    try {
      const entries = handle.entries();
      const masses = new Map<number, number>();
      for (let i = 0; i < entries.length; i += 2) masses.set(entries[i], entries[i + 1]);
      return { masses, total, source };
    } finally { freeQuietly(handle); }
  }, fallback);
}

function projectTs(masses: Map<number, number>, f: FieldData) {
  const w = f.components;
  let q = 0;
  const gamma: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < f.ids.length; i++) {
    const m = masses.get(f.ids[i]) ?? 0;
    if (m === 0) continue;
    const phi = [f.values[i * w] ?? 0, w > 1 ? f.values[i * w + 1] : 0, w > 2 ? f.values[i * w + 2] : 0];
    q += m * (phi[0] * phi[0] + phi[1] * phi[1] + phi[2] * phi[2]);
    gamma[0] += m * phi[0];
    gamma[1] += m * phi[1];
    gamma[2] += m * phi[2];
  }
  return [q, ...gamma];
}

// Keep one mass vector and reduce each mode before loading the next frame.
function accumulator(model: MdpaModel, opts: ModalMassOptions, accelerate: boolean) {
  const prepared = accelerate ? wasmOrFallback(() => prepareWasm(model, opts.density), () => undefined) : undefined;
  let handle: WasmModalMassHandle | undefined = prepared?.handle;
  let fallback: ReturnType<typeof lumpedNodalMasses> | undefined;
  const reference = () => fallback ??= lumpedNodalMassesTs(model, opts.density);
  const { total, source } = prepared ?? reference();
  const close = () => { freeQuietly(handle); handle = undefined; };
  function project(field: FieldData) {
    if (handle) {
      const active = handle;
      const values = wasmOrFallback(() => active.project(field.ids, field.values, field.components), () => undefined);
      if (values?.length === 4) return values;
      close();
    }
    return projectTs(reference().masses, field);
  }
  const tol = opts.normalisationTolerance ?? 0.25;
  const threshold = opts.threshold ?? 0.9;
  const margin = opts.bandMargin ?? 0.1;
  const loaded = opts.loadedDirections ?? (["x", "y", "z"] as const);
  const rows: ModeMassRow[] = [];
  function row(mode: ModeFrameInput): ModeMassRow {
    const [q, x, y, z] = project(mode.field);
    const gamma = [x, y, z];
    const frequencyHz = modeFrequencyHz(mode.label);
    const inBand =
      opts.band !== undefined && frequencyHz !== undefined
        ? frequencyHz >= opts.band[0] * (1 - margin) && frequencyHz <= opts.band[1] * (1 + margin)
        : false;
    if (!(q > 0) || Math.abs(q - 1) > tol * Math.max(1, q)) {
      return {
        label: mode.label,
        frameIndex: mode.frameIndex,
        ...(frequencyHz !== undefined ? { frequencyHz } : {}),
        modalMassNorm: q,
        normalised: false,
        inBand,
        reason: `modal mass φᵀMφ = ${q.toPrecision(4)} is not 1 (lumped tolerance ±${(tol * 100).toFixed(0)}%): the eigenvectors were not mass-normalised, so no effective mass is reported. Re-run with "normalize_eigenvectors_with_mass_matrix" on.`,
      };
    }
    const eff: [number, number, number] = [gamma[0] * gamma[0], gamma[1] * gamma[1], gamma[2] * gamma[2]];
    return {
      label: mode.label,
      frameIndex: mode.frameIndex,
      ...(frequencyHz !== undefined ? { frequencyHz } : {}),
      modalMassNorm: q,
      normalised: true,
      effectiveMass: eff,
      fraction: [eff[0] / total, eff[1] / total, eff[2] / total],
      inBand,
    };
  }
  return {
    add(mode: ModeFrameInput) { rows.push(row(mode)); },
    finish: () => summarize(rows, total, source, loaded, threshold),
    close,
  };
}

function summarize(rows: ModeMassRow[], total: number, source: string, loaded: readonly ("x" | "y" | "z")[], threshold: number) {
  const cumulative: [number, number, number] = [0, 0, 0];
  for (const r of rows) {
    if (r.fraction) {
      cumulative[0] += r.fraction[0];
      cumulative[1] += r.fraction[1];
      cumulative[2] += r.fraction[2];
      r.cumulative = [...cumulative] as [number, number, number];
    }
  }
  const warnings: string[] = [];
  const dirName = ["x", "y", "z"] as const;
  for (const d of loaded) {
    const idx = dirName.indexOf(d);
    if (cumulative[idx] < threshold) {
      warnings.push(
        `Cumulative effective mass in ${d.toUpperCase()} reaches ${(cumulative[idx] * 100).toFixed(1)}% after ${rows.length} mode(s), below the ${(threshold * 100).toFixed(0)}% rule of thumb — excitation in ${d.toUpperCase()} may need more modes.`
      );
    }
  }
  return { totalMass: total, densitySource: source, rows, warnings };
}

function evaluate(model: MdpaModel, modes: ModeFrameInput[], opts: ModalMassOptions, accelerate: boolean) {
  const scan = accumulator(model, opts, accelerate);
  try {
    for (const mode of modes) scan.add(mode);
    return scan.finish();
  } finally { scan.close(); }
}

export function modalMassTableTs(model: MdpaModel, modes: ModeFrameInput[], opts: ModalMassOptions = {}) {
  return evaluate(model, modes, opts, false);
}

export function modalMassTable(model: MdpaModel, modes: ModeFrameInput[], opts: ModalMassOptions = {}) {
  return evaluate(model, modes, opts, true);
}

export interface ModalMassSpec {
  /** Mode-shape Nodal vector field; auto-discovered when absent. */
  variable?: string;
  density?: number;
  band?: [number, number];
  bandMargin?: number;
  threshold?: number;
  loadedDirections?: readonly ("x" | "y" | "z")[];
}

export interface ModalMassScanOptions {
  signal?: AbortSignal;
  onProgress?(done: number, total: number, label: string): void;
}

function pickModeField(model: MdpaModel, variable: string | undefined): FieldData | undefined {
  const named = variable
    ? model.fields.find((f) => f.kind === "Nodal" && f.variable === variable && f.components >= 2)
    : undefined;
  if (variable) return named;
  const vectors = model.fields.filter((f) => f.kind === "Nodal" && f.components >= 2);
  return vectors.find((f) => /DISPLACEMENT|MODE|EIGEN/i.test(f.variable)) ?? vectors[0];
}

/** Series runner for the scan worker / MCP: one mode shape per step. */
export async function collectModalMass(
  steps: SeriesStep[],
  spec: ModalMassSpec,
  opts: ModalMassScanOptions = {}
): Promise<ModalMassResult & { variable?: string }> {
  if (steps.length === 0) throw new Error("No frames to evaluate as modes.");
  let scan: ReturnType<typeof accumulator> | undefined;
  try {
    let variable: string | undefined;
    for (let i = 0; i < steps.length; i++) {
      if (opts.signal?.aborted) {
        return { densitySource: "", modes: [], warnings: [], cancelled: true, ...(variable ? { variable } : {}) };
      }
      const st = steps[i];
      opts.onProgress?.(i, steps.length, st.label);
      const model = await st.load(opts.signal);
      const field = pickModeField(model, spec.variable);
      if (!field) {
        throw new Error(
          spec.variable
            ? `Frame "${st.label}" has no Nodal vector field "${spec.variable}".`
            : `Frame "${st.label}" carries no Nodal vector field to read as a mode shape.`
        );
      }
      variable = field.variable;
      scan ??= accumulator(model, spec, true);
      scan.add({ label: st.label, frameIndex: st.frameIndex, field });
    }
    const table = scan!.finish();
    return {
      totalMass: table.totalMass,
      densitySource: table.densitySource,
      modes: table.rows,
      warnings: table.warnings,
      cancelled: false,
      ...(variable ? { variable } : {}),
    };
  } finally { scan?.close(); }
}
