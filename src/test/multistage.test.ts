import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { parseMdpa } from "../parser/mdpaParser";
import { generateCase } from "../problemtype/generate";
import { defaultCaseState } from "../problemtype/api";
import { structural } from "../problemtype/builtins/structural";
import { fluid } from "../problemtype/builtins/fluid";
import { potentialFlow } from "../problemtype/builtins/potentialFlow";
import { parseCaseJson, serializeCase } from "../problemtype/caseFile";
import { preflightCase } from "../problemtype/preflight";
import { discoverOutputs, lastStageOutputFolder } from "../problemtype/outputDiscovery";
import { convergenceRowText, parseConvergenceJsonl, summarizeConvergence } from "../problemtype/convergence";
import {
  MULTISTAGE_WRAPPER_MODULE,
  SEQUENTIAL_ORCHESTRATOR,
  multistageRefusals,
  stageLabel,
  supportsStages,
} from "../problemtype/multistage";
import { multistageMainKratosPy, stageClassOf } from "../problemtype/mainKratosTemplate";
import type { CaseState, StageState } from "../problemtype/types";

const MDPA = `Begin Properties 0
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
End SubModelPart
Begin SubModelPart Loaded
  Begin SubModelPartNodes
  4
  End SubModelPartNodes
End SubModelPart
`;

const model = parseMdpa(MDPA);

function state(): CaseState {
  const s = defaultCaseState(structural.decl);
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "pointLoad", smpPath: "Loaded", values: { modulus: 100, direction: [0, 0, -1] } },
  ];
  s.materials = [{ smpPath: "Parts/Solid", lawId: "linear_elastic_3d", values: { YOUNG_MODULUS: 2.0e11 } }];
  return s;
}

function stages(): StageState[] {
  return [
    {},
    { analysisType: "non_linear", endTime: 2, activeConditions: ["displacement"] },
  ];
}

test("two stages write the orchestrator project file with the Kratos fixtures' shape", async () => {
  const s = state();
  s.stages = stages();
  const out = await generateCase(structural, model, s, "beam");
  const project = JSON.parse(out.projectParameters);
  assert.equal(project.orchestrator.name, SEQUENTIAL_ORCHESTRATOR);
  assert.deepEqual(project.orchestrator.settings.execution_list, ["stage_1", "stage_2"]);
  assert.equal(project.orchestrator.settings.stage_checkpoints, false);
  assert.equal(Object.keys(project).length, 2); // orchestrator + stages, no legacy top level
  // Stage 1 imports the mdpa; stage 2 has no preprocess: the model persists.
  const s1 = project.stages.stage_1;
  const s2 = project.stages.stage_2;
  assert.equal(s1.stage_preprocess.modelers[0].name, "KratosMultiphysics.modelers.import_mdpa_modeler.ImportMDPAModeler");
  assert.deepEqual(s1.stage_preprocess.modelers[0].Parameters, { input_filename: "beam", model_part_name: "Structure" });
  assert.equal(s2.stage_preprocess, undefined);
  // Every stage reads the shared model part and names the generated wrapper.
  for (const [name, stage] of Object.entries(project.stages) as [string, { stage_settings: Record<string, unknown> }][]) {
    const settings = stage.stage_settings as Record<string, unknown>;
    assert.deepEqual((settings.solver_settings as Record<string, unknown>).model_import_settings, { input_type: "use_input_model_part" });
    assert.equal(settings.analysis_stage, `${MULTISTAGE_WRAPPER_MODULE}.stage_${Number(name.slice(-1))}`);
  }
  // Per-stage time spans and linearity.
  assert.equal((s1.stage_settings as { problem_data: { end_time: number } }).problem_data.end_time, 1);
  assert.equal((s2.stage_settings as { problem_data: { end_time: number } }).problem_data.end_time, 2);
  assert.equal((s2.stage_settings as { solver_settings: { analysis_type: string } }).solver_settings.analysis_type, "non_linear");
  assert.equal((s1.stage_settings as { solver_settings: { analysis_type: string } }).solver_settings.analysis_type, "linear");
});

test("a stage's active conditions filter its processes; the parts condition is always active", async () => {
  const s = state();
  s.stages = stages();
  const out = await generateCase(structural, model, s, "beam");
  const project = JSON.parse(out.projectParameters);
  const loadsOf = (label: string) => (project.stages[label].stage_settings.processes.loads_process_list ?? []).length;
  const constraintsOf = (label: string) => (project.stages[label].stage_settings.processes.constraints_process_list ?? []).length;
  assert.equal(loadsOf("stage_1"), 1); // the point load
  assert.equal(loadsOf("stage_2"), 0); // inactive in stage 2
  assert.equal(constraintsOf("stage_1"), 1); // the displacement constraint
  assert.equal(constraintsOf("stage_2"), 1);
});

test("each stage writes its own output folder and cadence", async () => {
  const s = state();
  s.stages = [{}, { output: { controlType: "time", interval: 0.5 } }];
  const out = await generateCase(structural, model, s, "beam");
  const project = JSON.parse(out.projectParameters);
  for (const [label, stage] of Object.entries(project.stages) as [string, { stage_settings: { output_processes: { vtk_output: { Parameters: Record<string, unknown> }[] } } }][]) {
    const vtk = stage.stage_settings.output_processes.vtk_output[0].Parameters;
    assert.equal(vtk.output_path, `vtk_output_${label}`);
  }
  const s2 = JSON.parse(out.projectParameters).stages.stage_2.stage_settings.output_processes.vtk_output[0].Parameters;
  assert.equal(s2.output_control_type, "time");
  assert.equal(s2.output_interval, 0.5);
  // Discovery finds the frames of both folders from the project file.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ms-"));
  try {
    fs.writeFileSync(path.join(dir, "ProjectParameters.json"), out.projectParameters);
    for (const label of ["stage_1", "stage_2"]) {
      fs.mkdirSync(path.join(dir, `vtk_output_${label}`));
      fs.writeFileSync(path.join(dir, `vtk_output_${label}`, "Structure_0_1.vtk"), "");
    }
    assert.deepEqual(
      discoverOutputs(dir).results.map((f) => path.basename(path.dirname(f))).sort(),
      ["vtk_output_stage_1", "vtk_output_stage_2"]
    );
    assert.equal(lastStageOutputFolder(dir), "vtk_output_stage_2");
    fs.writeFileSync(path.join(dir, "ProjectParameters.json"), "{}");
    assert.equal(lastStageOutputFolder(dir), undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the wrapper module carries one class per stage and the stage name in every record", async () => {
  const s = state();
  s.stages = stages();
  const out = await generateCase(structural, model, s, "beam");
  const wrapper = out.extraFiles.find((f) => f.name === `${MULTISTAGE_WRAPPER_MODULE}.py`);
  assert.ok(wrapper, "the wrapper module is an extraFile");
  assert.ok(wrapper.content.includes("class Stage1(KKSSStageBase):"));
  assert.ok(wrapper.content.includes('class Stage2(KKSSStageBase):'));
  assert.ok(wrapper.content.includes('_kkss_stage = "stage_2"'));
  assert.ok(wrapper.content.includes('"adapter": "kkss.structural-convergence"'));
  assert.ok(wrapper.content.includes('"stage": self._kkss_stage'));
  assert.ok(wrapper.content.includes("StructuralMechanicsAnalysis")); // the real stage class
  assert.ok(wrapper.content.includes("KRATOS_PREVIEW_STOP_FILE")); // the sentinel in the wrapper
  // The driver: the registry orchestrator, the stop error and the sentinel.
  assert.ok(out.mainScript.includes("SequentialOrchestrator(project)"));
  // Every stage is built before the run, so all nodal variables exist before the mesh is read.
  assert.ok(out.mainScript.indexOf("orchestrator.CreateStage(stage_name)") < out.mainScript.indexOf("orchestrator.Run()"));
  assert.ok(out.mainScript.includes("from KratosMultiphysics.project import Project"));
  assert.ok(out.mainScript.includes("except KKSSStopRequested:"));
  assert.equal(stageClassOf("stage_2"), "Stage2");
});

test("refusals are named: other problemtypes, one stage, unknown condition, bad time span, combinations", async () => {
  const p = defaultCaseState(potentialFlow.decl);
  p.stages = stages();
  await assert.rejects(generateCase(potentialFlow, model, p, "beam"), /Stages are not available for the "potentialFlow" problemtype/);
  const one = state();
  one.stages = [{}];
  await assert.rejects(generateCase(structural, model, one, "beam"), /at least two stages/);
  const unknown = state();
  unknown.stages = [{}, { activeConditions: ["nope"] }];
  await assert.rejects(generateCase(structural, model, unknown, "beam"), /activates unknown condition "nope"/);
  const span = state();
  span.stages = [{}, { endTime: 0 }];
  await assert.rejects(generateCase(structural, model, span, "beam"), /the end time \(0\) must be after the start time \(0\)/);
  const eigen = state();
  eigen.values.problem = { ...eigen.values.problem, solverType: "eigen_value" };
  eigen.stages = stages();
  await assert.rejects(generateCase(structural, model, eigen, "beam"), /takes no stages/);
  const restart = state();
  restart.restart = { save: { frequency: 10, controlType: "step" } };
  restart.stages = stages();
  await assert.rejects(generateCase(structural, model, restart, "beam"), /Stages and the restart options cannot combine/);
  const parallel = state();
  parallel.parallel = { type: "mpi" };
  parallel.stages = stages();
  await assert.rejects(generateCase(structural, model, parallel, "beam"), /Stages and the MPI variant cannot combine/);
  // A stage that names no Parts is fine: the computing domain is always active.
  assert.equal(supportsStages("structural"), true);
  assert.equal(supportsStages("structural_py"), true);
  assert.equal(supportsStages("fluid"), true);
  assert.equal(supportsStages("potentialFlow"), false);
  assert.deepEqual(multistageRefusals({ id: "structural", conditions: structural.decl.conditions, partsCondition: "parts" }, state()), []);
});

test("a stage naming no activity is refused; labels slugify and deduplicate", async () => {
  const s = state();
  s.stages = [{}, { activeConditions: [] }];
  await assert.rejects(generateCase(structural, model, s, "beam"), /activates no condition/);
  const labels = state();
  labels.stages = [{ label: "gravity" }, { label: "Gravity!" }, {}];
  const out = await generateCase(structural, model, labels, "beam");
  const project = JSON.parse(out.projectParameters);
  assert.deepEqual(project.orchestrator.settings.execution_list, ["gravity", "Gravity", "stage_3"]);
});

test("a per-stage validate problem names its stage", async () => {
  const s = state();
  s.stages = stages();
  s.assignments.push({ conditionId: "movingLoad", smpPath: "Parts/Solid", values: { modulus: 5, direction: [0, 1, 0], velocity: 2, motionDirection: [0, 0, 0] } });
  // The moving load's zero motion direction is the structural validate hook's refusal.
  await assert.rejects(generateCase(structural, model, s, "beam"), /Stage "stage_1" is incomplete|motion direction is zero/);
});

test("the case file round-trips stages; a case file written before opens unchanged", async () => {
  const s = state();
  s.stages = stages();
  s.stageCheckpoints = true;
  const parsed = parseCaseJson(serializeCase(s)).state;
  assert.deepEqual(parsed?.stages, s.stages);
  assert.equal(parsed?.stageCheckpoints, true);
  const old = state();
  assert.equal(parseCaseJson(serializeCase(old)).state?.stages, undefined);
});

test("convergence records carry the stage name through the parser", () => {
  const read = parseConvergenceJsonl(
    [
      { adapter: "kkss.structural-convergence", version: 2, event: "step", iteration: 1, time: 0.1, converged: true, stage: "stage_1" },
      { adapter: "kkss.structural-convergence", version: 2, event: "step", iteration: 1, time: 0.1, converged: false, stage: "stage_2" },
    ]
      .map((r) => JSON.stringify(r))
      .join("\n")
  );
  assert.equal(read.steps.length, 2);
  assert.equal(read.steps[0].stage, "stage_1");
  assert.equal(read.steps[1].stage, "stage_2");
  // A stage boundary resets the step counter by design: not a restart.
  const reset = parseConvergenceJsonl(
    [
      { iteration: 1, time: 0.1, stage: "a" },
      { iteration: 2, time: 0.2, stage: "a" },
      { iteration: 1, time: 0.1, stage: "b" },
    ]
      .map((r) => JSON.stringify({ adapter: "kkss.fluid-convergence", version: 2, event: "step", converged: true, ...r }))
      .join("\n")
  );
  const summary = summarizeConvergence(reset);
  assert.equal(summary.restarts, 0);
  assert.equal(summary.stage, "b");
  assert.match(convergenceRowText(summary), /^Convergence — b · step 1/);
});

const PIPE_STAGES: StageState[] = [{}, { solverType: "fractional_step", analysisType: "bdf2" }];

function pipeState(): CaseState {
  const f = defaultCaseState(fluid.decl);
  f.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "inlet", smpPath: "Loaded", values: { modulus: 2.5 } },
    { conditionId: "outlet", smpPath: "Support", values: {} },
    { conditionId: "noSlip", smpPath: "Support", values: {} },
  ];
  f.materials = [{ smpPath: "Parts/Solid", lawId: "newtonian_3d", values: {} }];
  return f;
}

test("a fluid stage switches the solver strategy and time scheme", async () => {
  const f = pipeState();
  f.stages = PIPE_STAGES;
  const out = await generateCase(fluid, model, f, "pipe");
  const project = JSON.parse(out.projectParameters);
  const s1 = project.stages.stage_1.stage_settings.solver_settings;
  const s2 = project.stages.stage_2.stage_settings.solver_settings;
  assert.equal(s1.solver_type, "Monolithic");
  assert.equal(s2.solver_type, "FractionalStep");
  assert.ok(out.extraFiles.some((e) => e.name === `${MULTISTAGE_WRAPPER_MODULE}.py` && e.content.includes("FluidDynamicsAnalysis")));
  const wrong = pipeState();
  wrong.stages = [{}, { solverType: "dynamic" }];
  await assert.rejects(generateCase(fluid, model, wrong, "pipe"), /solverType "dynamic" is not one of monolithic/);
});

test("every analysis_stage resolves to a class of the wrapper module, whatever the labels", async () => {
  const s = state();
  s.stages = [{ label: "gravity" }, { label: "my-load" }];
  const out = await generateCase(structural, model, s, "beam");
  const project = JSON.parse(out.projectParameters);
  const wrapper = out.extraFiles.find((f) => f.name === `${MULTISTAGE_WRAPPER_MODULE}.py`)!.content;
  for (const [i, label] of (project.orchestrator.settings.execution_list as string[]).entries()) {
    const path = project.stages[label].stage_settings.analysis_stage as string;
    assert.equal(path, `${MULTISTAGE_WRAPPER_MODULE}.stage_${i + 1}`);
    assert.ok(wrapper.includes(`class ${stageClassOf(path.split(".")[1])}(KKSSStageBase):\n    _kkss_stage = "${label}"`));
  }
  assert.ok(wrapper.includes('for _name in ["stage_1", "stage_2"]:'));
});

test("a SubModelPart removed from the mesh is refused by the ordinary assignment check", async () => {
  const removed = MDPA.replace(/Begin SubModelPart Loaded[\s\S]*?End SubModelPart\s*/, "");
  assert.equal(removed.includes("Begin SubModelPart Loaded"), false);
  const report = await preflightCase(structural, parseMdpa(removed), state(), "beam", { quality: false });
  assert.equal(report.ok, false);
  const missing = report.findings.find((f) => f.severity === "error" && f.code === "smp-missing");
  assert.ok(missing, "the ordinary assignment check names the missing SubModelPart");
  assert.match(missing!.message, /SubModelPart "Loaded" is not in the mesh/);
});

test("stageLabels and stageOutputRows read the project file per stage (roadmap item 57 tail)", async () => {
  const { stageLabels, stageOutputRows } = await import("../problemtype/outputDiscovery");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ms-rows-"));
  try {
    assert.equal(stageLabels(dir), undefined);
    assert.deepEqual(stageOutputRows(dir), []);
    fs.writeFileSync(path.join(dir, "ProjectParameters.json"), JSON.stringify({
      orchestrator: { name: "SequentialOrchestrator", settings: { execution_list: ["gravity", "settle"] } },
      stages: { gravity: {}, settle: {} },
    }));
    fs.mkdirSync(path.join(dir, "vtk_output_gravity"));
    fs.writeFileSync(path.join(dir, "vtk_output_gravity", "a.vtk"), "");
    fs.writeFileSync(path.join(dir, "vtk_output_gravity", "b.vtk"), "");
    fs.mkdirSync(path.join(dir, "vtk_output_settle/sub"), { recursive: true });
    assert.deepEqual(stageLabels(dir), ["gravity", "settle"]);
    assert.deepEqual(stageOutputRows(dir), [
      { label: "gravity", folder: "vtk_output_gravity", files: 2 },
      { label: "settle", folder: "vtk_output_settle", files: 0 },
    ]);
    // Unsafe labels are dropped, never sanitised into a folder name.
    fs.writeFileSync(path.join(dir, "ProjectParameters.json"), JSON.stringify({
      orchestrator: { settings: { execution_list: ["ok", "../evil"] } },
      stages: { ok: {}, "../evil": {} },
    }));
    assert.deepEqual(stageLabels(dir), ["ok"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
