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
  Begin SubModelPart Contact
    Begin SubModelPartNodes
    1
    2
    End SubModelPartNodes
    Begin SubModelPartElements
    1
    End SubModelPartElements
  End SubModelPart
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
  Begin SubModelPart Contact
    Begin SubModelPartNodes
    5
    6
    End SubModelPartNodes
    Begin SubModelPartElements
    50
    End SubModelPartElements
  End SubModelPart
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
    processes: Record<string, { python_module?: string; Parameters?: Record<string, unknown> }[]>;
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

test("coupling conditions emit grid-root processes and slice into the grid file", async () => {
  const state = mpmState();
  state.assignments = [
    ...state.assignments,
    { conditionId: "body", smpPath: "Body/Contact", values: {} },
    { conditionId: "couplingDirichlet", smpPath: "Grid/Contact", values: { impositionType: "penalty", penaltyCoefficient: 1e9 } },
    { conditionId: "couplingNeumann", smpPath: "Grid/Contact", values: {} },
  ];
  state.materials = [
    ...state.materials,
    { smpPath: "Body/Contact", lawId: "linearElasticPlaneStrain2D", values: {} },
  ];

  const plan = planCaseMesh(mpm, parseMdpa(MDPA), state, "case", false);
  const grid = plan.splitMeshes.find((m) => m.stem === "case_Grid")!.model;
  const hasPath = (ps: typeof grid.subModelParts): boolean =>
    ps.some((p) => p.path === "Grid/Contact" || hasPath(p.children));
  assert.ok(hasPath(grid.subModelParts));

  const out = await generateCase(mpm, parseMdpa(MDPA), state, "case");
  const pp = JSON.parse(out.projectParameters) as { processes: Record<string, Record<string, unknown>[]> };
  const dirichlet = (pp.processes.constraints_process_list ?? []).find(
    (p) => p.python_module === "apply_mpm_coupling_interface_dirichlet_condition_process"
  ) as { Parameters?: Record<string, unknown> } | undefined;
  assert.ok(dirichlet, "coupling dirichlet emitted");
  assert.equal(dirichlet.Parameters?.model_part_name, "Background_Grid.Grid.Contact");
  assert.equal(dirichlet.Parameters?.imposition_type, "penalty");
  assert.equal(dirichlet.Parameters?.penalty_coefficient, 1e9);
  assert.equal(dirichlet.Parameters?.constrained, "fixed");
  // The coupling process rejects value/interval keys (its defaults own them).
  assert.equal("value" in (dirichlet.Parameters ?? {}), false);
  assert.equal("interval" in (dirichlet.Parameters ?? {}), false);

  const neumann = (pp.processes.loads_process_list ?? []).find(
    (p) => p.python_module === "apply_mpm_coupling_interface_neumann_condition_process"
  ) as { Parameters?: Record<string, unknown> } | undefined;
  assert.ok(neumann, "coupling neumann emitted");
  assert.equal(neumann.Parameters?.model_part_name, "Background_Grid.Grid.Contact");
  assert.equal("modulus" in (neumann.Parameters ?? {}), false);
  assert.equal("direction" in (neumann.Parameters ?? {}), false);

  // A coupling interface part needs no same-named Body part: the solver
  // generates its material point conditions from the grid part.
  const unpaired = mpmState();
  unpaired.assignments = [
    ...unpaired.assignments,
    { conditionId: "couplingDirichlet", smpPath: "Support", values: { penaltyCoefficient: 1 } },
  ];
  await assert.doesNotReject(generateCase(mpm, parseMdpa(MDPA), unpaired, "case"));

  const noPenalty = mpmState();
  noPenalty.assignments = [
    ...noPenalty.assignments,
    { conditionId: "body", smpPath: "Body/Contact", values: {} },
    { conditionId: "couplingDirichlet", smpPath: "Grid/Contact", values: { impositionType: "penalty", penaltyCoefficient: 0 } },
  ];
  noPenalty.materials = [...noPenalty.materials, { smpPath: "Body/Contact", lawId: "linearElasticPlaneStrain2D", values: {} }];
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), noPenalty, "case"), /penalty coefficient greater than zero/);
});

test("particle Dirichlet emits the plain process on the grid root (increment 4)", async () => {
  const state = mpmState();
  state.assignments = [
    ...state.assignments,
    { conditionId: "particleDirichlet", smpPath: "Support", values: { value: [0, 0, 0], impositionType: "penalty", penaltyCoefficient: 1e12, constrained: "slip" } },
  ];
  const out = await generateCase(mpm, parseMdpa(MDPA), state, "case");
  const pp = JSON.parse(out.projectParameters) as { processes: Record<string, Record<string, unknown>[]> };
  const proc = (pp.processes.constraints_process_list ?? []).find(
    (p) => p.python_module === "apply_mpm_particle_dirichlet_condition_process"
  ) as { Parameters?: Record<string, unknown> } | undefined;
  assert.ok(proc, "particle dirichlet emitted");
  assert.equal(proc.Parameters?.model_part_name, "Background_Grid.Support");
  assert.equal(proc.Parameters?.constrained, "slip");
  assert.equal(proc.Parameters?.penalty_coefficient, 1e12);

  // Penalty imposition without a coefficient is refused by name.
  const noPenalty = mpmState();
  noPenalty.assignments = [
    ...noPenalty.assignments,
    { conditionId: "particleDirichlet", smpPath: "Support", values: { impositionType: "penalty", penaltyCoefficient: 0 } },
  ];
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), noPenalty, "case"), /Particle Dirichlet.*penalty coefficient greater than zero/);
});

test("axisymmetric and UP modes gate laws and write their flags (increment 4)", async () => {
  const axisym = mpmState();
  axisym.values.problem = { ...axisym.values.problem, axisymmetric: true };
  axisym.materials = [{ smpPath: "Body", lawId: "linearElasticAxisym2D", values: {} }];
  const outA = await generateCase(mpm, parseMdpa(MDPA), axisym, "case");
  const ppA = JSON.parse(outA.projectParameters) as { solver_settings: Record<string, unknown> };
  assert.equal(ppA.solver_settings.axis_symmetric_flag, true);
  const matsA = JSON.parse(outA.materials) as { properties: { Material: { constitutive_law: { name: string } } }[] };
  assert.equal(matsA.properties[0].Material.constitutive_law.name, "LinearElasticIsotropicAxisym2DLaw");

  // The plane law is refused under axisymmetry, and vice versa.
  const wrongAxisym = mpmState();
  wrongAxisym.values.problem = { ...wrongAxisym.values.problem, axisymmetric: true };
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), wrongAxisym, "case"), /not available for the current setup/);
  const wrongPlain = mpmState();
  wrongPlain.materials = [{ smpPath: "Body", lawId: "linearElasticAxisym2D", values: {} }];
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), wrongPlain, "case"), /not available for the current setup/);

  const up = mpmState();
  up.values.problem = { ...up.values.problem, pressureDofs: true, stabilization: "none" };
  up.materials = [{ smpPath: "Body", lawId: "hyperelasticUpPlaneStrain2D", values: {} }];
  const outU = await generateCase(mpm, parseMdpa(MDPA), up, "case");
  const ppU = JSON.parse(outU.projectParameters) as { solver_settings: Record<string, unknown> };
  assert.equal(ppU.solver_settings.pressure_dofs, true);
  assert.equal(ppU.solver_settings.stabilization, "none");
  const matsU = JSON.parse(outU.materials) as { properties: { Material: { constitutive_law: { name: string } } }[] };
  assert.equal(matsU.properties[0].Material.constitutive_law.name, "HyperElasticNeoHookeanPlaneStrainUP2DLaw");

  // Axisymmetric + UP together have no law in this increment: refused by name.
  const both = mpmState();
  both.values.problem = { ...both.values.problem, axisymmetric: true, pressureDofs: true };
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), both, "case"), /Axisymmetric UP/);
});

test("hyperelastic and fluid laws generate with their pinned variables (increment 5)", async () => {
  const hyper = mpmState();
  hyper.materials = [{ smpPath: "Body", lawId: "hyperelasticPlaneStrain2D", values: {} }];
  const outH = await generateCase(mpm, parseMdpa(MDPA), hyper, "case");
  const matsH = JSON.parse(outH.materials) as { properties: { Material: { constitutive_law: { name: string } } }[] };
  assert.equal(matsH.properties[0].Material.constitutive_law.name, "HyperElasticNeoHookeanPlaneStrain2DLaw");

  const fluidState = mpmState();
  fluidState.materials = [{ smpPath: "Body", lawId: "dispNewtonianFluidPlaneStrain2D", values: {} }];
  const outF = await generateCase(mpm, parseMdpa(MDPA), fluidState, "case");
  const matsF = JSON.parse(outF.materials) as { properties: { Material: { Variables: Record<string, unknown> } }[] };
  assert.equal(matsF.properties[0].Material.Variables.BULK_MODULUS, 2000000);
  assert.equal(matsF.properties[0].Material.Variables.DYNAMIC_VISCOSITY, 0.0015);

  // The non-UP hyperelastic law is refused under UP mode by its when-rule.
  const wrongMode = mpmState();
  wrongMode.values.problem = { ...wrongMode.values.problem, pressureDofs: true };
  wrongMode.materials = [{ smpPath: "Body", lawId: "hyperelasticPlaneStrain2D", values: {} }];
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), wrongMode, "case"), /not available for the current setup/);
});

test("Mohr-Coulomb plastic laws generate with the Sand defaults; softening adds residuals (increments 5-6)", async () => {
  const mc = mpmState();
  mc.materials = [{ smpPath: "Body", lawId: "henckyMcPlaneStrain2D", values: {} }];
  const out = await generateCase(mpm, parseMdpa(MDPA), mc, "case");
  const mats = JSON.parse(out.materials) as { properties: { Material: { constitutive_law: { name: string }; Variables: Record<string, unknown> } }[] };
  assert.equal(mats.properties[0].Material.constitutive_law.name, "HenckyMCPlasticPlaneStrain2DLaw");
  assert.equal(mats.properties[0].Material.Variables.DENSITY, 2300);
  assert.equal(mats.properties[0].Material.Variables.COHESION, 0);
  assert.equal(mats.properties[0].Material.Variables.INTERNAL_FRICTION_ANGLE, 30);
  assert.equal("SHAPE_FUNCTION_BETA" in mats.properties[0].Material.Variables, false);

  const soft = mpmState();
  soft.materials = [{ smpPath: "Body", lawId: "henckyMcSofteningPlaneStrain2D", values: {} }];
  const outS = await generateCase(mpm, parseMdpa(MDPA), soft, "case");
  const matsS = JSON.parse(outS.materials) as { properties: { Material: { Variables: Record<string, unknown> } }[] };
  assert.equal(matsS.properties[0].Material.Variables.INTERNAL_FRICTION_ANGLE_RESIDUAL, 30);
  assert.equal(matsS.properties[0].Material.Variables.SHAPE_FUNCTION_BETA, 1);

  // UP plastic law only under pressure dofs; refused by name otherwise.
  const up = mpmState();
  up.values.problem = { ...up.values.problem, pressureDofs: true };
  up.materials = [{ smpPath: "Body", lawId: "henckyMcUpPlaneStrain2D", values: {} }];
  const outU = await generateCase(mpm, parseMdpa(MDPA), up, "case");
  const matsU = JSON.parse(outU.materials) as { properties: { Material: { constitutive_law: { name: string } } }[] };
  assert.equal(matsU.properties[0].Material.constitutive_law.name, "HenckyMCPlasticPlaneStrainUP2DLaw");

  const plain = mpmState();
  plain.materials = [{ smpPath: "Body", lawId: "henckyMcUpPlaneStrain2D", values: {} }];
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), plain, "case"), /not available for the current setup/);
});


test("Borja Cam-Clay laws generate with GiD defaults; invalid parameters refuse by name", async () => {
  const clay = mpmState();
  clay.materials = [{ smpPath: "Body", lawId: "henckyBorjaCamClayPlaneStrain2D", values: {} }];
  const out = await generateCase(mpm, parseMdpa(MDPA), clay, "case");
  const mats = JSON.parse(out.materials) as { properties: { Material: { constitutive_law: { name: string }; Variables: Record<string, unknown> } }[] };
  assert.equal(mats.properties[0].Material.constitutive_law.name, "HenckyBorjaCamClayPlasticPlaneStrain2DLaw");
  assert.equal(mats.properties[0].Material.Variables.PRE_CONSOLIDATION_STRESS, -90000);
  assert.equal(mats.properties[0].Material.Variables.OVER_CONSOLIDATION_RATIO, 1);
  assert.equal(mats.properties[0].Material.Variables.SWELLING_SLOPE, 0.018);
  assert.equal(mats.properties[0].Material.Variables.NORMAL_COMPRESSION_SLOPE, 0.13);
  assert.equal(mats.properties[0].Material.Variables.CRITICAL_STATE_LINE, 1.05);
  assert.equal(mats.properties[0].Material.Variables.INITIAL_SHEAR_MODULUS, 5.4e6);
  assert.equal(mats.properties[0].Material.Variables.ALPHA_SHEAR, 0);

  const axisym = mpmState();
  axisym.values.problem = { ...axisym.values.problem, axisymmetric: true };
  axisym.materials = [{ smpPath: "Body", lawId: "henckyBorjaCamClayAxisym2D", values: {} }];
  const outA = await generateCase(mpm, parseMdpa(MDPA), axisym, "case");
  const matsA = JSON.parse(outA.materials) as { properties: { Material: { constitutive_law: { name: string } } }[] };
  assert.equal(matsA.properties[0].Material.constitutive_law.name, "HenckyBorjaCamClayPlasticAxisym2DLaw");

  const badPre = mpmState();
  badPre.materials = [{ smpPath: "Body", lawId: "henckyBorjaCamClayPlaneStrain2D", values: { PRE_CONSOLIDATION_STRESS: 100 } }];
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), badPre, "case"), /PRE_CONSOLIDATION_STRESS must be negative/);
  const badSlope = mpmState();
  badSlope.materials = [{ smpPath: "Body", lawId: "henckyBorjaCamClayPlaneStrain2D", values: { SWELLING_SLOPE: 0 } }];
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), badSlope, "case"), /SWELLING_SLOPE must be greater than zero/);
});

test("particle/coupling boundary processes default to one material point per condition and carry NODAL_AREA", async () => {
  const state = mpmState();
  state.assignments = [
    ...state.assignments,
    { conditionId: "particleDirichlet", smpPath: "Support", values: { impositionType: "penalty", penaltyCoefficient: 1e9, constrained: "slip" } },
  ];
  const out = await generateCase(mpm, parseMdpa(MDPA), state, "case");
  const pp = JSON.parse(out.projectParameters) as {
    solver_settings: { auxiliary_variables_list: string[] };
    processes: Record<string, { python_module?: string; Parameters?: Record<string, unknown> }[]>;
  };
  const proc = (pp.processes.constraints_process_list ?? []).find(
    (p) => p.python_module === "apply_mpm_particle_dirichlet_condition_process"
  );
  assert.equal(proc?.Parameters?.material_points_per_condition, 1);
  assert.ok(pp.solver_settings.auxiliary_variables_list.includes("NODAL_AREA"));
  const zero = mpmState();
  zero.assignments = [
    ...zero.assignments,
    { conditionId: "particleDirichlet", smpPath: "Support", values: { impositionType: "penalty", penaltyCoefficient: 1e9, materialPointsPerCondition: 0 } },
  ];
  await assert.rejects(generateCase(mpm, parseMdpa(MDPA), zero, "case"), /material points per condition must be at least 1/);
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
