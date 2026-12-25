import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  computeTensorInvariants,
  invariantOf,
  isSymmetricTensorField,
  principalDirections,
  resolveDerivedTensorForProbe,
  transformTensorCylindrical,
} from "../parser/tensorInvariants";
import { deriveMesh } from "../parser/deriveMesh";
import { runMeshAnalysis } from "../meshAnalysis";
import { meshDerive, meshProbe } from "../mcp/tools";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import { flowDuct } from "./fixtures/shapes";
import { PRESSURE } from "../parser/fieldDimensions";

const close = (a: number, b: number, tol = 1e-9) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (diff ${Math.abs(a - b)})`);

function withTensorField(
  variable: string,
  components: number,
  fill: (x: number, y: number, z: number) => number[],
  withDimensions = false
) {
  const model = flowDuct();
  const n = model.nodeIds.length;
  const values = new Float64Array(n * components);
  for (let i = 0; i < n; i++) {
    const row = fill(model.coords[3 * i], model.coords[3 * i + 1], model.coords[3 * i + 2]);
    values.set(row, i * components);
  }
  model.fields.push({
    kind: "Nodal",
    variable,
    components,
    ids: new Int32Array(model.nodeIds),
    values,
    ...(withDimensions ? { dimensions: { exponents: [...PRESSURE] } } : {}),
  });
  return model;
}

test("uniaxial stress sigma_xx = 1 gives vonMises = 1, principals (1, 0, 0), and glyph along x", () => {
  const model = withTensorField("STRESS", 6, () => [1, 0, 0, 0, 0, 0], true);
  assert.equal(isSymmetricTensorField(model.fields[model.fields.length - 1]), true);

  const res = computeTensorInvariants(model, {
    variable: "STRESS",
    invariants: ["vonMises", "signedVonMises", "tresca", "principalMax", "principalMid", "principalMin", "j2"],
    includePrincipalGlyphs: true,
  });

  const vm = res.fields.find((f) => f.variable === "STRESS_vonMises")!;
  const svm = res.fields.find((f) => f.variable === "STRESS_signedVonMises")!;
  const tresca = res.fields.find((f) => f.variable === "STRESS_tresca")!;
  const p1 = res.fields.find((f) => f.variable === "STRESS_principalMax")!;
  const p2 = res.fields.find((f) => f.variable === "STRESS_principalMid")!;
  const p3 = res.fields.find((f) => f.variable === "STRESS_principalMin")!;
  const j2 = res.fields.find((f) => f.variable === "STRESS_j2")!;

  for (let i = 0; i < vm.ids.length; i++) {
    close(vm.values[i], 1);
    close(svm.values[i], 1);
    close(tresca.values[i], 1);
    close(p1.values[i], 1);
    close(p2.values[i], 0);
    close(p3.values[i], 0);
  }
  assert.deepEqual(vm.dimensions?.exponents, [...PRESSURE]);
  assert.deepEqual(j2.dimensions?.exponents, PRESSURE.map((e) => e * 2));

  // Only principal 1 is non-zero (1), so 1 glyph per node pointing along +-x.
  assert.ok(res.principalGlyphs);
  assert.equal(res.principalGlyphs.count, model.nodeIds.length);
  for (let i = 0; i < res.principalGlyphs.count; i++) {
    close(Math.abs(res.principalGlyphs.axes[i * 3]), 1);
    close(res.principalGlyphs.axes[i * 3 + 1], 0);
    close(res.principalGlyphs.axes[i * 3 + 2], 0);
    close(res.principalGlyphs.values[i], 1);
  }
});

test("pure shear tau_xy = 1 gives principals (1, 0, -1) at 45 degrees", () => {
  const t = [0, 1, 0, 1, 0, 0, 0, 0, 0];
  const pd = principalDirections(t);
  close(pd.values[0], 1);
  close(pd.values[1], 0);
  close(pd.values[2], -1);
  const invSqrt2 = 1 / Math.sqrt(2);
  // First eigenvector is along +-(1/sqrt(2), 1/sqrt(2), 0)
  close(Math.abs(pd.vectors[0][0]), invSqrt2);
  close(Math.abs(pd.vectors[0][1]), invSqrt2);
  close(pd.vectors[0][2], 0);
  assert.ok(pd.vectors[0][0] * pd.vectors[0][1] > 0);
  // Third eigenvector is perpendicular in xy-plane
  close(Math.abs(pd.vectors[2][0]), invSqrt2);
  close(Math.abs(pd.vectors[2][1]), invSqrt2);
  assert.ok(pd.vectors[2][0] * pd.vectors[2][1] < 0);
  close(invariantOf(t, "signedVonMises"), Math.sqrt(3));
  close(invariantOf(t, "tresca"), 2);
});

test("cylindrical transform of a Lame thick-cylinder field reproduces radial and hoop stresses within 0.1%", () => {
  const ri = 0.5, ro = 1.5, pi = 100;
  const A = (pi * ri * ri) / (ro * ro - ri * ri);
  const B = (pi * ri * ri * ro * ro) / (ro * ro - ri * ri);

  const model = withTensorField("CAUCHY_STRESS_TENSOR", 6, (x, y) => {
    const px = x + 1.0; // shift away from x=0 so all duct nodes have r > 0
    const py = y + 1.0;
    const r2 = px * px + py * py;
    const theta = Math.atan2(py, px);
    const srr = A - B / r2;
    const stt = A + B / r2;
    const c = Math.cos(theta), s = Math.sin(theta);
    const sxx = srr * c * c + stt * s * s;
    const syy = srr * s * s + stt * c * c;
    const sxy = (srr - stt) * s * c;
    return [sxx, syy, 0, sxy, 0, 0];
  });

  const res = computeTensorInvariants(model, {
    variable: "CAUCHY_STRESS_TENSOR",
    invariants: ["vonMises"],
    cylindrical: { axis: [0, 0, 1], origin: [-1, -1, 0] },
  });
  const cyl = res.fields.find((f) => f.variable === "CAUCHY_STRESS_TENSOR_CYL")!;
  assert.ok(cyl);
  for (let i = 0; i < cyl.ids.length; i++) {
    const px = model.coords[3 * i] + 1.0;
    const py = model.coords[3 * i + 1] + 1.0;
    const r2 = px * px + py * py;
    const expectedRr = A - B / r2;
    const expectedTt = A + B / r2;
    const actualRr = cyl.values[i * 6];
    const actualTt = cyl.values[i * 6 + 1];
    const actualRt = cyl.values[i * 6 + 3];
    assert.ok(Math.abs(actualRr - expectedRr) <= Math.abs(expectedRr) * 1e-3 + 1e-9);
    assert.ok(Math.abs(actualTt - expectedTt) <= Math.abs(expectedTt) * 1e-3 + 1e-9);
    close(actualRt, 0, 1e-9);
  }

  // Direct unit check on transformTensorCylindrical at (0, 2, 0)
  const tAtY = transformTensorCylindrical([10, 0, 0, 0, 30, 0, 0, 0, 0], [0, 2, 0], { axis: [0, 0, 1] });
  close(tAtY[0], 30); // sigma_rr == sigma_yy at theta = 90 deg
  close(tAtY[4], 10); // sigma_tt == sigma_xx at theta = 90 deg
});

test("runMeshAnalysis tensorInvariants and resolveDerivedTensorForProbe work on tensor fields", async () => {
  const model = withTensorField("STRESS", 6, () => [10, 0, 0, 0, 0, 0]);
  const reply = (await runMeshAnalysis(
    {
      type: "meshAnalysis",
      kind: "tensorInvariants",
      seq: 7,
      tensor: { variable: "STRESS", invariants: ["vonMises", "tresca"], includePrincipalGlyphs: true },
    },
    model
  )) as { seq: number; tensorResult?: { fields: { variable: string; values: Float64Array }[] } };
  assert.equal(reply.seq, 7);
  assert.ok(reply.tensorResult);
  close(reply.tensorResult.fields[0].values[0], 10);

  const resolved = resolveDerivedTensorForProbe(model, "STRESS:vonMises");
  assert.equal(resolved.variable, "STRESS_vonMises");
  const f = resolved.model.fields.find((x) => x.variable === "STRESS_vonMises")!;
  close(f.values[0], 10);
});

test("MCP mesh_derive tensorInvariants and mesh_probe with derived name", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tensor-inv-"));
  try {
    const model = withTensorField("STRESS", 6, () => [1, 0, 0, 0, 0, 0]);
    const inPath = path.join(tmpDir, "in.mdpa");
    const outPath = path.join(tmpDir, "out.vtu");
    fs.writeFileSync(inPath, writeMdpa(model), "utf8");

    const derived = await deriveMesh(model, {
      kind: "tensorInvariants",
      variable: "STRESS",
      invariants: ["vonMises", "principalMax"],
    });
    assert.ok(derived.model.fields.some((f) => f.variable === "STRESS_vonMises"));

    const mcpDerived = (await meshDerive({
      path: inPath,
      kind: "tensorInvariants",
      outputPath: outPath,
      variable: "STRESS",
      options: { invariants: ["vonMises", "tresca"] },
    })) as { outputPath: string; summary: string };
    assert.ok(fs.existsSync(mcpDerived.outputPath));
    assert.match(mcpDerived.summary, /STRESS_vonMises/);

    const probed = (await meshProbe({
      path: inPath,
      variable: "STRESS:vonMises",
      points: [
        [0.1, 0.1, 0.1],
        [0.9, 0.9, 0.9],
      ],
      samples: 3,
    })) as { rows: { values: (number | null)[] }[] };
    assert.equal(probed.rows.length, 3);
    for (const row of probed.rows) {
      if (row.values[0] !== null) close(row.values[0], 1, 1e-6);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("stress triaxiality: tension 1/3, shear 0, biaxial 2/3, no value without shear", () => {
  const tensor = (xx: number, yy: number, zz: number, xy = 0) => [xx, xy, 0, xy, yy, 0, 0, 0, zz];
  close(invariantOf(tensor(200, 0, 0), "triaxiality"), 1 / 3);
  close(invariantOf(tensor(0, 0, 0, 50), "triaxiality"), 0);
  close(invariantOf(tensor(100, 100, 0), "triaxiality"), 2 / 3);
  assert.ok(Number.isNaN(invariantOf(tensor(70, 70, 70), "triaxiality")));
  assert.ok(Number.isNaN(invariantOf(tensor(0, 0, 0), "triaxiality")));
});

test("rupture ratio: plastic strain over alpha·exp(-beta·triaxiality), refused without the strain", () => {
  const model = withTensorField("CAUCHY_STRESS_TENSOR", 6, () => [200, 0, 0, 0, 0, 0]);
  const stress = model.fields.find((f) => f.variable === "CAUCHY_STRESS_TENSOR")!;
  const strain = { kind: "Nodal" as const, variable: "PEEQ", components: 1, ids: stress.ids, values: new Float64Array(stress.ids.length).fill(0.1) };
  const params = { variable: "CAUCHY_STRESS_TENSOR", invariants: ["triaxiality" as const], rupture: { strain: "PEEQ", alpha: 2 } };
  const r = computeTensorInvariants({ ...model, fields: [...model.fields, strain] }, params);
  const ratio = r.fields.find((f) => f.variable === "CAUCHY_STRESS_TENSOR_ruptureRatio")!;
  close(ratio.values[0], 0.1 / (2 * Math.exp(-1.5 / 3)));
  assert.throws(() => computeTensorInvariants(model, params), /plastic-strain field/);
});
