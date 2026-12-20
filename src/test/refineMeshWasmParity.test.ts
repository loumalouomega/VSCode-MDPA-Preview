import { test } from "node:test";
import assert from "node:assert/strict";
import {
  refineModel,
  refineModelTs,
  type RefineParams,
  type RefineResult,
} from "../parser/refineMeshHost";
import type { EntityBlock, FieldData, MdpaModel, SubModelPart } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpa } from "../parser/mdpaParser";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmRefineUniform;
const opts = { skip: available ? false : "mdpa-core WASM with WasmRefineUniform not built" };
const selectiveAvailable = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmRefineSelective;
const selectiveOpts = { skip: selectiveAvailable ? false : "mdpa-core WASM with WasmRefineSelective not built" };

function near(a: number, b: number, label: string, tol = 1e-8): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function compareI32(a: ArrayLike<number> | undefined, b: ArrayLike<number> | undefined, label: string): void {
  if (a === undefined || b === undefined) {
    assert.equal(a, b, label);
    return;
  }
  assert.equal(a.length, b.length, `${label}: length`);
  for (let i = 0; i < b.length; i++) assert.equal(a[i], b[i], `${label}[${i}]`);
}

function comparePart(got: SubModelPart, want: SubModelPart, label: string): void {
  assert.equal(got.name, want.name, `${label}.name`);
  assert.equal(got.path, want.path, `${label}.path`);
  compareI32(got.nodeIds, want.nodeIds, `${label}.nodeIds`);
  compareI32(got.elementIds, want.elementIds, `${label}.elementIds`);
  compareI32(got.conditionIds, want.conditionIds, `${label}.conditionIds`);
  compareI32(got.geometryIds, want.geometryIds, `${label}.geometryIds`);
  compareI32(got.constraintIds, want.constraintIds, `${label}.constraintIds`);
  assert.deepEqual(got.data, want.data, `${label}.data`);
  assert.equal(got.children.length, want.children.length, `${label}.children.length`);
  for (let i = 0; i < want.children.length; i++) comparePart(got.children[i], want.children[i], `${label}.children[${i}]`);
}

function compareModels(got: MdpaModel, want: MdpaModel, label: string): void {
  assert.equal(got.nodeCount, want.nodeCount, `${label}: nodeCount`);
  compareI32(got.nodeIds, want.nodeIds, `${label}: nodeIds`);
  assert.equal(got.coords.length, want.coords.length, `${label}: coords.length`);
  for (let i = 0; i < want.coords.length; i++) near(got.coords[i], want.coords[i], `${label}: coords[${i}]`);
  assert.equal(got.blocks.length, want.blocks.length, `${label}: blocks.length`);
  for (let i = 0; i < want.blocks.length; i++) {
    const g = got.blocks[i];
    const w = want.blocks[i];
    assert.equal(g.kind, w.kind, `${label}: block[${i}].kind`);
    assert.equal(g.name, w.name, `${label}: block[${i}].name`);
    assert.equal(g.vtkCellType, w.vtkCellType, `${label}: block[${i}].vtkCellType`);
    assert.equal(g.count, w.count, `${label}: block[${i}].count`);
    assert.equal(g.stride, w.stride, `${label}: block[${i}].stride`);
    compareI32(g.entityIds, w.entityIds, `${label}: block[${i}].entityIds`);
    compareI32(g.connectivity, w.connectivity, `${label}: block[${i}].connectivity`);
    compareI32(g.propertyIds, w.propertyIds, `${label}: block[${i}].propertyIds`);
  }
  assert.equal(got.fields.length, want.fields.length, `${label}: fields.length`);
  for (let i = 0; i < want.fields.length; i++) {
    const g = got.fields[i];
    const w = want.fields[i];
    assert.equal(g.kind, w.kind, `${label}: field[${i}].kind`);
    assert.equal(g.variable, w.variable, `${label}: field[${i}].variable`);
    assert.equal(g.components, w.components, `${label}: field[${i}].components`);
    compareI32(g.ids, w.ids, `${label}: field[${i}].ids`);
    assert.equal(g.values.length, w.values.length, `${label}: field[${i}].values.length`);
    for (let k = 0; k < w.values.length; k++) near(g.values[k], w.values[k], `${label}: field[${i}].values[${k}]`);
    assert.deepEqual(g.dimensions, w.dimensions, `${label}: field[${i}].dimensions`);
    assert.deepEqual(g.fixed, w.fixed, `${label}: field[${i}].fixed`);
    assert.equal(g.numericType, w.numericType, `${label}: field[${i}].numericType`);
    assert.equal(g.provenance, w.provenance, `${label}: field[${i}].provenance`);
  }
  assert.equal(got.subModelParts.length, want.subModelParts.length, `${label}: subModelParts.length`);
  for (let i = 0; i < want.subModelParts.length; i++) comparePart(got.subModelParts[i], want.subModelParts[i], `${label}: part[${i}]`);
  assert.deepEqual(got.bounds, want.bounds, `${label}: bounds`);
  assert.equal(got.constraints, want.constraints, `${label}: constraints`);
}

function compareResult(got: RefineResult, want: RefineResult, label: string): void {
  assert.equal(got.selectedCells, want.selectedCells, `${label}: selectedCells`);
  assert.equal(got.redCells, want.redCells, `${label}: redCells`);
  assert.equal(got.greenCells, want.greenCells, `${label}: greenCells`);
  assert.equal(got.refinedCells, want.refinedCells, `${label}: refinedCells`);
  assert.equal(got.producedCells, want.producedCells, `${label}: producedCells`);
  assert.equal(got.addedNodes, want.addedNodes, `${label}: addedNodes`);
  assert.equal(got.closurePasses, want.closurePasses, `${label}: closurePasses`);
  assert.deepEqual(got.skippedBlocks, want.skippedBlocks, `${label}: skippedBlocks`);
  assert.equal(got.degeneratedToUniform, want.degeneratedToUniform, `${label}: degeneratedToUniform`);
  assert.equal(got.unresolvedSelectionIds, want.unresolvedSelectionIds, `${label}: unresolvedSelectionIds`);
  assert.equal(got.problem, want.problem, `${label}: problem`);
  compareModels(got.model, want.model, label);
}

function check(model: MdpaModel, levels: number | RefineParams, label: string): RefineResult {
  const before = JSON.stringify(model);
  const got = refineModel(model, levels);
  const want = refineModelTs(model, levels);
  compareResult(got, want, label);
  assert.equal(JSON.stringify(model), before, `${label}: input mutated`);
  return got;
}

function makeModel(
  blocks: EntityBlock[],
  coords: number[][],
  fields: FieldData[] = [],
  subModelParts: SubModelPart[] = []
): MdpaModel {
  const n = coords.length;
  const nodeIds = Int32Array.from({ length: n }, (_, i) => i + 1);
  const flat = new Float32Array(n * 3);
  coords.forEach((p, i) => flat.set(p, i * 3));
  return {
    nodeCount: n,
    nodeIds,
    coords: flat,
    blocks,
    subModelParts,
    meta: [],
    fields,
    diagnostics: [],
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
  entityIds = [1],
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

function linearNodal(coords: number[][], values?: (x: number, y: number, z: number) => number): FieldData {
  const nodeIds = Int32Array.from({ length: coords.length }, (_, i) => i + 1);
  return {
    kind: "Nodal",
    variable: "T",
    components: 1,
    ids: nodeIds,
    values: Float64Array.from(coords, (p) => values ? values(p[0], p[1], p[2]) : p[0] + 2 * p[1] + 3 * p[2]),
  };
}

test("uniform refine WASM matches TS for every refinable cell type and multiple levels", opts, () => {
  const cases: { name: string; coords: number[][]; conn: number[]; stride: number; vtk: number }[] = [
    { name: "line", coords: [[0, 0, 0], [2, 0, 0]], conn: [1, 2], stride: 2, vtk: 3 },
    { name: "tri", coords: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], conn: [1, 2, 3], stride: 3, vtk: 5 },
    { name: "quad", coords: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], conn: [1, 2, 3, 4], stride: 4, vtk: 9 },
    { name: "tet", coords: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], conn: [1, 2, 3, 4], stride: 4, vtk: 10 },
    { name: "hex", coords: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], conn: [1, 2, 3, 4, 5, 6, 7, 8], stride: 8, vtk: 12 },
    { name: "wedge", coords: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]], conn: [1, 2, 3, 4, 5, 6], stride: 6, vtk: 13 },
  ];
  for (const c of cases) {
    const model = makeModel(
      [block("Elements", c.name, c.vtk, c.stride, c.conn, [1], [7])],
      c.coords,
      [linearNodal(c.coords)]
    );
    const r = check(model, 1, `${c.name} uniform`);
    assert.ok(r.producedCells > 0, `${c.name} refined`);
  }
  const tet = makeModel(
    [block("Elements", "Tet", 10, 4, [1, 2, 3, 4], [1])],
    [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [linearNodal([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]])]
  );
  const two = check(tet, 2, "tet two levels");
  assert.equal(two.producedCells, 8 + 64);
  check(tet, 0, "levels zero noop");
});

test("uniform refine WASM matches TS for fields, fixed flags, SubModelParts and REFINE_GREEN", opts, () => {
  const coords = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const fields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "T",
      components: 1,
      ids: Int32Array.from([1, 2, 3, 4]),
      values: Float64Array.from([0, 1, 2, 3]),
      dimensions: { exponents: [1, 0, 0, 0, 0, 0, 0] },
      fixed: Uint8Array.from([1, 0, 1, 0]),
      numericType: "float",
      provenance: "test",
    },
    {
      kind: "Nodal",
      variable: "SPARSE",
      components: 1,
      ids: Int32Array.from([1, 2, 4]),
      values: Float64Array.from([5, 6, 7]),
      fixed: Uint8Array.from([1, 1, 1]),
    },
    {
      kind: "Nodal",
      variable: "UNCOVERED",
      components: 1,
      ids: Int32Array.from([1]),
      values: Float64Array.from([9]),
      fixed: Uint8Array.from([1]),
    },
    {
      kind: "Elemental",
      variable: "E",
      components: 2,
      ids: Int32Array.from([1]),
      values: Float64Array.from([4, 8]),
      dimensions: { exponents: [0, 0, 0, 0, 0, 0, 0] },
    },
    {
      kind: "Conditional",
      variable: "C",
      components: 1,
      ids: Int32Array.from([1]),
      values: Float64Array.from([11]),
    },
    {
      kind: "Elemental",
      variable: "REFINE_GREEN",
      components: 1,
      ids: Int32Array.from([1]),
      values: Float64Array.from([1]),
    },
  ];
  const parts: SubModelPart[] = [{
    name: "Body",
    path: "Body",
    nodeIds: Int32Array.from([1, 2, 3]),
    elementIds: Int32Array.from([1]),
    conditionIds: Int32Array.from([1]),
    geometryIds: Int32Array.from([1]),
    constraintIds: Int32Array.from([4]),
    children: [{
      name: "Child",
      path: "Body/Child",
      nodeIds: Int32Array.from([1, 2]),
      elementIds: Int32Array.from([]),
      conditionIds: Int32Array.from([]),
      geometryIds: Int32Array.from([]),
      constraintIds: Int32Array.from([4]),
      children: [],
      data: [{ key: "note", value: "kept" }],
    }],
    data: [{ key: "k", value: "v" }],
  }];
  const model = makeModel([
    block("Elements", "Tet", 10, 4, [1, 2, 3, 4], [1], [3]),
    block("Conditions", "Face", 5, 3, [1, 2, 3], [1], [5]),
    block("Geometries", "Geo", 5, 3, [1, 2, 4], [1]),
  ], coords, fields, parts);
  const r = check(model, 1, "fields and parts");
  assert.equal(r.producedCells, 8 + 4 + 4);
  const outT = r.model.fields.find((f) => f.variable === "T")!;
  assert.equal(outT.fixed, undefined, "changed Nodal field drops fixed flags");
  assert.deepEqual(outT.dimensions, fields[0].dimensions);
  const outU = r.model.fields.find((f) => f.variable === "UNCOVERED")!;
  assert.equal(outU, fields[2], "unchanged Nodal field keeps its object");
  assert.deepEqual(outU.fixed, fields[2].fixed);
  const greenOut = r.model.fields.find((f) => f.kind === "Elemental" && f.variable === "REFINE_GREEN")!;
  assert.equal(greenOut.ids.length, 8);
  // Body owns nodes 1,2,3: the 3 edge midpoints among them are added in node order.
  const body = r.model.subModelParts[0];
  assert.ok(body.nodeIds.length > 3);
  // Levels=2 with fields + subparts exercises model hand-off between levels.
  check(model, 2, "fields and parts two levels");
});

test("uniform refine WASM matches TS for pyramid skip, hanging-node refusal and string-key ids", opts, () => {
  const pyr = makeModel(
    [block("Elements", "Pyr", 14, 5, [1, 2, 3, 4, 5])],
    [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, 1]],
    [linearNodal([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, 1]])]
  );
  const noop = refineModel(pyr, 1);
  const noopTs = refineModelTs(pyr, 1);
  compareResult(noop, noopTs, "pyramid noop");
  assert.equal(noop.model, pyr);
  assert.deepEqual(noop.skippedBlocks, ["Pyr"]);

  const mixed = makeModel([
    block("Elements", "Tet", 10, 4, [1, 2, 3, 4], [1]),
    block("Elements", "Pyr", 14, 5, [1, 2, 3, 5, 4], [2]),
  ], [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0]]);
  let hostMsg = "";
  let tsMsg = "";
  try { refineModel(mixed, 1); assert.fail("host did not throw"); }
  catch (err) { hostMsg = err instanceof Error ? err.message : String(err); }
  try { refineModelTs(mixed, 1); assert.fail("TS did not throw"); }
  catch (err) { tsMsg = err instanceof Error ? err.message : String(err); }
  assert.match(hostMsg, /hanging node/);
  assert.equal(hostMsg, tsMsg);

  const small = makeModel(
    [block("Elements", "Tet", 10, 4, [1, 2, 3, 4])],
    [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [linearNodal([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]])]
  );
  const OFFSET = 100_000_000;
  const shiftedModel: MdpaModel = {
    ...small,
    nodeIds: small.nodeIds.map((v) => v + OFFSET),
    blocks: small.blocks.map((b) => ({ ...b, connectivity: b.connectivity.map((v) => v + OFFSET) })),
    fields: small.fields.map((f) => ({ ...f, ids: f.ids.map((v) => v + OFFSET) })),
  };
  const shifted = check(shiftedModel, 1, "large node ids string keys");
  assert.equal(shifted.model.nodeCount, small.nodeCount + 6);
});

test("uniform refine WASM matches TS levels/selection validation and selective fallback", opts, () => {
  const model = makeModel(
    [block("Elements", "Tet", 10, 4, [1, 2, 3, 4], [1])],
    [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [linearNodal([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]])]
  );
  for (const params of [{ levels: 5 }, { levels: 5, select: { by: "ids" as const, kind: "Elements" as const, ids: [1] } }]) {
    let hostMsg = "";
    let tsMsg = "";
    try { refineModel(model, params); assert.fail("host did not throw"); }
    catch (err) { hostMsg = err instanceof Error ? err.message : String(err); }
    try { refineModelTs(model, params); assert.fail("TS did not throw"); }
    catch (err) { tsMsg = err instanceof Error ? err.message : String(err); }
    assert.match(hostMsg, /levels/);
    assert.equal(hostMsg, tsMsg);
  }
  const selected = check(model, { select: { by: "ids", kind: "Elements", ids: [1] } }, "selective ids fallback");
  assert.equal(selected.refinedCells, 1);
  assert.equal(selected.greenCells, 0);
  const missing = check(model, { select: { by: "field", variable: "NOPE" } }, "selective missing field noop");
  assert.equal(missing.refinedCells, 0);
  assert.match(missing.problem ?? "", /NOPE/);
});

function tetBarSrc(n = 4): string {
  const lines = ["Begin Properties 0", "End Properties", "", "Begin Nodes"];
  const id = new Map<string, number>();
  let next = 1;
  for (let k = 0; k < 2; k++)
    for (let j = 0; j < 2; j++)
      for (let i = 0; i <= n; i++) {
        id.set(`${i},${j},${k}`, next);
        lines.push(` ${next++} ${i} ${j} ${k}`);
      }
  lines.push("End Nodes", "", "Begin Elements Element3D4N");
  const HEX = [
    [0, 1, 3, 4], [1, 2, 3, 4], [2, 3, 4, 7], [1, 2, 4, 5], [2, 4, 5, 6], [2, 4, 6, 7],
  ];
  let e = 1;
  for (let i = 0; i < n; i++) {
    const corners = [
      [i, 0, 0], [i + 1, 0, 0], [i + 1, 1, 0], [i, 1, 0],
      [i, 0, 1], [i + 1, 0, 1], [i + 1, 1, 1], [i, 1, 1],
    ].map(([a, b, c]) => id.get(`${a},${b},${c}`)!);
    for (const t of HEX) lines.push(` ${e++} 0 ${t.map((x) => corners[x]).join(" ")}`);
  }
  lines.push("End Elements", "");
  return lines.join("\n");
}

test("selective refine WASM matches TS on scattered tet selections, fields, parts and green carry", selectiveOpts, () => {
  const base = parseMdpa(tetBarSrc(4));
  const nodeIds = base.nodeIds.slice();
  const elemIds = base.blocks[0].entityIds.slice();
  const fields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "T",
      components: 1,
      ids: nodeIds,
      values: Float64Array.from(nodeIds, (id) => id * 0.25 + 1),
      dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
      fixed: Uint8Array.from({ length: nodeIds.length }, (_, i) => i % 2),
    },
    {
      kind: "Elemental",
      variable: "E",
      components: 2,
      ids: elemIds,
      values: Float64Array.from({ length: elemIds.length * 2 }, (_, i) => i * 0.5),
    },
    {
      kind: "Conditional",
      variable: "C",
      components: 1,
      ids: Int32Array.from([7]),
      values: Float64Array.from([42]),
    },
  ];
  const parts: SubModelPart[] = [
    {
      name: "Body",
      path: "Body",
      nodeIds: Int32Array.from(Array.from(nodeIds).slice(0, 12)),
      elementIds: Int32Array.from(Array.from(elemIds).slice(0, 8)),
      conditionIds: Int32Array.from([7]),
      geometryIds: Int32Array.from([]),
      constraintIds: Int32Array.from([3]),
      data: [{ key: "k", value: "v" }],
      children: [
        {
          name: "Inner",
          path: "Body/Inner",
          nodeIds: Int32Array.from(Array.from(nodeIds).slice(2, 7)),
          elementIds: Int32Array.from(Array.from(elemIds).slice(1, 4)),
          conditionIds: Int32Array.from([]),
          geometryIds: Int32Array.from([]),
          constraintIds: Int32Array.from([3]),
          children: [],
        },
      ],
    },
  ];
  const model: MdpaModel = {
    ...base,
    fields,
    subModelParts: parts,
    blocks: base.blocks.map((b) => ({
      ...b,
      propertyIds: Int32Array.from({ length: b.count }, (_, i) => (i % 3) + 1),
    })),
  };
  const ids: number[] = [];
  for (let i = 0; i < model.blocks[0].count; i += 3) {
    ids.push(model.blocks[0].entityIds[i]);
  }
  const r = check(model, { select: { by: "ids", kind: "Elements", ids } }, "scattered selective fields");
  assert.ok(r.redCells > 0 && r.greenCells > 0);
  assert.ok(r.closurePasses >= 1);
  assert.ok(r.addedNodes > 0);

  // Green flags survive and a flagged cell is promoted to red next time.
  const flags = r.model.fields.find(
    (f) => f.kind === "Elemental" && f.variable === "REFINE_GREEN"
  );
  assert.ok(flags && flags.ids.length > 0);
  const again = check(
    r.model,
    { select: { by: "ids", kind: "Elements", ids: [flags!.ids[0]] } },
    "green promotion"
  );
  assert.ok(again.redCells >= 1);

  // Two selective levels carry the level-0 selection through the new children.
  const two = check(model, { levels: 2, select: { by: "ids", kind: "Elements", ids: [ids[0], ids[1]] } }, "selective two levels");
  assert.ok(two.refinedCells > 0);
});

test("selective refine WASM matches TS on triangle diagonals, line cells, mixed kinds and selectors", selectiveOpts, () => {
  const square = (cx: number, cy: number): MdpaModel =>
    parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
5 ${cx} ${cy} 0.0
End Nodes

Begin Elements Element2D3N
1 0 1 2 5
2 0 2 3 5
3 0 3 4 5
4 0 4 1 5
End Elements
`);
  for (const [cx, cy] of [[0.2, 0.3], [0.8, 0.1], [0.5, 0.5]]) {
    const model = square(cx, cy);
    // Selecting triangles 2 and 4 leaves triangle 1 with two refined edges
    // (an interior diagonal choice) and triangle 3 with two refined edges.
    const r = check(
      model,
      { select: { by: "ids", kind: "Elements", ids: [2, 4] } },
      `tri two-edge ${cx},${cy}`
    );
    assert.equal(r.closurePasses, 1);
    assert.ok(r.greenCells > 0);
  }

  const lines: MdpaModel = {
    nodeCount: 3,
    nodeIds: Int32Array.from([1, 2, 3]),
    coords: Float32Array.from([0, 0, 1, 0, 2, 0]),
    blocks: [
      {
        kind: "Elements",
        name: "Line",
        vtkCellType: 3,
        count: 2,
        stride: 2,
        entityIds: Int32Array.from([1, 2]),
        connectivity: Int32Array.from([1, 2, 2, 3]),
      },
      {
        kind: "Geometries",
        name: "Geo",
        vtkCellType: 3,
        count: 1,
        stride: 2,
        entityIds: Int32Array.from([1]),
        connectivity: Int32Array.from([1, 2]),
      },
    ],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [2, 0, 0] },
  };
  check(lines, { select: { by: "ids", kind: "Elements", ids: [1] } }, "select line");

  const mixed = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
End Elements

Begin Conditions Condition3D3N
7 0 1 2 3
End Conditions

Begin Geometries Element2D3N
5 0 1 2 4
End Geometries

Begin ElementalData TEMP
1 100.0
End ElementalData

Begin ConditionalData FLUX
7 7.0
End ConditionalData

Begin SubModelPart Mixed
  Begin SubModelPartElements
  1
  End SubModelPartElements
  Begin SubModelPartConditions
  7
  End SubModelPartConditions
  Begin SubModelPartGeometries
  5
  End SubModelPartGeometries
End SubModelPart
`);
  const rm = check(mixed, { select: { by: "ids", kind: "Conditions", ids: [7] } }, "select condition mixed kinds");
  assert.ok(rm.model.blocks.find((b) => b.kind === "Geometries")!.count > 1);
  check(mixed, { select: { by: "part", path: "Mixed" } }, "select by part");

  const fielded = parseMdpa(`Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
5 1 1 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
2 0 2 3 4 5
End Elements
Begin ElementalData ERROR_MARKED
1 1.0
2 0.0
End ElementalData
`);
  check(fielded, { select: { by: "field" } }, "select by default field");
  const nanField: MdpaModel = {
    ...fielded,
    fields: [
      {
        kind: "Elemental",
        variable: "ERROR_MARKED",
        components: 1,
        ids: Int32Array.from([1, 2]),
        values: Float64Array.from([Number.NaN, 1]),
      },
    ],
  };
  check(nanField, { select: { by: "field" } }, "select field skips NaN");
});

test("selective refine WASM matches TS for errors, string-key ids and degenerated/noop cases", selectiveOpts, () => {
  const hex = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
5 0.0 0.0 1.0
6 1.0 0.0 1.0
7 1.0 1.0 1.0
8 0.0 1.0 1.0
End Nodes

Begin Elements Element3D8N
1 0 1 2 3 4 5 6 7 8
End Elements
`);
  let hostMsg = "";
  let tsMsg = "";
  try { refineModel(hex, { select: { by: "ids", kind: "Elements", ids: [1] } }); assert.fail("host did not throw"); }
  catch (err) { hostMsg = err instanceof Error ? err.message : String(err); }
  try { refineModelTs(hex, { select: { by: "ids", kind: "Elements", ids: [1] } }); assert.fail("TS did not throw"); }
  catch (err) { tsMsg = err instanceof Error ? err.message : String(err); }
  assert.match(hostMsg, /Simplexify/);
  assert.equal(hostMsg, tsMsg);

  const stranded = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
5 1.0 1.0 0.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
End Elements

Begin Elements Element3D5N
2 0 1 2 5 3 4
End Elements
`);
  hostMsg = "";
  tsMsg = "";
  try { refineModel(stranded, { select: { by: "ids", kind: "Elements", ids: [1] } }); assert.fail("host did not throw"); }
  catch (err) { hostMsg = err instanceof Error ? err.message : String(err); }
  try { refineModelTs(stranded, { select: { by: "ids", kind: "Elements", ids: [1] } }); assert.fail("TS did not throw"); }
  catch (err) { tsMsg = err instanceof Error ? err.message : String(err); }
  assert.match(hostMsg, /hanging node/);
  assert.equal(hostMsg, tsMsg);

  const small = parseMdpa(tetBarSrc(2));
  const OFFSET = 100_000_000;
  const shifted: MdpaModel = {
    ...small,
    nodeIds: small.nodeIds.map((v) => v + OFFSET),
    blocks: small.blocks.map((b) => ({
      ...b,
      connectivity: b.connectivity.map((v) => v + OFFSET),
    })),
  };
  const sel = { by: "ids" as const, kind: "Elements" as const, ids: [small.blocks[0].entityIds[0]] };
  check(shifted, { select: sel }, "selective string-key ids");

  // Selecting every refinable cell reports degeneratedToUniform, unlike a
  // proper subset, and a no-match field selector is a no-op with the reason.
  const square = parseMdpa(`Begin Properties 0
End Properties
Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 1.0 1.0 0.0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 2 4 3
End Elements
`);
  const all = check(square, { select: { by: "ids", kind: "Elements", ids: [1, 2] } }, "all selected");
  assert.equal(all.degeneratedToUniform, false);
  // One triangle's edge closure splits the sharing neighbour too: a strict
  // selection that ended up splitting every refinable cell.
  const single = check(square, { select: { by: "ids", kind: "Elements", ids: [1] } }, "single selected");
  assert.equal(single.degeneratedToUniform, true);
  const partial = check(
    parseMdpa(tetBarSrc(3)),
    { select: { by: "ids", kind: "Elements", ids: [1] } },
    "partial selection does not degenerate"
  );
  assert.equal(partial.degeneratedToUniform, false);
  const missing = refineModel(square, { select: { by: "field", variable: "NOPE" } });
  const missingTs = refineModelTs(square, { select: { by: "field", variable: "NOPE" } });
  assert.deepEqual(missing, missingTs);
  assert.equal(missing.model, square);
  const noIds = refineModel(square, { select: { by: "ids", kind: "Elements", ids: [] } });
  assert.equal(noIds.model, square);
  assert.match(noIds.problem ?? "", /No entity ids/);
});
