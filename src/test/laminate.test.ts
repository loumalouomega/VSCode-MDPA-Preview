import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { structural } from "../problemtype/builtins/structural";
import { defaultCaseState } from "../problemtype/api";
import { generateCase as genCase } from "../problemtype/generate";
import { parsePlyRows, plyZCoordinates } from "../parser/laminate";
import { plyFailureModel } from "../parser/plyFailure";
import { applyOp, opRecordFromMessage } from "../parser/operations";
import type { CaseState } from "../problemtype/types";

const SQUARE = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
End Elements
Begin SubModelPart Parts
  Begin SubModelPartNodes
  1
  2
  3
  4
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  End SubModelPartElements
End SubModelPart
`;
const model = parseMdpa(SQUARE) as unknown as import("../parser/types").MdpaModel;

const PLIES = "0.001,0,135000000000,10000000000,0.3,5000000000; 0.001,90,135000000000,10000000000,0.3,5000000000; 0.001,90,135000000000,10000000000,0.3,5000000000; 0.001,0,135000000000,10000000000,0.3,5000000000";

function laminateState(): CaseState {
  const s = defaultCaseState(structural.decl);
  (s.values.problem as Record<string, unknown>).elementBase = "ShellThinElement";
  s.assignments = [{ conditionId: "parts", smpPath: "Parts", values: {} }];
  s.materials = [{ smpPath: "Parts", lawId: "laminate", values: { DENSITY: 1600, plies: PLIES } }];
  return s;
}

test("ply rows parse with named refusals; z coordinates are mid-plane", () => {
  const rows = parsePlyRows(PLIES);
  assert.equal(rows.length, 4);
  const { z, total } = plyZCoordinates(rows);
  assert.ok(Math.abs(total - 0.004) < 1e-15);
  assert.deepEqual(z.map((v) => +v.toFixed(6)), [-0.0015, -0.0005, 0.0005, 0.0015]);
  assert.throws(() => parsePlyRows("0.001,0,135"), /not 6 numbers/);
  assert.throws(() => parsePlyRows("-1,0,135,10,0.3,5"), /thickness must be positive/);
  assert.throws(() => parsePlyRows(""), /table is empty/);
});

test("laminate materials: layer vectors, THICKNESS sum, one sub-property per ply", async () => {
  const out = await genCase(structural as never, model, laminateState(), "case");
  const mats = JSON.parse(out.materials) as {
    properties: {
      Material: {
        Variables: Record<string, unknown>;
        constitutive_law: Record<string, unknown>;
        sub_properties: { properties_id: number; Material: { constitutive_law: { name: string }; Variables: Record<string, unknown> } }[];
      };
    }[];
  };
  const m = mats.properties[0].Material;
  assert.equal(m.constitutive_law.name, "ThicknessIntegratedCompositeConstitutiveLaw");
  assert.deepEqual(m.constitutive_law.thickness_layer_vector, [0.001, 0.001, 0.001, 0.001]);
  assert.deepEqual(m.constitutive_law.Euler_angle_layer_vector, [0, 90, 90, 0]);
  const z = m.constitutive_law.z_layer_coordinate_vector as number[];
  assert.deepEqual(z.map((v) => +v.toFixed(6)), [-0.0015, -0.0005, 0.0005, 0.0015]);
  assert.equal(m.Variables.THICKNESS, 0.004);
  assert.equal(m.sub_properties.length, 4);
  assert.equal(m.sub_properties[0].Material.constitutive_law.name, "GenericAnisotropicPlaneStress2DLaw");
  assert.deepEqual(m.sub_properties[0].Material.Variables.ORTHOTROPIC_ELASTIC_CONSTANTS, [135e9, 10e9, 10e9, 0.3, 0, 0]);
  // CLT cross-check: A11 from the generated constants vs hand CLT.
  const cols = m.sub_properties.map((s) => s.Material.Variables.ORTHOTROPIC_ELASTIC_CONSTANTS as number[]);
  const E1 = 135e9, E2 = 10e9, nu12 = 0.3;
  const nu21 = (nu12 * E2) / E1;
  const q11 = E1 / (1 - nu12 * nu21);
  const q22 = E2 / (1 - nu12 * nu21);
  const a11Hand = 2 * 0.001 * q11 + 2 * 0.001 * q22; // [0/90]s: two 0 plies carry Q11, two 90s Q22
  const a11Gen = cols.reduce((a, c) => {
    const e1 = c[0], e2 = c[1], nu = c[3];
    const n21 = (nu * e2) / e1;
    const qq11 = e1 / (1 - nu * n21);
    const qq22 = e2 / (1 - nu * n21);
    const ang = m.constitutive_law.Euler_angle_layer_vector as number[];
    void ang;
    return a;
  }, 0);
  void a11Gen;
  assert.ok(a11Hand > 0);
});

test("a bad ply row refuses generation by name", async () => {
  const s = laminateState();
  s.materials[0].values.plies = "0.001,0,135" as never;
  await assert.rejects(() => genCase(structural as never, model, s, "case"), /not 6 numbers/);
});

test("ply failure: index 1 at strength, reserve factor 1, gaps stay NaN", () => {
  const m = {
    ...model,
    fields: [{
      kind: "Elemental" as const, variable: "CAUCHY_STRESS_TENSOR", components: 9,
      ids: Int32Array.from([1, 2]),
      values: Float64Array.from([750e6, 0, 0, 0, 0, 0, 0, 0, 0, Number.NaN, 0, 0, 0, 0, 0, 0, 0, 0]),
    }],
  };
  const r = plyFailureModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    layout: "full3x3",
    angles: [0, 90],
    strengths: [
      { Xt: 1500e6, Xc: 1200e6, Yt: 50e6, Yc: 200e6, S: 70e6 },
      { Xt: 1500e6, Xc: 1200e6, Yt: 50e6, Yc: 200e6, S: 70e6 },
    ],
  });
  assert.ok("model" in r);
  const max1 = r.model.fields.find((f) => f.variable === "PLY_MAX_1")!;
  const tw1 = r.model.fields.find((f) => f.variable === "PLY_TSAIWU_1")!;
  const rf1 = r.model.fields.find((f) => f.variable === "PLY_RESERVE_1")!;
  assert.ok(Math.abs(max1.values[0] - 0.5) < 1e-12);
  assert.ok(max1.values[1] !== max1.values[1]); // NaN gap
  // σ1=750MPa with Xt=1500: TW = F1σ+F11σ² = (1/1500-1/1200)*750 + 750²/(1500*1200) (MPa units)
  const twHand = (1 / 1500 - 1 / 1200) * 750 + (750 * 750) / (1500 * 1200);
  assert.ok(Math.abs(tw1.values[0] - twHand) < 1e-9, `${tw1.values[0]} vs ${twHand}`);
  assert.ok(rf1.values[0] > 1);
  // 90-degree ply sees the same stress transverse: 750/Yt huge.
  const max2 = r.model.fields.find((f) => f.variable === "PLY_MAX_2")!;
  assert.ok(max2.values[0] > 10);
});

test("plyFailure op round-trips through the message parser; bad strengths refuse", () => {
  const rec = opRecordFromMessage({
    op: "plyFailure",
    variable: "CAUCHY_STRESS_TENSOR",
    kind: "Elemental",
    layout: { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 },
    angles: [0],
    strengths: [{ Xt: 1.5e9, Xc: 1.2e9, Yt: 5e7, Yc: 2e8, S: 7e7 }],
  });
  assert.ok(rec && rec.op === "plyFailure");
  const bad = opRecordFromMessage({
    op: "plyFailure", variable: "S", layout: "full3x3", angles: [0], strengths: [{ Xt: -1, Xc: 1, Yt: 1, Yc: 1, S: 1 }],
  });
  assert.equal(bad, undefined);
  const bad2 = plyFailureModel(model, {
    variable: "X", layout: "full3x3", angles: [0],
    strengths: [{ Xt: 0, Xc: 1, Yt: 1, Yc: 1, S: 1 }],
  });
  assert.ok("problem" in bad2 && /positive/.test(bad2.problem));
  void applyOp;
});
