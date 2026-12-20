/**
 * Ply failure indices (roadmap item 96): per-ply max-stress and Tsai–Wu
 * failure indices plus reserve factors from a stress tensor field, for a
 * laminate whose plies and strengths the caller supplies. Strengths are
 * always the user's numbers — nothing is inferred from a material name.
 * An entity with missing/non-finite stress is a gap (NaN), never 0.
 *
 * Pure module (no vscode / DOM / wasm).
 */

import { DIMENSIONLESS } from "./fieldDimensions";
import { tensorFromTuple, validateTensorSpec, type TensorLayout, type TensorShear } from "./tensorInvariants";
import type { FieldBlockKind, FieldData, MdpaModel } from "./types";

export interface PlyStrength {
  /** Longitudinal tensile strength Xt [Pa] (> 0). */
  Xt: number;
  /** Longitudinal compressive strength Xc [Pa] (> 0). */
  Xc: number;
  /** Transverse tensile strength Yt [Pa] (> 0). */
  Yt: number;
  /** Transverse compressive strength Yc [Pa] (> 0). */
  Yc: number;
  /** In-plane shear strength S [Pa] (> 0). */
  S: number;
}

export interface PlyFailureParams {
  variable: string;
  kind?: FieldBlockKind;
  layout: TensorLayout;
  shear?: TensorShear;
  /** Ply fibre angles [deg], one per ply. */
  angles: number[];
  /** Per-ply strengths, same length as angles. */
  strengths: PlyStrength[];
  /** Output field name prefix (default "PLY"). */
  prefix?: string;
}

export interface PlyFailureResult {
  outputs: string[];
  summary: string;
}

function resolveField(model: MdpaModel, variable: string, kind?: FieldBlockKind): { field: FieldData } | { problem: string } {
  const matches = model.fields.filter((f) => f.variable === variable && (!kind || f.kind === kind));
  if (matches.length === 0) {
    return { problem: kind ? `No ${kind} field named "${variable}" for plyFailure.` : `No field named "${variable}" for plyFailure.` };
  }
  if (matches.length > 1) {
    return { problem: `Multiple fields named "${variable}" (${matches.map((f) => f.kind).join(", ")}); specify kind.` };
  }
  return { field: matches[0] };
}

export interface PlyFailureKernel {
  compute(
    model: MdpaModel,
    field: FieldData,
    params: PlyFailureParams,
    resolved: { shear: TensorShear }
  ): {
    max: Float64Array[];
    tw: Float64Array[];
    rf: Float64Array[];
  };
}

export function plyFailureModel(
  model: MdpaModel,
  params: PlyFailureParams,
  kernel?: PlyFailureKernel
): { model: MdpaModel; result: PlyFailureResult } | { problem: string } {
  if (!kernel) return plyFailureModelTs(model, params);
  if (!params.variable) return { problem: "plyFailure needs a stress field variable name." };
  const tErr = validateTensorSpec({
    layout: params.layout,
    invariant: "vonMises",
    ...(params.shear ? { shear: params.shear } : {}),
  });
  if (tErr) return { problem: tErr };
  if (
    !Array.isArray(params.angles) ||
    params.angles.length === 0 ||
    !params.angles.every((a) => Number.isFinite(a))
  ) {
    return { problem: "plyFailure needs at least one finite ply angle (degrees)." };
  }
  if (!Array.isArray(params.strengths) || params.strengths.length !== params.angles.length) {
    return {
      problem: `plyFailure needs one strength set per ply (${params.angles.length} angle(s) given, ${params.strengths?.length ?? 0} strength set(s)).`,
    };
  }
  for (let k = 0; k < params.strengths.length; k++) {
    const s = params.strengths[k];
    for (const key of ["Xt", "Xc", "Yt", "Yc", "S"] as const) {
      if (!(s[key] > 0) || !Number.isFinite(s[key])) {
        return {
          problem: `Ply ${k + 1}: strength ${key} must be a positive finite number (strengths are always supplied, never inferred).`,
        };
      }
    }
  }
  const resolved = resolveField(model, params.variable, params.kind);
  if ("problem" in resolved) return resolved;
  const field = resolved.field;
  const prefix = (params.prefix?.trim() || "PLY").replace(/[^A-Za-z0-9_]/g, "_");
  const shear: TensorShear = params.shear ?? "tensor";
  const vals = kernel.compute(model, field, params, { shear });
  const outputs: string[] = [];
  const fresh: FieldData[] = [];
  params.angles.forEach((_, k) => {
    const mk = (suffix: string, values: Float64Array): void => {
      const variable = `${prefix}_${suffix}_${k + 1}`;
      outputs.push(variable);
      fresh.push({
        kind: field.kind,
        variable,
        components: 1,
        numericType: "float",
        ...(field.dimensions
          ? {
              dimensions: {
                exponents: DIMENSIONLESS.slice(),
                ...(field.dimensions.reference
                  ? { reference: field.dimensions.reference }
                  : {}),
              },
            }
          : {}),
        provenance: `plyFailure(${field.variable}, ply ${k + 1} angle=${params.angles[k]}°)`,
        ids: new Int32Array(field.ids),
        values,
      });
    };
    mk("MAX", vals.max[k]);
    mk("TSAIWU", vals.tw[k]);
    mk("RESERVE", vals.rf[k]);
  });
  const replaced = new Set(outputs);
  const fields = [
    ...model.fields.filter(
      (f) => !(f.kind === field.kind && replaced.has(f.variable))
    ),
    ...fresh,
  ];
  return {
    model: { ...model, fields },
    result: {
      outputs,
      summary: `Wrote ${outputs.length} ply-failure field(s) (${params.angles.length} plies) from "${field.variable}".`,
    },
  };
}

export function plyFailureModelTs(
  model: MdpaModel,
  params: PlyFailureParams
): { model: MdpaModel; result: PlyFailureResult } | { problem: string } {
  if (!params.variable) return { problem: "plyFailure needs a stress field variable name." };
  const tErr = validateTensorSpec({ layout: params.layout, invariant: "vonMises", ...(params.shear ? { shear: params.shear } : {}) });
  if (tErr) return { problem: tErr };
  if (!Array.isArray(params.angles) || params.angles.length === 0 || !params.angles.every((a) => Number.isFinite(a))) {
    return { problem: "plyFailure needs at least one finite ply angle (degrees)." };
  }
  if (!Array.isArray(params.strengths) || params.strengths.length !== params.angles.length) {
    return { problem: `plyFailure needs one strength set per ply (${params.angles.length} angle(s) given, ${params.strengths?.length ?? 0} strength set(s)).` };
  }
  for (let k = 0; k < params.strengths.length; k++) {
    const s = params.strengths[k];
    for (const key of ["Xt", "Xc", "Yt", "Yc", "S"] as const) {
      if (!(s[key] > 0) || !Number.isFinite(s[key])) {
        return { problem: `Ply ${k + 1}: strength ${key} must be a positive finite number (strengths are always supplied, never inferred).` };
      }
    }
  }
  const resolved = resolveField(model, params.variable, params.kind);
  if ("problem" in resolved) return resolved;
  const field = resolved.field;
  const prefix = (params.prefix?.trim() || "PLY").replace(/[^A-Za-z0-9_]/g, "_");
  const shear: TensorShear = params.shear ?? "tensor";
  const n = field.ids.length;
  const perPly = params.angles.map(() => ({
    max: new Float64Array(n),
    tw: new Float64Array(n),
    rf: new Float64Array(n),
  }));
  const tuple = new Float64Array(field.components);

  for (let i = 0; i < n; i++) {
    for (let c = 0; c < field.components; c++) tuple[c] = field.values[i * field.components + c];
    let t: number[] | undefined;
    try {
      t = tensorFromTuple(tuple, params.layout, shear);
    } catch {
      t = undefined;
    }
    const fin = t !== undefined && t.every((v) => Number.isFinite(v));
    for (let k = 0; k < params.angles.length; k++) {
      const out = perPly[k];
      if (!fin) {
        out.max[i] = Number.NaN;
        out.tw[i] = Number.NaN;
        out.rf[i] = Number.NaN;
        continue;
      }
      const th = (params.angles[k] * Math.PI) / 180;
      const c = Math.cos(th), s = Math.sin(th);
      const sx = t![0], sy = t![4], txy = t![1];
      const s1 = sx * c * c + sy * s * s + 2 * txy * s * c;
      const s2 = sx * s * s + sy * c * c - 2 * txy * s * c;
      const t12 = (sy - sx) * s * c + txy * (c * c - s * s);
      const st = params.strengths[k];
      const xAllow = s1 >= 0 ? st.Xt : st.Xc;
      const yAllow = s2 >= 0 ? st.Yt : st.Yc;
      out.max[i] = Math.max(s1 / xAllow, s2 / yAllow, Math.abs(t12) / st.S);
      const F1 = 1 / st.Xt - 1 / st.Xc;
      const F2 = 1 / st.Yt - 1 / st.Yc;
      const F11 = 1 / (st.Xt * st.Xc);
      const F22 = 1 / (st.Yt * st.Yc);
      const F66 = 1 / (st.S * st.S);
      const F12 = -0.5 / Math.sqrt(st.Xt * st.Xc * st.Yt * st.Yc);
      const lin = F1 * s1 + F2 * s2;
      const quad = F11 * s1 * s1 + F22 * s2 * s2 + 2 * F12 * s1 * s2 + F66 * t12 * t12;
      out.tw[i] = lin + quad;
      if (quad > 1e-300) {
        const disc = lin * lin + 4 * quad;
        out.rf[i] = disc >= 0 ? (-lin + Math.sqrt(disc)) / (2 * quad) : Number.NaN;
      } else if (lin > 0) {
        out.rf[i] = 1 / lin;
      } else {
        out.rf[i] = Number.NaN;
      }
    }
  }

  const outputs: string[] = [];
  const fresh: FieldData[] = [];
  params.angles.forEach((_, k) => {
    const mk = (suffix: string, values: Float64Array): void => {
      const variable = `${prefix}_${suffix}_${k + 1}`;
      outputs.push(variable);
      fresh.push({
        kind: field.kind,
        variable,
        components: 1,
        numericType: "float",
        ...(field.dimensions
          ? { dimensions: { exponents: DIMENSIONLESS.slice(), ...(field.dimensions.reference ? { reference: field.dimensions.reference } : {}) } }
          : {}),
        provenance: `plyFailure(${field.variable}, ply ${k + 1} angle=${params.angles[k]}°)`,
        ids: Int32Array.from(field.ids),
        values,
      });
    };
    mk("MAX", perPly[k].max);
    mk("TSAIWU", perPly[k].tw);
    mk("RESERVE", perPly[k].rf);
  });
  const replaced = new Set(outputs);
  const fields = [...model.fields.filter((f) => !(f.kind === field.kind && replaced.has(f.variable))), ...fresh];
  return {
    model: { ...model, fields },
    result: {
      outputs,
      summary: `Wrote ${outputs.length} ply-failure field(s) (${params.angles.length} plies) from "${field.variable}".`,
    },
  };
}
