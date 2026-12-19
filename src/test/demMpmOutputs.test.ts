/** Result discovery for the DEM (flat GiD postprocess) and MPM (VTK) cases. */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { discoverOutputs } from "../problemtype/outputDiscovery";

test("DEM flat ProjectParametersDEM.json discovers <problem_name>_Post_Files .post.bin results", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "output-dem-"));
  try {
    fs.writeFileSync(path.join(dir, "ProjectParametersDEM.json"), JSON.stringify({ problem_name: "case", OutputFileType: "Binary" }));
    fs.mkdirSync(path.join(dir, "case_Post_Files"));
    fs.writeFileSync(path.join(dir, "case_Post_Files", "case_0.0001.post.bin"), "");
    fs.writeFileSync(path.join(dir, "case_Post_Files", "case_0.0002.post.bin"), "");
    fs.writeFileSync(path.join(dir, "case_Post_Files", "_list_case_1.post.lst"), "Multiple\n");
    const out = discoverOutputs(dir);
    assert.deepEqual(out.results.map((f) => path.basename(f)), ["case_0.0002.post.bin", "case_0.0001.post.bin"]);
    assert.deepEqual(out.findings, []);
    assert.deepEqual(out.missing, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("MPM mpm_vtk_output_process discovers its vtk_output files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "output-mpm-"));
  try {
    fs.writeFileSync(
      path.join(dir, "ProjectParameters.json"),
      JSON.stringify({
        output_processes: {
          vtk_output: [
            {
              python_module: "mpm_vtk_output_process",
              kratos_module: "KratosMultiphysics.MPMApplication",
              Parameters: { model_part_name: "MPM_Material", output_path: "vtk_output", save_output_files_in_folder: true },
            },
          ],
        },
      })
    );
    fs.mkdirSync(path.join(dir, "vtk_output"));
    for (const name of ["Background_Grid_0_0.vtk", "MPM_Material_0_0.vtk", "MPM_Material_0_1.vtk"]) {
      fs.writeFileSync(path.join(dir, "vtk_output", name), "");
    }
    const out = discoverOutputs(dir);
    assert.equal(out.results.length, 3);
    assert.ok(out.results.some((f) => f.endsWith("MPM_Material_0_1.vtk")));
    assert.deepEqual(out.findings, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
