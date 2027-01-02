/**
 * Steel members of a beam run checked to EN 1993-1-1:2005: the section under
 * axial force, shear, torsion and bending (6.2), flexural buckling (6.3.1) and
 * compression with bending (6.3.3, Annex B).
 *
 * Forces in N and N·m as the run saves them, lengths in m; formulas work in N
 * and mm. Lateral-torsional buckling is not checked and every report says so.
 */
import { between, extend } from "./memberTable";
import { delta, lengthOf, readRun, stations, transverseAxes, type Frame, type Member, type RunSection, type Vec } from "./results";
import {
  bucklingCurves, checkProfile, profileOfDesign, reduction, sectionClass, steelConstants, thicknessOf, yieldOf,
  type Making, type SectionClass, type SteelConstants, type SteelGrade, type SteelProfile,
} from "./steelSection";
import { compareSymbols, fillThroat, roundThroat, weldForce, weldGroup, weldInputs, weldStrength, type MemberWeld, type SymbolVerdict, type WeldPlace, type WeldSymbol } from "./steelWeld";

export type Run = ReturnType<typeof readRun>;
export interface LoadCase { id: string; run: Run; frame: number }
export interface Combination { id: string; factors: Record<string, number> }

export interface SteelCheckOptions {
  /** Grade for every member, instead of the one saved with the run. */
  grade?: SteelGrade;
  /** Yield strength [MPa] for every member, instead of a grade. */
  yield?: number;
  gammaM0?: number;
  gammaM1?: number;
  /** How I, H and U sections are made (default rolled). */
  open?: "rolled" | "welded";
  /** How tubes are made (default coldFormed, the lower buckling curve). */
  hollow?: "hotFinished" | "coldFormed" | "welded";
  /** The frame can sway: equivalent moment factors are at least 0.9 (default true). */
  sway?: boolean;
  /** Buckling length over member length, for every member (default 1). */
  lengthFactor?: { strong?: number; weak?: number };
  /** Buckling lengths [m] of single members, by member id. */
  lengths?: Record<string, { strong?: number; weak?: number }>;
  /** Size the fillet welds at the member ends too. */
  welds?: { gammaM2?: number; /** Ultimate strength [MPa] instead of Table 3.1. */ ultimate?: number; symbols?: WeldSymbol[] };
}

export type Quantity = [symbol: string, value: number, unit: string];
export interface SteelCheck {
  name: string;
  clause: string;
  utilisation: number;
  formula: string;
  inputs: Quantity[];
  combination: string;
  /** Distance from the start of the member [m], and the element there. Member checks have none. */
  at?: number;
  element?: number;
}
export interface SteelMember {
  /** Lowest element number of the member, as text. */
  id: string;
  name: string;
  elements: number[];
  length: number;
  section: string;
  status: "ok" | "over" | "refused";
  /** Why nothing was checked. */
  reason?: string;
  utilisation?: number;
  governing?: SteelCheck;
  checks: SteelCheck[];
  grade?: string;
  yield?: number;
  sectionClass?: SectionClass;
  bucklingLength?: { strong: number; weak: number };
  /** Fillet welds at the start and the end, when asked for. */
  welds?: MemberWeld[];
  /** Why the welds have no size. */
  weldReason?: string;
  notChecked: string[];
  notes: string[];
}
export interface SteelReport {
  members: SteelMember[];
  combinations: Combination[];
  /** Largest utilisation of all checked members. */
  utilisation?: number;
  governing?: string;
  over: number;
  refused: number;
  /** Weld symbols of the CAD model beside the sizes that the forces need. */
  symbols?: SymbolVerdict[];
  settings: Required<Pick<SteelCheckOptions, "gammaM0" | "gammaM1" | "open" | "hollow" | "sway">>;
  notes: string[];
}

export const STEEL_DISCLAIMER =
  "This is a check aid to EN 1993-1-1:2005 with the values shown. It does not replace the check of a structural engineer, a national annex or the design of joints.";
const LTB = "Lateral-torsional buckling (6.3.2). Members in bending are taken as held sideways.";

/**
 * The load cases of a run: its named cases, else its steps. A run that stands
 * for one load case by name counts with its last step.
 */
export function casesOf(run: Run, name?: string): LoadCase[] {
  const named = run.frames.some((f) => f.case !== undefined), last = run.frames.length - 1;
  if (name && !named) return [{ id: name, run, frame: last }];
  return run.frames.map((f, i) => ({ id: `${name ? `${name} ` : ""}${f.case ?? `Step ${f.step}`}`, run, frame: i }));
}

/** "ULS 1: 1.35*G + 1.5*Q", one combination per line. */
export function parseCombinations(text: string): Combination[] {
  const out: Combination[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    const id = colon > 0 ? line.slice(0, colon).trim() : line;
    const factors: Record<string, number> = {};
    let sign = 1;
    for (const part of line.slice(colon + 1).trim().split(/\s+([+-])\s+/)) {
      if (part === "+" || part === "-") { sign = part === "-" ? -1 : 1; continue; }
      const match = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*[*·×]\s*(.+)$/.exec(part.trim());
      const name = (match ? match[2] : part).trim();
      if (!name) throw Error(`Combination "${line}": a load case is missing. Write for example: ULS 1: 1.35*G + 1.5*Q`);
      factors[name] = (factors[name] ?? 0) + sign * (match ? Number(match[1]) : 1);
    }
    out.push({ id, factors });
  }
  return out;
}

interface Chain { elements: { member: Member; turned: boolean }[]; length: number; curved: boolean }
const STRAIGHT = Math.cos((0.5 * Math.PI) / 180), GENTLE = Math.cos((15 * Math.PI) / 180);

/** Straight members: elements of one section in line, whatever way each of them points. */
function chainsOf(members: Member[]): Chain[] {
  const at = new Map<number, Member[]>();
  for (const m of members) for (const n of m.nodes) at.set(n.id, [...(at.get(n.id) ?? []), m]);
  const direction = (m: Member): Vec => delta(m.nodes[1].x, m.nodes[0].x).map((v) => v / lengthOf(m));
  /** Cosine of the turn from `m` into the element beyond its node `id`, and that element. */
  const beyond = (m: Member, id: number): { next: Member; cos: number } | undefined => {
    const here = at.get(id)!;
    if (here.length !== 2) return undefined;
    const next = here[0] === m ? here[1] : here[0];
    if (next.property !== m.property) return undefined;
    const a = direction(m).map((v) => (m.nodes[1].id === id ? v : -v)), b = direction(next).map((v) => (next.nodes[0].id === id ? v : -v));
    return { next, cos: a.reduce((s, v, i) => s + v * b[i], 0) };
  };
  // A profile that is rolled about its axis from one element to the next is another member.
  const sameRoll = (a: Member, b: Member): boolean => Math.abs(transverseAxes(a).y.reduce((s, v, i) => s + v * transverseAxes(b).y[i], 0)) > STRAIGHT;
  const seen = new Set<Member>(), chains: Chain[] = [];
  for (const start of members) {
    if (seen.has(start)) continue;
    const grow = (id: number): { member: Member; far: number }[] => {
      const list: { member: Member; far: number }[] = [];
      let m = start, node = id;
      for (;;) {
        const step = beyond(m, node);
        if (!step || seen.has(step.next) || step.cos < STRAIGHT || !sameRoll(m, step.next)) return list;
        m = step.next;
        node = m.nodes[0].id === node ? m.nodes[1].id : m.nodes[0].id;
        seen.add(m);
        list.push({ member: m, far: node });
      }
    };
    seen.add(start);
    const after = grow(start.nodes[1].id), before = grow(start.nodes[0].id).reverse();
    const elements = [
      ...before.map(({ member, far }) => ({ member, turned: member.nodes[0].id !== far })),
      { member: start, turned: false },
      ...after.map(({ member, far }) => ({ member, turned: member.nodes[1].id !== far })),
    ];
    const first = elements[0], last = elements[elements.length - 1];
    const turns = [beyond(first.member, first.member.nodes[first.turned ? 1 : 0].id), beyond(last.member, last.member.nodes[last.turned ? 0 : 1].id)];
    chains.push({
      elements, length: elements.reduce((s, e) => s + lengthOf(e.member), 0),
      // A piece of an arc bends a little at both of its ends.
      curved: turns.every((t) => t !== undefined && t.cos < STRAIGHT && t.cos > GENTLE),
    });
  }
  // The two end pieces of an arc bend at one end only.
  const arcs = new Set(chains.filter((c) => c.curved).flatMap((c) => c.elements.map((e) => e.member)));
  if (arcs.size) for (const c of chains) {
    for (const e of [c.elements[0], c.elements[c.elements.length - 1]]) for (const n of e.member.nodes) {
      const step = beyond(e.member, n.id);
      if (step && arcs.has(step.next) && step.cos < STRAIGHT && step.cos > GENTLE) c.curved = true;
    }
  }
  return chains;
}

/** Axial force (tension positive), shear along height and width, torsion, bending over height and width. */
type Forces = [N: number, Vh: number, Vb: number, T: number, Ms: number, Mw: number];
interface Point { s: number; element: number; f: Forces }
const DIVISIONS = 8;

/** Forces along a member, from each element's own stations continued to its ends. */
function forcesAlong(chain: Chain, members: Map<number, Member>, peak: boolean): { points: Point[]; sparse: boolean } {
  const points: Point[] = [];
  const frame = transverseAxes(chain.elements[0].member);
  const flipFrame = chain.elements[0].turned ? -1 : 1;
  const dot = (a: Vec, b: Vec): number => a.reduce((s, v, i) => s + v * b[i], 0);
  let start = 0, sparse = false;
  for (const { member, turned } of chain.elements) {
    const m = members.get(member.element);
    if (!m) throw Error(`Element ${member.element} is missing in one of the load cases. They must come from the same mesh.`);
    const length = lengthOf(m), rows = stations([m]).map((r) => ({ t: r.t, values: r.values }));
    const distinct = rows.length > 1 && rows.every((r, i) => i === 0 || r.t - rows[i - 1].t > 1e-6);
    if (!distinct) sparse = true;
    const own = transverseAxes(m), sign = turned ? -1 : 1;
    const ts = distinct ? Array.from({ length: DIVISIONS + 1 }, (_, i) => i / DIVISIONS) : rows.map((r) => r.t);
    if (turned) ts.reverse();
    for (const t of ts) {
      const v = distinct ? (peak ? between : extend)(rows, t) : rows.find((r) => r.t === t)!.values;
      const [N, Vy, Vz, T, My, Mz] = v.length === 3 ? [v[0], v[1], 0, 0, 0, v[2]] : v;
      // The cut face of a turned element looks the other way.
      const inFrame = (y: number, z: number, axis: Vec): number =>
        peak ? y * Math.abs(dot(own.y, axis)) + z * Math.abs(dot(own.z, axis)) : sign * flipFrame * (y * dot(own.y, axis) + z * dot(own.z, axis));
      points.push({ s: start + (turned ? 1 - t : t) * length, element: m.element, f: [N, inFrame(Vy, Vz, frame.y), inFrame(Vy, Vz, frame.z), T, inFrame(My, Mz, frame.z), inFrame(My, Mz, frame.y)] });
    }
    start += length;
  }
  return { points, sparse };
}

interface Part { factor: number; peak: boolean; points: Point[] }

/**
 * The forces of a combination. A peak acts either way, so it widens every force of
 * the other cases: with the axial force once towards compression and once towards tension.
 */
function combined(parts: Part[]): Point[][] {
  const sum = (list: Part[], i: number, j: number, weigh: (v: number) => number): number => list.reduce((s, q) => s + weigh(q.factor) * q.points[i].f[j], 0);
  const peaks = parts.filter((p) => p.peak), steady = parts.filter((p) => !p.peak);
  const points = (towards: number): Point[] => parts[0].points.map((p, i) => ({
    ...p,
    f: p.f.map((_, j) => {
      const still = sum(steady, i, j, (v) => v), swing = sum(peaks, i, j, Math.abs);
      return still + (j === 0 ? towards : still < 0 ? -1 : 1) * swing;
    }) as Forces,
  }));
  return peaks.length ? [points(-1), points(1)] : [points(0)];
}

/** Table B.3: equivalent uniform moment factor of one bending diagram over the member. */
export function momentFactor(points: { s: number; M: number }[], length: number): number {
  const at = (s: number): number => points.reduce((best, p) => (Math.abs(p.s - s) < Math.abs(best.s - s) ? p : best)).M;
  const a = at(0), b = at(length), mid = at(length / 2);
  const peak = Math.max(...points.map((p) => Math.abs(p.M)));
  if (!(peak > 0)) return 1;
  const Mh = Math.abs(a) >= Math.abs(b) ? a : b, other = Math.abs(a) >= Math.abs(b) ? b : a;
  const psi = Mh === 0 ? 1 : other / Mh;
  // A diagram with its peak elsewhere is outside the table.
  if (peak > 1.02 * Math.max(Math.abs(Mh), Math.abs(mid))) return 1;
  if (Math.abs(mid - (a + b) / 2) <= 0.01 * peak) return Math.max(0.4, 0.6 + 0.4 * psi);
  // The columns for an even load are never below those for a point load.
  if (Math.abs(mid) <= Math.abs(Mh)) {
    const as = mid / Mh;
    if (as >= 0) return Math.max(0.4, 0.2 + 0.8 * as);
    return Math.max(0.4, (psi >= 0 ? 0.1 : 0.1 * (1 - psi)) - 0.8 * as);
  }
  const ah = Mh / mid;
  return ah >= 0 || psi >= 0 ? 0.95 + 0.05 * ah : 0.95 + 0.05 * ah * (1 + 2 * psi);
}

interface Steel { p: SteelProfile; k: SteelConstants; fy: number; E: number; g0: number; g1: number }

const kN = (v: number): number => v / 1e3, kNm = (v: number): number => v / 1e6;

export interface SectionResult { utilisation: number; name: string; clause: string; formula: string; inputs: () => Quantity[] }

/** 6.2 at one cut. Forces in N and N·mm. */
export function sectionChecks({ p, k, fy, g0 }: Steel, f: Forces, cls: SectionClass): SectionResult[] {
  const [N, Vh, Vb, T, Ms, Mw] = f.map((v, i) => (i ? Math.abs(v) : v)) as Forces;
  const fd = fy / g0, shear = fd / Math.sqrt(3), out: SectionResult[] = [];
  const Npl = k.A * fd;
  if (N !== 0) out.push({
    name: N > 0 ? "Tension" : "Compression", clause: N > 0 ? "6.2.3" : "6.2.4", utilisation: Math.abs(N) / Npl,
    formula: "N_Ed / (A·f_y/γ_M0)", inputs: () => [["N_Ed", kN(Math.abs(N)), "kN"], ["A", k.A, "mm²"], ["N_pl,Rd", kN(Npl), "kN"]],
  });
  const tau = T / k.Wt / shear;
  const rest = p.shape === "i" || p.shape === "u" ? Math.sqrt(Math.max(0, 1 - tau / 1.25)) : Math.max(0, 1 - tau);
  if (T > 0) out.push({
    name: "Torsion", clause: "6.2.7", utilisation: tau, formula: "T_Ed / (W_t·f_y/(√3·γ_M0))",
    inputs: () => [["T_Ed", kNm(T), "kN·m"], ["W_t", k.Wt, "mm³"], ["T_Rd", kNm(k.Wt * shear), "kN·m"]],
  });
  const rho = (V: number, Av: number): number => {
    const share = rest > 0 ? V / (Av * shear * rest) : 0;
    return share > 0.5 ? Math.min(1, (2 * share - 1) ** 2) : 0;
  };
  for (const [V, Av, side] of [[Vh, k.Avh, "height"], [Vb, k.Avb, "width"]] as const) if (V > 0 && rest > 0) {
    out.push({
      name: `Shear along the ${side}`, clause: T > 0 ? "6.2.6, 6.2.7" : "6.2.6", utilisation: V / (Av * shear * rest), formula: "V_Ed / (A_v·f_y/(√3·γ_M0))",
      inputs: () => [["V_Ed", kN(V), "kN"], ["A_v", Av, "mm²"], ["V_pl,Rd", kN(Av * shear * rest), "kN"]],
    });
  }
  if (!(Ms > 0 || Mw > 0)) return out;
  const rh = rho(Vh, k.Avh), rb = rho(Vb, k.Avb);
  const plastic = cls <= 2, open = p.shape === "i" || p.shape === "u";
  const Nv = Npl - (rh * k.Avh + rb * k.Avb) * fd, n = Nv > 0 ? Math.abs(N) / Nv : 1;
  const full = { s: (plastic ? k.Wpls : k.Wels) * fd, w: (plastic ? k.Wplw : k.Welw) * fd };
  const Aw = (p.h - 2 * p.f) * p.t;
  // 6.2.8(5) for the web of I, H and U sections; other shapes lose the whole section's share.
  const Rs = plastic && open ? Math.min(full.s, (k.Wpls - (rh * Aw ** 2) / (4 * p.t)) * fd) : full.s * (1 - rh);
  const Rw = full.w * (1 - rb);
  const linear = n + (Ms > 0 ? Ms / Rs : 0) + (Mw > 0 ? Mw / Rw : 0);
  let value = linear, formula = "N_Ed/N_Rd + M_s/M_s,Rd + M_w/M_w,Rd", clause = plastic ? "6.2.1(7)" : "6.2.9.2";
  const inputs: Quantity[] = [["M_s,Ed", kNm(Ms), "kN·m"], ["M_s,Rd", kNm(Rs), "kN·m"], ...(Mw > 0 ? ([["M_w,Ed", kNm(Mw), "kN·m"], ["M_w,Rd", kNm(Rw), "kN·m"]] as Quantity[]) : []), ...(N !== 0 ? ([["n", n, ""]] as Quantity[]) : []), ...(rh > 0 ? ([["ρ", rh, ""]] as Quantity[]) : [])];
  const reduced = plastic && n < 1 ? withAxialForce(p, k, n) : undefined;
  if (reduced) {
    const Ns = Math.min(Rs, Rs * reduced.s), Nw = Math.min(Rw, Rw * reduced.w);
    const a = Ms / Ns, b = Mw / Nw;
    const both = Ms > 0 && Mw > 0 ? a ** reduced.alpha + b ** reduced.beta : 0;
    const code = Math.max(a, b, both);
    if (N !== 0) inputs.push(["M_N,s,Rd", kNm(Ns), "kN·m"], ...(Mw > 0 ? ([["M_N,w,Rd", kNm(Nw), "kN·m"]] as Quantity[]) : []));
    if (code <= linear) {
      value = code;
      formula = both === code ? "(M_s/M_N,s,Rd)^α + (M_w/M_N,w,Rd)^β" : a >= b ? `M_s,Ed / M_${N !== 0 ? "N," : ""}s,Rd` : `M_w,Ed / M_${N !== 0 ? "N," : ""}w,Rd`;
      clause = N !== 0 || both === code ? "6.2.9.1" : rh > 0 ? "6.2.8" : "6.2.5";
      if (both === code) inputs.push(["α", reduced.alpha, ""], ["β", reduced.beta, ""]);
    }
  }
  out.push({ name: N !== 0 ? "Bending with axial force" : "Bending", clause: rh > 0 || rb > 0 ? `${clause}, 6.2.8` : clause, utilisation: value, formula, inputs: () => inputs });
  return out;
}

/** 6.2.9.1: what the axial share `n` leaves of the plastic moments, and the exponents for both axes. */
function withAxialForce(p: SteelProfile, k: SteelConstants, n: number): { s: number; w: number; alpha: number; beta: number } | undefined {
  switch (p.shape) {
    case "i": {
      const a = Math.min(0.5, (k.A - 2 * p.b * p.f) / k.A);
      return { s: Math.min(1, (1 - n) / (1 - 0.5 * a)), w: n <= a ? 1 : 1 - ((n - a) / (1 - a)) ** 2, alpha: 2, beta: Math.max(1, 5 * n) };
    }
    case "box": {
      const aw = Math.min(0.5, (k.A - 2 * p.b * p.t) / k.A), af = Math.min(0.5, (k.A - 2 * p.h * p.t) / k.A);
      const e = Math.min(6, n * n >= 1 / 1.13 ? 6 : 1.66 / (1 - 1.13 * n * n));
      return { s: Math.min(1, (1 - n) / (1 - 0.5 * aw)), w: Math.min(1, (1 - n) / (1 - 0.5 * af)), alpha: e, beta: e };
    }
    // The 2005 text gives the exponents only; the reduction is that of EN 1993-1-1:2022.
    case "pipe": return { s: 1 - n ** 1.7, w: 1 - n ** 1.7, alpha: 2, beta: 2 };
    case "rectangle": return { s: 1 - n * n, w: 1 - n * n, alpha: 1, beta: 1 };
    default: return undefined;
  }
}

export interface ColumnInput { lengths: { strong: number; weak: number }; making: Making; compression: number; Ms: number; Mw: number; Cm: { s: number; w: number; lt: number }; cls: SectionClass }

/** 6.3.1 and 6.3.3 for one member. Lengths in mm, forces in N and N·mm. */
export function memberChecks({ p, k, fy, E, g1 }: Steel, c: ColumnInput): SectionResult[] {
  if (!(c.compression > 0)) return [];
  const curve = bucklingCurves(p, c.making, fy), NRk = k.A * fy, out: SectionResult[] = [];
  const axis = (I: number, L: number, which: "strong" | "weak"): { chi: number; lambda: number } => {
    const Ncr = (Math.PI ** 2 * E * I) / L ** 2, lambda = Math.sqrt(NRk / Ncr), chi = reduction(lambda, curve[which]);
    out.push({
      name: `Buckling about the ${which} axis`, clause: "6.3.1", utilisation: c.compression / ((chi * NRk) / g1), formula: "N_Ed / (χ·A·f_y/γ_M1)",
      inputs: () => [["N_Ed", kN(c.compression), "kN"], ["L_cr", L / 1e3, "m"], ["N_cr", kN(Ncr), "kN"], ["λ̄", lambda, ""], [`χ (curve ${curve[which]})`, chi, ""], ["N_b,Rd", kN((chi * NRk) / g1), "kN"]],
    });
    return { chi, lambda };
  };
  const s = axis(k.Is, c.lengths.strong, "strong"), w = axis(k.Iw, c.lengths.weak, "weak");
  // 6.3.3 covers doubly symmetric sections.
  if (!(c.Ms > 0 || c.Mw > 0) || p.shape === "u") return out;
  const ns = c.compression / ((s.chi * NRk) / g1), nw = c.compression / ((w.chi * NRk) / g1);
  const between = (v: number, top: number): number => Math.max(0, Math.min(v, top));
  const plastic = c.cls <= 2, stiff = p.shape === "pipe" || p.shape === "circle" || p.shape === "box";
  const kss = plastic ? c.Cm.s * (1 + between(s.lambda - 0.2, 0.8) * ns) : c.Cm.s * (1 + 0.6 * Math.min(s.lambda, 1) * ns);
  const kww = !plastic ? c.Cm.w * (1 + 0.6 * Math.min(w.lambda, 1) * nw)
    : stiff ? c.Cm.w * (1 + between(w.lambda - 0.2, 0.8) * nw) : c.Cm.w * (1 + between(2 * w.lambda - 0.6, 1.4) * nw);
  const ksw = plastic ? 0.6 * kww : kww;
  const drop = ((plastic ? 0.1 : 0.05) * Math.min(w.lambda, 1) * nw) / (Math.max(c.Cm.lt, 0.4) - 0.25);
  const kws = stiff ? (plastic ? 0.6 : 0.8) * kss : plastic && w.lambda < 0.4 ? Math.min(0.6 + w.lambda, 1 - drop) : 1 - drop;
  const Rs = ((plastic ? k.Wpls : k.Wels) * fy) / g1, Rw = ((plastic ? k.Wplw : k.Welw) * fy) / g1;
  const factors = { kss: Math.max(0, kss), ksw: Math.max(0, ksw), kws: Math.max(0, kws), kww: Math.max(0, kww) };
  for (const [name, n, a, b, chi, clause] of [
    ["Compression with bending, strong axis", ns, factors.kss, factors.ksw, s.chi, "6.3.3 (6.61)"],
    ["Compression with bending, weak axis", nw, factors.kws, factors.kww, w.chi, "6.3.3 (6.62)"],
  ] as const) {
    out.push({
      name, clause, utilisation: n + (a * c.Ms) / Rs + (b * c.Mw) / Rw, formula: "N_Ed/(χ·N_Rk/γ_M1) + k_s·M_s/(M_s,Rk/γ_M1) + k_w·M_w/(M_w,Rk/γ_M1), with χ_LT = 1",
      inputs: () => [["N_Ed", kN(c.compression), "kN"], ["χ", chi, ""], ["M_s,Ed", kNm(c.Ms), "kN·m"], ["M_w,Ed", kNm(c.Mw), "kN·m"], ["k_s", a, ""], ["k_w", b, ""], ["C_m,s", c.Cm.s, ""], ["C_m,w", c.Cm.w, ""]],
    });
  }
  return out;
}

/** The dimensions behind a section of the run, or why they are not usable. */
export function steelOf(s: RunSection): { profile?: SteelProfile; E: number; reason?: string } {
  const design = s.design;
  const E = s.young !== undefined ? s.young / 1e6 : design ? design.materials[design.regions[0].material].E : 210000;
  if (!(E >= 185000 && E <= 225000)) return { E, reason: `Its Young's modulus is ${Number((E / 1000).toPrecision(4))} GPa, which is not structural steel.` };
  if (design) {
    const profile = profileOfDesign(design);
    return profile ? { profile, E } : { E, reason: "Its drawn section is not an unchanged I, channel, tube or bar of the profile library." };
  }
  const q = s.profile;
  if (!q || q.shape === "custom") return { E, reason: "The run holds no section dimensions. Choose a section shape for its material instead of typed values, and run again." };
  const mm = (v: number | undefined): number => (v ?? 0) * 1000;
  if (q.shape === "circle" || q.shape === "pipe") return { E, profile: { shape: q.shape, name: s.name, b: mm(q.diameter), h: mm(q.diameter), t: mm(q.wall), f: 0, r: 0 } };
  if (["rectangle", "box", "i", "u"].includes(q.shape)) return { E, profile: { shape: q.shape as SteelProfile["shape"], name: s.name, b: mm(q.width), h: mm(q.height), t: q.shape === "rectangle" ? 0 : mm(q.wall), f: mm(q.flange), r: mm(q.radius) } };
  return { E, reason: `${q.shape === "ellipse" ? "Elliptical sections" : `Sections of shape "${q.shape}"`} are not covered.` };
}

const number = (v: number): string => String(Number(v.toPrecision(4)));
export function describeProfile(p: SteelProfile): string {
  switch (p.shape) {
    case "i": return `I ${number(p.h)}×${number(p.b)}×${number(p.t)}×${number(p.f)}${p.r ? `, r ${number(p.r)}` : ""}`;
    case "u": return `U ${number(p.h)}×${number(p.b)}×${number(p.t)}×${number(p.f)}${p.r ? `, r ${number(p.r)}` : ""}`;
    case "box": return `Tube ${number(p.h)}×${number(p.b)}×${number(p.t)}`;
    case "pipe": return `Round tube ${number(p.b)}×${number(p.t)}`;
    case "circle": return `Round bar ${number(p.b)}`;
    default: return `Flat bar ${number(p.h)}×${number(p.b)}`;
  }
}

/** Ends where a member runs on through the joint. Of several, the upright one does, as columns do; else the largest. */
function throughEnds(chains: Chain[], area: (c: Chain) => number): Set<string> {
  interface End { chain: Chain; end: 0 | 1; dir: Vec; roll: Vec }
  const at = new Map<number, End[]>();
  for (const chain of chains) for (const end of [0, 1] as const) {
    const { node, other, member } = endOf(chain, end);
    const dir = delta(other.x, node.x), n = Math.hypot(...dir);
    at.set(node.id, [...(at.get(node.id) ?? []), { chain, end, dir: dir.map((v) => v / n), roll: transverseAxes(member).y }]);
  }
  const dot = (a: Vec, b: Vec): number => a.reduce((s, v, i) => s + v * b[i], 0), out = new Set<string>();
  const nodes = chains.flatMap((c) => c.elements.flatMap((e) => e.member.nodes)), up = nodes.some((n) => Math.abs(n.x[2] - nodes[0].x[2]) > 1e-9) ? 2 : 1;
  for (const ends of at.values()) {
    const pairs: { a: End; b: End; rank: number }[] = [];
    ends.forEach((a, i) => ends.slice(i + 1).forEach((b) => {
      if (a.chain.elements[0].member.property === b.chain.elements[0].member.property && dot(a.dir, b.dir) < -STRAIGHT && Math.abs(dot(a.roll, b.roll)) > STRAIGHT) pairs.push({ a, b, rank: area(a.chain) + (Math.abs(a.dir[up]) > 0.7 ? 1e9 : 0) });
    }));
    pairs.sort((a, b) => b.rank - a.rank);
    // Two equal members that cross: one of them is cut, and it is not known which.
    if (pairs.length && !(pairs[1]?.rank > pairs[0].rank * 0.999)) for (const e of [pairs[0].a, pairs[0].b]) out.add(`${chains.indexOf(e.chain)} ${e.end}`);
  }
  return out;
}
const endOf = (chain: Chain, end: 0 | 1): { node: Member["nodes"][number]; other: Member["nodes"][number]; member: Member } => {
  const { member, turned } = chain.elements[end ? chain.elements.length - 1 : 0], far = (end === 1) !== turned;
  return { node: member.nodes[far ? 1 : 0], other: member.nodes[far ? 0 : 1], member };
};

/** Checks every member of a run under each combination; without combinations, under each load case on its own. */
export function checkSteel(cases: LoadCase[], combinations: Combination[] = [], options: SteelCheckOptions = {}): SteelReport {
  if (!cases.length) throw Error("No load case to check.");
  const settings = { gammaM0: options.gammaM0 ?? 1, gammaM1: options.gammaM1 ?? 1, open: options.open ?? "rolled", hollow: options.hollow ?? "coldFormed", sway: options.sway ?? true } as const;
  for (const key of ["gammaM0", "gammaM1"] as const) if (!(settings[key] >= 0.9 && settings[key] <= 2)) throw Error(`${key} must lie between 0.9 and 2.`);
  if (options.yield !== undefined && !(options.yield >= 100 && options.yield <= 1000)) throw Error("The yield strength must lie between 100 and 1000 MPa.");
  const byId = new Map(cases.map((c) => [c.id, c]));
  if (byId.size !== cases.length) throw Error("Two load cases have the same name. Give each its own.");
  const used: Combination[] = combinations.length ? combinations : cases.map((c) => ({ id: c.id, factors: { [c.id]: 1 } }));
  for (const c of used) {
    for (const [name, factor] of Object.entries(c.factors)) {
      if (!byId.has(name)) throw Error(`Combination "${c.id}" names the load case "${name}", which does not exist. Load cases: ${[...byId.keys()].slice(0, 12).join(", ")}.`);
      if (!Number.isFinite(factor)) throw Error(`Combination "${c.id}": the factor of "${name}" is not a number.`);
    }
    const sum = Object.values(c.factors);
    if (combinations.length && (sum.length !== 1 || sum[0] !== 1)) {
      const bent = Object.keys(c.factors).find((name) => byId.get(name)!.run.header.form.startsWith("NonLinear"));
      if (bent) throw Error(`Load case "${bent}" comes from a large-displacement run, so its forces cannot be factored or added. Solve each combination as its own run.`);
    }
  }
  const head = cases[0].run, frames = new Map<string, Frame>(cases.map((c) => [c.id, c.run.frames[c.frame]]));
  const first = frames.get(cases[0].id)!;
  const ids = new Map([...frames].map(([id, f]) => [id, new Map(f.members.map((m) => [m.element, m]))]));
  for (const c of cases.slice(1)) {
    if (c.run === head) continue;
    const own = ids.get(c.id)!;
    for (const m of first.members) {
      const o = own.get(m.element);
      if (!o || o.nodes.some((n, i) => Math.hypot(...delta(n.x, m.nodes[i].x)) > 1e-6 * lengthOf(m))) throw Error(`Load case "${c.id}" does not have element ${m.element} in the same place. The cases must come from the same mesh.`);
    }
  }
  const chains = chainsOf(first.members);
  const perSection = new Map<number, number>();
  for (const c of chains) perSection.set(c.elements[0].member.property, (perSection.get(c.elements[0].member.property) ?? 0) + 1);
  const report: SteelReport = { members: [], combinations: used, over: 0, refused: 0, settings, notes: [STEEL_DISCLAIMER] };
  const welds = options.welds, gammaM2 = welds?.gammaM2 ?? 1.25, places: WeldPlace[] = [];
  if (!(gammaM2 >= 0.9 && gammaM2 <= 2)) throw Error("gammaM2 must lie between 0.9 and 2.");
  if (welds?.ultimate !== undefined && !(welds.ultimate >= 200 && welds.ultimate <= 1200)) throw Error("The ultimate strength must lie between 200 and 1200 MPa.");
  // A beam is cut at the face of its neighbours, so its weld lies that far from the node.
  const reachAt = (node: number): number => 1.5 * Math.max(0, ...chains.flatMap((c) => ([0, 1] as const).some((e) => endOf(c, e).node.id === node) ? [c] : []).map((c) => { const { profile } = steelOf(head.header.sections[c.elements[0].member.property - 1]); return profile ? Math.max(profile.h, profile.b) / 1000 : 0; }));
  const through = welds ? throughEnds(chains, (c) => { const { profile } = steelOf(head.header.sections[c.elements[0].member.property - 1]); return profile ? steelConstants(profile).A : 0; }) : undefined;
  let sparse = false, single = 0, sharp = false, peaks = false;
  for (const [index, chain] of chains.entries()) {
    const property = chain.elements[0].member.property, section = head.header.sections[property - 1];
    const elements = chain.elements.map((e) => e.member.element), id = String(Math.min(...elements));
    const short = section.name.split(".").pop() || section.name;
    const member: SteelMember = {
      id, name: perSection.get(property)! > 1 ? `${short} · element${elements.length > 1 ? `s ${elements[0]}–${elements[elements.length - 1]}` : ` ${id}`}` : short,
      elements, length: chain.length, section: short, status: "ok", checks: [], notChecked: [], notes: [],
    };
    report.members.push(member);
    const refuse = (reason: string): void => { Object.assign(member, { status: "refused", reason, checks: [], notChecked: [], notes: [] }); report.refused++; };
    if (chain.curved) { refuse("It is a piece of a curved member, which these formulas do not cover."); continue; }
    const { profile, E, reason } = steelOf(section);
    if (!profile) { refuse(reason!); continue; }
    member.section = describeProfile(profile);
    const grade = options.grade ?? (section.grade && section.grade !== "none" ? section.grade : undefined);
    if (options.yield === undefined && !grade) { refuse("No steel grade is known. Choose one here, or give the material a grade before the run."); continue; }
    let steel: Steel;
    try {
      checkProfile(profile);
      const fy = options.yield ?? yieldOf(grade as SteelGrade, thicknessOf(profile));
      steel = { p: profile, k: steelConstants(profile), fy, E, g0: settings.gammaM0, g1: settings.gammaM1 };
      Object.assign(member, { grade: options.yield === undefined ? grade : undefined, yield: fy });
    } catch (error) { refuse(error instanceof Error ? error.message : String(error)); continue; }
    const own = options.lengths?.[id];
    const Lcr = { strong: own?.strong ?? chain.length * (options.lengthFactor?.strong ?? 1), weak: own?.weak ?? chain.length * (options.lengthFactor?.weak ?? 1) };
    if (!(Lcr.strong > 0 && Lcr.weak > 0)) throw Error(`${member.name}: buckling lengths must be positive.`);
    member.bucklingLength = Lcr;
    const perCase = new Map([...ids].map(([key, map]) => [key, forcesAlong(chain, map, frames.get(key)!.peak === true)]));
    if ([...perCase.values()].some((v) => v.sparse)) sparse = true;
    if (elements.length === 1) single++;
    const making: Making = profile.shape === "i" || profile.shape === "u" ? settings.open : settings.hollow === "hotFinished" ? "rolled" : settings.hollow;
    const best = new Map<string, { r: SectionResult; combination: string; point?: Point }>();
    const keep = (r: SectionResult, combination: string, point?: Point): void => {
      if (!(r.utilisation <= (best.get(r.name)?.r.utilisation ?? -1))) best.set(r.name, { r, combination, point });
    };
    let worstClass: SectionClass = 1, four = "", bent = false, twisted = 0;
    const group = welds && grade ? weldGroup(profile) : undefined, atEnd: ({ q: number; f: Forces; combination: string } | undefined)[] = [undefined, undefined];
    for (const combination of used) {
      const parts = Object.entries(combination.factors).filter(([, v]) => v !== 0).map(([name, factor]): Part => ({ factor, peak: frames.get(name)!.peak === true, points: perCase.get(name)!.points }));
      if (!parts.length) continue;
      const shaken = parts.some((p) => p.peak);
      if (shaken) peaks = true;
      for (const points of combined(parts)) {
        // Rounding leftovers of the solver are not forces.
        const big = Math.max(...points.map((p) => Math.max(Math.abs(p.f[0]), Math.abs(p.f[1]), Math.abs(p.f[2]))), 1e-9);
        const bigM = Math.max(...points.map((p) => Math.max(Math.abs(p.f[3]), Math.abs(p.f[4]), Math.abs(p.f[5]))), big * chain.length * 1e-6);
        let cls: SectionClass = 1;
        const clean = points.map((p) => ({ ...p, f: p.f.map((v, i) => (Math.abs(v) < 1e-7 * (i < 3 ? big : bigM) ? 0 : i < 3 ? v : v * 1000)) as Forces }));
        if (group) for (const end of [0, 1] as const) {
          const f = clean[end ? clean.length - 1 : 0].f, q = weldForce(group, f);
          if (q > (atEnd[end]?.q ?? 0)) atEnd[end] = { q, f, combination: combination.id };
        }
        for (const p of clean) {
          const here = sectionClass(profile, steel.k, steel.fy, -p.f[0], { strong: Math.abs(p.f[4]), weak: Math.abs(p.f[5]) });
          if (here > cls) cls = here;
          if (here === 4) { four = `${combination.id}, element ${p.element}`; break; }
          for (const r of sectionChecks(steel, p.f, here)) {
            keep(r, combination.id, p);
            if (r.name === "Torsion") twisted = Math.max(twisted, r.utilisation);
          }
          if (p.f[4] !== 0) bent = true;
        }
        if (four) break;
        if (cls > worstClass) worstClass = cls;
        const compression = Math.max(0, ...clean.map((p) => -p.f[0]));
        if (!(compression > 0)) continue;
        // Peaks have no sign, so their diagram says nothing about its shape.
        const factor = (j: 4 | 5): number => shaken ? 1 : momentFactor(clean.map((p) => ({ s: p.s, M: p.f[j] })), chain.length);
        const s = factor(4), w = factor(5), floor = settings.sway ? 0.9 : 0;
        for (const r of memberChecks(steel, {
          lengths: { strong: Lcr.strong * 1000, weak: Lcr.weak * 1000 }, making, compression, cls,
          Ms: Math.max(...clean.map((p) => Math.abs(p.f[4]))), Mw: Math.max(...clean.map((p) => Math.abs(p.f[5]))), Cm: { s: Math.max(floor, s), w: Math.max(floor, w), lt: s },
        })) keep(r, combination.id);
      }
      if (four) break;
    }
    if (four) { refuse(`Its section is class 4 (${four}): parts of it buckle locally before they yield, which needs the effective widths of EN 1993-1-5.`); continue; }
    member.sectionClass = worstClass;
    member.checks = [...best.values()].map(({ r, combination, point }): SteelCheck => ({
      name: r.name, clause: r.clause, utilisation: r.utilisation, formula: r.formula, inputs: r.inputs(), combination, ...(point ? { at: point.s, element: point.element } : {}),
    })).sort((a, b) => b.utilisation - a.utilisation);
    member.governing = member.checks[0];
    if (welds && !group) member.weldReason = "The strength of the welds needs a steel grade, not a yield strength alone.";
    else if (group) {
      const strength = weldStrength(grade as SteelGrade, thicknessOf(profile), gammaM2, welds!.ultimate);
      member.welds = ([0, 1] as const).map((end): MemberWeld => {
        const { node, other } = endOf(chain, end), worst = atEnd[end], weld: MemberWeld = { node: node.id, at: [...node.x] };
        if (through!.has(`${index} ${end}`)) weld.none = "The member runs through this joint.";
        else if (!worst) weld.none = "No force acts at this end.";
        else {
          const needed = worst.q / strength.fvwd, throat = roundThroat(needed);
          Object.assign(weld, { needed, throat, ...(throat > fillThroat(profile) ? { butt: true } : {}), combination: worst.combination, inputs: weldInputs(group, worst.f, strength, worst.q) });
        }
        const axes = transverseAxes(endOf(chain, end).member), d = delta(other.x, node.x), n = Math.hypot(...d);
        places.push({ member: id, name: member.name, weld, profile, inward: d.map((v) => v / n), y: axes.y, z: axes.z, reach: Math.min(chain.length / 2, reachAt(node.id)) });
        return weld;
      });
    }
    member.utilisation = member.governing?.utilisation ?? 0;
    if (member.utilisation > 1) { member.status = "over"; report.over++; }
    const round = profile.shape === "pipe" || profile.shape === "circle";
    const e = Math.sqrt(235 / steel.fy);
    if (bent && !round && profile.h > profile.b * 1.001) member.notChecked.push(LTB);
    if (profile.shape === "u") member.notChecked.push("Torsional-flexural buckling (6.3.1.4), and compression with bending of channels.");
    if ((profile.shape === "i" || profile.shape === "u") && (profile.h - 2 * profile.f) / profile.t > 72 * e) member.notChecked.push("Shear buckling of the web (EN 1993-1-5).");
    if (profile.shape !== "box" && !round && twisted > 0.05) member.notChecked.push("Stress from warping under torsion.");
    if (profile.shape === "box") sharp = true;
  }
  if (welds) {
    report.notes.push(`Welds: fillets all round the end, simplified method of EN 1993-1-8 4.5.3.3 with γ_M2 = ${gammaM2}, throats from 3 mm. They carry the member forces only. The plates and walls they join are not checked.`);
    if (welds.symbols) report.symbols = compareSymbols(welds.symbols, places);
  }
  const checked = report.members.filter((m) => m.utilisation !== undefined).sort((a, b) => b.utilisation! - a.utilisation!);
  if (checked.length) { report.utilisation = checked[0].utilisation; report.governing = checked[0].id; }
  report.notes.push("Buckling lengths are the member lengths unless you change them. A frame that can sway needs longer ones, or forces from a second-order analysis.");
  if (peaks) report.notes.push("Earthquake peaks count with both signs and as if all of them acted at once, which is on the safe side.");
  if (single) report.notes.push(`${single} member(s) are a single element. A peak between their ends is missed when a load acts there: divide such members into several elements.`);
  if (sparse) report.notes.push("Some elements saved one station only, so their ends are not covered.");
  if (sharp) report.notes.push("Tubes count with sharp corners. Real ones have a few percent less area.");
  return report;
}

/** One row per member, for a spreadsheet. */
export function steelCheckCsv(report: SteelReport): string {
  const quote = (v: unknown): string => { const s = v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ["member", "elements", "section", "grade", "fy_MPa", "length_m", "Lcr_strong_m", "Lcr_weak_m", "class", "status", "utilisation", "check", "clause", "combination", "at_m", "element", "weld_start_mm", "weld_end_mm", "not_checked", "reason"];
  return [head, ...report.members.map((m) => [
    m.name, m.elements.join(" "), m.section, m.grade, m.yield, m.length, m.bucklingLength?.strong, m.bucklingLength?.weak, m.sectionClass, m.status,
    m.utilisation, m.governing?.name, m.governing?.clause, m.governing?.combination, m.governing?.at, m.governing?.element, m.welds?.[0].throat, m.welds?.[1].throat, m.notChecked.join(" "), m.reason,
  ])].map((row) => row.map(quote).join(",")).join("\n") + "\n";
}
