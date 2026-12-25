/**
 * Load-case combination and envelopes across results (roadmap item 54).
 *
 * Pure module (no vscode/fs/DOM) — runs in Node, workers, and the webview.
 * Evaluates linear combinations `sum(factor_i * field_i)` and envelopes
 * (`max` / `min` / `absMax` + `<FIELD>_GOVERNING` 1-based case index) over
 * results that share the exact same mesh geometry (verified by hash).
 */

import { invariantOf, isSymmetricTensorField, tensorFromTuple, defaultTensorLayout } from "./tensorInvariants";
import { FieldBlockKind, FieldData, MdpaModel } from "./types";

export interface CombinationTerm {
  path: string;
  frame?: number;
  factor: number;
  label?: string;
}

export interface LoadCombinationDef {
  name: string;
  terms: CombinationTerm[];
  fields?: string[];
}

export type EnvelopeMode = "max" | "min" | "absMax";

export interface EnvelopeSource {
  path?: string;
  combination?: string;
  frame?: number;
  label?: string;
}

export interface EnvelopeDef {
  name: string;
  sources: EnvelopeSource[];
  mode: EnvelopeMode;
  fields?: string[];
}

export interface LoadedLoadCase {
  label: string;
  path: string;
  model: MdpaModel;
  meshHash: string;
  analysisType?: string;
  isNonlinear?: boolean;
}

export interface LoadCaseHashInfo {
  label: string;
  path: string;
  hash: string;
}

export interface CombineResult {
  name: string;
  fields: FieldData[];
  baseHash: string;
  sources: LoadCaseHashInfo[];
  linearityWarnings: string[];
  gaps: number;
  summary: string;
  /** Each term's own values of the summed fields, kept for the panel's factor sliders. */
  termFields?: FieldData[][];
}

export interface EnvelopeResult {
  name: string;
  mode: EnvelopeMode;
  fields: FieldData[];
  governingFields: FieldData[];
  baseHash: string;
  sources: LoadCaseHashInfo[];
  linearityWarnings: string[];
  gaps: number;
  summary: string;
}

export interface GeometryHashKernel {
  geometryHash(nodeCount: number, nodeIds: Int32Array, coords: Float32Array): string;
}

export interface CombineKernelSource {
  ids: Int32Array;
  values: Float64Array;
  factor: number;
}

export interface EnvelopeKernelSource {
  ids: Int32Array;
  values: Float64Array;
}

export interface LoadCaseCombineKernel extends GeometryHashKernel {
  combineTarget(
    refIds: Int32Array,
    components: number,
    sources: readonly CombineKernelSource[]
  ): { values: Float64Array; gaps: number };
  envelopeTarget(
    refIds: Int32Array,
    components: number,
    mode: EnvelopeMode,
    sources: readonly EnvelopeKernelSource[]
  ): { values: Float64Array; governing: Float64Array; gaps: number };
}

/**
 * Computes a deterministic 64-bit FNV-1a hex hash of the mesh's node count,
 * sorted/ordered node IDs, and node coordinates.
 */
export function computeMeshGeometryHash(
  model: MdpaModel,
  kernel?: GeometryHashKernel
): string {
  if (!kernel) return computeMeshGeometryHashTs(model);
  return kernel.geometryHash(model.nodeCount, model.nodeIds, model.coords);
}

/**
 * Pure TypeScript oracle/fallback for `computeMeshGeometryHash`.
 */
export function computeMeshGeometryHashTs(model: MdpaModel): string {
  let h1 = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  const mixByte = (b: number) => {
    h1 ^= BigInt(b & 0xff);
    h1 = (h1 * prime) & mask;
  };
  const mixInt = (n: number) => {
    mixByte(n & 0xff);
    mixByte((n >>> 8) & 0xff);
    mixByte((n >>> 16) & 0xff);
    mixByte((n >>> 24) & 0xff);
  };
  const buf = new ArrayBuffer(8);
  const f64 = new Float64Array(buf);
  const u8 = new Uint8Array(buf);
  const mixF64 = (v: number) => {
    f64[0] = v === 0 ? 0 : v; // normalize -0 to +0
    for (let i = 0; i < 8; i++) mixByte(u8[i]);
  };

  const n = model.nodeCount;
  mixInt(n);
  for (let i = 0; i < n; i++) {
    mixInt(model.nodeIds[i]);
    mixF64(model.coords[i * 3]);
    mixF64(model.coords[i * 3 + 1]);
    mixF64(model.coords[i * 3 + 2]);
  }
  return h1.toString(16).padStart(16, "0");
}

/**
 * Inspects a parsed `ProjectParameters.json` object for `solver_settings.analysis_type`
 * and flags nonlinear analyses so the viewer/MCP can warn that superposition holds
 * for linear analyses only.
 */
export function detectNonlinearAnalysisType(projectParams: unknown): {
  analysisType?: string;
  isNonlinear: boolean;
} {
  if (!projectParams || typeof projectParams !== "object") {
    return { isNonlinear: false };
  }
  const obj = projectParams as Record<string, unknown>;
  const solver = (obj.solver_settings && typeof obj.solver_settings === "object"
    ? obj.solver_settings
    : undefined) as Record<string, unknown> | undefined;
  const raw = solver?.analysis_type ?? obj.analysis_type;
  if (typeof raw !== "string" || !raw.trim()) {
    return { isNonlinear: false };
  }
  const analysisType = raw.trim();
  const isNonlinear = /non[-_]?linear|arc[-_]?length/i.test(analysisType);
  return { analysisType, isNonlinear };
}

function collectLinearityWarnings(cases: readonly LoadedLoadCase[]): string[] {
  const warnings: string[] = [];
  for (const c of cases) {
    if (c.isNonlinear) {
      warnings.push(
        `${c.label}: analysis_type is "${c.analysisType ?? "non_linear"}" — superposition holds for linear analyses only.`
      );
    }
  }
  return warnings;
}

function verifyMatchingMeshes(baseHash: string, baseLabel: string, cases: readonly LoadedLoadCase[]): void {
  for (const c of cases) {
    if (c.meshHash !== baseHash) {
      throw new Error(
        `Mesh mismatch for "${c.label}" (${c.path}): mesh hash ${c.meshHash} differs from "${baseLabel}" hash ${baseHash}.`
      );
    }
  }
}

function buildIdIndexMap(ids: Int32Array): Map<number, number> {
  const map = new Map<number, number>();
  for (let i = 0; i < ids.length; i++) map.set(ids[i], i);
  return map;
}

function fieldKey(kind: FieldBlockKind, variable: string): string {
  return `${kind}:${variable}`;
}

function selectCommonFields(
  cases: readonly LoadedLoadCase[],
  requestedFields?: readonly string[]
): Array<{ kind: FieldBlockKind; variable: string; components: number }> {
  if (cases.length === 0) return [];
  const first = cases[0].model.fields;
  const reqSet = requestedFields && requestedFields.length > 0 ? new Set(requestedFields) : undefined;
  const out: Array<{ kind: FieldBlockKind; variable: string; components: number }> = [];
  const seen = new Set<string>();

  for (const f of first) {
    if (reqSet && !reqSet.has(f.variable)) continue;
    const key = fieldKey(f.kind, f.variable);
    if (seen.has(key)) continue;
    const allHave = cases.every((c) =>
      c.model.fields.some((cf) => cf.kind === f.kind && cf.variable === f.variable && cf.components === f.components)
    );
    if (allHave) {
      seen.add(key);
      out.push({ kind: f.kind, variable: f.variable, components: f.components });
    }
  }
  if (reqSet) {
    for (const name of reqSet) {
      if (!out.some((o) => o.variable === name)) {
        throw new Error(`Requested field "${name}" is not present with matching kind/components in all load cases.`);
      }
    }
  }
  return out;
}

/** Quantities that are not linear in the load, so adding them up gives a wrong value. */
export function isDerivedStressQuantity(variable: string): boolean {
  return /von_?mises|tresca|principal|max_?shear/i.test(variable);
}

/**
 * Replaces summed von Mises values with ones worked out from the summed stress
 * tensor. A derived quantity with no tensor to work from is dropped.
 */
export function rederiveStressQuantities(fields: readonly FieldData[]): { fields: FieldData[]; dropped: string[] } {
  const out: FieldData[] = [];
  const dropped: string[] = [];
  const tensors = fields.filter(
    (f) => /stress/i.test(f.variable) && !isDerivedStressQuantity(f.variable) && (f.components === 6 || f.components === 9) && isSymmetricTensorField(f)
  );
  for (const f of fields) {
    if (!isDerivedStressQuantity(f.variable)) {
      out.push(f);
      continue;
    }
    const sameEntities = tensors.filter((t) => t.kind === f.kind);
    const tensor = sameEntities.find((t) => /cauchy/i.test(t.variable)) ?? sameEntities[0];
    const index = tensor && buildIdIndexMap(tensor.ids);
    if (!index || f.components !== 1 || !/von_?mises/i.test(f.variable) || /strain/i.test(f.variable) || !f.ids.every((id) => index.has(id))) {
      dropped.push(f.variable);
      continue;
    }
    const layout = defaultTensorLayout(tensor.components)!;
    const values = new Float64Array(f.ids.length);
    for (let i = 0; i < f.ids.length; i++) {
      const at = index.get(f.ids[i])! * tensor.components;
      const t = tensorFromTuple(tensor.values.subarray(at, at + tensor.components), layout);
      values[i] = t ? invariantOf(t, "vonMises") : Number.NaN;
    }
    out.push({ ...f, values });
  }
  return { fields: out, dropped };
}

function withDerivedStress(result: CombineResult): CombineResult {
  const { fields, dropped } = rederiveStressQuantities(result.fields);
  const summary = result.summary.replace(/\(\d+ field\(s\)\)$/, `(${fields.length} field(s))`);
  return {
    ...result,
    fields,
    summary: dropped.length ? `${summary}. Left out, because adding them gives wrong values: ${dropped.join(", ")}` : summary,
  };
}

/**
 * Prepares a combination for repeated evaluation with changing factors: the
 * term arrays are lined up once, then each call is a plain weighted sum.
 */
export function prepareLiveCombine(
  combined: readonly FieldData[],
  termFields: readonly (readonly FieldData[])[]
): (factors: readonly number[]) => FieldData[] {
  const prepared = combined.map((field) => {
    if (isDerivedStressQuantity(field.variable)) return { field, terms: undefined };
    const terms = termFields.map((fields) => {
      const source = fields.find((s) => s.kind === field.kind && s.variable === field.variable && s.components === field.components);
      const aligned = new Float64Array(field.ids.length * field.components).fill(Number.NaN);
      if (!source) return aligned;
      const index = buildIdIndexMap(source.ids);
      for (let i = 0; i < field.ids.length; i++) {
        const at = index.get(field.ids[i]);
        if (at === undefined) continue;
        for (let c = 0; c < field.components; c++) {
          const v = source.values[at * field.components + c];
          if (Number.isFinite(v)) aligned[i * field.components + c] = v;
        }
      }
      return aligned;
    });
    return { field, terms };
  });
  return (factors) =>
    rederiveStressQuantities(
      prepared.map(({ field, terms }) => {
        if (!terms) return field;
        const values = new Float64Array(field.values.length);
        terms.forEach((term, t) => {
          const factor = factors[t] ?? 0;
          for (let k = 0; k < values.length; k++) values[k] += factor * term[k];
        });
        return { ...field, values };
      })
    ).fields;
}

/**
 * Evaluates a linear combination `sum(factor_i * field_i)` across loaded cases
 * sharing the exact same mesh.
 */
export function combineLoadCases(
  baseModel: MdpaModel,
  loadedTerms: readonly { term: CombinationTerm; caseData: LoadedLoadCase }[],
  def: LoadCombinationDef,
  kernel?: LoadCaseCombineKernel
): CombineResult {
  if (!kernel) return combineLoadCasesTs(baseModel, loadedTerms, def);
  if (loadedTerms.length === 0) {
    throw new Error(`Combination "${def.name}" must have at least one term.`);
  }
  const baseHash = computeMeshGeometryHash(baseModel, kernel);
  const cases = loadedTerms.map((t) => t.caseData);
  verifyMatchingMeshes(baseHash, cases[0].label, cases);

  const linearityWarnings = collectLinearityWarnings(cases);
  const targets = selectCommonFields(cases, def.fields);
  const fields: FieldData[] = [];
  let totalGaps = 0;

  for (const target of targets) {
    const refField = cases[0].model.fields.find(
      (f) => f.kind === target.kind && f.variable === target.variable && f.components === target.components
    )!;
    const ids = new Int32Array(refField.ids);
    const comp = target.components;
    const sources: CombineKernelSource[] = loadedTerms.map(({ term, caseData }) => {
      const f = caseData.model.fields.find(
        (cf) => cf.kind === target.kind && cf.variable === target.variable && cf.components === comp
      )!;
      return { ids: f.ids, values: f.values, factor: term.factor };
    });
    const out = kernel.combineTarget(ids, comp, sources);
    totalGaps += out.gaps;
    fields.push({
      kind: target.kind,
      variable: target.variable,
      components: comp,
      ids,
      values: out.values,
    });
  }

  const sources: LoadCaseHashInfo[] = cases.map((c) => ({
    label: c.label,
    path: c.path,
    hash: c.meshHash,
  }));

  const termDesc = loadedTerms.map((t) => `${t.term.factor}×${t.caseData.label}`).join(" + ");
  const summary = `${def.name}: ${termDesc} (${fields.length} field(s))`;

  return withDerivedStress({
    name: def.name,
    fields,
    baseHash,
    sources,
    linearityWarnings,
    gaps: totalGaps,
    summary,
  });
}

export function combineLoadCasesTs(
  baseModel: MdpaModel,
  loadedTerms: readonly { term: CombinationTerm; caseData: LoadedLoadCase }[],
  def: LoadCombinationDef
): CombineResult {
  if (loadedTerms.length === 0) {
    throw new Error(`Combination "${def.name}" must have at least one term.`);
  }
  const baseHash = computeMeshGeometryHashTs(baseModel);
  const cases = loadedTerms.map((t) => t.caseData);
  verifyMatchingMeshes(baseHash, cases[0].label, cases);

  const linearityWarnings = collectLinearityWarnings(cases);
  const targets = selectCommonFields(cases, def.fields);
  const fields: FieldData[] = [];
  let totalGaps = 0;

  for (const target of targets) {
    const refField = cases[0].model.fields.find(
      (f) => f.kind === target.kind && f.variable === target.variable && f.components === target.components
    )!;
    const ids = new Int32Array(refField.ids);
    const comp = target.components;
    const values = new Float64Array(ids.length * comp);

    const termMaps = loadedTerms.map(({ term, caseData }) => {
      const f = caseData.model.fields.find(
        (cf) => cf.kind === target.kind && cf.variable === target.variable && cf.components === comp
      )!;
      return { factor: term.factor, field: f, idxById: buildIdIndexMap(f.ids) };
    });

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      for (let c = 0; c < comp; c++) {
        let sum = 0;
        let hasGap = false;
        for (const tm of termMaps) {
          const idx = tm.idxById.get(id);
          if (idx === undefined) {
            hasGap = true;
            break;
          }
          const v = tm.field.values[idx * comp + c];
          if (!Number.isFinite(v)) {
            hasGap = true;
            break;
          }
          sum += tm.factor * v;
        }
        if (hasGap) {
          values[i * comp + c] = Number.NaN;
          totalGaps++;
        } else {
          values[i * comp + c] = sum;
        }
      }
    }

    fields.push({
      kind: target.kind,
      variable: target.variable,
      components: comp,
      ids,
      values,
    });
  }

  const sources: LoadCaseHashInfo[] = cases.map((c) => ({
    label: c.label,
    path: c.path,
    hash: c.meshHash,
  }));

  const termDesc = loadedTerms.map((t) => `${t.term.factor}×${t.caseData.label}`).join(" + ");
  const summary = `${def.name}: ${termDesc} (${fields.length} field(s))`;

  return withDerivedStress({
    name: def.name,
    fields,
    baseHash,
    sources,
    linearityWarnings,
    gaps: totalGaps,
    summary,
  });
}

/**
 * Evaluates a per-entity envelope (`max`, `min`, or `absMax`) across loaded
 * cases or pre-evaluated combinations, returning both the envelope fields and
 * `<FIELD>_GOVERNING` (1-based source index) fields.
 */
export function computeLoadEnvelope(
  baseModel: MdpaModel,
  loadedSources: readonly LoadedLoadCase[],
  def: EnvelopeDef,
  kernel?: LoadCaseCombineKernel
): EnvelopeResult {
  if (!kernel) return computeLoadEnvelopeTs(baseModel, loadedSources, def);
  if (loadedSources.length === 0) {
    throw new Error(`Envelope "${def.name}" must have at least one source.`);
  }
  const baseHash = computeMeshGeometryHash(baseModel, kernel);
  verifyMatchingMeshes(baseHash, loadedSources[0].label, loadedSources);

  const linearityWarnings = collectLinearityWarnings(loadedSources);
  const targets = selectCommonFields(loadedSources, def.fields);
  const fields: FieldData[] = [];
  const governingFields: FieldData[] = [];
  let totalGaps = 0;

  for (const target of targets) {
    const refField = loadedSources[0].model.fields.find(
      (f) => f.kind === target.kind && f.variable === target.variable && f.components === target.components
    )!;
    const ids = new Int32Array(refField.ids);
    const comp = target.components;
    const sources: EnvelopeKernelSource[] = loadedSources.map((src) => {
      const f = src.model.fields.find(
        (cf) => cf.kind === target.kind && cf.variable === target.variable && cf.components === comp
      )!;
      return { ids: f.ids, values: f.values };
    });
    const out = kernel.envelopeTarget(ids, comp, def.mode, sources);
    totalGaps += out.gaps;
    fields.push({
      kind: target.kind,
      variable: target.variable,
      components: comp,
      ids,
      values: out.values,
    });
    governingFields.push({
      kind: target.kind,
      variable: `${target.variable}_GOVERNING`,
      components: 1,
      ids: new Int32Array(ids),
      values: out.governing,
    });
  }

  const sources: LoadCaseHashInfo[] = loadedSources.map((c) => ({
    label: c.label,
    path: c.path,
    hash: c.meshHash,
  }));

  const summary = `${def.name} (${def.mode}): ${loadedSources.length} source(s), ${fields.length} field(s)`;

  return {
    name: def.name,
    mode: def.mode,
    fields,
    governingFields,
    baseHash,
    sources,
    linearityWarnings,
    gaps: totalGaps,
    summary,
  };
}

export function computeLoadEnvelopeTs(
  baseModel: MdpaModel,
  loadedSources: readonly LoadedLoadCase[],
  def: EnvelopeDef
): EnvelopeResult {
  if (loadedSources.length === 0) {
    throw new Error(`Envelope "${def.name}" must have at least one source.`);
  }
  const baseHash = computeMeshGeometryHashTs(baseModel);
  verifyMatchingMeshes(baseHash, loadedSources[0].label, loadedSources);

  const linearityWarnings = collectLinearityWarnings(loadedSources);
  const targets = selectCommonFields(loadedSources, def.fields);
  const fields: FieldData[] = [];
  const governingFields: FieldData[] = [];
  let totalGaps = 0;

  for (const target of targets) {
    const refField = loadedSources[0].model.fields.find(
      (f) => f.kind === target.kind && f.variable === target.variable && f.components === target.components
    )!;
    const ids = new Int32Array(refField.ids);
    const comp = target.components;
    const values = new Float64Array(ids.length * comp);
    const govValues = new Float64Array(ids.length);

    const srcMaps = loadedSources.map((src) => {
      const f = src.model.fields.find(
        (cf) => cf.kind === target.kind && cf.variable === target.variable && cf.components === comp
      )!;
      return { field: f, idxById: buildIdIndexMap(f.ids) };
    });

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      let bestNorm = def.mode === "min" ? Infinity : -Infinity;
      let bestSrc = 0;

      for (let s = 0; s < srcMaps.length; s++) {
        const sm = srcMaps[s];
        const idx = sm.idxById.get(id);
        if (idx === undefined) continue;
        let sq = 0;
        let finite = true;
        for (let c = 0; c < comp; c++) {
          const v = sm.field.values[idx * comp + c];
          if (!Number.isFinite(v)) {
            finite = false;
            break;
          }
          sq += v * v;
        }
        if (!finite) continue;
        const metric = comp === 1
          ? (def.mode === "absMax" ? Math.abs(sm.field.values[idx]) : sm.field.values[idx])
          : Math.sqrt(sq);

        if (def.mode === "min") {
          if (metric < bestNorm) {
            bestNorm = metric;
            bestSrc = s + 1;
          }
        } else {
          if (metric > bestNorm) {
            bestNorm = metric;
            bestSrc = s + 1;
          }
        }
      }

      if (bestSrc === 0) {
        govValues[i] = Number.NaN;
        for (let c = 0; c < comp; c++) {
          values[i * comp + c] = Number.NaN;
          totalGaps++;
        }
      } else {
        govValues[i] = bestSrc;
        for (let c = 0; c < comp; c++) {
          let extreme = def.mode === "min" ? Infinity : -Infinity;
          let absExtremeVal = 0;
          let absExtremeMag = -1;
          let anyFinite = false;
          for (const sm of srcMaps) {
            const idx = sm.idxById.get(id);
            if (idx === undefined) continue;
            const v = sm.field.values[idx * comp + c];
            if (!Number.isFinite(v)) continue;
            anyFinite = true;
            if (def.mode === "min") {
              if (v < extreme) extreme = v;
            } else if (def.mode === "max") {
              if (v > extreme) extreme = v;
            } else {
              const av = Math.abs(v);
              if (av > absExtremeMag) {
                absExtremeMag = av;
                absExtremeVal = v;
              }
            }
          }
          values[i * comp + c] = !anyFinite
            ? Number.NaN
            : def.mode === "absMax"
              ? absExtremeVal
              : extreme;
        }
      }
    }

    fields.push({
      kind: target.kind,
      variable: target.variable,
      components: comp,
      ids,
      values,
    });
    governingFields.push({
      kind: target.kind,
      variable: `${target.variable}_GOVERNING`,
      components: 1,
      ids: new Int32Array(ids),
      values: govValues,
    });
  }

  const sources: LoadCaseHashInfo[] = loadedSources.map((c) => ({
    label: c.label,
    path: c.path,
    hash: c.meshHash,
  }));

  const summary = `${def.name} (${def.mode}): ${loadedSources.length} source(s), ${fields.length} field(s)`;

  return {
    name: def.name,
    mode: def.mode,
    fields,
    governingFields,
    baseHash,
    sources,
    linearityWarnings,
    gaps: totalGaps,
    summary,
  };
}
