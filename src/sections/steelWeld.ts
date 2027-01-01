/**
 * Fillet welds around the ends of steel members, to the simplified method of
 * EN 1993-1-8:2005 4.5.3.3, and the weld symbols of a CAD model compared with
 * them. Forces in N and N·mm, section sizes in mm, positions in m.
 *
 * The weld runs all round the section as one group of lines. It carries the
 * forces as an elastic section would: axial force evenly, bending by distance,
 * shear by the lines along it, torsion by distance from the middle. Root
 * fillets and flange edges are left out of its length.
 */
import type { SteelGrade, SteelProfile } from "./steelSection";

type Vec = number[];
/** Across the height and across the width, from the centroid of the section. */
type Pt = [y: number, z: number];
type Line = [Pt, Pt];
export type EndForces = readonly [N: number, Vh: number, Vb: number, T: number, Ms: number, Mw: number];

/** Ultimate strength (EN 1993-1-1 Table 3.1, up to 40 mm and up to 80 mm; the lowest of the S460 kinds) and β_w (EN 1993-1-8 Table 4.1). */
const WELD_STEEL: Record<SteelGrade, { fu: [number, number]; beta: number }> = {
  S235: { fu: [360, 360], beta: 0.8 }, S275: { fu: [430, 410], beta: 0.85 }, S355: { fu: [510, 470], beta: 0.9 }, S460: { fu: [540, 530], beta: 1 },
};
export function weldStrength(grade: SteelGrade, thickness: number, gammaM2 = 1.25, ultimate?: number): { fu: number; beta: number; fvwd: number } {
  const { fu: table, beta } = WELD_STEEL[grade], fu = ultimate ?? table[thickness <= 40 ? 0 : 1];
  return { fu, beta, fvwd: fu / Math.sqrt(3) / (beta * gammaM2) };
}

/** Smallest throat of a fillet weld that carries load, 4.5.2(2). */
export const LEAST_THROAT = 3;
const CHORDS = 120;

const ring = (d: number): Line[] => {
  const at = (i: number): Pt => [(d / 2) * Math.cos((2 * Math.PI * i) / CHORDS), (d / 2) * Math.sin((2 * Math.PI * i) / CHORDS)];
  return Array.from({ length: CHORDS }, (_, i) => [at(i), at(i + 1)]);
};

/** The lines of a weld all round the section, and the edges it leaves out. */
function linesOf(p: SteelProfile): { weld: Line[]; edges: Line[] } {
  const y = p.h / 2, z = p.b / 2;
  if (p.shape === "pipe" || p.shape === "circle") return { weld: ring(p.b), edges: [] };
  if (p.shape === "box" || p.shape === "rectangle") return { weld: [[[y, -z], [y, z]], [[-y, -z], [-y, z]], [[-y, -z], [y, -z]], [[-y, z], [y, z]]], edges: [] };
  const weld: Line[] = [], edges: Line[] = [], web = y - p.f - p.r;
  if (p.shape === "i") {
    for (const s of [-1, 1]) {
      weld.push([[s * y, -z], [s * y, z]], [[-web, s * p.t / 2], [web, s * p.t / 2]]);
      for (const q of [-1, 1]) {
        weld.push([[s * (y - p.f), q * (p.t / 2 + p.r)], [s * (y - p.f), q * z]]);
        edges.push([[s * y, q * z], [s * (y - p.f), q * z]]);
      }
    }
    return { weld, edges };
  }
  // A channel: z from the back of the web, moved to its centroid.
  const A = p.h * p.t + 2 * (p.b - p.t) * p.f, c = ((p.h * p.t * p.t) / 2 + 2 * (p.b - p.t) * p.f * (p.b + p.t) / 2) / A;
  weld.push([[-y, -c], [y, -c]], [[-web, p.t - c], [web, p.t - c]]);
  for (const s of [-1, 1]) {
    weld.push([[s * y, -c], [s * y, p.b - c]], [[s * (y - p.f), p.t + p.r - c], [s * (y - p.f), p.b - c]]);
    edges.push([[s * y, p.b - c], [s * (y - p.f), p.b - c]]);
  }
  return { weld, edges };
}

export interface WeldGroup { lines: Line[]; length: number; Is: number; Iw: number; Ly: number; Lz: number; offset: number }
/** Length and second moments of the weld per mm of throat. */
export function weldGroup(p: SteelProfile): WeldGroup {
  const { weld } = linesOf(p);
  const size = ([a, b]: Line): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const length = weld.reduce((s, l) => s + size(l), 0), offset = weld.reduce((s, l) => s + (size(l) * (l[0][1] + l[1][1])) / 2, 0) / length;
  const lines = weld.map((l) => l.map(([y, z]) => [y, z - offset]) as Line), group = { lines, length, Is: 0, Iw: 0, Ly: 0, Lz: 0, offset };
  for (const l of lines) {
    const n = size(l), [[y1, z1], [y2, z2]] = l, ty = (y2 - y1) / n, tz = (z2 - z1) / n;
    group.Is += (n * (y1 * y1 + y1 * y2 + y2 * y2)) / 3;
    group.Iw += (n * (z1 * z1 + z1 * z2 + z2 * z2)) / 3;
    group.Ly += n * ty * ty;
    group.Lz += n * tz * tz;
  }
  return group;
}

/** Largest force per mm of weld [N/mm]. Every part acts in its unfavourable direction. */
export function weldForce(g: WeldGroup, f: EndForces): number {
  const [N, Vh, Vb, T, Ms, Mw] = f.map(Math.abs), side = Mw + N * Math.abs(g.offset), polar = g.Is + g.Iw;
  let worst = 0;
  for (const [a, b] of g.lines) {
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]), ty = Math.abs(b[0] - a[0]) / n, tz = Math.abs(b[1] - a[1]) / n;
    for (const [y, z] of [a, b].map((p) => p.map(Math.abs))) {
      const along = N / g.length + (Ms * y) / g.Is + (side * z) / g.Iw, shear = (Vh * ty) / g.Ly + (Vb * tz) / g.Lz;
      worst = Math.max(worst, Math.hypot(along, shear * ty + (T * z) / polar, shear * tz + (T * y) / polar));
    }
  }
  return worst;
}

/** A throat as drawings give it, in steps of half a millimetre. */
export const roundThroat = (needed: number): number => Math.max(LEAST_THROAT, Math.ceil(needed * 2 - 1e-9) / 2);

/** Above this throat [mm] a butt weld is the better choice: the thinnest part, or half a solid bar. */
export const fillThroat = (p: SteelProfile): number =>
  p.shape === "rectangle" ? Math.min(p.b, p.h) / 2 : p.shape === "circle" ? p.b / 2 : p.shape === "i" || p.shape === "u" ? Math.min(p.t, p.f) : p.t;

export interface MemberWeld {
  /** Node at this end, and its place in the model [m]. */
  node: number;
  at: Vec;
  /** Why no size is given: the member runs through, or nothing acts here. */
  none?: string;
  /** Throat the forces need, and the size to draw [mm]. */
  needed?: number;
  throat?: number;
  /** The size is above the thickness of the section: use a butt weld. */
  butt?: boolean;
  combination?: string;
  inputs?: [symbol: string, value: number, unit: string][];
}

/** A weld symbol pinned to the CAD model. */
export interface WeldSymbol { id: string; label?: string; text: string; type: string; length?: string; allAround: boolean; at: Vec }

/** Weld symbols of a CAD-Preview `<model>.annotations.json`; `scale` takes its lengths to metres. */
export function readWeldSymbols(text: string, scale = 0.001): WeldSymbol[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw Error("The weld symbols must be the .annotations.json file of a CAD model."); }
  const list = (data as { annotations?: unknown } | null)?.annotations;
  if (!Array.isArray(list)) throw Error("This file holds no annotations of a CAD model.");
  const string = (v: unknown): string => (typeof v === "string" ? v.slice(0, 80) : "");
  return list.flatMap((a): WeldSymbol[] => {
    const at = a?.anchorPoint, symbol = a?.symbol;
    if (a?.tool !== "weld" || !symbol || !Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite)) return [];
    return [{ id: string(a.id), ...(a.label ? { label: string(a.label) } : {}), text: string(a.text), type: string(symbol.type), ...(symbol.length ? { length: string(symbol.length) } : {}), allAround: symbol.allAround === true, at: at.map((v: number) => v * scale) }];
  });
}

/** An end that a symbol can belong to. `inward` points from the node into the member. */
export interface WeldPlace { member: string; name: string; weld: MemberWeld; profile: SteelProfile; inward: Vec; y: Vec; z: Vec; reach: number }
export interface SymbolVerdict { id: string; label?: string; text: string; member?: string; name?: string; node?: number; throat?: number; needed?: number; verdict: "ok" | "too small" | "not compared"; reason?: string }

/** Distance [mm] of a point from the outline of the section. The side a channel opens to is not known here. */
function outlineGap(p: SteelProfile, [y, z]: Pt): number {
  if (p.shape === "pipe" || p.shape === "circle") return Math.abs(Math.hypot(y, z) - p.b / 2);
  const { weld, edges } = linesOf(p);
  let best = Infinity;
  for (const [a, b] of [...weld, ...edges]) for (const s of p.shape === "u" ? [1, -1] : [1]) {
    const dy = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((y - a[0]) * dy + (s * z - a[1]) * dz) / (dy * dy + dz * dz || 1)));
    best = Math.min(best, Math.hypot(y - a[0] - t * dy, s * z - a[1] - t * dz));
  }
  return best;
}

/** Each symbol beside the size that the forces need at the member end it points at. */
export function compareSymbols(symbols: WeldSymbol[], places: WeldPlace[]): SymbolVerdict[] {
  const dot = (a: Vec, b: Vec): number => a.reduce((s, v, i) => s + v * b[i], 0);
  return symbols.map((symbol) => {
    const base = { id: symbol.id, ...(symbol.label ? { label: symbol.label } : {}), text: symbol.text };
    const near = places.filter(({ profile, weld, inward, y, z, reach }) => {
      const d = symbol.at.map((v, i) => v - weld.at[i]), along = dot(d, inward);
      return along > -reach && along < reach && outlineGap(profile, [dot(d, y) * 1000, dot(d, z) * 1000]) <= 1 + 0.01 * Math.max(profile.h, profile.b);
    });
    const sized = near.filter((p) => p.weld.needed !== undefined).sort((a, b) => b.weld.needed! - a.weld.needed!), place = sized[0] ?? near[0];
    if (!place) return { ...base, verdict: "not compared", reason: "It points at no end of a checked member." };
    const { member, name, weld } = place, found = { ...base, member, name, node: weld.node, ...(weld.needed !== undefined ? { needed: weld.needed } : {}) };
    const skip = (reason: string): SymbolVerdict => ({ ...found, verdict: "not compared", reason });
    if (weld.needed === undefined) return skip(weld.none!);
    if (symbol.type !== "fillet") return symbol.text.trim() ? skip("A butt weld with a given depth is not covered. Without one it counts as a full one.") : { ...found, verdict: "ok", reason: "A full butt weld is as strong as the member (EN 1993-1-8 4.7.1)." };
    if (symbol.length) return skip("The weld is interrupted. The size needed is that of a weld all round.");
    const size = /^\s*([az])\s*(\d+(?:[.,]\d+)?)\s*$/i.exec(symbol.text);
    if (!size) return skip("Write its size as a5 (throat) or z7 (leg).");
    const throat = Number(size[2].replace(",", ".")) * (size[1].toLowerCase() === "z" ? Math.SQRT1_2 : 1);
    const notes = [sized.length > 1 ? `It lies on ${sized.length} member ends; the larger size counts.` : "", symbol.allAround ? "" : "The size holds for a weld all round the section."].filter(Boolean).join(" ");
    // A leg given to a whole millimetre is not too small by its rounding.
    return { ...found, throat, verdict: throat >= Math.max(weld.needed, LEAST_THROAT) * 0.995 ? "ok" : "too small", ...(notes ? { reason: notes } : {}) };
  });
}

/** One line of plain words. */
export function describeWeld(w: MemberWeld): string {
  if (w.needed === undefined) return `Node ${w.node}: ${w.none}`;
  return `Node ${w.node}: a${w.throat} (needs ${Number(w.needed.toPrecision(3))} mm under ${w.combination})${w.butt ? ", thicker than the section: use a butt weld" : ""}`;
}

/** Formula and inputs of one end, for the report. */
export function weldInputs(g: WeldGroup, f: EndForces, s: ReturnType<typeof weldStrength>, q: number): [string, number, string][] {
  return [["N_Ed", f[0] / 1e3, "kN"], ["V_h,Ed", f[1] / 1e3, "kN"], ["V_b,Ed", f[2] / 1e3, "kN"], ["T_Ed", f[3] / 1e6, "kN·m"], ["M_s,Ed", f[4] / 1e6, "kN·m"], ["M_w,Ed", f[5] / 1e6, "kN·m"],
    ["Weld length", g.length, "mm"], ["F_w,Ed", q, "N/mm"], ["f_u", s.fu, "MPa"], ["β_w", s.beta, ""], ["f_vw,d", s.fvwd, "MPa"]];
}
