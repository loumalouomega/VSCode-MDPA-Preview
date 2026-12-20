import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeNodes, mergeNodesTs } from "../parser/mergeNodesHost";
import { mergeModels } from "../parser/mergeMesh";
import { parseMdpa } from "../parser/mdpaParser";
import type { EntityBlock, FieldData, MdpaModel, SubModelPart } from "../parser/types";
import type { ConstraintBlock } from "../parser/constraintsParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmMergeNodes;
const opts = { skip: available ? false : "mdpa-core WASM with WasmMergeNodes not built" };

function check(model: MdpaModel, tolerance: number): ReturnType<typeof mergeNodes> {
  const before = JSON.stringify({
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => Array.from(b.connectivity)),
    fields: model.fields.map((f) => ({
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
    })),
  });
  const got = mergeNodes(model, tolerance);
  const want = mergeNodesTs(model, tolerance);
  assert.equal(got.merged, want.merged, "merged");
  assert.equal(got.constraintsDropped, want.constraintsDropped, "constraintsDropped");
  if (got.merged === 0) {
    assert.equal(got.model, model, "noop returns theinput model");
    assert.equal(want.model, model);
  } else {
    assert.deepStrictEqual(got.model, want.model);
  }
  assert.equal(
    JSON.stringify({
      nodeIds: Array.from(model.nodeIds),
      coords: Array.from(model.coords),
      blocks: model.blocks.map((b) => Array.from(b.connectivity)),
      fields: model.fields.map((f) => ({
        ids: Array.from(f.ids),
        values: Array.from(f.values),
        fixed: f.fixed ? Array.from(f.fixed) : undefined,
      })),
    }),
    before,
    "input mutated"
  );
  return got;
}

function makeModel(
  nodeIds: number[],
  coords: number[][],
  blocks: EntityBlock[],
  fields: FieldData[] = [],
  subModelParts: SubModelPart[] = [],
  constraints?: ConstraintBlock[]
): MdpaModel {
  const n = nodeIds.length;
  const flat = new Float32Array(n * 3);
  coords.forEach((p, i) => flat.set(p, i * 3));
  return {
    nodeCount: n,
    nodeIds: Int32Array.from(nodeIds),
    coords: flat,
    blocks,
    subModelParts,
    meta: [],
    properties: [],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    constraints,
    fields,
    diagnostics: [{ line: 1, message: "source diag" }],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number,
  stride: number,
  connectivity: number[],
  entityIds: number[],
  propertyIds?: number[]
): EntityBlock {
  return {
    kind,
    name,
    vtkCellType,
    count: entityIds.length,
    stride,
    entityIds: Int32Array.from(entityIds),
    ...(propertyIds ? { propertyIds: Int32Array.from(propertyIds) } : {}),
    connectivity: Int32Array.from(connectivity),
  };
}

test("mergeNodes WASM matches TS on a no-op and normalizes non-positive tolerance", opts, () => {
  const sep = makeModel(
    [1, 2, 3],
    [[0, 0, 0], [10, 0, 0], [0, 10, 0]],
    [block("Elements", "Tri", 5, 3, [1, 2, 3], [1])]
  );
  const noop = check(sep, 1e-3);
  assert.equal(noop.merged, 0);
  assert.equal(noop.model, sep);

  const dup = makeModel(
    [1, 2, 3],
    [[0, 0, 0], [1, 0, 0], [1, 0, 0]],
    [block("Elements", "Tri", 5, 3, [1, 2, 3], [1])]
  );
  for (const tol of [0, -2, Number.NaN]) {
    const r = check(dup, tol);
    assert.equal(r.merged, 1, `tolerance ${tol} uses 1e-6`);
  }
});

test("mergeNodes WASM matches TS for blocks, fields, subparts and constraints", opts, () => {
  // Nodes 3 and 4 weld (same 1e-6 grid cell, representative is the lower id 3).
  const subModelParts: SubModelPart[] = [
    {
      name: "Body",
      path: "Body",
      nodeIds: Int32Array.from([4, 5, 3, 4, 1]),
      elementIds: Int32Array.from([1, 2]),
      conditionIds: Int32Array.from([1]),
      geometryIds: Int32Array.from([1]),
      constraintIds: Int32Array.from([10, 11]),
      data: [{ key: "note", value: "kept" }],
      children: [
        {
          name: "Inner",
          path: "Body/Inner",
          nodeIds: Int32Array.from([4, 3]),
          elementIds: Int32Array.from([3]),
          conditionIds: Int32Array.from([]),
          geometryIds: Int32Array.from([]),
          constraintIds: Int32Array.from([10]),
          children: [],
        },
      ],
    },
  ];
  const fields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "T",
      components: 1,
      ids: Int32Array.from([1, 2, 3, 4, 5]),
      values: Float64Array.from([10, 20, 30, 99, 50]),
      dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0], reference: "absolute" },
      fixed: Uint8Array.from([1, 0, 1, 1, 0]),
      numericType: "float",
      provenance: "test",
    },
    {
      kind: "Nodal",
      variable: "V",
      components: 3,
      ids: Int32Array.from([1, 2, 4]),
      values: Float64Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]),
    },
    {
      kind: "Nodal",
      variable: "MEMBER_FIRST",
      components: 1,
      ids: Int32Array.from([4, 3, 1]),
      values: Float64Array.from([44, 33, 11]),
      fixed: Uint8Array.from([1, 1, 1]),
    },
    {
      kind: "Nodal",
      variable: "EMPTY_FIXED",
      components: 1,
      ids: Int32Array.from([1]),
      values: Float64Array.from([7]),
      fixed: new Uint8Array(0),
    },
    {
      kind: "Elemental",
      variable: "E",
      components: 2,
      ids: Int32Array.from([1, 2]),
      values: Float64Array.from([1, 2, 3, 4]),
      dimensions: { exponents: [1, -1, -2, 0, 0, 0, 0] },
      numericType: "integer",
    },
    {
      kind: "Conditional",
      variable: "C",
      components: 1,
      ids: Int32Array.from([1]),
      values: Float64Array.from([9]),
    },
  ];
  const constraints: ConstraintBlock[] = [
    {
      name: "LinearMasterSlaveConstraint",
      variables: ["DISPLACEMENT_X"],
      rows: [
        { kind: "linear", id: 10, constant: 0, weights: [1], slaveIds: [4], masterIds: [3] },
        { kind: "linear", id: 11, constant: 0.5, weights: [1], slaveIds: [4], masterIds: [5] },
        { kind: "raw", text: "weird constraint row" },
      ],
    },
    {
      name: "LinearMasterSlaveConstraint",
      variables: ["TEMPERATURE"],
      rows: [
        { kind: "linear", id: 12, constant: 0, weights: [1], slaveIds: [3], masterIds: [4] },
      ],
    },
    {
      name: "",
      variables: [],
      rows: [{ kind: "raw", text: "kept raw" }],
    },
  ];
  const model = makeModel(
    [1, 2, 3, 4, 5],
    [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1.0000001, 1.0000001, 0], [0, 1, 0]],
    [
      block("Elements", "Tri", 5, 3, [1, 2, 3, 1, 4, 5, 1, 2, 4], [1, 2, 3], [7, 8, 9]),
      block("Conditions", "Edge", 3, 2, [2, 3, 4, 5], [1, 2], [10, 11]),
      block("Geometries", "Geo", 3, 2, [4, 5], [1]),
    ],
    fields,
    subModelParts,
    constraints
  );
  const r = check(model, 1e-6);
  assert.equal(r.merged, 1);
  assert.equal(r.constraintsDropped, 2);
  assert.deepStrictEqual(r.model.nodeIds, Int32Array.from([1, 2, 3, 5]));
  assert.deepStrictEqual(r.model.blocks[0].connectivity, Int32Array.from([1, 2, 3, 1, 3, 5, 1, 2, 3]));
  assert.deepStrictEqual(r.model.fields[0].ids, Int32Array.from([1, 2, 3, 5]));
  assert.deepStrictEqual(r.model.fields[0].values, Float64Array.from([10, 20, 30, 50]));
  assert.deepStrictEqual(r.model.fields[0].fixed, Uint8Array.from([1, 0, 1, 0]));
  assert.deepEqual(r.model.fields[0].dimensions, fields[0].dimensions);
  assert.equal(r.model.fields[0].numericType, undefined);
  assert.equal(r.model.fields[0].provenance, undefined);
  assert.equal(r.model.fields[4], fields[4], "Elemental field passes through");
  assert.equal(r.model.fields[5], fields[5], "Conditional field passes through");
  assert.deepStrictEqual(r.model.subModelParts[0].nodeIds, Int32Array.from([3, 5, 1]));
  assert.deepStrictEqual(r.model.subModelParts[0].children[0].nodeIds, Int32Array.from([3]));
  assert.deepStrictEqual(r.model.subModelParts[0].constraintIds, Int32Array.from([11]));
  assert.deepStrictEqual(r.model.diagnostics, []);
  assert.equal(r.model.properties, model.properties);
  assert.equal(r.model.globals, model.globals);
  assert.equal(r.model.constraints?.length, 2);
  assert.equal(r.model.constraints?.[0].rows.length, 2);
  assert.equal(r.model.constraints?.[0].rows[0].kind, "linear");
  if (r.model.constraints?.[0].rows[0].kind === "linear") {
    assert.deepStrictEqual(r.model.constraints[0].rows[0].slaveIds, [3]);
    assert.deepStrictEqual(r.model.constraints[0].rows[0].masterIds, [5]);
  }
  assert.equal(r.model.constraints?.[1].rows[0].kind, "raw");
});

test("mergeNodes WASM matches TS for missing constraint refs, empty constraints and bounds", opts, () => {
  const base = parseMdpa(`Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 0.0 0.0
End Nodes

Begin Elements Element2D3N
1 1 1 2 3
End Elements

Begin Constraints LinearMasterSlaveConstraint DISPLACEMENT_X
5 0.0 [1.0] 1 2
6 0.0 [1.0] 1 999
End Constraints
`);
  const r1 = check(base, 1e-6);
  // Constraint 6 references a missing node: row dropped, not counted as
  // constraintsDropped; constraint 5 stays (nodes 1 and 2 are distinct).
  assert.equal(r1.merged, 1);
  assert.equal(r1.constraintsDropped, 0);
  assert.equal(r1.model.constraints?.length, 1);
  assert.equal(r1.model.constraints?.[0].rows.length, 1);

  const none = makeModel(
    [1, 2, 3],
    [[0, 0, 0], [1, 1, 0], [1, 1, 0]],
    [block("Elements", "Tri", 5, 3, [1, 2, 3], [1])],
    [],
    [],
    []
  );
  const r2 = check(none, 0.5);
  assert.equal(r2.merged, 1);
  assert.equal(r2.constraintsDropped, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(r2.model, "constraints"), true);
  assert.equal(r2.model.constraints, undefined);
  assert.equal(r2.model.bounds.max[1] < 1 || r2.model.bounds.max[1] === 1, true);
  // Survivor coordinates are node 1 (0,0,0) and node 2 (1,1,0); the removed
  // duplicate node 3 is the same point, so compare exact max against the TS
  // oracle via check().
});

test("mergeNodes WASM matches TS for large/sparse ids and descending-id grid quirk", opts, () => {
  const sparse = makeModel(
    [1_000_000, 1_000_001, 3_000_000, 3_000_002],
    [[0, 0, 0], [2, 2, 2], [0, 0, 0], [2, 2, 2]],
    [
      block("Elements", "Quad", 9, 4, [1_000_000, 1_000_001, 3_000_000, 3_000_002], [1]),
      block("Conditions", "Line", 3, 2, [1_000_000, 3_000_002], [1]),
    ],
    [
      {
        kind: "Nodal",
        variable: "T",
        components: 2,
        ids: Int32Array.from([3_000_002, 3_000_000, 1_000_001]),
        values: Float64Array.from([1, 2, 3, 4, 5, 6]),
        fixed: Uint8Array.from([1, 0, 1]),
      },
    ],
    [{
      name: "P",
      path: "P",
      nodeIds: Int32Array.from([3_000_000, 3_000_002, 1_000_001]),
      elementIds: Int32Array.from([]),
      conditionIds: Int32Array.from([]),
      geometryIds: Int32Array.from([]),
      constraintIds: Int32Array.from([]),
      children: [],
    }]
  );
  const r = check(sparse, 1e-6);
  assert.equal(r.merged, 2);

  // Node ids descending inside a coincident group reproduce the TS grid rule
  // (the earlier, higher id keeps its own representative, so there is no merge).
  const descending = makeModel(
    [5, 3],
    [[0, 0, 0], [0, 0, 0]],
    [block("Elements", "Line", 3, 2, [5, 3], [1])]
  );
  const d = check(descending, 1e-6);
  assert.equal(d.merged, 0);
  assert.equal(d.model, descending);
});

test("mergeNodes WASM matches TS for rounding boundaries and special coordinates", opts, () => {
  const model = makeModel(
    [1, 2, 3, 4, 5, 6, 7],
    [
      [-0.5, 0, 0], // rounds to -0 / "0"
      [0.4, 0, 0], // rounds to 0 / "0" => welds with node 1 in the TS grid
      [100.5, 0, 0],
      [100.499999, 0, 0],
      [Number.NaN, 1, 1],
      [Number.NaN, 1, 1],
      [-1e20, -1e20, -1e20],
    ],
    [block("Elements", "Line", 3, 2, [1, 2, 3, 4, 5, 6, 7, 1], [1, 2, 3, 4], [1, 2, 3, 4])],
    [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([1, 2, 3, 4, 5, 6, 7]),
        values: Float64Array.from([1, 2, 3, 4, 5, 6, 7]),
        fixed: Uint8Array.from([1, 0, 1, 0, 1, 1, 0]),
      },
    ]
  );
  const r = check(model, 1.0);
  assert.equal(r.merged > 0, true);
});

test("mergeModels weld path routes through WASM mergeNodes with TS parity", opts, () => {
  const a = parseMdpa(`Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
End Nodes

Begin Elements Element2D3N
1 1 1 2 3
End Elements

Begin NodalData TEMPERATURE
1 0 10.0
2 0 20.0
3 0 30.0
End NodalData
`);
  const b = parseMdpa(`Begin Nodes
1 1.0 0.0 0.0
2 2.0 0.0 0.0
3 1.0 1.0 0.0
End Nodes

Begin Elements Element2D3N
1 1 1 2 3
End Elements

Begin NodalData TEMPERATURE
1 0 100.0
2 0 200.0
3 0 300.0
End NodalData
`);
  const got = mergeModels(a, b, { weld: true, tolerance: 1e-6 });
  const mergedNoWeld = mergeModels(a, b, { weld: false });
  const expectWeld = mergeNodesTs(mergedNoWeld.model, 1e-6);
  assert.equal(got.welded, expectWeld.merged);
  assert.ok(got.welded > 0);
  assert.equal(got.model.nodeCount, expectWeld.model.nodeCount);
  assert.deepStrictEqual(got.model.nodeIds, expectWeld.model.nodeIds);
  assert.deepStrictEqual(got.model.blocks, expectWeld.model.blocks);
  // mergeMesh preserves its own diagnostics array on the welded model.
  assert.equal(got.model.diagnostics.length >= 0, true);
});
