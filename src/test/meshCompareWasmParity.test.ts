import { test } from "node:test";
import assert from "node:assert/strict";
import { compareMeshes } from "../parser/meshCompareHost";
import {
  compareMeshesTs,
  compareFieldData,
  compareFieldDataTs,
  type CompareOptions,
} from "../parser/meshCompare";
import { fieldCompareKernel } from "../parser/geomKernels";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import type { FieldData, MdpaModel, SubModelPart } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmMeshCompare && !!loadMdpaWasm()?.WasmCompareField;
const opts = { skip: available ? false : "mdpa-core WASM with WasmMeshCompare not built" };

function part(
  path: string,
  lists: {
    nodes?: number[];
    elements?: number[];
    conditions?: number[];
    geometries?: number[];
    constraints?: number[];
  } = {},
  children: SubModelPart[] = []
): SubModelPart {
  const name = path.split("/").pop()!;
  return {
    name,
    path,
    nodeIds: Int32Array.from(lists.nodes ?? []),
    elementIds: Int32Array.from(lists.elements ?? []),
    conditionIds: Int32Array.from(lists.conditions ?? []),
    geometryIds: Int32Array.from(lists.geometries ?? []),
    constraintIds: Int32Array.from(lists.constraints ?? []),
    children,
  };
}

function field(kind: FieldData["kind"], variable: string, components: number, ids: number[], values: number[], dims?: number[]): FieldData {
  return {
    kind,
    variable,
    components,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
    ...(dims ? { dimensions: { exponents: dims } } : {}),
  };
}

function baseModel(): MdpaModel {
  return {
    nodeCount: 6,
    nodeIds: Int32Array.of(1, 2, 3, 4, 5, 6),
    coords: Float32Array.of(
      0, 0, 0,
      1, 0, 0,
      1, 1, 0,
      0, 1, 0,
      0, 0, 1,
      1, 1, 1
    ),
    blocks: [
      {
        kind: "Elements", name: "Tet4", vtkCellType: 10, count: 2, stride: 4,
        entityIds: Int32Array.of(1, 2), propertyIds: Int32Array.of(0, 0),
        connectivity: Int32Array.of(1, 2, 3, 4, 1, 2, 3, 5),
      },
      {
        kind: "Conditions", name: "Tri3", vtkCellType: 5, count: 2, stride: 3,
        entityIds: Int32Array.of(1, 1), propertyIds: Int32Array.of(0, 0),
        connectivity: Int32Array.of(1, 2, 3, 2, 3, 5),
      },
      {
        kind: "Geometries", name: "Tri3", vtkCellType: 5, count: 1, stride: 3,
        entityIds: Int32Array.of(7), propertyIds: Int32Array.of(0),
        connectivity: Int32Array.of(4, 5, 6),
      },
    ],
    subModelParts: [
      part("Body", { nodes: [1, 2, 3], elements: [1, 2], conditions: [1], geometries: [7], constraints: [1] }, [
        part("Body/Inlet", { nodes: [1, 2], elements: [1], conditions: [1], constraints: [1, 2] }),
        part("Body/Outlet", { nodes: [3], elements: [2], conditions: [] }),
      ]),
      part("Empty", {}),
    ],
    meta: [],
    fields: [
      field("Nodal", "U", 3, [1, 2, 3, 4, 5, 6], Array.from({ length: 18 }, (_, i) => i * 0.25), [0, 1, 0, 0, 0, 0, 0]),
      field("Elemental", "P", 1, [1, 2], [1.5, -2.5]),
      field("Nodal", "T", 1, [1, 2], [10, 20], [1, 0, 0, 0, 0, 0, 0]),
    ],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

function check(a: MdpaModel, b: MdpaModel, options: CompareOptions, label: string): void {
  const got = compareMeshes(a, b, options);
  const want = compareMeshesTs(a, b, options);
  assert.deepEqual(got, want, label);
}

test("mesh compare WASM matches TS on identical models and tolerance verdicts", opts, () => {
  const a = baseModel();
  const b = baseModel();
  check(a, b, {}, "identical");
  b.coords[0] += 0.01;
  b.coords[3 * 2 + 1] += 0.02; // node 3 moved too
  check(a, b, {}, "moved");
  check(a, b, { atol: 0.05 }, "within tol");
  // Sub-tolerance bit difference: equal within tolerance even though exactNodes is false.
  const c = baseModel();
  c.coords[0] += 1e-4;
  check(a, c, { atol: 1e-3 }, "exact false within tol");
  check(a, c, { atol: 1e-5 }, "outside tol");
  check(a, c, { rtol: 1 }, "relative tol");
});

test("mesh compare WASM matches TS across entity kind id spaces and connectivity/type changes", opts, () => {
  const a = baseModel();
  const b = baseModel();
  // Condition id space changes (same id 1 overwritten by later cell already tested).
  b.blocks[1].entityIds[0] = 3;
  check(a, b, {}, "condition only");
  // Type change on an Element; connectivity change on another Element.
  const c = baseModel();
  c.blocks[0].vtkCellType = 12;
  check(a, c, {}, "type changed");
  const d = baseModel();
  d.blocks[0].connectivity[0] = 6;
  d.blocks[0].connectivity[4 * 1 + 1] = 4;
  check(a, d, {}, "connectivity changed");
  // Different stride and connectivity array length on same entity id.
  const e = baseModel();
  e.blocks[0].stride = 3;
  check(a, e, {}, "stride changed");
  // Duplicate entity id within a block: later replaces earlier.
  const f = baseModel();
  f.blocks[0].entityIds[1] = 1;
  f.blocks[0].count = 1;
  check(a, f, {}, "duplicate entity id");
  // Nodes absent from connectivity / shorter connectivity.
  const g = baseModel();
  g.blocks[2].connectivity = Int32Array.of(4, 5);
  check(a, g, {}, "short connectivity");
});

test("mesh compare WASM matches TS on blocks, duplicate part paths and all membership lists", opts, () => {
  const a = baseModel();
  const b = baseModel();
  b.blocks.push({
    kind: "Elements", name: "ExtraBlock", vtkCellType: 10, count: 0, stride: 4,
    entityIds: new Int32Array(0), connectivity: new Int32Array(0),
  });
  b.blocks[0].name = "Renamed";
  b.blocks[1].name = "Tet4"; // duplicate block names collapse in the set
  check(a, b, {}, "blocks");

  b.subModelParts[0].nodeIds = Int32Array.of(1, 4);
  b.subModelParts[0].elementIds = Int32Array.of(2, 99);
  b.subModelParts[0].conditionIds = Int32Array.of();
  b.subModelParts[0].geometryIds = Int32Array.of(7, 8);
  b.subModelParts[0].constraintIds = Int32Array.of(2);
  b.subModelParts[0].children[0].elementIds = Int32Array.of();
  b.subModelParts.push(part("New", { conditions: [5] }));
  b.subModelParts.push(part("Body", { nodes: [5] })); // duplicate path: last value wins
  b.subModelParts.shift();
  check(a, b, {}, "parts");

  // Nodes only in one side produce the id-space message.
  const c = baseModel();
  c.nodeIds[0] = 99;
  c.nodeCount = 5; // drop one node from B's map
  check(a, c, {}, "only in sides");
});

test("mesh compare WASM matches TS on field coverage, shape/dimension mismatches and tolerances", opts, () => {
  const a = baseModel();
  const b = baseModel();
  b.fields = [
    field("Nodal", "U", 3, [1, 2, 3, 4, 5, 6], Array.from({ length: 18 }, (_, i) => i * 0.25)),
    // P shape mismatch
    field("Elemental", "P", 2, [1, 2], [1.5, 0, -2.5, 0]),
    // T dimension mismatch
    field("Nodal", "T", 1, [1, 2], [10, 20], [1, 1, 0, 0, 0, 0, 0]),
    field("Nodal", "ONLY_B", 1, [1], [1]),
  ];
  b.fields[0].values[3] += 0.01; // U value changed
  b.fields.shift(); // remove U from B -> onlyIn A? undo: keep shape check below
  b.fields.unshift(field("Nodal", "U", 3, [1, 2, 3, 4, 5, 6], Array.from({ length: 18 }, (_, i) => i * 0.25 + (i === 3 ? 0.01 : 0))));
  check(a, b, {}, "fields exact");
  check(a, b, { atol: 0.02 }, "fields within tol");

  // Dims unverified (one side has dimensions, the other does not).
  const c = baseModel();
  c.fields[0].dimensions = undefined;
  check(a, c, {}, "dimension note");
  // Coverage gaps: only ids and non-finite gaps in fields (field comparison is TS in this port).
  const d = baseModel();
  d.fields[0].ids = Int32Array.of(1, 2, 3, 4, 5);
  d.fields[0].values = d.fields[0].values.slice(0, 15);
  d.fields[1].ids = Int32Array.of(1);
  d.fields[1].values = Float64Array.of(1.5);
  check(a, d, {}, "coverage gaps");
});

test("field compare WASM matches TS on gaps, duplicates, non-finite values, worstId and tolerances", opts, () => {
  const Ctor = loadMdpaWasm()!.WasmCompareField!;
  const kernel = fieldCompareKernel(Ctor);
  const checkField = (a: FieldData, b: FieldData, atol: number, rtol: number, label: string) => {
    assert.deepEqual(compareFieldData(a, b, atol, rtol, kernel), compareFieldDataTs(a, b, atol, rtol), label);
  };
  const a = field("Nodal", "F", 3, [1, 2, 3, 4, 5, 2], [1, 2, 3, 4, 5, 6, 0, 0, 0, -1, 2, -3, 2, 2, 2, 9, 9, 9]);
  const b = field("Nodal", "F", 3, [2, 1, 3, 6, 7, 7], [4, 5, 6, 1, 2, 3.5, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  checkField(a, b, 0, 0, "basic");
  checkField(a, b, 0.5, 0, "atol");
  checkField(a, b, 0, 0.2, "rtol");
  const identical = field("Elemental", "G", 1, [1, 2, 3], [5, 6, 7]);
  checkField(identical, identical, 0, 0, "identical");
  const gaps = field("Nodal", "H", 2, [1, 2, 3, 4], [1, NaN, 3, 4, 5, 6, Infinity, 8]);
  const gapsB = field("Nodal", "H", 2, [1, 2, 4, 5], [1, 0, 3, 4, 5, 6, 7, 8]);
  checkField(gaps, gapsB, 0, 0, "nonfinite gaps");
  const vector = field("Elemental", "V", 2, [10, 20], [3, 4, -1, 2]);
  const vectorB = field("Elemental", "V", 2, [20, 10], [0, 1, 3, 4]);
  checkField(vector, vectorB, 0, 0, "vector rows");
  // Early shape and dimension checks happen in the shared TS preamble.
  const shape = field("Nodal", "S", 2, [1], [1, 2]);
  checkField(a, shape, 0, 0, "shape mismatch");
  const dimmed = field("Nodal", "D", 1, [1], [1], [1, 2, 0, 0, 0, 0, 0]);
  const dimmedB = field("Nodal", "D", 1, [1], [1], [2, 2, 0, 0, 0, 0, 0]);
  checkField(dimmed, dimmedB, 0, 0, "dimension mismatch");
});
