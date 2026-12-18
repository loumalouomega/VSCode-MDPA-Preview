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

/** Views offered for a pair, in panel order. */
export const COMPLEX_VIEWS: readonly ComplexView[] = ["amplitude", "phase", "real", "imaginary", "atPhase"];

/** Name of the derived field a pair view produces, e.g. `DISPLACEMENT[amplitude]`. */
export function complexViewName(base: string, view: ComplexView): string {
  // The name never carries the angle, so the field's key stays stable while the phase sweeps.
  return view === "atPhase" ? `${base}[at phase]` : `${base}[${view}]`;
}

/** Pairs with the views offered for each; empty when nothing is paired, so a real-only result shows no control. */
export function complexViews(names: readonly string[]): { pair: ComplexPair; views: readonly ComplexView[] }[] {
  return pairComplexFields(names).map((pair) => ({ pair, views: COMPLEX_VIEWS }));
}

/**
 * One derived view over per-component arrays. Vector pairs are viewed per component
 * (amplitude/phase are per component, never of the vector magnitude).
 */
export function complexComponents(re: ArrayLike<number>, im: ArrayLike<number>, view: ComplexView, phase = 0): Float64Array {
  return complexField(re, im, view, phase);
}

/** Frequency/eigenvalue text from a label such as "Mode 1 f=12.5 Hz" or "EIGENVALUE = 3.2"; undefined when absent. */
export function modeFrequencyLabel(label: string | undefined): string | undefined {
  if (!label) return undefined;
  const m = /(?:freq(?:uency)?|f|eigen[ _]?(?:value|freq(?:uency)?)|omega)\s*[=:]\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*([A-Za-z]*)/i.exec(label);
  if (m) return `${m[1]}${m[2] ? " " + m[2] : ""}`;
  // Kratos eigen results name each vector result "<mode>_EigenFrequency_[Hz]_<f>_<VAR>"
  // and carry no step label in a static read; surface the frequency in that name.
  const named = /eigen(?:frequency|freq)[_\s]*\[hz\][_\s]+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/i.exec(label);
  return named ? `${named[1]} Hz` : undefined;
}
