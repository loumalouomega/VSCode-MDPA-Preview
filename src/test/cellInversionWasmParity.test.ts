import { test } from "node:test";
import assert from "node:assert/strict";
import {
  invertedCells,
  invertedCellsTs,
  type InvertedCells,
} from "../parser/cellInversionHost";
import type { EntityBlock, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmCellInversion;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmCellInversion not built",
};

function block(
  kind: EntityBlock["kind"],
  vtkCellType: number | undefined,
  stride: number,
  connectivity: number[],
  entityIds: number[]
): EntityBlock {
  return {
    kind,
    name: "Cells",
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count: entityIds.length,
    stride,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
  };
}

function model(
  coords: number[],
  blocks: EntityBlock[],
  opts: { nodeIds?: number[]; nodeCount?: number } = {}
): MdpaModel {
  const nodeCount = opts.nodeCount ?? coords.length / 3;
  return {
    nodeCount,
    nodeIds: Int32Array.from(
      opts.nodeIds ?? Array.from({ length: nodeCount }, (_, i) => i + 1)
    ),
    coords: Float32Array.from(coords),
    blocks,
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [-2, -2, -2], max: [2, 2, 2] },
  };
}

function snapshot(m: MdpaModel): string {
  return JSON.stringify({
    nodeCount: m.nodeCount,
    nodeIds: Array.from(m.nodeIds),
    coords: Array.from(m.coords),
    blocks: m.blocks.map((b) => ({
      kind: b.kind,
      vtk: b.vtkCellType,
      count: b.count,
      stride: b.stride,
      ids: Array.from(b.entityIds),
      conn: Array.from(b.connectivity),
    })),
  });
}

function check(
  before: MdpaModel,
  after: MdpaModel,
  limit?: number
): InvertedCells {
  const beforeSnap = snapshot(before);
  const afterSnap = snapshot(after);
  const got = limit === undefined ? invertedCells(before, after) : invertedCells(before, after, limit);
  const want =
    limit === undefined ? invertedCellsTs(before, after) : invertedCellsTs(before, after, limit);
  assert.deepStrictEqual(got, want);
  assert.equal(snapshot(before), beforeSnap, "before mutated");
  assert.equal(snapshot(after), afterSnap, "after mutated");
  return got;
}

const SHAPES: {
  vtk: number;
  kind: "volume" | "surface";
  coords: number[];
  stride: number;
}[] = [
  {
    vtk: 10,
    kind: "volume",
    stride: 4,
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
  },
  {
    vtk: 24,
    kind: "volume",
    stride: 4,
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
  },
  {
    vtk: 14,
    kind: "volume",
    stride: 5,
    coords: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.5, 0.5, 1],
  },
  {
    vtk: 27,
    kind: "volume",
    stride: 5,
    coords: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.5, 0.5, 1],
  },
  {
    vtk: 13,
    kind: "volume",
    stride: 6,
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1],
  },
  {
    vtk: 26,
    kind: "volume",
    stride: 6,
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1],
  },
  {
    vtk: 12,
    kind: "volume",
    stride: 8,
    coords: [
      0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
      0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
    ],
  },
  {
    vtk: 25,
    kind: "volume",
    stride: 8,
    coords: [
      0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
      0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
    ],
  },
  {
    vtk: 29,
    kind: "volume",
    stride: 8,
    coords: [
      0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
      0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
    ],
  },
  {
    vtk: 5,
    kind: "surface",
    stride: 3,
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0],
  },
  {
    vtk: 22,
    kind: "surface",
    stride: 3,
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0],
  },
  {
    vtk: 9,
    kind: "surface",
    stride: 4,
    coords: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
  },
  {
    vtk: 23,
    kind: "surface",
    stride: 4,
    coords: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
  },
  {
    vtk: 28,
    kind: "surface",
    stride: 4,
    coords: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
  },
];

test("cellInversion WASM matches TS on every linear/quadratic volume and surface decomposition", opts, () => {
  for (const shape of SHAPES) {
    const corners = shape.stride;
    const conn = Array.from({ length: corners }, (_, i) => i + 1);
    const blockKind = shape.kind === "surface" ? "Conditions" : "Elements";
    const before = model(shape.coords, [
      block(blockKind, shape.vtk, shape.stride, conn, [7]),
    ]);
    // Reflection across x = 0 flips every orientation.
    const reflected: number[] = [];
    for (let i = 0; i < shape.coords.length; i += 3) {
      reflected.push(-shape.coords[i], shape.coords[i + 1], shape.coords[i + 2]);
    }
    const flippedModel = { ...before, coords: Float32Array.from(reflected) };
    const flipped = check(before, flippedModel);
    if (shape.kind === "volume") {
      assert.equal(flipped.volume, 1, `vtk ${shape.vtk}`);
      assert.equal(flipped.surface, 0, `vtk ${shape.vtk}`);
    } else {
      assert.equal(flipped.volume, 0, `vtk ${shape.vtk}`);
      assert.equal(flipped.surface, 1, `vtk ${shape.vtk}`);
    }
    assert.deepEqual(flipped.cells, [{ kind: blockKind, id: 7 }]);

    // Positive-scale/translation preserves orientation for every table.
    const translated = {
      ...before,
      coords: Float32Array.from(
        before.coords,
        (v, i) => v * (i % 3 === 0 ? 2 : 1) + 1
      ),
    };
    const same = check(before, translated);
    assert.equal(same.volume + same.surface, 0, `vtk ${shape.vtk} unfipped`);
  }
});

test("cellInversion WASM matches TS for mixed blocks, limits, missing ids, degenerate cells and unsupported types", opts, () => {
  const coords = [
    0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1,
    2, 0, 0, 3, 0, 0, 2, 1, 0, 2, 0, 1,
  ];
  const after = Array.from(coords);
  // Reflect only nodes 1-4, so the first tet/quad flips while the second stays.
  for (let i = 0; i < 4; i++) after[i * 3] = -after[i * 3];
  const beforeModel = model(coords, [
    block(
      "Elements",
      10,
      4,
      [
        1, 2, 3, 4,
        5, 6, 7, 8,
        1, 2, 3, 99,
        1, 2, 3, 1,
      ],
      [10, 11, 12, 13]
    ),
    block(
      "Conditions",
      9,
      4,
      [1, 2, 3, 4, 5, 6, 7, 8],
      [20, 21]
    ),
    block("Elements", 1, 1, [1, 2], [30, 31]),
    block("Elements", 3, 2, [1, 2], [40]),
    block("Elements", 42, 4, [1, 2, 3, 4], [50]),
    block("Elements", undefined, 4, [1, 2, 3, 4], [60]),
    block("Elements", 10, 4, [1, 2, 3, 4], [70]),
  ]);
  // Make the duplicate-type final block degenerate before the move: its
  // before volume is zero, so a sign flip of the after value is not counted.
  // (cell connectivity 1,2,3,4 yields a valid volume, so give it collinear ids.)
  // Instead add a new block with a repeated corner via a fresh model below.
  const afterModel = { ...beforeModel, coords: Float32Array.from(after) };
  const all = check(beforeModel, afterModel);
  assert.deepEqual(all.cells, [
    { kind: "Elements", id: 10 },
    { kind: "Conditions", id: 20 },
    { kind: "Elements", id: 70 },
  ]);
  assert.equal(all.volume, 2);
  assert.equal(all.surface, 1);
  check(beforeModel, afterModel, 0);
  const one = check(beforeModel, afterModel, 1);
  assert.equal(one.cells.length, 1);
  const two = check(beforeModel, afterModel, 2);
  assert.equal(two.cells.length, 2);
  const negative = check(beforeModel, afterModel, -1);
  assert.equal(negative.cells.length, 0);

  // Degenerate-before cell: before volume 0, after would be nonzero -> not new.
  const degenerate = model(
    [0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 0],
    [block("Elements", 10, 4, [1, 2, 3, 4], [1])]
  );
  const degenerateAfter = model(
    [0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 1],
    [block("Elements", 10, 4, [1, 2, 3, 4], [1])]
  );
  const deg = check(degenerate, degenerateAfter);
  assert.equal(deg.volume, 0);

  // nodeCount mismatch returns the zero result immediately.
  const mismatch = { ...beforeModel, nodeCount: beforeModel.nodeCount - 1 };
  assert.deepStrictEqual(check(beforeModel, mismatch), {
    volume: 0,
    surface: 0,
    cells: [],
  });
});

test("cellInversion WASM matches TS for duplicate node ids, empty models and missing connectivity ids", opts, () => {
  const coords = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
  const before = model(
    coords,
    [block("Elements", 10, 4, [1, 2, 3, 2, 1, 2, 3, 4], [8, 9])],
    { nodeIds: [1, 2, 3, 2] }
  );
  const flippedCoords = Array.from(coords);
  for (let i = 0; i < flippedCoords.length; i += 3) {
    flippedCoords[i] = -flippedCoords[i];
  }
  const after = { ...before, coords: Float32Array.from(flippedCoords) };
  const got = check(before, after);
  // First cell uses node id 2 (last row, coords [0,1,0]) and is degenerate;
  // second cell uses node id 4 which is absent -> skipped.
  assert.equal(got.volume, 0);
  assert.equal(got.cells.length, 0);

  const empty = model([], []);
  assert.deepStrictEqual(check(empty, empty), { volume: 0, surface: 0, cells: [] });

  const shortConnectivity = model(coords, [
    block("Elements", 10, 4, [1, 2, 3], [1]),
    block("Conditions", 5, 3, [1, 2, 3, 4, 5, 6], [2, 3]),
  ]);
  const shortAfter = {
    ...shortConnectivity,
    coords: Float32Array.from(coords.map((v, i) => (i % 3 === 0 ? -v : v))),
  };
  check(shortConnectivity, shortAfter);
});
