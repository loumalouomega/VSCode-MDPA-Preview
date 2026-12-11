import { test } from "node:test";
import assert from "node:assert/strict";

import { parseMdpa } from "../parser/mdpaParser";
import { generateCase } from "../problemtype/generate";
import { defaultCaseState } from "../problemtype/api";
import { structural } from "../problemtype/builtins/structural";
import { parseStepTable, stepTableProblems, stepTableText, stepTableTimeStepping } from "../problemtype/stepTable";

test("step tables parse and validate row by row", () => {
  assert.deepEqual(parseStepTable("0,0.1; 1,0.05").rows, [
    [0, 0.1],
    [1, 0.05],
  ]);
  assert.throws(() => parseStepTable("0,0.1; 0.5"), /row 2/);
  assert.throws(() => parseStepTable("0,0"), /constant step/);
  assert.throws(() => parseStepTable("0,0.1; 1,0"), /non-positive step/);
  assert.throws(() => parseStepTable("1,0.1; 0.5,0.05"), /does not increase on row 1/);
});

test("stepTableProblems names the row and stays quiet without a table", () => {
  assert.deepEqual(stepTableProblems("Time-step table", undefined), []);
  assert.deepEqual(stepTableProblems("Time-step table", 0.1), []);
  assert.deepEqual(stepTableProblems("Time-step table", { table: "" }), []);
  assert.deepEqual(stepTableProblems("Time-step table", { table: "0,0.1; 1,0.05" }), []);
  const [problem] = stepTableProblems("Time-step table", { table: "0,0.1; x,0.05" });
  assert.match(problem, /Time-step table: row 2/);
});

test("stepTableText reads the marker and plain text, nothing else", () => {
  assert.equal(stepTableText({ table: "0,0.1" }), "0,0.1");
  assert.equal(stepTableText("0,0.1"), "0,0.1");
  assert.equal(stepTableText(0.1), undefined);
  assert.equal(stepTableText({ table: "  " }), undefined);
  assert.equal(stepTableText(undefined), undefined);
});

test("stepTableTimeStepping replaces the fixed step only when a table is set", () => {
  assert.deepEqual(stepTableTimeStepping(undefined, 0.1), { time_step: 0.1 });
  assert.deepEqual(stepTableTimeStepping(0, 0.1), { time_step: 0.1 });
  assert.deepEqual(stepTableTimeStepping({ table: "0,0.1; 2,0.05" }, 0.1), {
    time_step_table: [
      [0, 0.1],
      [2, 0.05],
    ],
  });
  assert.throws(() => stepTableTimeStepping({ table: "0,0" }, 0.1), /constant step/);
});

test("generateCase writes the matrix and omits the fixed step when a table is set", async () => {
  const model = parseMdpa(`Begin Properties 0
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
`);
  const withTable = defaultCaseState(structural.decl);
  withTable.values.problem = { solverType: "dynamic", timeStepTable: { table: "0,0.1; 2,0.05" } };
  const generated = await generateCase(structural, model, withTable, "m");
  const doc = JSON.parse(generated.projectParameters) as {
    solver_settings: { time_stepping: Record<string, unknown> };
  };
  assert.deepEqual(doc.solver_settings.time_stepping, { time_step_table: [[0, 0.1], [2, 0.05]] });
  const plain = defaultCaseState(structural.decl);
  plain.values.problem = { solverType: "dynamic" };
  const generatedPlain = await generateCase(structural, model, plain, "m");
  const docPlain = JSON.parse(generatedPlain.projectParameters) as {
    solver_settings: { time_stepping: Record<string, unknown> };
  };
  assert.ok("time_step" in docPlain.solver_settings.time_stepping);
  assert.ok(!("time_step_table" in docPlain.solver_settings.time_stepping));
});

test("generateCase refuses a bad step table naming the row", async () => {
  const model = parseMdpa(`Begin Properties 0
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
`);
  const bad = defaultCaseState(structural.decl);
  bad.values.problem = { solverType: "dynamic", timeStepTable: { table: "0,0.1; 0.5" } };
  await assert.rejects(generateCase(structural, model, bad, "m"), /row 2/);
});
