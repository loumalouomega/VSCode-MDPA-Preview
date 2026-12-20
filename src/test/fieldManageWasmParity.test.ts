import { test } from "node:test";
import assert from "node:assert/strict";
import {
  conditionFieldModel,
  conditionFieldModelTs,
  type ConditionFieldParams,
  type ConditionFieldResult,
} from "../parser/fieldManageHost";
import type { FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmConditionField;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmConditionField not built",
};

function near(a: number, b: number, where: string, tol = 1e-12): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function snapshot(model: MdpaModel): string {
  return JSON.stringify({
    nodeCount: model.nodeCount,
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    fields: model.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
      dimensions: f.dimensions,
      numericType: f.numericType,
      provenance: f.provenance,
      pendingRows: f.pendingRows,
    })),
    diagnostics: model.diagnostics,
  });
}

function compareResult(
  got: ConditionFieldResult,
  want: ConditionFieldResult,
  label: string
): void {
  assert.equal(got.model.fields.length, want.model.fields.length, `${label}: fields length`);
  assert.equal(got.conditioned, want.conditioned, `${label}: conditioned`);
  assert.equal(got.message, want.message, `${label}: message`);
  assert.equal(got.stats === undefined, want.stats === undefined, `${label}: stats presence`);
  if (want.stats !== undefined) {
    assert.equal(got.stats!.length, want.stats.length, `${label}: stats length`);
    for (let i = 0; i < want.stats.length; i++) {
      for (const key of ["min", "max", "mean", "std"] as const) {
        near(got.stats![i][key], want.stats[i][key], `${label}: stats[${i}].${key}`);
      }
    }
  }
  for (let fi = 0; fi < want.model.fields.length; fi++) {
    const g: FieldData = got.model.fields[fi];
    const w: FieldData = want.model.fields[fi];
    assert.equal(g.kind, w.kind, `${label}: field[${fi}].kind`);
    assert.equal(g.variable, w.variable, `${label}: field[${fi}].variable`);
    assert.equal(g.components, w.components, `${label}: field[${fi}].components`);
    assert.equal(g.numericType, w.numericType, `${label}: field[${fi}].numericType`);
    assert.deepStrictEqual(g.dimensions, w.dimensions, `${label}: field[${fi}].dimensions`);
    assert.equal(g.provenance, w.provenance, `${label}: field[${fi}].provenance`);
    assert.deepStrictEqual(Array.from(g.ids), Array.from(w.ids), `${label}: field[${fi}].ids`);
    assert.equal(g.fixed === undefined, w.fixed === undefined, `${label}: field[${fi}].fixed`);
    if (w.fixed) assert.deepStrictEqual(Array.from(g.fixed!), Array.from(w.fixed));
    assert.equal(g.values.length, w.values.length, `${label}: field[${fi}].values length`);
    for (let i = 0; i < w.values.length; i++) {
      near(g.values[i], w.values[i], `${label}: field[${fi}].values[${i}]`);
    }
  }
  assert.deepStrictEqual(got.model.diagnostics, want.model.diagnostics, `${label}: diagnostics`);
}

function check(model: MdpaModel, params: ConditionFieldParams, label: string): ConditionFieldResult {
  const before = snapshot(model);
  const got = conditionFieldModel(model, params);
  const want = conditionFieldModelTs(model, params);
  compareResult(got, want, label);
  assert.equal(snapshot(model), before, `${label}: input mutated`);
  return got;
}

function field(
  kind: FieldData["kind"],
  variable: string,
  components: number,
  ids: number[],
  values: number[],
  extra: Partial<FieldData> = {}
): FieldData {
  return {
    kind,
    variable,
    components,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
    ...extra,
  };
}

function model(fields: FieldData[]): MdpaModel {
  return {
    nodeCount: 8,
    nodeIds: Int32Array.from({ length: 8 }, (_, i) => i + 1),
    coords: new Float32Array(24),
    blocks: [],
    subModelParts: [],
    meta: [],
    fields,
    diagnostics: [{ line: 1, message: "source" }],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

test("field conditioning WASM matches TS across modes, scopes, NaN policies, metadata and field replacement", opts, () => {
  const vIds = [10, 20, 30, 40, 50, 60];
  const vValues = [
    1, 2, 3,
    -4, 5, 0,
    8, 0, -6,
    Number.NaN, 2, 3,
    Number.POSITIVE_INFINITY, 1, 1,
    3, 4, 0,
  ];
  const fixed = Uint8Array.from([1, 0, 1, 0, 1, 0]);
  const dims: FieldData["dimensions"] = { exponents: [1, -1, -2, 0, 0, 0, 0], reference: "gauge" };
  const v = field("Nodal", "V", 3, vIds, vValues, {
    fixed,
    dimensions: dims,
    numericType: "integer",
    provenance: "source",
  });
  const scalar = field("Nodal", "TEMP", 1, [1, 2, 3, 4], [1, 2, 3, 10], {
    dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0], reference: "absolute" },
  });
  const elemental = field("Elemental", "V", 2, [7, 8, 9], [4, 15, 7, 0, -3, 20]);
  const conditional = field("Conditional", "P", 1, [1, 2, 3], [5, 10, 15]);
  const base = model([v, scalar, elemental, conditional]);

  for (const mode of ["clamp", "normalize", "standardize"] as const) {
    check(base, { kind: "Nodal", variable: "V", mode, lo: -1, hi: 2 }, `V ${mode} component`);
    check(
      base,
      {
        kind: "Nodal",
        variable: "V",
        mode,
        lo: 0,
        hi: 5,
        scope: "magnitude",
        nanPolicy: "replace",
        nanReplacement: -7,
      },
      `V ${mode} magnitude replace`
    );
    check(base, { kind: "Nodal", variable: "TEMP", mode, lo: 0.5, hi: 4 }, `TEMP ${mode}`);
    check(
      base,
      { kind: "Nodal", variable: "TEMP", mode, lo: 0, hi: 3, scope: "magnitude" },
      `TEMP scalar magnitude ${mode}`
    );
    check(base, { kind: "Elemental", variable: "V", mode, lo: -2, hi: 2 }, `Elemental ${mode}`);
    check(base, { kind: "Conditional", variable: "P", mode }, `Conditional ${mode}`);
  }

  // NaN ignore leaves non-finite values in place; replace swaps only non-finite entries.
  check(
    base,
    { kind: "Nodal", variable: "V", mode: "standardize", scope: "component", nanPolicy: "ignore" },
    "component ignore nonfinite"
  );
  check(
    base,
    {
      kind: "Nodal",
      variable: "V",
      mode: "clamp",
      lo: -1,
      hi: 1,
      scope: "magnitude",
      nanPolicy: "replace",
      nanReplacement: 9,
    },
    "magnitude replace partial row"
  );

  // New output keeps source untouched; existing same-name output of another kind stays.
  const added = check(
    base,
    {
      kind: "Nodal",
      variable: "V",
      mode: "normalize",
      lo: 0,
      hi: 10,
      output: "V_N",
    },
    "new output"
  );
  assert.equal(added.model.fields.filter((f) => f.variable === "V").length, 2);
  assert.equal(added.model.fields.find((f) => f.kind === "Nodal" && f.variable === "V")!.fixed, fixed);
  assert.equal(added.model.fields.find((f) => f.variable === "V_N")!.fixed, undefined);
  assert.deepStrictEqual(added.model.fields.find((f) => f.variable === "V_N")!.dimensions, undefined);

  // Clamp to a sibling output keeps units and drops fixed (not in place).
  const clampedOut = check(
    base,
    { kind: "Nodal", variable: "TEMP", mode: "clamp", lo: 0, hi: 4, output: "TEMP_C" },
    "clamp output dims"
  );
  assert.deepStrictEqual(
    clampedOut.model.fields.find((f) => f.variable === "TEMP_C")!.dimensions,
    scalar.dimensions
  );

  // Output same as variable is in-place and preserves fixed.
  check(
    base,
    { kind: "Nodal", variable: "V", mode: "standardize", output: "V" },
    "in-place via output name"
  );

  // Output colliding with an existing sibling replaces it, keeping source and order.
  const colliding = model([
    field("Nodal", "V", 3, vIds, vValues, { fixed }),
    field("Nodal", "OTHER", 1, [1], [2]),
    field("Nodal", "V_OUT", 1, [1], [99]),
    field("Node" as never, "V_OUT", 1, [1], [5]),
  ]);
  check(
    colliding,
    { kind: "Nodal", variable: "V", mode: "clamp", lo: 0, hi: 1, output: "V_OUT" },
    "output replaces existing target"
  );

  // Fail policy on a fully finite field succeeds like the TS path.
  check(
    base,
    { kind: "Nodal", variable: "TEMP", mode: "standardize", nanPolicy: "fail" },
    "fail on finite field"
  );
  check(
    base,
    { kind: "Conditional", variable: "P", mode: "normalize", lo: 0, hi: 2, output: "P_N" },
    "conditional output"
  );
});

test("field conditioning WASM matches TS for constants, empty fields, zero magnitudes, short/extra arrays and fail throws", opts, () => {
  const constant = model([
    field("Nodal", "C", 2, [1, 2], [5, 5, 5, 5]),
    field("Nodal", "S", 1, [1, 2, 3], [4, 4, 4], {
      fixed: Uint8Array.from([1, 1, 0]),
      dimensions: { exponents: [1, 0, 0, 0, 0, 0, 0], reference: "gauge" },
    }),
  ]);
  const constNorm = check(
    constant,
    { kind: "Nodal", variable: "C", mode: "normalize", lo: -3, hi: 7 },
    "constant normalize per component"
  );
  assert.equal(constNorm.model.fields[0].values[0], -3);
  assert.notEqual(constNorm.message, undefined);
  const constStd = check(
    constant,
    { kind: "Nodal", variable: "C", mode: "standardize" },
    "constant standardize per component"
  );
  assert.equal(constStd.model.fields[0].values[0], 0);
  check(
    constant,
    { kind: "Nodal", variable: "S", mode: "normalize", lo: 0, hi: 1, scope: "magnitude" },
    "scalar magnitude note and constant"
  );

  // All non-finite statistics: NaN stats, note, ignore keeps values, replace rewrites.
  const allBad = model([
    field("Nodal", "B", 2, [1, 2, 3], [
      Number.NaN, Number.POSITIVE_INFINITY,
      Number.NaN, Number.NaN,
      Number.NEGATIVE_INFINITY, 2,
    ]),
  ]);
  check(
    allBad,
    { kind: "Nodal", variable: "B", mode: "normalize", lo: 1, hi: 2, nanPolicy: "ignore" },
    "all nonfinite component ignore"
  );
  check(
    allBad,
    {
      kind: "Nodal",
      variable: "B",
      mode: "standardize",
      scope: "magnitude",
      nanPolicy: "replace",
      nanReplacement: 42,
    },
    "all nonfinite magnitude replace"
  );
  check(
    allBad,
    { kind: "Nodal", variable: "B", mode: "clamp", scope: "magnitude", nanPolicy: "ignore" },
    "all nonfinite magnitude clamp"
  );

  // Zero-magnitude rows remain zero and do not get a direction.
  const zeroRows = model([
    field("Nodal", "Z", 3, [1, 2, 3], [
      0, 0, 0,
      3, 4, 0,
      0, 0, 0,
    ]),
  ]);
  const zr = check(
    zeroRows,
    { kind: "Nodal", variable: "Z", mode: "normalize", lo: 0, hi: 1, scope: "magnitude" },
    "zero magnitude rows"
  );
  assert.equal(zr.model.fields[0].values[0], 0);
  assert.equal(zr.model.fields[0].values[1], 0);
  assert.equal(zr.model.fields[0].values[2], 0);

  // Short values array: rows past the array become non-finite gaps; writes past the
  // output length are ignored, so the output keeps the source's length.
  const shortField = field("Nodal", "SHORT", 2, [1, 2, 3, 4], [1, 10, 5]);
  const shortModel = model([shortField]);
  check(
    shortModel,
    { kind: "Nodal", variable: "SHORT", mode: "standardize", nanPolicy: "ignore" },
    "short values ignore"
  );
  check(
    shortModel,
    { kind: "Nodal", variable: "SHORT", mode: "clamp", lo: 0, hi: 4, nanPolicy: "replace", nanReplacement: 3 },
    "short values replace"
  );
  check(
    shortModel,
    { kind: "Nodal", variable: "SHORT", mode: "normalize", lo: 0, hi: 2, scope: "magnitude" },
    "short values magnitude"
  );

  // Extra trailing values are zero-initialized and left untouched by the row loops.
  const extra = model([field("Nodal", "EXTRA", 2, [1, 2], [4, 8, 12, 16, 99, 98, 97])]);
  const ex = check(
    extra,
    { kind: "Nodal", variable: "EXTRA", mode: "standardize" },
    "extra values"
  );
  assert.deepStrictEqual(Array.from(ex.model.fields[0].values).slice(4), [0, 0, 0]);

  // Empty row set still returns component stats and notes; values length can be 0 or >0.
  const noRows = model([
    field("Nodal", "EMPTY", 3, [], []),
    field("Nodal", "EMPTY_EXTRA", 2, [], [7, 8, 9]),
  ]);
  check(
    noRows,
    { kind: "Nodal", variable: "EMPTY", mode: "normalize", lo: 2, hi: 3 },
    "zero rows normalize"
  );
  check(
    noRows,
    { kind: "Nodal", variable: "EMPTY_EXTRA", mode: "standardize" },
    "zero rows extra data"
  );
  check(
    noRows,
    { kind: "Nodal", variable: "EMPTY_EXTRA", mode: "clamp", scope: "magnitude" },
    "zero rows clamp magnitude"
  );

  // Components 0 behaves as 1 component; no ids yet with values still writes nothing.
  const zeroComp = model([field("Nodal", "ZC", 0, [1, 2], [4, 8])]);
  check(
    zeroComp,
    { kind: "Nodal", variable: "ZC", mode: "normalize", lo: 0, hi: 1 },
    "zero components"
  );

  // Fail policy throws the exact TS message on the first non-finite in-bounds value or
  // on the first undefined tail value when the array is short.
  const nanModel = model([
    field("Nodal", "N", 2, [1, 2, 3], [1, 2, 3, Number.NaN, 5, 6]),
  ]);
  for (const m of [nanModel, shortModel, allBad]) {
    const params: ConditionFieldParams = {
      kind: "Nodal",
      variable: m === nanModel ? "N" : m === shortModel ? "SHORT" : "B",
      mode: "clamp",
      lo: 0,
      hi: 10,
      nanPolicy: "fail",
      scope: "component",
    };
    let gotErr: Error | undefined;
    let wantErr: Error | undefined;
    try {
      conditionFieldModel(m, params);
    } catch (e) {
      gotErr = e as Error;
    }
    try {
      conditionFieldModelTs(m, params);
    } catch (e) {
      wantErr = e as Error;
    }
    assert.ok(gotErr && wantErr, "both paths throw");
    assert.equal(gotErr!.message, wantErr!.message);
  }
});

test("field conditioning WASM matches TS refusal messages and untouched models", opts, () => {
  const base = model([
    field("Nodal", "V", 2, [1, 2], [1, 2, 3, 4]),
    field("Elemental", "E", 1, [1], [5]),
  ]);
  const cases: ConditionFieldParams[] = [
    { kind: "Nodal", variable: "NOPE", mode: "clamp" },
    { kind: "Nodal", variable: "V", mode: "clamp", lo: 2, hi: 1 },
    { kind: "Nodal", variable: "V", mode: "clamp", lo: Number.NaN, hi: 1 },
    { kind: "Nodal", variable: "V", mode: "normalize", lo: 1, hi: 1 },
    { kind: "Nodal", variable: "V", mode: "normalize", lo: Number.NaN, hi: 1 },
    { kind: "Nodal", variable: "V", mode: "clamp", output: "1bad" },
    { kind: "Nodal", variable: "V", mode: "clamp", output: "a:b" },
    { kind: "Elemental", variable: "V", mode: "standardize" },
  ];
  for (const params of cases) {
    const before = snapshot(base);
    const got = conditionFieldModel(base, params);
    const want = conditionFieldModelTs(base, params);
    compareResult(got, want, JSON.stringify(params));
    assert.equal(snapshot(base), before, "refusal leaves input untouched");
  }
});
