import { test } from "node:test";
import assert from "node:assert/strict";
import { decomposePolyhedronBlock } from "../parser/polyhedronDecomposeHost";
import {
  decomposePolyhedronBlockTs,
  type RaggedPolyhedronBlock,
} from "../parser/polyhedronDecompose";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmPolyhedronDecompose;
const opts = { skip: available ? false : "mdpa-core WASM with WasmPolyhedronDecompose not built" };

function block(cells: number[][][], type = "polyhedron"): RaggedPolyhedronBlock {
  const data: number[] = [];
  const faceOffsets: number[] = [0];
  const cellOffsets: number[] = [0];
  for (const faces of cells) {
    for (const f of faces) {
      data.push(...f);
      faceOffsets.push(data.length);
    }
    cellOffsets.push(faceOffsets.length - 1);
  }
  return {
    type,
    data: Int32Array.from(data),
    faceOffsets: Int32Array.from(faceOffsets),
    cellOffsets: Int32Array.from(cellOffsets),
  };
}

const CUBE_FACES = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];

const CUBE_POINTS = new Float64Array([
  0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
  0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
]);

function check(
  b: RaggedPolyhedronBlock,
  points: Float64Array,
  dim: number,
  firstNewIndex: number,
  label: string
): void {
  const got = decomposePolyhedronBlock(b, points, dim, firstNewIndex);
  const want = decomposePolyhedronBlockTs(b, points, dim, firstNewIndex);
  assert.deepEqual(got, want, label);
  assert.ok(Array.isArray(got.addedPoints), `${label}: addedPoints is a plain array`);
  assert.ok(got.addedParents.every((p) => Array.isArray(p)), `${label}: addedParents rows`);
}

test("polyhedron WASM matches TS on cubes, flipped winding, warped faces and shared faces", opts, () => {
  check(block([CUBE_FACES]), CUBE_POINTS, 3, 8, "cube");
  const inverted = CUBE_FACES.map((f) => [...f].reverse());
  check(block([inverted]), CUBE_POINTS, 3, 8, "inverted");
  const warped = new Float64Array([
    0, 0, 0, 1, 0, 0, 1, 1, 0.5, 0, 1, 0,
    0, 0, 2, 1, 0, 2, 1, 1, 2, 0, 1, 2,
  ]);
  check(block([CUBE_FACES]), warped, 3, 8, "warped");
  const stacked = new Float64Array([
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
    0, 0, 2, 1, 0, 2, 1, 1, 2, 0, 1, 2,
  ]);
  const upper = [
    [4, 7, 6, 5],
    [8, 9, 10, 11],
    [4, 5, 9, 8],
    [5, 6, 10, 9],
    [6, 7, 11, 10],
    [7, 4, 8, 11],
  ];
  check(block([CUBE_FACES, upper]), stacked, 3, 12, "stacked");
});

test("polyhedron WASM matches TS on tetrahedra, skipped rows, degenerate faces and 2D points", opts, () => {
  const tetFaces = [
    [0, 2, 1],
    [0, 1, 3],
    [1, 2, 3],
    [2, 0, 3],
  ];
  const pts = new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  check(block([tetFaces]), pts, 3, 4, "tet");
  check(block([]), CUBE_POINTS, 3, 8, "empty");
  check(block([[[0, 1, 2]]]), CUBE_POINTS, 3, 8, "single triangle");
  // Row with a degenerate 2-node face, row with no faces, and a valid cube.
  check(
    block([[[0, 1], ...CUBE_FACES], [], CUBE_FACES]),
    CUBE_POINTS,
    3,
    8,
    "degenerate rows"
  );
  // 2D coordinates with dim = 2 (z is always 0; decomposition collapses flat).
  const flatPoints = new Float64Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    2, 0, 3, 0, 3, 1, 2, 1,
  ]);
  check(block([CUBE_FACES]), flatPoints, 2, 8, "dim2");
  // A pentagonal prism face fan: n-gon face with 5 nodes.
  const pent = [0, 1, 2, 3, 4];
  const pentPts = new Float64Array(10 * 3);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    pentPts.set([Math.cos(a), Math.sin(a), 0], i * 3);
    pentPts.set([Math.cos(a), Math.sin(a), 2], (i + 5) * 3);
  }
  const pentFaces = [
    pent.slice().reverse(),
    pent.map((i) => i + 5),
    ...pent.map((i, k) => [i, pent[(k + 1) % 5], pent[(k + 1) % 5] + 5, i + 5]),
  ];
  check(block([pentFaces]), pentPts, 3, 10, "pentagonal prism");
});

test("polyhedron WASM matches TS on a multi-cube grid with shared face apexes", opts, () => {
  const n = 4;
  const np = (n + 1) ** 3;
  const idx = (i: number, j: number, k: number) => i + j * (n + 1) + k * (n + 1) * (n + 1);
  const points = new Float64Array(np * 3);
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    points.set([i * 1.1 + (k % 2) * 0.01, j, k * 0.9], idx(i, j, k) * 3);
  }
  const cells: number[][][] = [];
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = [
      idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
      idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
    ];
    // Alternate winding on odd cells to exercise orientation correction.
    const f = [
      [v[0], v[3], v[2], v[1]],
      [v[4], v[5], v[6], v[7]],
      [v[0], v[1], v[5], v[4]],
      [v[1], v[2], v[6], v[5]],
      [v[2], v[3], v[7], v[6]],
      [v[3], v[0], v[4], v[7]],
    ];
    cells.push((i + j + k) % 2 ? f.map((face) => face.slice().reverse()) : f);
  }
  const b = block(cells);
  const got = decomposePolyhedronBlock(b, points, 3, np);
  const want = decomposePolyhedronBlockTs(b, points, 3, np);
  assert.deepEqual(got, want);
  assert.equal(got.tetRow.length, cells.length * 24);
  assert.equal(got.skippedRows, 0);
});
