import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fieldCalcModel,
  fieldCalcModelTs,
  type FieldCalcParams,
  type FieldCalcResult,
} from "../parser/fieldCalcHost";
import type { MdpaModel } from "../parser/types";
import { parseMdpaTs } from "../parser/mdpaParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmFieldCalc;
const opts = { skip: available ? false : "mdpa-core WASM with WasmFieldCalc not built" };

function near(a: number, b: number, label: string, tol = 1e-8): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function compareCalc(got: FieldCalcResult, want: FieldCalcResult, label: string): void {
  assert.equal(got.computed, want.computed, `${label}: computed`);
  assert.equal(got.model.fields.length, want.model.fields.length, `${label}: fields length`);
  for (let i = 0; i < want.model.fields.length; i++) {
    const g = got.model.fields[i];
    const w = want.model.fields[i];
    assert.equal(g.kind, w.kind, `${label}: field[${i}].kind`);
    assert.equal(g.variable, w.variable, `${label}: field[${i}].variable`);
    assert.equal(g.components, w.components, `${label}: field[${i}].components`);
    assert.equal(g.ids.length, w.ids.length, `${label}: field[${i}].ids.length`);
    assert.equal(g.values.length, w.values.length, `${label}: field[${i}].values.length`);
    for (let k = 0; k < w.ids.length; k++) assert.equal(g.ids[k], w.ids[k], `${label}: field[${i}].ids[${k}]`);
    for (let k = 0; k < w.values.length; k++) near(g.values[k], w.values[k], `${label}: field[${i}].values[${k}]`);
  }
}

function check(model: MdpaModel, params: FieldCalcParams, label: string): FieldCalcResult {
  const before = JSON.stringify(model);
  const got = fieldCalcModel(model, params);
  const want = fieldCalcModelTs(model, params);
  compareCalc(got, want, label);
  assert.equal(JSON.stringify(model), before, `${label}: input mutated`);
  return got;
}

const SRC = `Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
End Elements
Begin Conditions LineCondition2D2N
10 0 1 2
End Conditions
Begin NodalData TEMP
1 0 10.0
2 0 20.0
3 0 30.0
4 0 15.0
End NodalData
Begin NodalData V
1 0 (1.0, 2.0, 3.0)
2 0 (4.0, 5.0, 6.0)
3 0 (7.0, 8.0, 9.0)
4 0 (10.0, 11.0, 12.0)
End NodalData
Begin ElementalData MAT
1 5.0
2 9.0
End ElementalData
Begin ConditionalData PRES
10 3.5
End ConditionalData
`;

test("field calculator WASM matches TS across expressions, operators, functions and locations", opts, () => {
  const model = parseMdpaTs(SRC);
  const expressions = [
    "TEMP * 2",
    "temp * 2 + 1",
    "x + y + z",
    "2 ^ 3 ^ 2 + -TEMP ^ 2",
    "sqrt(V_X^2 + V_Y^2) + V_Z",
    "min(TEMP, 20, 50) + max(TEMP, 20, 50)",
    "clamp(TEMP, 15, 25) + abs(-TEMP)",
    "round(TEMP / 7) - floor(-TEMP / 3) + ceil(1.2)",
    "sin(x) + cos(y) + tan(z)",
    "exp(0) + log(1) + pow(2, 3)",
    "TEMP % 7 + (1 + 2) * 3",
    "1 / (TEMP - 10)",
    "sqrt(-1) + 0",
    "min(TEMP)",
  ];
  for (const expr of expressions) {
    check(model, { expr, location: "Nodal", output: "OUT" }, `Nodal ${expr}`);
  }

  check(model, { expr: "x + y", location: "Elemental", output: "SUM_XY" }, "Elemental centroid");
  check(model, { expr: "MAT + x - y", location: "Elemental", output: "M" }, "Elemental reference field");
  check(model, { expr: "PRES * 2 + x", location: "Conditional", output: "C" }, "Conditional location");
  check(model, { expr: "2 * x + 1", location: "Elemental", output: "CONST_COORD" }, "Elemental no fields");
});

test("field calculator WASM matches TS for globals, aliases, replacing outputs and NaN/Infinity rows", opts, () => {
  const model = parseMdpaTs(SRC);
  const withGlobal: MdpaModel = {
    ...model,
    globals: {
      max_t: { variable: "TEMP", kind: "Nodal", reduction: "max" },
      mean_t: { variable: "TEMP", kind: "Nodal", reduction: "mean" },
    },
  };
  const g = check(withGlobal, { expr: "max_t - mean_t + x", location: "Nodal", output: "G" }, "globals");
  near(g.model.fields.find((f) => f.variable === "G")!.values[0], 11.25, "global value");

  // Field-silent entity falls back to a colliding global whose name matches a field.
  const sparse: MdpaModel = {
    ...withGlobal,
    fields: [
      { kind: "Nodal", variable: "MAX_T", components: 1, ids: Int32Array.from([1]), values: Float64Array.from([10]) },
      ...withGlobal.fields,
    ],
  };
  // max_t is not in globals above; use a global actually named like a field via a custom spec.
  sparse.globals = { ...(sparse.globals ?? {}), nope: { variable: "TEMP", kind: "Nodal", reduction: "min" } };
  const sp = check(sparse, { expr: "TEMP * 1", location: "Nodal", output: "SP" }, "sparse/global context");

  const inf = check(model, { expr: "1 / (TEMP - 10)", location: "Nodal", output: "INF" }, "Infinity kept");
  const infField = inf.model.fields.find((f) => f.variable === "INF")!;
  assert.equal(infField.values[0], Infinity);
  assert.equal(inf.computed, 4);

  const allNaN = fieldCalcModel(model, { expr: "sqrt(-1)", location: "Nodal", output: "NAN" });
  const allNaNTs = fieldCalcModelTs(model, { expr: "sqrt(-1)", location: "Nodal", output: "NAN" });
  assert.equal(allNaN.computed, 0);
  assert.equal(allNaN.model, model);
  assert.equal(allNaNTs.model, model);

  // Re-running with the same output replaces rather than duplicates it.
  let next = fieldCalcModel(model, { expr: "TEMP", location: "Nodal", output: "R" }).model;
  next = fieldCalcModel(next, { expr: "TEMP * 2", location: "Nodal", output: "R" }).model;
  assert.equal(next.fields.filter((f) => f.kind === "Nodal" && f.variable === "R").length, 1);
  assert.equal(sp.computed, spWanted(sp, sparse), "sparse parity");
});

function spWanted(got: FieldCalcResult, model: MdpaModel): number {
  return fieldCalcModelTs(model, { expr: "TEMP * 1", location: "Nodal", output: "SP" }).computed;
}

test("field calculator WASM matches TS for field key collisions, duplicate ids, missing nodes and extra components", opts, () => {
  const base = parseMdpaTs(SRC);
  // A later scalar field named V_X overwrites the vector's v_x map, matching valueMaps' out.set order.
  const collision: MdpaModel = {
    ...base,
    fields: [
      ...base.fields,
      { kind: "Nodal", variable: "V_X", components: 1, ids: Int32Array.from([1, 2, 3, 4]), values: Float64Array.from([100, 200, 300, 400]) },
    ],
  };
  const c = check(collision, { expr: "V_X + V_Y", location: "Nodal", output: "COL" }, "field key collision");
  assert.equal(c.computed, 4);

  // Duplicate source ids: the last row wins.
  const dupIds: MdpaModel = {
    ...base,
    fields: [{ kind: "Nodal", variable: "TEMP", components: 1, ids: Int32Array.from([1, 2, 2, 3, 4]), values: Float64Array.from([1, 2, 20, 30, 40]) }],
  };
  check(dupIds, { expr: "TEMP + x", location: "Nodal", output: "DUP" }, "duplicate source ids");

  // Four-component vector exposes only the first three components.
  const four: MdpaModel = {
    ...base,
    fields: [{ kind: "Nodal", variable: "Q", components: 4, ids: Int32Array.from([1, 2, 3, 4]), values: Float64Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) }],
  };
  check(four, { expr: "Q_X + Q_Y + Q_Z", location: "Nodal", output: "QSUM" }, "4-component vector");

  // Duplicate Elemental entity id overwrites the cell's nodes in place; missing node references skip in centroid sum.
  const cells = parseMdpaTs(`Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
1 0 2 3 4
End Elements
Begin NodalData T
1 0 1
2 0 2
3 0 3
4 0 4
End NodalData
`);
  const ce = check(cells, { expr: "x + y", location: "Elemental", output: "E" }, "duplicate Elemental id");
  // Map.set keeps the first key position but overwrites the node list with the second cell (2,3,4).
  assert.deepEqual(Array.from(ce.model.fields.find((f) => f.variable === "E")!.ids), [1]);
  near(ce.model.fields.find((f) => f.variable === "E")!.values[0], 4 / 3, "overwritten cell centroid");
  const missingRef: MdpaModel = {
    ...base,
    blocks: [{
      kind: "Elements", name: "E", vtkCellType: 5, count: 1, stride: 3,
      entityIds: Int32Array.from([7]), connectivity: Int32Array.from([1, 99, 3]),
    }],
  };
  const mr = check(missingRef, { expr: "x * 10 + y", location: "Elemental", output: "MR" }, "missing node in centroid");
  const expectedX = ((0 + 1) / 3) * 10 + (0 + 1) / 3;
  near(mr.model.fields.find((f) => f.variable === "MR")!.values[0], expectedX, "missing node centroid");
});

test("field calculator WASM matches TS refusal messages", opts, () => {
  const model = parseMdpaTs(SRC);
  const cases: [FieldCalcParams, RegExp][] = [
    [{ expr: "TEMP +* 2", location: "Nodal", output: "X" }, /Unexpected end|Expected a number/],
    [{ expr: "MAT + 1", location: "Nodal", output: "X" }, /Unknown name "MAT"/],
    [{ expr: "frobnicate(1)", location: "Nodal", output: "X" }, /Unknown function "frobnicate/],
    [{ expr: "clamp(1, 2)", location: "Nodal", output: "X" }, /expects 3 argument/],
    [{ expr: "", location: "Nodal", output: "X" }, /Empty expression/],
  ];
  for (const [params, re] of cases) {
    let hostMsg = "";
    let tsMsg = "";
    try { fieldCalcModel(model, params); assert.fail("host did not throw"); }
    catch (err) { hostMsg = err instanceof Error ? err.message : String(err); }
    try { fieldCalcModelTs(model, params); assert.fail("TS did not throw"); }
    catch (err) { tsMsg = err instanceof Error ? err.message : String(err); }
    assert.match(hostMsg, re);
    assert.equal(hostMsg, tsMsg);
  }
});
