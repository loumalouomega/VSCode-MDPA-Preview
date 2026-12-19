/** Per-solver output attribution for coupled cases (roadmap item 16). */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { discoverOutputs, solverOutputRows, solverRowText } from "../problemtype/outputDiscovery";

function vtkOutput(modelPart: string, outputPath = "vtk_output") {
  return {
    python_module: "vtk_output_process",
    Parameters: { model_part_name: modelPart, output_path: outputPath, save_output_files_in_folder: true },
  };
}

test("FSI outputs are attributed to Fluid and Structure by model part", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "solver-output-fsi-"));
  try {
    fs.writeFileSync(
      path.join(dir, "ProjectParameters.json"),
      JSON.stringify({ output_processes: { vtk_output: [vtkOutput("FluidModelPart"), vtkOutput("Structure")] } })
    );
    fs.mkdirSync(path.join(dir, "vtk_output"));
    for (const name of ["FluidModelPart_0_1.vtk", "FluidModelPart_0_2.vtk", "Structure_0_1.vtk", "notes.txt"]) {
      fs.writeFileSync(path.join(dir, "vtk_output", name), "");
    }
    assert.deepEqual(solverOutputRows(dir), [
      { solver: "Fluid", modelParts: ["FluidModelPart"], folder: "vtk_output", files: 2 },
      { solver: "Structure", modelParts: ["Structure"], folder: "vtk_output", files: 1 },
    ]);
    assert.equal(solverRowText("Fluid", 2), "Fluid output — 2 files");
    assert.equal(solverRowText("Structure", 1), "Structure output — 1 file");
    assert.deepEqual(discoverOutputs(dir).solvers, solverOutputRows(dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CoSimulation participant documents attribute their files to Fluid and Structure", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "solver-output-cosim-"));
  try {
    fs.writeFileSync(path.join(dir, "ProjectParametersCFD.json"), JSON.stringify({ output_processes: { vtk_output: [vtkOutput("FluidModelPart")] } }));
    fs.writeFileSync(path.join(dir, "ProjectParametersCSM.json"), JSON.stringify({ output_processes: { vtk_output: [vtkOutput("Structure")] } }));
    fs.mkdirSync(path.join(dir, "vtk_output"));
    fs.writeFileSync(path.join(dir, "vtk_output", "FluidModelPart_0_1.vtk"), "");
    fs.writeFileSync(path.join(dir, "vtk_output", "Structure_0_1.vtk"), "");
    assert.deepEqual(solverOutputRows(dir), [
      { solver: "Fluid", modelParts: ["FluidModelPart"], folder: "vtk_output", files: 1 },
      { solver: "Structure", modelParts: ["Structure"], folder: "vtk_output", files: 1 },
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a single-solver case publishes no solver rows", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "solver-output-single-"));
  try {
    fs.writeFileSync(path.join(dir, "ProjectParameters.json"), JSON.stringify({ output_processes: { vtk_output: [vtkOutput("Structure")] } }));
    fs.mkdirSync(path.join(dir, "vtk_output"));
    fs.writeFileSync(path.join(dir, "vtk_output", "Structure_0_1.vtk"), "");
    assert.deepEqual(solverOutputRows(dir), []);
    assert.equal("solvers" in discoverOutputs(dir), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
