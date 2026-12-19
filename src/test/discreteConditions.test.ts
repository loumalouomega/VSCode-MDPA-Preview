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

const SQUARE = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 2 0 0
6 3 0 0
7 3 1 0
8 2 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
3 0 5 6 7
4 0 5 7 8
End Elements
Begin SubModelPart A
  Begin SubModelPartNodes
  1
  2
  3
  4
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  End SubModelPartElements
End SubModelPart
Begin SubModelPart B
  Begin SubModelPartNodes
  5
  6
  7
  8
  End SubModelPartNodes
  Begin SubModelPartElements
  3
  4
  End SubModelPartElements
End SubModelPart
`;
const model = parseMdpa(SQUARE) as unknown as import("../parser/types").MdpaModel;

function state(assignments: CaseState["assignments"]): CaseState {
  const s = defaultCaseState(structural.decl);
  s.assignments = [{ conditionId: "parts", smpPath: "A", values: {} }, ...assignments];
  s.materials = [{ smpPath: "A", lawId: "linear_elastic_plane_stress", values: {} }];
  return s;
}

test("spring to ground emits paired elements, a fixed ground node and stiffness properties", () => {
  const r = emitDiscreteConditions(model, [
    { smpPath: "A", conditionId: "spring", values: { stiffness: [0, 0, 1000], damping: [0, 0, 0] } },
  ], { domainSize: 2, rotationDofs: false });
  assert.equal(r.added.length, 1);
  const block = r.model.blocks.find((b) => b.name === "SpringDamperElement2D2N")!;
  assert.equal(block.count, 4);
  assert.equal(block.kind, "Elements");
  // Ground node appended and fixed.
  assert.equal(r.model.nodeCount, 9);
  const disp = r.model.fields.find((f) => f.variable === "DISPLACEMENT")!;
  assert.equal(disp.fixed?.[disp.ids.length - 1], 1);
  const props = r.model.properties!.find((p) => p.id === block.propertyIds![0])!;
  assert.deepEqual(props.variables.NODAL_DISPLACEMENT_STIFFNESS, { kind: "vector", values: [0, 0, 1000] });
  assert.equal("NODAL_DAMPING_RATIO" in props.variables, false);
  const sibling = r.model.subModelParts.find((p) => p.path === "ASpring")!;
  assert.ok(sibling);
});

test("spring between parts pairs nodes by order; count mismatch warns", () => {
  const r = emitDiscreteConditions(model, [
    { smpPath: "A", conditionId: "spring", values: { stiffness: [10, 0, 0], partnerPart: "B" } },
  ], { domainSize: 2, rotationDofs: false });
  const block = r.model.blocks.find((b) => b.name === "SpringDamperElement2D2N")!;
  assert.deepEqual([...block.connectivity], [1, 5, 2, 6, 3, 7, 4, 8]);
  assert.equal(r.warnings.length, 0);
});

test("point mass emits concentrated elements with NODAL_MASS", () => {
  const r = emitDiscreteConditions(model, [
    { smpPath: "A", conditionId: "pointMass", values: { mass: 2.5 } },
  ], { domainSize: 2, rotationDofs: false });
  const block = r.model.blocks.find((b) => b.name === "NodalConcentratedElement2D1N")!;
  assert.equal(block.count, 4);
  const props = r.model.properties!.find((p) => p.id === block.propertyIds![0])!;
  assert.deepEqual(props.variables.NODAL_MASS, { kind: "number", value: 2.5 });
});

test("rigid link writes translation rows (and rotation rows with ROTATION dofs)", () => {
  const plain = emitDiscreteConditions(model, [
    { smpPath: "B", conditionId: "rigidLink", values: { masterPart: "A" } },
  ], { domainSize: 2, rotationDofs: false });
  assert.equal(plain.model.constraints?.length, 3);
  assert.ok(plain.model.constraints!.every((b) => b.variables.length === 2));

  const rot = emitDiscreteConditions(model, [
    { smpPath: "B", conditionId: "rigidLink", values: { masterPart: "A" } },
  ], { domainSize: 2, rotationDofs: true });
  assert.ok(rot.model.constraints!.some((b) => b.variables.includes("ROTATION_Z")));
  // Round-trips through the mdpa writer/parser.
  const text = writeMdpa(rot.model);
  const back = parseMdpa(text) as unknown as import("../parser/types").MdpaModel;
  assert.ok((back.constraints?.length ?? 0) >= 6);
});

test("rigid link onto itself and zero stiffness/mass refuse by name (validate)", async () => {
  const s = state([{ conditionId: "rigidLink", smpPath: "A", values: { masterPart: "A" } }]);
  await assert.rejects(() => genCase(structural as never, model, s, "case"), /cannot be its own master/);
  const s2 = state([{ conditionId: "spring", smpPath: "A", values: { stiffness: [0, 0, 0] } }]);
  await assert.rejects(() => genCase(structural as never, model, s2, "case"), /non-zero stiffness/);
  const s3 = state([{ conditionId: "pointMass", smpPath: "A", values: { mass: 0 } }]);
  await assert.rejects(() => genCase(structural as never, model, s3, "case"), /mass must be positive/);
});

test("planCaseMesh forces a case copy carrying the emitted sibling", () => {
  const s = state([{ conditionId: "pointMass", smpPath: "A", values: { mass: 1 } }]);
  const plan = planCaseMesh(structural as never, model, s, "case", true);
  assert.equal(plan.shouldWriteMesh, true);
  assert.equal(plan.caseStem, "case_case");
  assert.ok(plan.caseModel.blocks.some((b) => b.name === "NodalConcentratedElement2D1N"));
});

test("centrifugal writes per-component VOLUME_ACCELERATION functions", async () => {
  const s = state([{ conditionId: "centrifugal", smpPath: "A", values: { axis: "z", omega: 2 } }]);
  const out = await genCase(structural as never, model, s, "case");
  const doc = JSON.parse(out.projectParameters) as { processes: { loads_process_list: { Parameters: { variable_name: string; value: unknown } }[] } };
  const proc = doc.processes.loads_process_list.find((p) => p.Parameters.variable_name === "VOLUME_ACCELERATION")!;
  assert.deepEqual(proc.Parameters.value, ["4*x", "4*y", 0]);
});

test("generated structural cases wire spring/point-mass element constants, rotation DOFs for springs and collision-free property ids (item 95)", async () => {
  const s = state([
    { conditionId: "spring", smpPath: "A", values: { stiffness: [0, 0, 1000] } },
    { conditionId: "pointMass", smpPath: "A", values: { mass: 2.5 } },
  ]);
  const plan = planCaseMesh(structural as never, model, s, "case", true);
  const out = await genCase(structural as never, plan.caseModel, s, plan.caseStem);
  const pp = JSON.parse(out.projectParameters) as {
    solver_settings: { rotation_dofs: boolean };
    processes: { list_other_processes: { process_name: string; Parameters: { model_part_name: string; variable_name: string; value: unknown } }[] };
  };
  assert.equal(pp.solver_settings.rotation_dofs, true);
  const other = pp.processes.list_other_processes;
  const spring = other.find((p) => p.process_name === "AssignVectorVariableToElementProcess" && p.Parameters.variable_name === "NODAL_DISPLACEMENT_STIFFNESS");
  assert.ok(spring, "spring stiffness is assigned to the emitted elements");
  assert.equal(spring.Parameters.model_part_name, "Structure.ASpring");
  assert.deepEqual(spring.Parameters.value, [0, 0, 1000]);
  const mass = other.find((p) => p.process_name === "AssignScalarVariableToElementsProcess" && p.Parameters.variable_name === "NODAL_MASS");
  assert.ok(mass, "point mass is assigned to the emitted elements");
  assert.equal(mass.Parameters.model_part_name, "Structure.APointMass");
  assert.equal(mass.Parameters.value, 2.5);
  const props = plan.caseModel.properties ?? [];
  assert.equal(new Set(props.map((p) => p.id)).size, props.length);
  assert.ok(props.filter((p) => p.id !== 0).every((p) => p.id > 1), "materials own 1..n, emitted property ids start above them");
  const rotation = plan.caseModel.fields.find((f) => f.variable === "ROTATION");
  assert.ok(rotation, "the synthesized ground node gets ROTATION rows when the spring enables ROTATION DOFs");
  assert.equal(rotation.fixed?.[rotation.ids.length - 1], 1);
});
