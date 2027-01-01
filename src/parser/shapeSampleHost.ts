/**
 * Reads a nodal field at points as the solver would (shapeSample.ts), taking the
 * faster Rust sampler where both give the same: meshes of straight triangles or
 * tetrahedra. Points outside the mesh go to the nearest element either way.
 */
import { sampleNodalFieldAt } from "./meshCompareHost";
import { hasShapeFunctions, isFlatSimplexMesh, sampleByShape, type ShapeSample } from "./shapeSample";
import type { FieldData, MdpaModel } from "./types";

export type { ShapeSample };

export async function sampleAsSolved(model: MdpaModel, field: FieldData, points: Float64Array, reach?: number): Promise<ShapeSample> {
  const known = hasShapeFunctions(model);
  if (known && !isFlatSimplexMesh(model)) return sampleByShape(model, field, points, reach);
  const flat = await sampleNodalFieldAt(model, field, points);
  const out: ShapeSample = { values: flat.values, covered: flat.covered, beside: 0, furthest: 0 };
  const gaps = Array.from(flat.covered.keys()).filter((i) => !flat.covered[i]);
  if (!known || gaps.length === 0) return out;
  const near = sampleByShape(model, field, Float64Array.from(gaps.flatMap((i) => [...points.subarray(3 * i, 3 * i + 3)])), reach);
  const width = field.components;
  gaps.forEach((i, k) => {
    if (!near.covered[k]) return;
    out.covered[i] = 1;
    out.values.set(near.values.subarray(k * width, (k + 1) * width), i * width);
  });
  return { ...out, beside: near.beside, furthest: near.furthest };
}
