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
  (s.values.problem as Record<string, unknown>).elementBase = "CSDSG3ThickShellLinearElement";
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

test("a laminate is solved in one step, and only as a linear static case", async () => {
  const result = await genCase(structural, model, laminateState(), "plate");
  assert.deepEqual(JSON.parse(result.projectParameters).solver_settings.time_stepping, { time_step: 1 });
  assert.ok(result.warnings.some((w: string) => /one step/.test(w)));
  const dynamic = laminateState();
  (dynamic.values.problem as Record<string, unknown>).solverType = "dynamic";
  await assert.rejects(genCase(structural, model, dynamic, "plate"), /linear static/);
});

test("laminate materials: layer vectors, THICKNESS sum, one sub-property per ply", async () => {
  const state = laminateState();
  state.output = { ...state.output, gaussInElements: ["VON_MISES_STRESS", "CAUCHY_STRESS_TENSOR"] };
  const out = await genCase(structural as never, model, state, "case");
  const mats = JSON.parse(out.materials) as {
    properties: {
      Material: {
        Variables: Record<string, unknown>;
        constitutive_law: Record<string, unknown>;
      };
      sub_properties: {
        properties_id: number;
        Material: { constitutive_law: { name: string }; Variables: Record<string, unknown> };
        sub_properties: {
          properties_id: number;
          Material: { constitutive_law: { name: string }; Variables: Record<string, unknown> };
        }[];
      }[];
    }[];
  };
  const props = mats.properties[0];
  const m = props.Material;
  assert.equal(m.constitutive_law.name, "ThicknessIntegratedCompositeConstitutiveLaw");
  assert.deepEqual(m.constitutive_law.thickness_layer_vector, [0.001, 0.001, 0.001, 0.001]);
  assert.deepEqual(m.constitutive_law.Euler_angle_layer_vector, [0, 90, 90, 0]);
  const z = m.constitutive_law.z_layer_coordinate_vector as number[];
  assert.deepEqual(z.map((v) => +v.toFixed(6)), [-0.0015, -0.0005, 0.0005, 0.0015]);
  assert.equal(m.Variables.THICKNESS, 0.004);
  // Kratos reads sub_properties as a sibling of Material; CSDSG3 also reads a
  // top-level POISSON_RATIO for its shear correction.
  assert.equal(m.Variables.POISSON_RATIO, 0.3);
  assert.equal(props.sub_properties.length, 4);
  const p0 = props.sub_properties[0];
  assert.equal(p0.properties_id, 101);
  assert.equal(p0.Material.constitutive_law.name, "GenericAnisotropicPlaneStress2DLaw");
  assert.deepEqual(p0.Material.Variables.ORTHOTROPIC_ELASTIC_CONSTANTS, [135e9, 10e9, 10e9, 0.3, 0, 0]);
  assert.deepEqual(p0.Material.Variables.EULER_ANGLES, [0, 0, 0]);
  assert.deepEqual(p0.Material.Variables.ISOTROPIC_ANISOTROPIC_YIELD_RATIO, [1, 1, 1, 1, 1, 1]);
  assert.equal(p0.sub_properties.length, 1);
  assert.equal(p0.sub_properties[0].properties_id, 10101);
  assert.equal(p0.sub_properties[0].Material.constitutive_law.name, "LinearElasticPlaneStress2DLaw");
  assert.equal(p0.sub_properties[0].Material.Variables.DENSITY, 1600);
  assert.equal(p0.sub_properties[0].Material.Variables.YOUNG_MODULUS, 135e9);
  assert.equal(p0.sub_properties[0].Material.Variables.POISSON_RATIO, 0.3);
  // A flat z = 0 sheet with a shell formulation is still a 3D case: its
  // elements carry u, v, w and three rotations.
  const pp = JSON.parse(out.projectParameters) as {
    solver_settings: { domain_size: number };
    output_processes: { vtk_output: { Parameters: Record<string, unknown> }[] };
  };
  assert.equal(pp.solver_settings.domain_size, 3);
  // The pinned composite law segfaults when VTK extrapolates VON_MISES_STRESS;
  // the laminate output drops that default while keeping requested tensors.
  const vtk = pp.output_processes.vtk_output[0].Parameters;
  assert.ok(!(vtk.gauss_point_variables_extrapolated_to_nodes as string[]).includes("VON_MISES_STRESS"));
  assert.deepEqual(vtk.gauss_point_variables_in_elements, ["CAUCHY_STRESS_TENSOR"]);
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
