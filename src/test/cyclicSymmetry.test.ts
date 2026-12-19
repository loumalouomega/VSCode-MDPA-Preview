import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import { structural } from "../problemtype/builtins/structural";
import { defaultCaseState } from "../problemtype/api";
import { planCaseMesh } from "../problemtype/caseMesh";
import { generateCase as genCase } from "../problemtype/generate";
import { emitDiscreteConditions } from "../problemtype/emitDiscreteConditions";
import type { CaseState } from "../problemtype/types";

// A quarter ring sector in the xy plane: master cut at angle 0 (nodes 1-2 along +x),
// slave cut at 90 degrees (nodes 3-4 along +y), sector angle 90 about z.
const SECTOR = `Begin Properties 0
End Properties
Begin Nodes
1 1 0 0
2 2 0 0
3 0 1 0
4 0 2 0
5 0.7071 0.7071 0
6 1.4142 1.4142 0
End Nodes
Begin Elements Element2D3N
1 0 1 5 3
2 0 5 6 4
3 0 1 2 5
End Elements
Begin SubModelPart Master
  Begin SubModelPartNodes
  1
  2
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Slave
  Begin SubModelPartNodes
  3
  4
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Sector
  Begin SubModelPartNodes
  1
  2
  3
  4
  5
  6
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  3
  End SubModelPartElements
End SubModelPart
`;
const model = parseMdpa(SECTOR) as unknown as import("../parser/types").MdpaModel;

// The same two radial cuts rotated by 45 degrees: the pairing rotation must
// keep the sign of cos (a 90-degree-only check cannot tell cos(-45) from cos(45)).
const SECTOR45 = `Begin Properties 0
End Properties
Begin Nodes
1 1 0 0
2 2 0 0
3 0.7071067811865476 0.7071067811865476 0
4 1.4142135623730951 1.4142135623730951 0
End Nodes
Begin Elements Element2D4N
1 0 1 2 4 3
End Elements
Begin SubModelPart Master
  Begin SubModelPartNodes
  1
  2
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Slave
  Begin SubModelPartNodes
  3
  4
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Sector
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
`;
const model45 = parseMdpa(SECTOR45) as unknown as import("../parser/types").MdpaModel;

function state(assignments: CaseState["assignments"]): CaseState {
  const s = defaultCaseState(structural.decl);
  s.assignments = [{ conditionId: "parts", smpPath: "Sector", values: {} }, ...assignments];
  s.materials = [{ smpPath: "Sector", lawId: "linear_elastic_plane_stress", values: {} }];
  return s;
}

test("cyclic link pairs by rotated position and writes cos/sin rows", () => {
  const r = emitDiscreteConditions(model, [
    { smpPath: "Slave", conditionId: "cyclicLink", values: { masterPart: "Master", axis: "z", angle: 90 } },
  ], { domainSize: 2, rotationDofs: false });
  assert.equal(r.added.length, 1);
  assert.equal(r.added[0].elements, 2);
  const blocks = r.model.constraints!;
  const xBlock = blocks.find((b) => b.variables[0] === "DISPLACEMENT_X")!;
  // u_slaveX = cos90 * u_mx - sin90 * u_my = -u_my
  assert.deepEqual(xBlock.variables, ["DISPLACEMENT_X", "DISPLACEMENT_Y"]);
  const row = xBlock.rows.find((rw) => rw.kind === "linear" && rw.slaveIds[0] === 3)!;
  if (row.kind !== "linear") throw new Error("linear expected");
  assert.deepEqual(row.masterIds, [1]);
  assert.ok(Math.abs(row.weights[0] + 1) < 1e-12);
  const yBlock = blocks.find((b) => b.variables[0] === "DISPLACEMENT_Y")!;
  assert.deepEqual(yBlock.variables, ["DISPLACEMENT_Y", "DISPLACEMENT_X"]);
  const zBlock = blocks.find((b) => b.variables[0] === "DISPLACEMENT_Z")!;
  assert.deepEqual(zBlock.variables, ["DISPLACEMENT_Z", "DISPLACEMENT_Z"]);
});

test("a 45-degree cyclic link pairs by the inverse rotation and keeps cos(-45) positive", () => {
  const r = emitDiscreteConditions(model45, [
    { smpPath: "Slave", conditionId: "cyclicLink", values: { masterPart: "Master", axis: "z", angle: 45 } },
  ], { domainSize: 2, rotationDofs: false });
  const c = Math.SQRT1_2, s = Math.SQRT1_2;
  const blocks = r.model.constraints!;
  const xBlock = blocks.find((b) => b.variables[0] === "DISPLACEMENT_X")!;
  assert.deepEqual(xBlock.variables, ["DISPLACEMENT_X", "DISPLACEMENT_X", "DISPLACEMENT_Y"]);
  const xRow = xBlock.rows.find((row) => row.kind === "linear" && row.slaveIds[0] === 3)!;
  if (xRow.kind !== "linear") throw new Error("linear expected");
  assert.deepEqual(xRow.masterIds, [1, 1]);
  assert.ok(Math.abs(xRow.weights[0] - c) < 1e-12 && Math.abs(xRow.weights[1] + s) < 1e-12);
  const yBlock = blocks.find((b) => b.variables[0] === "DISPLACEMENT_Y")!;
  assert.deepEqual(yBlock.variables, ["DISPLACEMENT_Y", "DISPLACEMENT_X", "DISPLACEMENT_Y"]);
  const yRow = yBlock.rows.find((row) => row.kind === "linear" && row.slaveIds[0] === 3)!;
  if (yRow.kind !== "linear") throw new Error("linear expected");
  assert.deepEqual(yRow.masterIds, [1, 1]);
  assert.ok(Math.abs(yRow.weights[0] - s) < 1e-12 && Math.abs(yRow.weights[1] - c) < 1e-12);
});

test("mixed-variable cyclic rows emit the runtime constraint-repair process", async () => {
  const s = state([{ conditionId: "cyclicLink", smpPath: "Slave", values: { masterPart: "Master", axis: "z", angle: 45 } }]);
  const plan = planCaseMesh(structural as never, model45, s, "case", true);
  const out = await genCase(structural as never, plan.caseModel, s, "case");
  const doc = JSON.parse(out.projectParameters) as {
    processes: { list_other_processes: { process_name: string; Parameters: { constraints: { variables: string[]; rows: { slave: number; weights: number[]; masters: number[] }[] }[] } }[] };
  };
  const repair = doc.processes.list_other_processes.find((p) => p.process_name === "LinearConstraintRepairProcess");
  assert.ok(repair, "repair process missing from ProjectParameters");
  const py = out.extraFiles.find((f) => f.name === "kkss_linear_constraints.py");
  assert.ok(py && py.content.includes("class LinearConstraintRepairProcess"));
  const x = repair.Parameters.constraints.find((b) => b.variables[0] === "DISPLACEMENT_X" && b.variables[1] === "DISPLACEMENT_X")!;
  assert.deepEqual(x.variables, ["DISPLACEMENT_X", "DISPLACEMENT_X", "DISPLACEMENT_Y"]);
  const row = x.rows.find((r) => r.slave === 3)!;
  assert.deepEqual(row.masters, [1, 1]);
  assert.ok(Math.abs(row.weights[0] - Math.SQRT1_2) < 1e-12 && Math.abs(row.weights[1] + Math.SQRT1_2) < 1e-12);
});

test("same-variable constraint blocks keep the plain MDPA path without repair", async () => {
  const { constraintRepairBlocks } = await import("../problemtype/constraintsDriver");
  assert.equal(constraintRepairBlocks([{ name: "LinearMasterSlaveConstraint", variables: ["DISPLACEMENT_X", "DISPLACEMENT_X"], rows: [{ kind: "linear", id: 1, constant: 0, weights: [1], slaveIds: [1], masterIds: [2] }] }]), undefined);
});

test("rotation rows appear only with ROTATION dofs; rows round-trip through mdpa", () => {
  const r = emitDiscreteConditions(model, [
    { smpPath: "Slave", conditionId: "cyclicLink", values: { masterPart: "Master", axis: "z", angle: 90 } },
  ], { domainSize: 2, rotationDofs: true });
  assert.ok(r.model.constraints!.some((b) => b.variables.includes("ROTATION_X")));
  const text = writeMdpa(r.model);
  const back = parseMdpa(text) as unknown as import("../parser/types").MdpaModel;
  assert.ok((back.constraints?.length ?? 0) >= 6);
});

test("a wrong sector angle refuses by name with the unmatched count", () => {
  assert.throws(
    () => emitDiscreteConditions(model, [
      { smpPath: "Slave", conditionId: "cyclicLink", values: { masterPart: "Master", axis: "z", angle: 45 } },
    ], { domainSize: 2, rotationDofs: false }),
    /2 of 2 slave node\(s\) have no master/
  );
});

test("generate refuses master = slave and a zero angle; plan forces a case copy", async () => {
  const s = state([{ conditionId: "cyclicLink", smpPath: "Slave", values: { masterPart: "Slave", axis: "z", angle: 90 } }]);
  await assert.rejects(() => genCase(structural as never, model, s, "case"), /cannot be its own master/);
  const s2 = state([{ conditionId: "cyclicLink", smpPath: "Slave", values: { masterPart: "Master", axis: "z", angle: 0 } }]);
  await assert.rejects(() => genCase(structural as never, model, s2, "case"), /not 0 or a full turn/);

  const ok = state([{ conditionId: "cyclicLink", smpPath: "Slave", values: { masterPart: "Master", axis: "z", angle: 90 } }]);
  const plan = planCaseMesh(structural as never, model, ok, "case", true);
  assert.equal(plan.shouldWriteMesh, true);
  assert.ok((plan.caseModel.constraints?.length ?? 0) >= 3);
});
