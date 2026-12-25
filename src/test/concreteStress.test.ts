import { test } from "node:test";
import assert from "node:assert/strict";
import { mohrCoulombStress, reinforcementRatios } from "../parser/concreteStress";
import { computeTensorInvariants } from "../parser/tensorInvariants";
import { parseMdpa } from "../parser/mdpaParser";

// (sxx, syy, szz, sxy, syz, sxz), with a yield strength of 500.
const tensor = ([xx, yy, zz, xy, yz, xz]: number[]) => [xx, xy, xz, xy, yy, yz, xz, yz, zz];
const rho = (v: number[]) => reinforcementRatios(tensor(v), 500).map((r) => +r.toFixed(5));

test("steel ratios for states with a known answer", () => {
  assert.deepEqual(rho([15, 0, 0, 0, 0, 0]), [0.03, 0, 0]);
  assert.deepEqual(rho([0, 0, 0, 5, 0, 0]), [0.01, 0.01, 0]);
  assert.deepEqual(rho([-10, -5, -1, 0, 0, 0]), [0, 0, 0]);
  assert.deepEqual(rho([3, 0, 10, 0, 0, 5]), [0.016, 0, 0.03]);
});

test("Mohr-Coulomb stress is zero inside the line and grows past it", () => {
  assert.equal(mohrCoulombStress(0, -10, 10, 30), 0);
  // cohesion 0, angle 0: the Tresca difference.
  assert.equal(mohrCoulombStress(5, -5, 0, 0), 10);
});

test("the derivation adds the fields it is asked for and names what is missing", () => {
  const mesh = (values: string, variable = "STRESS") =>
    parseMdpa(`Begin Nodes\n1 0 0 0\nEnd Nodes\nBegin NodalData ${variable}\n1 0 [${values.split(" ").length}] (${values.split(" ").join(",")})\nEnd NodalData\n`);
  const r = computeTensorInvariants(mesh("15 0 0 0 0 0"), { variable: "STRESS", concrete: { yieldStrength: 500, cohesion: 1, frictionAngle: 0 } });
  const value = (name: string) => r.fields.find((f) => f.variable === `STRESS_${name}`)!.values[0];
  assert.equal(value("rebarX"), 0.03);
  assert.equal(value("rebarY"), 0);
  assert.equal(value("mohrCoulomb"), 13);
  assert.match(r.summary, /not a design-code check/);
  assert.throws(() => computeTensorInvariants(mesh("1 1 0"), { variable: "STRESS", concrete: { yieldStrength: 500 } }), /zz, yz, xz/);
  assert.throws(() => computeTensorInvariants(mesh("15 0 0 0 0 0"), { variable: "STRESS", concrete: { cohesion: 1 } }), /frictionAngle/);
});
