import { test } from "node:test";
import assert from "node:assert/strict";
import {
  thresholdCells,
  thresholdCellsTs,
  type ThresholdResult,
  type ThresholdRule,
} from "../parser/thresholdCellsHost";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmThresholdCells;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmThresholdCells not built",
};

function block(
  kind: EntityBlock["kind"],
  entityIds: number[],
  connectivity: number[],
  count?: number,
  stride?: number
): EntityBlock {
  return {
    kind,
    name: "Cells",
    count: count ?? entityIds.length,
    stride: stride ?? 2,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
  };
}

function model(blocks: EntityBlock[], nodeCount = 8): MdpaModel {
  return {
    nodeCount,
    nodeIds: Int32Array.from({ length: nodeCount }, (_, i) => i + 1),
    coords: new Float32Array(nodeCount * 3),
    blocks,
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    fields: [],
  };
}

function field(
  kind: FieldData["kind"],
  ids: number[],
  values: number[],
  components = 1,
  variable = "T"
): FieldData {
  return {
    kind,
    variable,
    components,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
  };
}

function snapshot(model: MdpaModel, field: FieldData): string {
  return JSON.stringify({
    blocks: model.blocks.map((b) => ({
      kind: b.kind,
      count: b.count,
      stride: b.stride,
      ids: Array.from(b.entityIds),
      conn: Array.from(b.connectivity),
    })),
    field: {
      kind: field.kind,
      ids: Array.from(field.ids),
      values: Array.from(field.values),
    },
  });
}

function check(
  m: MdpaModel,
  f: FieldData,
  component: "mag" | number,
  range: [number, number],
  rule: ThresholdRule | undefined,
  label: string
): ThresholdResult {
  const before = snapshot(m, f);
  const got =
    rule === undefined
      ? thresholdCells(m, f, component, range)
      : thresholdCells(m, f, component, range, rule);
  const want =
    rule === undefined
      ? thresholdCellsTs(m, f, component, range)
      : thresholdCellsTs(m, f, component, range, rule);
  assert.deepStrictEqual(got, want, label);
  assert.equal(snapshot(m, f), before, `${label}: input mutated`);
  return got;
}

test("thresholdCells WASM matches TS for Nodal all/any, Elemental/Conditional scoping, sparse values, swapped bounds and vectors", opts, () => {
  const blocks = [
    block("Elements", [10, 20, 30, 20], [1, 2, 2, 3, 3, 4], 4, 2),
    block("Conditions", [40, 50], [2, 3, 4, 1], 2, 2),
    block("Geometries", [60, 70], [1, 2, 3, 4], 2, 2),
    block("Elements", [], [], 0, 2),
  ];
  const m = model(blocks, 4);
  const nodal = field("Nodal", [1, 2, 3, 4], [0, 5, 5, 10]);
  for (const rule of ["all", "any"] as const) {
    check(m, nodal, "mag", [4, 6], rule, `nodal ${rule}`);
    check(m, nodal, 0, [4, 6], rule, `nodal scalar numeric ${rule}`);
    check(m, nodal, "mag", [6, 4], rule, `nodal swapped ${rule}`);
    check(m, nodal, "mag", [5, 5], rule, `nodal equal bounds ${rule}`);
  }
  const sparse = field("Nodal", [2], [5]);
  check(m, sparse, "mag", [0, 100], "all", "sparse nodal all");
  check(m, sparse, "mag", [0, 100], "any", "sparse nodal any");

  const elem = field("Elemental", [10, 20, 30], [1, 5, 9]);
  check(m, elem, "mag", [4, 6], "all", "elemental");
  check(m, elem, "mag", [4, 6], "any", "elemental ignores rule");
  check(m, elem, "mag", [6, 4], undefined, "elemental swapped");
  const cond = field("Conditional", [40, 50], [5, 1]);
  check(m, cond, "mag", [4, 6], "all", "conditional");

  // Vector magnitude and explicit component (including signed/fractional).
  const vec = field("Elemental", [10, 20, 30], [
    3, 4, 0,
    0, 0, 5,
    6, 8, 0,
  ], 3, "V");
  check(m, vec, "mag", [4.9, 5.1], "all", "vector magnitude");
  check(m, vec, 2, [4.9, 5.1], "all", "vector component 2");
  for (const comp of [0, 1, 3, 4, -1, 1.5, NaN, Infinity, -Infinity] as number[]) {
    check(m, vec, comp, [0, 10], "all", `vector comp ${comp}`);
  }
});

test("thresholdCells WASM matches TS for duplicate ids, short/extra arrays, non-finite windows and vacuous/truncated connectivity", opts, () => {
  // Duplicate node id 2: last row (value 100) wins. Duplicate node 1: last row NaN wins.
  const nodal = field("Nodal", [1, 2, 2, 1, 3], [5, 50, 100, Number.NaN, 5]);
  const blocks = [
    block("Elements", [1, 2], [1, 2, 2, 3], 2, 2),
    // Truncated connectivity: last cell has an empty slice (passes "all" vacuously).
    block("Elements", [3, 4, 5], [1, 3], 3, 2),
    // Stride 0: every cell is empty.
    block("Elements", [6, 7], [], 2, 0),
  ];
  const m = model(blocks, 4);
  check(m, nodal, "mag", [0, 100], "all", "duplicate ids all");
  check(m, nodal, "mag", [0, 100], "any", "duplicate ids any");
  check(m, nodal, "mag", [0, 100], "any", "duplicate ids any 2");
  // Short scalar values: rows beyond the values are non-finite gaps; trailing values ignored.
  check(model([block("Elements", [1, 2, 3], [1, 2, 3], 3, 1)]), field("Nodal", [1, 2, 3, 4, 5], [5, 1]), "mag", [0, 10], "all", "short scalar values");
  check(model([block("Elements", [1, 2], [1, 2], 2, 1)]), field("Nodal", [1, 2], [5, 6, 7, 8]), "mag", [5, 7], "all", "extra scalar values");
  // Elemental field: missing entity ids never pass; out-of-range component is constant 0.
  const eModel = model([block("Elements", [1, 2, 3], [1, 2, 3], 3, 1)]);
  const eField = field("Elemental", [1, 2], [5, Number.NaN], 3, "E");
  for (const comp of ["mag", 0, 5, NaN, -1] as const) {
    check(eModel, eField, comp, [-1, 1], "all", `elemental edge comp ${String(comp)}`);
  }
  // Components 0 behaves as scalar.
  const zeroComp = field("Nodal", [1, 2, 3], [5, 0, 10], 0);
  check(model([block("Elements", [1], [1, 2, 3], 1, 3)]), zeroComp, "mag", [0, 5], "all", "components zero");

  // NaN / infinite / empty windows.
  const simple = model([block("Elements", [10, 20], [1, 2, 2, 3], 2, 2)], 3);
  const fSimple = field("Nodal", [1, 2, 3], [1, 2, 3]);
  for (const range of [
    [NaN, NaN],
    [0, NaN],
    [NaN, 10],
    [-Infinity, Infinity],
    [Infinity, Infinity],
    [-Infinity, -Infinity],
    [0, 0],
    [3, 1],
  ] as [number, number][]) {
    check(simple, fSimple, "mag", range, "all", `range ${range.join(",")}`);
    check(simple, fSimple, "mag", range, "any", `range any ${range.join(",")}`);
  }

  // Malformed short entityIds falls back to the TS oracle shape (undefined keeps
  // the array entry's position).
  const shortIds = model([
    { ...block("Elements", [1, 2], [1, 2, 2, 3], 2, 2), count: 3 },
  ], 3);
  const got = thresholdCells(shortIds, fSimple, "mag", [0, 10], "all");
  const want = thresholdCellsTs(shortIds, fSimple, "mag", [0, 10], "all");
  assert.deepStrictEqual(got, want);
});
