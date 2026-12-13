import { test } from "node:test";
import assert from "node:assert/strict";

import { computeRayleigh, describeRayleigh } from "../problemtype/rayleighHelper";

test("Rayleigh coefficients are exact at both frequencies", () => {
  const r = computeRayleigh({ zeta: 0.05, f1: 10, f2: 40 });
  assert.ok(!("problem" in r));
  if (!("problem" in r)) {
    // Closed form: alpha = 2*z*w1*w2/(w1+w2), beta = 2*z/(w1+w2).
    const w1 = 2 * Math.PI * 10;
    const w2 = 2 * Math.PI * 40;
    assert.ok(Math.abs(r.alpha - (2 * 0.05 * w1 * w2) / (w1 + w2)) < 1e-12);
    assert.ok(Math.abs(r.beta - 2 * 0.05 / (w1 + w2)) < 1e-15);
    assert.ok(r.omega1 < r.omega2);
    // A mode's damping ratio under (alpha, beta) is alpha/(2w) + beta*w/2:
    // exact at both ends by construction of the formula.
    const zetaAt = (w: number): number => r.alpha / (2 * w) + (r.beta * w) / 2;
    assert.ok(Math.abs(zetaAt(w1) - 0.05) < 1e-12);
    assert.ok(Math.abs(zetaAt(w2) - 0.05) < 1e-12);
    assert.match(describeRayleigh(r, 0.05), /exact at 10 and 40/);
  }
});

test("a mode between the two frequencies is under-damped, outside over-damped", () => {
  const r = computeRayleigh({ zeta: 0.05, f1: 10, f2: 40 });
  assert.ok(!("problem" in r));
  if (!("problem" in r)) {
    const zetaAt = (f: number): number => r.alpha / (2 * (2 * Math.PI * f)) + (r.beta * 2 * Math.PI * f) / 2;
    assert.ok(zetaAt(20) < 0.05);
    assert.ok(zetaAt(100) > 0.05);
  }
});

test("bad helper inputs are refused by name", () => {
  assert.match((computeRayleigh({ zeta: -1, f1: 10, f2: 40 }) as { problem: string }).problem, /zeta/);
  assert.match((computeRayleigh({ zeta: 0.05, f1: 0, f2: 40 }) as { problem: string }).problem, /f1/);
  assert.match((computeRayleigh({ zeta: 0.05, f1: 10, f2: 10 }) as { problem: string }).problem, /differ/);
});
