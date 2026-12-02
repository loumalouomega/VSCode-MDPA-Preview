// Pure (no vscode/DOM/vtk) maths for mode-shape animation and complex results.
// Display-only: nothing here enters the operation history or the saved mesh.

/** Displacement of a mode at phase `phase` (radians): scale · sin(phase) · mode. */
export function modeDisplacement(mode: ArrayLike<number>, scale: number, phase: number, out?: Float64Array): Float64Array {
  const r = out && out.length === mode.length ? out : new Float64Array(mode.length);
  const f = scale * Math.sin(phase);
  for (let i = 0; i < mode.length; i++) r[i] = f * mode[i];
  return r;
}

/** `n` phases covering one period, 2πk/n; the frame after the last repeats the first, so a loop closes. */
export function modePhases(n: number): number[] {
  const count = Math.max(2, Math.floor(n));
  return Array.from({ length: count }, (_, k) => (2 * Math.PI * k) / count);
}

/** Naming rules, listed to the user in the panel; pairs are never guessed beyond these. */
export const COMPLEX_NAME_RULES: readonly [string, string][] = [
  ["_REAL", "_IMAG"],
  ["_real", "_imag"],
  ["_RE", "_IM"],
  ["_re", "_im"],
];

export interface ComplexPair { base: string; real: string; imag: string }

/** Pairs field names by COMPLEX_NAME_RULES only, in first-seen order. */
export function pairComplexFields(names: readonly string[]): ComplexPair[] {
  const set = new Set(names);
  const pairs: ComplexPair[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    for (const [re, im] of COMPLEX_NAME_RULES) {
      if (!name.endsWith(re)) continue;
      const base = name.slice(0, name.length - re.length);
      const imag = base + im;
      if (base && set.has(imag) && !seen.has(base)) { seen.add(base); pairs.push({ base, real: name, imag }); }
    }
  }
  return pairs;
}

export type ComplexView = "amplitude" | "phase" | "real" | "imaginary" | "atPhase";

/** One derived value of re + i·im; `phase` (radians) is used by "atPhase" only: re·cos φ − im·sin φ. */
export function complexValue(re: number, im: number, view: ComplexView, phase = 0): number {
  switch (view) {
    case "amplitude": return Math.hypot(re, im);
    case "phase": return Math.atan2(im, re);
    case "real": return re;
    case "imaginary": return im;
    case "atPhase": return re * Math.cos(phase) - im * Math.sin(phase);
  }
}

/** Derived view of a pair of equal-length arrays. */
export function complexField(re: ArrayLike<number>, im: ArrayLike<number>, view: ComplexView, phase = 0): Float64Array {
  if (re.length !== im.length) throw new Error("Real and imaginary parts differ in length.");
  const out = new Float64Array(re.length);
  for (let i = 0; i < re.length; i++) out[i] = complexValue(re[i], im[i], view, phase);
  return out;
}
