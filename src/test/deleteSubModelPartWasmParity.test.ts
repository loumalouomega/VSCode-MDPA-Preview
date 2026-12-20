import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deleteSubModelPart,
  deleteSubModelPartTs,
  type DeleteSubModelPartResult,
} from "../parser/deleteSubModelPartHost";
import type {
  EntityBlock,
  FieldData,
  MdpaModel,
  SubModelPart,
} from "../parser/types";
import type { ConstraintBlock } from "../parser/constraintsParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmDeleteSubModelPart;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmDeleteSubModelPart not built",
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

function check(model: MdpaModel, path: string): DeleteSubModelPartResult {
  const before = snapshot(model);
  const got = deleteSubModelPart(model, path);
  const want = deleteSubModelPartTs(model, path);
  assert.deepStrictEqual(got, want);
  assert.equal(snapshot(model), before, "input mutated");
  return got;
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

function part(
  name: string,
  nodeIds: number[],
  elementIds: number[],
  conditionIds: number[],
  geometryIds: number[],
  constraintIds: number[],
  children: SubModelPart[] = []
): SubModelPart {
  const path = name;
  return {
    name,
    path,
    nodeIds: Int32Array.from(nodeIds),
    elementIds: Int32Array.from(elementIds),
    conditionIds: Int32Array.from(conditionIds),
    geometryIds: Int32Array.from(geometryIds),
    constraintIds: Int32Array.from(constraintIds),
    children,
  };
}

function richModel(overrides: Partial<MdpaModel> = {}): MdpaModel {
  const coords = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [2, 0, 0],
    [1, 1, 0],
    [10, 10, 0],
  ];
  const flat = new Float32Array(coords.length * 3);
  coords.forEach((p, i) => flat.set(p, i * 3));
  const constraints: ConstraintBlock[] = [
    {
      name: "LinearMasterSlaveConstraint",
      variables: ["DISPLACEMENT_X"],
      rows: [
        { kind: "linear", id: 5, constant: 0, weights: [1], slaveIds: [1], masterIds: [2] },
        { kind: "linear", id: 6, constant: 0, weights: [1], slaveIds: [2], masterIds: [4] },
        { kind: "linear", id: 7, constant: 0, weights: [1], slaveIds: [2], masterIds: [3] },
        { kind: "linear", id: 8, constant: 0, weights: [1], slaveIds: [3], masterIds: [6] },
        { kind: "raw", text: "raw row" },
      ],
    },
  ];
  const fields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "T",
      components: 2,
      ids: Int32Array.from([1, 2, 3, 4, 5, 6]),
      values: Float64Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      fixed: Uint8Array.from([1, 0, 1, 0, 1, 0]),
      dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
      numericType: "float",
      provenance: "source",
    },
    {
      kind: "Nodal",
      variable: "EMPTY_NODAL",
      components: 1,
      ids: new Int32Array(0),
      values: new Float64Array(0),
    },
    {
      kind: "Elemental",
      variable: "E",
      components: 2,
      ids: Int32Array.from([1, 2, 99]),
      values: Float64Array.from([10, 20, 30, 40, 50, 60]),
      dimensions: { exponents: [1, -1, -2, 0, 0, 0, 0] },
      fixed: Uint8Array.from([1, 0, 1]),
      numericType: "integer",
      provenance: "elem",
    },
    {
      kind: "Conditional",
      variable: "C",
      components: 1,
      ids: Int32Array.from([10, 11]),
      values: Float64Array.from([100, 200]),
      fixed: Uint8Array.from([1, 1]),
    },
    {
      kind: "Elemental",
      variable: "EMPTY_E",
      components: 1,
      ids: new Int32Array(0),
      values: new Float64Array(0),
    },
  ];
  const parts: SubModelPart[] = [
    {
      ...part("Keep", [1, 2, 3], [2], [11], [21], [5, 6]),
      children: [part("Keep/Child", [2], [2], [], [], [6])],
    },
    {
      ...part("Body", [3, 4, 5, 6], [1], [10], [20], [7, 8]),
      data: [{ key: "note", value: "deleted" }],
      children: [part("Body/Inner", [4, 5], [99], [], [], [9])],
    },
  ];
  return {
    nodeCount: 6,
    nodeIds: Int32Array.from([1, 2, 3, 4, 5, 6]),
    coords: flat,
    blocks: [
      block("Elements", "Tri3", 5, 3, [1, 2, 3, 2, 4, 5], [1, 2], [7, 8]),
      block("Conditions", "Line2", 3, 2, [1, 2, 2, 4], [10, 11], [9, 10]),
      block("Geometries", "Edge", 3, 2, [1, 2, 2, 5], [20, 21]),
    ],
    subModelParts: parts,
    meta: [{ label: "Begin ModelPartData", lineCount: 2 }],
    properties: [{ id: 0, variables: {}, tables: [] }],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    constraints,
    fields,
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
    is3D: false,
    bounds: { min: [0, 0, 0], max: [10, 10, 0] },
    ...overrides,
  };
}

test("deleteSubModelPart WASM matches TS for subtree deletion, blocks, fields, parts and constraints", opts, () => {
  const model = richModel();
  const r = check(model, "Body");
  assert.equal(r.deleted, true);
  assert.equal(r.model.diagnostics.length, 0);
  assert.equal("derived" in r.model, false);
  assert.equal(r.model.blocks[0].count, 1);
  assert.deepStrictEqual(r.model.blocks[0].entityIds, Int32Array.from([2]));
  assert.deepStrictEqual(r.model.fields.find((f) => f.variable === "E")!.ids, Int32Array.from([2]));
  assert.deepStrictEqual(r.model.fields.find((f) => f.variable === "C")!.ids, Int32Array.from([11]));
  assert.equal(r.model.subModelParts.length, 1);
  assert.equal(r.model.subModelParts[0].name, "Keep");

  // Nested path deletes only that subtree; parent parts survive.
  const nested = check(model, "Body/Inner");
  assert.equal(nested.deleted, true);
  assert.equal(nested.model.subModelParts[0].name, "Keep");
  assert.equal(nested.model.subModelParts[1].name, "Body");
  assert.equal(nested.model.subModelParts[1].children.length, 0);

  const missing = deleteSubModelPart(model, "No/Such/Part");
  assert.equal(missing.model, model);
  assert.equal(missing.deleted, false);
  assert.deepStrictEqual(missing, deleteSubModelPartTs(model, "No/Such/Part"));
});

test("deleteSubModelPart WASM matches TS for orphan-early, empty constraints and undefined constraints", opts, () => {
  const model = richModel();
  // Empty part deletion removes no cells: all nodes remain referenced by the
  // surviving parts/blocks, and the spread trimmed model keeps extra fields.
  const emptyModel = richModel({
    subModelParts: [
      ...model.subModelParts,
      part("Empty", [1], [], [], [], []),
    ],
  });
  const early = check(emptyModel, "Empty");
  assert.equal(early.deleted, true);
  assert.equal(early.model.nodeCount, model.nodeCount);
  assert.equal("derived" in early.model, true);
  assert.equal(early.model.diagnostics.length, 0);
  assert.equal(early.model.fields.find((f) => f.variable === "T")!.numericType, "float");

  const noConstraints = check(
    richModel({ constraints: undefined }),
    "Body"
  );
  assert.equal(noConstraints.model.constraints, undefined);
  assert.deepStrictEqual(
    noConstraints.model.subModelParts[0].constraintIds,
    Int32Array.from([5, 6])
  );

  // model.constraints = [] plus a deleted part listing a constraint id makes
  // the claimed-id filter produce undefined before the node filter, leaving
  // surviving part constraintIds untouched.
  const emptyConstraintsWithRemovedClaim = check(
    richModel({ constraints: [] }),
    "Body"
  );
  assert.equal(emptyConstraintsWithRemovedClaim.model.constraints, undefined);
  assert.deepStrictEqual(
    emptyConstraintsWithRemovedClaim.model.subModelParts[0].constraintIds,
    Int32Array.from([5, 6])
  );

  // model.constraints = [] with no removed constraint claims stays truthy into
  // the node filter/prune branch, which empties surviving part constraintIds.
  const emptyConstraintsNoClaim = check(
    richModel({
      constraints: [],
      subModelParts: [
        model.subModelParts[0],
        {
          ...part("Body", [3, 4, 5, 6], [1], [10], [20], []),
          children: [part("Body/Inner", [4, 5], [99], [], [], [])],
        },
      ],
    }),
    "Body"
  );
  assert.equal(emptyConstraintsNoClaim.model.constraints, undefined);
  assert.deepStrictEqual(
    emptyConstraintsNoClaim.model.subModelParts[0].constraintIds,
    new Int32Array(0)
  );

  // Raw-only constraints survive the node predicate and prune constraint ids.
  const rawOnly = check(
    richModel({
      constraints: [
        { name: "", variables: [], rows: [{ kind: "raw", text: "raw only" }] },
      ],
    }),
    "Body"
  );
  assert.equal(rawOnly.model.constraints?.length, 1);
  assert.deepStrictEqual(
    rawOnly.model.subModelParts[0].constraintIds,
    new Int32Array(0)
  );

  // Duplicate entity ids and all-rows-removed blocks.
  const dup = richModel({
    blocks: [
      block("Elements", "Tri", 5, 3, [1, 2, 3, 1, 2, 3], [1, 1], [4, 5]),
    ],
    fields: [
      {
        kind: "Elemental",
        variable: "E",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([9]),
      },
    ],
    subModelParts: [
      part("Keep", [1, 2], [1], [], [], []),
      part("Body", [], [1], [], [], []),
    ],
    constraints: undefined,
  });
  const dupResult = check(dup, "Body");
  assert.equal(dupResult.model.blocks.length, 0);
  assert.deepStrictEqual(dupResult.model.fields[0].ids, new Int32Array(0));
});
