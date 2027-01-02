import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { bucklingCurves, profileOfDesign, reduction, sectionClass, steelConstants, yieldOf, type SteelProfile } from "../sections/steelSection";
import { casesOf, checkSteel, memberChecks, momentFactor, parseCombinations, sectionChecks, steelCheckCsv, type Quantity, type SteelCheckOptions } from "../sections/steelCheck";
import { analyse } from "../sections/analysis";
import { profile as drawn } from "../sections/profile";
import { readRun, transverseAxes, type Member, type RunSection } from "../sections/results";
import { readWeldSymbols, roundThroat, weldForce, weldGroup, weldStrength } from "../sections/steelWeld";
import { memberForceTable } from "../sections/memberTable";
import { steelMemberCheck } from "../mcp/tools";

const near = (v: number, ref: number, tol = 0.01): void => assert.ok(Math.abs(v - ref) <= tol * Math.abs(ref), `${v} is not within ${tol * 100}% of ${ref}`);
const value = (inputs: Quantity[], symbol: string): number => inputs.find(([s]) => s.startsWith(symbol))![1];
const I = (h: number, b: number, t: number, f: number, r: number): SteelProfile => ({ shape: "i", b, h, t, f, r });
const HEA260 = I(250, 260, 7.5, 12.5, 24), IPE300 = I(300, 150, 7.1, 10.7, 15);
const tube = (b: number, h: number, t: number): SteelProfile => ({ shape: "box", b, h, t, f: 0, r: 0 });

test("rolled sections reach the constants of EN 10365 within 0.2%", () => {
  const a = steelConstants(HEA260);
  for (const [v, ref] of [[a.A, 8682], [a.Is, 10450e4], [a.Iw, 3668e4], [a.Wels, 836.4e3], [a.Wpls, 919.8e3], [a.Wplw, 430.2e3], [a.Avh, 2876], [a.It, 52.37e4]]) near(v, ref, 0.002);
  const b = steelConstants(IPE300);
  for (const [v, ref] of [[b.A, 5381], [b.Is, 8356e4], [b.Iw, 603.8e4], [b.Wpls, 628.4e3], [b.Wplw, 125.2e3], [b.Avh, 2568], [b.It, 20.12e4]]) near(v, ref, 0.002);
  // UPE 200, a channel with parallel flanges.
  const c = steelConstants({ shape: "u", b: 80, h: 200, t: 6, f: 11, r: 13 });
  for (const [v, ref] of [[c.A, 2900], [c.Is, 1909e4], [c.Iw, 187.3e4], [c.Wpls, 220.1e3], [c.It, 8.89e4]]) near(v, ref, 0.002);
});

test("sharp-cornered constants equal the triangulated section", () => {
  for (const [p, shape, t, f] of [[I(200, 100, 6, 9, 0), "I", 6, 9], [{ ...I(200, 80, 6, 11, 0), shape: "u" }, "Channel", 6, 11], [tube(100, 200, 6), "RHS", 6, 6], [{ shape: "rectangle", b: 40, h: 90, t: 0, f: 0, r: 0 }, "Rectangle", 6, 6]] as [SteelProfile, "I", number, number][]) {
    const k = steelConstants(p), a = analyse(drawn(shape, p.b, p.h, t, f)).properties;
    for (const [v, ref] of [[k.A, a.A], [k.Is, a.I33], [k.Iw, a.I22], [k.Wels, a.W33], [k.Welw, a.W22]]) near(v, ref, 1e-6);
  }
});

test("yield strength follows the thickness, and thick or unknown material is refused", () => {
  assert.deepEqual([yieldOf("S355", 40), yieldOf("S355", 41), yieldOf("S235", 12)], [355, 335, 235]);
  assert.throws(() => yieldOf("S275", 81), /ends at 80 mm/);
  assert.throws(() => yieldOf("S500" as "S460", 10), /Unknown steel grade/);
});

test("published: Access Steel SX002a, HEA 260 column with intermediate restraints", () => {
  // N_Ed 1000 kN, S235, 10.5 m about the strong axis and 3.5 m about the weak one.
  const steel = { p: HEA260, k: steelConstants(HEA260), fy: 235, E: 210000, g0: 1, g1: 1 };
  assert.equal(sectionClass(HEA260, steel.k, 235, 1e6, { strong: 0, weak: 0 }), 1);
  const [strong, weak] = memberChecks(steel, { lengths: { strong: 10500, weak: 3500 }, making: "rolled", compression: 1e6, Ms: 0, Mw: 0, Cm: { s: 1, w: 1, lt: 1 }, cls: 1 });
  near(value(strong.inputs(), "N_cr"), 1964.5);
  near(value(strong.inputs(), "λ̄"), 1.019);
  near(value(strong.inputs(), "χ"), 0.585);
  near(value(strong.inputs(), "N_b,Rd"), 1193);
  near(strong.utilisation, 0.84);
  near(value(weak.inputs(), "λ̄"), 0.573);
  near(value(weak.inputs(), "χ"), 0.801);
});

test("published: Designers' Guide example 6.6, 457 × 191 × 98 UB with 1400 kN", () => {
  const p = I(467.2, 192.8, 11.4, 19.6, 10.2), steel = { p, k: steelConstants(p), fy: 235, E: 210000, g0: 1, g1: 1 };
  const checks = sectionChecks(steel, [-1400e3, 0, 0, 0, 342.2e6, 0], 2);
  near(value(checks.find((c) => c.name === "Compression")!.inputs(), "N_pl,Rd"), 2937.5);
  const bending = checks.find((c) => c.name === "Bending with axial force")!;
  near(value(bending.inputs(), "M_s,Rd"), 524.5);
  near(value(bending.inputs(), "M_N,s,Rd"), 342.2);
  near(bending.utilisation, 1);
});

test("published: Designers' Guide example 6.5, 406 × 178 × 74 UB with high shear", () => {
  const p = I(412.8, 179.5, 9.5, 16, 10.2), steel = { p, k: steelConstants(p), fy: 275, E: 210000, g0: 1, g1: 1 };
  // The guide counts the web area 1.2 times (η of EN 1993-1-5); here η is 1,
  // so the same ratio of shear to resistance is compared.
  const web = 1.2 * 380.8 * 9.5;
  near((web * 275) / Math.sqrt(3) / 1e3, 689.2);
  const V = (525 / 689.2) * ((steel.k.Avh * 275) / Math.sqrt(3));
  const bending = sectionChecks(steel, [0, V, 0, 0, 367.5e6, 0], 1).find((c) => c.name === "Bending")!;
  near(value(bending.inputs(), "M_s,Rd"), 386.8);
  assert.match(bending.clause, /6\.2\.8/);
});

test("buckling reduction at slenderness 1 for the five curves", () => {
  for (const [curve, chi] of [["a0", 0.7253], ["a", 0.6656], ["b", 0.597], ["c", 0.5399], ["d", 0.4671]] as const) near(reduction(1, curve), chi, 2e-4);
  assert.equal(reduction(0.2, "d"), 1);
});

test("buckling curves of Table 6.2", () => {
  const of = (p: SteelProfile, making: "rolled" | "welded" | "coldFormed" = "rolled", fy = 235): string => Object.values(bucklingCurves(p, making, fy)).join("");
  assert.deepEqual([of(IPE300), of(HEA260), of(IPE300, "welded"), of(HEA260, "rolled", 460), of(tube(100, 100, 5)), of(tube(100, 100, 5), "coldFormed"), of({ ...IPE300, shape: "u" })], ["ab", "bc", "bc", "aa", "aa", "cc", "cc"]);
});

test("section classes follow Table 5.2", () => {
  const cls = (p: SteelProfile, fy: number, n: number, strong = 0, weak = 0): number => sectionClass(p, steelConstants(p), fy, n, { strong, weak });
  const IPE500 = I(500, 200, 10.2, 16, 21);
  assert.equal(cls(IPE500, 355, 0, 1), 1, "web in bending, c/t 41.8 against 72ε");
  assert.equal(cls(IPE500, 355, 1e6, 0), 4, "web in even compression, 41.8 against 42ε = 34.2");
  assert.equal(cls(IPE500, 235, 1e6, 0), 3, "41.8 against 38ε and 42ε");
  assert.equal(cls(IPE500, 355, -1e6, 0), 1, "tension");
  const ring = (d: number, t: number): SteelProfile => ({ shape: "pipe", b: d, h: d, t, f: 0, r: 0 });
  assert.deepEqual([50, 70, 90, 91].map((d) => cls(ring(d, 1), 235, 1)), [1, 2, 3, 4]);
});

test("equivalent moment factors of Table B.3", () => {
  const diagram = (f: (x: number) => number): { s: number; M: number }[] => Array.from({ length: 17 }, (_, i) => ({ s: i / 16, M: f(i / 16) }));
  near(momentFactor(diagram(() => 5), 1), 1);
  near(momentFactor(diagram((x) => 1 - x), 1), 0.6);
  near(momentFactor(diagram((x) => 1 - 2 * x), 1), 0.4);
  near(momentFactor(diagram((x) => 4 * x * (1 - x)), 1), 0.95);
  // Fixed ends under an even load: −2 at the ends, +1 in the middle, so α_s = −0.5.
  near(momentFactor(diagram((x) => -2 + 12 * x * (1 - x)), 1), 0.5);
});

test("compression with bending reaches the hand calculation of Annex B", () => {
  // HEA 260, S235, 3.5 m, 500 kN and 80 kN·m at one end, class 1, held sideways.
  const k = steelConstants(HEA260), steel = { p: HEA260, k, fy: 235, E: 210000, g0: 1, g1: 1 };
  const [s, w, one, two] = memberChecks(steel, { lengths: { strong: 3500, weak: 3500 }, making: "rolled", compression: 5e5, Ms: 80e6, Mw: 0, Cm: { s: 0.9, w: 1, lt: 0.6 }, cls: 1 });
  const ls = 3500 / Math.sqrt(k.Is / k.A) / (Math.PI * Math.sqrt(210000 / 235)), lw = 3500 / Math.sqrt(k.Iw / k.A) / (Math.PI * Math.sqrt(210000 / 235));
  near(value(s.inputs(), "λ̄"), ls, 1e-9);
  near(value(w.inputs(), "λ̄"), lw, 1e-9);
  const ms = 80e6 / (k.Wpls * 235);
  near(one.utilisation, s.utilisation + 0.9 * (1 + (ls - 0.2) * s.utilisation) * ms, 1e-9);
  near(two.utilisation, w.utilisation + (1 - (0.1 * lw * w.utilisation) / 0.35) * ms, 1e-9);
});

const section = (extra: Partial<RunSection> = {}): RunSection => ({ name: "Frame.Column", design: null, grade: "S235", young: 2.1e11, profile: { shape: "i", width: 0.26, height: 0.25, wall: 0.0075, flange: 0.0125, radius: 0.024 }, ...extra });
/** Elements between points, with forces given along the whole polyline as functions of its length. */
function runOf(points: number[][], forces: ((s: number) => number[])[], opts: { sections?: RunSection[]; property?: (i: number) => number; turn?: number[]; axis2?: number[]; form?: string } = {}): string {
  const header = { version: 1, form: opts.form ?? "CrLinearBeamElement", dimension: 3, sections: opts.sections ?? [section()] };
  const frames = forces.map((f, step) => {
    let start = 0;
    const members = points.slice(1).map((b, i): Member => {
      const a = points[i], L = Math.hypot(...b.map((v, k) => v - a[k])), turned = opts.turn?.includes(i + 1);
      const node = (k: number) => ({ id: k + 1, x: points[k], u: [0, 0, 0], r: [0, 0, 0] });
      const ends: Member["nodes"] = turned ? [node(i + 1), node(i)] : [node(i), node(i + 1)];
      const samples = [0.25, 0.5, 0.75].map((t) => {
        const along = turned ? 1 - t : t, v = f(start + along * L);
        // The same physical cut seen from the other side, with axis 2 kept and axis 3 reversed.
        const values = turned ? [v[0], -v[1], v[2], v[3], -v[4], v[5]] : v;
        return { x: a.map((c, k) => c + along * (b[k] - c)), values };
      });
      start += L;
      return { element: i + 1, property: opts.property?.(i) ?? 1, source: "Kratos", nodes: ends, samples, axis2: opts.axis2 ?? [0, 1, 0] };
    });
    return { step: step + 1, time: step + 1, members };
  });
  return [header, ...frames].map((v) => JSON.stringify(v)).join("\n");
}
const along = (...xs: number[]): number[][] => xs.map((x) => [x, 0, 0]);
const check = (text: string, combinations = "", options: SteelCheckOptions = {}) => checkSteel(casesOf(readRun(text)), parseCombinations(combinations), options);

test("a member is its elements in line, whatever way they point", () => {
  const force = (s: number): number[] => [-4e5, 2e4, 0, 0, 0, 1e4 + 2e4 * s];
  const straight = check(runOf(along(0, 1, 2, 3.5), [force]));
  const mixed = check(runOf(along(0, 1, 2, 3.5), [force], { turn: [2, 3] }));
  assert.equal(straight.members.length, 1);
  assert.equal(mixed.members.length, 1);
  assert.deepEqual(mixed.members[0].elements, [1, 2, 3]);
  near(mixed.members[0].length, 3.5, 1e-9);
  near(mixed.utilisation!, straight.utilisation!, 1e-9);
  // The peak moment sits at the end, beyond the last saved station.
  const bending = straight.members[0].checks.find((c) => c.name === "Bending with axial force")!;
  near(value(bending.inputs, "M_s,Ed"), 80, 1e-9);
  near(bending.at!, 3.5, 1e-9);
});

test("corners, other sections and branches end a member; an arc is refused", () => {
  const push = (): number[] => [-1e5, 0, 0, 0, 0, 0];
  assert.equal(check(runOf([[0, 0, 0], [0, 0, 3], [4, 0, 3]], [push])).members.length, 2);
  assert.equal(check(runOf(along(0, 1, 2), [push], { sections: [section(), section({ name: "Beam" })], property: (i) => i + 1 })).members.length, 2);
  const arc = Array.from({ length: 9 }, (_, i) => [5 * Math.sin((i * Math.PI) / 36), 0, 5 * Math.cos((i * Math.PI) / 36)]);
  const bent = check(runOf(arc, [push]));
  assert.equal(bent.refused, 8);
  assert.match(bent.members[0].reason!, /curved member/);
});

test("the cross axes of a member are a right-handed frame, whatever its saved height axis", () => {
  const dot = (a: number[], b: number[]): number => a.reduce((v, x, i) => v + x * b[i], 0);
  for (const end of [[3, 0, 0], [0, 3, 0], [0, 0, 3], [1, 2, -2], [-2, 0.5, 1]]) for (const axis2 of [undefined, [0, 0, 1], [0, 1, 0], [1, 0, 0], [0.3, -0.8, 0.5]]) {
    const node = (id: number, x: number[]) => ({ id, x, u: [0, 0, 0], r: [0, 0, 0] });
    const { y, z } = transverseAxes({ element: 1, property: 1, source: "Kratos", nodes: [node(1, [0, 0, 0]), node(2, end)], samples: [], axis2 } as Member);
    const x = end.map((v) => v / Math.hypot(...end));
    for (const [v, ref] of [[dot(y, y), 1], [dot(z, z), 1], [dot(x, y), 0], [dot(x, z), 0], [dot(y, z), 0]]) assert.ok(Math.abs(v - ref) < 1e-12, `${end} ${axis2}`);
    assert.ok(x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]) > 0.999);
  }
});

test("a floor beam with its height pointing up keeps its bending moment", () => {
  const moment = (axis2: number[], end: number[]): number => {
    const run = readRun(runOf([[0, 0, 0], end], [(s) => [0, 10e3, 0, 0, 0, 30e3 - 10e3 * s]], { axis2 }));
    return value(checkSteel(casesOf(run)).members[0].checks.find((c) => c.name.startsWith("Bending"))!.inputs, "M_s,Ed");
  };
  for (const [axis2, end] of [[[0, 0, 1], [3, 0, 0]], [[0, 0, 1], [0, 3, 0]], [[0, 0, -1], [3, 0, 0]], [[0, 1, 0], [3, 0, 0]], [[1, 0, 0], [0, 0, 3]]]) near(Math.abs(moment(axis2, end)), 30);
});

test("bending over the width is told from bending over the height by the saved axis", () => {
  const moment = (): number[] => [0, 0, 0, 0, 0, 5e4];
  const strong = check(runOf(along(0, 2), [moment])).members[0].checks[0];
  assert.match(strong.formula, /M_s/);
  const weak = check(runOf(along(0, 2), [() => [0, 0, 0, 0, 5e4, 0]])).members[0].checks[0];
  assert.match(weak.formula, /M_w/);
  assert.ok(weak.utilisation > 2 * strong.utilisation);
});

test("combinations add factored cases, and the governing one is named", () => {
  const text = runOf(along(0, 3.5), [() => [-3e5, 0, 0, 0, 0, 0], () => [-2e5, 0, 0, 0, 0, 0]]);
  const report = check(text, "ULS 1: 1.35*Step 1 + 1.5*Step 2\nULS 2: Step 1 - 0.5*Step 2");
  assert.deepEqual(report.combinations, [{ id: "ULS 1", factors: { "Step 1": 1.35, "Step 2": 1.5 } }, { id: "ULS 2", factors: { "Step 1": 1, "Step 2": -0.5 } }]);
  const governing = report.members[0].governing!;
  assert.equal(governing.combination, "ULS 1");
  near(value(governing.inputs, "N_Ed"), 1.35 * 300 + 1.5 * 200, 1e-9);
  assert.throws(() => check(text, "ULS: 1.35*G"), /names the load case "G".*Step 1, Step 2/);
  assert.throws(() => check(runOf(along(0, 1), [() => [-1, 0, 0, 0, 0, 0]], { form: "NonLinearTimoshenkoBeamElement" }), "A: 1.35*Step 1"), /cannot be factored/);
});

test("the peaks of an earthquake act either way on top of the other cases", () => {
  // Stations at both ends too, and the size of each force without its sign, as an earthquake run saves them.
  const peak = (text: string): string => text.split("\n").map((line, i) => {
    const v = JSON.parse(line);
    if (i === 0) return line;
    for (const m of v.members) {
      const [a, b] = m.nodes.map((n: { x: number[] }) => n.x);
      const at = (t: number) => a.map((c: number, k: number) => c + t * (b[k] - c));
      const [p, , q] = m.samples.map((x: { values: number[] }) => x.values), line = (t: number) => p.map((c: number, k: number) => Math.abs(c + ((t - 0.25) / 0.5) * (q[k] - c)));
      m.samples = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ x: at(t), values: line(t) }));
    }
    return JSON.stringify({ ...v, peak: true });
  }).join("\n");
  const place = along(0, 1.5, 3), still = (s: number): number[] => [-3e5, 0, 0, 0, 0, 2e4 - 1e4 * s], shaking = (s: number): number[] => [1e5, 3e4, 0, 0, 0, 9e4 - 3e4 * s];
  const G = casesOf(readRun(runOf(place, [still])), "G"), E = casesOf(readRun(peak(runOf(place, [shaking]))), "E");
  const shaken = (text: string) => checkSteel([...G, ...E], parseCombinations(text)).members[0];
  const both = shaken("E1: G + E"), find = (m: typeof both, name: RegExp) => m.checks.find((c) => name.test(c.name))!;
  near(value(find(both, /^Compression with bending, strong/).inputs, "N_Ed"), 400, 1e-9);
  near(value(find(both, /^Compression with bending, strong/).inputs, "M_s,Ed"), 110, 1e-9);
  assert.equal(value(find(both, /^Compression with bending, strong/).inputs, "C_m,s"), 1);
  near(value(find(both, /^Shear along the height/).inputs, "V_Ed"), 30, 1e-9);
  assert.deepEqual(shaken("E1: G - E").utilisation, both.utilisation, "the sign of a peak means nothing");
  // More tension than the other cases press: both ends of the range are checked.
  const light = shaken("E1: 0.1*G + E");
  near(value(find(light, /^Tension/).inputs, "N_Ed"), 70, 1e-9);
  near(value(find(light, /^Compression$/).inputs, "N_Ed"), 130, 1e-9);
  const report = checkSteel(E);
  assert.ok(report.notes.some((n) => /Earthquake peaks count with both signs/.test(n)));
  assert.ok(!checkSteel(G).notes.some((n) => /Earthquake/.test(n)));
  // Peaks of a moment that changes its sign inside an element stay at or above the real ones everywhere.
  const swing = checkSteel(casesOf(readRun(peak(runOf(along(0, 3), [(s) => [0, 1e4, 0, 0, 0, 1e4 * (1 - s)]]))))).members[0];
  near(value(find(swing, /^Bending/).inputs, "M_s,Ed"), 20, 1e-9);
  assert.match(memberForceTable(peak(runOf(place, [shaking]))).diagnostics.join(), /each can act with either sign/);
});

test("buckling lengths can be set for one member or for all", () => {
  const text = runOf(along(0, 10.5), [() => [-1e6, 0, 0, 0, 0, 0]]);
  const own = check(text, "", { lengths: { 1: { weak: 3.5 } } });
  near(own.utilisation!, 0.84);
  assert.equal(own.members[0].governing!.name, "Buckling about the strong axis");
  assert.ok(check(text).utilisation! > 1.5);
  near(check(text, "", { lengthFactor: { strong: 0.5, weak: 1 / 3 } }).members[0].bucklingLength!.strong, 5.25, 1e-9);
});

test("sections and materials outside the method are refused by name", () => {
  const push = (): number[] => [-1e5, 0, 0, 0, 0, 0];
  const why = (extra: Partial<RunSection>, options: SteelCheckOptions = {}): string => check(runOf(along(0, 2), [push], { sections: [section(extra)] }), "", options).members[0].reason ?? "";
  assert.match(why({ profile: undefined }), /no section dimensions/);
  assert.match(why({ grade: undefined }), /No steel grade/);
  assert.equal(why({ grade: undefined }, { grade: "S355" }), "");
  assert.match(why({ young: 7e10 }), /70 GPa, which is not structural steel/);
  assert.match(why({ profile: { shape: "ellipse", width: 0.1, height: 0.2 } }), /Elliptical/);
  assert.match(why({ profile: { shape: "angle", width: 0.1, height: 0.1 } }), /angle/);
  assert.match(why({ grade: "S355", profile: { shape: "i", width: 0.2, height: 0.5, wall: 0.0102, flange: 0.016, radius: 0.021 } }), /class 4 \(Step 1, element 1\)/);
});

test("what is not checked is listed", () => {
  const bend = (): number[] => [-1e4, 0, 0, 0, 0, 1e4];
  assert.match(check(runOf(along(0, 2), [bend], { sections: [section({ profile: { shape: "i", width: 0.15, height: 0.3, wall: 0.0071, flange: 0.0107 } })] })).members[0].notChecked.join(), /Lateral-torsional buckling/);
  assert.deepEqual(check(runOf(along(0, 2), [bend], { sections: [section({ profile: { shape: "pipe", diameter: 0.2, wall: 0.01 } })] })).members[0].notChecked, []);
  assert.match(check(runOf(along(0, 2), [bend], { sections: [section({ profile: { shape: "u", width: 0.08, height: 0.2, wall: 0.006, flange: 0.011, radius: 0.013 } })] })).members[0].notChecked.join(), /Torsional-flexural/);
  assert.match(check(runOf(along(0, 2), [bend])).notes[0], /does not replace/);
});

test("an unchanged library drawing counts as its profile, an edited one does not", () => {
  const ipe = drawn("I", 100, 200, 5.6, 8.5, "IPE 200");
  assert.deepEqual(profileOfDesign(ipe), { shape: "i", name: "IPE 200", b: 100, h: 200, t: 5.6, f: 8.5, r: 0 });
  assert.equal(profileOfDesign(drawn("RHS", 100, 160, 6, 6))?.shape, "box");
  assert.equal(profileOfDesign(drawn("CHS", 88.9, 88.9, 5, 5))?.shape, "pipe");
  assert.equal(profileOfDesign(drawn("Channel", 80, 200, 6, 11))?.f, 11);
  assert.equal(profileOfDesign(drawn("Angle", 80, 80, 8, 8)), undefined);
  ipe.regions[0].outline[0] = [-60, -100];
  assert.equal(profileOfDesign(ipe), undefined);
});

test("the table has one row per member", () => {
  const rows = steelCheckCsv(check(runOf([[0, 0, 0], [0, 0, 3], [4, 0, 3]], [() => [-1e5, 0, 0, 0, 0, 0]]))).trim().split("\n");
  assert.equal(rows.length, 3);
  assert.match(rows[1], /^Column · element 1,1,"I 250×260×7\.5×12\.5, r 24",S235,235,3,3,3,1,ok,/);
});

test("MCP: runs become load cases, one member can be opened and the table is written", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "steel-"));
  const file = (name: string, text: string): string => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };
  // One column of three elements.
  const points = along(0, 1, 2, 3), press = (n: number) => () => [-n, 0, 0, 0, 0, 0];
  const G = file("g.jsonl", runOf(points, [press(4e5)])), Q = file("q.jsonl", runOf(points, [press(2e5), press(6e5)]));
  const combinations = "ULS: 1.35*G + 1.5*Q";
  type Reply = { loadCases: string[]; memberCount: number; utilisation: number; governing: string; members: { id: string; checks: string[] }[]; member: { checks: { name: string; inputs: Quantity[] }[] }; outputPath: string };
  const all = await steelMemberCheck({ runs: [{ path: G, name: "G" }, { path: Q, name: "Q", frame: "last" }], combinations, outputPath: path.join(dir, "members.csv") }) as Reply;
  assert.deepEqual(all.loadCases, ["G", "Q"]);
  assert.equal(all.memberCount, 1);
  assert.match(all.members[0].checks.join(), /Buckling about the weak axis \(6\.3\.1/);
  const table = fs.readFileSync(all.outputPath, "utf8").trim().split("\n");
  assert.equal(table.length, 2);
  const one = await steelMemberCheck({ runs: [{ path: G, name: "G" }, { path: Q, name: "Q", frame: 2 }], combinations, member: "2" }) as Reply;
  near(value(one.member.checks.find((c) => c.name === "Compression")!.inputs, "N_Ed"), 1.35 * 400 + 1.5 * 600, 1e-9);
  // A named run counts with its last step.
  const last = await steelMemberCheck({ runs: [{ path: G, name: "G" }, { path: Q, name: "Q" }], combinations, member: "2" }) as Reply;
  assert.deepEqual([last.loadCases, last.utilisation], [["G", "Q"], one.utilisation]);
  // Every step of a run is a load case of its own.
  assert.deepEqual((await steelMemberCheck({ runs: Q }) as Reply).loadCases.length, 2);
  await assert.rejects(steelMemberCheck({ runs: [{ path: Q, frame: 3 }] }), /frame 3 does not exist, the run has 2/);
  await assert.rejects(steelMemberCheck({ runs: Q, member: "99" }), /No member "99"/);
  await assert.rejects(steelMemberCheck({ runs: Q, outputPath: path.join(dir, "members.xlsx") }), /\.csv/);
  await assert.rejects(steelMemberCheck({ runs: file("broken.jsonl", "{}") }), /broken\.jsonl/);
  fs.rmSync(dir, { recursive: true });
});

/** A 4 m HEA 260 column in two elements and a 3 m IPE 300 cantilever at its middle, 10 kN at the tip. */
function tee(): string {
  const sections = [section({ name: "Frame.column" }), section({ name: "Frame.beam", grade: "S355", profile: { shape: "i", width: 0.15, height: 0.3, wall: 0.0071, flange: 0.0107, radius: 0.015 } })];
  const x = [[0, 0, 0], [0, 0, 2], [0, 0, 4], [3, 0, 2]], node = (k: number) => ({ id: k + 1, x: x[k], u: [0, 0, 0], r: [0, 0, 0] });
  const member = (element: number, property: number, i: number, j: number, axis2: number[], f: (s: number) => number[]): object => ({
    element, property, source: "Kratos", nodes: [node(i), node(j)], axis2,
    samples: [0.25, 0.5, 0.75].map((t) => ({ x: x[i].map((v, k) => v + t * (x[j][k] - v)), values: f(t * Math.hypot(...x[i].map((v, k) => x[j][k] - v))) })),
  });
  const members = [member(1, 1, 0, 1, [0, 1, 0], () => [-10e3, 0, 0, 0, 0, 30e3]), member(2, 1, 1, 2, [0, 1, 0], () => [-1e3, 0, 0, 0, 0, 0]), member(3, 2, 1, 3, [0, 0, 1], (s) => [0, 10e3, 0, 0, 0, 30e3 - 10e3 * s])];
  return [{ version: 1, form: "CrLinearBeamElement", dimension: 3, sections }, { step: 1, time: 1, members }].map((v) => JSON.stringify(v)).join("\n");
}
const pipe = (d: number, t: number): SteelProfile => ({ shape: "pipe", b: d, h: d, t, f: 0, r: 0 });

test("weld strength is f_u / (√3 · β_w · γ_M2)", () => {
  // 430/(√3·0.85·1.25) and 510/(√3·0.9·1.25).
  near(weldStrength("S275", 10).fvwd, 233.7, 1e-3);
  near(weldStrength("S355", 10).fvwd, 261.7, 1e-3);
  near(weldStrength("S355", 50).fvwd, 241.2, 1e-3);
  // A national value replaces the table: 410/(√3·0.85·1.25).
  near(weldStrength("S275", 10, 1.25, 410).fvwd, 222.8, 1e-3);
});

test("a round weld carries each force as in the closed form", () => {
  const d = 100, r = d / 2, g = weldGroup(pipe(d, 5));
  near(g.length, Math.PI * d, 1e-3);
  near(weldForce(g, [1e5, 0, 0, 0, 0, 0]), 1e5 / (Math.PI * d), 1e-3);
  near(weldForce(g, [0, 0, 0, 1e6, 0, 0]), 1e6 / (2 * Math.PI * r * r), 1e-3);
  near(weldForce(g, [0, 0, 0, 0, 1e6, 0]), 1e6 / (Math.PI * r * r), 1e-3);
  // Bending about both axes acts as its resultant, and shear peaks at V/(πr).
  near(weldForce(g, [0, 0, 0, 0, 3e6, 4e6]), 5e6 / (Math.PI * r * r), 1e-2);
  near(weldForce(g, [0, 1e4, 0, 0, 0, 0]), 1e4 / (Math.PI * r), 2e-3);
});

test("an I section: the web carries the shear, the flanges most of the bending", () => {
  // IPE 300: flange lines 2·150 outside and 4·(150 − 7.1 − 30)/2 inside, web 2·248.6.
  const g = weldGroup(IPE300), inner = (150 - 7.1 - 30) / 2;
  near(g.length, 2 * 150 + 4 * inner + 2 * 248.6, 1e-9);
  const Is = 2 * 150 * 150 ** 2 + 4 * inner * (150 - 10.7) ** 2 + (2 * 248.6 ** 3) / 12;
  near(g.Is, Is, 1e-9);
  const M = 60e6, V = 120e3, flange = (M * 150) / Is, web = Math.hypot((M * 124.3) / Is, V / (2 * 248.6));
  near(weldForce(g, [0, V, 0, 0, M, 0]), Math.max(flange, web), 1e-9);
});

test("a box and a channel", () => {
  const g = weldGroup(tube(100, 200, 6));
  near(g.Is, 2 * 100 * 100 ** 2 + (2 * 200 ** 3) / 12, 1e-9);
  near(weldForce(g, [0, 8e4, 0, 0, 0, 0]), 8e4 / 400, 1e-9);
  // The weld of a channel lies off its centroid, so an axial force also bends it.
  const c = weldGroup({ shape: "u", b: 80, h: 200, t: 6, f: 11, r: 13 });
  assert.ok(Math.abs(c.offset) > 0.5 && weldForce(c, [1e5, 0, 0, 0, 0, 0]) > 1e5 / c.length);
});

test("throats: at least 3 mm, half millimetres, never rounded down", () => {
  assert.deepEqual([roundThroat(0.4), roundThroat(3), roundThroat(3.01), roundThroat(5.5)], [3, 3, 3.5, 5.5]);
});

test("member ends get a weld for their worst combination, and a member that runs through gets none", () => {
  // A 4 m column of two elements with a beam at mid-height: the column runs through there.
  const run = readRun(tee());
  const report = checkSteel(casesOf(run), [{ id: "A", factors: { "Step 1": 1 } }, { id: "B", factors: { "Step 1": 2 } }], { welds: {} });
  const beam = report.members.find((m) => m.length < 3.5 && m.name.startsWith("beam"))!, columns = report.members.filter((m) => m !== beam);
  assert.equal(columns.length, 2);
  for (const c of columns) assert.equal(c.welds!.filter((w) => w.none?.includes("runs through")).length, 1);
  const [root, tip] = beam.welds!;
  assert.equal(root.combination, "B");
  const g = weldGroup(IPE300), q = weldForce(g, [0, 2 * 10e3, 0, 0, 2 * 30e6, 0]);
  near(root.needed!, q / weldStrength("S355", 10).fvwd, 1e-6);
  assert.equal(root.throat, roundThroat(root.needed!));
  assert.ok(tip.needed! < root.needed!);
  assert.match(report.notes.join(" "), /4\.5\.3\.3/);
  // A typed yield strength says nothing about the strength of a weld.
  const plain = JSON.parse(tee().split("\n")[0]);
  for (const s of plain.sections) delete s.grade;
  const bare = checkSteel(casesOf(readRun([JSON.stringify(plain), tee().split("\n")[1]].join("\n"))), [], { yield: 355, welds: {} });
  assert.ok(bare.members.every((m) => m.welds === undefined && /steel grade/.test(m.weldReason!)));
});

test("where members cross, the column runs through even beside a larger beam, and of two equal members neither is taken to", () => {
  const cross = (a: number[][], b: number[][]): number[] => {
    const big = section({ name: "big", profile: { shape: "i", width: 0.3, height: 0.5, wall: 0.01, flange: 0.02 } }), x = [[0, 0, 0], ...a, ...b];
    const node = (k: number) => ({ id: k + 1, x: x[k], u: [0, 0, 0], r: [0, 0, 0] });
    const members = [1, 2, 3, 4].map((k) => ({ element: k, property: k < 3 || a[0][2] === 0 ? 1 : 2, source: "Kratos", nodes: [node(0), node(k)], axis2: [0, 1, 1], samples: [0.25, 0.75].map((t) => ({ x: x[k].map((v) => v * t), values: [1e4, 1e3, 0, 0, 0, 1e3] })) }));
    const run = readRun([{ version: 1, form: "CrLinearBeamElement", dimension: 3, sections: [section(), big] }, { step: 1, time: 1, members }].map((v) => JSON.stringify(v)).join("\n"));
    return checkSteel(casesOf(run), [], { welds: {} }).members.filter((m) => m.welds!.some((w) => w.none?.includes("runs through"))).flatMap((m) => m.elements).sort();
  };
  assert.deepEqual(cross([[0, 0, 3], [0, 0, -3]], [[3, 0, 0], [-3, 0, 0]]), [1, 2]);
  // In a flat frame Y is up. The two halves of a cross brace are alike.
  assert.deepEqual(cross([[3, 0, 0], [-3, 0, 0]], [[0, 3, 0], [0, -3, 0]]), [3, 4]);
  assert.deepEqual(cross([[2, 2, 0], [-2, -2, 0]], [[2, -2, 0], [-2, 2, 0]]), []);
});

test("symbols of the CAD model stand beside the size the forces need", () => {
  const run = readRun(tee()), at = (x: number, y: number, z: number) => [x * 1000, y * 1000, z * 1000];
  const weld = (id: string, text: string, anchorPoint: number[], symbol: object = {}) => ({ id, tool: "weld", text, anchorPoint, symbol: { type: "fillet", allAround: true, ...symbol } });
  // On the top flange of the beam, where it meets the face of the column.
  const flange = at(0.15, 0, 2.15), need = checkSteel(casesOf(run), [], { welds: {} }).members.find((m) => m.name.startsWith("beam"))!.welds![0].needed!;
  const text = JSON.stringify({ version: 1, annotations: [
    weld("enough", `a${Math.ceil(need) + 1}`, flange), weld("small", "a0.5", flange), weld("leg", `z${Math.ceil(need * 2) + 4}`, flange), weld("plain", "6", flange),
    weld("butt", "", flange, { type: "v" }), weld("stitch", "a9", flange, { length: "3x50(100)" }), weld("far", "a9", at(9, 9, 9)), { id: "n", tool: "note", text: "hi", anchorPoint: flange },
  ] });
  const symbols = readWeldSymbols(text);
  assert.equal(symbols.length, 7);
  const report = checkSteel(casesOf(run), [], { welds: { symbols } });
  const verdict = (id: string) => report.symbols!.find((s) => s.id === id)!;
  assert.deepEqual(["enough", "small", "leg", "plain", "butt", "stitch", "far"].map((id) => verdict(id).verdict), ["ok", "too small", "ok", "not compared", "ok", "not compared", "not compared"]);
  assert.ok(verdict("enough").name!.startsWith("beam"));
  assert.match(verdict("plain").reason!, /a5/);
  assert.match(verdict("far").reason!, /no end/);
  assert.throws(() => readWeldSymbols("{}"), /no annotations/);
});

test("the MCP tool sizes welds and compares the symbols of an annotations file", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "weld-"));
  try {
    const runs = path.join(dir, "beam-results.jsonl"), symbols = path.join(dir, "frame.step.annotations.json"), outputPath = path.join(dir, "members.csv");
    fs.writeFileSync(runs, tee());
    fs.writeFileSync(symbols, JSON.stringify({ version: 1, annotations: [{ id: "w", tool: "weld", text: "a4", symbol: { type: "fillet", allAround: true }, anchorPoint: [0.125, 0, 2.15] }] }));
    const result = (await steelMemberCheck({ runs, welds: { symbols, symbolScale: 1 }, outputPath })) as { members: { name: string; welds: string[] }[]; symbols: { verdict: string; name: string }[] };
    assert.match(result.members.find((m) => m.name.startsWith("beam"))!.welds[0], /^Node 2: a3 \(needs 1\.\d+ mm under Step 1\)$/);
    assert.deepEqual(result.symbols.map((s) => [s.name, s.verdict]), [["beam", "ok"]]);
    assert.match(fs.readFileSync(outputPath, "utf8"), /weld_start_mm,weld_end_mm/);
    assert.equal("symbols" in (await steelMemberCheck({ runs, welds: true })), false);
    assert.equal("welds" in ((await steelMemberCheck({ runs })) as { members: object[] }).members[0], false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
