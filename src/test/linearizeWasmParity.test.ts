import { test } from "node:test";
import assert from "node:assert/strict";
import {
  linearize,
  linearizeTs,
  type LinearizeResult,
} from "../parser/linearizeHost";
import type {
  EntityBlock,
  FieldData,
  MdpaModel,
  SubModelPart,
} from "../parser/types";
import type { ConstraintBlock } from "../parser/constraintsParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmLinearize;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmLinearize not built",
};

function snapshot(model: MdpaModel): string {
  return JSON.stringify({
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => ({
      entityIds: Array.from(b.entityIds),
      connectivity: Array.from(b.connectivity),
      propertyIds: b.propertyIds ? Array.from(b.propertyIds) : undefined,
    })),
    fields: model.fields.map((f) => ({
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
    })),
    constraints: model.constraints,
    parts: model.subModelParts,
  });
}

function check(model: MdpaModel): LinearizeResult {
  const before = snapshot(model);
  const got = linearize(model);
  const want = linearizeTs(model);
  assert.deepStrictEqual(got, want);
  assert.equal(snapshot(model), before, "input mutated");
  return got;
}

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number | undefined,
  stride: number,
  connectivity: number[],
  entityIds: number[],
  propertyIds?: number[]
): EntityBlock {
  return {
    kind,
    name,
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count: entityIds.length,
    stride,
    entityIds: Int32Array.from(entityIds),
    ...(propertyIds ? { propertyIds: Int32Array.from(propertyIds) } : {}),
    connectivity: Int32Array.from(connectivity),
  };
}

function makeModel(
  coords: number[][],
  blocks: EntityBlock[],
  extras: {
    nodeIds?: number[];
    fields?: FieldData[];
    parts?: SubModelPart[];
    constraints?: ConstraintBlock[];
  } = {}
): MdpaModel {
  const nodeIds = extras.nodeIds ?? coords.map((_, i) => i + 1);
  const flat = new Float32Array(coords.length * 3);
  coords.forEach((p, i) => flat.set([p[0], p[1], p[2] ?? 0], i * 3));
  return {
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords: flat,
    blocks,
    subModelParts: extras.parts ?? [],
    meta: [{ label: "Begin ModelPartData", lineCount: 2 }],
    properties: [{ id: 0, variables: {}, tables: [] }],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    constraints: extras.constraints,
    fields: extras.fields ?? [],
    diagnostics: [{ line: 1, message: "source" }],
    derived: {
      nodalH: {
        kind: "Nodal",
        variable: "NODAL_H",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([1]),
      },
    },
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

test("linearize WASM matches TS for every quadratic cell mapping, renames and skipped blocks", opts, () => {
  const coords = Array.from({ length: 10 }, (_, i) => [i, 0, 0]);
  const blocks: EntityBlock[] = [
    block("Elements", "Line2D3N", 21, 3, [1, 2, 3, 2, 3, 4], [1, 2], [7, 8]),
    block("Elements", "Tri2D6N", 22, 6, [1, 2, 3, 4, 5, 6], [3]),
    block("Elements", "Quad2D8N", 23, 8, [1, 2, 3, 4, 1, 1, 1, 1], [4]),
    block("Elements", "Quad2D9", 28, 9, [1, 2, 3, 4, 1, 1, 1, 1, 1], [5]),
    block("Elements", "Tet3D10N", 24, 10, [1, 2, 3, 4, ...Array(6).fill(1)], [6]),
    block("Elements", "Hex3D20N", 25, 20, [1, 2, 3, 4, 1, 2, 3, 1, ...Array(12).fill(1)], [7]),
    block("Elements", "Hex3D27", 29, 27, [1, 2, 3, 4, 1, 2, 3, 1, ...Array(19).fill(1)], [8]),
    block("Elements", "Wedge3D15N", 26, 15, [1, 2, 3, 4, 1, 2, ...Array(9).fill(1)], [9]),
    block("Elements", "Pyramid3D13N", 27, 13, [1, 2, 3, 4, 1, ...Array(8).fill(1)], [10]),
    block("Elements", "NoDigits", 23, 8, [1, 2, 3, 4, 1, 1, 1, 1], []),
    block("Elements", "LinearTri", 5, 3, [1, 2, 3], [11]),
    block("Elements", "CubicTri", 34, 3, [1, 2, 3], [12]),
    block("Elements", "Wedge18", 32, 6, [1, 2, 3, 4, 1, 2], [13]),
    block("Elements", "NoType", undefined, 2, [1, 2], [14]),
  ];
  const model = makeModel(coords, blocks);
  const r = check(model);
  assert.equal(r.convertedCells, 10);
  assert.equal(r.skippedBlocks.length, 4);
  assert.equal(r.model.blocks[0].name, "Line2D2N");
  assert.equal(r.model.blocks[0].vtkCellType, 3);
  assert.equal(r.model.blocks[0].stride, 2);
  assert.deepStrictEqual(r.model.blocks[0].connectivity, Int32Array.from([1, 2, 2, 3]));
  assert.equal(r.model.blocks[1].name, "Tri2D3N");
  assert.equal(r.model.blocks[4].name, "Tet3D4N");
  assert.equal(r.model.blocks[5].name, "Hex3D8N");
  assert.equal(r.model.blocks[6].name, "Hex3D8");
  assert.equal(r.model.blocks[7].name, "Wedge3D6N");
  assert.equal(r.model.blocks[8].name, "Pyramid3D5N");
  assert.equal(r.model.blocks[9].name, "NoDigits");
  assert.equal(r.model.blocks[9].count, 0);
  assert.equal(r.model.blocks[10], blocks[10], "skipped block passes through");
  assert.deepEqual(r.skippedBlocks, ["LinearTri", "CubicTri", "Wedge18", "NoType"]);
});

test("linearize WASM matches TS for orphan early/full paths, fields and sparse node ids", opts, () => {
  const earlyModel = makeModel(
    [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [block("Elements", "Tet10", 24, 10, [1, 2, 3, 4, 1, 2, 3, 4, 1, 2], [1])],
    {
      fields: [
        {
          kind: "Nodal",
          variable: "T",
          components: 1,
          ids: Int32Array.from([1, 2, 3, 4]),
          values: Float64Array.from([1, 2, 3, 4]),
          fixed: Uint8Array.from([1, 0, 1, 0]),
          dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
          numericType: "float",
          provenance: "source",
        },
        {
          kind: "Elemental",
          variable: "E",
          components: 1,
          ids: Int32Array.from([1]),
          values: Float64Array.from([9]),
        },
      ],
    }
  );
  const early = check(earlyModel);
  assert.equal(early.removedNodes, 0);
  assert.equal("derived" in early.model, true);
  assert.equal(early.model.diagnostics.length, 1);
  assert.equal(early.model.fields[0].numericType, "float");

  const fullModel = makeModel(
    [
      [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1],
      [9, 9, 9], [10, 10, 10],
    ],
    [block("Elements", "Tet10", 24, 10, [1, 2, 3, 4, 5, 6, 5, 6, 5, 6], [1], [4])],
    {
      fields: [
        {
          kind: "Nodal",
          variable: "T",
          components: 2,
          ids: Int32Array.from([1, 2, 3, 4, 5, 6, 999]),
          values: Float64Array.from(
            Array.from({ length: 7 }, (_, i) => i + 1).flatMap((v) => [v, -v])
          ),
          fixed: Uint8Array.from([1, 0, 1, 0, 1, 0, 1]),
          dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
          numericType: "float",
          provenance: "source",
        },
        {
          kind: "Nodal",
          variable: "EMPTY",
          components: 1,
          ids: new Int32Array(0),
          values: new Float64Array(0),
        },
        {
          kind: "Elemental",
          variable: "E",
          components: 1,
          ids: Int32Array.from([1]),
          values: Float64Array.from([7]),
        },
      ],
      parts: [
        {
          name: "P",
          path: "P",
          nodeIds: Int32Array.from([1, 2]),
          elementIds: Int32Array.from([1]),
          conditionIds: Int32Array.from([]),
          geometryIds: Int32Array.from([]),
          constraintIds: Int32Array.from([6]),
          children: [],
        },
      ],
    }
  );
  const full = check(fullModel);
  assert.equal(full.removedNodes, 2);
  assert.equal(full.model.nodeCount, 4);
  assert.equal("derived" in full.model, false);
  assert.equal(full.model.diagnostics.length, 0);
  assert.deepStrictEqual(full.model.fields[0].ids, Int32Array.from([1, 2, 3, 4]));
  assert.equal(full.model.fields[0].numericType, undefined);
  assert.deepStrictEqual(full.model.fields[0].dimensions, { exponents: [0, 0, 0, 1, 0, 0, 0] });
  assert.equal(full.model.fields[1].ids.length, 0);
  assert.equal(full.model.fields[2], fullModel.fields[2]);

  // Sparse large ids exercise the NodeIndex sparse fallback.
  const sparse = makeModel(
    [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [2, 2, 2]],
    [block("Elements", "Tet10", 24, 10, [100000000, 200000000, 300000000, 400000000, 500000000, 500000000, 1, 1, 1, 1], [1])],
    { nodeIds: [100000000, 200000000, 300000000, 400000000, 500000000] }
  );
  // Mid-side node 500000000 is referenced only by dropped mid slots and removed.
  const sr = check(sparse);
  assert.equal(sr.removedNodes, 1);
});

test("linearize WASM matches TS for constraint filtering, part pruning and undefined/empty constraints", opts, () => {
  const coords = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [5, 5, 5],
  ];
  const baseFields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "T",
      components: 1,
      ids: Int32Array.from([1, 2, 3, 4, 5]),
      values: Float64Array.from([1, 2, 3, 4, 5]),
    },
  ];
  const makeWith = (
    constraints: ConstraintBlock[] | undefined,
    partNodes: number[] = [1, 2],
    partConstraints: number[] = [6]
  ) =>
    makeModel(
      coords,
      [block("Elements", "Tet10", 24, 10, [1, 2, 3, 4, 5, 5, 5, 5, 5, 5], [1])],
      {
        fields: baseFields,
        constraints,
        parts: [
          {
            name: "P",
            path: "P",
            nodeIds: Int32Array.from(partNodes),
            elementIds: Int32Array.from([1]),
            conditionIds: Int32Array.from([]),
            geometryIds: Int32Array.from([]),
            constraintIds: Int32Array.from(partConstraints),
            children: [],
          },
        ],
      }
    );
  const dropped = makeWith([
    {
      name: "LinearMasterSlaveConstraint",
      variables: ["DISPLACEMENT_X"],
      rows: [
        { kind: "linear", id: 6, constant: 0, weights: [1], slaveIds: [1], masterIds: [2] },
        { kind: "linear", id: 7, constant: 0, weights: [1], slaveIds: [1], masterIds: [5] },
        { kind: "raw", text: "raw row" },
      ],
    },
  ]);
  const rd = check(dropped);
  assert.equal(rd.droppedConstraints, 1);
  assert.deepStrictEqual(rd.model.subModelParts[0].constraintIds, Int32Array.from([6]));

  // Undefined constraints: no constraint mutation, parts untouched.
  const ru = check(makeWith(undefined));
  assert.equal(ru.model.constraints, undefined);
  assert.deepStrictEqual(ru.model.subModelParts[0].constraintIds, Int32Array.from([6]));

  // Empty constraints [] are truthy in JS: filtered to undefined, but dropped is
  // 0 so the part constraint list is not pruned.
  const re = check(makeWith([]));
  assert.equal(re.model.constraints, undefined);
  assert.deepStrictEqual(re.model.subModelParts[0].constraintIds, Int32Array.from([6]));

  // Raw-only constraints survive; dropped is 0, so part lists stay untouched.
  const rr = check(makeWith([
    { name: "", variables: [], rows: [{ kind: "raw", text: "raw only" }] },
  ]));
  assert.equal(rr.model.constraints?.length, 1);
  assert.deepStrictEqual(rr.model.subModelParts[0].constraintIds, Int32Array.from([6]));

  // A part listing the would-be orphan node keeps it alive, so the constraint
  // naming it survives and droppedConstraints is 0.
  const keptByPart = check(makeWith([
    {
      name: "LinearMasterSlaveConstraint",
      variables: ["DISPLACEMENT_X"],
      rows: [
        { kind: "linear", id: 6, constant: 0, weights: [1], slaveIds: [1], masterIds: [5] },
      ],
    },
  ], [1, 2, 5]));
  assert.equal(keptByPart.droppedConstraints, 0);
  assert.equal(keptByPart.removedNodes, 0);
  assert.equal(keptByPart.model.nodeCount, 5);
});
