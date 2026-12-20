import { test } from "node:test";
import assert from "node:assert/strict";
import {
  shellCells,
  shellCellsTs,
} from "../parser/render/sectionsHost";
import type { EntityBlock, MdpaModel } from "../parser/types";
import type { PropertySet, PropertyValue } from "../parser/propertiesParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmShellCells;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmShellCells not built",
};

function equalNumber(a: number, b: number, where: string): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= 1e-12 * scale, `${where}: ${a} vs ${b}`);
}

function snapshot(m: MdpaModel): string {
  return JSON.stringify({
    nodeCount: m.nodeCount,
    nodeIds: Array.from(m.nodeIds),
    coords: Array.from(m.coords),
    blocks: m.blocks.map((b) => ({
      kind: b.kind,
      name: b.name,
      vtk: b.vtkCellType,
      count: b.count,
      stride: b.stride,
      ids: Array.from(b.entityIds),
      conn: Array.from(b.connectivity),
      props: b.propertyIds ? Array.from(b.propertyIds) : undefined,
    })),
    properties: m.properties,
  });
}

const num = (value: number): PropertyValue => ({ kind: "number", value });
const str = (value: string): PropertyValue => ({ kind: "string", value });
function prop(id: number, vars: Record<string, PropertyValue>): PropertySet {
  return { id, variables: vars, tables: [] };
}

function block(
  kind: EntityBlock["kind"],
  vtkCellType: number | undefined,
  name: string,
  count: number,
  stride: number,
  entityIds: number[],
  connectivity: number[],
  propertyIds?: number[]
): EntityBlock {
  return {
    kind,
    name,
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count,
    stride,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
    ...(propertyIds ? { propertyIds: Int32Array.from(propertyIds) } : {}),
  };
}

function model(opts: {
  blocks: EntityBlock[];
  properties?: PropertySet[];
  nodeCount?: number;
  nodeIds?: number[];
  coords?: number[];
}): MdpaModel {
  const nodeCount = opts.nodeCount ?? 6;
  const coords = opts.coords ?? [
    0, 0, 0,
    1, 0, 0,
    1, 1, 0,
    0, 1, 0,
    0, 0, 1,
    1, 0, 1,
  ];
  return {
    nodeCount,
    nodeIds: Int32Array.from(opts.nodeIds ?? Array.from({ length: nodeCount }, (_, i) => i + 1)),
    coords: Float32Array.from(coords),
    blocks: opts.blocks,
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    fields: [],
    ...(opts.properties ? { properties: opts.properties } : {}),
  };
}

function check(
  m: MdpaModel,
  label: string
): { cells: ReturnType<typeof shellCells>["cells"]; skipped: number } {
  const before = snapshot(m);
  const got = shellCells(m);
  const want = shellCellsTs(m);
  assert.equal(got.skipped, want.skipped, `${label}: skipped`);
  assert.equal(got.cells.length, want.cells.length, `${label}: cell count`);
  for (let i = 0; i < want.cells.length; i++) {
    const g = got.cells[i];
    const w = want.cells[i];
    assert.equal(g.block, w.block, `${label}: cell[${i}].block`);
    assert.equal(g.index, w.index, `${label}: cell[${i}].index`);
    assert.equal(g.entityId, w.entityId, `${label}: cell[${i}].entityId`);
    assert.deepEqual(g.corners, w.corners, `${label}: cell[${i}].corners`);
    assert.equal(g.thickness, w.thickness, `${label}: cell[${i}].thickness`);
    assert.equal(g.offset, w.offset, `${label}: cell[${i}].offset`);
    for (let k = 0; k < 3; k++) {
      equalNumber(g.normal[k], w.normal[k], `${label}: cell[${i}].normal[${k}]`);
    }
  }
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

test("shellCells WASM matches TS for quads, triangles, quadratic/name variants, sections and filtering", opts, () => {
  const properties = [
    prop(1, { THICKNESS: num(0.01), SHELL_OFFSET: num(0.002) }),
    prop(2, { THICKNESS: num(0.025), SHELL_OFFSET: num(-0.01) }),
    prop(3, { THICKNESS: num(0), SHELL_OFFSET: num(1) }),
    prop(4, { THICKNESS: num(-2), SHELL_OFFSET: num(1) }),
    prop(5, { THICKNESS: str("0.1"), SHELL_OFFSET: num(1) }),
    prop(6, { THICKNESS: num(0.5), SHELL_OFFSET: num(Number.NaN) }),
    prop(7, { THICKNESS: num(0.5), SHELL_OFFSET: num(Number.POSITIVE_INFINITY) }),
    // Duplicate property id: last positive-thickness set wins.
    prop(8, { THICKNESS: num(0.1), SHELL_OFFSET: num(0.5) }),
    prop(8, { THICKNESS: num(0.03), SHELL_OFFSET: num(0.01) }),
    prop(9, {}),
  ];
  const m = model({
    blocks: [
      // Quad Elements with properties over many cases.
      block("Elements", 9, "quad", 6, 4, [1, 2, 3, 4, 5, 6],
        [1, 2, 3, 4, 2, 3, 4, 1, 3, 4, 1, 2, 4, 1, 2, 3, 1, 2, 3, 4, 2, 3, 4, 1],
        [1, 2, 3, 4, 5, 6]),
      // Quadratic triangle (VTK 22) and quadratic quad (23/28).
      block("Elements", 22, "tri6", 1, 3, [10], [1, 2, 3], [8]),
      block("Elements", 23, "quad8", 1, 4, [11], [1, 2, 3, 4], [2]),
      block("Elements", 28, "quad9", 1, 4, [12], [2, 3, 4, 1], [1]),
      // Linear triangle 5 and plain quad 9.
      block("Elements", 5, "tri3", 1, 3, [13], [3, 4, 1], [7]),
      block("Elements", 9, "plain", 1, 3, [14], [1, 2, 4], [2]),
      // Name-based Elements surface even with a defined non-surface type.
      block("Elements", 10, "ShellThickElement3D4N", 1, 4, [15], [1, 2, 4, 3], [6]),
      block("Elements", undefined, "MyShellQuad", 1, 3, [16], [2, 4, 1], [2]),
      // Conditions/Geometries/name with stride 2/non-shell names ignored.
      block("Conditions", 9, "quad", 1, 4, [20], [1, 2, 3, 4], [1]),
      block("Geometries", 9, "quad", 1, 4, [21], [1, 2, 3, 4], [1]),
      block("Elements", 9, "not-a-shell", 1, 2, [22], [1, 2], [1]),
      block("Elements", 9, "ful", 1, 4, [23], [1, 2, 3, 4], [1]),
      // Missing propertyIds / unknown property / zero prop id -> no cells.
      block("Elements", 9, "no-props", 1, 4, [30], [1, 2, 3, 4]),
      block("Elements", 9, "unknown", 1, 4, [31], [1, 2, 3, 4], [99]),
      block("Elements", 9, "zero-prop", 1, 4, [32], [1, 2, 3, 4], [0]),
    ],
    properties,
  });
  const out = check(m, "varied sections and blocks");
  // Three positive-thickness quad cells from the first block, one each from
  // the tri/quadratic/named blocks, and two missing-corner skips (plain stride
  // 3 and not-a-shell stride 2).
  assert.equal(out.cells.length, 10);
  assert.equal(out.skipped, 2);
  assert.equal(out.cells[0].thickness, 0.01);
  assert.equal(out.cells[0].offset, 0.002);
  assert.equal(out.cells[1].thickness, 0.025);
  // Duplicate property 8 resolves to the last set.
  assert.equal(out.cells[3].thickness, 0.03);
  assert.equal(out.cells[3].offset, 0.01);
  // NaN/Infinity SHELL_OFFSET clamp to 0; thickness 0.5.
  assert.equal(out.cells[2].thickness, 0.5);
  assert.equal(out.cells[2].offset, 0);
  assert.equal(out.cells[6].offset, 0);
  assert.equal(out.cells[7].offset, 0);
  // Block reference identity is preserved.
  assert.equal(out.cells[0].block, m.blocks[0]);
  assert.equal(out.cells[3].block, m.blocks[1]);
});

test("shellCells WASM matches TS for missing nodes, stride/short arrays, degenerate normals, duplicates and malformed fallbacks", opts, () => {
  const props = [prop(1, { THICKNESS: num(0.02), SHELL_OFFSET: num(0.004) })];
  // Missing/dangling corner, zero-area/degenerate cells, short connectivity,
  // negative/zero stride and duplicate node ids (last coordinate row wins).
  check(
    model({
      nodeCount: 6,
      nodeIds: [1, 2, 3, 3, -1, 5],
      coords: [
        0, 0, 0,
        1, 0, 0,
        1, 1, 0,
        4, 0, 0,
        0, 0, 0,
        Number.NaN, 0, 0,
      ],
      blocks: [
        block("Elements", 9, "ok-and-missing", 4, 4, [1, 2, 3, 4],
          [1, 2, 3, 3, 2, 1, 3, 3, 1, 2, 99, 3, 1, 2, 3, 4],
          [1, 1, 1, 1]),
        block("Elements", 9, "short-conn", 3, 4, [5, 6, 7], [1, 2, 3, 4, 2, 3, 4, 1], [1, 1, 1]),
        block("Elements", 9, "stride-zero", 2, 0, [8, 9], [1, 2, 4, 3], [1, 1]),
        block("Elements", 9, "stride-neg", 2, -1, [10, 11], [1, 2, 4, 3], [1, -1]),
        block("Elements", 9, "nan-coords", 1, 3, [12], [-1, 5, 2], [1]),
        block("Elements", 9, "prop-short", 3, 4, [13, 14, 15],
          [1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4], [1]),
      ],
      properties: props,
    }),
    "missing/degenerate/stride edge cases"
  );
  // Negative/unknown/static property ids and duplicate properties handled.
  check(
    model({
      nodeCount: 4,
      coords: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
      blocks: [
        block("Elements", 9, "quad", 1, 4, [1], [1, 2, 3, 4], [-5]),
      ],
      properties: [prop(-5, { THICKNESS: num(0.1), SHELL_OFFSET: num(0) })],
    }),
    "negative property id"
  );
  // Wrapper fallback for short node/coordinate/entity arrays.
  const good = model({
    nodeCount: 4,
    coords: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
    blocks: [block("Elements", 9, "quad", 2, 4, [1, 2], [1, 2, 3, 4, 1, 2, 3, 4], [1, 1])],
    properties: props,
  });
  check({ ...good, nodeIds: good.nodeIds.subarray(0, 3) }, "short nodeIds fallback");
  check({ ...good, coords: good.coords.subarray(0, 9) }, "short coords fallback");
  check(
    {
      ...good,
      blocks: [block("Elements", 9, "quad", 2, 4, [1], [1, 2, 3, 4, 1, 2, 3, 4], [1, 1])],
    },
    "short entityIds fallback"
  );
  // Empty model and no shell candidates.
  check(model({ nodeCount: 0, nodeIds: [], coords: [], blocks: [] }), "empty");
  check(
    model({
      nodeCount: 4,
      blocks: [block("Elements", 10, "tet", 1, 4, [1], [1, 2, 3, 4], [1])],
      properties: props,
    }),
    "no shell blocks"
  );
});

test("shellCells WASM matches TS for triangle/quads normals, quadratic name fallback and immutability", opts, () => {
  const props = [prop(1, { THICKNESS: num(1), SHELL_OFFSET: num(0) })];
  const m = model({
    blocks: [
      block("Elements", 5, "tri", 2, 3, [1, 2], [1, 2, 3, 4, 3, 2], [1, 1]),
      block("Elements", undefined, "ShellTriangle", 1, 3, [3], [3, 4, 1], [1]),
      block("Elements", 22, "quadratic-tri", 1, 3, [4], [4, 1, 2], [1]),
    ],
    properties: props,
  });
  const out = check(m, "triangle and name fallback");
  assert.equal(out.cells.length, 4);
  // Opposite winding of the second triangle yields the opposite normal.
  assert.ok(out.cells[0].normal[2] > 0);
  assert.ok(out.cells[1].normal[2] < 0);
  assert.equal(out.cells[2].block, m.blocks[1]);
  assert.equal(out.cells[2].corners.length, 3);
});
