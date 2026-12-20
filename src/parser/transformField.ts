/**
 * Results in a user coordinate system (roadmap item 97).
 *
 * Pure module (no vscode / DOM / wasm): re-expresses a 2/3-component vector
 * field or a symmetric 3x3 tensor field (with caller-supplied layout, never
 * inferred) in a Cartesian or cylindrical user coordinate system, writing a
 * new field with the frame recorded in `provenance`.
 */

import {
  cylindricalBasis,
  tensorFromTuple,
  validateTensorSpec,
  type CylindricalFrame,
  type TensorLayout,
  type TensorShear,
} from "./tensorInvariants";
import type { FieldBlockKind, FieldData, MdpaModel } from "./types";

export interface CartesianFrame {
  type: "cartesian";
  name?: string;
  origin?: [number, number, number];
  xAxis: [number, number, number];
  yAxis: [number, number, number];
  zAxis?: [number, number, number];
}

export interface CylindricalUserFrame extends CylindricalFrame {
  type: "cylindrical";
  name?: string;
}

export type CoordinateFrame = CartesianFrame | CylindricalUserFrame;

export interface TransformFieldParams {
  variable: string;
  kind?: FieldBlockKind;
  frame: CoordinateFrame;
  /** Required for tensor fields; never inferred from field name or width. */
  layout?: TensorLayout;
  shear?: TensorShear;
  /** Output field name (defaults to `${variable}_${frame.name || frame.type}`). */
  output?: string;
}

export interface TransformFieldResult {
  output: string;
  kind: FieldBlockKind;
  components: number;
  transformed: number;
  gaps: number;
  provenance: string;
  summary: string;
}

function isVec3(v: unknown): v is [number, number, number] {
  return Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));
}

function norm3(v: [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function validateCoordinateFrame(frame: unknown): string | undefined {
  if (!frame || typeof frame !== "object") return "frame must be an object.";
  const f = frame as Record<string, unknown>;
  if (f.origin !== undefined && !isVec3(f.origin)) {
    return "frame.origin must be [x, y, z] of finite numbers.";
  }
  if (f.type === "cartesian") {
    if (!isVec3(f.xAxis)) return "cartesian frame.xAxis must be [x, y, z] of finite numbers.";
    if (!isVec3(f.yAxis)) return "cartesian frame.yAxis must be [x, y, z] of finite numbers.";
    const lx = Math.hypot(f.xAxis[0], f.xAxis[1], f.xAxis[2]);
    if (lx <= 1e-12) return "cartesian frame.xAxis must be non-zero.";
    const e1 = norm3(f.xAxis);
    const proj = dot3(f.yAxis, e1);
    const yOrth: [number, number, number] = [
      f.yAxis[0] - proj * e1[0],
      f.yAxis[1] - proj * e1[1],
      f.yAxis[2] - proj * e1[2],
    ];
    if (Math.hypot(yOrth[0], yOrth[1], yOrth[2]) <= 1e-12) {
      return "cartesian frame.yAxis must not be collinear with xAxis.";
    }
    if (f.zAxis !== undefined) {
      if (!isVec3(f.zAxis)) return "cartesian frame.zAxis must be [x, y, z] of finite numbers.";
      if (Math.hypot(f.zAxis[0], f.zAxis[1], f.zAxis[2]) <= 1e-12) {
        return "cartesian frame.zAxis must be non-zero.";
      }
    }
    return undefined;
  }
  if (f.type === "cylindrical") {
    if (f.axis !== undefined) {
      if (!isVec3(f.axis)) return "cylindrical frame.axis must be [x, y, z] of finite numbers.";
      if (Math.hypot(f.axis[0], f.axis[1], f.axis[2]) <= 1e-12) {
        return "cylindrical frame.axis must be non-zero.";
      }
    }
    if (f.reference !== undefined) {
      if (!isVec3(f.reference)) return "cylindrical frame.reference must be [x, y, z] of finite numbers.";
      const ez = norm3(isVec3(f.axis) ? f.axis : [0, 0, 1]);
      const proj = dot3(f.reference, ez);
      const rOrth: [number, number, number] = [
        f.reference[0] - proj * ez[0],
        f.reference[1] - proj * ez[1],
        f.reference[2] - proj * ez[2],
      ];
      if (Math.hypot(rOrth[0], rOrth[1], rOrth[2]) <= 1e-12) {
        return "cylindrical frame.reference must not be collinear with axis.";
      }
    }
    return undefined;
  }
  return 'frame.type must be "cartesian" or "cylindrical".';
}

function cartesianBasis(frame: CartesianFrame): [[number, number, number], [number, number, number], [number, number, number]] {
  const e1 = norm3(frame.xAxis);
  const proj = dot3(frame.yAxis, e1);
  const e2 = norm3([
    frame.yAxis[0] - proj * e1[0],
    frame.yAxis[1] - proj * e1[1],
    frame.yAxis[2] - proj * e1[2],
  ]);
  const e3 = frame.zAxis ? norm3(frame.zAxis) : norm3(cross3(e1, e2));
  return [e1, e2, e3];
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
        ? `No ${kind} field named "${variable}" for transformField.`
        : `No field named "${variable}" for transformField.`,
    };
  }
  if (matches.length > 1) {
    return {
      problem: `Multiple fields named "${variable}" (${matches.map((f) => f.kind).join(", ")}); specify kind.`,
    };
  }
  return { field: matches[0] };
}

function entityPositions(model: MdpaModel, kind: FieldBlockKind): Map<number, [number, number, number]> {
  const pos = new Map<number, [number, number, number]>();
  if (kind === "Nodal") {
    for (let i = 0; i < model.nodeCount; i++) {
      pos.set(model.nodeIds[i], [
        model.coords[i * 3],
        model.coords[i * 3 + 1],
        model.coords[i * 3 + 2],
      ]);
    }
    return pos;
  }
  const nodeIndex = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) nodeIndex.set(model.nodeIds[i], i);
  for (const block of model.blocks) {
    if (kind === "Elemental" && block.kind !== "Elements" && block.kind !== "Geometries") continue;
    if (kind === "Conditional" && block.kind !== "Conditions") continue;
    for (let i = 0; i < block.count; i++) {
      let sx = 0, sy = 0, sz = 0, n = 0;
      const base = i * block.stride;
      for (let k = 0; k < block.stride; k++) {
        const idx = nodeIndex.get(block.connectivity[base + k]);
        if (idx !== undefined) {
          sx += model.coords[idx * 3];
          sy += model.coords[idx * 3 + 1];
          sz += model.coords[idx * 3 + 2];
          n++;
        }
      }
      if (n > 0) pos.set(block.entityIds[i], [sx / n, sy / n, sz / n]);
    }
  }
  return pos;
}

function rotateTensorBasis(
  t: number[],
  e1: [number, number, number],
  e2: [number, number, number],
  e3: [number, number, number]
): number[] {
  const R = [
    e1[0], e1[1], e1[2],
    e2[0], e2[1], e2[2],
    e3[0], e3[1], e3[2],
  ];
  const M = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      M[i * 3 + j] = R[i * 3] * t[j] + R[i * 3 + 1] * t[3 + j] + R[i * 3 + 2] * t[6 + j];
    }
  }
  const out = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[i * 3 + j] = M[i * 3] * R[j * 3] + M[i * 3 + 1] * R[j * 3 + 1] + M[i * 3 + 2] * R[j * 3 + 2];
    }
  }
  return out;
}

export type TransformBasis = [
  [number, number, number],
  [number, number, number],
  [number, number, number],
];

export interface TransformFieldResolved {
  isTensor: boolean;
  outComponents: number;
  layout?: TensorLayout;
  shear: TensorShear;
  fixedBasis?: TransformBasis;
}

export interface TransformFieldKernel {
  transform(
    model: MdpaModel,
    field: FieldData,
    params: TransformFieldParams,
    resolved: TransformFieldResolved
  ): {
    values: Float64Array;
    transformed: number;
    gaps: number;
    problem?: string;
  };
}

export function transformFieldModel(
  model: MdpaModel,
  params: TransformFieldParams,
  kernel?: TransformFieldKernel
): { model: MdpaModel; result: TransformFieldResult } | { problem: string } {
  if (!kernel) return transformFieldModelTs(model, params);
  if (!params.variable || typeof params.variable !== "string") {
    return { problem: "transformField needs a field variable name." };
  }
  const frameErr = validateCoordinateFrame(params.frame);
  if (frameErr) return { problem: frameErr };
  const resolved = resolveField(model, params.variable, params.kind);
  if ("problem" in resolved) return resolved;
  const { field } = resolved;
  const isTensor = params.layout !== undefined;
  if (isTensor) {
    const tErr = validateTensorSpec({
      layout: params.layout,
      invariant: "vonMises",
      ...(params.shear ? { shear: params.shear } : {}),
    });
    if (tErr) return { problem: tErr };
  } else if (field.components !== 2 && field.components !== 3) {
    if (field.components === 4 || field.components === 6 || field.components === 9) {
      return {
        problem: `Field "${field.variable}" has ${field.components} components; supply tensor layout explicitly for transformField (never inferred).`,
      };
    }
    return {
      problem: `transformField supports 2- or 3-component vectors or tensor fields with an explicit layout, not ${field.components} component(s).`,
    };
  }
  const outComponents = isTensor ? (params.layout === "full3x3" ? 9 : 6) : 3;
  const frameLabel = params.frame.name?.trim() || params.frame.type;
  const output = params.output?.trim() || `${field.variable}_${frameLabel}`;
  const fixedBasis =
    params.frame.type === "cartesian" ? cartesianBasis(params.frame) : undefined;
  const shear: TensorShear = params.shear ?? "tensor";
  const out = kernel.transform(model, field, params, {
    isTensor,
    outComponents,
    layout: params.layout,
    shear,
    fixedBasis,
  });
  if (out.problem !== undefined) return { problem: out.problem };
  const provenance =
    params.frame.type === "cartesian"
      ? `transformField(${field.variable}, cartesian x=[${params.frame.xAxis.join(",")}] y=[${params.frame.yAxis.join(",")}])`
      : `transformField(${field.variable}, cylindrical origin=[${(params.frame.origin ?? [0, 0, 0]).join(",")}] axis=[${(params.frame.axis ?? [0, 0, 1]).join(",")}])`;
  const outField: FieldData = {
    kind: field.kind,
    variable: output,
    components: outComponents,
    numericType: field.numericType ?? "float",
    ...(field.dimensions
      ? {
          dimensions: {
            exponents: field.dimensions.exponents.slice(),
            ...(field.dimensions.reference
              ? { reference: field.dimensions.reference }
              : {}),
            ...(field.dimensions.convertedFrom
              ? { convertedFrom: field.dimensions.convertedFrom }
              : {}),
          },
        }
      : {}),
    provenance,
    ids: new Int32Array(field.ids),
    values: out.values,
  };
  const fields = model.fields.filter(
    (f) => !(f.kind === field.kind && f.variable === output)
  );
  fields.push(outField);
  const summary = `Transformed ${out.transformed} ${field.kind} row(s) of "${field.variable}" into ${params.frame.type} frame "${output}" (${out.gaps} gap(s)).`;
  return {
    model: { ...model, fields, diagnostics: [] },
    result: {
      output,
      kind: field.kind,
      components: outComponents,
      transformed: out.transformed,
      gaps: out.gaps,
      provenance,
      summary,
    },
  };
}

export function transformFieldModelTs(
  model: MdpaModel,
  params: TransformFieldParams
): { model: MdpaModel; result: TransformFieldResult } | { problem: string } {
  if (!params.variable || typeof params.variable !== "string") {
    return { problem: "transformField needs a field variable name." };
  }
  const frameErr = validateCoordinateFrame(params.frame);
  if (frameErr) return { problem: frameErr };

  const resolved = resolveField(model, params.variable, params.kind);
  if ("problem" in resolved) return resolved;
  const { field } = resolved;

  const isTensor = params.layout !== undefined;
  if (isTensor) {
    const tErr = validateTensorSpec({
      layout: params.layout,
      invariant: "vonMises",
      ...(params.shear ? { shear: params.shear } : {}),
    });
    if (tErr) return { problem: tErr };
  } else if (field.components !== 2 && field.components !== 3) {
    if (field.components === 4 || field.components === 6 || field.components === 9) {
      return {
        problem: `Field "${field.variable}" has ${field.components} components; supply tensor layout explicitly for transformField (never inferred).`,
      };
    }
    return {
      problem: `transformField supports 2- or 3-component vectors or tensor fields with an explicit layout, not ${field.components} component(s).`,
    };
  }

  const outComponents = isTensor ? (params.layout === "full3x3" ? 9 : 6) : 3;
  const frameLabel = params.frame.name?.trim() || params.frame.type;
  const output = params.output?.trim() || `${field.variable}_${frameLabel}`;

  const fixedBasis = params.frame.type === "cartesian" ? cartesianBasis(params.frame) : undefined;
  const posById = params.frame.type === "cylindrical" ? entityPositions(model, field.kind) : undefined;

  const count = field.ids.length;
  const outValues = new Float64Array(count * outComponents);
  const w = field.components;
  const tuple = new Float64Array(w);
  const shear: TensorShear = params.shear ?? "tensor";

  let transformed = 0;
  let gaps = 0;

  for (let i = 0; i < count; i++) {
    const id = field.ids[i];
    const base = i * w;
    const outBase = i * outComponents;
    let basis: [[number, number, number], [number, number, number], [number, number, number]];
    if (fixedBasis) {
      basis = fixedBasis;
    } else {
      const pos = posById!.get(id);
      if (!pos) {
        outValues.fill(Number.NaN, outBase, outBase + outComponents);
        gaps++;
        continue;
      }
      basis = cylindricalBasis(pos, params.frame as CylindricalUserFrame);
    }

    if (isTensor) {
      for (let c = 0; c < w; c++) tuple[c] = field.values[base + c];
      let t: number[] | undefined;
      try {
        t = tensorFromTuple(tuple, params.layout!, shear);
      } catch (err) {
        return { problem: err instanceof Error ? err.message : String(err) };
      }
      if (!t) {
        outValues.fill(Number.NaN, outBase, outBase + outComponents);
        gaps++;
        continue;
      }
      const rot = rotateTensorBasis(t, basis[0], basis[1], basis[2]);
      if (outComponents === 9) {
        for (let k = 0; k < 9; k++) outValues[outBase + k] = rot[k];
      } else {
        // Voigt [11, 22, 33, 12, 23, 13]
        outValues[outBase + 0] = rot[0];
        outValues[outBase + 1] = rot[4];
        outValues[outBase + 2] = rot[8];
        outValues[outBase + 3] = rot[1];
        outValues[outBase + 4] = rot[5];
        outValues[outBase + 5] = rot[2];
      }
      transformed++;
    } else {
      const vx = field.values[base];
      const vy = field.values[base + 1];
      const vz = w === 3 ? field.values[base + 2] : 0;
      if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) {
        outValues.fill(Number.NaN, outBase, outBase + outComponents);
        gaps++;
        continue;
      }
      const v: [number, number, number] = [vx, vy, vz];
      outValues[outBase + 0] = dot3(v, basis[0]);
      outValues[outBase + 1] = dot3(v, basis[1]);
      outValues[outBase + 2] = dot3(v, basis[2]);
      transformed++;
    }
  }

  const provenance =
    params.frame.type === "cartesian"
      ? `transformField(${field.variable}, cartesian x=[${params.frame.xAxis.join(",")}] y=[${params.frame.yAxis.join(",")}])`
      : `transformField(${field.variable}, cylindrical origin=[${(params.frame.origin ?? [0, 0, 0]).join(",")}] axis=[${(params.frame.axis ?? [0, 0, 1]).join(",")}])`;

  const outField: FieldData = {
    kind: field.kind,
    variable: output,
    components: outComponents,
    numericType: field.numericType ?? "float",
    ...(field.dimensions
      ? {
          dimensions: {
            exponents: field.dimensions.exponents.slice(),
            ...(field.dimensions.reference ? { reference: field.dimensions.reference } : {}),
            ...(field.dimensions.convertedFrom ? { convertedFrom: field.dimensions.convertedFrom } : {}),
          },
        }
      : {}),
    provenance,
    ids: new Int32Array(field.ids),
    values: outValues,
  };

  const fields = model.fields.filter((f) => !(f.kind === field.kind && f.variable === output));
  fields.push(outField);

  const summary = `Transformed ${transformed} ${field.kind} row(s) of "${field.variable}" into ${params.frame.type} frame "${output}" (${gaps} gap(s)).`;
  return {
    model: { ...model, fields, diagnostics: [] },
    result: {
      output,
      kind: field.kind,
      components: outComponents,
      transformed,
      gaps,
      provenance,
      summary,
    },
  };
}
