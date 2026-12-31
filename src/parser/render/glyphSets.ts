// Glyph layers as data (roadmap item 12): quiver arrows / face normals,
// sphere particles and beam tubes. Formerly webview/{quiver,sphereGlyph,
// beamGlyph}.ts, which built vtk.js glyph actors directly; the geometry and
// colouring decisions are unchanged and now reach either backend as a
// `GlyphSet` plus a `ScalarColoring`.

import type { ColorStop } from "../fieldScalars";
import { glyphColoring } from "./scalarColoring";
import type { GlyphArray, GlyphSet, RGB, ScalarColoring } from "./types";

export interface QuiverData {
  points: Float32Array; // x,y,z anchors
  vectors: Float32Array; // 3 per anchor
  magnitudes: Float32Array; // 1 per anchor
}

/**
 * Arrows at anchor points (nodes, cell centroids or face centroids), oriented
 * by the vector array and scaled by its magnitude: per-arrow length is
 * `scaleFactor * |vector|`.
 */
export function quiverGlyphSet(data: QuiverData, scaleFactor: number): GlyphSet {
  return {
    anchors: data.points,
    arrays: [
      { name: "vectors", values: data.vectors, components: 3, role: "vectors" },
      { name: "magnitude", values: data.magnitudes, components: 1, role: "scalars" },
    ],
    source: { kind: "arrow" },
    orientationArray: "vectors",
    scaleArray: "vectors",
    scaleMode: "magnitude",
    scaleFactor,
  };
}

/**
 * Magnitude colouring for arrows, or one flat colour. `flatColor` is for the
 * face-normal overlay, whose vectors are all unit length, so a colormap would
 * paint the whole field one hue and say nothing.
 */
export function quiverColoring(stops: ColorStop[], magMin: number, magMax: number, flatColor?: RGB): ScalarColoring {
  if (flatColor) return { kind: "flat", rgb: flatColor };
  return glyphColoring(stops, magMin, magMax, "magnitude");
}

export interface SphereGlyphData {
  /** x,y,z per particle. */
  points: Float32Array;
  /** One radius per particle, already resolved (field value or the fallback). */
  radii: Float32Array;
  /**
   * Optional per-particle scalar to colour by — a picked field component
   * (for DEM/MPM: VELOCITY magnitude, pressure, …) already divided by the
   * display unit scale so it shares the contour legend's numbers.
   */
  colorValues?: Float32Array;
  /** Name of the colour array; defaults to `fieldValue`. */
  colorName?: string;
}

/** The radius array (always the scale array) plus an optional colour array. */
function sphereArrays(data: SphereGlyphData): GlyphArray[] {
  const arrays: GlyphArray[] = [{ name: "radius", values: data.radii, components: 1, role: "scalars" }];
  if (data.colorValues && data.colorValues.length === data.radii.length) {
    arrays.push({ name: data.colorName ?? "fieldValue", values: data.colorValues, components: 1, role: "array" });
  }
  return arrays;
}

/**
 * Unit spheres scaled by each particle's radius: SCALE_BY_MAGNITUDE of a
 * 1-component array is the value itself, so the drawn radius is exactly
 * `scaleFactor * radii[i]`. No orientation — a sphere has none. A colour
 * array, when supplied, rides along as an ordinary point array selected by
 * the mapper's colouring (`sphereColoring`).
 */
export function sphereGlyphSet(data: SphereGlyphData, scaleFactor: number, resolution: number): GlyphSet {
  return {
    anchors: data.points,
    arrays: sphereArrays(data),
    source: { kind: "sphere", resolution },
    scaleArray: "radius",
    scaleMode: "magnitude",
    scaleFactor,
  };
}

/**
 * The impostor form of `sphereGlyphSet` (roadmap item 22 A): the same anchors
 * and radius array, drawn as ray-cast spheres, so there is no resolution.
 * The drawn radius is `scaleFactor * radii[i]`, exactly as for the tessellated set.
 */
export function sphereImpostorSet(data: SphereGlyphData, scaleFactor: number): GlyphSet {
  return {
    anchors: data.points,
    arrays: sphereArrays(data),
    source: { kind: "impostorSphere" },
    scaleArray: "radius",
    scaleMode: "magnitude",
    scaleFactor,
  };
}

export interface GlyphRangeColor {
  stops: ColorStop[];
  min: number;
  max: number;
}

/**
 * Colour-by-radius, or the layer's flat colour. The flat branch matters: the
 * radius array is the SCALE array, and left alone it would double as the
 * colour array and tint every particle (or tube) by its own size.
 */
export function radiusColoring(color: RGB, byRadius?: GlyphRangeColor): ScalarColoring {
  if (!byRadius) return { kind: "flat", rgb: color };
  return glyphColoring(byRadius.stops, byRadius.min, byRadius.max, "radius");
}

/**
 * Sphere colouring: by a picked field array when one is supplied, otherwise
 * by radius when asked, otherwise the layer's flat colour. The explicit
 * precedence keeps a user's By-radius toggle from silently losing to an
 * unrelated contour setting; callers pick which branch to pass.
 */
export function sphereFieldColoring(stops: ColorStop[], min: number, max: number, arrayName = "fieldValue"): ScalarColoring {
  return glyphColoring(stops, min, max, arrayName);
}

/**
 * Integration-point (Gauss-point) glyphs: uniform-radius spheres at each
 * integration point's world coordinate, colored by the `value` scalar array.
 */
export function gaussGlyphSet(points: Float32Array, values: Float32Array, radius: number): GlyphSet {
  const count = Math.floor(points.length / 3);
  const radii = new Float32Array(count);
  radii.fill(radius > 0 ? radius : 1);
  return {
    anchors: points,
    arrays: [
      { name: "radius", values: radii, components: 1, role: "scalars" },
      { name: "gpValue", values, components: 1, role: "scalars" },
    ],
    source: { kind: "impostorSphere" },
    scaleArray: "radius",
    scaleMode: "magnitude",
    scaleFactor: 1,
  };
}

export function gaussColoring(stops: ColorStop[], min: number, max: number): ScalarColoring {
  return glyphColoring(stops, min, max, "gpValue");
}

export interface BeamGlyphData {
  /** Midpoint x,y,z per cell — the glyph anchor. */
  centers: Float32Array;
  /** Endpoint-to-endpoint vector per cell: direction AND length. */
  axes: Float32Array;
  /** Section radius per cell, already resolved or defaulted. */
  radii: Float32Array;
  /** Cells in the arrays above. */
  count: number;
}

/** Per-cell outer dimensions for a non-circular profile. */
export interface BeamProfileGlyphData {
  /** Midpoint x,y,z per cell — the glyph anchor. */
  centers: Float32Array;
  /** Endpoint-to-endpoint vector per cell: direction AND length. */
  axes: Float32Array;
  /** Outer section height (local y) and width (local z) per cell. */
  heights: Float32Array;
  widths: Float32Array;
  /** Cells in the arrays above. */
  count: number;
}

/**
 * Rectangular tubes: a unit box along +X per cell, scaled per component by
 * `[length, h·thickness, w·thickness]` in its own local frame. `thickness`
 * multiplies the section only, never the length — the same knob contract as
 * `beamGlyphSet`.
 */
export function beamBoxGlyphSet(data: BeamProfileGlyphData, thickness: number): GlyphSet {
  const scales = new Float32Array(data.count * 3);
  const sizes = new Float32Array(data.count);
  for (let i = 0; i < data.count; i++) {
    const o = i * 3;
    const length = Math.hypot(data.axes[o], data.axes[o + 1], data.axes[o + 2]);
    scales[o] = length;
    scales[o + 1] = data.heights[i] * thickness;
    scales[o + 2] = data.widths[i] * thickness;
    sizes[i] = Math.max(data.heights[i], data.widths[i]) / 2;
  }
  return {
    anchors: data.centers,
    arrays: [
      { name: "axis", values: data.axes, components: 3, role: "vectors" },
      { name: "beamScale", values: scales, components: 3, role: "array" },
      { name: "radius", values: sizes, components: 1, role: "scalars" },
    ],
    source: { kind: "boxX" },
    orientationArray: "axis",
    scaleArray: "beamScale",
    scaleMode: "components",
    scaleFactor: 1,
  };
}

/**
 * I-beam tubes: the unit I section along +X per cell, scaled per component by
 * `[length, h·thickness, w·thickness]`. The unit section's flange/web
 * proportions are fixed (a display convention, stated in the Beams panel);
 * per-cell height and width come from the solved inertias.
 */
export function beamIBeamGlyphSet(data: BeamProfileGlyphData, thickness: number): GlyphSet {
  const scales = new Float32Array(data.count * 3);
  const sizes = new Float32Array(data.count);
  for (let i = 0; i < data.count; i++) {
    const o = i * 3;
    const length = Math.hypot(data.axes[o], data.axes[o + 1], data.axes[o + 2]);
    scales[o] = length;
    scales[o + 1] = data.heights[i] * thickness;
    scales[o + 2] = data.widths[i] * thickness;
    sizes[i] = Math.max(data.heights[i], data.widths[i]) / 2;
  }
  return {
    anchors: data.centers,
    arrays: [
      { name: "axis", values: data.axes, components: 3, role: "vectors" },
      { name: "beamScale", values: scales, components: 3, role: "array" },
      { name: "radius", values: sizes, components: 1, role: "scalars" },
    ],
    source: { kind: "iBeamX" },
    orientationArray: "axis",
    scaleArray: "beamScale",
    scaleMode: "components",
    scaleFactor: 1,
  };
}

/**
 * Tubes: a unit cylinder along +X per cell, anchored at the midpoint,
 * oriented by the endpoint vector and scaled per component by
 * `[length, 2r·thickness, 2r·thickness]` in its own local frame.
 *
 * `thickness` multiplies the RADIUS only, never the length — that is why it
 * is baked into the scale array instead of the scale factor: under
 * component scaling the factor multiplies all three components alike, so a
 * factor of 2 would also make every tube twice as long as its element and
 * detach it from its endpoints. The factor therefore stays 1 (the opposite of
 * the sphere layer, where the factor is the right knob).
 */
export function beamGlyphSet(data: BeamGlyphData, thickness: number, resolution: number): GlyphSet {
  const scales = new Float32Array(data.count * 3);
  for (let i = 0; i < data.count; i++) {
    const o = i * 3;
    const length = Math.hypot(data.axes[o], data.axes[o + 1], data.axes[o + 2]);
    const d = 2 * data.radii[i] * thickness;
    scales[o] = length;
    scales[o + 1] = d;
    scales[o + 2] = d;
  }
  return {
    anchors: data.centers,
    arrays: [
      // The axis drives orientation; a separate array drives scale (length and
      // thickness are independent here, unlike an arrow whose length IS the datum).
      { name: "axis", values: data.axes, components: 3, role: "vectors" },
      { name: "beamScale", values: scales, components: 3, role: "array" },
      // Colour by radius, when asked: its own 1-component array, since the
      // magnitude of `beamScale` mixes length into the value.
      { name: "radius", values: data.radii.slice(0, data.count), components: 1, role: "scalars" },
    ],
    source: { kind: "cylinderX", resolution },
    orientationArray: "axis",
    scaleArray: "beamScale",
    scaleMode: "components",
    scaleFactor: 1,
  };
}

/**
 * The impostor form of `beamGlyphSet`: a ray-cast cylinder per cell, anchored
 * at the midpoint. The stick mapper multiplies its orientation array by the
 * length itself, so the axis is normalised here and the length rides in the
 * 2-component scale array `[length, radius]`. `thickness` multiplies the
 * radius only, as in `beamGlyphSet`. A zero-length axis keeps +X (such a cell
 * is skipped upstream by `buildBeamSegments`; this only keeps the data finite).
 */
export function stickImpostorSet(data: BeamGlyphData, thickness: number): GlyphSet {
  const dirs = new Float32Array(data.count * 3);
  const scales = new Float32Array(data.count * 2);
  for (let i = 0; i < data.count; i++) {
    const o = i * 3;
    const length = Math.hypot(data.axes[o], data.axes[o + 1], data.axes[o + 2]);
    if (length > 0) {
      dirs[o] = data.axes[o] / length;
      dirs[o + 1] = data.axes[o + 1] / length;
      dirs[o + 2] = data.axes[o + 2] / length;
    } else {
      dirs[o] = 1;
    }
    scales[i * 2] = length;
    scales[i * 2 + 1] = data.radii[i] * thickness;
  }
  return {
    anchors: data.centers,
    arrays: [
      { name: "stickAxis", values: dirs, components: 3, role: "array" },
      { name: "stickScale", values: scales, components: 2, role: "array" },
      { name: "radius", values: data.radii.slice(0, data.count), components: 1, role: "scalars" },
    ],
    source: { kind: "impostorStick" },
    orientationArray: "stickAxis",
    scaleArray: "stickScale",
    scaleMode: "components",
    scaleFactor: 1,
  };
}

export interface PrincipalGlyphInput {
  points: Float32Array;
  axes: Float32Array;
  values: Float32Array;
  count: number;
}

/**
 * Principal-direction line glyphs (roadmap item 49): centered unit cylinders
 * along +X oriented along each principal eigenvector, scaled by
 * `[|sigma_i| * lengthScale, diameter, diameter]`, and carrying the signed
 * principal value so tension (> 0) and compression (< 0) colour distinctly.
 */
export function principalGlyphSet(
  data: PrincipalGlyphInput,
  lengthScale: number,
  diameter: number,
  resolution = 6
): GlyphSet {
  const scales = new Float32Array(data.count * 3);
  for (let i = 0; i < data.count; i++) {
    const o = i * 3;
    const len = Math.abs(data.values[i]) * lengthScale;
    scales[o] = len;
    scales[o + 1] = diameter;
    scales[o + 2] = diameter;
  }
  return {
    anchors: data.points,
    arrays: [
      { name: "principalAxis", values: data.axes, components: 3, role: "vectors" },
      { name: "principalScale", values: scales, components: 3, role: "array" },
      { name: "principalValue", values: data.values.slice(0, data.count), components: 1, role: "scalars" },
    ],
    source: { kind: "cylinderX", resolution },
    orientationArray: "principalAxis",
    scaleArray: "principalScale",
    scaleMode: "components",
    scaleFactor: 1,
  };
}

/** The same for stress lines, in a light blue that also shows on the default blue mesh. */
export const STRESS_LINE_STOPS: ColorStop[] = [
  [0, 0.75, 0.94, 1],
  [0.499, 0.75, 0.94, 1],
  [0.501, 0.85, 0.12, 0.1],
  [1, 0.85, 0.12, 0.1],
];

/** Blue below zero (compression), red above (tension). */
const PRINCIPAL_SIGN_STOPS: ColorStop[] = [
  [0, 0.22, 0.45, 0.85],
  [0.499, 0.22, 0.45, 0.85],
  [0.501, 0.85, 0.22, 0.2],
  [1, 0.85, 0.22, 0.2],
];

/**
 * Two-tone diverging colouring for principal-direction glyphs: compression (< 0)
 * in cool blue and tension (> 0) in warm red.
 */
export function principalSignColoring(maxAbs: number): ScalarColoring {
  const m = maxAbs > 0 && Number.isFinite(maxAbs) ? maxAbs : 1;
  return glyphColoring(
    PRINCIPAL_SIGN_STOPS,
    -m,
    m,
    "principalValue"
  );
}
