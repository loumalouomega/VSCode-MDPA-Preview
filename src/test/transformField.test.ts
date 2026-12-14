import * as assert from "node:assert/strict";
import { test } from "node:test";
import { applyOp, opRecordFromMessage, parseOpsJson, serializeOps } from "../parser/operations";
import { transformFieldModel } from "../parser/transformField";
import type { MdpaModel } from "../parser/types";

function makeThickCylinderModel(): MdpaModel {
  // Thick cylinder: inner radius a = 1, outer radius b = 2, internal pressure p = 100.
  // Lamé solution:
  //   A = p * a^2 / (b^2 - a^2) = 100 / 3
  //   B = p * a^2 * b^2 / (b^2 - a^2) = 400 / 3
  //   sigma_r(r) = A - B / r^2
  //   sigma_theta(r) = A + B / r^2
  const a = 1;
  const b = 2;
  const p = 100;
  const A = (p * a * a) / (b * b - a * a);
  const B = (p * a * a * b * b) / (b * b - a * a);

  // Sample 4 points at (r, theta): (1.5, 0), (1.5, 45°), (1.5, 90°), (2.0, 120°)
  const pts: Array<[number, number]> = [
    [1.5, 0],
    [1.5, Math.PI / 4],
    [1.5, Math.PI / 2],
    [2.0, (2 * Math.PI) / 3],
  ];

  const coords = new Float32Array(pts.length * 3);
  const stress = new Float64Array(pts.length * 6);
  const disp = new Float64Array(pts.length * 3);

  for (let i = 0; i < pts.length; i++) {
    const [r, th] = pts[i];
    const x = r * Math.cos(th);
    const y = r * Math.sin(th);
    coords[i * 3] = x;
    coords[i * 3 + 1] = y;
    coords[i * 3 + 2] = 0;

    const sr = A - B / (r * r);
    const st = A + B / (r * r);
    const c = Math.cos(th);
    const s = Math.sin(th);
    // Cartesian stress from cylindrical (sr, st, s_rt = 0)
    const sxx = sr * c * c + st * s * s;
    const syy = sr * s * s + st * c * c;
    const sxy = (sr - st) * s * c;

    stress[i * 6 + 0] = sxx || 0;
    stress[i * 6 + 1] = syy || 0;
    stress[i * 6 + 2] = 0;
    stress[i * 6 + 3] = sxy || 0;
    stress[i * 6 + 4] = 0;
    stress[i * 6 + 5] = 0;

    // Purely radial displacement u_r = 0.01 * r
    disp[i * 3 + 0] = 0.01 * r * c;
    disp[i * 3 + 1] = 0.01 * r * s;
    disp[i * 3 + 2] = 0;
  }

  return {
    nodeIds: Int32Array.from([1, 2, 3, 4]),
    coords,
    nodeCount: 4,
    blocks: [],
    subModelParts: [],
    meta: [],
    is3D: false,
    fields: [
      {
        kind: "Nodal",
        variable: "CAUCHY_STRESS_TENSOR",
        components: 6,
        ids: Int32Array.from([1, 2, 3, 4]),
        values: stress,
      },
      {
        kind: "Nodal",
        variable: "DISPLACEMENT",
        components: 3,
        ids: Int32Array.from([1, 2, 3, 4]),
        values: disp,
      },
    ],
    constraints: [],
    diagnostics: [],
    bounds: { min: [-2, 0, 0], max: [2, 2, 0] },
  };
}

const VOIGT_3D = { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 } as const;

test("transformField cylindrical matches Lamé hoop and radial stress solution", () => {
  const m = makeThickCylinderModel();
  const out = transformFieldModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
    frame: { type: "cylindrical", origin: [0, 0, 0], axis: [0, 0, 1], name: "cyl" },
  });
  assert.ok(!("problem" in out), "problem" in out ? out.problem : "");
  const cyl = out.model.fields.find((f) => f.variable === "CAUCHY_STRESS_TENSOR_cyl")!;
  assert.ok(cyl);
  assert.equal(cyl.components, 6);
  assert.ok(cyl.provenance?.includes("cylindrical"));

  const A = 100 / 3;
  const B = 400 / 3;
  const radii = [1.5, 1.5, 1.5, 2.0];
  for (let i = 0; i < 4; i++) {
    const r = radii[i];
    const expectedSr = A - B / (r * r);
    const expectedSt = A + B / (r * r);
    assert.ok(Math.abs(cyl.values[i * 6 + 0] - expectedSr) < 1e-6, `node ${i} sigma_r`);
    assert.ok(Math.abs(cyl.values[i * 6 + 1] - expectedSt) < 1e-6, `node ${i} sigma_theta`);
    assert.ok(Math.abs(cyl.values[i * 6 + 3]) < 1e-6, `node ${i} tau_r_theta`);
  }

  // Vector displacement in cylindrical frame -> [u_r, 0, 0]
  const vecOut = transformFieldModel(m, {
    variable: "DISPLACEMENT",
    frame: { type: "cylindrical", origin: [0, 0, 0], axis: [0, 0, 1], name: "cyl" },
  });
  assert.ok(!("problem" in vecOut));
  const uCyl = vecOut.model.fields.find((f) => f.variable === "DISPLACEMENT_cyl")!;
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(uCyl.values[i * 3 + 0] - 0.01 * radii[i]) < 1e-7);
    assert.ok(Math.abs(uCyl.values[i * 3 + 1]) < 1e-7);
    assert.ok(Math.abs(uCyl.values[i * 3 + 2]) < 1e-7);
  }
});

test("transformField Cartesian equal to global reproduces input exactly", () => {
  const m = makeThickCylinderModel();
  const srcTensor = m.fields[0];
  const out = transformFieldModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
    frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0], zAxis: [0, 0, 1], name: "global" },
  });
  assert.ok(!("problem" in out));
  const outTensor = out.model.fields.find((f) => f.variable === "CAUCHY_STRESS_TENSOR_global")!;
  assert.deepEqual(Array.from(outTensor.values), Array.from(srcTensor.values));

  const srcVec = m.fields[1];
  const vecOut = transformFieldModel(m, {
    variable: "DISPLACEMENT",
    frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0], name: "global" },
  });
  assert.ok(!("problem" in vecOut));
  const outVec = vecOut.model.fields.find((f) => f.variable === "DISPLACEMENT_global")!;
  assert.deepEqual(Array.from(outVec.values), Array.from(srcVec.values));
});

test("transformField refuses tensor without explicit layout and collinear axes", () => {
  const m = makeThickCylinderModel();
  const noLayout = transformFieldModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] },
  });
  assert.ok("problem" in noLayout && /layout/i.test(noLayout.problem));

  const collinear = transformFieldModel(m, {
    variable: "DISPLACEMENT",
    frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [2, 0, 0] },
  });
  assert.ok("problem" in collinear && /collinear/i.test(collinear.problem));
});

test("transformField round-trips through opRecordFromMessage and applyOp", () => {
  const raw = {
    op: "transformField",
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
    frame: { type: "cylindrical", origin: [0, 0, 0], axis: [0, 0, 1], name: "cyl" },
  };
  const rec = opRecordFromMessage(raw);
  assert.ok(rec && rec.op === "transformField");
  const json = serializeOps([rec], "cyl.mdpa");
  const parsed = parseOpsJson(json);
  assert.equal(parsed.warnings.length, 0);
  const applied = applyOp(makeThickCylinderModel(), parsed.operations[0]);
  assert.ok(!applied.noop);
  assert.ok(applied.model.fields.some((f) => f.variable === "CAUCHY_STRESS_TENSOR_cyl"));
});
