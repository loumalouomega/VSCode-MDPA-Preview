/**
 * Still-air natural convection correlations (roadmap item 108).
 *
 * Pure numbers (no vscode / DOM): dry-air properties at the film temperature
 * (standard table, linearly interpolated), Churchill–Chu for vertical faces,
 * and the plate correlations for horizontal faces — the same set SimWB's
 * "Natural convection + radiation (still air)" uses:
 *  - vertical: Churchill–Chu, Ra scaled by cos(tilt from vertical);
 *  - horizontal, hot side up: Nu = 0.54·Ra^¼ (10⁴–10⁷), 0.15·Ra^⅓ (10⁷–10¹⁰);
 *  - horizontal, hot side down: Nu = 0.52·Ra^¼ (10⁴–10⁹).
 * The generated driver process (kkss_still_air.py) mirrors these formulas;
 * the hand-calculation tests here pin the numbers both sides must reproduce.
 */

export interface AirProperties {
  /** Kinematic viscosity ν [m²/s]. */
  nu: number;
  /** Thermal conductivity k [W/(m·K)]. */
  k: number;
  /** Thermal diffusivity α [m²/s]. */
  alpha: number;
  /** Prandtl number. */
  pr: number;
}

/** Dry air at 1 atm, 250–400 K in 10 K rows: [T, ν, k, α, Pr]. */
export const AIR_TABLE: readonly (readonly [number, number, number, number, number])[] = [
  [250, 14.8e-6, 0.0223, 20.9e-6, 0.720],
  [260, 15.89e-6, 0.02309, 22.09e-6, 0.717],
  [270, 16.96e-6, 0.02383, 23.09e-6, 0.713],
  [280, 18.06e-6, 0.0243, 25.9e-6, 0.713],
  [290, 19.1e-6, 0.0253, 26.9e-6, 0.709],
  [300, 20.15e-6, 0.02624, 28.08e-6, 0.707],
  [310, 21.24e-6, 0.02692, 29.7e-6, 0.706],
  [320, 22.23e-6, 0.0278, 31.1e-6, 0.702],
  [330, 23.3e-6, 0.02852, 32.9e-6, 0.7],
  [340, 24.4e-6, 0.0297, 34.63e-6, 0.7],
  [350, 25.49e-6, 0.03075, 36.36e-6, 0.697],
  [360, 26.61e-6, 0.03157, 38.3e-6, 0.694],
  [370, 27.8e-6, 0.03239, 40.25e-6, 0.693],
  [380, 29.0e-6, 0.03321, 41.85e-6, 0.692],
  [390, 30.22e-6, 0.03407, 43.9e-6, 0.69],
  [400, 31.5e-6, 0.03492, 45.79e-6, 0.688],
];

export function airProperties(filmK: number): AirProperties {
  const T = Math.min(400, Math.max(250, filmK));
  let hi = AIR_TABLE.findIndex((r) => r[0] >= T);
  if (hi < 1) hi = 1;
  const [t0, n0, k0, a0, p0] = AIR_TABLE[hi - 1];
  const [t1, n1, k1, a1, p1] = AIR_TABLE[hi];
  const f = (t1 - t0) === 0 ? 0 : (T - t0) / (t1 - t0);
  const mix = (a: number, b: number): number => a + (b - a) * f;
  return { nu: mix(n0, n1), k: mix(k0, k1), alpha: mix(a0, a1), pr: mix(p0, p1) };
}

/** Rayleigh number for a characteristic length, ΔT and properties at the film temperature. */
export function rayleigh(charLen: number, deltaT: number, filmK: number, g = 9.81): { ra: number; props: AirProperties } {
  const props = airProperties(filmK);
  const beta = 1 / filmK;
  const ra = (g * beta * Math.abs(deltaT) * charLen ** 3) / (props.nu * props.alpha);
  return { ra, props };
}

/** Face orientation class for the correlation choice. */
export type FaceClass = "vertical" | "horizontalUp" | "horizontalDown";

/**
 * Classifies a face by its unit normal against gravity (gravity vector, e.g.
 * [0,-9.81,0]) and the sign of (surface − ambient): a heated face looking up
 * uses the hot-up branch; a heated face looking down the hot-down branch; a
 * cooled face flips both (cold-down behaves like hot-up).
 */
export function classifyFace(normal: [number, number, number], gravity: [number, number, number], surfaceHot: boolean): FaceClass {
  const gl = Math.hypot(gravity[0], gravity[1], gravity[2]) || 1;
  const up = [-gravity[0] / gl, -gravity[1] / gl, -gravity[2] / gl];
  const c = Math.abs(normal[0] * up[0] + normal[1] * up[1] + normal[2] * up[2]);
  if (c < Math.cos((15 * Math.PI) / 180)) return "vertical";
  const facingUp = normal[0] * up[0] + normal[1] * up[1] + normal[2] * up[2] > 0;
  const hotSideUp = surfaceHot === facingUp;
  return hotSideUp ? "horizontalUp" : "horizontalDown";
}

/** Nusselt number for a face class; `tiltRad` is the face plane's angle from vertical (vertical branch). */
export function nusselt(faceClass: FaceClass, ra: number, pr: number, tiltRad = 0): number {
  if (!(ra > 0)) return 0;
  if (faceClass === "vertical") {
    const raT = ra * Math.cos(tiltRad);
    if (!(raT > 0)) return 0;
    return (0.825 + (0.387 * raT ** (1 / 6)) / (1 + (0.492 / pr) ** (9 / 16)) ** (8 / 27)) ** 2;
  }
  if (faceClass === "horizontalUp") {
    return ra < 1e7 ? 0.54 * ra ** 0.25 : 0.15 * ra ** (1 / 3);
  }
  return 0.52 * ra ** 0.25;
}

/** Correlation validity range in Ra (for the out-of-range flag). */
export function correlationRange(faceClass: FaceClass): [number, number] {
  if (faceClass === "vertical") return [1e-10, 1e12];
  if (faceClass === "horizontalUp") return [1e4, 1e10];
  return [1e4, 1e9];
}

/** h for one face class at a surface/ambient pair. */
export function faceConvectionCoefficient(
  faceClass: FaceClass,
  charLen: number,
  surfaceK: number,
  ambientK: number,
  opts: { gravity?: [number, number, number]; tiltRad?: number } = {}
): { h: number; ra: number; invalid: boolean } {
  const film = (surfaceK + ambientK) / 2;
  const gLen = opts.gravity ? Math.hypot(opts.gravity[0], opts.gravity[1], opts.gravity[2]) : 9.81;
  const { ra, props } = rayleigh(charLen, surfaceK - ambientK, film, gLen);
  const nu = nusselt(faceClass, ra, props.pr, opts.tiltRad ?? 0);
  const [lo, hi] = correlationRange(faceClass);
  return { h: (nu * props.k) / charLen, ra, invalid: ra < lo || ra > hi };
}

/** Characteristic length helpers (polygon corners in order). */
export function faceAreaPerimeter(points: readonly [number, number, number][]): { area: number; perimeter: number } {
  const c: [number, number, number] = [0, 0, 0];
  for (const p of points) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  c[0] /= points.length; c[1] /= points.length; c[2] /= points.length;
  let area = 0;
  let perimeter = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    perimeter += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ux = a[0] - c[0], uy = a[1] - c[1], uz = a[2] - c[2];
    const vx = b[0] - c[0], vy = b[1] - c[1], vz = b[2] - c[2];
    area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return { area, perimeter };
}

/** Horizontal-face characteristic length A/P. */
export function horizontalCharLen(points: readonly [number, number, number][]): number {
  const { area, perimeter } = faceAreaPerimeter(points);
  return perimeter > 0 ? area / perimeter : 0;
}

/** Vertical-face characteristic length: extent along the up direction. */
export function verticalCharLen(points: readonly [number, number, number][], gravity: [number, number, number]): number {
  const gl = Math.hypot(gravity[0], gravity[1], gravity[2]) || 1;
  const up = [-gravity[0] / gl, -gravity[1] / gl, -gravity[2] / gl];
  let lo = Infinity, hi = -Infinity;
  for (const p of points) {
    const d = p[0] * up[0] + p[1] * up[1] + p[2] * up[2];
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  return hi - lo;
}
