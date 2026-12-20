/**
 * Safety factor and allowable-limit check fields (roadmap item 88).
 *
 * Pure module (no vscode / DOM / wasm): evaluates an equivalent stress measure
 * (von Mises, maximum principal, or Tresca) from a supplied tensor layout and
 * compares it against user-supplied allowables per SubModelPart or per
 * Properties block, writing `SAFETY_FACTOR` (capped at `cap`, default 15) and
 * `UTILISATION` (`equivalent / allowable`).
 *
 * Allowables are ALWAYS the user's numbers: nothing is inferred from a
 * material name. An entity with no allowable, missing/non-finite stress, or
 * non-positive equivalent stress is a gap (`NaN`), never 0 or Infinity.
 */

import { DIMENSIONLESS } from "./fieldDimensions";
import type { SelectionSeed } from "./selectionCore";
import { findSubModelPart } from "./subModelPartExtract";
import {
  invariantOf,
  tensorFromTuple,
  validateTensorSpec,
  type TensorLayout,
  type TensorShear,
} from "./tensorInvariants";
import type { FieldBlockKind, FieldData, MdpaModel, SubModelPart } from "./types";

export const LIMIT_CHECK_MEASURES = ["vonMises", "principalMax", "tresca"] as const;
export type LimitCheckMeasure = (typeof LIMIT_CHECK_MEASURES)[number];

export const DEFAULT_SAFETY_FACTOR_CAP = 15;

export interface LimitCheckParams {
  /** Stress tensor field name. */
  variable: string;
  /** Field association; inferred only when unique in the model. */
  kind?: FieldBlockKind;
  /** Component layout (same contract as `tensorInvariants`). Never inferred. */
  layout: TensorLayout;
  /** Off-diagonal convention ("tensor" | "engineering"). Default "tensor". */
  shear?: TensorShear;
  /** Equivalent stress measure (default "vonMises"). */
  measure?: LimitCheckMeasure;
  /** Allowable stress per SubModelPart path. */
  allowables?: Record<string, number>;
  /** Allowable stress per Properties block id (keyed by id string, e.g. "1"). */
  propertiesAllowables?: Record<string, number>;
  /** Maximum SAFETY_FACTOR value (default 15). Prevents unloaded regions from swamping the scale. */
  cap?: number;
  /** Output field name for safety factor (default "SAFETY_FACTOR"). */
  safetyField?: string;
  /** Output field name for utilisation (default "UTILISATION"). */
  utilisationField?: string;
}

export interface LimitCheckResult {
  safetyField: string;
  utilisationField: string;
  kind: FieldBlockKind;
  measure: LimitCheckMeasure;
  cap: number;
  computed: number;
  capped: number;
  gaps: number;
  exceeding: number;
  minSafetyFactor?: number;
  maxUtilisation?: number;
  provenance: string;
  summary: string;
}

function resolveField(
  model: MdpaModel,
  variable: string,
  kind?: FieldBlockKind
): { field: FieldData } | { problem: string } {
  const matches = model.fields.filter(
    (f) => f.variable === variable && (!kind || f.kind === kind)
  );
  if (matches.length === 0) {
    return {
      problem: kind
        ? `No ${kind} field named "${variable}" for limitCheck.`
        : `No field named "${variable}" for limitCheck.`,
    };
  }
  if (matches.length > 1) {
    const kinds = matches.map((f) => f.kind).join(", ");
    return {
      problem: `Multiple fields named "${variable}" (${kinds}); specify kind.`,
    };
  }
  return { field: matches[0] };
}

function collectSubModelParts(parts: SubModelPart[]): Array<{ path: string; part: SubModelPart }> {
  const out: Array<{ path: string; part: SubModelPart }> = [];
  for (const p of parts) {
    out.push({ path: p.path, part: p });
    if (p.children.length > 0) {
      out.push(...collectSubModelParts(p.children));
    }
  }
  return out;
}

function assignMin(map: Map<number, number>, id: number, val: number): void {
  const prev = map.get(id);
  if (prev === undefined || val < prev) map.set(id, val);
}

/**
 * Validates and computes `SAFETY_FACTOR` and `UTILISATION` fields on `model`.
 * Never mutates `model`; returns a fresh `MdpaModel` with both fields attached.
 */
export interface LimitCheckKernel {
  compute(
    model: MdpaModel,
    field: FieldData,
    params: LimitCheckParams,
    resolved: { measure: LimitCheckMeasure; shear: TensorShear; cap: number }
  ): {
    safetyFactors: Float64Array;
    utilisations: Float64Array;
    computed: number;
    capped: number;
    gaps: number;
    exceeding: number;
    minSafetyFactor?: number;
    maxUtilisation?: number;
    problem?: string;
  };
}

export function limitCheckModel(
  model: MdpaModel,
  params: LimitCheckParams,
  kernel?: LimitCheckKernel
): { model: MdpaModel; result: LimitCheckResult } | { problem: string } {
  if (!kernel) return limitCheckModelTs(model, params);
  if (!params.variable || typeof params.variable !== "string") {
    return { problem: "limitCheck needs a stress field variable name." };
  }
  const measure: LimitCheckMeasure = params.measure ?? "vonMises";
  if (!LIMIT_CHECK_MEASURES.includes(measure)) {
    return {
      problem: `Unknown limitCheck measure "${String(params.measure)}" (use ${LIMIT_CHECK_MEASURES.join(", ")}).`,
    };
  }
  const shear: TensorShear = params.shear ?? "tensor";
  const tensorErr = validateTensorSpec({ layout: params.layout, invariant: measure, shear });
  if (tensorErr) return { problem: tensorErr };
  const cap = params.cap ?? DEFAULT_SAFETY_FACTOR_CAP;
  if (!Number.isFinite(cap) || cap <= 0) {
    return { problem: "limitCheck cap must be a finite positive number." };
  }
  const safetyField = params.safetyField?.trim() || "SAFETY_FACTOR";
  const utilisationField = params.utilisationField?.trim() || "UTILISATION";
  if (safetyField === utilisationField) {
    return {
      problem: "limitCheck safetyField and utilisationField must have distinct names.",
    };
  }
  const smpAllowables = params.allowables ?? {};
  const propAllowables = params.propertiesAllowables ?? {};
  const smpEntries = Object.entries(smpAllowables);
  const propEntries = Object.entries(propAllowables);
  if (smpEntries.length === 0 && propEntries.length === 0) {
    return {
      problem: "limitCheck needs at least one allowable (per SubModelPart or per Properties id).",
    };
  }
  for (const [k, v] of smpEntries) {
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
      return {
        problem: `Allowable for SubModelPart "${k}" must be a finite positive number.`,
      };
    }
  }
  for (const [k, v] of propEntries) {
    const id = Number(k);
    if (!Number.isInteger(id) || id < 0) {
      return { problem: `Properties id "${k}" must be a non-negative integer.` };
    }
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
      return {
        problem: `Allowable for Properties ${k} must be a finite positive number.`,
      };
    }
  }
  const resolved = resolveField(model, params.variable, params.kind);
  if ("problem" in resolved) return resolved;
  const { field } = resolved;
  if (field.kind !== "Nodal" && field.kind !== "Elemental" && field.kind !== "Conditional") {
    return {
      problem: `limitCheck supports Nodal, Elemental, or Conditional fields, not ${field.kind}.`,
    };
  }
  const out = kernel.compute(model, field, params, { measure, shear, cap });
  if (out.problem !== undefined) return { problem: out.problem };
  const computed = out.computed;
  const capped = out.capped;
  const gaps = out.gaps;
  const exceeding = out.exceeding;
  const minSafetyFactor = out.minSafetyFactor;
  const maxUtilisation = out.maxUtilisation;
  const provenance =
    `limitCheck(${params.variable}, ${measure}, cap=${cap}, ` +
    `${smpEntries.length} part allowable(s), ${propEntries.length} property allowable(s))`;
  const dims = field.dimensions ? { exponents: DIMENSIONLESS.slice() } : undefined;
  const sfFieldData: FieldData = {
    kind: field.kind,
    variable: safetyField,
    components: 1,
    numericType: "float",
    ...(dims ? { dimensions: dims } : {}),
    provenance,
    ids: new Int32Array(field.ids),
    values: out.safetyFactors,
  };
  const utilFieldData: FieldData = {
    kind: field.kind,
    variable: utilisationField,
    components: 1,
    numericType: "float",
    ...(dims ? { dimensions: dims } : {}),
    provenance,
    ids: new Int32Array(field.ids),
    values: out.utilisations,
  };
  const fields = model.fields.filter(
    (f) =>
      !(
        f.kind === field.kind &&
        (f.variable === safetyField || f.variable === utilisationField)
      )
  );
  fields.push(sfFieldData, utilFieldData);
  const minStr =
    minSafetyFactor !== undefined && Number.isFinite(minSafetyFactor)
      ? minSafetyFactor.toFixed(3)
      : "—";
  const maxStr =
    maxUtilisation !== undefined && Number.isFinite(maxUtilisation)
      ? maxUtilisation.toFixed(3)
      : "—";
  const summary =
    `Computed ${safetyField} (cap ${cap}) and ${utilisationField} (${measure}) on ${computed} ${field.kind} row(s)` +
    ` (min SF ${minStr}, max util ${maxStr}, ${exceeding} exceeding, ${capped} capped, ${gaps} gap(s)).`;
  return {
    model: { ...model, fields, diagnostics: [] },
    result: {
      safetyField,
      utilisationField,
      kind: field.kind,
      measure,
      cap,
      computed,
      capped,
      gaps,
      exceeding,
      ...(minSafetyFactor !== undefined && Number.isFinite(minSafetyFactor)
        ? { minSafetyFactor }
        : {}),
      ...(maxUtilisation !== undefined && Number.isFinite(maxUtilisation)
        ? { maxUtilisation }
        : {}),
      provenance,
      summary,
    },
  };
}

export function limitCheckModelTs(
  model: MdpaModel,
  params: LimitCheckParams
): { model: MdpaModel; result: LimitCheckResult } | { problem: string } {
  if (!params.variable || typeof params.variable !== "string") {
    return { problem: "limitCheck needs a stress field variable name." };
  }
  const measure: LimitCheckMeasure = params.measure ?? "vonMises";
  if (!LIMIT_CHECK_MEASURES.includes(measure)) {
    return {
      problem: `Unknown limitCheck measure "${String(params.measure)}" (use ${LIMIT_CHECK_MEASURES.join(", ")}).`,
    };
  }
  const shear: TensorShear = params.shear ?? "tensor";
  const tensorErr = validateTensorSpec({ layout: params.layout, invariant: measure, shear });
  if (tensorErr) return { problem: tensorErr };

  const cap = params.cap ?? DEFAULT_SAFETY_FACTOR_CAP;
  if (!Number.isFinite(cap) || cap <= 0) {
    return { problem: "limitCheck cap must be a finite positive number." };
  }

  const safetyField = params.safetyField?.trim() || "SAFETY_FACTOR";
  const utilisationField = params.utilisationField?.trim() || "UTILISATION";
  if (safetyField === utilisationField) {
    return { problem: "limitCheck safetyField and utilisationField must have distinct names." };
  }

  const smpAllowables = params.allowables ?? {};
  const propAllowables = params.propertiesAllowables ?? {};
  const smpEntries = Object.entries(smpAllowables);
  const propEntries = Object.entries(propAllowables);
  if (smpEntries.length === 0 && propEntries.length === 0) {
    return { problem: "limitCheck needs at least one allowable (per SubModelPart or per Properties id)." };
  }

  for (const [k, v] of smpEntries) {
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
      return { problem: `Allowable for SubModelPart "${k}" must be a finite positive number.` };
    }
  }
  const propMap = new Map<number, number>();
  for (const [k, v] of propEntries) {
    const id = Number(k);
    if (!Number.isInteger(id) || id < 0) {
      return { problem: `Properties id "${k}" must be a non-negative integer.` };
    }
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
      return { problem: `Allowable for Properties ${k} must be a finite positive number.` };
    }
    propMap.set(id, v);
  }

  const resolved = resolveField(model, params.variable, params.kind);
  if ("problem" in resolved) return resolved;
  const { field } = resolved;

  if (field.kind !== "Nodal" && field.kind !== "Elemental" && field.kind !== "Conditional") {
    return { problem: `limitCheck supports Nodal, Elemental, or Conditional fields, not ${field.kind}.` };
  }

  // Build entityId -> allowable map (conservative minimum if an entity belongs to multiple).
  const allowableById = new Map<number, number>();

  if (smpEntries.length > 0) {
    const allParts = collectSubModelParts(model.subModelParts);
    const byPath = new Map(allParts.map((x) => [x.path, x.part]));
    for (const [path, allow] of smpEntries) {
      const part = byPath.get(path) ?? findSubModelPart(model, path);
      if (!part) continue;
      if (field.kind === "Nodal") {
        for (const nid of part.nodeIds) assignMin(allowableById, nid, allow);
      } else if (field.kind === "Elemental") {
        for (const eid of part.elementIds) assignMin(allowableById, eid, allow);
        for (const gid of part.geometryIds) assignMin(allowableById, gid, allow);
      } else {
        for (const cid of part.conditionIds) assignMin(allowableById, cid, allow);
      }
    }
  }

  if (propMap.size > 0) {
    for (const block of model.blocks) {
      if (!block.propertyIds) continue;
      if (field.kind === "Elemental" && block.kind !== "Elements" && block.kind !== "Geometries") continue;
      if (field.kind === "Conditional" && block.kind !== "Conditions") continue;
      const len = Math.min(block.count, block.propertyIds.length);
      for (let i = 0; i < len; i++) {
        const allow = propMap.get(block.propertyIds[i]);
        if (allow === undefined) continue;
        if (field.kind === "Nodal") {
          const base = i * block.stride;
          for (let k = 0; k < block.stride; k++) {
            assignMin(allowableById, block.connectivity[base + k], allow);
          }
        } else {
          assignMin(allowableById, block.entityIds[i], allow);
        }
      }
    }
  }

  const count = field.ids.length;
  const sfValues = new Float64Array(count);
  const utilValues = new Float64Array(count);
  const w = field.components;
  const tuple = new Float64Array(w);

  let computed = 0;
  let capped = 0;
  let gaps = 0;
  let exceeding = 0;
  let minSafetyFactor = Infinity;
  let maxUtilisation = -Infinity;

  for (let i = 0; i < count; i++) {
    const id = field.ids[i];
    const allow = allowableById.get(id);
    if (allow === undefined) {
      sfValues[i] = Number.NaN;
      utilValues[i] = Number.NaN;
      gaps++;
      continue;
    }
    const base = i * w;
    for (let c = 0; c < w; c++) tuple[c] = field.values[base + c];
    let t: number[] | undefined;
    try {
      t = tensorFromTuple(tuple, params.layout, shear);
    } catch (err) {
      return { problem: err instanceof Error ? err.message : String(err) };
    }
    if (!t) {
      sfValues[i] = Number.NaN;
      utilValues[i] = Number.NaN;
      gaps++;
      continue;
    }
    const eq = invariantOf(t, measure);
    if (!Number.isFinite(eq) || eq <= 0) {
      sfValues[i] = Number.NaN;
      utilValues[i] = Number.NaN;
      gaps++;
      continue;
    }

    const rawSf = allow / eq;
    const sf = rawSf > cap ? cap : rawSf;
    if (rawSf > cap) capped++;
    const util = eq / allow;

    sfValues[i] = sf;
    utilValues[i] = util;
    computed++;
    if (util > 1) exceeding++;
    if (sf < minSafetyFactor) minSafetyFactor = sf;
    if (util > maxUtilisation) maxUtilisation = util;
  }

  const provenance =
    `limitCheck(${params.variable}, ${measure}, cap=${cap}, ` +
    `${smpEntries.length} part allowable(s), ${propEntries.length} property allowable(s))`;
  const dims = field.dimensions ? { exponents: DIMENSIONLESS.slice() } : undefined;

  const sfFieldData: FieldData = {
    kind: field.kind,
    variable: safetyField,
    components: 1,
    numericType: "float",
    ...(dims ? { dimensions: dims } : {}),
    provenance,
    ids: new Int32Array(field.ids),
    values: sfValues,
  };
  const utilFieldData: FieldData = {
    kind: field.kind,
    variable: utilisationField,
    components: 1,
    numericType: "float",
    ...(dims ? { dimensions: dims } : {}),
    provenance,
    ids: new Int32Array(field.ids),
    values: utilValues,
  };

  const fields = model.fields.filter(
    (f) => !(f.kind === field.kind && (f.variable === safetyField || f.variable === utilisationField))
  );
  fields.push(sfFieldData, utilFieldData);

  const minStr = Number.isFinite(minSafetyFactor) ? minSafetyFactor.toFixed(3) : "—";
  const maxStr = Number.isFinite(maxUtilisation) ? maxUtilisation.toFixed(3) : "—";
  const summary =
    `Computed ${safetyField} (cap ${cap}) and ${utilisationField} (${measure}) on ${computed} ${field.kind} row(s)` +
    ` (min SF ${minStr}, max util ${maxStr}, ${exceeding} exceeding, ${capped} capped, ${gaps} gap(s)).`;

  return {
    model: { ...model, fields, diagnostics: [] },
    result: {
      safetyField,
      utilisationField,
      kind: field.kind,
      measure,
      cap,
      computed,
      capped,
      gaps,
      exceeding,
      ...(Number.isFinite(minSafetyFactor) ? { minSafetyFactor } : {}),
      ...(Number.isFinite(maxUtilisation) ? { maxUtilisation } : {}),
      provenance,
      summary,
    },
  };
}

/**
 * Selection seed for entities exceeding allowable stress (`UTILISATION > 1`),
 * routed through the existing `field` selection seed.
 */
export function exceedingUtilisationSeed(
  blockKind: "Nodal" | "Elemental" | "Conditional" = "Elemental",
  variable = "UTILISATION"
): Extract<SelectionSeed, { kind: "field" }> {
  return {
    kind: "field",
    variable,
    blockKind,
    lo: 1 + 1e-12,
    hi: 1e30,
    component: 0,
    rule: "any",
  };
}
