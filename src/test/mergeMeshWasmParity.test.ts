import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mergeManyModels,
  mergeModels,
  mergeModelsTs,
  type MergeMeshParams,
  type MergeSource,
  type MergeManyResult,
} from "../parser/mergeMeshHost";
import { mergeManyModelsTs } from "../parser/mergeMesh";
import type {
  EntityBlock,
  FieldData,
  MdpaModel,
  SubModelPart,
} from "../parser/types";
import type { ConstraintBlock } from "../parser/constraintsParser";
import type { PropertySet } from "../parser/propertiesParser";
import type { GlobalSpec } from "../parser/globalReduce";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmMergeMesh;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmMergeMesh not built",
};

function snapshot(model: MdpaModel): string {
  return JSON.stringify({
    nodeCount: model.nodeCount,
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => ({
      kind: b.kind,
      name: b.name,
      vtkCellType: b.vtkCellType,
      count: b.count,
      stride: b.stride,
      entityIds: Array.from(b.entityIds),
      propertyIds: b.propertyIds ? Array.from(b.propertyIds) : undefined,
      connectivity: Array.from(b.connectivity),
    })),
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
    })),
    parts: model.subModelParts,
    meta: model.meta,
    properties: model.properties,
    globals: model.globals,
    constraints: model.constraints,
    diagnostics: model.diagnostics,
    is3D: model.is3D,
    bounds: model.bounds,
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

function part(
  name: string,
  path: string,
  ids: {
    nodes?: number[];
    elements?: number[];
    conditions?: number[];
    geometries?: number[];
    constraints?: number[];
  } = {},
  children: SubModelPart[] = []
): SubModelPart {
  return {
    name,
    path,
    nodeIds: Int32Array.from(ids.nodes ?? []),
    elementIds: Int32Array.from(ids.elements ?? []),
    conditionIds: Int32Array.from(ids.conditions ?? []),
    geometryIds: Int32Array.from(ids.geometries ?? []),
    constraintIds: Int32Array.from(ids.constraints ?? []),
    children,
  };
}

function model(
  opts: {
    coords: number[];
    nodeIds?: number[];
    blocks?: EntityBlock[];
    fields?: FieldData[];
    parts?: SubModelPart[];
    meta?: MdpaModel["meta"];
    properties?: PropertySet[];
    constraints?: ConstraintBlock[];
    globals?: Record<string, GlobalSpec>;
    diagnostics?: MdpaModel["diagnostics"];
    is3D?: boolean;
  }
): MdpaModel {
  const nodeCount = opts.coords.length / 3;
  return {
    nodeCount,
    nodeIds: Int32Array.from(
      opts.nodeIds ?? Array.from({ length: nodeCount }, (_, i) => i + 1)
    ),
    coords: Float32Array.from(opts.coords),
    blocks: opts.blocks ?? [],
    subModelParts: opts.parts ?? [],
    meta: opts.meta ?? [],
    properties: opts.properties,
    globals: opts.globals,
    constraints: opts.constraints,
    fields: opts.fields ?? [],
    diagnostics: opts.diagnostics ?? [],
    is3D: opts.is3D ?? true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

function checkMany(
  base: MdpaModel,
  sources: MergeSource[],
  params: MergeMeshParams = {}
): MergeManyResult {
  const inputs = [base, ...sources.map((s) => s.model)];
  const before = inputs.map(snapshot);
  const got = mergeManyModels(base, sources, params);
  const want = mergeManyModelsTs(base, sources, params);
  assert.deepStrictEqual(got, want);
  assert.deepEqual(inputs.map(snapshot), before, "input mutated");
  return got;
}

function checkBinary(
  base: MdpaModel,
  other: MdpaModel,
  params: MergeMeshParams = {}
): void {
  const before = [snapshot(base), snapshot(other)];
  const got = mergeModels(base, other, params);
  const want = mergeModelsTs(base, other, params);
  assert.deepStrictEqual(got, want);
  assert.deepEqual([snapshot(base), snapshot(other)], before, "input mutated");
}

test("mergeMesh WASM matches TS for binary offsetting, merged fields, parts and constraints", opts, () => {
  const base = model({
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    blocks: [
      block("Elements", "Tri3", 5, 3, [1, 2, 3], [10], [7]),
    ],
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([1, 2, 3]),
        values: Float64Array.from([1, 2, 3]),
        fixed: Uint8Array.from([1, 0, 1]),
        dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
        numericType: "float",
        provenance: "base",
      },
      {
        kind: "Conditional",
        variable: "C",
        components: 2,
        ids: Int32Array.from([5]),
        values: Float64Array.from([5, 6]),
        fixed: Uint8Array.from([1]),
        dimensions: { exponents: [1, 0, 0, 0, 0, 0, 0] },
        numericType: "integer",
      },
      {
        kind: "Nodal",
        variable: "UNTOUCHED",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([42]),
      },
    ],
    parts: [
      part(
        "Base",
        "Base",
        { nodes: [1, 2, 3], elements: [10], constraints: [5] },
        [part("Child", "Base/Child", { nodes: [2], elements: [10] })]
      ),
    ],
    meta: [{ label: "Begin ModelPartData", lineCount: 2 }],
    properties: [
      {
        id: 7,
        variables: { DENSITY: { kind: "number", value: 2700 } },
        tables: [],
      },
    ],
    constraints: [
      {
        name: "LinearMasterSlaveConstraint",
        variables: ["DISPLACEMENT_X"],
        rows: [
          {
            kind: "linear",
            id: 5,
            constant: 0,
            weights: [1],
            slaveIds: [3],
            masterIds: [1],
          },
        ],
      },
    ],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    diagnostics: [{ line: 1, message: "base diag" }],
  });
  const other = model({
    coords: [5, 5, 0, 6, 5, 0, 5, 6, 0, 7, 5, 0],
    blocks: [
      block("Elements", "Tri3", 5, 3, [1, 2, 3, 2, 4, 3], [1, 2], [7, 99]),
      block("Conditions", "Line2", 3, 2, [1, 2, 2, 3], [1, 2]),
      block("Geometries", "Point", 1, 1, [4], [8]),
    ],
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([1, 2, 3]),
        values: Float64Array.from([4, 5, 6]),
        dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
      },
      {
        kind: "Conditional",
        variable: "C",
        components: 2,
        ids: Int32Array.from([1, 2]),
        values: Float64Array.from([7, 8, 9, 10]),
        fixed: Uint8Array.from([0, 1]),
        dimensions: { exponents: [1, 0, 0, 0, 0, 0, 0] },
      },
      {
        kind: "Elemental",
        variable: "NEW",
        components: 1,
        ids: Int32Array.from([1, 2]),
        values: Float64Array.from([11, 12]),
      },
    ],
    parts: [
      part(
        "Base.zone",
        "Base.zone",
        {
          nodes: [1, 2],
          elements: [1],
          conditions: [2],
          geometries: [8],
          constraints: [1],
        },
        [part("inner", "Base.zone/inner", { nodes: [2, 3], elements: [2] })]
      ),
      part("other.wing", "other.wing", { nodes: [3] }),
    ],
    meta: [],
    properties: [
      {
        id: 7,
        variables: { DENSITY: { kind: "number", value: 3000 } },
        tables: [],
      },
    ],
    constraints: [
      {
        name: "LinearMasterSlaveConstraint",
        variables: ["DISPLACEMENT_X"],
        rows: [
          {
            kind: "linear",
            id: 1,
            constant: 0,
            weights: [1],
            slaveIds: [2],
            masterIds: [1],
          },
        ],
      },
    ],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    diagnostics: [{ line: 2, message: "other diag" }],
  });
  checkBinary(base, other);
  checkBinary(base, other, { name: "Imported", weld: false });
  checkBinary(base, other, { weld: true, tolerance: 1e-6 });

  const got = mergeManyModels(base, [{ model: other, name: "wing" }], {}) as MergeManyResult;
  assert.equal(got.model.nodeCount, 7);
  assert.equal(got.model.blocks[1].entityIds[0], 11);
  assert.equal(got.model.blocks[1].propertyIds![1], 99);
  assert.deepEqual(Array.from(got.model.fields[0].fixed!), [1, 0, 1, 0, 0, 0]);
  assert.equal(got.model.fields[1].values.length, 6);
  assert.equal(got.model.fields[2].ids.length, 1, "untouched base field stays untouched");
  assert.deepEqual(
    got.model.subModelParts[1].children.map((p) => p.path),
    ["wing/Base.zone", "wing/other.wing"]
  );
  assert.equal(got.diagnostics.some((d) => d.message.includes("[wing] other diag")), true);
  const secondConstraint = got.model.constraints![1].rows[0];
  assert.equal(secondConstraint.kind, "linear");
  if (secondConstraint.kind === "linear") {
    assert.equal(secondConstraint.id, 6);
    assert.deepEqual(secondConstraint.slaveIds, [5]);
    assert.deepEqual(secondConstraint.masterIds, [4]);
  }
});

test("mergeMesh WASM matches TS for field compatibility, renames, fixed concat and metadata", opts, () => {
  const base = model({
    coords: [0, 0, 0, 1, 0, 0],
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([1, 2]),
        values: Float64Array.from([1, 2]),
        fixed: Uint8Array.from([1, 0]),
      },
      {
        kind: "Nodal",
        variable: "D",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([3]),
        dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
        numericType: "float",
        provenance: "base-D",
      },
      {
        kind: "Nodal",
        variable: "UNK",
        components: 1,
        ids: Int32Array.from([2]),
        values: Float64Array.from([4]),
        numericType: "integer",
      },
      {
        kind: "Nodal",
        variable: "V",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([5]),
      },
    ],
  });
  const s1 = model({
    coords: [2, 0, 0, 3, 0, 0],
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([1, 2]),
        values: Float64Array.from([6, 7]),
      },
      {
        kind: "Nodal",
        variable: "D",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([8]),
        dimensions: { exponents: [0, 0, 1, 0, 0, 0, 0] },
      },
      {
        kind: "Nodal",
        variable: "UNK",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([9]),
        dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
      },
      {
        kind: "Nodal",
        variable: "V",
        components: 3,
        ids: Int32Array.from([2]),
        values: Float64Array.from([1, 2, 3]),
      },
      {
        kind: "Elemental",
        variable: "NEW",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([10]),
      },
    ],
  });
  const s2 = model({
    coords: [4, 0, 0],
    fields: [
      {
        kind: "Nodal",
        variable: "D",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([11]),
        dimensions: { exponents: [0, 0, 1, 0, 0, 0, 0] },
      },
      {
        kind: "Nodal",
        variable: "V_2",
        components: 3,
        ids: Int32Array.from([1]),
        values: Float64Array.from([4, 5, 6]),
        fixed: Uint8Array.from([1]),
      },
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([12]),
        fixed: Uint8Array.from([1]),
      },
    ],
  });
  const got = checkMany(base, [
    { model: s1, name: "s1" },
    { model: s2, name: "s2" },
  ]);
  assert.equal(got.model.fields.length, 8);
  const byVar = (v: string) => got.model.fields.find((f) => f.variable === v)!;
  assert.deepEqual(Array.from(byVar("T").ids), [1, 2, 3, 4, 5]);
  assert.deepEqual(Array.from(byVar("T").fixed!), [1, 0, 0, 0, 1]);
  assert.equal(byVar("D_2").numericType, undefined);
  assert.deepEqual(Array.from(byVar("UNK").values), [4, 9]);
  assert.equal(byVar("UNK").dimensions, undefined);
  assert.deepEqual(Array.from(byVar("V").values), [5]);
  assert.deepEqual(Array.from(byVar("V_2").ids), [4, 5]);
  assert.deepEqual(Array.from(byVar("V_2").values), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(Array.from(byVar("V_2").fixed!), [0, 1]);
  assert.deepEqual(Array.from(byVar("NEW").ids), [1]);
  assert.ok(got.diagnostics.some((d) => /inconsistent component counts.*V_2/.test(d.message)));
  assert.ok(got.diagnostics.some((d) => /different dimensions.*D_2/.test(d.message)));
});

test("mergeMesh WASM matches TS for properties, constraints, nested parts, globals and grouped diagnostics", opts, () => {
  const base = model({
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    blocks: [block("Elements", "Tri3", 5, 3, [1, 2, 3], [1])],
    parts: [
      part("Base", "Base", { nodes: [1, 2, 3], elements: [1], constraints: [1, 5] }),
    ],
    properties: [
      { id: 0, variables: { A: { kind: "number", value: 1 } }, tables: [] },
      { id: 7, variables: { A: { kind: "number", value: 7 } }, tables: [] },
    ],
    constraints: [
      {
        name: "LinearMasterSlaveConstraint",
        variables: ["DISPLACEMENT_X"],
        rows: [
          { kind: "linear", id: 5, constant: 0, weights: [1], slaveIds: [1], masterIds: [2] },
        ],
      },
    ],
    globals: {
      max_T: { variable: "T", kind: "Nodal", reduction: "max" },
      keep: { variable: "K", kind: "Nodal", reduction: "sum" },
    },
    diagnostics: [{ line: 1, message: "base" }],
  });
  const s1 = model({
    coords: [10, 0, 0, 11, 0, 0, 10, 1, 0],
    blocks: [
      block("Elements", "Tri3", 5, 3, [1, 2, 3], [1, 2], [0, 7]),
      block("Elements", "Tri3b", 5, 3, [1, 2, 3], [3], [12, 4]),
      block("Conditions", "Line2", 3, 2, [1, 2], [1], [12]),
      block("Geometries", "Point", 1, 1, [3], [4]),
    ],
    parts: [
      part(
        "beam.roof",
        "beam.roof",
        { nodes: [1, 2], elements: [1], constraints: [1, 2] },
        [part("eaves", "beam.roof/eaves", { nodes: [3], elements: [3] })]
      ),
    ],
    meta: [
      { label: "ModelPartData", lineCount: 2 },
      { label: "Table 1", lineCount: 3 },
      { label: "Nodes", lineCount: 3 },
    ],
    properties: [
      { id: 0, variables: { A: { kind: "number", value: 2 } }, tables: [] },
      { id: 7, variables: { A: { kind: "number", value: 8 } }, tables: [] },
      { id: 3, variables: {}, tables: [] },
      { id: 3, variables: {}, tables: [] },
    ],
    constraints: [
      {
        name: "LinearMasterSlaveConstraint",
        variables: ["DISPLACEMENT_X"],
        rows: [
          { kind: "linear", id: 1, constant: 0, weights: [1, 2], slaveIds: [3], masterIds: [1, 2] },
          { kind: "raw", text: "raw row" },
          { kind: "raw", text: "raw row 2" },
        ],
      },
    ],
    globals: {
      max_T: { variable: "OTHER", kind: "Nodal", reduction: "max" },
      add: { variable: "ADD", kind: "Elemental", reduction: "sum" },
      same: { variable: "K", kind: "Nodal", reduction: "sum" },
    },
    diagnostics: [{ line: 2, message: "s1" }],
  });
  const s2 = model({
    coords: [20, 0, 0, 21, 0, 0],
    blocks: [block("Elements", "Tri3", 5, 3, [1, 2, 1], [1], [13, 99])],
    parts: [
      part("column", "column", { nodes: [1, 2], constraints: [7, 8, 9] }),
    ],
    constraints: [
      {
        name: "LinearMasterSlaveConstraint",
        variables: ["DISPLACEMENT_X"],
        rows: [
          { kind: "linear", id: 2, constant: 0, weights: [1], slaveIds: [2], masterIds: [1] },
        ],
      },
    ],
  });
  const got = checkMany(
    base,
    [
      { model: s1, name: "beam" },
      { model: s2, name: "beam" },
    ],
    { name: "Imported" }
  );
  assert.deepEqual(
    got.model.properties!.map((p) => p.id).sort((a, b) => a - b),
    [0, 3, 7, 8, 9, 10]
  );
  assert.deepEqual(
    got.model.blocks.map((b) => Array.from(b.propertyIds ?? [])),
    [[], [8, 9], [12, 4], [12], [], [13, 99]]
  );
  assert.ok(
    got.diagnostics.some((d) => /2 ModelPartData \/ Table block/.test(d.message))
  );
  assert.ok(
    got.diagnostics.some((d) =>
      /3 Properties set\(s\).*rebased id\(s\) \(0→8, 7→9, 3→10\)/.test(d.message)
    )
  );
  assert.ok(
    got.diagnostics.some((d) =>
      /Cells merged from "beam" keep property id\(s\) 4, 12,/.test(d.message)
    )
  );
  assert.ok(
    got.diagnostics.some((d) =>
      /Cells merged from "beam" keep property id\(s\) 13, 99,/.test(d.message)
    )
  );
  assert.ok(
    got.diagnostics.some((d) => /2 constraint row\(s\) from "beam"/.test(d.message))
  );
  assert.equal(
    got.diagnostics.some((d) => /SubModelPart constraint id\(s\)/.test(d.message)),
    false
  );
  assert.equal(got.model.subModelParts.length, 2);
  const group = got.model.subModelParts[1];
  assert.equal(group.name, "Imported");
  assert.equal(group.path, "Imported");
  assert.deepEqual(group.children.map((c) => c.path), [
    "Imported/beam",
    "Imported/beam_2",
  ]);
  assert.deepEqual(
    group.children[0].children.map((c) => c.path),
    ["Imported/beam/roof"]
  );
  assert.equal(got.model.globals!.add.variable, "ADD");
  assert.equal(got.model.globals!.max_T.variable, "T");
  assert.ok(
    got.diagnostics.some((d) => /Global "max_T" from "beam".*skipped/.test(d.message))
  );
  const wave = mergeManyModels(base, [{ model: s2, name: "solo" }], { weld: true, tolerance: 1e-6 });
  const waveTs = mergeManyModelsTs(base, [{ model: s2, name: "solo" }], { weld: true, tolerance: 1e-6 });
  assert.deepStrictEqual(wave, waveTs);
});

test("mergeMesh WASM matches TS for empty-source early returns and grouped source unions", opts, () => {
  const base = model({
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    blocks: [block("Elements", "Tri3", 5, 3, [1, 2, 3], [1])],
    parts: [part("Existing", "Existing", { nodes: [1, 2, 3], elements: [1] })],
    diagnostics: [{ line: 1, message: "base" }],
  });
  const empty = model({ coords: [] });
  const skipped = checkMany(base, [{ model: empty, name: "nothing" }]);
  assert.strictEqual(skipped.model, base);
  assert.equal(skipped.skipped, 1);
  assert.equal(skipped.wrapperPaths.length, 0);

  const s1 = model({
    coords: [2, 0, 0, 3, 0, 0, 2, 1, 0],
    blocks: [
      block("Elements", "Tri3", 5, 3, [1, 2, 3], [2, 5]),
      block("Conditions", "Line2", 3, 2, [1, 2], [1]),
    ],
    parts: [part("a", "a", { nodes: [1, 2], constraints: [1] })],
  });
  const s2 = model({
    coords: [4, 0, 0, 5, 0, 0, 4, 1, 0],
    blocks: [block("Elements", "Tri3", 5, 3, [1, 2, 3], [3, 4])],
    parts: [part("b", "b", { nodes: [2, 3], elements: [1] })],
  });
  const got = checkMany(
    base,
    [
      { model: empty, name: "nothing" },
      { model: s1, name: "beam" },
      { model: s2, name: "beam" },
    ],
    { name: "Group" }
  );
  assert.equal(got.skipped, 1);
  assert.deepEqual(got.wrapperPaths, ["Group/beam", "Group/beam_2"]);
  const group = got.model.subModelParts.find((p) => p.path === "Group")!;
  assert.deepEqual(group.children.map((p) => p.path), ["Group/beam", "Group/beam_2"]);
  assert.deepEqual(Array.from(group.nodeIds), [4, 5, 6, 7, 8, 9]);
  assert.deepEqual(Array.from(group.elementIds), [3, 6, 9, 10]);
  assert.deepEqual(Array.from(group.conditionIds), [1]);
  assert.deepEqual(Array.from(group.constraintIds), []);
});

test("mergeMesh WASM grouped union matches TS for signed ids, duplicates and every wrapper id space", opts, () => {
  const emptyBase = model({ coords: [] });
  const s1 = model({
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    nodeIds: [-2, 0, 3],
    blocks: [
      block(
        "Elements",
        "Tri",
        5,
        3,
        [-2, 0, 3, 0, 3, -2],
        [-1, 2]
      ),
      block("Conditions", "Line", 3, 2, [-2, 0, 0, 3], [-3, 1]),
      block("Geometries", "Point", 1, 1, [3, 0], [5, 2]),
    ],
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([-2, 0, 3]),
        values: Float64Array.from([1, 2, 3]),
      },
    ],
    constraints: [
      {
        name: "LinearMasterSlaveConstraint",
        variables: ["DISPLACEMENT_X"],
        rows: [
          {
            kind: "linear",
            id: 0,
            constant: 0,
            weights: [1],
            slaveIds: [-2],
            masterIds: [0],
          },
        ],
      },
    ],
  });
  const s2 = model({
    coords: [2, 0, 0, 3, 0, 0, 2, 1, 0],
    nodeIds: [-5, 0, 2],
    blocks: [
      block(
        "Elements",
        "Tri",
        5,
        3,
        [-5, 0, 2, 0, 2, -5],
        [-3, 2]
      ),
      block("Conditions", "Line", 3, 2, [-5, 0], [-2]),
      block("Geometries", "Point", 1, 1, [2], [0]),
    ],
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([-5, 0, 2]),
        values: Float64Array.from([4, 5, 6]),
      },
    ],
    constraints: [
      {
        name: "LinearMasterSlaveConstraint",
        variables: ["DISPLACEMENT_X"],
        rows: [
          {
            kind: "linear",
            id: 0,
            constant: 0,
            weights: [1],
            slaveIds: [-5],
            masterIds: [2],
          },
        ],
      },
    ],
  });
  const got = checkMany(
    emptyBase,
    [
      { model: s1, name: "a" },
      { model: s2, name: "b" },
    ],
    { name: "Group" }
  );
  assert.deepEqual(got.wrapperPaths, ["Group/a", "Group/b"]);
  const group = got.model.subModelParts[0];
  assert.equal(group.path, "Group");
  assert.deepEqual(Array.from(group.nodeIds), [-2, 0, 3, 5]);
  assert.deepEqual(Array.from(group.elementIds), [-1, 2, 4]);
  assert.deepEqual(Array.from(group.conditionIds), [-3, -1, 1]);
  assert.deepEqual(Array.from(group.geometryIds), [2, 5]);
  assert.deepEqual(Array.from(group.constraintIds), [0]);
  assert.deepEqual(Array.from(got.model.fields[0].ids), [-2, 0, 3, -2, 3, 5]);
});
