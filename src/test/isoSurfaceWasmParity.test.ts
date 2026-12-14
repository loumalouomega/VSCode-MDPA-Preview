import { test } from "node:test";
import assert from "node:assert/strict";
import { computeIsoSurfaceTs } from "../parser/isoSurface";
import { isoKernel } from "../parser/geomKernels";
import { loadMdpaWasm, isMdpaWasmAvailable } from "../parser/mdpaWasm";
import { FieldData, MdpaModel } from "../parser/types";
import { VtkCellType } from "../parser/geometryMap";

// Exact parity between the Rust isosurface extractor (roadmap item 87,
// isoSurface phase) and the TS oracle: same points (bit-identical f32),
// same triangle/line index order, across linear, symmetric-centre,
// quadratic-virtual and surface-only decompositions.
function buildModel(
  nodes: [number, number, number, number][],
  vtkCellType: number,
  connectivity: number[][],
  field: FieldData
): MdpaModel {
  const nodeIds = new Int32Array(nodes.map((n) => n[0]));
  const coords = new Float32Array(nodes.length * 3);
  for (let i = 0; i < nodes.length; i++) {
    coords[i * 3] = nodes[i][1];
    coords[i * 3 + 1] = nodes[i][2];
    coords[i * 3 + 2] = nodes[i][3];
  }
  const stride = connectivity[0].length;
  const flat: number[] = [];
  const entityIds: number[] = [];
  connectivity.forEach((c, i) => {
    entityIds.push(i + 1);
    flat.push(...c);
  });
  return {
    nodeCount: nodes.length,
    nodeIds,
    coords,
    blocks: [
      {
        kind: "Elements",
        name: "E",
        vtkCellType,
        count: connectivity.length,
        stride,
        entityIds: new Int32Array(entityIds),
        propertyIds: new Int32Array(connectivity.length),
        connectivity: new Int32Array(flat),
      },
    ],
    subModelParts: [],
    meta: [],
    fields: [field],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  } as unknown as MdpaModel;
}

function rampField(nodes: [number, number, number, number][], skip?: Set<number>): FieldData {
  const ids: number[] = [];
  const values: number[] = [];
  for (const n of nodes) {
    if (skip?.has(n[0])) continue;
    ids.push(n[0]);
    values.push(n[1] + 0.3 * n[2] - 0.1 * n[3]);
  }
  return {
    kind: "Nodal",
    variable: "F",
    components: 1,
    ids: new Int32Array(ids),
    values: new Float64Array(values),
  };
}

type N = [number, number, number, number];
const CUBE: N[] = [
  [1, 0, 0, 0], [2, 1, 0, 0], [3, 1, 1, 0], [4, 0, 1, 0],
  [5, 0, 0, 1], [6, 1, 0, 1], [7, 1, 1, 1], [8, 0, 1, 1],
];

test("WASM isosurface extractor is exactly identical to the TS oracle", { skip: !isMdpaWasmAvailable() }, () => {
  const Ctor = loadMdpaWasm()?.WasmIsoExtractor;
  assert.ok(Ctor, "WasmIsoExtractor built");
  const kernel = isoKernel(Ctor);

  const cases: { m: MdpaModel; iso: number }[] = [];

  // Single tet.
  {
    const nodes: N[] = [[1, 0, 0, 0], [2, 1, 0, 0], [3, 0, 1, 0], [4, 0, 0, 1]];
    cases.push({ m: buildModel(nodes, VtkCellType.TETRA, [[1, 2, 3, 4]], rampField(nodes)), iso: 0.2 });
  }
  // Linear hex (symmetric about-centres decomposition with virtuals).
  cases.push({ m: buildModel(CUBE, VtkCellType.HEXAHEDRON, [[1, 2, 3, 4, 5, 6, 7, 8]], rampField(CUBE)), iso: 0.65 });
  // Linear wedge (symmetric too).
  {
    const nodes: N[] = CUBE.slice(0, 6);
    cases.push({ m: buildModel(nodes, VtkCellType.WEDGE, [[1, 2, 3, 4, 5, 6]], rampField(nodes)), iso: 0.4 });
  }
  // Surface quad -> iso-lines.
  {
    const nodes: N[] = [[1, 0, 0, 0], [2, 1, 0, 0], [3, 1, 1, 0], [4, 0, 1, 0]];
    cases.push({ m: buildModel(nodes, VtkCellType.QUAD, [[1, 2, 3, 4]], rampField(nodes)), iso: 0.7 });
  }
  // Quadratic quad8 (face-centre virtual point).
  {
    const nodes: N[] = [
      ...CUBE.slice(0, 4),
      [5, 0.5, 0, 0], [6, 1, 0.5, 0], [7, 0.5, 1, 0], [8, 0, 0.5, 0],
    ];
    cases.push({ m: buildModel(nodes, VtkCellType.QUADRATIC_QUAD, [[1, 2, 3, 4, 5, 6, 7, 8]], rampField(nodes)), iso: 0.55 });
  }
  // Quadratic tet10 (subdivided, no virtuals).
  {
    const nodes: N[] = [
      [1, 0, 0, 0], [2, 1, 0, 0], [3, 0, 1, 0], [4, 0, 0, 1],
      [5, 0.5, 0, 0], [6, 0.5, 0.5, 0], [7, 0, 0.5, 0],
      [8, 0, 0, 0.5], [9, 0.5, 0, 0.5], [10, 0, 0.5, 0.5],
    ];
    cases.push({ m: buildModel(nodes, VtkCellType.QUADRATIC_TETRA, [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], rampField(nodes)), iso: 0.35 });
  }
  // Quadratic hex20 (face + body centre virtuals).
  {
    const edges: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    const nodes: N[] = [...CUBE];
    edges.forEach(([a, b], i) => {
      const A = CUBE[a];
      const B = CUBE[b];
      nodes.push([9 + i, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2, (A[3] + B[3]) / 2]);
    });
    cases.push({
      m: buildModel(nodes, VtkCellType.QUADRATIC_HEXAHEDRON, [nodes.map((n) => n[0])], rampField(nodes)),
      iso: 0.6,
    });
  }
  // Quadratic pyramid13 (base-centre virtual).
  {
    const nodes: N[] = [
      [1, 0, 0, 0], [2, 1, 0, 0], [3, 1, 1, 0], [4, 0, 1, 0], [5, 0.5, 0.5, 1],
      [6, 0.5, 0, 0], [7, 1, 0.5, 0], [8, 0.5, 1, 0], [9, 0, 0.5, 0],
      [10, 0.25, 0.25, 0.5], [11, 0.75, 0.25, 0.5], [12, 0.75, 0.75, 0.5], [13, 0.25, 0.75, 0.5],
    ];
    cases.push({ m: buildModel(nodes, VtkCellType.QUADRATIC_PYRAMID, [nodes.map((n) => n[0])], rampField(nodes)), iso: 0.5 });
  }
  // Missing scalar at two hex corners (cells skipped, no crash).
  cases.push({ m: buildModel(CUBE, VtkCellType.HEXAHEDRON, [[1, 2, 3, 4, 5, 6, 7, 8]], rampField(CUBE, new Set([2, 7]))), iso: 0.65 });
  // Vector field (magnitude reduction) on a tet.
  {
    const nodes: N[] = [[1, 0, 0, 0], [2, 1, 0, 0], [3, 0, 1, 0], [4, 0, 0, 1]];
    const field: FieldData = {
      kind: "Nodal", variable: "V", components: 3,
      ids: Int32Array.from([1, 2, 3, 4]),
      values: Float64Array.from([0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 4]),
    };
    cases.push({ m: buildModel(nodes, VtkCellType.TETRA, [[1, 2, 3, 4]], field), iso: 2.5 });
  }

  for (const { m, iso } of cases) {
    const expected = computeIsoSurfaceTs(m, m.fields[0], iso);
    const actual = kernel.contour(m, m.fields[0], iso);
    assert.equal(actual.is2D, expected.is2D);
    assert.deepEqual([...actual.points], [...expected.points]);
    assert.deepEqual([...actual.triangles], [...expected.triangles]);
    assert.deepEqual([...actual.lines], [...expected.lines]);
  }
});
