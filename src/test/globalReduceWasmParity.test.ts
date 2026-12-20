import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GLOBAL_REDUCTIONS,
  computeGlobal,
  computeGlobalTs,
  globalScopeValues,
  globalScopeValuesTs,
  globalValueCount,
  globalValueCountTs,
  reduceValues,
  reduceValuesTs,
  type GlobalReduction,
} from "../parser/globalReduceHost";
import type { FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.reduceFieldValues;
const opts = {
  skip: available ? false : "mdpa-core WASM with reduceFieldValues not built",
};

function near(a: number, b: number, where: string, tol = 1e-12): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function equalNumber(a: number, b: number, where: string): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  near(a, b, where);
  if (a === 0 && b === 0) assert.ok(Object.is(a, b), `${where}: signed zero ${a} vs ${b}`);
}

function field(
  kind: FieldData["kind"],
  variable: string,
  components: number,
  ids: number[],
  values: ArrayLike<number>
): FieldData {
  return {
    kind,
    variable,
    components,
    ids: Int32Array.from(ids),
    values: values instanceof Float64Array ? values : Float64Array.from(values),
  };
}

function model(fields: FieldData[], globals?: MdpaModel["globals"]): MdpaModel {
  return {
    nodeCount: 8,
    nodeIds: Int32Array.from({ length: 8 }, (_, i) => i + 1),
    coords: new Float32Array(24),
    blocks: [],
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    fields,
    ...(globals ? { globals } : {}),
  };
}

function snapshot(m: MdpaModel): string {
  return JSON.stringify({
    fields: m.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
    })),
    globals: m.globals,
  });
}

test("reduceValues WASM matches TS for every reduction, arrays, gaps, empty input and signed zero", opts, () => {
  const arrays: Array<{ label: string; values: ArrayLike<number> }> = [
    { label: "plain", values: [1, 2, 3, 4] },
    { label: "signed", values: [-5, 2, -1] },
    { label: "gaps", values: [1, Number.NaN, 3, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 4] },
    { label: "empty", values: [] },
    { label: "allNaN", values: [Number.NaN, Number.POSITIVE_INFINITY] },
    { label: "even", values: [10, 0, -2, 7, 3, 1] },
    { label: "float32", values: new Float32Array([1.5, -2.25, 0, 3.75, 1e-7]) },
    { label: "typed", values: Float64Array.from([0, -0, 0, -0, 1, -1]) },
    { label: "arraylike", values: { length: 4, 0: 2, 1: Number.NaN, 2: -4, 3: 8 } as ArrayLike<number> },
  ];
  for (const { label, values } of arrays) {
    for (const reduction of GLOBAL_REDUCTIONS) {
      const got = reduceValues(values, reduction);
      const want = reduceValuesTs(values, reduction);
      equalNumber(got, want, `${label}/${reduction}`);
    }
  }
  // Signed-zero extremes follow minOf/maxOf exactly.
  for (const reduction of ["min", "max", "minAbs", "maxAbs"] as GlobalReduction[]) {
    for (const values of [[-0, 0], [0, -0], [-0, 0, -0], [0, 0]]) {
      const got = reduceValues(values, reduction);
      const want = reduceValuesTs(values, reduction);
      assert.ok(Object.is(got, want), `${reduction} ${values}: ${got} vs ${want}`);
    }
  }
});

test("computeGlobal and globalValueCount WASM match TS for scalar/vector fields, sparsity, non-finite rows and missing sources", opts, () => {
  const scalarValues = [
    4, 1, Number.NaN, 9, 2, Number.POSITIVE_INFINITY, -3, 7,
  ];
  const vectorValues = [
    3, 4, 0,
    0, 0, 0,
    Number.NaN, 1, 2,
    -6, 8, 10,
    1, 2, Number.POSITIVE_INFINITY,
    5, 12, 0,
  ];
  const m = model([
    field("Nodal", "T", 1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], scalarValues),
    field("Nodal", "V", 3, [1, 2, 3, 4, 5, 6], vectorValues),
    field("Elemental", "E", 1, [1, 2, 3], [2, 4, 6]),
    field("Conditional", "C", 1, [1, 2], [1, 2, 3, 4]),
    // Short values and zero rows: rows past the values are gaps; extra values ignored.
    field("Nodal", "SHORT", 1, [1, 2, 3, 4], [1, 5]),
    field("Nodal", "VSHORT", 2, [1, 2, 3], [3, 4, 0]),
    field("Nodal", "EMPTY", 1, [], []),
  ]);
  const before = snapshot(m);
  const specs: Array<{ variable: string; kind: FieldData["kind"] }> = [
    { variable: "T", kind: "Nodal" },
    { variable: "V", kind: "Nodal" },
    { variable: "E", kind: "Elemental" },
    { variable: "C", kind: "Conditional" },
    { variable: "SHORT", kind: "Nodal" },
    { variable: "VSHORT", kind: "Nodal" },
    { variable: "EMPTY", kind: "Nodal" },
    { variable: "NOPE", kind: "Nodal" },
    { variable: "T", kind: "Elemental" },
  ];
  for (const spec of specs) {
    for (const reduction of GLOBAL_REDUCTIONS) {
      const full = { ...spec, reduction };
      equalNumber(
        computeGlobal(m, full),
        computeGlobalTs(m, full),
        `${spec.variable}/${spec.kind}/${reduction}`
      );
      const gotCount = globalValueCount(m, full);
      const wantCount = globalValueCountTs(m, full);
      equalNumber(gotCount, wantCount, `${spec.variable}/${reduction}/count`);
    }
  }
  assert.equal(snapshot(m), before, "input model mutated");
});

test("globalScopeValues WASM matches TS with lowercase keys and missing sources", opts, () => {
  const m = model(
    [
      field("Nodal", "TEMP", 1, [1, 2, 3], [300, 315, 345]),
      field("Nodal", "VEL", 3, [1, 2], [3, 4, 0, 6, 8, 0]),
    ],
    {
      max_TEMP: { variable: "TEMP", kind: "Nodal", reduction: "max" },
      mean_temp: { variable: "TEMP", kind: "Nodal", reduction: "mean" },
      n_VEL: { variable: "VEL", kind: "Nodal", reduction: "count" },
      Missing: { variable: "NOPE", kind: "Nodal", reduction: "sum" },
    }
  );
  const got = globalScopeValues(m);
  const want = globalScopeValuesTs(m);
  assert.deepStrictEqual([...got.keys()], [...want.keys()]);
  for (const [key, value] of want) {
    equalNumber(got.get(key)!, value, `scope/${key}`);
  }
  // Plain values object without globals yields an empty map.
  assert.equal(globalScopeValues(model([])).size, 0);
});
