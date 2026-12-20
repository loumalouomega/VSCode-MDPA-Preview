import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cropModel,
  cropModelTs,
  type CropParams,
  type CropResult,
} from "../parser/cropMeshHost";
import type {
  EntityBlock,
  FieldData,
  MdpaModel,
  SubModelPart,
} from "../parser/types";
import type { ConstraintBlock } from "../parser/constraintsParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmCropMesh;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmCropMesh not built",
};

function check(model: MdpaModel, params: CropParams): CropResult {
  const before = JSON.stringify({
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
  const got = cropModel(model, params);
  const want = cropModelTs(model, params);
  assert.deepStrictEqual(got, want);
  assert.equal(
    JSON.stringify({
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
    }),
    before,
    "input mutated"
  );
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

function richModel(): MdpaModel {
  const nodes = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [2, 0, 0],
    [1, 1, 0],
    [10, 10, 0],
  ];
  const coords = new Float32Array(nodes.length * 3);
  nodes.forEach((p, i) => coords.set(p, i * 3));
  const constraints: ConstraintBlock[] = [
    {
      name: "LinearMasterSlaveConstraint",
      variables: ["DISPLACEMENT_X"],
      rows: [
        { kind: "linear", id: 5, constant: 0, weights: [1], slaveIds: [1], masterIds: [2] },
        { kind: "linear", id: 6, constant: 0, weights: [1], slaveIds: [2], masterIds: [4] },
        { kind: "raw", text: "raw constraint kept" },
      ],
    },
  ];
  const columns = [
    block("Elements", "Tri3", 5, 3, [1, 2, 3, 2, 4, 5], [1, 2], [7, 8]),
    block("Conditions", "Line2", 3, 2, [1, 2, 2, 4], [10, 11], [9, 10]),
    block("Geometries", "Edge", 3, 2, [1, 2, 2, 5], [20, 21]),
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
      variable: "SPARSE",
      components: 1,
      ids: Int32Array.from([1, 6, 99]),
      values: Float64Array.from([5, 6, 7]),
      fixed: Uint8Array.from([1, 1, 1]),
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
      ids: Int32Array.from([1, 2]),
      values: Float64Array.from([10, 20, 30, 40]),
      dimensions: { exponents: [1, -1, -2, 0, 0, 0, 0] },
      numericType: "integer",
      provenance: "elem",
      fixed: Uint8Array.from([1, 0]),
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
      variable: "EMPTY_ELEM",
      components: 1,
      ids: new Int32Array(0),
      values: new Float64Array(0),
    },
  ];
  const parts: SubModelPart[] = [
    {
      name: "Body",
      path: "Body",
      nodeIds: Int32Array.from([1, 2, 3, 4, 5, 6, 777]),
      elementIds: Int32Array.from([1, 2, 99]),
      conditionIds: Int32Array.from([10, 11, 98]),
      geometryIds: Int32Array.from([20, 21, 97]),
      constraintIds: Int32Array.from([5, 6, 99]),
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
  const model: MdpaModel = {
    nodeCount: 6,
    nodeIds: Int32Array.from([1, 2, 3, 4, 5, 6]),
    coords,
    blocks: columns,
    subModelParts: parts,
    meta: [{ label: "Begin ModelPartData", lineCount: 3 }],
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
  };
  return model;
}

test("crop WASM matches TS for bbox/plane, modes, fields, parts, constraints and bounds", opts, () => {
  const model = richModel();
  const bboxAll = check(model, {
    kind: "bbox",
    lo: [0, 0, 0],
    hi: [1.5, 1, 0],
    mode: "all",
  });
  assert.equal(bboxAll.keptCells, 4);
  assert.equal(bboxAll.droppedCells, 2);
  assert.equal(bboxAll.removedNodes > 0, true);
  assert.equal(bboxAll.droppedConstraints, 1);
  assert.equal(bboxAll.model.diagnostics.length, 0);
  assert.equal("derived" in bboxAll.model, false);

  check(model, {
    kind: "bbox",
    lo: [0, 0, 0],
    hi: [1.2, 0.2, 0],
    mode: "any",
  });
  check(model, {
    kind: "plane",
    point: [1, 0, 0],
    normal: [-1, 0, 0],
    mode: "all",
  });
  check(model, {
    kind: "plane",
    point: [0.5, 0.5, 0],
    normal: [1, 1, 0],
    mode: "any",
  });
  // Default mode is "all".
  check(model, { kind: "bbox", lo: [0, 0, 0], hi: [1.5, 1, 0] });
});

test("crop WASM matches TS for noop, errors, orphan-early and constraints edge cases", opts, () => {
  const model = richModel();
  // Keeping everything is a noop returning the original model reference.
  const noop = cropModel(model, {
    kind: "bbox",
    lo: [-1, -1, -1],
    hi: [20, 20, 20],
  });
  assert.equal(noop.model, model);
  assert.deepStrictEqual(noop, cropModelTs(model, {
    kind: "bbox",
    lo: [-1, -1, -1],
    hi: [20, 20, 20],
  }));
  assert.equal(noop.keptCells, 0);
  assert.equal(noop.droppedCells, 0);

  const errorCases: CropParams[] = [
    { kind: "bbox", lo: [100, 100, 100], hi: [101, 101, 101], mode: "all" },
    { kind: "plane", point: [0, 0, 0], normal: [0, 0, 0], mode: "all" },
  ];
  for (const params of errorCases) {
    let hostMsg = "";
    let tsMsg = "";
    try { cropModel(model, params); assert.fail("host did not throw"); }
    catch (err) { hostMsg = err instanceof Error ? err.message : String(err); }
    try { cropModelTs(model, params); assert.fail("TS did not throw"); }
    catch (err) { tsMsg = err instanceof Error ? err.message : String(err); }
    assert.equal(hostMsg, tsMsg);
  }

  // Orphan early-out: dangling node ids in a kept `any` cell make
  // used.size >= nodeCount even though only node 1 is declared-and-inside; the
  // cropped model keeps its original node arrays and Nodal field objects.
  const early = check(
    {
      ...model,
      nodeCount: 2,
      nodeIds: Int32Array.from([1, 2]),
      coords: Float32Array.from([0, 0, 0, 10, 10, 0]),
      blocks: [
        block("Elements", "Tri", 5, 3, [1, 99, 100], [1], [1]),
        block("Elements", "Tri", 5, 3, [2, 99, 100], [2], [2]),
      ],
      subModelParts: [],
      constraints: undefined,
      fields: [
        {
          kind: "Nodal",
          variable: "T",
          components: 1,
          ids: Int32Array.from([1, 2, 99]),
          values: Float64Array.from([1, 2, 3]),
          numericType: "float",
        },
        {
          kind: "Elemental",
          variable: "E",
          components: 1,
          ids: Int32Array.from([1, 2]),
          values: Float64Array.from([10, 20]),
        },
      ],
    },
    { kind: "bbox", lo: [-1, -1, -1], hi: [0.5, 0.5, 0.5], mode: "any" }
  );
  assert.equal(early.removedNodes, 0);
  assert.equal(early.model.nodeCount, 2);

  // model.constraints = [] is truthy in JS: part constraintIds filter to empty.
  const emptyConstraints = check(
    {
      ...richModel(),
      constraints: [],
    },
    { kind: "bbox", lo: [0, 0, 0], hi: [1.5, 1, 0], mode: "all" }
  );
  assert.deepStrictEqual(emptyConstraints.model.subModelParts[0].constraintIds, new Int32Array(0));

  // No constraints slot at all leaves part constraintIds untouched.
  const noConstraints = check(
    {
      ...richModel(),
      constraints: undefined,
    },
    { kind: "bbox", lo: [0, 0, 0], hi: [1.5, 1, 0], mode: "all" }
  );
  assert.deepStrictEqual(noConstraints.model.subModelParts[0].constraintIds, Int32Array.from([5, 6, 99]));
});
