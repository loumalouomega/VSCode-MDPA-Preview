import { test } from "node:test";
import assert from "node:assert/strict";
import {
  removeOrphanNodes,
  removeOrphanNodesTs,
  type RemoveOrphanNodesResult,
} from "../parser/removeOrphanNodesHost";
import type { FieldData, MdpaModel, SubModelPart } from "../parser/types";
import type { ConstraintBlock } from "../parser/constraintsParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmRemoveOrphanNodes;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmRemoveOrphanNodes not built",
};

function check(model: MdpaModel): RemoveOrphanNodesResult {
  const before = JSON.stringify({
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    fields: model.fields.map((f) => ({
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
    })),
    parts: model.subModelParts,
    constraints: model.constraints,
  });
  const got = removeOrphanNodes(model);
  const want = removeOrphanNodesTs(model);
  assert.deepStrictEqual(got, want);
  assert.equal(
    JSON.stringify({
      nodeIds: Array.from(model.nodeIds),
      coords: Array.from(model.coords),
      fields: model.fields.map((f) => ({
        ids: Array.from(f.ids),
        values: Array.from(f.values),
        fixed: f.fixed ? Array.from(f.fixed) : undefined,
      })),
      parts: model.subModelParts,
      constraints: model.constraints,
    }),
    before,
    "input mutated"
  );
  return got;
}

function field(
  kind: FieldData["kind"],
  variable: string,
  ids: number[],
  values: number[],
  extra: Partial<FieldData> = {}
): FieldData {
  return {
    kind,
    variable,
    components: 1,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
    ...extra,
  };
}

function baseModel(): MdpaModel {
  const parts: SubModelPart[] = [
    {
      name: "Body",
      path: "Body",
      nodeIds: Int32Array.from([1, 5, 5]),
      elementIds: Int32Array.from([1, 2]),
      conditionIds: Int32Array.from([10]),
      geometryIds: Int32Array.from([20]),
      constraintIds: Int32Array.from([5]),
      data: [{ key: "k", value: "v" }],
      children: [
        {
          name: "Child",
          path: "Body/Child",
          nodeIds: Int32Array.from([6]),
          elementIds: Int32Array.from([]),
          conditionIds: Int32Array.from([]),
          geometryIds: Int32Array.from([]),
          constraintIds: Int32Array.from([]),
          children: [],
        },
      ],
    },
  ];
  const constraints: ConstraintBlock[] = [
    {
      name: "LinearMasterSlaveConstraint",
      variables: ["DISPLACEMENT_X"],
      rows: [
        { kind: "linear", id: 5, constant: 0, weights: [1], slaveIds: [1], masterIds: [6] },
        { kind: "linear", id: 6, constant: 0, weights: [1], slaveIds: [2], masterIds: [99] },
        { kind: "raw", text: "raw row" },
      ],
    },
  ];
  const fields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "T",
      components: 2,
      ids: Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8, 99, 888]),
      values: Float64Array.from(
        Array.from({ length: 10 }, (_, i) => i + 0.5).flatMap((v) => [v, -v])
      ),
      fixed: Uint8Array.from([1, 0, 1, 0, 1, 1, 0, 0, 1, 0]),
      dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
      numericType: "float",
      provenance: "nodal",
    },
    field("Nodal", "EMPTY", [], []),
    {
      kind: "Elemental",
      variable: "E",
      components: 1,
      ids: Int32Array.from([1, 2]),
      values: Float64Array.from([10, 20]),
      fixed: Uint8Array.from([1, 0]),
      dimensions: { exponents: [1, -1, -2, 0, 0, 0, 0] },
      numericType: "integer",
    },
    {
      kind: "Conditional",
      variable: "C",
      components: 1,
      ids: Int32Array.from([10]),
      values: Float64Array.from([30]),
      provenance: "cond",
    },
  ];
  return {
    nodeCount: 8,
    nodeIds: Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8]),
    coords: Float32Array.from([
      0, 0, 0,
      1, 0, 0,
      0, 1, 0,
      2, 0, 0,
      5, 5, 5,
      6, 6, 6,
      100, 100, 100,
      -50, -50, -50,
    ]),
    blocks: [
      {
        kind: "Elements",
        name: "Tri",
        vtkCellType: 5,
        count: 2,
        stride: 3,
        entityIds: Int32Array.from([1, 2]),
        propertyIds: Int32Array.from([0, 0]),
        connectivity: Int32Array.from([1, 2, 3, 2, 4, 99]),
      },
    ],
    subModelParts: parts,
    meta: [{ label: "Begin ModelPartData", lineCount: 2 }],
    properties: [{ id: 0, variables: {}, tables: [] }],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    constraints,
    fields,
    diagnostics: [{ line: 3, message: "source diag" }],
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
    bounds: { min: [0, 0, 0], max: [100, 100, 100] },
  };
}

test("removeOrphanNodes WASM matches TS for used cells/parts/constraints, fields and bounds", opts, () => {
  const model = baseModel();
  const r = check(model);
  assert.equal(r.removed, 2); // nodes 7 and 8 are orphaned
  assert.deepStrictEqual(r.model.nodeIds, Int32Array.from([1, 2, 3, 4, 5, 6]));
  assert.equal(r.model.diagnostics.length, 0);
  assert.equal("derived" in r.model, false);
  assert.deepStrictEqual(r.model.bounds.min, [0, 0, 0]);
  assert.deepStrictEqual(r.model.bounds.max, [6, 6, 6]);
  const t = r.model.fields.find((f) => f.variable === "T")!;
  // Used contains the dangling constraint node 99, so that Nodal record stays.
  assert.deepStrictEqual(t.ids, Int32Array.from([1, 2, 3, 4, 5, 6, 99]));
  assert.equal(t.numericType, undefined);
  assert.equal(t.provenance, undefined);
  assert.equal(r.model.fields.find((f) => f.variable === "E")!.numericType, "integer");
});

test("removeOrphanNodes WASM matches TS for no-orphan early return, duplicate node ids and empty models", opts, () => {
  const base = baseModel();
  const noOrphans: MdpaModel = {
    ...base,
    nodeCount: 3,
    nodeIds: Int32Array.from([1, 2, 3]),
    coords: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    blocks: [{
      ...base.blocks[0],
      count: 1,
      entityIds: Int32Array.from([1]),
      connectivity: Int32Array.from([1, 2, 3]),
    }],
    subModelParts: [{
      ...base.subModelParts[0],
      nodeIds: Int32Array.from([]),
      children: [],
    }],
    constraints: undefined,
    fields: [
      {
        ...base.fields[0],
        ids: Int32Array.from([1, 2, 3]),
        values: Float64Array.from([1, 2, 3, 4, 5, 6]),
        fixed: Uint8Array.from([1, 0, 1]),
      },
    ],
  };
  const noop = removeOrphanNodes(noOrphans);
  assert.equal(noop.model, noOrphans);
  assert.equal(noop.removed, 0);

  // Duplicate node ids: both copies survive when the id is used, and the
  // coordinate row is the index map's last-wins row.
  const duplicate: MdpaModel = {
    ...base,
    nodeCount: 3,
    nodeIds: Int32Array.from([1, 1, 2]),
    coords: Float32Array.from([0, 0, 0, 9, 9, 9, 5, 5, 5]),
    blocks: [{
      ...base.blocks[0],
      count: 1,
      entityIds: Int32Array.from([1]),
      connectivity: Int32Array.from([1, 1, 1]),
    }],
    subModelParts: [],
    constraints: undefined,
    fields: [
      field("Nodal", "T", [1, 2], [10, 20], {
        fixed: Uint8Array.from([1, 0]),
        dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
      }),
    ],
  };
  const dup = check(duplicate);
  assert.equal(dup.removed, 1);
  assert.deepStrictEqual(dup.model.nodeIds, Int32Array.from([1, 1]));
  assert.deepStrictEqual(dup.model.bounds.min, [9, 9, 9]);

  const empty: MdpaModel = {
    nodeCount: 0,
    nodeIds: new Int32Array(0),
    coords: new Float32Array(0),
    blocks: [],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [0, 0, 0] },
  };
  const er = removeOrphanNodes(empty);
  assert.equal(er.model, empty);
  assert.equal(er.removed, 0);
  assert.deepStrictEqual(er, removeOrphanNodesTs(empty));

  // An empty constraint list carries no node ids; Nodal fixity flags and
  // dimensions follow surviving rows, and an unsupported non-Nodal field stays.
  const withEmptyConstraints = check({
    ...base,
    constraints: [],
    fields: [
      ...base.fields,
      field("Elemental", "SCALAR", [1, 2], [3, 4]),
    ],
  });
  assert.equal(withEmptyConstraints.removed, 2);
});
