import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deleteEntities,
  deleteEntitiesTs,
  restrictToCells,
  restrictToCellsTs,
  restrictToElements,
  restrictToElementsTs,
  type CellSelection,
  type SelectCellsResult,
} from "../parser/selectCellsHost";
import type {
  EntityBlock,
  FieldData,
  MdpaModel,
  SubModelPart,
} from "../parser/types";
import type { ConstraintBlock } from "../parser/constraintsParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmSelectCells;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmSelectCells not built",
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
        { kind: "linear", id: 8, constant: 0, weights: [1], slaveIds: [3], masterIds: [6] },
        { kind: "raw", text: "raw row kept" },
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
      name: "Body",
      path: "Body",
      nodeIds: Int32Array.from([1, 2, 3, 4, 5, 6]),
      elementIds: Int32Array.from([1, 2, 99]),
      conditionIds: Int32Array.from([10, 11]),
      geometryIds: Int32Array.from([20, 21]),
      constraintIds: Int32Array.from([5, 6, 8, 99]),
      data: [{ key: "note", value: "kept" }],
      children: [
        {
          name: "Inner",
          path: "Body/Inner",
          nodeIds: Int32Array.from([2, 4, 5]),
          elementIds: Int32Array.from([2]),
          conditionIds: Int32Array.from([11]),
          geometryIds: Int32Array.from([21]),
          constraintIds: Int32Array.from([6, 5]),
          children: [],
        },
      ],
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

function checkCells(model: MdpaModel, keep: CellSelection): SelectCellsResult {
  const before = snapshot(model);
  const got = restrictToCells(model, keep);
  const want = restrictToCellsTs(model, keep);
  assert.deepStrictEqual(got, want);
  assert.equal(snapshot(model), before, "input mutated");
  return got;
}

function checkElements(
  model: MdpaModel,
  keepElements: ReadonlySet<number>
): SelectCellsResult {
  const before = snapshot(model);
  const got = restrictToElements(model, keepElements);
  const want = restrictToElementsTs(model, keepElements);
  assert.deepStrictEqual(got, want);
  assert.equal(snapshot(model), before, "input mutated");
  return got;
}

function checkDelete(
  model: MdpaModel,
  ids: {
    Elements?: readonly number[];
    Conditions?: readonly number[];
    Geometries?: readonly number[];
  }
): SelectCellsResult {
  const before = snapshot(model);
  const got = deleteEntities(model, ids);
  const want = deleteEntitiesTs(model, ids);
  assert.deepStrictEqual(got, want);
  assert.equal(snapshot(model), before, "input mutated");
  return got;
}

test("selectCells WASM matches TS for restrictToCells, restrictToElements and deleteEntities", opts, () => {
  const model = richModel();
  const keepAll = {
    Elements: new Set([1, 99]),
    Conditions: new Set([10]),
    Geometries: new Set([21]),
  };
  const rc = checkCells(model, keepAll);
  assert.equal(rc.keptElements, 1);
  assert.equal(rc.keptConditions, 1);
  assert.equal(rc.droppedElements, 1);
  assert.equal(rc.droppedConstraints, 2);

  const re = checkElements(model, new Set([1]));
  assert.equal(re.keptElements, 1);
  assert.equal(re.keptConditions, 1);
  assert.deepStrictEqual(re.model.subModelParts[0].geometryIds, Int32Array.from([20]));

  const de = checkDelete(model, {
    Elements: [2, 99, 1.5, Number.NaN, Number.POSITIVE_INFINITY],
  });
  assert.equal(de.keptElements, 1);
  assert.equal(de.droppedElements, 1);
  const deConds = checkDelete(model, { Conditions: [11] });
  assert.equal(deConds.keptConditions, 1);
  assert.deepStrictEqual(deConds.model.subModelParts[0].conditionIds, Int32Array.from([10]));
});

test("selectCells WASM matches TS for orphan-early, empty selections, constraints edge cases and duplicate ids", opts, () => {
  const model = richModel();
  // Selecting every cell makes usedNodes cover every declared node -> orphan
  // early-out: the restricted spread model retains metadata/Nodal fields.
  const earlyBase = richModel({
    nodeCount: 5,
    nodeIds: Int32Array.from([1, 2, 3, 4, 5]),
    coords: Float32Array.from([
      0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 1, 1, 0,
    ]),
  });
  const early = checkCells(earlyBase, {
    Elements: new Set([1, 2]),
    Conditions: new Set([10, 11]),
    Geometries: new Set([20, 21]),
  });
  assert.equal(early.keptElements, 2);
  assert.equal("derived" in early.model, true);
  assert.equal(early.model.diagnostics.length, 1);

  // Empty keep sets remove all blocks and declared nodes; Nodal fields slice to
  // empty rows and raw constraint rows survive the node predicate.
  const empty = checkCells(model, {
    Elements: new Set(),
    Conditions: new Set(),
    Geometries: new Set(),
  });
  assert.equal(empty.keptElements, 0);
  assert.equal(empty.model.nodeCount, 0);
  assert.deepStrictEqual(empty.model.bounds, { min: [0, 0, 0], max: [0, 0, 0] });
  assert.deepStrictEqual(empty.model.fields.find((f) => f.variable === "EMPTY_NODAL")!.ids, new Int32Array(0));

  // model.constraints = [] is truthy: part constraintIds filter to empty.
  const emptyConstraints = checkElements(
    richModel({ constraints: [] }),
    new Set([1])
  );
  assert.deepStrictEqual(emptyConstraints.model.subModelParts[0].constraintIds, new Int32Array(0));

  // No constraints slot leaves part constraintIds untouched.
  const noConstraints = checkElements(
    richModel({ constraints: undefined }),
    new Set([1])
  );
  assert.deepStrictEqual(
    noConstraints.model.subModelParts[0].constraintIds,
    Int32Array.from([5, 6, 8, 99])
  );

  // Duplicate entity ids and duplicate node ids follow the oracle's id-based
  // filtering and last-wins node index.
  const duplicate = richModel({
    nodeCount: 3,
    nodeIds: Int32Array.from([1, 1, 2]),
    coords: Float32Array.from([0, 0, 0, 9, 9, 9, 5, 5, 5]),
    blocks: [
      block("Elements", "Tri", 5, 3, [1, 2, 1, 1, 2, 1], [1, 1]),
    ],
    subModelParts: [],
    constraints: undefined,
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([1, 2]),
        values: Float64Array.from([10, 20]),
        fixed: Uint8Array.from([1, 0]),
      },
    ],
  });
  checkElements(duplicate, new Set([1]));
  checkDelete(duplicate, { Elements: [1] });
  checkCells(duplicate, {
    Elements: new Set([1]),
    Conditions: new Set(),
    Geometries: new Set(),
  });
});
