import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formulaCells,
  formulaCellsTs,
  type FormulaRule,
  type FormulaSelection,
} from "../parser/formulaSelectHost";
import { resolveSeed as resolveSeedHost, refreshSelection as refreshHost } from "../parser/selectionCoreHost";
import { resolveSeed as resolveSeedTs, refreshSelection as refreshTs } from "../parser/selectionCore";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmFormulaSelect;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmFormulaSelect not built",
};

function compareSelection(got: FormulaSelection, want: FormulaSelection, label: string): void {
  for (const kind of ["Elements", "Conditions", "Geometries"] as const) {
    assert.deepStrictEqual(
      Array.from(got.kinds[kind]),
      Array.from(want.kinds[kind]),
      `${label}: ${kind} order/content`
    );
  }
  assert.deepStrictEqual(Array.from(got.nodes), Array.from(want.nodes), `${label}: nodes`);
  assert.equal(got.reason, want.reason, `${label}: reason`);
}

function snapshot(model: MdpaModel): string {
  return JSON.stringify({
    nodeCount: model.nodeCount,
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => ({
      kind: b.kind,
      count: b.count,
      stride: b.stride,
      ids: Array.from(b.entityIds),
      conn: Array.from(b.connectivity),
    })),
    fields: model.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
    })),
    globals: model.globals,
  });
}

function check(
  model: MdpaModel,
  expr: string,
  rule: FormulaRule | undefined,
  label: string
): FormulaSelection {
  const before = snapshot(model);
  const got = rule === undefined ? formulaCells(model, expr) : formulaCells(model, expr, rule);
  const want = rule === undefined ? formulaCellsTs(model, expr) : formulaCellsTs(model, expr, rule);
  compareSelection(got, want, label);
  assert.equal(snapshot(model), before, `${label}: input mutated`);
  return got;
}

function block(
  kind: EntityBlock["kind"],
  entityIds: number[],
  connectivity: number[],
  stride = 2,
  count = entityIds.length
): EntityBlock {
  return {
    kind,
    name: "cells",
    count,
    stride,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
  };
}

function model(opts: {
  coords: number[];
  nodeIds?: number[];
  nodeCount?: number;
  fields?: FieldData[];
  blocks?: EntityBlock[];
  globals?: MdpaModel["globals"];
}): MdpaModel {
  const n = opts.nodeCount ?? opts.coords.length / 3;
  const nodeIds = opts.nodeIds ?? Array.from({ length: n }, (_, i) => i + 1);
  return {
    nodeCount: n,
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(opts.coords),
    blocks: opts.blocks ?? [],
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [10, 10, 10] },
    fields: opts.fields ?? [],
    ...(opts.globals ? { globals: opts.globals } : {}),
  };
}

function field(
  kind: FieldData["kind"],
  variable: string,
  ids: number[],
  values: number[],
  components = 1
): FieldData {
  return {
    kind,
    variable,
    components,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
  };
}

function baseModel(): MdpaModel {
  const coords = [
    0, 0, 0,
    1, 0, 0,
    1, 1, 0,
    0, 1, 0,
    2, 2, 2,
  ];
  const blocks = [
    block("Elements", [10, 20, 30, 20], [1, 2, 2, 3, 2, 3, 99, 4, 1, 2], 4, 4),
    block("Conditions", [40, 50], [1, 2, 3, 4], 2, 2),
    block("Geometries", [60], [1, 2, 3, 4], 4, 1),
  ];
  const fields = [
    field("Nodal", "TEMP", [1, 2, 3, 4, 2, 5], [100, 150, 200, Number.NaN, 50, 80]),
    field("Nodal", "V", [1, 2, 3, 4], [
      1, 0, 0, 5,
      0, 2, 0, 6,
      0, 0, 3, 7,
      -1, -2, -3, 8,
    ], 4),
    // Collides with the vector's V_X component name; later field wins in valueMaps.
    field("Nodal", "V_X", [1, 2], [10, 20]),
    field("Nodal", "SHORT", [1, 2], [7]),
    field("Nodal", "OTHER", [1, 2, 3, 4], [1, 2, 3, 4]),
  ];
  return model({
    coords,
    blocks,
    fields,
    globals: {
      tmax: { variable: "TEMP", kind: "Nodal", reduction: "max" },
      osum: { variable: "OTHER", kind: "Nodal", reduction: "sum" },
    },
  });
}

test("formulaCells WASM matches TS for predicates, rules, fields/vector components, globals, duplicates and malformed blocks", opts, () => {
  const m = baseModel();
  const formulas: Array<[string, FormulaRule]> = [
    ["x <= 1", "all"],
    ["x <= 1", "any"],
    ["z <= 0 && TEMP > 90", "all"],
    ["TEMP > 120 || V_Y > 1", "any"],
    ["x > 0 && x < 2 && y > 0", "centroid"],
    ["tmax > 100 && TEMP < tmax", "any"],
    ["osum == 10", "all"],
    ["V_X > 5 && V_Z <= 6", "all"],
    ["clamp(TEMP, 120, 180) >= 150", "any"],
    ["!(TEMP > 150) || pow(x, 2) >= 1", "all"],
    ["round(x + 0.4) % 2 == 0", "centroid"],
    ["SHORT >= 7", "all"],
    ["SHORT >= 7", "any"],
    ["TEMP != TEMP", "any"],
    ["x > 100", "all"],
  ];
  for (const [expr, rule] of formulas) {
    check(m, expr, rule, `${expr}/${rule}`);
  }
  // Default rule is "all".
  check(m, "x <= 1", undefined, "default rule");

  // Duplicate node ids: last node row wins for coordinates/index.
  const dupNodes = model({
    coords: [0, 0, 99, 1, 0, 0, 0, 1, 0, 2, 2, 2],
    nodeIds: [1, 2, 3, 1],
    blocks: [block("Elements", [1, 2], [1, 2, 2, 1], 2, 2)],
    fields: [field("Nodal", "TEMP", [1, 2, 3], [10, 20, 30])],
  });
  check(dupNodes, "x < 2", "any", "duplicate node ids");
  // Empty/zero cells, truncated slices, odd stride and zero node count.
  const emptyCells = model({
    coords: [0, 0, 0, 1, 0, 0],
    blocks: [
      block("Elements", [1, 2, 3], [], 2, 3),
      block("Conditions", [4], [1, 2], 0, 1),
      { ...block("Geometries", [5], [1], 1, 1), entityIds: Int32Array.from([5]) },
    ],
    nodeCount: 0,
  });
  check(emptyCells, "x < 99", "all", "no nodes/all rule");
  check(emptyCells, "x < 99", "any", "no nodes/any rule");
  // Short entity id arrays fall back to TS semantics.
  const malformed = model({
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0],
    blocks: [{ ...block("Elements", [10, 20], [1, 2, 2, 3], 2, 2), count: 3 }],
    fields: [field("Nodal", "TEMP", [1, 2, 3, 4], [1, 2, 3, 4])],
  });
  check(malformed, "x < 2", "all", "malformed short entity ids");
});

test("formulaCells WASM matches TS for centroid averages, field/global fallback, empty/invalid expressions and immutability", opts, () => {
  const coords = [0, 0, 0, 2, 0, 0, 0, 2, 0];
  const sparse = model({
    coords,
    blocks: [
      block("Elements", [1, 2], [1, 2, 3, 1, 2, 3], 3, 2),
      block("Conditions", [7, 8], [1, 2, 3, 99], 3, 2),
    ],
    fields: [
      // Short values and missing rows: undefined/id gaps and NaN handling.
      field("Nodal", "TEMP", [1, 2, 3], [10, 20]),
      field("Nodal", "VEC", [1, 2, 3], [1, 2, 3, Number.NaN, 4, 5], 3),
      field("Nodal", "OTHER", [1, 2, 3], [1, 2, 3]),
    ],
    globals: {
      // A global whose lowercase key collides with the TEMP field name: the
      // field map is primary, but a silent field row falls back to this value.
      temp: { variable: "OTHER", kind: "Nodal", reduction: "sum" },
      gsum: { variable: "OTHER", kind: "Nodal", reduction: "sum" },
    },
  });
  check(sparse, "TEMP >= 5", "all", "field/global fallback");
  check(sparse, "TEMP > 0", "centroid", "centroid missing values");
  check(sparse, "VEC_X + VEC_Y + VEC_Z > 3", "centroid", "centroid vector");
  check(sparse, "gsum >= 6 && TEMP > 0", "any", "global in predicate");

  const emptyExpr = check(sparse, "   ", "all", "empty expression");
  assert.equal(emptyExpr.reason, "The formula is empty.");
  const bad = check(sparse, "TEMP >", "all", "invalid predicate");
  assert.match(bad.reason!, /Expected|end/i);
  const unknown = check(sparse, "NOPE > 1", "all", "unknown name");
  assert.match(unknown.reason!, /Unknown name|not defined/i);

  // Zero-node/zero-block model and no-match reason.
  const emptyModel = model({ coords: [], nodeCount: 0 });
  check(emptyModel, "x < 1", "all", "empty model all");
  check(emptyModel, "x < 1", "any", "empty model any");
  const none = check(sparse, "TEMP > 999", "all", "no matches");
  assert.match(none.reason!, /No cell satisfies/);

  // Regional scalar substitution and a compact predicate over it.
  check(baseModel(), "TEMP > avg(OTHER, OTHER)", "any", "regional scalar");
});

test("selectionCoreHost formula seeds and refreshSelection match pure TS", opts, () => {
  const m = baseModel();
  const seeds: Parameters<typeof resolveSeedHost>[1][] = [
    { kind: "formula", expr: "x <= 1", rule: "all" },
    { kind: "formula", expr: "TEMP > 120", rule: "any" },
    { kind: "formula", expr: "x > 0 && x < 2", rule: "centroid" },
    { kind: "field", variable: "TEMP", blockKind: "Nodal", lo: 90, hi: 210 },
  ];
  for (const seed of seeds) {
    const got = resolveSeedHost(m, seed);
    const want = resolveSeedTs(m, seed);
    for (const kind of ["Elements", "Conditions", "Geometries"] as const) {
      assert.deepStrictEqual(
        [...got.kinds[kind]].sort((a, b) => a - b),
        [...want.kinds[kind]].sort((a, b) => a - b),
        `${seed.kind}/${kind}`
      );
    }
    assert.equal(got.reason, want.reason);
  }
  const sets = [
    { name: "expr", seed: seeds[1], kinds: { Elements: [], Conditions: [], Geometries: [] } },
    { name: "part", seed: { kind: "part" as const, path: "Missing" }, kinds: { Elements: [], Conditions: [], Geometries: [] } },
  ];
  const got = refreshHost(m, sets);
  const want = refreshTs(m, sets);
  assert.deepStrictEqual(got, want);
});
