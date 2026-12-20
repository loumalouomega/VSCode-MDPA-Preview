import { test } from "node:test";
import assert from "node:assert/strict";
import {
  averageField,
  averageFieldTs,
  type AverageFieldParams,
  type AverageFieldResult,
} from "../parser/fieldCalcHost";
import type { MdpaModel } from "../parser/types";
import { parseMdpaTs } from "../parser/mdpaParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmAverageField;
const opts = { skip: available ? false : "mdpa-core WASM with WasmAverageField not built" };

function near(a: number, b: number, label: string, tol = 1e-8): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function compareResult(got: AverageFieldResult, want: AverageFieldResult, label: string): void {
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

function check(model: MdpaModel, params: AverageFieldParams, label: string): AverageFieldResult {
  const before = JSON.stringify(model);
  const got = averageField(model, params);
  const want = averageFieldTs(model, params);
  compareResult(got, want, label);
  assert.equal(JSON.stringify(model), before, `${label}: input mutated`);
  return got;
}

function patchModel(): MdpaModel {
  return parseMdpaTs(`Begin Nodes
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
4 0 40.0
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
`);
}

test("average field WASM matches TS for scalar and vector fields in both directions and block targets", opts, () => {
  const model = patchModel();
  const cases: AverageFieldParams[] = [
    { variable: "TEMP", direction: "nodalToElemental" },
    { variable: "TEMP", direction: "nodalToElemental", output: "TEMP_E" },
    { variable: "V", direction: "nodalToElemental", output: "V_ELEM" },
    { variable: "V", direction: "nodalToElemental", target: "Conditions", output: "V_COND" },
    { variable: "TEMP", direction: "nodalToElemental", target: "Conditions", output: "T_COND" },
    { variable: "MAT", direction: "elementalToNodal" },
    { variable: "MAT", direction: "elementalToNodal", output: "MAT_N" },
    { variable: "PRES", direction: "elementalToNodal", target: "Conditions", output: "PRES_N" },
  ];
  for (const params of cases) check(model, params, `${params.direction} ${params.variable} ${params.target ?? "Elements"}`);

  const n2e = check(model, { variable: "TEMP", direction: "nodalToElemental" }, "scalar mean");
  assert.deepEqual(Array.from(n2e.model.fields.find((f) => f.kind === "Elemental" && f.variable === "TEMP")!.values), [20, 80 / 3]);
  const e2n = check(model, { variable: "MAT", direction: "elementalToNodal" }, "shared node mean");
  const shared = e2n.model.fields.find((f) => f.kind === "Nodal" && f.variable === "MAT")!;
  const at = (id: number) => shared.values[Array.from(shared.ids).indexOf(id)];
  assert.equal(at(1), 7);
  assert.equal(at(2), 5);
  assert.equal(at(3), 7);
  assert.equal(at(4), 9);
});

test("average field WASM matches TS no-ops, empty results and missing/cell field coverage", opts, () => {
  const model = patchModel();
  for (const params of [
    { variable: "NOPE", direction: "nodalToElemental" as const },
    { variable: "NOPE", direction: "elementalToNodal" as const },
    { variable: "TEMP", direction: "elementalToNodal" as const },
    { variable: "PRES", direction: "nodalToElemental" as const },
  ]) {
    const got = averageField(model, params);
    const want = averageFieldTs(model, params);
    assert.equal(got.computed, 0);
    assert.equal(got.model, model);
    assert.equal(want.model, model);
  }

  // One cell touches a node missing from the Nodal field: it is skipped.
  const sparse: MdpaModel = {
    ...model,
    fields: [{ kind: "Nodal", variable: "TEMP", components: 1, ids: Int32Array.from([1, 2]), values: Float64Array.from([10, 20]) }],
  };
  const skipped = check(sparse, { variable: "TEMP", direction: "nodalToElemental" }, "sparse Nodal skip");
  assert.equal(skipped.computed, 0);
  assert.equal(skipped.model, sparse);

  // Cells whose field rows are partially missing in elementalToNodal only skip those cells.
  const sparseCell: MdpaModel = {
    ...model,
    fields: [{ kind: "Elemental", variable: "MAT", components: 1, ids: Int32Array.from([2]), values: Float64Array.from([9]) }],
  };
  const partial = check(sparseCell, { variable: "MAT", direction: "elementalToNodal" }, "sparse Elemental");
  assert.equal(partial.computed, 3);

  // No Elements block: both directions drop out without changing the model.
  const noElements: MdpaModel = { ...model, blocks: model.blocks.filter((b) => b.kind !== "Elements"), fields: [{ kind: "Nodal", variable: "TEMP", components: 1, ids: Int32Array.from([1]), values: Float64Array.from([1]) }, ...model.fields.filter((f) => f.kind !== "Nodal")] };
  check(noElements, { variable: "TEMP", direction: "nodalToElemental" }, "no Elements");
  check(noElements, { variable: "PRES", direction: "elementalToNodal", target: "Conditions", output: "PN" }, "Conditional only");
});

test("average field WASM matches TS for duplicate entity/node ids and non-finite values", opts, () => {
  const dup = parseMdpaTs(`Begin Nodes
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
1 0 10
2 0 20
3 0 30
4 0 NaN
End NodalData
Begin ElementalData E
1 4
End ElementalData
`);
  // Preserve node 4 explicitly with a NaN value (the MDPA parser skips NaN records).
  const dupFields: MdpaModel = {
    ...dup,
    fields: [
      { kind: "Nodal", variable: "T", components: 1, ids: Int32Array.from([1, 2, 3, 4]), values: Float64Array.from([10, 20, 30, NaN]) },
      { kind: "Elemental", variable: "E", components: 1, ids: Int32Array.from([1]), values: Float64Array.from([4]) },
    ],
  };
  const n2e = check(dupFields, { variable: "T", direction: "nodalToElemental" }, "duplicate cell id overwrite");
  assert.equal(n2e.computed, 1);
  const elem = n2e.model.fields.find((f) => f.kind === "Elemental" && f.variable === "T")!;
  assert.ok(Number.isNaN(elem.values[0]), "mean including NaN stays NaN");
  assert.deepEqual(Array.from(elem.ids), [1]);

  const e2n = check(dupFields, { variable: "E", direction: "elementalToNodal" }, "duplicate cell rows");
  assert.equal(e2n.computed, 3);
  assert.deepEqual(Array.from(e2n.model.fields.find((f) => f.kind === "Nodal" && f.variable === "E")!.ids), [2, 3, 4]);

  // Duplicate source field ids: the last row wins, matching Map.set.
  const dupSource: MdpaModel = {
    ...patchModel(),
    fields: [{ kind: "Nodal", variable: "TEMP", components: 1, ids: Int32Array.from([1, 2, 2, 3, 4]), values: Float64Array.from([10, 20, 200, 30, 40]) }],
  };
  const lastWins = check(dupSource, { variable: "TEMP", direction: "nodalToElemental" }, "duplicate source field ids");
  assert.equal(lastWins.computed, 2);

  const infModel = patchModel();
  infModel.fields = [{ kind: "Nodal", variable: "TEMP", components: 1, ids: Int32Array.from([1, 2, 3, 4]), values: Float64Array.from([10, 20, Infinity, 40]) }];
  const inf = check(infModel, { variable: "TEMP", direction: "nodalToElemental" }, "Infinity preserved");
  assert.equal(inf.model.fields.find((f) => f.kind === "Elemental" && f.variable === "TEMP")!.values[0], Infinity);
});
