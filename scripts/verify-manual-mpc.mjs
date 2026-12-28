// Run after npm run build:tests. The generated case must repair the variable
// order read by Kratos, preserve SubModelPart membership and keep plain ties.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { parseMdpa } = require("../out/parser/mdpaParser");
const { writeMdpa } = require("../out/parser/writers/mdpaWriter");
const { applyOp } = require("../out/parser/operations");
const { structural } = require("../out/problemtype/builtins/structural");
const { defaultCaseState } = require("../out/problemtype/api");
const { planCaseMesh } = require("../out/problemtype/caseMesh");
const { generateCase } = require("../out/problemtype/generate");

let model = parseMdpa(`Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
End Elements
Begin SubModelPart Plate
  Begin SubModelPartNodes
    1
    2
    3
  End SubModelPartNodes
  Begin SubModelPartElements
    1
  End SubModelPartElements
End SubModelPart
`);
model = applyOp(model, { op: "createConstraint", slave: 2, masters: [1], weights: [1], variable: "DISPLACEMENT_Y" }).model;
model = applyOp(model, {
  op: "createConstraint", slave: 3, variable: "DISPLACEMENT_X", part: "Plate",
  masters: [1, 1], masterVariables: ["DISPLACEMENT_Y", "DISPLACEMENT_X"], weights: [0.5, -2], constant: 3,
}).model;
const state = defaultCaseState(structural.decl);
state.assignments = [{ conditionId: "parts", smpPath: "Plate", values: {} }];
state.materials = [{ smpPath: "Plate", lawId: "linear_elastic_plane_stress", values: {} }];
const { caseModel } = planCaseMesh(structural, model, state, "mpc", true);
const out = await generateCase(structural, caseModel, state, "mpc");
const repair = out.extraFiles.find(f => f.name === "kkss_linear_constraints.py");
assert.ok(repair);
const dir = mkdtempSync(join(tmpdir(), "manual-mpc-"));
try {
  writeFileSync(join(dir, repair.name), repair.content);
  writeFileSync(join(dir, "ProjectParameters.json"), out.projectParameters);
  writeFileSync(join(dir, "mpc.mdpa"), writeMdpa(caseModel));
  execFileSync(process.env.KKSS_TUTORIAL_PYTHON || "python3", ["-c", `
import KratosMultiphysics as K
import KratosMultiphysics.StructuralMechanicsApplication
import kkss_linear_constraints
settings = K.Parameters(open("ProjectParameters.json").read())
entries = settings["processes"]["list_other_processes"]
entry = next(entries[i] for i in range(entries.size()) if entries[i]["python_module"].GetString() == "kkss_linear_constraints")
model = K.Model()
mp = model.CreateModelPart(entry["Parameters"]["model_part_name"].GetString())
mp.AddNodalSolutionStepVariable(K.DISPLACEMENT)
K.ModelPartIO("mpc").ReadModelPart(mp)
for node in mp.Nodes:
    for dof in (K.DISPLACEMENT_X, K.DISPLACEMENT_Y):
        node.AddDof(dof)
kkss_linear_constraints.Factory(entry, model).ExecuteInitialize()
assert mp.NumberOfMasterSlaveConstraints() == 2 and mp.HasMasterSlaveConstraint(1)
constraint = mp.GetSubModelPart("Plate").GetMasterSlaveConstraint(2)
assert [d.GetVariable().Name() for d in constraint.GetMasterDofsVector()] == ["DISPLACEMENT_Y", "DISPLACEMENT_X"]
mp.Nodes[1].SetSolutionStepValue(K.DISPLACEMENT_X, 1.)
mp.Nodes[1].SetSolutionStepValue(K.DISPLACEMENT_Y, 8.)
K.ConstraintUtilities.ApplyConstraints(mp)
assert mp.Nodes[2].GetSolutionStepValue(K.DISPLACEMENT_Y) == 8.
assert mp.Nodes[3].GetSolutionStepValue(K.DISPLACEMENT_X) == 5.
print("Verified manual MPC and plain tie")
`], { cwd: dir, stdio: "inherit" });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
