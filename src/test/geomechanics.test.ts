/**
 * The GeoMechanics problemtype (roadmap item 117): generated documents, staging,
 * refusals and the boundary-orientation rule. The solver runs live in
 * scripts/verify-geomechanics/run.mjs.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { orientBoundaryConditions } from "../parser/orientBoundary";
import { parseMdpa } from "../parser/mdpaParser";
import { defaultCaseState } from "../problemtype/api";
import { geomechanics } from "../problemtype/builtins/geomechanics";
import { planCaseMesh } from "../problemtype/caseMesh";
import { generateCase } from "../problemtype/generate";
import { CaseState } from "../problemtype/types";

const MDPA = `Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 1 1 0
End Nodes
Begin Elements Element2D4N
1 0 1 2 4 3
End Elements
Begin Conditions LineCondition2D2N
1 0 3 4
End Conditions
Begin SubModelPart Soil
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
Begin SubModelPart Bottom
 Begin SubModelPartNodes
 1
 2
 End SubModelPartNodes
End SubModelPart
Begin SubModelPart Top
 Begin SubModelPartNodes
 3
 4
 End SubModelPartNodes
 Begin SubModelPartConditions
 1
 End SubModelPartConditions
End SubModelPart
`;

const assign = (conditionId: string, smpPath: string, values = {}) => ({ conditionId, smpPath, values });

function state(extra: Partial<Record<string, unknown>> = {}): CaseState {
  const s = defaultCaseState(geomechanics.decl);
  Object.assign(s.values.problem, extra);
  s.materials = [{ smpPath: "Soil", lawId: "geoElastic2D", values: {} }];
  s.assignments = [
    assign("parts", "Soil"),
    assign("displacement", "Bottom"),
    assign("waterPressure", "Top", { value: 0 }),
    assign("lineLoad", "Top", { value: [0, -10, 0] }),
  ];
  return s;
}

const json = (files: { name: string; content: string }[], name: string) => JSON.parse(files.find((f) => f.name === name)!.content);

test("conditions against their element's edge are reversed in the case mesh only", () => {
  const model = parseMdpa(MDPA);
  const r = orientBoundaryConditions(model);
  assert.equal(r.flipped, 1);
  assert.deepEqual([...r.model.blocks.find((b) => b.kind === "Conditions")!.connectivity], [4, 3]);
  assert.equal(orientBoundaryConditions(r.model).flipped, 0);
  assert.deepEqual([...model.blocks.find((b) => b.kind === "Conditions")!.connectivity], [3, 4]);
});

test("a consolidation case has an initial and a loading stage, each a document", async () => {
  const model = parseMdpa(MDPA);
  const plan = planCaseMesh(geomechanics, model, state(), "column", true);
  assert.equal(plan.shouldWriteMesh, true);
  assert.ok(plan.caseModel.blocks.some((b) => b.name === "UPwSmallStrainFICElement2D4N"));
  assert.ok(plan.caseModel.blocks.some((b) => b.name === "UPwFaceLoadCondition2D2N"));
  const out = await generateCase(geomechanics, plan.caseModel, state(), plan.caseStem);
  const first = JSON.parse(out.projectParameters);
  assert.equal(first.problem_data.start_time, -1);
  assert.equal(first.solver_settings.model_import_settings.input_filename, "column_case");
  // Loads wait for the loading stage; self weight is already there.
  assert.deepEqual(first.processes.loads_process_list.map((p: any) => p.Parameters.variable_name), ["VOLUME_ACCELERATION"]);
  const second = json(out.extraFiles, "ProjectParameters_stage2.json");
  assert.equal(second.solver_settings.model_import_settings.input_type, "use_input_model_part");
  assert.equal(second.solver_settings.reset_totals, true);
  assert.deepEqual(second.processes.loads_process_list.map((p: any) => p.Parameters.variable_name), ["LINE_LOAD", "VOLUME_ACCELERATION"]);
  assert.match(out.mainScript, /ProjectParameters\.json", "ProjectParameters_stage2\.json"/);
  assert.match(out.mainScript, /KRATOS_PREVIEW_STOP_FILE/);
});

test("excavation adds a third stage and seepage is one water-only stage", async () => {
  const dug = state();
  dug.assignments.push(assign("excavation", "Soil"));
  const out = await generateCase(geomechanics, parseMdpa(MDPA), dug, "column");
  const third = json(out.extraFiles, "ProjectParameters_stage3.json");
  assert.deepEqual(third.processes.list_other_processes.map((p: any) => p.python_module), ["apply_excavation_process"]);
  assert.equal(third.output_processes.vtk_output[0].Parameters.output_path, "vtk_output");

  const seep = state({ formulation: "SteadyStatePwElement" });
  seep.assignments = seep.assignments.filter((a) => a.conditionId !== "lineLoad");
  const s = await generateCase(geomechanics, parseMdpa(MDPA), seep, "column");
  const doc = JSON.parse(s.projectParameters);
  assert.equal(doc.solver_settings.solver_type, "Pw");
  assert.ok(!s.extraFiles.some((f) => f.name.startsWith("ProjectParameters_stage")));
});

test("missing water pressure or support, and K0 on an elastic soil, are refused", async () => {
  const model = parseMdpa(MDPA);
  const dry = state();
  dry.assignments = dry.assignments.filter((a) => a.conditionId !== "waterPressure" && a.conditionId !== "displacement");
  await assert.rejects(() => generateCase(geomechanics, model, dry, "column"), /water-pressure[\s\S]*unsupported/);
  await assert.rejects(() => generateCase(geomechanics, model, state({ initialStage: "k0" }), "column"), /Mohr-Coulomb/);
});
