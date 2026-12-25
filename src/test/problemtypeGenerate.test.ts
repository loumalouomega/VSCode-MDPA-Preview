import { isFieldVisible } from "../problemtype/layout";
import { applicationCheckPy } from "../problemtype/applications";
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseMdpa } from "../parser/mdpaParser";
import { generateCase, subModelPartPaths, resolveDomainSize } from "../problemtype/generate";
import { parseCaseJson, serializeCase } from "../problemtype/caseFile";
import { defaultCaseState } from "../problemtype/api";
import { structural } from "../problemtype/builtins/structural";
import { fluid } from "../problemtype/builtins/fluid";
import { convectionDiffusion } from "../problemtype/builtins/convectionDiffusion";
import { potentialFlow } from "../problemtype/builtins/potentialFlow";
import { shallowWater } from "../problemtype/builtins/shallowWater";
import { STRUCTURAL_MAIN_KRATOS_PY } from "../problemtype/mainKratosTemplate";
import { BUILTIN_PRESETS, resolvePresetValues, snapshotOf } from "../problemtype/materialCatalog";
import { CaseState } from "../problemtype/types";

// One tetrahedron (3D) with a volume part and two boundary parts.
const MDPA_3D = `Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
End Elements

Begin Conditions SurfaceCondition3D3N
1 0 1 2 3
End Conditions

Begin SubModelPart Parts
  Begin SubModelPart Solid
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
End SubModelPart

Begin SubModelPart Support
  Begin SubModelPartNodes
  1
  2
  3
  End SubModelPartNodes
  Begin SubModelPartConditions
  1
  End SubModelPartConditions
End SubModelPart

Begin SubModelPart Loaded
  Begin SubModelPartNodes
  4
  End SubModelPartNodes
End SubModelPart
`;

function structuralState(): CaseState {
  const state = defaultCaseState(structural.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "selfWeight", smpPath: "Parts/Solid", values: { modulus: 9.81, direction: [0, 0, -1] } },
  ];
  state.materials = [
    { smpPath: "Parts/Solid", lawId: "linear_elastic_3d", values: { YOUNG_MODULUS: 2.0e11 } },
  ];
  return state;
}

test("structural displacement: a per-component constrained array passes through (symmetry planes)", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = structuralState();
  state.assignments = state.assignments.map(a =>
    a.conditionId === "displacement" ? { ...a, values: { value: [0, 0, 0], constrained: [true, false, false] } } : a);
  const out = await generateCase(structural, model, state, "beam");
  const pp = JSON.parse(out.projectParameters);
  const proc = pp.processes.constraints_process_list.find((p: { Parameters?: { variable_name?: string } }) => p.Parameters?.variable_name === "DISPLACEMENT");
  assert.deepEqual(proc.Parameters.constrained, [true, false, false]);
});

test("structural static: golden ProjectParameters document", async () => {
  const model = parseMdpa(MDPA_3D);
  const out = await generateCase(structural, model, structuralState(), "beam");
  assert.deepEqual(out.warnings, []);
  const pp = JSON.parse(out.projectParameters);
  assert.deepEqual(pp, {
    analysis_stage:
      "KratosMultiphysics.StructuralMechanicsApplication.structural_mechanics_analysis",
    problem_data: {
      problem_name: "beam",
      parallel_type: "OpenMP",
      echo_level: 1,
      start_time: 0,
      end_time: 1,
    },
    solver_settings: {
      solver_type: "Static",
      model_part_name: "Structure",
      domain_size: 3,
      echo_level: 1,
      analysis_type: "linear",
      model_import_settings: { input_type: "mdpa", input_filename: "beam" },
      material_import_settings: { materials_filename: "StructuralMaterials.json" },
      time_stepping: { time_step: 0.1 },
      rotation_dofs: false,
    },
    processes: {
      constraints_process_list: [
        {
          python_module: "assign_vector_variable_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignVectorVariableProcess",
          Parameters: {
            model_part_name: "Structure.Support",
            variable_name: "DISPLACEMENT",
            interval: [0, "End"],
            constrained: [true, true, true],
            value: [0, 0, 0],
          },
        },
      ],
      loads_process_list: [
        {
          python_module: "assign_vector_by_direction_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignVectorByDirectionProcess",
          Parameters: {
            model_part_name: "Structure.Parts.Solid",
            variable_name: "VOLUME_ACCELERATION",
            modulus: 9.81,
            constrained: false,
            direction: [0, 0, -1],
            interval: [0, "End"],
          },
        },
      ],
      list_other_processes: [],
    },
    output_processes: {
      gid_output: [],
      vtk_output: [
        {
          python_module: "vtk_output_process",
          kratos_module: "KratosMultiphysics",
          process_name: "VtkOutputProcess",
          help: "This process writes postprocessing files for Paraview",
          Parameters: {
            model_part_name: "Structure",
            output_control_type: "step",
            output_interval: 1,
            file_format: "ascii",
            output_precision: 7,
            output_sub_model_parts: false,
            output_path: "vtk_output",
            save_output_files_in_folder: true,
            nodal_solution_step_data_variables: ["DISPLACEMENT", "REACTION"],
            nodal_data_value_variables: [],
            element_data_value_variables: [],
            condition_data_value_variables: [],
            gauss_point_variables_extrapolated_to_nodes: ["VON_MISES_STRESS"],
          },
        },
      ],
    },
  });
});

test("structural: materials file carries law, merged variables and dotted part name", async () => {
  const model = parseMdpa(MDPA_3D);
  const out = await generateCase(structural, model, structuralState(), "beam");
  const mats = JSON.parse(out.materials);
  assert.equal(out.materialsFileName, "StructuralMaterials.json");
  assert.deepEqual(mats, {
    properties: [
      {
        model_part_name: "Structure.Parts.Solid",
        properties_id: 1,
        Material: {
          Variables: { DENSITY: 7850, YOUNG_MODULUS: 2.0e11, POISSON_RATIO: 0.29 },
          Tables: {},
          constitutive_law: { name: "LinearElastic3DLaw" },
        },
      },
    ],
  });
});

test("a law's application, parameters and when rules shape the materials file and the driver", async () => {
  const base = structural.decl.materialLaws[0];
  const decl = {
    ...structural.decl,
    materialLaws: [
      base,
      {
        ...base,
        id: "vm_plasticity",
        name: "SmallStrainIsotropicPlasticityFactory",
        application: "ConstitutiveLawsApplication",
        parameters: { law_type: "SmallStrainIsotropicPlasticityFactory", yield_surface: "VonMises" },
        when: { field: "solverType", equals: "dynamic" },
      },
    ],
  };
  const runtime = { ...structural, decl };
  const model = parseMdpa(MDPA_3D);

  const dynamic = structuralState();
  dynamic.values.problem.solverType = "dynamic";
  dynamic.materials = [{ smpPath: "Parts/Solid", lawId: "vm_plasticity", values: { YOUNG_MODULUS: 2.0e11 } }];
  const out = await generateCase(runtime, model, dynamic, "beam");
  assert.deepEqual(JSON.parse(out.materials).properties[0].Material.constitutive_law, {
    name: "SmallStrainIsotropicPlasticityFactory",
    law_type: "SmallStrainIsotropicPlasticityFactory",
    yield_surface: "VonMises",
  });
  assert.deepEqual(out.applications, ["ConstitutiveLawsApplication", "StructuralMechanicsApplication"]);

  // The setup the law was not written for refuses the assignment instead of
  // writing it out under a meaning it never had.
  const stat = structuralState();
  stat.materials = dynamic.materials;
  await assert.rejects(generateCase(runtime, model, stat, "beam"), /not available for the current setup/);
});

test("structural dynamic: solver gains the implicit bossak scheme", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = structuralState();
  state.values.problem.solverType = "dynamic";
  const out = await generateCase(structural, model, state, "beam");
  const ss = JSON.parse(out.projectParameters).solver_settings;
  assert.equal(ss.solver_type, "Dynamic");
  assert.equal(ss.time_integration_method, "implicit");
  assert.equal(ss.scheme_type, "bossak");
});

test("structural: MainKratos.py emits versioned solve-step convergence evidence", async () => {
  const model = parseMdpa(MDPA_3D);
  const out = await generateCase(structural, model, structuralState(), "beam");
  assert.equal(out.mainScript, applicationCheckPy(out.applications) + STRUCTURAL_MAIN_KRATOS_PY);
  assert.deepEqual(out.applications, ["StructuralMechanicsApplication"]);
  assert.ok(out.mainScript.includes('parameters["analysis_stage"].GetString()'));
  assert.ok(out.mainScript.includes('"adapter": "kkss.structural-convergence"'));
});

test("fluid: volume_model_part_name and skin_parts derive from the assignments", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(fluid.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "inlet", smpPath: "Loaded", values: { modulus: 2.0 } },
    { conditionId: "noSlip", smpPath: "Support", values: {} },
  ];
  state.materials = [{ smpPath: "Parts/Solid", lawId: "newtonian_3d", values: {} }];
  const out = await generateCase(fluid, model, state, "cavity");
  // No outlet: the only warning is the undetermined pressure.
  assert.equal(out.warnings.length, 1);
  assert.match(out.warnings[0], /No condition fixes the pressure/);
  const pp = JSON.parse(out.projectParameters);
  assert.equal(pp.solver_settings.volume_model_part_name, "FluidModelPart.Parts.Solid");
  assert.deepEqual(pp.solver_settings.skin_parts, [
    "FluidModelPart.Loaded",
    "FluidModelPart.Support",
  ]);
  // inlet + noSlip both land in constraints; parts emits no process
  assert.equal(pp.processes.constraints_process_list.length, 2);
  assert.equal(pp.processes.constraints_process_list[0].Parameters.modulus, 2.0);
  assert.deepEqual(pp.processes.list_other_processes, []);
  const mats = JSON.parse(out.materials);
  assert.equal(mats.properties[0].Material.constitutive_law.name, "Newtonian3DLaw");
});

test("convection-diffusion: domain/processes sub-model-part lists + law-less materials", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(convectionDiffusion.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "temperature", smpPath: "Support", values: { value: 300 } },
  ];
  state.materials = [{ smpPath: "Parts/Solid", lawId: "thermal", values: {} }];
  const out = await generateCase(convectionDiffusion, model, state, "heat");
  const pp = JSON.parse(out.projectParameters);
  assert.deepEqual(pp.solver_settings.problem_domain_sub_model_part_list, [
    "ThermalModelPart.Parts.Solid",
  ]);
  assert.deepEqual(pp.solver_settings.processes_sub_model_part_list, [
    "ThermalModelPart.Support",
  ]);
  assert.equal(pp.processes.constraints_process_list[0].Parameters.variable_name, "TEMPERATURE");
  const mats = JSON.parse(out.materials);
  // Thermal materials carry variables only — no constitutive_law block.
  assert.equal(mats.properties[0].Material.constitutive_law, undefined);
  assert.equal(mats.properties[0].Material.Variables.CONDUCTIVITY, 0.6);
});

test("generateCase warns on unknown SubModelParts, conditions and missing parts/materials", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(structural.decl);
  state.assignments = [
    { conditionId: "displacement", smpPath: "Nope", values: {} },
    { conditionId: "unknownCond", smpPath: "Support", values: {} },
  ];
  const out = await generateCase(structural, model, state, "beam");
  assert.ok(out.warnings.some((w) => w.includes('"Nope" is not in the mesh')));
  assert.ok(out.warnings.some((w) => w.includes('Unknown condition "unknownCond"')));
  assert.ok(out.warnings.some((w) => w.includes("No SubModelPart assigned as Parts")));
  assert.ok(out.warnings.some((w) => w.includes("No materials assigned")));
});

test("a preset-filled fluid material reaches Kratos with μ = ρ·ν, derived once", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(fluid.decl);
  state.assignments = [{ conditionId: "parts", smpPath: "Parts/Solid", values: {} }];
  // The sidebar resolves the preset and stores the resolved numbers plus the
  // snapshot; the generator is handed exactly that, and only the values reach
  // the materials file.
  const resolved = resolvePresetValues(
    fluid.decl.materialLaws.find((l) => l.id === "newtonian_3d")!,
    BUILTIN_PRESETS[0]
  );
  state.materials = [
    {
      smpPath: "Parts/Solid",
      lawId: "newtonian_3d",
      values: resolved.values,
      preset: snapshotOf(BUILTIN_PRESETS[0], resolved.values),
    },
  ];
  const out = await generateCase(fluid, model, state, "cavity");
  const vars = JSON.parse(out.materials).properties[0].Material.Variables;
  assert.deepEqual(Object.keys(vars), ["DENSITY", "DYNAMIC_VISCOSITY"]);
  assert.equal(vars.DENSITY, 998.2);
  assert.equal(vars.DYNAMIC_VISCOSITY, 998.2 * 1.004e-6);
  // The snapshot is case state, never part of the materials document.
  assert.equal(out.materials.includes("water-liquid-20c"), false);
  assert.equal(out.materials.includes("IAPWS"), false);
});

test("a material problem refuses generation instead of writing a case that fails later", async () => {
  const model = parseMdpa(MDPA_3D);
  const zeroDensity = defaultCaseState(fluid.decl);
  zeroDensity.assignments = [{ conditionId: "parts", smpPath: "Parts/Solid", values: {} }];
  zeroDensity.materials = [{ smpPath: "Parts/Solid", lawId: "newtonian_3d", values: { DENSITY: 0 } }];
  await assert.rejects(
    generateCase(fluid, model, zeroDensity, "cavity"),
    /material problems[\s\S]*Density \[kg\/m³\] must be greater than zero/
  );

  const undeclaredLaw = defaultCaseState(fluid.decl);
  undeclaredLaw.materials = [{ smpPath: "Parts/Solid", lawId: "linear_elastic_3d", values: {} }];
  await assert.rejects(
    generateCase(fluid, model, undeclaredLaw, "cavity"),
    /material law "linear_elastic_3d" is not declared by problemtype "fluid"/
  );

  // A hand-edited case pairing a fluid preset with a structural law is refused
  // on the compatibility claim, not on the numbers.
  const mismatched = defaultCaseState(fluid.decl);
  mismatched.materials = [
    {
      smpPath: "Parts/Solid",
      lawId: "newtonian_3d",
      values: { DENSITY: 998.2, DYNAMIC_VISCOSITY: 1.002e-3 },
      preset: { ...snapshotOf(BUILTIN_PRESETS[0], {}), laws: ["linear_elastic_3d"] },
    },
  ];
  await assert.rejects(generateCase(fluid, model, mismatched, "cavity"), /not compatible with the law/);
});

test("a physically impossible Poisson ratio is a warning, not a refusal", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = structuralState();
  state.materials[0].values.POISSON_RATIO = 0.9;
  const out = await generateCase(structural, model, state, "beam");
  assert.ok(out.warnings.some((w) => w.includes("outside the physically admissible range")));
  assert.equal(JSON.parse(out.materials).properties[0].Material.Variables.POISSON_RATIO, 0.9);
});

test("potential flow: fluid-shaped solver without time stepping, no materials warning", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(potentialFlow.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "farField", smpPath: "Loaded", values: { machInfinity: 0.1 } },
  ];
  const out = await generateCase(potentialFlow, model, state, "wing");
  assert.deepEqual(out.warnings, []); // empty materials are fine here
  const pp = JSON.parse(out.projectParameters);
  assert.equal(
    pp.analysis_stage,
    "KratosMultiphysics.CompressiblePotentialFlowApplication.potential_flow_analysis"
  );
  assert.equal(pp.solver_settings.solver_type, "potential_flow");
  assert.equal(pp.solver_settings.formulation.element_type, "incompressible");
  assert.equal(pp.solver_settings.time_stepping, undefined);
  assert.equal(pp.solver_settings.volume_model_part_name, "FluidModelPart.Parts.Solid");
  const farField = pp.processes.constraints_process_list[0];
  assert.equal(farField.python_module, "apply_far_field_and_wake_process");
  assert.equal(farField.Parameters.mach_infinity, 0.1);
  assert.equal(farField.Parameters.speed_of_sound, 340);
  assert.deepEqual(JSON.parse(out.materials), { properties: [] });
});

test("potential flow 3D wake: define_wake injected into the far-field process, wing parts become skin", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(potentialFlow.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "farField", smpPath: "Loaded", values: { angleOfAttack: 0.1 } },
    { conditionId: "wakeUpper", smpPath: "Loaded", values: {} },
    { conditionId: "wakeLower", smpPath: "Support", values: {} },
    { conditionId: "wake3d", smpPath: "Support", values: { shedLength: 7, shedElementSize: 0.5, wakeOffset: 0.002 } },
  ];
  const out = await generateCase(potentialFlow, model, state, "wing");
  const pp = JSON.parse(out.projectParameters);
  const farField = pp.processes.constraints_process_list[0];
  assert.equal(farField.Parameters.define_wake, true);
  assert.equal(
    farField.Parameters.wake_type,
    "Operations.KratosMultiphysics.CompressiblePotentialFlowApplication.Define3DWakeOperation"
  );
  const wp = farField.Parameters.wake_parameters;
  assert.equal(wp.body_model_part_name, "FluidModelPart.Parts.Solid");
  assert.equal(wp.trailing_edge_model_part_name, "FluidModelPart.Support");
  assert.equal(wp.upper_surface_model_part_name, "FluidModelPart.Loaded");
  assert.equal(wp.lower_surface_model_part_name, "FluidModelPart.Support");
  assert.equal(wp.root_points_model_part_name, undefined);
  assert.deepEqual(wp.wake_translation_direction, [0, 0, -0.002]);
  assert.equal(wp.shed_wake_length, 7);
  assert.equal(wp.shed_wake_element_size, 0.5);
  assert.equal(wp.shed_wake_grow_factor, 1.05);
  // Every non-domain assignment is a skin part (the wing needs wall conditions).
  // Mark-only conditions emit no process entries (noProcess), never {} dicts.
  assert.deepEqual(pp.processes.list_other_processes, []);
  assert.ok(pp.solver_settings.skin_parts.includes("FluidModelPart.Loaded"));
  assert.ok(pp.solver_settings.skin_parts.includes("FluidModelPart.Support"));
  // Without a far field there is no process to carry the wake operation.
  const orphan = defaultCaseState(potentialFlow.decl);
  orphan.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "wake3d", smpPath: "Support", values: {} },
  ];
  await assert.rejects(() => generateCase(potentialFlow, model, orphan, "wing"), /Far field/);
});

test("shallow water: custom process lists + Manning materials + gravity", async () => {
  const model = parseMdpa(MDPA_3D); // 3D mesh → clamped to 2 with a warning
  const state = defaultCaseState(shallowWater.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "imposedFreeSurface", smpPath: "Support", values: { value: 2.5 } },
    { conditionId: "initialWaterLevel", smpPath: "Parts/Solid", values: { value: 1.5 } },
    { conditionId: "topography", smpPath: "Parts/Solid", values: { value: "0.05*x" } },
  ];
  state.materials = [{ smpPath: "Parts/Solid", lawId: "manning", values: {} }];
  const out = await generateCase(shallowWater, model, state, "lake");
  const pp = JSON.parse(out.projectParameters);
  assert.equal(pp.solver_settings.solver_type, "stabilized_shallow_water_solver");
  assert.equal(pp.solver_settings.gravity, 9.81);
  assert.equal(pp.solver_settings.domain_size, 2);
  // The three standard lists exist alongside the app's custom lists.
  assert.deepEqual(pp.processes.constraints_process_list, []);
  assert.equal(pp.processes.boundary_conditions_process_list.length, 1);
  assert.equal(
    pp.processes.boundary_conditions_process_list[0].Parameters.variable_name,
    "HEIGHT"
  );
  assert.equal(
    pp.processes.initial_conditions_process_list[0].python_module,
    "set_initial_water_level_process"
  );
  assert.equal(pp.processes.topography_process_list[0].Parameters.value, "0.05*x");
  const mats = JSON.parse(out.materials);
  assert.equal(mats.properties[0].Material.Variables.MANNING, 0.01);
  assert.equal(mats.properties[0].Material.constitutive_law, undefined);
  assert.ok(out.warnings.some((w) => w.includes("does not support domain size 3")));
});

test("subModelPartPaths flattens the tree depth-first", () => {
  const model = parseMdpa(MDPA_3D);
  assert.deepEqual(subModelPartPaths(model.subModelParts), [
    "Parts",
    "Parts/Solid",
    "Support",
    "Loaded",
  ]);
});

test("resolveDomainSize falls back with a warning when the mesh size is unsupported", () => {
  const model = parseMdpa(MDPA_3D); // 3D
  const warnings: string[] = [];
  assert.equal(resolveDomainSize(structural, model, warnings), 3);
  assert.deepEqual(warnings, []);
  const only2d = { ...structural, decl: { ...structural.decl, domainSizes: [2 as const] } };
  assert.equal(resolveDomainSize(only2d, model, warnings), 2);
  assert.equal(warnings.length, 1);
});

test('fluid axis selections become numeric Kratos direction vectors', async () => {
  for (const [direction, expected] of [['x', [1, 0, 0]], ['y', [0, 1, 0]], ['z', [0, 0, 1]], ['automatic_inwards_normal', 'automatic_inwards_normal']] as const) {
    const state = defaultCaseState(fluid.decl);
    state.assignments = [{ conditionId: 'inlet', smpPath: 'Support', values: { direction } }];
    const out = await generateCase(fluid, parseMdpa(MDPA_3D), state, 'channel');
    assert.deepEqual(JSON.parse(out.projectParameters).processes.constraints_process_list[0].Parameters.direction, expected);
  }
});

test('stationary thermal analysis selects a Laplacian element without transient storage', async () => {
  const state = defaultCaseState(convectionDiffusion.decl);
  state.values.problem.solverType = 'stationary';
  const out = await generateCase(convectionDiffusion, parseMdpa(MDPA_3D), state, 'heat');
  assert.deepEqual(JSON.parse(out.projectParameters).solver_settings.element_replace_settings,
    { element_name: 'LaplacianElement', condition_name: 'ThermalFace' });
});

test("fluid: adaptive time stepping emits the CFL keys, fixed is unchanged", async () => {
  const model = parseMdpa(MDPA_3D);
  const fixed = defaultCaseState(fluid.decl);
  const a = JSON.parse((await generateCase(fluid, model, fixed, "cavity")).projectParameters);
  assert.deepEqual(a.solver_settings.time_stepping, { automatic_time_step: false, time_step: 0.01 });
  const adaptive = defaultCaseState(fluid.decl);
  adaptive.values.problem.timeStepMode = "adaptive";
  adaptive.values.problem.courantTarget = 0.8;
  const b = JSON.parse((await generateCase(fluid, model, adaptive, "cavity")).projectParameters);
  assert.equal(b.solver_settings.time_stepping.automatic_time_step, true);
  assert.equal(b.solver_settings.time_stepping.CFL_number, 0.8);
  assert.equal(b.solver_settings.time_stepping.minimum_delta_time, 1e-4);
  assert.equal(b.solver_settings.time_stepping.maximum_delta_time, 0.1);
});

test("fluid: bad adaptive values are refused by generate", async () => {
  const model = parseMdpa(MDPA_3D);
  const bad = defaultCaseState(fluid.decl);
  bad.values.problem.timeStepMode = "adaptive";
  bad.values.problem.minDeltaTime = 0.5;
  bad.values.problem.maxDeltaTime = 1e-4;
  await assert.rejects(() => generateCase(fluid, model, bad, "cavity"), /Min\. time step exceeds Max/);
  const warn = defaultCaseState(fluid.decl);
  warn.values.problem.timeStepMode = "adaptive";
  warn.values.problem.timeStep = 5;
  const out = await generateCase(fluid, model, warn, "cavity");
  assert.ok(out.warnings.some((w) => /outside/.test(w)));
});

// --- GiDInterface alignment: structural -----------------------------------------------

test("structural dynamic: newmark scheme and Rayleigh damping reach solver_settings", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = structuralState();
  Object.assign(state.values.problem, { solverType: "dynamic", schemeType: "newmark", rayleighAlpha: 0.1, rayleighBeta: 0.002 });
  const ss = JSON.parse((await generateCase(structural, model, state, "beam")).projectParameters).solver_settings;
  assert.equal(ss.scheme_type, "newmark");
  assert.equal(ss.rayleigh_alpha, 0.1);
  assert.equal(ss.rayleigh_beta, 0.002);
  assert.equal(ss.time_integration_method, "implicit");
});

test("structural non-linear: only the chosen criterion's tolerances are written", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = structuralState();
  Object.assign(state.values.problem, {
    analysisType: "non_linear",
    convergenceCriterion: "displacement_criterion",
    displacementRelTol: 1e-5,
    maxIteration: 25,
    lineSearch: true,
    useOldStiffness: true,
  });
  const ss = JSON.parse((await generateCase(structural, model, state, "beam")).projectParameters).solver_settings;
  assert.equal(ss.analysis_type, "non_linear");
  assert.equal(ss.convergence_criterion, "displacement_criterion");
  assert.equal(ss.displacement_relative_tolerance, 1e-5);
  assert.equal(ss.displacement_absolute_tolerance, 1e-9);
  assert.equal(ss.residual_relative_tolerance, undefined);
  assert.equal(ss.max_iteration, 25);
  assert.equal(ss.line_search, true);
  assert.equal(ss.use_old_stiffness_in_first_iteration, true);

  state.values.problem.convergenceCriterion = "and_criterion";
  const both = JSON.parse((await generateCase(structural, model, state, "beam")).projectParameters).solver_settings;
  assert.equal(both.residual_relative_tolerance, 1e-4);
  assert.equal(both.displacement_relative_tolerance, 1e-5);
});

test("structural linear: no nonlinear keys, and a chosen linear solver is written", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = structuralState();
  const plain = JSON.parse((await generateCase(structural, model, state, "beam")).projectParameters).solver_settings;
  for (const key of ["convergence_criterion", "max_iteration", "line_search", "linear_solver_settings", "strain_dofs"]) {
    assert.equal(plain[key], undefined, key);
  }
  Object.assign(state.values.problem, { linearSolver: "cg", linearTolerance: 1e-9, preconditioner: "ilu0" });
  const cg = JSON.parse((await generateCase(structural, model, state, "beam")).projectParameters).solver_settings;
  assert.deepEqual(cg.linear_solver_settings, {
    solver_type: "cg",
    max_iteration: 200,
    tolerance: 1e-9,
    preconditioner_type: "ilu0",
    scaling: false,
  });
  state.values.problem.linearSolver = "LinearSolversApplication.sparse_lu";
  const lu = JSON.parse((await generateCase(structural, model, state, "beam")).projectParameters).solver_settings;
  assert.deepEqual(lu.linear_solver_settings, { solver_type: "LinearSolversApplication.sparse_lu" });
});

test("structural eigenvalue: eigensolver settings, no regular output, a GiD post-process", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = structuralState();
  Object.assign(state.values.problem, { solverType: "eigen_value", eigenCount: 8 });
  const pp = JSON.parse((await generateCase(structural, model, state, "beam")).projectParameters);
  assert.equal(pp.solver_settings.solver_type, "eigen_value");
  assert.equal(pp.solver_settings.analysis_type, undefined);
  assert.equal(pp.solver_settings.eigensolver_settings.number_of_eigenvalues, 8);
  assert.equal(pp.solver_settings.eigensolver_settings.solver_type, "eigen_eigensystem");
  assert.deepEqual(pp.solver_settings.builder_and_solver_settings, { use_block_builder: false });
  assert.equal(pp.output_processes, undefined);
  assert.equal(pp.processes.list_other_processes[0].process_name, "PostProcessEigenvaluesProcess");
  assert.equal(pp.processes.list_other_processes[0].Parameters.file_format, "gid");
});

test("structural formulations switch the DOF flags and the expected block names", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = structuralState();
  const settings = async (elementBase: string, lawId = "linear_elastic_3d") => {
    state.values.problem.elementBase = elementBase;
    state.materials = [{ smpPath: "Parts/Solid", lawId, values: { YOUNG_MODULUS: 2.0e11 } }];
    return JSON.parse((await generateCase(structural, model, state, "beam")).projectParameters).solver_settings;
  };
  assert.equal((await settings("CSDSG3ThickShellLinearElement", "shell")).rotation_dofs, true);
  assert.equal((await settings("SmallDisplacementMixedStrainElement")).strain_dofs, true);
  assert.equal((await settings("SmallDisplacementMixedVolumetricStrainElement")).volumetric_strain_dofs, true);
  assert.equal((await settings("TotalLagrangianElement")).rotation_dofs, false);
});

test("structural conditions: nodal vector conditions broadcast Fixed; initial ones use the Initial interval", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = structuralState();
  state.assignments.push(
    { conditionId: "rotation", smpPath: "Support", values: { value: [0, 0, 0.1], constrained: true } },
    { conditionId: "initialVelocity", smpPath: "Loaded", values: { value: [1, 0, 0], constrained: false } },
    { conditionId: "lineLoad", smpPath: "Support", values: { modulus: 5, direction: [0, 1, 0] } }
  );
  const pp = JSON.parse((await generateCase(structural, model, state, "beam")).projectParameters);
  const constraints = pp.processes.constraints_process_list;
  const rot = constraints.find((p: { Parameters: { variable_name: string } }) => p.Parameters.variable_name === "ROTATION");
  assert.deepEqual(rot.Parameters.constrained, [true, true, true]);
  assert.deepEqual(rot.Parameters.value, [0, 0, 0.1]);
  assert.equal(rot.Parameters.model_part_name, "Structure.Support");
  const vel = constraints.find((p: { Parameters: { variable_name: string } }) => p.Parameters.variable_name === "VELOCITY");
  assert.deepEqual(vel.Parameters.constrained, [false, false, false]);
  assert.deepEqual(vel.Parameters.interval, [0, 0]);
  const load = pp.processes.loads_process_list.find((p: { Parameters: { variable_name: string } }) => p.Parameters.variable_name === "LINE_LOAD");
  assert.equal(load.process_name, "AssignVectorByDirectionToConditionProcess");
  assert.equal(load.Parameters.modulus, 5);
});

// --- GiDInterface alignment: fluid -----------------------------------------------------

function fluidState(): CaseState {
  const state = defaultCaseState(fluid.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "inlet", smpPath: "Loaded", values: { modulus: 2 } },
    { conditionId: "noSlip", smpPath: "Support", values: {} },
  ];
  state.materials = [{ smpPath: "Parts/Solid", lawId: "newtonian_3d", values: {} }];
  return state;
}

test("fluid monolithic: QSVMS formulation, Bossak scheme by default and the orthogonal-subscales switch only for the VMS family", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = fluidState();
  const ss = async () => JSON.parse((await generateCase(fluid, model, state, "flow")).projectParameters).solver_settings;
  let s = await ss();
  assert.equal(s.solver_type, "Monolithic");
  // Bossak is the default: BDF2 with a classic (non-time-integrated) element
  // segfaults stock Kratos (its BDF2 scheme reads BDF coefficients the solver
  // only computes for time-integrated elements), so the default must not emit it.
  assert.equal(s.time_scheme, "bossak");
  assert.deepEqual(s.formulation, { element_type: "qsvms", use_orthogonal_subscales: false, dynamic_tau: 1 });
  Object.assign(state.values.problem, { elementType: "fic", timeScheme: "bdf2", oss: true });
  s = await ss();
  assert.equal(s.time_scheme, "bdf2");
  assert.deepEqual(s.formulation, { element_type: "fic", dynamic_tau: 1 });
  Object.assign(state.values.problem, { elementType: "dvms" });
  assert.equal((await ss()).formulation.use_orthogonal_subscales, true);
});

test("fluid fractional step: strategy parameters replace the monolithic ones", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = fluidState();
  Object.assign(state.values.problem, {
    strategy: "fractional_step",
    predictorCorrector: true,
    pressureTolerance: 1e-4,
    linearSolver: "bicgstab",
  });
  const s = JSON.parse((await generateCase(fluid, model, state, "flow")).projectParameters).solver_settings;
  assert.equal(s.solver_type, "FractionalStep");
  assert.equal(s.formulation, undefined);
  assert.equal(s.time_scheme, undefined);
  assert.equal(s.maximum_iterations, undefined);
  assert.equal(s.predictor_corrector, true);
  assert.equal(s.pressure_tolerance, 1e-4);
  assert.equal(s.maximum_pressure_iterations, 4);
  assert.equal(s.velocity_tolerance, 1e-3);
  assert.equal(s.velocity_linear_solver_settings.solver_type, "bicgstab");
  assert.equal(s.pressure_linear_solver_settings.solver_type, "bicgstab");
});

test("fluid conditions: wall law nests its model settings, custom constraints are no-skin, gravity is a process", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = fluidState();
  state.assignments.push(
    { conditionId: "wallLaw", smpPath: "Support", values: { wallModel: "linear_log", yWall: 0.02 } },
    { conditionId: "velocityConstraints", smpPath: "Loaded", values: { value: [1, 0, 0], constrained: true } },
    { conditionId: "outlet", smpPath: "Loaded", values: { value: 5, hydrostatic: true, hTop: 2 } }
  );
  state.values.problem.gravityValue = 9.81;
  const pp = JSON.parse((await generateCase(fluid, model, state, "flow")).projectParameters);
  const constraints: { process_name?: string; Parameters: Record<string, unknown> }[] = pp.processes.constraints_process_list;
  const wall = constraints.find((p) => p.process_name === "ApplyWallLawProcess")!;
  assert.deepEqual(wall.Parameters.wall_model_settings, { y_wall: 0.02 });
  assert.equal(wall.Parameters.wall_model_name, "linear_log");
  const velocity = constraints.find((p) => p.Parameters.variable_name === "VELOCITY" && Array.isArray(p.Parameters.constrained))!;
  assert.deepEqual(velocity.Parameters.constrained, [true, true, true]);
  const outlet = constraints.find((p) => p.Parameters.hydrostatic_outlet !== undefined)!;
  assert.equal(outlet.Parameters.hydrostatic_outlet, true);
  assert.equal(outlet.Parameters.h_top, 2);
  assert.deepEqual(pp.solver_settings.no_skin_parts, ["FluidModelPart.Loaded"]);
  assert.ok(pp.solver_settings.skin_parts.includes("FluidModelPart.Support"));
  assert.equal(pp.processes.gravity[0].Parameters.variable_name, "BODY_FORCE");
  assert.equal(pp.processes.gravity[0].Parameters.modulus, 9.81);
  assert.equal(pp.processes.gravity[0].Parameters.model_part_name, "FluidModelPart.Parts.Solid");
});

test("fluid: no gravity process unless a gravity value is given", async () => {
  const model = parseMdpa(MDPA_3D);
  const pp = JSON.parse((await generateCase(fluid, model, fluidState(), "flow")).projectParameters);
  assert.equal(pp.processes.gravity, undefined);
});

// --- GiDInterface alignment: thermal, potential flow, shallow water -----------------------

test("thermal non-linear: criterion tolerances, linear solver and the thermal-face process", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(convectionDiffusion.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "initialTemperature", smpPath: "Parts/Solid", values: { value: 300 } },
    { conditionId: "thermalFace", smpPath: "Loaded", values: { ambientTemperature: 290, addRadiation: true, emissivity: 0.8 } },
  ];
  state.materials = [{ smpPath: "Parts/Solid", lawId: "thermal", values: {} }];
  Object.assign(state.values.problem, { analysisType: "non_linear", convergenceCriterion: "displacement_criterion", linearSolver: "cg" });
  const pp = JSON.parse((await generateCase(convectionDiffusion, model, state, "heat")).projectParameters);
  const ss = pp.solver_settings;
  assert.equal(ss.analysis_type, "non_linear");
  assert.equal(ss.solution_relative_tolerance, 1e-5);
  assert.equal(ss.residual_relative_tolerance, undefined);
  assert.equal(ss.max_iteration, 10);
  assert.equal(ss.linear_solver_settings.solver_type, "cg");
  const face = pp.processes.constraints_process_list.find((p: { process_name: string }) => p.process_name === "ApplyThermalFaceProcess");
  assert.equal(face.kratos_module, "KratosMultiphysics.ConvectionDiffusionApplication");
  assert.equal(face.Parameters.ambient_temperature, 290);
  assert.equal(face.Parameters.add_ambient_radiation, true);
  assert.equal(face.Parameters.emissivity, 0.8);
  const initial = pp.processes.initial_conditions_process_list[0];
  assert.equal(initial.Parameters.variable_name, "TEMPERATURE");
  assert.deepEqual(initial.Parameters.interval, [0, 0]);
});

test("potential flow: chosen linear solver reaches the solver settings", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(potentialFlow.decl);
  state.assignments = [{ conditionId: "parts", smpPath: "Parts/Solid", values: {} }];
  state.values.problem.linearSolver = "LinearSolversApplication.sparse_lu";
  const ss = JSON.parse((await generateCase(potentialFlow, model, state, "wing")).projectParameters).solver_settings;
  assert.deepEqual(ss.linear_solver_settings, { solver_type: "LinearSolversApplication.sparse_lu" });
});

test("shallow water: the three solvers write only the parameters GiD gives each", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(shallowWater.decl);
  state.assignments = [{ conditionId: "parts", smpPath: "Parts/Solid", values: {} }];
  const ss = async () => JSON.parse((await generateCase(shallowWater, model, state, "lake")).projectParameters).solver_settings;
  let s = await ss();
  assert.equal(s.solver_type, "stabilized_shallow_water_solver");
  assert.equal(s.shock_capturing_type, "residual_viscosity");
  assert.equal(s.shock_capturing_factor, 0.5);
  assert.equal(s.stabilization_factor, 0.01);
  assert.equal(s.time_integration_order, 2);
  assert.deepEqual(s.time_stepping, { automatic_time_step: false, time_step: 0.01 });

  Object.assign(state.values.problem, { solver: "boussinesq_solver", scheme: "Adams-Moulton", timeIntegrationOrder: 4, adaptiveStep: true });
  s = await ss();
  assert.equal(s.solver_type, "boussinesq_solver");
  assert.equal(s.shock_capturing_type, undefined);
  assert.equal(s.shock_capturing_factor, 0.5);
  assert.equal(s.time_integration_order, 4);
  assert.deepEqual(s.time_stepping, { automatic_time_step: true, courant_number: 1, maximum_delta_time: 1, minimum_delta_time: 1e-4 });

  Object.assign(state.values.problem, { solver: "wave_solver", scheme: "cn" });
  s = await ss();
  assert.equal(s.shock_capturing_factor, undefined);
  assert.equal(s.time_integration_order, undefined);
});

test("shallow water: initial perturbation and minimum-height level reach their processes", async () => {
  const model = parseMdpa(MDPA_3D);
  const state = defaultCaseState(shallowWater.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "initialWaterLevel", smpPath: "Parts/Solid", values: { value: 2, setMinimumHeight: true } },
    { conditionId: "initialPerturbation", smpPath: "Parts/Solid", values: { maximumPerturbation: 0.3, sourceCoordinates: [1, 2, 0] } },
  ];
  const pp = JSON.parse((await generateCase(shallowWater, model, state, "lake")).projectParameters);
  const [level, bump] = pp.processes.initial_conditions_process_list;
  assert.equal(level.Parameters.set_minimum_height, true);
  assert.equal(level.Parameters.minimum_height_value, 1e-3);
  assert.equal(bump.process_name, "SetInitialPerturbationProcess");
  assert.equal(bump.Parameters.source_type, "coordinates");
  assert.deepEqual(bump.Parameters.source_coordinates, [1, 2, 0]);
});

test("a condition switched off is left out, and switching it on again restores the same case", async () => {
  const model = parseMdpa(MDPA_3D);
  const on = await generateCase(structural, model, structuralState(), "beam");
  const state = structuralState();
  state.assignments[2].enabled = false;
  const off = await generateCase(structural, model, state, "beam");
  assert.equal(JSON.parse(off.projectParameters).processes.loads_process_list.length, 0);
  assert.deepEqual(off.warnings, ["Switched off and left out of the case: selfWeight on Parts/Solid."]);
  delete state.assignments[2].enabled;
  assert.deepEqual(await generateCase(structural, model, state, "beam"), on);
  state.assignments[1].enabled = false;
  const read = parseCaseJson(serializeCase(state));
  assert.deepEqual(read.state?.assignments.map((a) => a.enabled), [undefined, false, undefined]);
});

test("each shell element is offered only the laws that solve with it", () => {
  const offered = (elementBase: string) =>
    structural.decl.materialLaws.filter((l) => l.when && isFieldVisible({ visibleWhen: l.when }, { elementBase })).map((l) => l.id);
  const thin = ["linear_elastic_plane_stress", "thermal_plane_stress", "kirchhoff_plane_stress", "plasticity_iso_plane_stress", "plasticity_finite_iso_plane_stress", "plasticity_finite_kin_plane_stress"];
  for (const e of ["ShellThinElement", "ShellThinElementCorotational", "ShellThickElementCorotational"]) assert.deepEqual(offered(e).sort(), [...thin].sort(), e);
  for (const e of ["MITCThickShellElement", "MITCThickShellCorotationalElement", "CSDSG3ThickShellLinearElement", "CSDSG3ThickShellCorotationalElement"]) assert.deepEqual(offered(e).sort(), ["laminate", "shell"], e);
});
