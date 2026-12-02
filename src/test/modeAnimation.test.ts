import assert from "node:assert/strict";
import test from "node:test";
import { complexField, modeDisplacement, modePhases, pairComplexFields } from "../parser/render/modeAnimation";

test("a mode returns to the undeformed shape at phase 0 and pi", () => {
  const mode = [1, -2, 3];
  for (const phase of [0, Math.PI]) for (const v of modeDisplacement(mode, 5, phase)) assert.ok(Math.abs(v) < 1e-12);
  assert.deepEqual(Array.from(modeDisplacement(mode, 2, Math.PI / 2)), [2, -4, 6]);
});

test("phases cover one period without repeating the start", () => {
  const p = modePhases(4);
  assert.equal(p.length, 4);
  assert.equal(p[0], 0);
  assert.ok(Math.abs(p[3] - 1.5 * Math.PI) < 1e-12);
});

test("amplitude and phase of (cos t, sin t) read 1 and t", () => {
  const ts = [0.1, 1, 2, -1.2], re = ts.map(Math.cos), im = ts.map(Math.sin);
  const amp = complexField(re, im, "amplitude"), ph = complexField(re, im, "phase");
  ts.forEach((t, i) => { assert.ok(Math.abs(amp[i] - 1) < 1e-12); assert.ok(Math.abs(ph[i] - t) < 1e-12); });
  const at = complexField(re, im, "atPhase", 0.5);
  ts.forEach((t, i) => assert.ok(Math.abs(at[i] - Math.cos(t + 0.5)) < 1e-12));
});

test("pairing follows the listed rules only; a real-only set has no pair", () => {
  assert.deepEqual(pairComplexFields(["DISPLACEMENT_REAL", "DISPLACEMENT_IMAG", "PRESSURE"]), [{ base: "DISPLACEMENT", real: "DISPLACEMENT_REAL", imag: "DISPLACEMENT_IMAG" }]);
  assert.deepEqual(pairComplexFields(["DISPLACEMENT", "PRESSURE", "A_REAL"]), []);
});
