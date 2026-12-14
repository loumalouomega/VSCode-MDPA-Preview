import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { generateCase } from "../problemtype/generate";
import { planCaseMesh } from "../problemtype/caseMesh";
import { defaultCaseState } from "../problemtype/api";
import { mpm } from "../problemtype/builtins/mpm";
import type { CaseState } from "../problemtype/types";

// One body quad (already carrying the solver's element name), one grid quad,
// and a two-node support part on the grid.
const MDPA = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 -1 -1 0
6 2 -1 0
7 2 2 0
8 -1 2 0
End Nodes
Begin Elements MPMUpdatedLagrangian2D4N
1 0 1 2 3 4
End Elements
Begin Elements Element2D4N
50 0 5 6 7 8
End Elements
Begin SubModelPart Body
  Begin SubModelPartNodes
  1
  2
  3
  4
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Grid
  Begin SubModelPartNodes
  5
  6
  7
  8
  End SubModelPartNodes
  Begin SubModelPartElements
  50
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Support
  Begin SubModelPartNodes
  5
  6
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart SlipWall
  Begin SubModelPartNodes
  6
  7
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart LoadPart
  Begin SubModelPartNodes
  8
  End SubModelPartNodes
End SubModelPart
`;

function mpmState(): CaseState {
  const state = defaultCaseState(mpm.decl);
  state.assignments = [
    { conditionId: "body", smpPath: "Body", values: {} },
    { conditionId: "grid", smpPath: "Grid", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0] } },
  ];
  state.materials = [
    { smpPath: "Body", lawId: "linearElasticPlaneStrain2D", values: { DENSITY: 7850, MATERIAL_POINTS_PER_ELEMENT: 4 } },
  ];
  return state;
}

test("split files: body keeps its element names, grid renames to Element*", () => {
  const plan = planCaseMesh(mpm, parseMdpa(MDPA), mpmState(), "case", false);
  assert.deepEqual(plan.splitMeshes.map((m) => m.stem), ["case_Body", "case_Grid"]);
  const body = plan.splitMeshes[0].model;
  assert.equal(body.blocks[0].name, "MPMUpdatedLagrangian2D4N");
  assert.equal(body.blocks[0].count, 1);
  const grid = plan.splitMeshes[1].model;
  assert.equal(grid.blocks[0].name, "Element2D4N");
  assert.equal(grid.blocks[0].count, 1);
  // The support nodes ride along in the grid file.
  assert.ok(grid.subModelParts.some((p) => p.name === "Support"));
});

test("generated documents match the pinned MPM shape", async () => {
  const out = await generateCase(mpm, parseMdpa(MDPA), mpmState(), "case");
  const pp = JSON.parse(out.projectParameters) as {
    analysis_stage: string;
    solver_settings: Record<string, unknown>;
    processes: Record<string, { Parameters?: Record<string, unknown> }[]>;
  };
  assert.equal(pp.analysis_stage, "KratosMultiphysics.MPMApplication.mpm_analysis");
  assert.deepEqual(pp.solver_settings.model_import_settings, { input_type: "mdpa", input_filename: "case_Body" });
  assert.deepEqual(pp.solver_settings.grid_model_import_settings, { input_type: "mdpa", input_filename: "case_Grid" });
  assert.equal(pp.solver_settings.model_part_name, "MPM_Material");
  assert.equal(pp.solver_settings.solver_type, "Dynamic");
  assert.equal(pp.solver_settings.time_integration_method, "implicit");
  assert.equal(pp.solver_settings.scheme_type, "bossak");
  assert.ok(out.applications.includes("MPMApplication"));

  const gravity = (pp.processes.gravity ?? [])[0];
  assert.equal(gravity?.Parameters?.model_part_name, "MPM_Material");
  assert.deepEqual(gravity?.Parameters?.direction, [0, -1, 0]);

  const constraint = (pp.processes.constraints_process_list ?? [])[0];
  assert.equal(constraint?.Parameters?.model_part_name, "Background_Grid.Support");

  const mats = JSON.parse(out.materials) as {
    properties: { model_part_name: string; Material: { constitutive_law: { name: string }; Variables: Record<string, unknown> } }[];
  };
  assert.equal(mats.properties.length, 1);
  assert.equal(mats.properties[0].model_part_name, "Initial_MPM_Material.Body");
  assert.equal(mats.properties[0].Material.constitutive_law.name, "LinearElasticIsotropicPlaneStrain2DLaw");
  assert.equal(mats.properties[0].Material.Variables.MATERIAL_POINTS_PER_ELEMENT, 4);
  assert.equal(mats.properties[0].Material.Variables.THICKNESS, 1);
});

test("slip and particle load processes target the grid root and slice into the grid file", async () => {
  const state = mpmState();
  state.assignments = [
    ...state.assignments,
    { conditionId: "slipBoundary", smpPath: "SlipWall", values: { frictionCoefficient: 0.3, tangentialPenaltyCoefficient: 1000 } },
    { conditionId: "particleLoad", smpPath: "LoadPart", values: { modulus: 800, direction: [0, -1, 0] } },
  ];
  const plan = planCaseMesh(mpm, parseMdpa(MDPA), state, "case", false);
  const grid = plan.splitMeshes.find((m) => m.stem === "case_Grid")!.model;
  assert.ok(grid.subModelParts.some((p) => p.name === "SlipWall"));
  assert.ok(grid.subModelParts.some((p) => p.name === "LoadPart"));

  const out = await generateCase(mpm, parseMdpa(MDPA), state, "case");
  const pp = JSON.parse(out.projectParameters) as {
    processes: Record<string, Record<string, unknown>[]>;
  };
  const slip = (pp.processes.list_other_processes ?? []).find(
    (p) => p.python_module === "apply_mpm_slip_boundary_process"
  ) as { Parameters?: Record<string, unknown> } | undefined;
  assert.ok(slip, "slip process emitted");
  assert.equal(slip.Parameters?.model_part_name, "Background_Grid.SlipWall");
  assert.equal(slip.Parameters?.friction_coefficient, 0.3);
  assert.equal(slip.Parameters?.tangential_penalty_coefficient, 1000);
  assert.equal(slip.Parameters?.option, "");

  const load = (pp.processes.loads_process_list ?? []).find(
    (p) => p.python_module === "apply_mpm_particle_neumann_condition_process"
  ) as { Parameters?: Record<string, unknown> } | undefined;
  assert.ok(load, "particle load emitted");
  assert.equal(load.Parameters?.model_part_name, "Background_Grid.LoadPart");
  assert.equal(load.Parameters?.variable_name, "POINT_LOAD");
  assert.equal(load.Parameters?.modulus, 800);
  assert.deepEqual(load.Parameters?.direction, [0, -1, 0]);
});

test("refusals name the problem", async () => {
  const noGrid = mpmState();
  noGrid.assignments = noGrid.assignments.filter((a) => a.conditionId !== "grid");
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), noGrid, "case"), /Assign at least one part as Grid/);

  const noBody = mpmState();
  noBody.assignments = noBody.assignments.filter((a) => a.conditionId !== "body");
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), noBody, "case"), /Assign at least one part as Body/);

  const matOnGrid = mpmState();
  matOnGrid.materials = [{ smpPath: "Grid", lawId: "linearElasticPlaneStrain2D", values: {} }];
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), matOnGrid, "case"), /not assigned as Body/);
});
