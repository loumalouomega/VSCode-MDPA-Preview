/**
 * Steel profiles for the member check: closed-form section constants, the
 * yield strengths of EN 1993-1-1 Table 3.1, section classes (Table 5.2) and
 * buckling curves (Table 6.2). Lengths in mm, stresses in MPa.
 *
 * Axes: `strong` is bending over the height of the profile (Eurocode y–y,
 * local axis 3, moment Mz of the run), `weak` is bending over its width
 * (Eurocode z–z, local axis 2, moment My of the run). A profile wider than it
 * is high keeps these names.
 */
import { profile as outlineOf, type Point, type Section, type Shape } from "./profile";

export type SteelShape = "i" | "u" | "box" | "pipe" | "rectangle" | "circle";
export interface SteelProfile {
  shape: SteelShape;
  name?: string;
  /** Width, or the diameter of a round section. */
  b: number;
  h: number;
  /** Web or wall thickness; 0 for solid sections. */
  t: number;
  /** Flange thickness of I, H and U sections. */
  f: number;
  /** Root radius of rolled I, H and U sections. */
  r: number;
}

export interface SteelConstants {
  A: number;
  /** Second moments about the strong and the weak axis. */
  Is: number;
  Iw: number;
  Wels: number;
  Welw: number;
  Wpls: number;
  Wplw: number;
  /** Shear areas for a force along the height (web) and along the width. */
  Avh: number;
  Avb: number;
  /** St Venant torsion constant and the modulus that gives its largest shear stress. */
  It: number;
  Wt: number;
}

export const STEEL_GRADES = ["S235", "S275", "S355", "S460"] as const;
export type SteelGrade = (typeof STEEL_GRADES)[number];
/** EN 1993-1-1 Table 3.1, EN 10025 grades: up to 40 mm, and up to 80 mm. */
const YIELD: Record<SteelGrade, [number, number]> = { S235: [235, 215], S275: [275, 255], S355: [355, 335], S460: [460, 430] };

export function yieldOf(grade: SteelGrade, thickness: number): number {
  const row = YIELD[grade];
  if (!row) throw Error(`Unknown steel grade "${String(grade)}". Choose ${STEEL_GRADES.join(", ")} or give the yield strength.`);
  if (thickness > 80) throw Error(`${grade}: Table 3.1 ends at 80 mm, and this section is ${thickness} mm thick. Give the yield strength.`);
  return thickness <= 40 ? row[0] : row[1];
}

/** The thickest element, which decides the yield strength. */
export const thicknessOf = (p: SteelProfile): number =>
  p.shape === "rectangle" ? Math.min(p.b, p.h) : p.shape === "circle" ? p.b : Math.max(p.t, p.shape === "i" || p.shape === "u" ? p.f : 0);

export function checkProfile(p: SteelProfile): void {
  const open = p.shape === "i" || p.shape === "u", hollow = p.shape === "box" || p.shape === "pipe";
  const bad = (what: string): never => { throw Error(`${p.name ?? p.shape}: ${what}`); };
  if (![p.b, p.h].every((v) => Number.isFinite(v) && v > 0)) bad("width and height must be positive.");
  if ((open || hollow) && !(p.t > 0)) bad("the wall or web thickness must be positive.");
  if (open && !(p.f > 0)) bad("the flange thickness must be positive.");
  if (!(p.r >= 0)) bad("the root radius cannot be negative.");
  if (hollow && 2 * p.t >= Math.min(p.b, p.h)) bad("the walls do not fit the section.");
  if (open && (2 * (p.f + p.r) >= p.h || (p.shape === "i" ? p.t + 2 * p.r : p.t + p.r) >= p.b)) bad("the web, flanges and root radii do not fit the section.");
}

export function steelConstants(p: SteelProfile): SteelConstants {
  checkProfile(p);
  const { b, h, t, f, r } = p;
  switch (p.shape) {
    case "pipe":
    case "circle": {
      const d = b, i = p.shape === "pipe" ? d - 2 * t : 0;
      const A = (Math.PI * (d ** 2 - i ** 2)) / 4, I = (Math.PI * (d ** 4 - i ** 4)) / 64, Wpl = (d ** 3 - i ** 3) / 6;
      const Av = p.shape === "pipe" ? (2 * A) / Math.PI : 0.75 * A;
      return { A, Is: I, Iw: I, Wels: (2 * I) / d, Welw: (2 * I) / d, Wpls: Wpl, Wplw: Wpl, Avh: Av, Avb: Av, It: 2 * I, Wt: (4 * I) / d };
    }
    case "rectangle": {
      const A = b * h, long = Math.max(b, h), short = Math.min(b, h), q = short / long;
      const It = long * short ** 3 * (1 / 3 - 0.21 * q * (1 - q ** 4 / 12));
      return {
        A, Is: (b * h ** 3) / 12, Iw: (h * b ** 3) / 12, Wels: (b * h ** 2) / 6, Welw: (h * b ** 2) / 6,
        Wpls: (b * h ** 2) / 4, Wplw: (h * b ** 2) / 4, Avh: (2 * A) / 3, Avb: (2 * A) / 3, It, Wt: (long * short ** 2) / (3 + 1.8 * q),
      };
    }
    case "box": {
      const bi = b - 2 * t, hi = h - 2 * t, A = b * h - bi * hi;
      const Is = (b * h ** 3 - bi * hi ** 3) / 12, Iw = (h * b ** 3 - hi * bi ** 3) / 12;
      const mid = (b - t) * (h - t);
      return {
        A, Is, Iw, Wels: (2 * Is) / h, Welw: (2 * Iw) / b,
        Wpls: (b * h ** 2 - bi * hi ** 2) / 4, Wplw: (h * b ** 2 - hi * bi ** 2) / 4,
        Avh: (A * h) / (b + h), Avb: (A * b) / (b + h), It: (2 * mid ** 2 * t) / (b + h - 2 * t), Wt: 2 * mid * t,
      };
    }
  }
  // I, H and U: rectangles, and a fillet in each re-entrant corner.
  const web = h - 2 * f, sides = p.shape === "i" ? 2 : 1;
  const af = (1 - Math.PI / 4) * r * r, arm = r ? (r * (10 - 3 * Math.PI)) / (3 * (4 - Math.PI)) : 0;
  const own = r ** 4 * (1 / 3 - Math.PI / 16 - 1 / (9 * (4 - Math.PI)));
  const fillets = 2 * sides, y = web / 2 - arm;
  const A = 2 * b * f + web * t + fillets * af;
  const Is = (b * h ** 3 - (b - t) * web ** 3) / 12 + fillets * (own + af * y * y);
  const Wpls = b * f * (h - f) + (t * web ** 2) / 4 + fillets * af * y;
  // Torsion with the web-to-flange junctions, as the rolled section tables do.
  const It = p.shape === "i"
    ? (2 / 3) * b * f ** 3 * (1 - (0.63 * f) / b) + (web * t ** 3) / 3 + 2 * (t / f) * (0.145 + (0.1 * r) / f) * (((r + t / 2) ** 2 + (r + f) ** 2 - r * r) / (2 * r + f)) ** 4
    : (2 / 3) * b * f ** 3 + (web * t ** 3) / 3 - 0.42 * f ** 4 +
      2 * (-0.0908 + (0.2621 * t) / f + (0.1231 * r) / f - (0.0752 * t * r) / (f * f) - 0.0945 * (t / f) ** 2) * (2 * (3 * r + t + f - Math.sqrt(2 * (2 * r + t) * (2 * r + f)))) ** 4;
  const shared = { A, Is, Wels: (2 * Is) / h, Wpls, It, Wt: It / Math.max(t, f) };
  if (p.shape === "i") {
    const x = t / 2 + arm;
    const Iw = (2 * f * b ** 3 + web * t ** 3) / 12 + fillets * (own + af * x * x);
    return {
      ...shared, Iw, Welw: (2 * Iw) / b, Wplw: (f * b * b) / 2 + (web * t * t) / 4 + fillets * af * x,
      // 6.2.6(3) a and e.
      Avh: Math.max(A - 2 * b * f + (t + 2 * r) * f, web * t), Avb: A - web * t,
    };
  }
  // Measured from the back of the web.
  const x = t + arm, c = (b * b * f + (web * t * t) / 2 + fillets * af * x) / A;
  const Iw = (2 * f * b ** 3 + web * t ** 3) / 3 + fillets * (own + af * x * x) - A * c * c;
  const Welw = Iw / Math.max(c, b - c);
  // The plastic modulus over the width would need the axis that halves the
  // area. Its elastic modulus is used instead, which is on the safe side.
  return { ...shared, Iw, Welw, Wplw: Welw, Avh: Math.max(A - 2 * b * f + (t + r) * f, web * t), Avb: A - web * t };
}

export type SectionClass = 1 | 2 | 3 | 4;

/**
 * Table 5.2 for the given forces (compression positive, moments as sizes).
 * Flanges count as evenly compressed, which is on the safe side.
 */
export function sectionClass(p: SteelProfile, k: SteelConstants, fy: number, compression: number, bending: { strong: number; weak: number }): SectionClass {
  const e = Math.sqrt(235 / fy);
  const pick = (ratio: number, limits: [number, number, number]): SectionClass => {
    const i = limits.findIndex((l) => ratio <= l + 1e-9);
    return i < 0 ? 4 : ((i + 1) as SectionClass);
  };
  if (p.shape === "rectangle" || p.shape === "circle") return 1;
  const loaded = compression > 0 || bending.strong > 0 || bending.weak > 0;
  if (!loaded) return 1;
  if (p.shape === "pipe") return pick(p.b / p.t, [50 * e * e, 70 * e * e, 90 * e * e]);
  const sigma = compression / k.A;
  /** A part held at both edges, with `share` of it in plastic compression and an elastic edge ratio. */
  const internal = (c: number, t: number, count: number, moment: number): SectionClass => {
    if (!(moment > 0)) return compression > 0 ? pick(c / t, [33 * e, 38 * e, 42 * e]) : 1;
    const alpha = Math.min(1, Math.max(0, 0.5 * (1 + compression / (count * c * t * fy))));
    if (alpha === 0) return 1;
    // Neutral axis of the elastic state at yield of the compressed edge.
    const psi = Math.max(-3, Math.min(1, (2 * sigma) / fy - 1));
    const three = psi > -1 ? (42 * e) / (0.67 + 0.33 * psi) : 62 * e * (1 - psi) * Math.sqrt(-psi);
    return alpha > 0.5
      ? pick(c / t, [(396 * e) / (13 * alpha - 1), (456 * e) / (13 * alpha - 1), three])
      : pick(c / t, [(36 * e) / alpha, (41.5 * e) / alpha, three]);
  };
  const even = (c: number, t: number, outstand: boolean): SectionClass => pick(c / t, outstand ? [9 * e, 10 * e, 14 * e] : [33 * e, 38 * e, 42 * e]);
  const worst = (...list: SectionClass[]): SectionClass => Math.max(...list) as SectionClass;
  if (p.shape === "box") {
    const ch = p.h - 3 * p.t, cb = p.b - 3 * p.t;
    const walls = worst(internal(ch, p.t, 2, bending.strong), internal(cb, p.t, 2, bending.weak));
    return worst(walls, compression > 0 || bending.strong > 0 ? even(cb, p.t, false) : 1, bending.weak > 0 ? even(ch, p.t, false) : 1);
  }
  const flange = p.shape === "i" ? (p.b - p.t) / 2 - p.r : p.b - p.t - p.r;
  return worst(internal(p.h - 2 * p.f - 2 * p.r, p.t, 1, bending.strong), even(flange, p.f, true));
}

export type Curve = "a0" | "a" | "b" | "c" | "d";
export const IMPERFECTION: Record<Curve, number> = { a0: 0.13, a: 0.21, b: 0.34, c: 0.49, d: 0.76 };
export type Making = "rolled" | "welded" | "coldFormed";

/** Table 6.2, for buckling about the strong and the weak axis. */
export function bucklingCurves(p: SteelProfile, making: Making, fy: number): { strong: Curve; weak: Curve } {
  const high = fy >= 460;
  const both = (c: Curve): { strong: Curve; weak: Curve } => ({ strong: c, weak: c });
  switch (p.shape) {
    case "pipe":
    case "box":
      if (making === "welded") return both("b");
      return both(making === "coldFormed" ? "c" : high ? "a0" : "a");
    case "i":
      if (making === "welded") return p.f <= 40 ? { strong: "b", weak: "c" } : { strong: "c", weak: "d" };
      if (p.h / p.b > 1.2) {
        if (p.f <= 40) return high ? both("a0") : { strong: "a", weak: "b" };
        return high ? both("a") : { strong: "b", weak: "c" };
      }
      if (p.f <= 100) return high ? both("a") : { strong: "b", weak: "c" };
      return both(high ? "c" : "d");
    default:
      return both("c");
  }
}

/** Reduction factor for flexural buckling, 6.3.1.2. */
export function reduction(slenderness: number, curve: Curve): number {
  if (slenderness <= 0.2) return 1;
  const phi = 0.5 * (1 + IMPERFECTION[curve] * (slenderness - 0.2) + slenderness ** 2);
  return Math.min(1, 1 / (phi + Math.sqrt(phi ** 2 - slenderness ** 2)));
}

/** The profile behind a Section Designer drawing, if it is an unchanged single-steel shape of the library. */
export function profileOfDesign(s: Section): SteelProfile | undefined {
  if (s.regions.length !== 1) return undefined;
  const { outline, holes = [] } = s.regions[0];
  const zs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  const b = Math.max(...zs) - Math.min(...zs), h = Math.max(...ys) - Math.min(...ys);
  const centre: Point = [(Math.max(...zs) + Math.min(...zs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
  const same = (a: Point[], c: Point[]): boolean =>
    a.length === c.length && a.every(([z, y]) => c.some((q) => Math.hypot(z - centre[0] - q[0], y - centre[1] - q[1]) < 1e-6 * Math.max(b, h)));
  const matches = (shape: Shape, t: number, f: number): boolean => {
    try {
      const r = outlineOf(shape, b, h, t, f).regions[0];
      return same(outline, r.outline) && (r.holes ?? []).length === holes.length && (r.holes ?? []).every((q, i) => same(holes[i], q));
    } catch { return false; }
  };
  const tidy = (v: number): number => Number(v.toFixed(9));
  const make = (shape: SteelShape, t = 0, f = 0): SteelProfile => ({ shape, name: s.name, b: tidy(b), h: tidy(h), t: tidy(t), f: tidy(f), r: 0 });
  if (holes.length === 1) {
    const hz = holes[0].map((p) => p[0]), hy = holes[0].map((p) => p[1]);
    const t = (b - (Math.max(...hz) - Math.min(...hz))) / 2, f = (h - (Math.max(...hy) - Math.min(...hy))) / 2;
    if (Math.abs(b - h) < 1e-9 && matches("CHS", t, t)) return make("pipe", t);
    return Math.abs(t - f) < 1e-9 && matches("RHS", t, f) ? make("box", t) : undefined;
  }
  if (holes.length) return undefined;
  if (matches("Rectangle", 1, 1)) return make("rectangle");
  if (Math.abs(b - h) < 1e-9 && matches("Circle", 1, 1)) return make("circle");
  const top = Math.max(...ys);
  const inner = [...new Set(ys.map((y) => Number((top - y).toFixed(9))))].sort((p, q) => p - q);
  const widths = [...new Set(zs.map((z) => Number((z - Math.min(...zs)).toFixed(9))))].sort((p, q) => p - q);
  if (outline.length === 12 && inner.length === 4 && widths.length === 4 && matches("I", widths[2] - widths[1], inner[1])) return make("i", widths[2] - widths[1], inner[1]);
  if (outline.length === 8 && inner.length === 4 && widths.length === 3 && matches("Channel", widths[1], inner[1])) return make("u", widths[1], inner[1]);
  return undefined;
}
