import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sphereStats,
  sphereStatsTs,
  type SphereStats,
} from "../parser/sphereElementsHost";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmSphereStats;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmSphereStats not built",
};

function equalNumber(a: number, b: number, where: string): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  assert.ok(Object.is(a, b), `${where}: ${a} vs ${b}`);
}

function compare(got: SphereStats, want: SphereStats, label: string): void {
  assert.equal(got.blocks, want.blocks, `${label}: blocks`);
  assert.equal(got.cells, want.cells, `${label}: cells`);
  assert.equal(got.withRadius, want.withRadius, `${label}: withRadius`);
  equalNumber(got.radiusMin, want.radiusMin, `${label}: radiusMin`);
  equalNumber(got.radiusMax, want.radiusMax, `${label}: radiusMax`);
}

function block(
  kind: EntityBlock["kind"],
  vtkCellType: number | undefined,
  entityIds: number[],
  connectivity: number[],
  count?: number
): EntityBlock {
  return {
    kind,
    name: "cells",
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count: count ?? entityIds.length,
    stride: 1,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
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

function model(blocks: EntityBlock[], fields: FieldData[], nodeCount = 8): MdpaModel {
  return {
    nodeCount,
    nodeIds: Int32Array.from({ length: nodeCount }, (_, i) => i + 1),
    coords: new Float32Array(nodeCount * 3),
    blocks,
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    fields,
  };
}

function snapshot(m: MdpaModel): string {
  return JSON.stringify({
    blocks: m.blocks.map((b) => ({
      kind: b.kind,
      vtk: b.vtkCellType,
      count: b.count,
      ids: Array.from(b.entityIds),
      conn: Array.from(b.connectivity),
    })),
    fields: m.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
    })),
  });
}

function check(m: MdpaModel, label: string): SphereStats {
  const before = snapshot(m);
  const got = sphereStats(m);
  const want = sphereStatsTs(m);
  compare(got, want, label);
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

test("sphereStats WASM matches TS for sphere blocks, coverage intersection, field-kind preference and ranges", opts, () => {
  const blocks = [
    block("Elements", 1, [10, 20, 30], [1, 2, 3], 3),
    // Vertex block in Conditions is still a sphere block.
    block("Conditions", 1, [20, 40], [2, 4], 2),
    block("Elements", 5, [50, 60], [5, 6], 2),
    block("Geometries", undefined, [70], [7], 1),
  ];
  const base = model(blocks, [], 8);
  const none = check(base, "no radius field");
  assert.deepStrictEqual(none, {
    blocks: 2,
    cells: 5,
    withRadius: 0,
    radiusMin: 0,
    radiusMax: 0,
  });

  // Elemental RADIUS: coverage is by intersection with unique vertex entity ids.
  const elemental = model(
    blocks,
    [field("Elemental", "RADIUS", [10, 20, 20, 99, 30], [0.1, 0.3, 0.2, 9, 0.05])],
    8
  );
  const elemOut = check(elemental, "elemental radius");
  assert.equal(elemOut.withRadius, 4);
  equalNumber(elemOut.radiusMin, 0.05, "elemental min");
  equalNumber(elemOut.radiusMax, 0.3, "elemental max");

  // Elemental preference wins over Conditional and Nodal scalar RADIUS.
  const pref = model(
    blocks,
    [
      field("Nodal", "RADIUS", [1, 2], [5, 6]),
      field("Conditional", "RADIUS", [10, 40], [7, 8]),
      field("Elemental", "RADIUS", [10, 30], [0.1, 0.2]),
    ],
    8
  );
  const prefOut = check(pref, "elemental preference");
  assert.equal(prefOut.withRadius, 2);
  equalNumber(prefOut.radiusMax, 0.2, "preference max");

  // Conditional fallback and Nodal fallback keyed by connectivity ids.
  const cond = model(
    blocks,
    [
      field("Nodal", "RADIUS", [1, 2], [5, 6]),
      field("Conditional", "RADIUS", [10, 40, 20], [7, 8, 4]),
    ],
    8
  );
  const condOut = check(cond, "conditional fallback");
  assert.equal(condOut.withRadius, 3);
  equalNumber(condOut.radiusMin, 4, "conditional min");
  equalNumber(condOut.radiusMax, 8, "conditional max");

  const nodal = model(
    blocks,
    [field("Nodal", "RADIUS", [1, 2, 3, 4, 99, 2], [2, 3, 4, 5, 100, 1])],
    8
  );
  const nodalOut = check(nodal, "nodal radius");
  assert.equal(nodalOut.withRadius, 5);
  equalNumber(nodalOut.radiusMin, 1, "nodal min");
  equalNumber(nodalOut.radiusMax, 5, "nodal max");

  // A vector RADIUS is ignored.
  const vector = model(
    blocks,
    [field("Elemental", "RADIUS", [10, 20], [1, 2, 3, 4, 5, 6], 3)],
    8
  );
  check(vector, "vector RADIUS ignored");

  // Other scalar variables are not radius fields.
  const otherVar = model(
    blocks,
    [field("Elemental", "RADIUS_OTHER", [10, 20], [1, 2])],
    8
  );
  check(otherVar, "other variable ignored");
});

test("sphereStats WASM matches TS for short/extra arrays, duplicate connectivity, non-finite values, empty models and immutability", opts, () => {
  // Count uses b.count, ids/connectivity loops use actual array lengths.
  const oddBlocks = [
    block("Elements", 1, [1, 2], [1, 2, 3], 5),
    block("Elements", 1, [3, 3], [], 0),
  ];
  check(
    model(oddBlocks, [field("Elemental", "RADIUS", [1, 2, 3, 4], [2, 4, 6, 8])], 4),
    "count vs short arrays"
  );

  // Short field values: matching rows still count; undefined entries do not
  // update min/max, leaving Infinity/-Infinity when every value is missing.
  const allMissing = model(
    [block("Elements", 1, [1, 2, 3], [1, 2, 3], 3)],
    [field("Elemental", "RADIUS", [1, 2, 3], [])],
    4
  );
  const missingOut = check(allMissing, "all missing field values");
  assert.equal(missingOut.withRadius, 3);
  assert.equal(missingOut.radiusMin, Infinity);
  assert.equal(missingOut.radiusMax, -Infinity);

  const partlyMissing = model(
    [block("Elements", 1, [1, 2, 3], [1, 2, 3], 3)],
    [field("Elemental", "RADIUS", [1, 2, 3, 4], [5], 1)],
    4
  );
  check(partlyMissing, "partly missing field values");
  const extraValues = model(
    [block("Elements", 1, [1], [1], 1)],
    [field("Elemental", "RADIUS", [1], [5, 100, 200])],
    4
  );
  check(extraValues, "extra field values");

  // Non-finite and signed-zero values follow JS comparisons exactly.
  const nonFinite = model(
    [block("Elements", 1, [1, 2, 3, 4], [1, 2, 3, 4], 4)],
    [field("Elemental", "RADIUS", [1, 2, 3, 4], [NaN, Infinity, -Infinity, -0])],
    4
  );
  check(nonFinite, "non-finite radius values");
  const signedZero = model(
    [block("Elements", 1, [1, 2], [1, 2], 2)],
    [field("Elemental", "RADIUS", [1, 2], [-0, 0])],
    4
  );
  check(signedZero, "signed zero radius values");

  // Empty model/no blocks, only non-vertex blocks, and absent field list.
  check(model([], [], 0), "empty blocks");
  check(
    model([block("Elements", 5, [1, 2, 3], [1, 2, 3], 3)], [], 4),
    "non-vertex only"
  );
  check(
    model(
      [block("Conditions", 1, [7], [7], 1)],
      [field("Conditional", "RADIUS", [7], [2.5])],
      4
    ),
    "condition vertex block"
  );

  // Field value count fields with duplicate ids / duplicate connectivity entries.
  check(
    model(
      [
        block("Elements", 1, [1, 1, 2], [3, 3, 3, 4], 3),
        block("Conditions", undefined, [9], [9], 1),
      ],
      [field("Nodal", "RADIUS", [3, 3, 4, 5], [1, 2, 4, 8])],
      6
    ),
    "duplicate ids"
  );
});
