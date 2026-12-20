import { test } from "node:test";
import assert from "node:assert/strict";
import {
  convertFieldUnits,
  convertFieldUnitsTs,
  type ConvertFieldUnitsOutcome,
  type ConvertFieldUnitsParams,
} from "../parser/fieldDimensionsHost";
import { KINEMATIC_PRESSURE, PRESSURE } from "../parser/fieldDimensions";
import type { FieldData } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmFieldConvertUnits;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmFieldConvertUnits not built",
};

function near(a: number, b: number, where: string, tol = 1e-13): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function source(
  ids: number[],
  values: number[],
  extra: Partial<FieldData> = {}
): FieldData {
  return {
    kind: "Elemental",
    variable: "p",
    components: 1,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
    dimensions: { exponents: [...KINEMATIC_PRESSURE] },
    ...extra,
  };
}

function rhoField(
  ids: number[],
  values: number[],
  extra: Partial<FieldData> = {}
): FieldData {
  return {
    kind: "Elemental",
    variable: "RHO",
    components: 1,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
    dimensions: { exponents: [1, -3, 0, 0, 0, 0, 0] },
    ...extra,
  };
}

function snapshot(fields: readonly FieldData[]): string {
  return JSON.stringify(
    fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      dimensions: f.dimensions,
      provenance: f.provenance,
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
    }))
  );
}

function compareOutcome(
  got: ConvertFieldUnitsOutcome,
  want: ConvertFieldUnitsOutcome,
  label: string
): void {
  assert.equal(got.changed, want.changed, `${label}: changed`);
  assert.equal(got.message, want.message, `${label}: message`);
  assert.equal(got.fields.length, want.fields.length, `${label}: fields length`);
  for (let fi = 0; fi < want.fields.length; fi++) {
    const g = got.fields[fi];
    const w = want.fields[fi];
    assert.equal(g.kind, w.kind, `${label}: field[${fi}].kind`);
    assert.equal(g.variable, w.variable, `${label}: field[${fi}].variable`);
    assert.equal(g.components, w.components, `${label}: field[${fi}].components`);
    assert.deepStrictEqual(g.dimensions, w.dimensions, `${label}: field[${fi}].dimensions`);
    assert.equal(g.provenance, w.provenance, `${label}: field[${fi}].provenance`);
    assert.deepStrictEqual(Array.from(g.ids), Array.from(w.ids), `${label}: field[${fi}].ids`);
    assert.equal(g.values.length, w.values.length, `${label}: field[${fi}].values length`);
    for (let i = 0; i < w.values.length; i++) {
      near(g.values[i], w.values[i], `${label}: field[${fi}].values[${i}]`);
    }
  }
}

function check(
  fields: readonly FieldData[],
  params: ConvertFieldUnitsParams,
  label: string
): ConvertFieldUnitsOutcome {
  const before = snapshot(fields);
  const got = convertFieldUnits(fields, params);
  const want = convertFieldUnitsTs(fields, params);
  compareOutcome(got, want, label);
  assert.equal(snapshot(fields), before, `${label}: input mutated`);
  return got;
}

test("convertFieldUnits WASM matches TS for scalar densities, duplicate ids, custom output/reference and re-runs", opts, () => {
  const ids = [10, 20, 10, 30, 20, 40];
  const values = [1, 2, 3, 4, 5, 6];
  const src = source(ids, values);
  const other: FieldData = {
    kind: "Nodal",
    variable: "T",
    components: 1,
    ids: Int32Array.from([1, 2]),
    values: Float64Array.from([7, 8]),
  };
  const fields = [other, src];

  const basic = check(fields, { variable: "p", density: 1.2, reference: "gauge" }, "basic scalar density");
  assert.equal(basic.changed, true);
  assert.deepStrictEqual(Array.from(basic.fields[2].ids), [10, 20, 30, 40]);
  // Last duplicate row wins for the value.
  near(basic.fields[2].values[0], 3.5999999999999996, "duplicate last row");
  assert.deepStrictEqual(basic.fields[2].dimensions, {
    exponents: [...PRESSURE],
    reference: "gauge",
    convertedFrom: { variable: "p", density: 1.2 },
  });

  check(fields, { variable: "p", density: 2, output: "p_abs", reference: "absolute" }, "custom output/reference");
  check([source([1, 2, 3], [0, -0, 5])], { variable: "p", density: 3 }, "signed zero");
  // Short source values and extra trailing values.
  check([source([1, 2, 3, 4], [2, 4])], { variable: "p", density: 2 }, "short source values");
  check([source([1, 2], [2, 4, 9, 10])], { variable: "p", density: 2 }, "extra source values");
  check(
    [source([1, 2, 3], [1, Number.NaN, Number.POSITIVE_INFINITY])],
    { variable: "p", density: 2 },
    "non-finite source values"
  );

  // Re-running with the same density replaces; a conflicting one refuses.
  const rerun = check(basic.fields, { variable: "p", density: 1.2 }, "idempotent rerun");
  assert.equal(rerun.changed, true);
  assert.equal(rerun.fields.filter((f) => f.variable === "p_Pa").length, 1);
  const conflict = check(basic.fields, { variable: "p", density: 998 }, "conflicting rerun");
  assert.equal(conflict.changed, false);
  assert.match(conflict.message, /already converted with density 1\.2/);
});

test("convertFieldUnits WASM matches TS for density-field products, order, gaps, duplicate/invalid rows and undimensioned density", opts, () => {
  // Density order differs from source order; duplicate density rows with invalid
  // rows in between keep the last valid value; output ids follow density order.
  const src = source([10, 20, 10, 30, 40, 50], [1, 2, 3, 4, 5, 6]);
  const rho = rhoField(
    [30, 10, 20, 10, 50, 30, 99],
    [7, 8, -1, 3, Number.NaN, 4, 2]
  );
  const out = check([src, rho], { variable: "p", densityField: { variable: "RHO" } }, "density field order/duplicates");
  assert.equal(out.changed, true);
  const derived = out.fields.find((f) => f.variable === "p_Pa")!;
  assert.deepStrictEqual(Array.from(derived.ids), [30, 10]);
  near(derived.values[0], 4 * 4, "rho 30 last valid");
  near(derived.values[1], 3 * 3, "rho 10 last valid");
  assert.match(out.message, /stayed gaps/);
  assert.deepStrictEqual(derived.dimensions?.convertedFrom, { variable: "p", densityField: "RHO" });

  // Undimensioned density is accepted on the caller's word.
  const bareRho = rhoField([1, 2], [2, 3], { dimensions: undefined });
  const bare = check([source([1, 2, 3], [4, 5, 6]), bareRho], { variable: "p", densityField: { variable: "RHO" } }, "undimensioned density");
  assert.match(bare.message, /taken on your word/);

  // Gaps on both sides, short/extra arrays and duplicate source rows.
  check(
    [source([1, 2, 2, 4], [10, 20, 30]), rhoField([4, 1, 3], [2, 4])],
    { variable: "p", densityField: { variable: "RHO" } },
    "density field gaps/short source"
  );
  check(
    [source([1, 2, 3], [1, 2, 3, 4]), rhoField([1, 2, 3], [2, 3])],
    { variable: "p", densityField: { variable: "RHO" } },
    "density field short values"
  );
  check(
    [source([1, 2, 3], [1, 2, 3]), rhoField([1, 2, 3, 2], [2, 3, 4, 5, 6])],
    { variable: "p", densityField: { variable: "RHO" } },
    "density field extra values"
  );

  // Empty intersection yields the no-entity refusal.
  const empty = check(
    [source([1, 2], [1, 2]), rhoField([3, 4], [2, 3])],
    { variable: "p", densityField: { variable: "RHO" } },
    "empty intersection"
  );
  assert.equal(empty.changed, false);
  assert.match(empty.message, /No entity carries both/);

  // Re-running with the same density field replaces; switching source refuses.
  const again = check(out.fields, { variable: "p", densityField: { variable: "RHO" } }, "field rerun");
  assert.equal(again.changed, true);
  const clash = check(out.fields, { variable: "p", density: 1 }, "field-vs-scalar rerun");
  assert.equal(clash.changed, false);
  assert.match(clash.message, /refusing to replace/);
});

test("convertFieldUnits WASM matches TS refusal messages and untouched models", opts, () => {
  const src = source([1, 2, 3], [1, 2, 3]);
  const rho = rhoField([1, 2, 3], [2, 3, 4]);
  const cases: Array<[FieldData[], ConvertFieldUnitsParams]> = [
    [[rho], { variable: "p", density: 1 }],
    [[src, { ...src, kind: "Nodal" }], { variable: "p", density: 1 }],
    [[src, rho], { variable: "p", density: 1, densityField: { variable: "RHO" } }],
    [[src], { variable: "p", density: 0 }],
    [[src], { variable: "p", density: -1 }],
    [[src], { variable: "p", density: Number.NaN }],
    [[src], { variable: "p", density: Number.POSITIVE_INFINITY }],
    [[src], { variable: "p", density: 1, output: "1bad" }],
    [[src], { variable: "p", density: 1, output: "p" }],
    [[source([1, 2], [1, 2], { dimensions: undefined })], { variable: "p", density: 1 }],
    [[source([1, 2], [1, 2], { dimensions: { exponents: [...PRESSURE] } })], { variable: "p", density: 1 }],
    [[source([1, 2], [1, 2], { dimensions: { exponents: [0, 1, -1, 0, 0, 0, 0] } })], { variable: "p", density: 1 }],
    [[source([1, 2], [1, 2], { components: 2 })], { variable: "p", density: 1 }],
    [[src], { variable: "p", densityField: { variable: "NOPE" } }],
    [[src, rho, { ...rho, kind: "Nodal" }], { variable: "p", densityField: { variable: "RHO" } }],
    [[src, { ...rho, components: 2 }], { variable: "p", densityField: { variable: "RHO" } }],
    [[src, { ...rho, kind: "Nodal" }], { variable: "p", densityField: { variable: "RHO" } }],
    [[src, { ...rho, dimensions: { exponents: [0, 1, -1, 0, 0, 0, 0] } }], { variable: "p", densityField: { variable: "RHO" } }],
    [[src, rho, { ...rho, kind: "Nodal" }], { variable: "p", densityField: { variable: "RHO", kind: "Elemental" } }],
    [
      [src, rho, { ...rho, variable: "p_Pa", dimensions: undefined }],
      { variable: "p", density: 1 },
    ],
  ];
  for (let i = 0; i < cases.length; i++) {
    const before = snapshot(cases[i][0]);
    const got = convertFieldUnits(cases[i][0], cases[i][1]);
    const want = convertFieldUnitsTs(cases[i][0], cases[i][1]);
    compareOutcome(got, want, `refusal[${i}]`);
    assert.equal(snapshot(cases[i][0]), before, `refusal[${i}] mutated input`);
  }
});
