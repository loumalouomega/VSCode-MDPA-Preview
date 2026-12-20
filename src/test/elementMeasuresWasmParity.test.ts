import { test } from "node:test";
import assert from "node:assert/strict";
import {
  elementMeasures,
  elementMeasuresTs,
  type ElementMeasuresResult,
} from "../parser/elementMeasuresHost";
import type { EntityBlock, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmElementMeasures;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmElementMeasures not built",
};

function near(a: number, b: number, label: string, tol = 1e-12): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function makeModel(
  coords: number[][],
  blocks: EntityBlock[],
  nodeIds?: number[]
): MdpaModel {
  const ids = nodeIds ?? coords.map((_, i) => i + 1);
  const flat = new Float32Array(coords.length * 3);
  coords.forEach((p, i) => flat.set([p[0], p[1], p[2] ?? 0], i * 3));
  return {
    nodeCount: ids.length,
    nodeIds: Int32Array.from(ids),
    coords: flat,
    blocks,
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number | undefined,
  stride: number,
  connectivity: number[],
  entityIds: number[]
): EntityBlock {
  return {
    kind,
    name,
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count: entityIds.length,
    stride,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
  };
}

function check(
  model: MdpaModel,
  revolveAbout?: "x" | "y"
): ElementMeasuresResult {
  const before = JSON.stringify({
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => ({
      entityIds: Array.from(b.entityIds),
      connectivity: Array.from(b.connectivity),
    })),
  });
  const got = elementMeasures(model, revolveAbout);
  const want = elementMeasuresTs(model, revolveAbout);
  assert.equal(got.dimension, want.dimension);
  const gotEntries = [...got.measure.entries()];
  const wantEntries = [...want.measure.entries()];
  assert.equal(gotEntries.length, wantEntries.length, "measure size");
  for (let i = 0; i < wantEntries.length; i++) {
    assert.equal(gotEntries[i][0], wantEntries[i][0], `key[${i}]`);
    near(gotEntries[i][1], wantEntries[i][1], `measure[${i}]`);
  }
  assert.equal(
    JSON.stringify({
      nodeIds: Array.from(model.nodeIds),
      coords: Array.from(model.coords),
      blocks: model.blocks.map((b) => ({
        entityIds: Array.from(b.entityIds),
        connectivity: Array.from(b.connectivity),
      })),
    }),
    before,
    "input mutated"
  );
  return got;
}

test("elementMeasures WASM matches TS for volume cell families, quadratic corners and polyhedron", opts, () => {
  const coords = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1],
    [2, 0, 0], [2, 1, 0], [2, 0, 1], [2, 1, 1],
  ];
  const blocks: EntityBlock[] = [
    block("Elements", "Tet4", 10, 4, [1, 2, 3, 4], [1]),
    block("Elements", "Tet10", 24, 10, [1, 2, 3, 4, 1, 1, 1, 1, 1, 1], [2]),
    block(
      "Elements",
      "Hex8",
      12,
      8,
      [1, 2, 5, 3, 4, 5, 5, 5],
      [3]
    ),
    block("Elements", "Hex20", 25, 20, [
      1, 2, 5, 3, 4, 5, 5, 5,
      ...Array(12).fill(1),
    ], [4]),
    block("Elements", "Hex27", 29, 27, [
      1, 2, 5, 3, 4, 5, 5, 5,
      ...Array(19).fill(1),
    ], [5]),
    block("Elements", "Wedge6", 13, 6, [1, 2, 3, 4, 5, 5], [6]),
    block("Elements", "Wedge15", 26, 15, [1, 2, 3, 4, 5, 5, ...Array(9).fill(1)], [7]),
    block("Elements", "Pyramid5", 14, 5, [1, 2, 3, 4, 5], [8]),
    block("Elements", "Pyramid13", 27, 13, [1, 2, 3, 4, 5, ...Array(8).fill(1)], [9]),
    block("Elements", "Polyhedron", 42, 4, [1, 2, 3, 4], [10]),
  ];
  const model = makeModel(coords, blocks);
  const r = check(model);
  assert.equal(r.dimension, 3);
  assert.equal(r.measure.size, 10);
  assert.equal(r.measure.get(10), 0, "polyhedron has no decomposition table");
  // Non-Elements blocks never contribute to dimension or measures.
  const withConditions = makeModel(coords, [
    ...blocks,
    block("Conditions", "Tri3", 5, 3, [1, 2, 3], [100]),
  ]);
  check(withConditions);
});

test("elementMeasures WASM matches TS for surface/line families, Pappus revolution and mixed dimensions", opts, () => {
  const coords = [
    [0, 0, 0], [4, 0, 0], [0, 2, 0], [4, 2, 0],
    [0, 0, 1], [4, 0, 1], [0, 2, 1], [4, 2, 1],
  ];
  const surfBlocks: EntityBlock[] = [
    block("Elements", "Tri3", 5, 3, [1, 2, 3, 2, 4, 3], [1, 2]),
    block("Elements", "Tri6", 22, 6, [1, 2, 3, 1, 1, 1], [3]),
    block("Elements", "Quad4", 9, 4, [1, 2, 4, 3], [4]),
    block("Elements", "Quad8", 23, 8, [1, 2, 4, 3, 1, 1, 1, 1], [5]),
    block("Elements", "Quad9", 28, 9, [1, 2, 4, 3, 1, 1, 1, 1, 1], [6]),
    block("Elements", "LineIgnoredLowerDim", 3, 2, [1, 2], [7]),
  ];
  const surfaces = makeModel(coords, surfBlocks);
  const s0 = check(surfaces);
  assert.equal(s0.dimension, 2);
  assert.equal(s0.measure.has(7), false);
  const sx = check(surfaces, "x");
  assert.equal(sx.dimension, 3);
  const sy = check(surfaces, "y");
  assert.equal(sy.dimension, 3);

  const lineBlocks: EntityBlock[] = [
    block("Elements", "Line2", 3, 2, [1, 2, 1, 5], [1, 2]),
    block("Elements", "Line3", 21, 3, [1, 2, 1, 1, 1, 1], [3]),
    block("Elements", "PointIgnored", 1, 1, [1], [4]),
  ];
  const lines = makeModel(coords, lineBlocks);
  const l0 = check(lines);
  assert.equal(l0.dimension, 1);
  assert.equal(l0.measure.has(4), false);
  const lx = check(lines, "x");
  assert.equal(lx.dimension, 2);
  const ly = check(lines, "y");
  assert.equal(ly.dimension, 2);
});

test("elementMeasures WASM matches TS for missing nodes, duplicate ids, dimension 0, errors and sparse ids", opts, () => {
  const coords = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const volume = makeModel(coords, [
    block(
      "Elements",
      "Tets",
      10,
      4,
      [1, 2, 3, 999, 1, 2, 3, 4, 1, 2, 3, 1, 1, 2, 3, 4],
      [5, 5, 7, 5]
    ),
  ]);
  const r = check(volume);
  assert.equal(r.dimension, 3);
  assert.deepEqual([...r.measure.keys()], [5, 7]);
  assert.ok(r.measure.get(5)! !== r.measure.get(7)!);
  assert.equal(r.measure.get(7), 0);

  // Duplicate node ids last-wins through the node index map.
  const dupNodes = makeModel(
    coords,
    [block("Elements", "Tet", 10, 4, [1, 2, 3, 4], [1])],
    [1, 2, 3, 1]
  );
  check(dupNodes);

  const zeroDim = makeModel(coords, [
    block("Elements", "Vertex", 1, 1, [1, 2], [1, 2]),
    block("Elements", "Unknown", undefined, 3, [1, 2, 3], [3]),
  ]);
  const z = check(zeroDim);
  assert.equal(z.dimension, 0);
  assert.equal(z.measure.size, 0);
  const zr = check(zeroDim, "x");
  assert.equal(zr.dimension, 0);

  // Sparse large node ids exercise the NodeIndex sparse path.
  const sparse = makeModel(
    [[0, 0, 0], [3, 0, 0], [0, 4, 0], [0, 0, 5]],
    [block("Elements", "Tet", 10, 4, [100000000, 200000000, 300000000, 400000000], [9])],
    [100000000, 200000000, 300000000, 400000000]
  );
  check(sparse);

  let hostMsg = "";
  let tsMsg = "";
  try { elementMeasures(volume, "x"); assert.fail("host did not throw"); }
  catch (err) { hostMsg = err instanceof Error ? err.message : String(err); }
  try { elementMeasuresTs(volume, "x"); assert.fail("TS did not throw"); }
  catch (err) { tsMsg = err instanceof Error ? err.message : String(err); }
  assert.match(hostMsg, /Revolved measures/);
  assert.equal(hostMsg, tsMsg);
});
