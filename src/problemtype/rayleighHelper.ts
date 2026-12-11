/**
 * Rayleigh damping helper (roadmap item 103): mass and stiffness
 * proportional damping from two measured frequencies and one damping ratio.
 *
 * A single-degree-of-freedom reading of modal damping zeta at circular
 * frequencies w1 < w2 gives exactly-damped modes there:
 *
 *   alpha = 2*zeta*w1*w2 / (w1 + w2)      (mass term)
 *   beta  = 2*zeta / (w1 + w2)            (stiffness term)
 *
 * with w = 2*pi*f. Modes between f1 and f2 are under-damped relative to zeta
 * and modes outside over-damped — the usual textbook curve, stated in the
 * sidebar sentence so nobody mistakes it for uniform damping. Pure module (no
 * vscode / DOM) so the sidebar, MCP and tests share one formula.
 */

export interface RayleighInput {
  /** Damping ratio (e.g. 0.05 for 5 %). Must be finite and non-negative. */
  zeta: number;
  /** First frequency in Hz. Must be finite and positive. */
  f1: number;
  /** Second frequency in Hz. Must be finite, positive and different from f1. */
  f2: number;
}

export interface RayleighCoefficients {
  alpha: number;
  beta: number;
  omega1: number;
  omega2: number;
}

/** Computes the coefficients, or names the bad input. */
export function computeRayleigh(input: RayleighInput): RayleighCoefficients | { problem: string } {
  const { zeta, f1, f2 } = input;
  if (!Number.isFinite(zeta) || zeta < 0) return { problem: "Damping ratio zeta must be a finite number >= 0." };
  if (!Number.isFinite(f1) || f1 <= 0) return { problem: "First frequency f1 must be finite and positive." };
  if (!Number.isFinite(f2) || f2 <= 0) return { problem: "Second frequency f2 must be finite and positive." };
  if (f1 === f2) return { problem: "The two frequencies must differ (one interval needs two ends)." };
  const omega1 = 2 * Math.PI * f1;
  const omega2 = 2 * Math.PI * f2;
  return {
    alpha: (2 * zeta * omega1 * omega2) / (omega1 + omega2),
    beta: (2 * zeta) / (omega1 + omega2),
    omega1,
    omega2,
  };
}

/** One sentence for the sidebar and the MCP reply, with the formula shown. */
export function describeRayleigh(coeffs: RayleighCoefficients, zeta: number): string {
  return (
    `Rayleigh damping for zeta = ${zeta}: alpha = ${coeffs.alpha} (mass), beta = ${coeffs.beta} (stiffness) — ` +
    `exact at ${coeffs.omega1 / (2 * Math.PI)} and ${coeffs.omega2 / (2 * Math.PI)} Hz, ` +
    `under-damped between, over-damped outside (alpha = 2*z*w1*w2/(w1+w2), beta = 2*z/(w1+w2)).`
  );
}
