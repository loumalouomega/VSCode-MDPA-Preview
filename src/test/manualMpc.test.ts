import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCommandLine } from "../parser/commandParse";
import { parseMdpa } from "../parser/mdpaParser";
import { writeMdpa, writeMdpaTs } from "../parser/writers/mdpaWriter";
import { createConstraintModel, deleteConstraintsModel } from "../parser/constraintOps";
import { describeConstraint, buildConstraintLinks } from "../parser/constraintLinks";
import { opRecordFromMessage, applyOp } from "../parser/operations";

const base = parseMdpa(`Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
End Nodes
Begin SubModelPart Pins
Begin SubModelPartNodes
1
2
3
End SubModelPartNodes
End SubModelPart
`);
const p = { slave: 3, variable: "DISPLACEMENT_X", masters: [1, 1],
  masterVariables: ["DISPLACEMENT_Y", "DISPLACEMENT_X"], weights: [0.5, -2], constant: 3, part: "Pins" };

test("manual MPC from the editor survives both writers, inspect and deletion", () => {
  const rec = opRecordFromMessage({ type: "applyOp", op: "createConstraint", ...p });
  assert.ok(rec);
  const { model } = applyOp(base, rec);
  assert.equal(base.constraints?.length ?? 0, 0);
  assert.equal(writeMdpa(model), writeMdpaTs(model));
  const parsed = parseMdpa(writeMdpa(model));
  assert.deepEqual(parsed.constraints![0].variables, [p.variable, ...p.masterVariables]);
  assert.deepEqual([...parsed.subModelParts[0].constraintIds], [1]);
  assert.equal(buildConstraintLinks(parsed).segments, 2);
  assert.match(describeConstraint(parsed, 1)!.lines[0], /DISPLACEMENT_X\(3\) = 0.5 × DISPLACEMENT_Y\(1\) − 2 × DISPLACEMENT_X\(1\) \+ 3/);
  assert.equal(deleteConstraintsModel(parsed, [1]).model.subModelParts[0].constraintIds.length, 0);
});

test("MPC validation works per DOF, including cycles through another node", () => {
  const { model } = createConstraintModel(base, p);
  assert.throws(() => createConstraintModel(model, p), /already constrained/);
  assert.throws(() => createConstraintModel(base, { ...p, constant: Infinity }), /finite/);
  assert.throws(() => createConstraintModel(base, { ...p, masterVariables: ["X"] }), /one variable/);
  assert.throws(() => createConstraintModel(base, { ...p, masterVariables: ["X", "X"] }), /distinct/);
  assert.throws(() => createConstraintModel(base, { ...p, masters: [1, 3] }), /own master/);
  const next = createConstraintModel(model, { slave: 2, variable: p.variable, masters: [3], weights: [1] });
  assert.throws(() => createConstraintModel(next.model, { slave: 1, variable: p.variable, masters: [2], weights: [1] }), /cycle/);
  assert.equal(createConstraintModel(base, { ...p, masters: [3, 1] }).id, 1);
  assert.equal(opRecordFromMessage({ ...p, op: "createConstraint", masterVariables: [null, 1] }), undefined);
});

test("the documented command keeps repeated master IDs in component order", () => {
  const result = parseCommandLine("createConstraint slave=3 masters=1,1 weights=0.5,-2 variable=DISPLACEMENT_X masterVariables=DISPLACEMENT_Y,DISPLACEMENT_X constant=3 part=Pins");
  assert.ok(result.ok);
  const step = result.steps[0];
  assert.ok(step.kind === "op");
  assert.deepEqual(opRecordFromMessage(step.message), { op: "createConstraint", ...p });
});
