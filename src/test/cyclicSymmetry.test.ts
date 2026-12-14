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
