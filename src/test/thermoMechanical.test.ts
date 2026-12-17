import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { structural } from "../problemtype/builtins/structural";
import { thermoMechanical } from "../problemtype/builtins/thermoMechanical";
import { defaultCaseState } from "../problemtype/api";
import { generateCase as genCase, buildGenContext, domainProblems } from "../problemtype/generate";
import { planCaseMesh } from "../problemtype/caseMesh";
import { resolveFieldSources } from "../problemtype/fieldSourceResolve";
import { hasTemperatureInput, structuralMainKratosPy } from "../problemtype/mainKratosTemplate";
import type { CaseState } from "../problemtype/types";

const SQUARE3D = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 1 0 1
7 1 1 1
8 0 1 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 5
2 0 2 3 4 6
3 0 3 4 6 7
4 0 3 5 4 8
5 0 2 5 6 3
End Elements
Begin SubModelPart Parts
  Begin SubModelPartNodes
  1
  2
  3
  4
  5
  6
  7
  8
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  3
  4
  5
  End SubModelPartElements
End SubModelPart
`;
const model = parseMdpa(SQUARE3D) as unknown as import("../parser/types").MdpaModel;

function thermalState(): CaseState {
  const s = defaultCaseState(structural.decl);
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "temperature", smpPath: "Parts", values: { value: 350, constrained: false } },
  ];
  s.materials = [{ smpPath: "Parts", lawId: "thermal_elastic_3d", values: {} }];
  return s;
}

test("constant temperature: materials carry the thermal keys, driver declares TEMPERATURE", async () => {
  const s = thermalState();
  const out = await genCase(structural as never, model, s, "case");
  const mats = JSON.parse(out.materials) as { properties: { Material: { Variables: Record<string, unknown>; constitutive_law: { name: string } } }[] };
  const m = mats.properties[0].Material;
  assert.equal(m.constitutive_law.name, "ThermalElasticIsotropic3D");
  assert.equal(m.Variables.THERMAL_EXPANSION_COEFFICIENT, 0.000012);
  assert.equal(m.Variables.REFERENCE_TEMPERATURE, 293.15);
  assert.match(out.mainScript, /AddNodalSolutionStepVariable\(KratosMultiphysics\.TEMPERATURE\)/);
  const doc = JSON.parse(out.projectParameters) as { processes: { constraints_process_list: { Parameters: { variable_name: string; value: number } }[] } };
  const proc = doc.processes.constraints_process_list.find((p) => p.Parameters.variable_name === "TEMPERATURE")!;
  assert.equal(proc.Parameters.value, 350);
});

test("without a temperature input the driver is byte-identical to the base", async () => {
  assert.equal(hasTemperatureInput({ assignments: [], materials: [] }), false);
  assert.equal(
    structuralMainKratosPy({ assignments: [], materials: [{ lawId: "linear_elastic_3d" }] }),
    structuralMainKratosPy({ assignments: [], materials: [] })
  );
  const s = defaultCaseState(structural.decl);
  s.assignments = [{ conditionId: "parts", smpPath: "Parts", values: {} }];
  s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: {} }];
  const out = await genCase(structural as never, model, s, "case");
  assert.doesNotMatch(out.mainScript, /KratosMultiphysics\.TEMPERATURE/);
});

test("thermal law without a Temperature assignment refuses by name", async () => {
  const s = thermalState();
  s.assignments = s.assignments.filter((a) => a.conditionId !== "temperature");
  await assert.rejects(() => genCase(structural as never, model, s, "case"), /assign a "Temperature" condition first/);
});

test("a negative expansion coefficient refuses by name", async () => {
  const s = thermalState();
  s.materials[0].values.THERMAL_EXPANSION_COEFFICIENT = -1e-5 as never;
  await assert.rejects(() => genCase(structural as never, model, s, "case"), /is negative/);
});

test("thermal law under an eigenvalue analysis refuses by name", async () => {
  const s = thermalState();
  (s.values.problem as Record<string, unknown>).solverType = "eigen_value";
  await assert.rejects(() => genCase(structural as never, model, s, "case"), /eigenvalue/);
});

test("field-source temperature lands as TEMPERATURE NodalData; the Assign is omitted", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "thermo-fs-"));
  try {
    const srcText = SQUARE3D + `Begin NodalData TEMPERATURE
1 0 300
2 0 310
3 0 320
4 0 330
5 0 340
6 0 350
7 0 360
8 0 370
End NodalData
`;
    fs.writeFileSync(path.join(dir, "thermal.mdpa"), srcText);
    const s = thermalState();
    (s.assignments[1].values as Record<string, never>).value = { fieldSource: { file: "thermal.mdpa", field: "TEMPERATURE", match: "same" } } as never;
    const resolved = await resolveFieldSources(dir, model, s, structural.decl);
    const t = resolved.model.fields.find((f) => f.kind === "Nodal" && f.variable === "TEMPERATURE")!;
    assert.deepEqual([...t.values], [300, 310, 320, 330, 340, 350, 360, 370]);
    const out = await genCase(structural as never, resolved.model, s, "case");
    const doc = JSON.parse(out.projectParameters) as { processes: { constraints_process_list: { Parameters: { variable_name: string } }[] } };
    assert.equal(doc.processes.constraints_process_list.some((p) => p.Parameters.variable_name === "TEMPERATURE"), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- Two-way half (roadmap item 68): the ThermoMechanicallyCoupled built-in ---

function twoWayState(): CaseState {
  const s = defaultCaseState(thermoMechanical.decl);
  s.assignments = [
    { conditionId: "s_parts", smpPath: "Parts", values: {} },
    { conditionId: "s_displacement", smpPath: "Parts", values: {} },
    { conditionId: "t_parts", smpPath: "Parts", values: {} },
    { conditionId: "t_temperature", smpPath: "Parts", values: { value: 350 } },
  ];
  s.materials = [
    { smpPath: "Parts", lawId: "s_thermal_elastic_3d", values: {} },
    { smpPath: "Parts", lawId: "t_thermal", values: { CONDUCTIVITY: 50 } },
  ];
  return s;
}

test("two-way: one shared mesh, nested ThermoMechanicallyCoupled settings, two materials files", async () => {
  const s = twoWayState();
  assert.deepEqual(domainProblems(thermoMechanical.decl, s.assignments), []);
  const out = await genCase(thermoMechanical as never, model, s, "bar");
  const pp = JSON.parse(out.projectParameters);
  assert.equal(pp.analysis_stage, "KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis");
  const ss = pp.solver_settings;
  assert.equal(ss.solver_type, "ThermoMechanicallyCoupled");
  assert.equal(ss.domain_size, 3);
  const struct = ss.structural_solver_settings;
  const thermal = ss.thermal_solver_settings;
  assert.equal(struct.solver_type, "Static");
  assert.equal(struct.model_part_name, "Structure");
  assert.equal(thermal.model_part_name, "ThermalModelPart");
  // Both solvers import the SAME stem (no per-domain slices, no modelers).
  assert.equal(struct.model_import_settings.input_filename, "bar");
  assert.equal(thermal.model_import_settings.input_filename, "bar");
  assert.equal(struct.material_import_settings.materials_filename, "StructuralMaterials.json");
  assert.equal(thermal.material_import_settings.materials_filename, "ConvectionDiffusionMaterials.json");
  // The upstream test shape: stationary non-linear thermal, its domain/process
  // lists rooted at the thermal part, and no element_replace_settings.
  assert.equal(thermal.solver_type, "stationary");
  assert.equal(thermal.analysis_type, "non_linear");
  assert.deepEqual(thermal.problem_domain_sub_model_part_list, ["ThermalModelPart.Parts"]);
  assert.deepEqual(thermal.processes_sub_model_part_list, ["ThermalModelPart.Parts"]);
  assert.equal(thermal.element_replace_settings, undefined);
  assert.deepEqual(struct.time_stepping, thermal.time_stepping);
  assert.equal(pp.modelers, undefined);
  // Processes land in the standard lists, rooted at their own model part.
  const byVariable = (list: string, variable: string) =>
    (pp.processes[list] as { Parameters: { variable_name: string; model_part_name: string; value?: unknown } }[]).find((p) => p.Parameters.variable_name === variable)!;
  assert.equal(byVariable("constraints_process_list", "DISPLACEMENT").Parameters.model_part_name, "Structure.Parts");
  const temp = byVariable("constraints_process_list", "TEMPERATURE");
  assert.equal(temp.Parameters.model_part_name, "ThermalModelPart.Parts");
  assert.equal(temp.Parameters.value, 350);
  // Output: the standard vtk process on Structure, TEMPERATURE merged onto it.
  assert.equal(pp.output_processes.vtk_output.length, 1);
  assert.equal(pp.output_processes.vtk_output[0].Parameters.model_part_name, "Structure");
  assert.ok(pp.output_processes.vtk_output[0].Parameters.nodal_solution_step_data_variables.includes("TEMPERATURE"));
  assert.ok(pp.output_processes.vtk_output[0].Parameters.nodal_solution_step_data_variables.includes("DISPLACEMENT"));
  // Two materials files: thermal structural law on Structure, variables-only thermal row.
  const mats = JSON.parse(out.materials) as { properties: { model_part_name: string; Material: { constitutive_law: { name: string } } }[] };
  assert.equal(out.materialsFileName, "StructuralMaterials.json");
  assert.equal(mats.properties[0].model_part_name, "Structure.Parts");
  assert.equal(mats.properties[0].Material.constitutive_law.name, "ThermalElasticIsotropic3D");
  const thermalFile = out.extraFiles.find((f) => f.name === "ConvectionDiffusionMaterials.json")!;
  const thermalMats = JSON.parse(thermalFile.content) as { properties: { model_part_name: string; Material: { Variables: Record<string, unknown>; constitutive_law?: unknown } }[] };
  assert.equal(thermalMats.properties[0].model_part_name, "ThermalModelPart.Parts");
  assert.equal(thermalMats.properties[0].Material.Variables.CONDUCTIVITY, 50);
  assert.equal(thermalMats.properties[0].Material.constitutive_law, undefined);
  for (const app of ["StructuralMechanicsApplication", "ConvectionDiffusionApplication", "ConstitutiveLawsApplication"]) {
    assert.ok(out.applications?.includes(app), app);
  }
  // The one-way structural Temperature condition is not offered here.
  assert.equal(thermoMechanical.decl.conditions.some((c) => c.id === "s_temperature"), false);
});

test("two-way: the mesh plan writes one adapted case mesh, never domain slices", () => {
  const s = twoWayState();
  const plan = planCaseMesh(thermoMechanical, model, s, "bar", true);
  assert.deepEqual(plan.domainMeshes, []);
  assert.equal(plan.shouldWriteMesh, true);
  assert.equal(plan.caseStem, "bar_case");
  assert.deepEqual(plan.caseModel.blocks.map((b) => b.name), ["SmallDisplacementElement3D4N"]);
  const ctx = buildGenContext(thermoMechanical, model, s, plan.caseStem, []);
  assert.equal(ctx.domains!.structure.mdpaStem, "bar_case");
  assert.equal(ctx.domains!.thermal.mdpaStem, "bar_case");
});

test("two-way: a non-thermal structural law refuses by name", async () => {
  const s = twoWayState();
  s.materials[0] = { smpPath: "Parts", lawId: "s_linear_elastic_3d", values: {} };
  await assert.rejects(() => genCase(thermoMechanical as never, model, s, "bar"), /Thermal constitutive law/);
});

test("two-way: a non-positive thermal property refuses by name", async () => {
  const s = twoWayState();
  s.materials[1].values.CONDUCTIVITY = 0 as never;
  await assert.rejects(() => genCase(thermoMechanical as never, model, s, "bar"), /CONDUCTIVITY 0 is not positive/);
});

test("two-way: an eigenvalue structural analysis refuses by name", async () => {
  const s = twoWayState();
  (s.values.structure as Record<string, unknown>).s_solverType = "eigen_value";
  await assert.rejects(() => genCase(thermoMechanical as never, model, s, "bar"), /eigenvalue/);
});

test("two-way: a negative expansion coefficient refuses by name", async () => {
  const s = twoWayState();
  s.materials[0].values.THERMAL_EXPANSION_COEFFICIENT = -1e-5 as never;
  await assert.rejects(() => genCase(thermoMechanical as never, model, s, "bar"), /is negative/);
});

test("two-way: a missing thermal computing part refuses by name", async () => {
  const s = twoWayState();
  s.assignments = s.assignments.filter((a) => a.conditionId !== "t_parts");
  assert.match(domainProblems(thermoMechanical.decl, s.assignments).join("|"), /Domain "Thermal"/);
  await assert.rejects(() => genCase(thermoMechanical as never, model, s, "bar"), /Domain "Thermal"/);
});

test("two-way: a field-source initial temperature resolves onto the shared case mesh", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "thermo-two-way-fs-"));
  try {
    const srcText = SQUARE3D + `Begin NodalData TEMPERATURE
1 0 300
2 0 310
3 0 320
4 0 330
5 0 340
6 0 350
7 0 360
8 0 370
End NodalData
`;
    fs.writeFileSync(path.join(dir, "thermal.mdpa"), srcText);
    const s = twoWayState();
    s.assignments = s.assignments.filter((a) => a.conditionId !== "t_temperature");
    s.assignments.push({
      conditionId: "t_initialTemperature",
      smpPath: "Parts",
      values: { value: { fieldSource: { file: "thermal.mdpa", field: "TEMPERATURE", match: "same" } } as never },
    });
    const resolved = await resolveFieldSources(dir, model, s, thermoMechanical.decl);
    const t = resolved.model.fields.find((f) => f.kind === "Nodal" && f.variable === "TEMPERATURE")!;
    assert.deepEqual([...t.values], [300, 310, 320, 330, 340, 350, 360, 370]);
    const out = await genCase(thermoMechanical as never, resolved.model, s, "bar");
    const doc = JSON.parse(out.projectParameters) as { processes: { constraints_process_list: { Parameters: { variable_name: string } }[]; initial_conditions_process_list: { Parameters: { variable_name: string } }[] } };
    assert.equal(doc.processes.initial_conditions_process_list.some((p) => p.Parameters.variable_name === "TEMPERATURE"), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
