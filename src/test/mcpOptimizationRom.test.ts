import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { caseGenerate, caseOptimization, caseOptimizationCad, caseRom, caseStatus, caseValidate, caseWriteState, problemtypeList } from "../mcp/tools";
import { defaultCaseState } from "../problemtype/api";
import { newEntry } from "../problemtype/collections";
import { optimization, OPTIMIZATION_COLLECTIONS } from "../problemtype/builtins/optimization";
import { ROM_PARAMETERS, romStructural } from "../problemtype/builtins/rom";
import { encodeNpy } from "../parser/npyReader";
import { parseMeshFile } from "../parser/meshFileParser";
import { writeMeshFile } from "../parser/writers/meshWriter";
import type { CaseState } from "../problemtype/types";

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

Begin Conditions SurfaceCondition3D3N
1 0 2 3 4
End Conditions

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

Begin SubModelPart Support
  Begin SubModelPartNodes
  1
  End SubModelPartNodes
End SubModelPart

Begin SubModelPart Load
  Begin SubModelPartNodes
  2
  3
  4
  End SubModelPartNodes
  Begin SubModelPartConditions
  1
  End SubModelPartConditions
End SubModelPart
`;

const FIX = path.join(__dirname, "..", "..", "src", "test", "fixtures", "optimization");

/** A unit cube's closed triangle skin — what a shape run's final frame looks like. */
const CUBE_SKIN_MDPA = `Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 1 0 1
7 1 1 1
8 0 1 1
End Nodes

Begin Conditions SurfaceCondition3D3N
1 0 1 3 2
2 0 1 4 3
3 0 5 6 7
4 0 5 7 8
5 0 1 2 6
6 0 1 6 5
7 0 2 3 7
8 0 2 7 6
9 0 3 4 8
10 0 3 8 7
11 0 4 1 5
12 0 4 5 8
End Conditions
`;

function meshIn(dir: string): string {
  const file = path.join(dir, "bracket.mdpa");
  fs.writeFileSync(file, MDPA);
  return file;
}

function primal(state: CaseState): CaseState {
  state.assignments = [
    { conditionId: "parts", smpPath: "Solid", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: {} },
    { conditionId: "surfacePressure", smpPath: "Load", values: { value: 1000 } },
  ];
  state.materials = [{ smpPath: "Solid", lawId: "linear_elastic_3d", values: {} }];
  return state;
}

function optimizationState(): CaseState {
  const state = primal(defaultCaseState(optimization.decl));
  const control = newEntry(OPTIMIZATION_COLLECTIONS.find((c) => c.id === "controls")!, "material", "stiffness");
  control.parts = ["Solid"];
  state.collections!.controls = [control];
  return state;
}

test("problemtype_list reports the reduced and optimization families", async () => {
  const res = (await problemtypeList({})) as { problemtypes: { id: string; family?: string }[] };
  const family = (id: string) => res.problemtypes.find((p) => p.id === id)?.family;
  assert.equal(family("optimization"), "optimization");
  for (const id of ["romStructural", "romThermal", "romFluid", "romPotentialFlow"]) assert.equal(family(id), "reduced", id);
});

test("case_validate names a collection problem; case_write_state keeps collections", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-opt-"));
  const mesh = meshIn(dir);
  const incomplete = primal(defaultCaseState(optimization.decl));
  const res = (await caseValidate({ meshPath: mesh, state: incomplete, quality: false })) as { ok: boolean; issues: string[]; findings: { code: string }[] };
  assert.equal(res.ok, false);
  assert.ok(res.findings.some((f) => f.code === "collection-count"), JSON.stringify(res.findings));
  const ok = (await caseValidate({ meshPath: mesh, state: optimizationState(), quality: false })) as { ok: boolean; issues: string[] };
  assert.deepEqual(ok.issues, []);
  const written = (await caseWriteState({ meshPath: mesh, state: optimizationState() })) as { casePath: string };
  const back = JSON.parse(fs.readFileSync(written.casePath, "utf8"));
  assert.equal(back.collections.controls[0].name, "stiffness");
});

test("case_generate writes the optimization documents, driver and stop module", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-opt-gen-"));
  const mesh = meshIn(dir);
  const res = (await caseGenerate({ meshPath: mesh, state: optimizationState() })) as { written: string[]; primaryDocument: string; driverScript: string };
  const names = res.written.map((f) => path.basename(f));
  for (const n of ["optimization_parameters.json", "primal_parameters.json", "StructuralMaterials.json", "MainKratosOpt.py", "kkss_optimization_stop.py"]) {
    assert.ok(names.includes(n), `${n} in ${names}`);
  }
  assert.equal(path.basename(res.primaryDocument), "optimization_parameters.json");
  assert.equal(path.basename(res.driverScript), "MainKratosOpt.py");
});

test("case_optimization reads the summary the case names; case_status gives the short form", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-opt-sum-"));
  const mesh = meshIn(dir);
  await caseGenerate({ meshPath: mesh, state: optimizationState() });
  const before = (await caseOptimization({ meshPath: mesh })) as { available: boolean; reason: string; formulation: string };
  assert.equal(before.available, false);
  assert.match(before.reason, /summary\.csv has not been written/);
  assert.match(before.formulation, /minimize strain_energy · controls: stiffness/);
  fs.copyFileSync(path.join(FIX, "steepest_descent.csv"), path.join(dir, "summary.csv"));
  const csv = path.join(dir, "out.csv");
  const res = (await caseOptimization({ meshPath: mesh, limit: 5, outputPath: csv })) as {
    available: boolean; summary: { verdict: string; iterations: number; objective: { changePercent: number } };
    rows: unknown[][]; rowsTotal: number; decimated: boolean; columns: string[];
  };
  assert.equal(res.available, true);
  assert.equal(res.summary.verdict, "finished");
  assert.equal(res.summary.iterations, 11);
  assert.equal(res.rows.length, 5);
  assert.equal(res.rowsTotal, 11);
  assert.equal(res.decimated, true);
  assert.equal(res.columns[0], "STEP");
  assert.equal(fs.readFileSync(csv, "utf8").trim().split("\n").length, 12);
  assert.deepEqual(JSON.parse(JSON.stringify(res)), res);
  const status = (await caseStatus({ meshPath: mesh })) as { status: string; optimization: { verdict: string; iterations: number } };
  assert.equal(status.status, "none");
  assert.equal(status.optimization.iterations, 11);
  await assert.rejects(caseOptimization({ meshPath: mesh, outputPath: path.join(dir, "x.txt") }), /\.csv/);
});

test("case_optimization_cad writes the final frame as STEP with the B-rep companion", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-opt-cad-"));
  const mesh = meshIn(dir);
  await caseGenerate({ meshPath: mesh, state: optimizationState() });
  // A shape run's final iteration looks like this: a closed cube skin (the
  // design-field frame, not the case mesh).
  const skinFile = path.join(dir, "skin.mdpa");
  fs.writeFileSync(skinFile, CUBE_SKIN_MDPA);
  const skin = await parseMeshFile(skinFile);
  const frames = path.join(dir, "Optimization_Results");
  fs.mkdirSync(frames, { recursive: true });
  fs.writeFileSync(path.join(frames, "Structure_0_4.vtu"), writeMeshFile(skin, ".vtu"));
  const res = (await caseOptimizationCad({ meshPath: mesh })) as {
    step: string; companions: string[]; frame: string; mode: string; notes: string[];
  };
  assert.equal(res.mode, "shape");
  assert.equal(res.frame, "Structure_0_4.vtu");
  assert.ok(res.step.endsWith(".step") && fs.existsSync(res.step), res.step);
  assert.ok(res.companions.some((c) => c.endsWith(".cad.json")), JSON.stringify(res.companions));
  assert.ok(res.notes.some((n) => n.includes("fitted CAD B-rep via fitCad")), res.notes.join(" | "));
  assert.deepEqual(JSON.parse(JSON.stringify(res)), res);
  // Topology without a density field names the refusal; a non-.step output is refused.
  await assert.rejects(caseOptimizationCad({ meshPath: mesh, mode: "topology" }), /needs the density field/);
  await assert.rejects(caseOptimizationCad({ meshPath: mesh, outputPath: path.join(dir, "x.txt") }), /\.step/);
});

test("case_optimization_cad reads the .vtm frame's volume block, not its merged conditions", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-opt-cad-vtm-"));
  const mesh = meshIn(dir);
  await caseGenerate({ meshPath: mesh, state: optimizationState() });
  // A Kratos design-field frame: the volume elements first, the same geometry
  // repeated as boundary Conditions in a sibling dataset. The merged .vtm
  // carries both with separate node numbering; selecting the volume dataset is
  // what keeps the exported skin closed.
  const surfaceFile = path.join(dir, "skin.mdpa");
  fs.writeFileSync(surfaceFile, CUBE_SKIN_MDPA);
  const volumeFile = path.join(dir, "volume.mdpa");
  // The case's tetra is wound for the solver; the frame's is wound outward for
  // the CAD fit, as the design-field writer's volume cells are.
  fs.writeFileSync(volumeFile, MDPA.replace("1 0 1 2 3 4", "1 0 1 3 2 4"));
  const frames = path.join(dir, "Optimization_Results");
  fs.mkdirSync(frames, { recursive: true });
  fs.writeFileSync(path.join(frames, "volume.vtu"), writeMeshFile(await parseMeshFile(volumeFile), ".vtu"));
  fs.writeFileSync(path.join(frames, "surface.vtu"), writeMeshFile(await parseMeshFile(surfaceFile), ".vtu"));
  const vtm = `<?xml version="1.0"?>
<VTKFile byte_order="LittleEndian" type="vtkMultiBlockDataSet" version="1.0">
  <vtkMultiBlockDataSet>
    <Block index="0" name="Structure_conditions">
      <DataSet file="surface.vtu" index="0" name="surface"/>
    </Block>
    <Block index="1" name="Structure_elements">
      <DataSet file="volume.vtu" index="0" name="volume"/>
    </Block>
  </vtkMultiBlockDataSet>
</VTKFile>
`;
  fs.writeFileSync(path.join(frames, "Structure_0_4.vtm"), vtm);
  const res = (await caseOptimizationCad({ meshPath: mesh })) as {
    step: string; frame: string; notes: string[];
  };
  assert.equal(res.frame, "Structure_0_4.vtm");
  assert.ok(res.step.endsWith(".step") && fs.existsSync(res.step), res.step);
  assert.ok(res.notes.some((n) => n.includes("fitted CAD B-rep via fitCad")), res.notes.join(" | "));
});

test("case_generate writes a ROM case; case_rom reports its results", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-rom-"));
  const mesh = meshIn(dir);
  const state = primal(defaultCaseState(romStructural.decl));
  const p = newEntry(ROM_PARAMETERS, "range", "load");
  Object.assign(p.values, { target: "assignment:surfacePressure@Load/value", min: -50, max: 50 });
  state.collections!.parameters = [p];
  const res = (await caseGenerate({ meshPath: mesh, state })) as { written: string[] };
  const names = res.written.map((f) => path.basename(f));
  for (const n of ["ProjectParameters.json", "RomManagerParameters.json", "RomSamples.json", "MainKratosROM.py"]) assert.ok(names.includes(n), `${n} in ${names}`);
  let rom = (await caseRom({ meshPath: mesh })) as { available: boolean; rom: { modes?: number; runsFinished: number }; samples: { train: number } };
  assert.equal(rom.available, true);
  assert.equal(rom.rom.modes, undefined);
  assert.equal(rom.samples.train, 6);
  fs.mkdirSync(path.join(dir, "rom_data"));
  fs.writeFileSync(path.join(dir, "rom_data", "RomParameters.json"), JSON.stringify({ rom_settings: { number_of_rom_dofs: 3 } }));
  fs.writeFileSync(path.join(dir, "rom_data", "SingularValuesVector.npy"), encodeNpy([5, 0.5, 0.05]));
  fs.writeFileSync(path.join(dir, "rom_data", "HROM_ElementIds.npy"), encodeNpy([1], "<i8"));
  rom = (await caseRom({ meshPath: mesh })) as typeof rom & { singularValues: number[]; hromElementIds: number[] };
  assert.equal(rom.rom.modes, 3);
  assert.deepEqual((rom as unknown as { singularValues: number[] }).singularValues, [5, 0.5, 0.05]);
  assert.deepEqual((rom as unknown as { hromElementIds: number[] }).hromElementIds, [1]);
  const status = (await caseStatus({ meshPath: mesh })) as { rom: { modes: number } };
  assert.equal(status.rom.modes, 3);
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-rom-none-"));
  assert.equal(((await caseRom({ meshPath: meshIn(other) })) as { available: boolean }).available, false);
});

test("case_optimization and case_rom read the solver-captured fixtures unchanged", async () => {
  const optDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-opt-captured-"));
  const optMesh = meshIn(optDir);
  const optState = optimizationState();
  optState.collections!.controls![0].name = "material_control";
  optState.values.algorithm = { ...optState.values.algorithm, objectiveResponse: "strain_energy", maxIter: 3 };
  await caseGenerate({ meshPath: optMesh, state: optState });
  fs.copyFileSync(path.join(FIX, "material_control_summary.csv"), path.join(optDir, "summary.csv"));
  const opt = (await caseOptimization({ meshPath: optMesh })) as {
    available: boolean;
    summary: { verdict: string; iterations: number; lastStep: number; objective: { initial: number; current: number } };
    rowsTotal: number;
    rows: unknown[][];
  };
  assert.equal(opt.available, true);
  assert.equal(opt.summary.verdict, "finished");
  assert.equal(opt.summary.iterations, 4);
  assert.equal(opt.summary.lastStep, 3);
  assert.equal(opt.rowsTotal, 4);
  assert.equal(opt.rows.length, 4);
  assert.equal(opt.summary.objective.initial, 9.311305764e-3);
  assert.equal(opt.summary.objective.current, 9.187224437e-3);
  const optStatus = (await caseStatus({ meshPath: optMesh })) as { optimization: { verdict: string; iterations: number } };
  assert.equal(optStatus.optimization.verdict, "finished");
  assert.equal(optStatus.optimization.iterations, 4);

  const romDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-rom-captured-"));
  fs.cpSync(path.join(__dirname, "..", "..", "src", "test", "fixtures", "rom"), romDir, { recursive: true });
  const romMesh = path.join(romDir, "case.mdpa");
  fs.writeFileSync(romMesh, MDPA);
  const rom = (await caseRom({ meshPath: romMesh })) as {
    available: boolean;
    rom: { modes: number; hromElements: number; hromConditions: number; stopped: boolean; done: boolean };
    projectionStrategy: string;
    singularValues: number[];
    hromElementIds: number[];
    hromElementWeights: number[];
    hromConditionIds: number[];
    hromConditionWeights: number[];
    summary: { stopped: boolean; runs: number };
    progress: unknown[];
    malformedProgress: number;
    warnings: string[];
  };
  assert.equal(rom.available, true);
  assert.equal(rom.projectionStrategy, "galerkin");
  assert.equal(rom.rom.modes, 1);
  assert.equal(rom.rom.hromElements, 1);
  assert.equal(rom.rom.hromConditions, 1);
  assert.equal(rom.rom.stopped, false);
  assert.equal(rom.rom.done, true);
  assert.equal(rom.singularValues.length, 1);
  assert.equal(rom.hromElementIds.length, 1);
  assert.equal(rom.hromElementWeights.length, 1);
  assert.equal(rom.hromConditionIds.length, 1);
  assert.equal(rom.hromConditionWeights.length, 1);
  assert.equal(rom.summary.stopped, false);
  assert.equal(rom.summary.runs, 17);
  assert.ok(rom.progress.length > 0);
  assert.equal(rom.malformedProgress, 0);
  assert.deepEqual(rom.warnings, []);
  const romStatus = (await caseStatus({ meshPath: romMesh })) as { rom: { modes: number } };
  assert.equal(romStatus.rom.modes, 1);
});
