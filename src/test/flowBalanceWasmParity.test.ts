import { test } from "node:test";
import assert from "node:assert/strict";
import {
  boundaryQuadrature,
  exteriorQuadrature,
  flowBalance,
} from "../parser/flowBalanceHost";
import {
  boundaryQuadratureTs,
  exteriorQuadratureTs,
  flowBalanceTs,
  type BoundaryQuadrature,
  type FlowBalance,
  type FlowBalanceSpec,
} from "../parser/flowBalance";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { flowDuct } from "./fixtures/shapes";
import type { EntityBlock, FieldData, MdpaModel, SubModelPart } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmFlowBalance;
const opts = { skip: available ? false : "mdpa-core WASM with WasmFlowBalance not built" };

function near(a: number, b: number, label: string, tol = 1e-9): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function compareQuadrature(got: BoundaryQuadrature, want: BoundaryQuadrature, label: string): void {
  assert.equal(got.dimension, want.dimension, `${label} dimension`);
  near(got.measure, want.measure, `${label} measure`);
  near(got.excludedMeasure, want.excludedMeasure, `${label} excludedMeasure`);
  assert.equal(got.incomplete, want.incomplete, `${label} incomplete`);
  assert.deepEqual(got.warnings, want.warnings, `${label} warnings`);
  assert.equal(got.samples.length, want.samples.length, `${label} sample count`);
  for (let i = 0; i < want.samples.length; i++) {
    const g = got.samples[i];
    const w = want.samples[i];
    assert.equal(g.conditionId, w.conditionId, `${label} sample ${i} conditionId`);
    assert.deepEqual(g.nodeIds, w.nodeIds, `${label} sample ${i} nodeIds`);
    assert.equal(g.shape.length, w.shape.length, `${label} sample ${i} shape length`);
    for (let k = 0; k < w.shape.length; k++) near(g.shape[k], w.shape[k], `${label} sample ${i} shape[${k}]`);
    for (let k = 0; k < 3; k++) {
      near(g.position[k], w.position[k], `${label} sample ${i} position[${k}]`);
      near(g.normal[k], w.normal[k], `${label} sample ${i} normal[${k}]`);
    }
    near(g.weight, w.weight, `${label} sample ${i} weight`);
  }
}

function compareFlow(got: FlowBalance, want: FlowBalance, label: string): void {
  assert.deepEqual(got, want, label);
}

function part(path: string, elements: number[], conditions: number[] = [], children: SubModelPart[] = []): SubModelPart {
  return {
    name: path.split("/").pop()!,
    path,
    nodeIds: new Int32Array(0),
    elementIds: Int32Array.from(elements),
    conditionIds: Int32Array.from(conditions),
    geometryIds: new Int32Array(0),
    constraintIds: new Int32Array(0),
    children,
  };
}

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number | undefined,
  stride: number,
  cells: number[][],
  baseId = 1
): EntityBlock {
  return {
    kind,
    name,
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count: cells.length,
    stride,
    entityIds: Int32Array.from({ length: cells.length }, (_, i) => baseId + i),
    connectivity: Int32Array.from(cells.flat()),
  };
}

const CUBE_POINTS: number[][] = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
];
const CUBE_FACES = [
  [1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5],
  [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8],
];

function cubeModel(): MdpaModel {
  const coords = Float32Array.from(CUBE_POINTS.flat());
  return {
    nodeCount: 8,
    nodeIds: Int32Array.from({ length: 8 }, (_, i) => i + 1),
    coords,
    blocks: [
      block("Elements", "Hexa8", 12, 8, [CUBE_FACES.flat().slice(0, 8).map((_, i) => i + 1)], 1),
      block("Conditions", "Quad4", 9, 4, CUBE_FACES, 10),
    ],
    subModelParts: [part("All", [1], [10, 11, 12, 13, 14, 15])],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

test("boundary quadrature WASM matches TS for orientations, revolve, higher-order and missing facets", opts, () => {
  const m = cubeModel();
  const modelPart = m.subModelParts[0];
  modelPart.conditionIds = Int32Array.of(10, 11, 14, 15);
  for (const orientation of [undefined, "winding", "outward"] as const) {
    const got = boundaryQuadrature(m, "All", orientation);
    const want = boundaryQuadratureTs(m, "All", orientation);
    compareQuadrature(got, want, `cube ${orientation}`);
  }
  // Missing / unsupported ids are counted and disclosed.
  m.subModelParts.push(part("Missing", [], [10, 99]));
  compareQuadrature(boundaryQuadrature(m, "Missing"), boundaryQuadratureTs(m, "Missing"), "missing");
  // Higher-order block: stride above corner count.
  const high = cubeModel();
  high.blocks[1] = block("Conditions", "HigherQuad", 23, 8, [[1, 2, 3, 416, 5, 4, 7, 8].map((v) => (v === 416 ? 8 : v))], 30);
  high.subModelParts[0].conditionIds = Int32Array.of(30);
  compareQuadrature(boundaryQuadrature(high, "All"), boundaryQuadratureTs(high, "All"), "higher-order");
  // 2D line boundary with winding/outward and both revolution axes.
  const lineModel: MdpaModel = {
    nodeCount: 4,
    nodeIds: Int32Array.of(1, 2, 3, 4),
    coords: Float32Array.of(0, 0, 0, 2, 0, 0, 2, 1, 0, 0, 1, 0),
    blocks: [
      block("Elements", "Quad", 9, 4, [[1, 2, 3, 4]], 1),
      block("Conditions", "Edge", 3, 2, [[1, 2], [2, 3], [4, 1]], 10),
    ],
    subModelParts: [part("Boundary", [1], [10, 11, 12])],
    meta: [], fields: [], diagnostics: [], is3D: false,
    bounds: { min: [0, 0, 0], max: [2, 1, 0] },
  };
  for (const axis of [undefined, "x", "y"] as const) {
    compareQuadrature(
      boundaryQuadrature(lineModel, "Boundary", axis ? "outward" : undefined, axis),
      boundaryQuadratureTs(lineModel, "Boundary", axis ? "outward" : undefined, axis),
      `line ${axis}`
    );
  }
  assert.throws(() => boundaryQuadrature(m, "Nope"), /No SubModelPart "Nope"/);
  // Line boundaries revolve; surface boundaries refuse revolution.
  assert.throws(() => boundaryQuadrature(m, "All", undefined, "x"), /Revolved boundaries need line/);
  assert.throws(() => boundaryQuadrature(m, "JustNodes"), /No SubModelPart/);
  const nodesOnly = cubeModel();
  nodesOnly.subModelParts.push(part("JustNodes", [], []));
  assert.throws(() => boundaryQuadrature(nodesOnly, "JustNodes"), /Choose a SubModelPart containing/);
});

test("exterior quadrature WASM matches TS on grids, regions, interfaces and polyhedra", opts, () => {
  const m = cubeModel();
  compareQuadrature(exteriorQuadrature(m), exteriorQuadratureTs(m), "cube");
  // 2x2x2 shared-vertex hex grid with a sub-region and interfaces.
  const n = 2;
  const pts: number[][] = [];
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pts.push([i, j, k]);
  const idx = (i: number, j: number, k: number) => i + j * (n + 1) + k * (n + 1) * (n + 1) + 1;
  const cells: number[][] = [];
  const cellIds: number[] = [];
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    cellIds.push(cells.length + 1);
    cells.push([
      idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
      idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
    ]);
  }
  const grid: MdpaModel = {
    nodeCount: pts.length,
    nodeIds: Int32Array.from({ length: pts.length }, (_, i) => i + 1),
    coords: Float32Array.from(pts.flat()),
    blocks: [block("Elements", "Hexa8", 12, 8, cells, 1)],
    subModelParts: [part("Half", cellIds.slice(0, 4)), part("Corner", [cellIds[0]])],
    meta: [], fields: [], diagnostics: [], is3D: true,
    bounds: { min: [0, 0, 0], max: [2, 2, 2] },
  };
  compareQuadrature(exteriorQuadrature(grid), exteriorQuadratureTs(grid), "grid all");
  compareQuadrature(exteriorQuadrature(grid, "Half"), exteriorQuadratureTs(grid, "Half"), "grid half");
  compareQuadrature(exteriorQuadrature(grid, "Corner"), exteriorQuadratureTs(grid, "Corner"), "grid corner");
  compareQuadrature(exteriorQuadrature(grid, "Half", { interface: "region" }), exteriorQuadratureTs(grid, "Half", { interface: "region" }), "grid region interface");
  compareQuadrature(exteriorQuadrature(grid, "Half", { interface: "exclude" }), exteriorQuadratureTs(grid, "Half", { interface: "exclude" }), "grid exclude interface");
  // 2D surface element region.
  const lineModel: MdpaModel = {
    nodeCount: 4,
    nodeIds: Int32Array.of(1, 2, 3, 4),
    coords: Float32Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0),
    blocks: [block("Elements", "Quad", 9, 4, [[1, 2, 3, 4]], 7)],
    subModelParts: [part("Plate", [7])],
    meta: [], fields: [], diagnostics: [], is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  };
  compareQuadrature(exteriorQuadrature(lineModel), exteriorQuadratureTs(lineModel), "2d exterior");
  compareQuadrature(exteriorQuadrature(lineModel, "Plate"), exteriorQuadratureTs(lineModel, "Plate"), "2d plate");
  // Native polyhedron side channel: six child tetrahedra excluded, native faces used.
  const poly: MdpaModel = {
    nodeCount: 8,
    nodeIds: Int32Array.from({ length: 8 }, (_, i) => i + 1),
    coords: Float32Array.from(CUBE_POINTS.flat()),
    blocks: [block("Elements", "Tet4", 10, 4, Array.from({ length: 6 }, () => [1, 2, 3, 4]), 100)],
    subModelParts: [part("PolyRegion", [100, 101]), part("PolyPartial", [100])],
    meta: [], fields: [], diagnostics: [], is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    polyhedra: {
      count: 1,
      nodes: Int32Array.from(CUBE_FACES.flat()),
      faceOffsets: Int32Array.from({ length: 7 }, (_, i) => i * 4),
      cellOffsets: Int32Array.of(0, 6),
      childOffsets: Int32Array.of(0, 6),
      childIds: Int32Array.of(100, 101, 102, 103, 104, 105),
      apexNodeIds: new Int32Array(0),
    },
  };
  compareQuadrature(exteriorQuadrature(poly), exteriorQuadratureTs(poly), "poly all");
  compareQuadrature(exteriorQuadrature(poly, "PolyRegion"), exteriorQuadratureTs(poly, "PolyRegion"), "poly region");
  compareQuadrature(exteriorQuadrature(poly, "PolyPartial"), exteriorQuadratureTs(poly, "PolyPartial"), "poly partial");
  compareQuadrature(exteriorQuadrature(poly, "PolyPartial", { interface: "region" }), exteriorQuadratureTs(poly, "PolyPartial", { interface: "region" }), "poly region interface");
  assert.throws(() => exteriorQuadrature(grid, "Nope"), /No SubModelPart "Nope"/);
  const emptyRegion = { ...grid, subModelParts: [part("Empty", [])] };
  assert.throws(() => exteriorQuadrature(emptyRegion, "Empty"), /region has no volume Elements/);
});

test("flow balance WASM matches TS for flux, pressure, winding, density, gaps and pressure conversion", opts, () => {
  const two = [{ name: "in", part: "Inlet" }, { name: "out", part: "Outlet" }];
  const base = flowDuct({ velocity: (x) => [1 + x, 0.2, 0], pressure: (x) => 100 - 5 * x });
  const specs: { spec: FlowBalanceSpec; label: string }[] = [
    { spec: { sections: two }, label: "basic" },
    { spec: { sections: two, orientation: "winding" }, label: "winding" },
    { spec: { sections: [{ name: "mid", part: "Mid" }] }, label: "internal" },
    { spec: { sections: [{ name: "mid", part: "Mid" }], orientation: "winding" }, label: "mid winding" },
    { spec: { sections: two, density: 998, pressureDrop: { from: "in", to: "out" } }, label: "density drop" },
    { spec: { sections: [{ name: "a", part: "Inlet" }, { name: "b", part: "Inlet" }] }, label: "overlap" },
    { spec: { sections: two, pressureDrop: { from: "in", to: "nope" } }, label: "bad drop" },
    { spec: { sections: two, velocity: null }, label: "no velocity" },
    { spec: { sections: two, pressure: null, pressureDrop: { from: "in", to: "out" } }, label: "no pressure" },
  ];
  for (const c of specs) {
    compareFlow(flowBalance(base, c.spec), flowBalanceTs(base, c.spec), c.label);
  }
  const gap = flowDuct({ velocity: () => [1, 0, 0], dropVelocity: [1] });
  compareFlow(flowBalance(gap, { sections: two }), flowBalanceTs(gap, { sections: two }), "gap");
  const missingDefault = flowDuct({ pressure: () => 1 });
  compareFlow(flowBalance(missingDefault, { sections: two }), flowBalanceTs(missingDefault, { sections: two }), "missing default velocity");
  // Explicit missing fields throw, as does a density/shape error.
  for (const bad of [
    { sections: two, velocity: "U" },
    { sections: two, density: 0 },
    { sections: two, pressureDensity: -1 },
    { sections: [], },
    { sections: [{ name: "a", part: "Inlet" }, { name: "a", part: "Outlet" }] },
    { sections: [{ part: "Nope" }] },
  ] as FlowBalanceSpec[]) {
    assert.throws(() => flowBalance(base, bad));
    assert.throws(() => flowBalanceTs(base, bad));
  }
  // Kinematic and physical pressure dimensions drive pressureDensity conversion.
  for (const exponents of [[1, -1, -2, 0, 0, 0, 0], [0, 2, -2, 0, 0, 0, 0], [1, 3, 0, 0, 0, 0, 0], undefined]) {
    const m = flowDuct({ velocity: () => [1, 0, 0], pressure: (x) => 2 - x });
    const p = m.fields.find((f) => f.variable === "PRESSURE")!;
    if (exponents) p.dimensions = { exponents };
    else delete p.dimensions;
    const spec: FlowBalanceSpec = { sections: two, pressureDensity: 1.2, pressureReference: "gauge", pressureDrop: { from: "in", to: "out" } };
    compareFlow(flowBalance(m, spec), flowBalanceTs(m, spec), `conversion ${exponents?.join(",") ?? "none"}`);
  }
});

test("flow balance WASM matches TS for 2D revolved pipe, non-manifold facets and higher-order warnings", opts, () => {
  const cyl = flowDuct({ velocity: () => [1, 0, 0] });
  // 2D planar r-z rectangle with line Conditions on the r=2 outer edge.
  const m2: MdpaModel = {
    nodeCount: 4,
    nodeIds: Int32Array.of(1, 2, 3, 4),
    coords: Float32Array.of(0, 0, 0, 2, 0, 0, 2, 1, 0, 0, 1, 0),
    blocks: [
      block("Elements", "Quad", 9, 4, [[1, 2, 3, 4]], 1),
      block("Conditions", "Line", 3, 2, [[2, 3], [1, 2]], 10),
    ],
    subModelParts: [part("Wall", [1], [10]), part("Axis", [1], [11])],
    meta: [],
    fields: [
      { kind: "Nodal", variable: "VELOCITY", components: 3, ids: Int32Array.of(1, 2, 3, 4), values: Float64Array.of(0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0) },
      { kind: "Nodal", variable: "PRESSURE", components: 1, ids: Int32Array.of(1, 2, 3, 4), values: Float64Array.of(5, 4, 3, 2) },
    ],
    diagnostics: [], is3D: false, bounds: { min: [0, 0, 0], max: [2, 1, 0] },
  };
  for (const axis of ["x", "y"] as const) {
    const spec: FlowBalanceSpec = { sections: [{ name: "w", part: "Wall" }, { name: "a", part: "Axis" }], revolveAbout: axis, pressureDrop: { from: "w", to: "a" } };
    compareFlow(flowBalance(m2, spec), flowBalanceTs(m2, spec), `2d revolve ${axis}`);
  }
  // Non-manifold face shared by three volume elements (two extra cells reuse the same face).
  const cube = cubeModel();
  cube.blocks[0].count = 3;
  cube.blocks[0].entityIds = Int32Array.of(1, 2, 3);
  cube.blocks[0].connectivity = Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8]);
  cube.subModelParts = [part("All", [1, 2, 3], [10, 11, 12, 13, 14, 15])];
  cube.fields = [
    { kind: "Nodal", variable: "VELOCITY", components: 3, ids: cube.nodeIds, values: Float64Array.from({ length: 24 }, (_, i) => (i % 3 === 0 ? 1 : 0)) },
  ];
  compareFlow(
    flowBalance(cube, { sections: [{ name: "all", part: "All" }] }),
    flowBalanceTs(cube, { sections: [{ name: "all", part: "All" }] }),
    "non-manifold"
  );
  // Higher-order condition block: linear skeleton warning appears after section warnings.
  const hi = flowDuct({ velocity: () => [1, 0, 0] });
  hi.blocks.push(block("Conditions", "Higher", 23, 8, [[1, 2, 3, 4, 1, 2, 3, 4]], 99));
  hi.subModelParts.push(part("High", [], [99]));
  compareFlow(
    flowBalance(hi, { sections: [{ name: "high", part: "High" }] }),
    flowBalanceTs(hi, { sections: [{ name: "high", part: "High" }] }),
    "higher order"
  );
  // 3D revolve refusal and 2D field shape exclusions.
  assert.throws(() => flowBalance(cyl, { sections: [{ part: "Inlet" }], revolveAbout: "y" }), /volume Elements|planar/);
  void (0 as unknown as FieldData);
});
