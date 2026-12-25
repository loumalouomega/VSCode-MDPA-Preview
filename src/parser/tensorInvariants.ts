/**
 * Pure tensor invariants, principal directions, cylindrical transforms, and
 * derived-field computation (roadmap item 49).
 *
 * Shared by both the scientific plotting library (`src/parser/plot/`) and the
 * 3D viewer / analysis worker / MCP tools. No DOM, I/O, or vscode imports.
 */

import { mohrCoulombStress, reinforcementRatios } from "./concreteStress";
import type { FieldData, FieldDimensions, MdpaModel } from "./types";

export const TENSOR_INVARIANTS = [
  "trace",
  "hydrostatic",
  "vonMises",
  "signedVonMises",
  "tresca",
  "j2",
  "deviatoricNorm",
  "principalMax",
  "principalMid",
  "principalMin",
  "maxShear",
  "triaxiality",
] as const;
export type TensorInvariant = (typeof TENSOR_INVARIANTS)[number];

/** Invariants offered as derived colour-by choices in the viewer Field panel. */
export const VIEWER_TENSOR_INVARIANTS: readonly TensorInvariant[] = [
  "vonMises",
  "signedVonMises",
  "tresca",
  "principalMax",
  "principalMid",
  "principalMin",
  "hydrostatic",
  "maxShear",
  "triaxiality",
] as const;

export const TENSOR_INVARIANT_LABELS: Readonly<Record<TensorInvariant, string>> = {
  trace: "Trace (I₁)",
  hydrostatic: "Mean stress (hydrostatic)",
  vonMises: "von Mises",
  signedVonMises: "Signed von Mises",
  tresca: "Tresca",
  j2: "J₂",
  deviatoricNorm: "Deviatoric norm",
  principalMax: "Principal 1 (max)",
  principalMid: "Principal 2 (mid)",
  principalMin: "Principal 3 (min)",
  maxShear: "Max shear",
  triaxiality: "Stress triaxiality",
};

/** Concrete reinforcement demand and Mohr-Coulomb derived fields offered in the viewer Field panel (roadmap item 126). */
export const CONCRETE_TENSOR_FIELDS = ["rebarX", "rebarY", "rebarZ", "mohrCoulomb"] as const;
export type ConcreteTensorField = (typeof CONCRETE_TENSOR_FIELDS)[number];
export type ViewerTensorChoice = TensorInvariant | ConcreteTensorField;

export const CONCRETE_FIELD_LABELS: Readonly<Record<ConcreteTensorField, string>> = {
  rebarX: "Reinforcement ratio ρx",
  rebarY: "Reinforcement ratio ρy",
  rebarZ: "Reinforcement ratio ρz",
  mohrCoulomb: "Mohr-Coulomb stress",
};

export interface TensorConcreteParams {
  yieldStrength?: number;
  cohesion?: number;
  frictionAngle?: number;
}

/** Mean stress over von Mises. NaN (a gap, never 0) where there is no shear
 * beyond rounding, so a hydrostatic or unstressed state has no value. */
export function triaxialityOf(hydrostatic: number, vonMises: number): number {
  return vonMises > 1e-9 * Math.abs(hydrostatic) ? hydrostatic / vonMises : NaN;
}

/** Component indices of the stored tuple. zz/yz/xz absent means a plane problem: those entries are zero (disclosed by the caller). */
export interface TensorIndices { xx: number; yy: number; zz?: number; xy: number; yz?: number; xz?: number }
export type TensorLayout = "full3x3" | "full2x2" | TensorIndices;
/** "engineering": off-diagonals are stored as engineering shear (gamma = 2 epsilon) and are halved. */
export type TensorShear = "tensor" | "engineering";
export interface TensorSpec { layout: TensorLayout; invariant: TensorInvariant; shear?: TensorShear }

/** Invariants whose unit equals the source field's. j2 and deviatoricNorm-squared style quantities are handled by `invariantUnitPower`. */
export function invariantUnitPower(invariant: TensorInvariant): number {
  return invariant === "j2" ? 2 : invariant === "triaxiality" ? 0 : 1;
}

export function layoutIndices(layout: TensorLayout): TensorIndices {
  if (layout === "full3x3") return { xx: 0, xy: 1, xz: 2, yy: 4, yz: 5, zz: 8 };
  if (layout === "full2x2") return { xx: 0, xy: 1, yy: 3 };
  return layout;
}

export function layoutWidth(layout: TensorLayout): number | undefined {
  return layout === "full3x3" ? 9 : layout === "full2x2" ? 4 : undefined;
}

/**
 * Default component layout for a given field width:
 * - 6: symmetric 3D Voigt order [xx, yy, zz, xy, yz, xz] (Kratos convention)
 * - 3: symmetric 2D Voigt order [xx, yy, xy]
 * - 9: row-major 3x3
 * - 4: row-major 2x2
 */
export function defaultTensorLayout(components: number): TensorLayout | undefined {
  if (components === 6) return { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 };
  if (components === 3) return { xx: 0, yy: 1, xy: 2 };
  if (components === 9) return "full3x3";
  if (components === 4) return "full2x2";
  return undefined;
}

const SYMMETRIC_TENSOR_3_NAME_RE = /stress|strain|tensor/i;

/**
 * Returns true if `field` should be treated as a symmetric tensor in the viewer:
 * - 6 components (symmetric 3D Voigt) or 9/4 components (full 3x3 / 2x2)
 * - 3 components whose variable name indicates a 2D stress/strain/tensor field
 *   (so 3D velocity/displacement vectors are never misclassified as 2D tensors).
 */
export function isSymmetricTensorField(field: Pick<FieldData, "variable" | "components">): boolean {
  if (field.components === 6 || field.components === 9 || field.components === 4) return true;
  if (field.components === 3) return SYMMETRIC_TENSOR_3_NAME_RE.test(field.variable);
  return false;
}

export function validateTensorSpec(t: unknown): string | undefined {
  if (!t || typeof t !== "object") return "tensor must be an object.";
  const s = t as Record<string, unknown>;
  if (!TENSOR_INVARIANTS.includes(s.invariant as TensorInvariant)) {
    return `Unknown tensor invariant (use ${TENSOR_INVARIANTS.join(", ")}).`;
  }
  if (s.shear !== undefined && s.shear !== "tensor" && s.shear !== "engineering") {
    return 'tensor.shear must be "tensor" or "engineering".';
  }
  const l = s.layout;
  if (l === "full3x3" || l === "full2x2") return undefined;
  if (!l || typeof l !== "object") return 'tensor.layout must be "full3x3", "full2x2" or explicit component indices.';
  const o = l as Record<string, unknown>;
  const keys = Object.keys(o);
  const allowed = ["xx", "yy", "zz", "xy", "yz", "xz"];
  if (keys.some((k) => !allowed.includes(k))) return "tensor.layout has an unknown component name.";
  for (const k of ["xx", "yy", "xy"]) {
    if (o[k] === undefined) return `tensor.layout needs ${k}.`;
  }
  if (keys.some((k) => !Number.isInteger(o[k]) || (o[k] as number) < 0 || (o[k] as number) >= 32)) {
    return "tensor.layout indices must be integers 0-31.";
  }
  return undefined;
}

/** Symmetric 3x3 from a stored tuple. Throws naming the problem; returns undefined for a non-finite value (a gap, never 0). */
export function tensorFromTuple(tuple: ArrayLike<number>, layout: TensorLayout, shear: TensorShear = "tensor"): number[] | undefined {
  const ix = layoutIndices(layout);
  const w = layoutWidth(layout);
  if (w !== undefined && tuple.length !== w) {
    throw new Error(`Tensor layout ${layout} needs a ${w}-component field; this field has ${tuple.length}.`);
  }
  const get = (i: number | undefined): number => {
    if (i === undefined) return 0;
    if (i >= tuple.length) throw new Error(`Tensor component index ${i} is outside this ${tuple.length}-component field.`);
    return tuple[i];
  };
  const f = shear === "engineering" ? 0.5 : 1;
  const xx = get(ix.xx);
  const yy = get(ix.yy);
  const zz = get(ix.zz);
  const xy = get(ix.xy) * f;
  const yz = get(ix.yz) * f;
  const xz = get(ix.xz) * f;
  const t = [xx, xy, xz, xy, yy, yz, xz, yz, zz];
  return t.every(Number.isFinite) ? t : undefined;
}

/** Eigenvalues of a symmetric 3x3 (row-major), descending. Closed-form trigonometric solution. */
export function principalValues(t: number[]): [number, number, number] {
  const a = t[0], b = t[4], c = t[8], d = t[1], e = t[5], f = t[2];
  const p1 = d * d + f * f + e * e;
  if (p1 === 0) {
    const v = [a, b, c].sort((x, y) => y - x);
    return [v[0], v[1], v[2]];
  }
  const q = (a + b + c) / 3;
  const p2 = (a - q) ** 2 + (b - q) ** 2 + (c - q) ** 2 + 2 * p1;
  const p = Math.sqrt(p2 / 6);
  const B = [(a - q) / p, d / p, f / p, d / p, (b - q) / p, e / p, f / p, e / p, (c - q) / p];
  const detB =
    B[0] * (B[4] * B[8] - B[5] * B[7]) -
    B[1] * (B[3] * B[8] - B[5] * B[6]) +
    B[2] * (B[3] * B[7] - B[4] * B[6]);
  const r = Math.max(-1, Math.min(1, detB / 2));
  const phi = Math.acos(r) / 3;
  const e1 = q + 2 * p * Math.cos(phi);
  const e3 = q + 2 * p * Math.cos(phi + (2 * Math.PI) / 3);
  return [e1, 3 * q - e1 - e3, e3];
}

export interface PrincipalDirections {
  /** Principal values sorted descending: [sigma1, sigma2, sigma3]. */
  values: [number, number, number];
  /** Corresponding unit eigenvectors (orthonormal triad). */
  vectors: [[number, number, number], [number, number, number], [number, number, number]];
}

/**
 * Eigenvalues and orthonormal eigenvectors of a symmetric 3x3 (row-major),
 * sorted descending by eigenvalue. Uses cyclic Jacobi rotations so repeated
 * or zero eigenvalues still produce an orthonormal triad.
 */
export function principalDirections(t: number[]): PrincipalDirections {
  const A = [t[0], t[1], t[2], t[1], t[4], t[5], t[2], t[5], t[8]];
  const V = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const scale = Math.max(
    1,
    Math.abs(A[0]) + Math.abs(A[4]) + Math.abs(A[8]) + Math.abs(A[1]) + Math.abs(A[2]) + Math.abs(A[5])
  );
  const tol = 1e-13 * scale;

  for (let iter = 0; iter < 50; iter++) {
    // Pick largest off-diagonal among (0,1), (0,2), (1,2)
    let p = 0, q = 1;
    let maxOff = Math.abs(A[1]);
    if (Math.abs(A[2]) > maxOff) { p = 0; q = 2; maxOff = Math.abs(A[2]); }
    if (Math.abs(A[5]) > maxOff) { p = 1; q = 2; maxOff = Math.abs(A[5]); }
    if (maxOff <= tol) break;

    const app = A[p * 3 + p];
    const aqq = A[q * 3 + q];
    const apq = A[p * 3 + q];
    const tau = (aqq - app) / (2 * apq);
    const tRot = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + tRot * tRot);
    const s = tRot * c;

    A[p * 3 + p] = app - tRot * apq;
    A[q * 3 + q] = aqq + tRot * apq;
    A[p * 3 + q] = 0;
    A[q * 3 + p] = 0;

    const r = 3 - p - q;
    const arp = A[r * 3 + p];
    const arq = A[r * 3 + q];
    A[r * 3 + p] = c * arp - s * arq;
    A[p * 3 + r] = A[r * 3 + p];
    A[r * 3 + q] = s * arp + c * arq;
    A[q * 3 + r] = A[r * 3 + q];

    for (let i = 0; i < 3; i++) {
      const vip = V[i * 3 + p];
      const viq = V[i * 3 + q];
      V[i * 3 + p] = c * vip - s * viq;
      V[i * 3 + q] = s * vip + c * viq;
    }
  }

  const pairs: { val: number; vec: [number, number, number] }[] = [0, 1, 2].map((col) => {
    const vx = V[col], vy = V[3 + col], vz = V[6 + col];
    const n = Math.hypot(vx, vy, vz) || 1;
    return { val: A[col * 3 + col], vec: [vx / n, vy / n, vz / n] };
  });
  pairs.sort((a, b) => b.val - a.val);
  return {
    values: [pairs[0].val, pairs[1].val, pairs[2].val],
    vectors: [pairs[0].vec, pairs[1].vec, pairs[2].vec],
  };
}

export function invariantOf(t: number[], invariant: TensorInvariant): number {
  const tr = t[0] + t[4] + t[8];
  const m = tr / 3;
  const dev = [t[0] - m, t[1], t[2], t[3], t[4] - m, t[5], t[6], t[7], t[8] - m];
  const dd = dev.reduce((s, v) => s + v * v, 0);
  switch (invariant) {
    case "trace": return tr;
    case "hydrostatic": return m;
    case "j2": return dd / 2;
    case "deviatoricNorm": return Math.sqrt(dd);
    case "vonMises": return Math.sqrt(1.5 * dd);
    case "signedVonMises": {
      const vm = Math.sqrt(1.5 * dd);
      return tr < 0 ? -vm : vm;
    }
    case "tresca": {
      const v = principalValues(t);
      return v[0] - v[2];
    }
    case "principalMax": return principalValues(t)[0];
    case "principalMid": return principalValues(t)[1];
    case "principalMin": return principalValues(t)[2];
    case "maxShear": {
      const v = principalValues(t);
      return (v[0] - v[2]) / 2;
    }
    case "triaxiality": return triaxialityOf(m, Math.sqrt(1.5 * dd));
  }
}

export interface CylindricalFrame {
  /** Axis direction (default [0, 0, 1]). */
  axis?: [number, number, number];
  /** Origin on the axis (default [0, 0, 0]). */
  origin?: [number, number, number];
  /** Reference direction for theta = 0 (optional, orthogonalized against axis). */
  reference?: [number, number, number];
}

function norm3(v: [number, number, number]): [number, number, number] {
  const n = Math.hypot(v[0], v[1], v[2]);
  if (!(n > 0)) throw new Error("Cylindrical axis/reference vector must be non-zero.");
  return [v[0] / n, v[1] / n, v[2] / n];
}

function cross3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

/**
 * Orthonormal cylindrical basis (e_r, e_theta, e_z) at `pos`, matching
 * `convertCoordinates`' frame definition.
 */
export function cylindricalBasis(
  pos: [number, number, number],
  frame: CylindricalFrame = {}
): [[number, number, number], [number, number, number], [number, number, number]] {
  const ez = norm3(frame.axis ?? [0, 0, 1]);
  const origin = frame.origin ?? [0, 0, 0];
  const dx = pos[0] - origin[0];
  const dy = pos[1] - origin[1];
  const dz = pos[2] - origin[2];
  const axial = dx * ez[0] + dy * ez[1] + dz * ez[2];
  const rx = dx - axial * ez[0];
  const ry = dy - axial * ez[1];
  const rz = dz - axial * ez[2];
  const rLen = Math.hypot(rx, ry, rz);

  let er: [number, number, number];
  if (rLen > 1e-12) {
    er = [rx / rLen, ry / rLen, rz / rLen];
  } else {
    const ref = frame.reference ?? (Math.abs(ez[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    const proj = ref[0] * ez[0] + ref[1] * ez[1] + ref[2] * ez[2];
    er = norm3([ref[0] - proj * ez[0], ref[1] - proj * ez[1], ref[2] - proj * ez[2]]);
  }
  const etheta = norm3(cross3(ez, er));
  return [er, etheta, ez];
}

/**
 * Transforms a symmetric 3x3 tensor `t` into cylindrical components `(r, theta, z)`:
 * returns row-major 3x3 `[rr, rθ, rz, rθ, θθ, θz, rz, θz, zz]`.
 */
export function transformTensorCylindrical(
  t: number[],
  pos: [number, number, number],
  frame: CylindricalFrame = {}
): number[] {
  const [er, et, ez] = cylindricalBasis(pos, frame);
  const R = [
    er[0], er[1], er[2],
    et[0], et[1], et[2],
    ez[0], ez[1], ez[2],
  ];
  // M = R * t
  const M = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      M[i * 3 + j] = R[i * 3] * t[j] + R[i * 3 + 1] * t[3 + j] + R[i * 3 + 2] * t[6 + j];
    }
  }
  // out = M * R^T
  const out = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[i * 3 + j] = M[i * 3] * R[j * 3] + M[i * 3 + 1] * R[j * 3 + 1] + M[i * 3 + 2] * R[j * 3 + 2];
    }
  }
  return out;
}

export interface TensorInvariantsParams {
  variable: string;
  kind?: "Nodal" | "Elemental" | "Conditional";
  layout?: TensorLayout;
  shear?: TensorShear;
  invariants?: TensorInvariant[];
  cylindrical?: CylindricalFrame;
  /** When true, compute principal-direction glyph arrays for the viewer. */
  includePrincipalGlyphs?: boolean;
  /** Adds `<prefix>ruptureRatio`: equivalent plastic strain over the critical
   * strain alpha·exp(−beta·triaxiality). `strain` names a scalar field of the
   * same kind; alpha is the material's, beta defaults to 1.5. */
  rupture?: { strain: string; alpha: number; beta?: number };
  /** Adds `<prefix>rebarX/Y/Z` (steel ratios, from `yieldStrength`) and/or
   * `<prefix>mohrCoulomb` (from `cohesion` and `frictionAngle` in degrees). */
  concrete?: { yieldStrength?: number; cohesion?: number; frictionAngle?: number };
  /** Name prefix for derived fields (defaults to `${variable}_`). */
  prefix?: string;
}

export interface PrincipalGlyphData {
  /** 3 floats per stick (anchor x,y,z). Up to 3 sticks per entity. */
  points: Float32Array;
  /** 3 floats per stick (unit principal direction). */
  axes: Float32Array;
  /** 1 float per stick (signed principal value: >0 tension, <0 compression). */
  values: Float32Array;
  count: number;
}

export interface TensorInvariantsResult {
  /** Model with the derived fields attached (used by `mesh_derive`). */
  model: MdpaModel;
  /** Newly created derived FieldData entries. */
  fields: FieldData[];
  /** Optional principal-direction glyph arrays for viewer rendering. */
  principalGlyphs?: PrincipalGlyphData;
  summary: string;
}

function scaledDimensions(
  from: FieldDimensions | undefined,
  power: number
): FieldDimensions | undefined {
  if (!from) return undefined;
  return {
    exponents: from.exponents.map((e) => e * power),
    ...(from.convertedFrom ? { convertedFrom: from.convertedFrom } : {}),
  };
}

function entityPositions(
  model: MdpaModel,
  kind: "Nodal" | "Elemental" | "Conditional",
  ids: Int32Array
): Float64Array {
  const out = new Float64Array(ids.length * 3);
  const nodeIdx = new Map<number, number>();
  for (let i = 0; i < model.nodeIds.length; i++) nodeIdx.set(model.nodeIds[i], i);
  if (kind === "Nodal") {
    for (let i = 0; i < ids.length; i++) {
      const idx = nodeIdx.get(ids[i]);
      if (idx !== undefined) {
        out[i * 3] = model.coords[idx * 3];
        out[i * 3 + 1] = model.coords[idx * 3 + 1];
        out[i * 3 + 2] = model.coords[idx * 3 + 2];
      }
    }
    return out;
  }
  const blockKind = kind === "Elemental" ? "Elements" : "Conditions";
  const centroids = new Map<number, [number, number, number]>();
  for (const block of model.blocks) {
    if (block.kind !== blockKind) continue;
    const stride = block.stride;
    for (let e = 0; e < block.entityIds.length; e++) {
      let sx = 0, sy = 0, sz = 0, count = 0;
      const base = e * stride;
      for (let k = 0; k < stride; k++) {
        const idx = nodeIdx.get(block.connectivity[base + k]);
        if (idx !== undefined) {
          sx += model.coords[idx * 3];
          sy += model.coords[idx * 3 + 1];
          sz += model.coords[idx * 3 + 2];
          count++;
        }
      }
      if (count > 0) centroids.set(block.entityIds[e], [sx / count, sy / count, sz / count]);
    }
  }
  for (let i = 0; i < ids.length; i++) {
    const c = centroids.get(ids[i]);
    if (c) {
      out[i * 3] = c[0];
      out[i * 3 + 1] = c[1];
      out[i * 3 + 2] = c[2];
    }
  }
  return out;
}

export interface ResolvedTensorInvariants {
  kind: "Nodal" | "Elemental" | "Conditional";
  src: FieldData;
  layout: TensorLayout;
  shear: TensorShear;
  invariants: TensorInvariant[];
  prefix: string;
}

/** Validates the source/layout/spec and resolves the defaults shared by both kernels. */
export function resolveTensorInvariantsParams(
  model: MdpaModel,
  params: TensorInvariantsParams
): ResolvedTensorInvariants {
  const kind = params.kind ?? "Nodal";
  const src = model.fields.find((f) => f.kind === kind && f.variable === params.variable);
  if (!src) {
    throw new Error(`No ${kind} field "${params.variable}" found.`);
  }
  const layout = params.layout ?? defaultTensorLayout(src.components);
  if (!layout) {
    throw new Error(
      `Field "${src.variable}" has ${src.components} components; supply an explicit tensor layout.`
    );
  }
  const shear = params.shear ?? "tensor";
  const invariants: TensorInvariant[] = params.invariants?.length ? params.invariants : ["vonMises"];
  for (const inv of invariants) {
    const err = validateTensorSpec({ layout, invariant: inv, shear });
    if (err) throw new Error(err);
  }
  const ix = layoutIndices(layout);
  const width = layoutWidth(layout);
  if (width !== undefined && src.components !== width) {
    throw new Error(`Tensor layout ${layout} needs a ${width}-component field; this field has ${src.components}.`);
  }
  for (const i of [ix.xx, ix.yy, ix.zz, ix.xy, ix.yz, ix.xz]) {
    if (i !== undefined && i >= src.components) {
      throw new Error(`Tensor component index ${i} is outside this ${src.components}-component field.`);
    }
  }
  return { kind, src, layout, shear, invariants, prefix: params.prefix ?? `${src.variable}_` };
}

export interface TensorInvariantsKernelOutput {
  invariantValues: Float64Array[];
  cylindricalValues?: Float64Array;
  principalGlyphs?: PrincipalGlyphData;
}

/** Runtime-agnostic kernel seam (roadmap item 87 follow-up): the Rust/WASM builder implements this. */
export interface TensorInvariantsKernel {
  compute(model: MdpaModel, params: TensorInvariantsParams): TensorInvariantsKernelOutput;
}

function assembleTensorResult(
  model: MdpaModel,
  resolved: ResolvedTensorInvariants,
  params: TensorInvariantsParams,
  out: TensorInvariantsKernelOutput
): TensorInvariantsResult {
  const { kind, src, invariants, prefix } = resolved;
  let outModel = model;
  const createdFields: FieldData[] = [];
  const attach = (f: FieldData) => {
    createdFields.push(f);
    const fields = outModel.fields.filter((x) => !(x.kind === f.kind && x.variable === f.variable));
    fields.push(f);
    outModel = { ...outModel, fields };
  };
  if (out.cylindricalValues) {
    attach({
      kind,
      variable: `${prefix}CYL`,
      components: 6,
      ids: new Int32Array(src.ids),
      values: out.cylindricalValues,
      ...(src.dimensions ? { dimensions: src.dimensions } : {}),
    });
  }
  for (let k = 0; k < invariants.length; k++) {
    const inv = invariants[k];
    const dims = scaledDimensions(src.dimensions, invariantUnitPower(inv));
    attach({
      kind,
      variable: `${prefix}${inv}`,
      components: 1,
      ids: new Int32Array(src.ids),
      values: out.invariantValues[k],
      ...(dims ? { dimensions: dims } : {}),
    });
  }
  const principalGlyphs: PrincipalGlyphData | undefined = params.includePrincipalGlyphs ? out.principalGlyphs : undefined;
  return {
    model: outModel,
    fields: createdFields,
    ...(principalGlyphs ? { principalGlyphs } : {}),
    summary: createdFields.map((f) => f.variable).join(", "),
  };
}

/**
 * Computes derived scalar invariant fields (and optional cylindrical tensor
 * components and principal-direction glyphs) from a tensor field on `model`.
 */
export function computeTensorInvariants(
  model: MdpaModel,
  params: TensorInvariantsParams,
  kernel?: TensorInvariantsKernel
): TensorInvariantsResult {
  if (!kernel) return computeTensorInvariantsTs(model, params);
  const resolved = resolveTensorInvariantsParams(model, params);
  // The kernel has no triaxiality of its own: it is derived from the two invariants it has.
  const asked = resolved.invariants;
  const computed = [...new Set(asked.flatMap((i): TensorInvariant[] => (i === "triaxiality" ? ["hydrostatic", "vonMises"] : [i])))];
  const out = kernel.compute(model, { ...params, invariants: computed });
  const buffer = (i: TensorInvariant) => out.invariantValues[computed.indexOf(i)];
  const invariantValues = asked.map((i) =>
    i === "triaxiality" ? buffer("hydrostatic").map((m, k) => triaxialityOf(m, buffer("vonMises")[k])) : buffer(i)
  );
  return withConcreteFields(withRuptureRatio(assembleTensorResult(model, resolved, params, { ...out, invariantValues }), resolved, params), resolved, params);
}

/** Appends the reinforcement and Mohr-Coulomb fields `params.concrete` asks for. */
function withConcreteFields(
  result: TensorInvariantsResult,
  resolved: ResolvedTensorInvariants,
  params: TensorInvariantsParams
): TensorInvariantsResult {
  if (!params.concrete) return result;
  const { yieldStrength: fy, cohesion, frictionAngle: angle } = params.concrete;
  const rebar = fy !== undefined;
  const mohr = cohesion !== undefined || angle !== undefined;
  if (rebar && !(fy > 0 && Number.isFinite(fy))) throw new Error("concrete.yieldStrength must be positive.");
  if (mohr && !(cohesion !== undefined && angle !== undefined && cohesion >= 0 && angle >= 0 && angle < 90)) {
    throw new Error("Mohr-Coulomb needs both concrete.cohesion (0 or more) and concrete.frictionAngle (0 to 90 degrees).");
  }
  if (!rebar && !mohr) throw new Error("concrete needs yieldStrength, or cohesion and frictionAngle.");
  const { kind, src, layout, shear, prefix } = resolved;
  const ix = layoutIndices(layout);
  const missing = (["zz", "yz", "xz"] as const).filter((k) => ix[k] === undefined);
  if (missing.length) {
    throw new Error(`"${src.variable}" has no ${missing.join(", ")} component(s), which the concrete results need.`);
  }
  const names = [...(rebar ? ["rebarX", "rebarY", "rebarZ"] : []), ...(mohr ? ["mohrCoulomb"] : [])];
  const values = names.map(() => new Float64Array(src.ids.length));
  for (let i = 0; i < src.ids.length; i++) {
    const t = tensorFromTuple(src.values.subarray(i * src.components, (i + 1) * src.components), layout, shear);
    const row: number[] = [];
    if (rebar) row.push(...(t ? reinforcementRatios(t, fy) : [NaN, NaN, NaN]));
    if (mohr) {
      const p = t && principalValues(t);
      row.push(p ? mohrCoulombStress(p[0], p[2], cohesion!, angle!) : NaN);
    }
    row.forEach((v, k) => (values[k][i] = v));
  }
  const added: FieldData[] = names.map((name, k) => ({
    kind,
    variable: `${prefix}${name}`,
    components: 1,
    ids: new Int32Array(src.ids),
    values: values[k],
    // A ratio has no unit; the Mohr-Coulomb stress keeps the stress's.
    ...(name === "mohrCoulomb" && src.dimensions ? { dimensions: src.dimensions } : {}),
  }));
  const fields = result.model.fields.filter((f) => !added.some((a) => a.kind === f.kind && a.variable === f.variable));
  return {
    ...result,
    model: { ...result.model, fields: [...fields, ...added] },
    fields: [...result.fields, ...added],
    summary: `${result.summary}, ${added.map((f) => f.variable).join(", ")}${rebar ? " (pointwise stress result, not a design-code check: no cover, spacing, crack width or minimum steel)" : ""}`,
  };
}

/** Appends the ductile-rupture ratio when `params.rupture` asks for it. */
function withRuptureRatio(
  result: TensorInvariantsResult,
  resolved: ResolvedTensorInvariants,
  params: TensorInvariantsParams
): TensorInvariantsResult {
  if (!params.rupture) return result;
  const { strain, alpha, beta = 1.5 } = params.rupture;
  if (!(typeof alpha === "number" && alpha > 0 && Number.isFinite(beta))) {
    throw new Error("rupture needs a positive alpha and, optionally, a finite beta.");
  }
  const { kind, prefix } = resolved;
  const triax = result.fields.find((f) => f.variable === `${prefix}triaxiality`);
  if (!triax) throw new Error('rupture needs "triaxiality" among the invariants.');
  const plastic = result.model.fields.find((f) => f.kind === kind && f.variable === strain);
  if (!plastic || plastic.components !== 1) {
    throw new Error(`The rupture ratio needs a scalar ${kind} plastic-strain field; "${strain}" is not one.`);
  }
  const strainOf = new Map<number, number>();
  for (let i = 0; i < plastic.ids.length; i++) strainOf.set(plastic.ids[i], plastic.values[i]);
  const values = triax.values.map((t, i) => (strainOf.get(triax.ids[i]) ?? NaN) / (alpha * Math.exp(-beta * t)));
  const field: FieldData = { kind, variable: `${prefix}ruptureRatio`, components: 1, ids: new Int32Array(triax.ids), values };
  const fields = result.model.fields.filter((f) => !(f.kind === kind && f.variable === field.variable));
  return {
    ...result,
    model: { ...result.model, fields: [...fields, field] },
    fields: [...result.fields, field],
    summary: `${result.summary}, ${field.variable}`,
  };
}

export function computeTensorInvariantsTs(
  model: MdpaModel,
  params: TensorInvariantsParams
): TensorInvariantsResult {
  const resolved = resolveTensorInvariantsParams(model, params);
  const { kind, src, layout, shear, invariants, prefix } = resolved;

  const n = src.ids.length;
  const w = src.components;
  const needPositions = Boolean(params.cylindrical || params.includePrincipalGlyphs);
  const positions = needPositions ? entityPositions(model, kind, src.ids) : undefined;

  const invBuffers = invariants.map(() => new Float64Array(n));
  const cylBuffer = params.cylindrical ? new Float64Array(n * 6) : undefined;

  const glyphPoints: number[] = [];
  const glyphAxes: number[] = [];
  const glyphValues: number[] = [];

  for (let i = 0; i < n; i++) {
    const tuple = src.values.subarray(i * w, i * w + w);
    let t = tensorFromTuple(tuple, layout, shear);
    if (!t) {
      for (let k = 0; k < invariants.length; k++) invBuffers[k][i] = NaN;
      if (cylBuffer) cylBuffer.fill(NaN, i * 6, i * 6 + 6);
      continue;
    }

    if (params.cylindrical && positions) {
      const pos: [number, number, number] = [
        positions[i * 3],
        positions[i * 3 + 1],
        positions[i * 3 + 2],
      ];
      t = transformTensorCylindrical(t, pos, params.cylindrical);
      if (cylBuffer) {
        // Voigt order [rr, theta-theta, zz, r-theta, theta-z, r-z]
        cylBuffer[i * 6] = t[0];
        cylBuffer[i * 6 + 1] = t[4];
        cylBuffer[i * 6 + 2] = t[8];
        cylBuffer[i * 6 + 3] = t[1];
        cylBuffer[i * 6 + 4] = t[5];
        cylBuffer[i * 6 + 5] = t[2];
      }
    }

    for (let k = 0; k < invariants.length; k++) {
      invBuffers[k][i] = invariantOf(t, invariants[k]);
    }

    if (params.includePrincipalGlyphs && positions) {
      const pd = principalDirections(t);
      const px = positions[i * 3];
      const py = positions[i * 3 + 1];
      const pz = positions[i * 3 + 2];
      for (let d = 0; d < 3; d++) {
        const val = pd.values[d];
        if (!Number.isFinite(val) || Math.abs(val) === 0) continue;
        const vec = pd.vectors[d];
        glyphPoints.push(px, py, pz);
        glyphAxes.push(vec[0], vec[1], vec[2]);
        glyphValues.push(val);
      }
    }
  }

  let outModel = model;
  const createdFields: FieldData[] = [];
  const attach = (f: FieldData) => {
    createdFields.push(f);
    const fields = outModel.fields.filter((x) => !(x.kind === f.kind && x.variable === f.variable));
    fields.push(f);
    outModel = { ...outModel, fields };
  };

  if (cylBuffer) {
    attach({
      kind,
      variable: `${prefix}CYL`,
      components: 6,
      ids: new Int32Array(src.ids),
      values: cylBuffer,
      ...(src.dimensions ? { dimensions: src.dimensions } : {}),
    });
  }

  for (let k = 0; k < invariants.length; k++) {
    const inv = invariants[k];
    const dims = scaledDimensions(src.dimensions, invariantUnitPower(inv));
    attach({
      kind,
      variable: `${prefix}${inv}`,
      components: 1,
      ids: new Int32Array(src.ids),
      values: invBuffers[k],
      ...(dims ? { dimensions: dims } : {}),
    });
  }

  const principalGlyphs: PrincipalGlyphData | undefined = params.includePrincipalGlyphs
    ? {
        points: Float32Array.from(glyphPoints),
        axes: Float32Array.from(glyphAxes),
        values: Float32Array.from(glyphValues),
        count: glyphValues.length,
      }
    : undefined;

  return withConcreteFields(withRuptureRatio({
    model: outModel,
    fields: createdFields,
    ...(principalGlyphs ? { principalGlyphs } : {}),
    summary: createdFields.map((f) => f.variable).join(", "),
  }, resolved, params), resolved, params);
}

/**
 * Resolves a derived tensor variable name such as `STRESS:vonMises` or
 * `STRESS_vonMises` for `mesh_probe` when that exact field name is not
 * already stored on `model`. Returns the (possibly augmented) model and
 * the concrete Nodal field variable name to probe.
 */
export function resolveDerivedTensorForProbe(
  model: MdpaModel,
  variable: string,
  kernel?: TensorInvariantsKernel
): { model: MdpaModel; variable: string } {
  if (model.fields.some((f) => f.kind === "Nodal" && f.variable === variable)) {
    return { model, variable };
  }
  for (const inv of TENSOR_INVARIANTS) {
    for (const sep of [":", "_"]) {
      const suffix = `${sep}${inv}`;
      if (!variable.endsWith(suffix)) continue;
      const base = variable.slice(0, -suffix.length);
      const src = model.fields.find((f) => f.kind === "Nodal" && f.variable === base);
      if (!src) continue;
      const derivedName = `${base}_${inv}`;
      const res = computeTensorInvariants(model, {
        variable: base,
        kind: "Nodal",
        invariants: [inv],
        prefix: `${base}_`,
      }, kernel);
      return { model: res.model, variable: derivedName };
    }
  }
  return { model, variable };
}
