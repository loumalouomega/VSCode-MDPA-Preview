// The four generation fixes found by solving the GiDInterface-transcribed flow
// problemtypes (roadmap item 116). scripts/verify-gid-flows/run.mjs is the solver half.
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseMdpa } from "../parser/mdpaParser";
import { planCaseMesh } from "../problemtype/caseMesh";
import { generateCase } from "../problemtype/generate";
import { defaultCaseState } from "../problemtype/api";
import { buoyancy } from "../problemtype/builtins/buoyancy";
import { compressibleFluid } from "../problemtype/builtins/compressibleFluid";
import { embeddedFluid } from "../problemtype/builtins/embeddedFluid";
import { fluid } from "../problemtype/builtins/fluid";
import { freeSurface } from "../problemtype/builtins/freeSurface";
import type { CaseState, JsonObject } from "../problemtype/types";

const SQUARE = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
End Elements
Begin SubModelPart Parts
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
Begin SubModelPart Edge
Begin SubModelPartNodes
1
2
End SubModelPartNodes
End SubModelPart
Begin NodalData DISTANCE
1 0 -1.0
2 0 2.0
3 0 2.0
4 0 -1.0
End NodalData
`;

const assign = (conditionId: string, smpPath: string, values: CaseState["assignments"][number]["values"] = {}) => ({ conditionId, smpPath, values });

test("compressible 2D momentum leaves Z unset, is not fixed by default, and adaptive stepping writes no time_step", async () => {
  const model = parseMdpa(SQUARE);
  const state = defaultCaseState(compressibleFluid.decl);
  state.assignments = [assign("parts", "Parts"), assign("initialMomentum", "Parts", { value: [12, 0, 0] })];
  state.materials = [{ smpPath: "Parts", lawId: "newtonian_2d", values: {} }];
  const out = await generateCase(compressibleFluid, model, state, "case");
  const params = JSON.parse(out.projectParameters) as JsonObject;
  const processes = params.processes as Record<string, JsonObject[]>;
  const momentum = processes.initial_conditions_process_list[0].Parameters as JsonObject;
  assert.deepEqual(momentum.value, [12, 0, null]);
  assert.deepEqual(momentum.constrained, [false, false, false]);
  const solver = params.solver_settings as JsonObject;
  assert.equal((solver.time_stepping as JsonObject).time_step, undefined);

  state.values.problem.timeStepMode = "fixed";
  const fixed = await generateCase(compressibleFluid, model, state, "case");
  const stepping = ((JSON.parse(fixed.projectParameters) as JsonObject).solver_settings as JsonObject).time_stepping as JsonObject;
  assert.equal(stepping.time_step, 1e-4);
});

test("embedded fluid writes the case mesh with DISTANCE negated unless it already follows the GiD sign", () => {
  const model = parseMdpa(SQUARE);
  const state = defaultCaseState(embeddedFluid.decl);
  const flipped = planCaseMesh(embeddedFluid, model, state, "case", true);
  assert.equal(flipped.shouldWriteMesh, true);
  assert.equal(flipped.caseStem, "case_case");
  const distance = flipped.caseModel.fields.find((f) => f.variable === "DISTANCE")!;
  assert.deepEqual(Array.from(distance.values), [1, -2, -2, 1]);
  assert.deepEqual(Array.from(model.fields.find((f) => f.variable === "DISTANCE")!.values), [-1, 2, 2, -1], "the source model is untouched");

  state.values.problem.distanceConvention = "negativeInFluid";
  const kept = planCaseMesh(embeddedFluid, model, state, "case", true);
  assert.deepEqual(Array.from(kept.caseModel.fields.find((f) => f.variable === "DISTANCE")!.values), [-1, 2, 2, -1]);
});

test("a fluid case that fixes no pressure warns; an outlet silences it", async () => {
  const model = parseMdpa(SQUARE);
  for (const runtime of [fluid, buoyancy]) {
    const state = defaultCaseState(runtime.decl);
    state.assignments = [assign("parts", "Parts"), assign("noSlip", "Edge")];
    state.materials = [{ smpPath: "Parts", lawId: "newtonian_2d", values: {} }];
    const open = await generateCase(runtime, model, state, "case");
    assert.ok(open.warnings.some((w) => w.includes("No condition fixes the pressure")), runtime.decl.id);
    state.assignments.push(assign("outlet", "Edge", { value: 0, hydrostatic: false }));
    const pinned = await generateCase(runtime, model, state, "case");
    assert.ok(!pinned.warnings.some((w) => w.includes("No condition fixes the pressure")), runtime.decl.id);
  }
});

test("free surface names the problem after its model part and applies gravity as BODY_FORCE", async () => {
  const model = parseMdpa(SQUARE);
  const state = defaultCaseState(freeSurface.decl);
  state.assignments = [assign("parts", "Parts")];
  const out = await generateCase(freeSurface, model, state, "dam");
  const params = JSON.parse(out.projectParameters) as JsonObject;
  assert.equal((params.problem_data as JsonObject).problem_name, "FluidModelPart");
  const others = (params.processes as Record<string, JsonObject[]>).list_other_processes;
  const body = others.map((p) => p.Parameters as JsonObject).find((p) => p.variable_name === "BODY_FORCE")!;
  assert.deepEqual(body.value, [0, -9.81, 0]);
  assert.equal(body.model_part_name, "FluidModelPart.Parts");
});
