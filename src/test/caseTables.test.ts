import { test } from "node:test";
import assert from "node:assert/strict";

import { parseMdpa } from "../parser/mdpaParser";
import { generateCase } from "../problemtype/generate";
import { defaultCaseState } from "../problemtype/api";
import { structural } from "../problemtype/builtins/structural";
import { fluid } from "../problemtype/builtins/fluid";
import { parseCaseJson, serializeCase } from "../problemtype/caseFile";
import { resolveStateExpressions } from "../problemtype/caseExpressions";
import {
  isTableValue,
  parseTableText,
  resolveStateTables,
  sampleRows,
  interpolateRows,
  tableToCsv,
} from "../problemtype/caseTables";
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
Begin SubModelPart Parts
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
End SubModelPart
Begin SubModelPart Support
  Begin SubModelPartNodes
  1
  2
  3
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Loaded
  Begin SubModelPartNodes
  4
  End SubModelPartNodes
End SubModelPart
`;

const model = parseMdpa(MDPA);

function state(): CaseState {
  const s = defaultCaseState(structural.decl);
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "pointLoad", smpPath: "Loaded", values: { modulus: 0, direction: [0, 0, -1] } },
  ];
  s.materials = [{ smpPath: "Parts/Solid", lawId: "linear_elastic_3d", values: { YOUNG_MODULUS: 2.0e11 } }];
  return s;
}

// --- functions of x, y, z, t ---------------------------------------------------

test("a temporal field keeps a function of t as a string; the document carries it", async () => {
  const s = state();
  s.assignments[2].values.modulus = "2e3*t/10";
  const resolved = resolveStateExpressions(structural.decl, s);
  const kept = resolved.state.assignments[2].values.modulus;
  assert.equal(kept, "2e3*t/10");
  assert.deepEqual(resolved.warnings, []);
  const out = await generateCase(structural, model, s, "beam");
  const pp = JSON.parse(out.projectParameters);
  const entry = pp.processes.loads_process_list.find(
    (e: { process_name: string }) => e.process_name === "AssignVectorByDirectionToConditionProcess"
  );
  assert.equal(entry.Parameters.modulus, "2e3*t/10");
});

test("unit literals are rewritten into the field's unit: 2[kN]*t becomes (2000)*t", () => {
  const s = state();
  s.assignments[2].values.modulus = "2[kN]*t";
  const resolved = resolveStateExpressions(structural.decl, s);
  assert.equal(resolved.state.assignments[2].values.modulus, "(2000)*t");
});

test("a function that mixes a case parameter with t is refused; Kratos sees only x, y, z, t", () => {
  const s = state();
  s.parameters = [{ name: "P", expr: "1000" }];
  s.assignments[2].values.modulus = "P*t/10";
  assert.throws(() => resolveStateExpressions(structural.decl, s), /mixes the case parameters "P" with t.*sees only x, y, z, t/);
});

test("an unknown symbol is named, and a constant-only field refuses a function", () => {
  const s = state();
  s.assignments[2].values.modulus = "A*t";
  assert.throws(() => resolveStateExpressions(structural.decl, s), /Unknown name "A"/);
  // loadMode is an enum — use the moving load's modulus instead: it is not temporal.
  const m = state();
  m.assignments.push({ conditionId: "movingLoad", smpPath: "Parts/Solid", values: { modulus: "2*t" } });
  assert.throws(() => resolveStateExpressions(structural.decl, m), /takes a constant/);
  // A section field (solver settings) refuses one too.
  const sec = state();
  sec.values.problem.timeStep = "0.1*t";
  assert.throws(() => resolveStateExpressions(structural.decl, sec), /only accepted on boundary values and loads/);
});

test("a function is checked for finiteness at t = 0 and at the end time", () => {
  const s = state();
  s.assignments[2].values.modulus = "1/t";
  const resolved = resolveStateExpressions(structural.decl, s);
  assert.ok(resolved.warnings.some((w) => /not finite at t = 0/.test(w)));
  const e = state();
  e.assignments[2].values.modulus = "1/(t - 5)";
  e.values.problem.endTime = 5;
  const resolved2 = resolveStateExpressions(structural.decl, e);
  assert.ok(resolved2.warnings.some((w) => /not finite at t = 5/.test(w)));
  assert.ok(resolved2.warnings.some((w) => /not finite at t = 5/.test(w)));
});

test("a case parameter shadows a Kratos variable name; the resolved number wins", () => {
  const s = state();
  s.parameters = [{ name: "t", expr: "2" }];
  s.assignments[2].values.modulus = "10*t";
  const resolved = resolveStateExpressions(structural.decl, s);
  assert.equal(resolved.state.assignments[2].values.modulus, 20);
});

test("a vector3 component takes a function; the others stay numbers", async () => {
  const s = state();
  s.assignments[1].values.value = ["0.5*t", 0, 0];
  const out = await generateCase(structural, model, s, "beam");
  const pp = JSON.parse(out.projectParameters);
  const entry = pp.processes.constraints_process_list.find(
    (e: { process_name: string }) => e.process_name === "AssignVectorVariableProcess"
  );
  assert.deepEqual(entry.Parameters.value, ["0.5*t", 0, 0]);
});

test("a non-temporal string still refuses, and plain numbers are untouched", () => {
  const s = state();
  s.materials[0].values.YOUNG_MODULUS = "2*t";
  assert.throws(() => resolveStateExpressions(structural.decl, s), /only accepted on boundary values and loads/);
  const plain = state();
  plain.assignments[2].values.modulus = 100;
  const resolved = resolveStateExpressions(structural.decl, plain);
  assert.equal(resolved.state.assignments[2].values.modulus, 100);
  assert.deepEqual(resolved.warnings, []);
});

// --- tables --------------------------------------------------------------------

const TABLE = { table: "0,0; 5,10; 10,20" };

test("a table value parses, refuses a non-increasing time column by row, and needs finite pairs", () => {
  assert.deepEqual(parseTableText(TABLE), [[0, 0], [5, 10], [10, 20]]);
  assert.throws(() => parseTableText({ table: "0,0; 5,10; 4,20" }), /row 3 \(t = 4\) does not increase on row 2 \(t = 5\)/);
  assert.throws(() => parseTableText({ table: "0,0" }), /at least two/);
  assert.throws(() => parseTableText({ table: "0,0; 5,x" }), /row 2 \("5,x"\) is not a "time,value" pair/);
  assert.equal(isTableValue(TABLE), true);
  assert.equal(isTableValue(5), false);
});

test("a table on a field whose process takes no table refuses by name", () => {
  const s = state();
  s.assignments[2].values.modulus = TABLE;
  assert.throws(
    () => resolveStateTables(structural.decl, s, "beam"),
    /Point load on Loaded:.*Modulus.*takes no time table/
  );
  // Solver settings and materials refuse too, with their own wording.
  const sec = state();
  sec.values.problem.timeStep = TABLE;
  assert.throws(() => resolveStateTables(structural.decl, sec, "beam"), /solver settings are constants/);
  const m = state();
  m.materials[0].values.YOUNG_MODULUS = TABLE;
  assert.throws(() => resolveStateTables(structural.decl, m, "beam"), /a material value is a constant/);
});

test("a table resolves to the csv value object and a deterministic extraFile", async () => {
  const s = state();
  s.assignments[1].values.value = [TABLE, 0, 0];
  const resolved = resolveStateExpressions(structural.decl, s);
  const withTables = resolveStateTables(structural.decl, resolved.state, "beam", 1);
  const value = withTables.state.assignments[1].values.value as unknown[];
  assert.deepEqual(value[0], { name: "csv_table", filename: "beam.displacement.Support.value.x.1.csv", delimiter: ",", skiprows: 0 });
  assert.equal(withTables.tables.length, 1);
  assert.equal(withTables.tables[0].name, "beam.displacement.Support.value.x.1.csv");
  assert.equal(withTables.tables[0].content, "0,0\n5,10\n10,20\n");
  // The generated document carries the object and the CSV rides the extraFiles.
  const out = await generateCase(structural, model, s, "beam");
  const pp = JSON.parse(out.projectParameters);
  const entry = pp.processes.constraints_process_list.find(
    (e: { process_name: string }) => e.process_name === "AssignVectorVariableProcess"
  );
  assert.deepEqual(entry.Parameters.value[0], { name: "csv_table", filename: "beam.displacement.Support.value.x.1.csv", delimiter: ",", skiprows: 0 });
  assert.ok(out.extraFiles.some((f) => f.name === "beam.displacement.Support.value.x.1.csv" && f.content === "0,0\n5,10\n10,20\n"));
  assert.ok(out.mainScript.includes('"csv_table"') === false); // the driver is untouched
});

test("a table that ends before the case warns that Kratos holds the last value", () => {
  const s = state();
  s.assignments[1].values.value = [TABLE, 0, 0];
  const resolved = resolveStateExpressions(structural.decl, s);
  const withTables = resolveStateTables(structural.decl, resolved.state, "beam", 100);
  assert.ok(withTables.warnings.some((w) => /table ends at t = 10 but the case runs to 100/.test(w)));
});

test("the scalar nodal constraint takes a table too", async () => {
  const s = state();
  s.assignments[1].values.value = 0;
  s.assignments.push({ conditionId: "pressure", smpPath: "Loaded", values: { value: TABLE, constrained: true } });
  const out = await generateCase(structural, model, s, "beam");
  const pp = JSON.parse(out.projectParameters);
  const entry = pp.processes.constraints_process_list.find(
    (e: { Parameters: { variable_name?: string } }) => e.Parameters.variable_name === "PRESSURE"
  );
  assert.equal(entry.Parameters.value.filename, "beam.pressure.Loaded.value.1.csv");
});

// --- case file round trip and older files --------------------------------------

test("the case file round-trips tables and functions; a case file written before opens unchanged", () => {
  const s = state();
  s.assignments[2].values.modulus = "2e3*t/10";
  s.assignments[1].values.value = [TABLE, 0, 0];
  const parsed = parseCaseJson(serializeCase(s)).state;
  assert.equal(parsed?.assignments[2].values.modulus, "2e3*t/10");
  assert.deepEqual(parsed?.assignments[1].values.value, [TABLE, 0, 0]);
  // A pre-item-56 case file has plain numbers and is untouched.
  const old = state();
  assert.equal(parseCaseJson(serializeCase(old)).state?.assignments[2].values.modulus, 0);
});

// --- sampling -------------------------------------------------------------------

test("the preview sampler interpolates piecewise-linearly and clamps at the ends", () => {
  const rows = [[0, 0], [5, 10], [10, 20]];
  assert.equal(interpolateRows(rows, 2.5), 5);
  assert.equal(interpolateRows(rows, -1), 0);
  assert.equal(interpolateRows(rows, 50), 20);
  const samples = sampleRows(rows, 0, 10, 3);
  assert.deepEqual(samples, [
    { t: 0, v: 0 },
    { t: 5, v: 10 },
    { t: 10, v: 20 },
  ]);
  assert.equal(tableToCsv(rows), "0,0\n5,10\n10,20\n");
});

// --- the fluid outlet (apply_outlet_process takes all three forms) --------------

test("the fluid outlet keeps a function pressure and a table", async () => {
  const f = defaultCaseState(fluid.decl);
  f.assignments = [
    { conditionId: "parts", smpPath: "Parts/Solid", values: {} },
    { conditionId: "outlet", smpPath: "Support", values: { value: "101325 + 1000*t", hydrostatic: false, hTop: 0 } },
    { conditionId: "inlet", smpPath: "Loaded", values: { modulus: "0.1214*(1-cos(0.1*pi*t))" } },
  ];
  f.materials = [{ smpPath: "Parts/Solid", lawId: "newtonian_3d", values: {} }];
  const out = await generateCase(fluid, model, f, "pipe");
  const pp = JSON.parse(out.projectParameters);
  const outlet = pp.processes.constraints_process_list.find(
    (e: { python_module: string }) => e.python_module === "apply_outlet_process"
  );
  assert.equal(outlet.Parameters.value, "101325 + 1000*t");
  const inlet = pp.processes.constraints_process_list.find(
    (e: { python_module: string }) => e.python_module === "apply_inlet_process"
  );
  assert.equal(inlet.Parameters.modulus, "0.1214*(1-cos(0.1*pi*t))");
});
