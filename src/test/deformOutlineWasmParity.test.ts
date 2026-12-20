import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deformOutlineLines,
  deformOutlineLinesTs,
  type DeformOutlineOptions,
} from "../parser/render/deformOutlineHost";
import { prepareNodes, type Cell, type PreparedNodes } from "../parser/render/displayGeometry";
import { VtkCellType } from "../parser/geometryMap";
import type { MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmDeformOutline;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmDeformOutline not built",
};

function prepOf(nodeIds: number[], coords: number[], noLookup = false): PreparedNodes {
  const model = {
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(coords),
    blocks: [],
    subModelParts: [],
    fields: [],
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  } as unknown as MdpaModel;
  const prep = prepareNodes(model);
  return noLookup ? { index: prep.index, coords: prep.coords } : prep;
}

const cell = (cellType: number | undefined, ids: number[]): Cell => ({
  ...(cellType === undefined ? {} : { cellType }),
  nodeIds: Int32Array.from(ids),
});

function check(
  cells: readonly Cell[],
  prep: PreparedNodes,
  options: DeformOutlineOptions,
  label: string
): ReturnType<typeof deformOutlineLines> {
  const before = JSON.stringify(cells.map((c) => [c.cellType ?? null, Array.from(c.nodeIds)]));
  const got = deformOutlineLines(cells, prep, options);
  const want = deformOutlineLinesTs(cells, prep, options);
  assert.equal(got.segments, want.segments, `${label}: segments`);
  assert.equal(got.truncated, want.truncated, `${label}: truncated`);
  assert.equal(got.skippedCells, want.skippedCells, `${label}: skippedCells`);
  assert.equal(got.geometry.points, prep.coords, `${label}: points reference`);
  assert.equal(got.geometry.lines === undefined, want.geometry.lines === undefined, `${label}: lines presence`);
  if (want.geometry.lines) {
    assert.ok(got.geometry.lines instanceof Uint32Array, `${label}: lines type`);
    assert.deepEqual(Array.from(got.geometry.lines), Array.from(want.geometry.lines), `${label}: lines`);
  }
  assert.equal(
    JSON.stringify(cells.map((c) => [c.cellType ?? null, Array.from(c.nodeIds)])),
    before,
    `${label}: cells mutated`
  );
  return got;
}

test("deformOutline WASM matches TS for 2D strips, folds, triangles/quadratics, feature angles and caps", opts, () => {
  const prep = prepOf(
    [1, 2, 3, 4, 5, 6],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 2, 0, 0, 2, 1, 0]
  );
  const squares = [cell(VtkCellType.QUAD, [1, 2, 4, 3]), cell(VtkCellType.QUAD, [2, 5, 6, 4])];
  const strip = check(squares, prep, {}, "two squares strip");
  assert.equal(strip.segments, 7);
  assert.equal(strip.skippedCells, 0);
  check(squares, prep, { featureAngleDeg: 0 }, "feature 0");
  check(squares, prep, { featureAngleDeg: 30 }, "feature 30");
  check(squares, prep, { featureAngleDeg: 180 }, "feature 180");
  check(squares, prep, { featureAngleDeg: Number.NaN }, "feature NaN");
  check(squares, prep, { maxSegments: 0 }, "cap 0");
  check(squares, prep, { maxSegments: 3 }, "cap 3");
  check(squares, prep, { maxSegments: Number.POSITIVE_INFINITY }, "cap infinity");

  // Folded plate (90° crease) and flat coplanar sheet.
  const foldedPrep = prepOf(
    [1, 2, 3, 4, 5, 6],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1]
  );
  const folded = check(squares, foldedPrep, { featureAngleDeg: 30 }, "folded sheet");
  assert.equal(folded.segments, 7);

  // Triangles, quadratic corner cells, unknown/undefined/missing types.
  const quad8Prep = prepOf(
    [1, 2, 3, 4, 5, 6, 7, 8],
    [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.5, 0, 0, 1, 0.5, 0, 0.5, 1, 0, 0, 0.5, 0]
  );
  const q8 = check([cell(VtkCellType.QUADRATIC_QUAD, [1, 2, 3, 4, 5, 6, 7, 8])], quad8Prep, {}, "quadratic quad");
  assert.equal(q8.segments, 4);
  const odd = check(
    [
      cell(VtkCellType.QUAD, [1, 2, 4, 3]),
      cell(999, [1, 2]),
      cell(undefined, [1, 2]),
      cell(VtkCellType.TRIANGLE, [1, 2, 77]),
      cell(VtkCellType.LINE, [2, 4]),
    ],
    prep,
    {},
    "unknown and missing types"
  );
  assert.equal(odd.segments, 4);
  assert.equal(odd.skippedCells, 3);
  // Non-integer cellType exercises the TS fallback guard.
  check([cell(10.5 as number, [1, 2, 3])], prep, {}, "non-integer cell type fallback");
  check([], prep, {}, "empty cells");
});

test("deformOutline WASM matches TS for volume boundary/feature edges, tets, hexes and no-lookup prep", opts, () => {
  const tetPrep = prepOf([1, 2, 3, 4, 5], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 2, 2, 2]);
  const lone = check([cell(VtkCellType.TETRA, [1, 2, 3, 4])], tetPrep, {}, "lone tet");
  assert.equal(lone.segments, 6);
  const bi = check(
    [cell(VtkCellType.TETRA, [1, 2, 3, 4]), cell(VtkCellType.TETRA, [5, 4, 3, 2])],
    tetPrep,
    {},
    "two tets shared face"
  );
  assert.equal(bi.segments, 9);
  // Quadratic tetra maps to linear tetra for boundary/feature logic.
  check(
    [cell(VtkCellType.QUADRATIC_TETRA, [1, 2, 3, 4]), cell(VtkCellType.QUADRATIC_TETRA, [5, 4, 3, 2])],
    tetPrep,
    { featureAngleDeg: 30 },
    "quadratic tetra pair"
  );
  // Hex box: boundary edges survive; invalid volume corners count in both passes.
  const hexPrep = prepOf(
    [1, 2, 3, 4, 5, 6, 7, 8],
    [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]
  );
  const hex = check([cell(VtkCellType.HEXAHEDRON, [1, 2, 3, 4, 5, 6, 7, 8])], hexPrep, {}, "single hex");
  assert.equal(hex.segments, 12);
  const invalidVol = check(
    [
      cell(VtkCellType.HEXAHEDRON, [1, 2, 3]),
      cell(VtkCellType.TETRA, [1, 2, 3, 99]),
      cell(VtkCellType.QUAD, [1, 2, 3, 4]),
    ],
    hexPrep,
    {},
    "short and missing volume corners"
  );
  assert.ok(invalidVol.skippedCells >= 3);
  // No-lookup PreparedNodes uses the Map fallback path and matches TS.
  const noLookup = prepOf([1, 2, 3, 4, 5, 6], [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 2, 0, 0, 2, 1, 0], true);
  check([cell(VtkCellType.QUAD, [1, 2, 4, 3]), cell(VtkCellType.QUAD, [2, 5, 6, 4])], noLookup, {}, "no lookup prep");
  check([cell(VtkCellType.QUAD, [1, 2, 4, 3])], { index: new Map(), coords: new Float32Array(0) }, {}, "empty prep");
});

test("deformOutline WASM matches TS for curved grids, feature-edge thresholds and truncation", opts, () => {
  const nx = 31;
  const ny = 17;
  const coords: number[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      coords.push(i * 0.25, j * 0.3, 0.2 * Math.sin(i * 0.35) * Math.cos(j * 0.27));
    }
  }
  const prep = prepOf(Array.from({ length: nx * ny }, (_, i) => i + 1), coords);
  const cells: Cell[] = [];
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      cells.push(cell(VtkCellType.QUAD, [a + 1, a + 2, a + nx + 2, a + nx + 1]));
    }
  }
  const full = check(cells, prep, { maxSegments: 100000 }, "curved full grid");
  assert.equal(full.truncated, false);
  const capped = check(cells, prep, { maxSegments: 25 }, "curved capped grid");
  assert.equal(capped.truncated, true);
  assert.equal(capped.segments, 25);
  // Subset plus mutations of unknown/short cells.
  check(cells.slice(0, 80), prep, { featureAngleDeg: 5 }, "curved subset");
});
