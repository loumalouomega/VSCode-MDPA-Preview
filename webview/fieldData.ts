// Webview-side helpers over a parsed FieldData: id→value lookups and the scalar
// range that drives colormaps, legends and the isosurface slider. For vector
// fields the "scalar" defaults to magnitude but can be switched to a single
// X/Y/Z component (see FieldComponent in src/parser/fieldScalars.ts).

import { FieldData } from "../src/parser/types";
import type { IntegrationPointField } from "../src/parser/gaussPoints";
import { FieldComponent, componentScalar, computeFieldRange } from "../src/parser/fieldScalars";
import { isSymmetricTensorField } from "../src/parser/tensorInvariants";

export interface FieldInfo {
  field: FieldData;
  key: string; // `${kind}:${variable}`
  isVector: boolean;
  isTensor?: boolean;
  indexById: Map<number, number>;
  scalarMin: number;
  scalarMax: number;
  /** Per-component [min,max], memoized lazily; index 0=mag,1=X,2=Y,3=Z. */
  rangeCache: [number, number][];
  /** Set by main.ts per model message: does a Variables row claim this field? */
  hasVariableRow?: boolean;
  /** A viewer-only field recovered from nodal reactions (roadmap item 45): not in the model, never saved. */
  recovered?: boolean;
  /** Note shown in the Field panel for a viewer-only derived field (replaces the "recovered" sentence). */
  derivedNote?: string;
  /** Staged delivery: the rows have not arrived yet; lookups are empty and the range is a placeholder. */
  pending?: boolean;
  /** Backing IntegrationPointField when this Elemental field represents Gauss-point data (roadmap item 47). */
  integrationField?: IntegrationPointField;
}

export function fieldKey(field: FieldData): string {
  return `${field.kind}:${field.variable}`;
}

function componentSlot(component: FieldComponent): number {
  return component === "mag" ? 0 : component + 1;
}

export function buildFieldInfo(field: FieldData): FieldInfo {
  const isVector = field.components > 1;
  const isTensor = isSymmetricTensorField(field);
  if (field.pendingRows) {
    return { field, key: fieldKey(field), isVector, isTensor, indexById: new Map(), scalarMin: 0, scalarMax: 1, rangeCache: [[0, 1]], pending: true };
  }
  const indexById = new Map<number, number>();
  for (let i = 0; i < field.ids.length; i++) indexById.set(field.ids[i], i);
  const [scalarMin, scalarMax] = computeFieldRange(field, "mag");
  return {
    field,
    key: fieldKey(field),
    isVector,
    isTensor,
    indexById,
    scalarMin,
    scalarMax,
    rangeCache: [[scalarMin, scalarMax]],
  };
}

/** The data range for a given component, computed once and memoized on `info`. */
export function rangeForComponent(info: FieldInfo, component: FieldComponent = "mag"): [number, number] {
  const slot = componentSlot(component);
  const cached = info.rangeCache[slot];
  if (cached) return cached;
  const range = computeFieldRange(info.field, component);
  info.rangeCache[slot] = range;
  return range;
}

// Scalar (or magnitude/component) for an entity id, or undefined when absent.
export function scalarAt(
  info: FieldInfo,
  id: number,
  component: FieldComponent = "mag"
): number | undefined {
  const i = info.indexById.get(id);
  if (i === undefined) return undefined;
  return componentScalar(info.field, i, component);
}

// Vector components for an entity id, or undefined when absent / not a vector.
export function vectorAt(info: FieldInfo, id: number): [number, number, number] | undefined {
  if (!info.isVector) return undefined;
  const i = info.indexById.get(id);
  if (i === undefined) return undefined;
  const c = info.field.components;
  const o = i * c;
  return [
    info.field.values[o],
    c > 1 ? info.field.values[o + 1] : 0,
    c > 2 ? info.field.values[o + 2] : 0,
  ];
}

/**
 * Fields the Deformed-shape mode can warp by: a vector is a displacement, and a
 * NODAL scalar is a height (relief) along +Z (vtk.js `WarpScalar`'s idea — a 2D
 * result drawn as a surface). Elemental/Conditional scalars have no per-node
 * value to lift a point by.
 */
export function isDeformable(info: FieldInfo): boolean {
  return info.isVector || info.field.kind === "Nodal";
}
