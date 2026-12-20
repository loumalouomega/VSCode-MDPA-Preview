import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateStressErrorModel } from "../parser/stressErrorHost";
import {
  estimateStressErrorModelTs,
  type StressErrorParams,
  type StressErrorResult,
} from "../parser/stressError";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import type { MdpaModel, SubModelPart } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmStressError;
const opts = { skip: available ? false : "mdpa-core WASM with WasmStressError not built" };

function near(a: number, b: number, label: string, tol = 1e-11): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function compareResults(got: StressErrorResult, want: StressErrorResult, label: string): void {
  assert.equal(got.output, want.output, `${label} output`);
  assert.equal(got.numEvaluated, want.numEvaluated, `${label} numEvaluated`);
  assert.equal(got.numSkipped, want.numSkipped, `${label} numSkipped`);
  assert.deepEqual(got.flaggedCornerCells, want.flaggedCornerCells, `${label} flagged`);
  assert.equal(got.advice, want.advice, `${label} advice`);
  assert.equal(got.summary, want.summary, `${label} summary`);
  near(got.relativeErrorPercent, want.relativeErrorPercent, `${label} relativeErrorPercent`, 1e-10);
  near(got.energyError, want.energyError, `${label} energyError`, 1e-10);
  near(got.strainEnergyNorm, want.strainEnergyNorm, `${label} strainEnergyNorm`, 1e-10);
  assert.equal(got.model.fields.length, want.model.fields.length, `${label} field count`);
  for (let f = 0; f < want.model.fields.length; f++) {
    const g = got.model.fields[f];
    const w = want.model.fields[f];
    assert.equal(g.kind, w.kind, `${label} field ${f} kind`);
    assert.equal(g.variable, w.variable, `${label} field ${f} variable`);
    assert.equal(g.components, w.components, `${label} field ${f} components`);
    assert.equal(g.numericType, w.numericType, `${label} field ${f} numericType`);
    assert.equal(g.provenance, w.provenance, `${label} field ${f} provenance`);
    assert.deepEqual(g.ids, w.ids, `${label} field ${f} ids`);
    assert.equal(g.values.length, w.values.length, `${label} field ${f} length`);
    for (let i = 0; i < w.values.length; i++) {
      near(g.values[i], w.values[i], `${label} field ${w.variable}[${i}]`, 1e-9);
    }
  }
  assert.deepEqual(got.model.diagnostics, want.model.diagnostics, `${label} diagnostics`);
}

function check(model: MdpaModel, params: StressErrorParams, label: string): void {
  compareResults(estimateStressErrorModel(model, params), estimateStressErrorModelTs(model, params), label);
}

function part(name: string, elements: number[], children: SubModelPart[] = []): SubModelPart {
  return {
    name,
    path: name,
    nodeIds: new Int32Array(0),
    elementIds: Int32Array.from(elements),
    conditionIds: new Int32Array(0),
    geometryIds: new Int32Array(0),
    constraintIds: new Int32Array(0),
    children,
  };
}

function withDisp(
  model: MdpaModel,
  values: (coords: Float32Array, i: number) => number[],
  components = 3
): MdpaModel {
  const vals = new Float64Array(model.nodeCount * components);
  for (let i = 0; i < model.nodeCount; i++) {
    vals.set(values(model.coords, i).slice(0, components), i * components);
  }
  model.fields.push({
    kind: "Nodal",
    variable: "DISPLACEMENT",
    components,
    ids: new Int32Array(model.nodeIds),
    values: vals,
  });
  return model;
}

/** Triangulated 2D grid; each node carries a displacement from `disp`. */
function triGrid(
  nx: number,
  ny: number,
  disp: (x: number, y: number) => [number, number],
  name = "Element2D3N"
): MdpaModel {
  const np = (nx + 1) * (ny + 1);
  const idx = (ix: number, iy: number) => ix + iy * (nx + 1);
  const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
  const coords = new Float32Array(np * 3);
  const dispVals = new Float64Array(np * 3);
  for (let iy = 0; iy <= ny; iy++) for (let ix = 0; ix <= nx; ix++) {
    const p = idx(ix, iy);
    const x = ix / nx;
    const y = iy / ny;
    coords.set([x, y, 0], p * 3);
    const [ux, uy] = disp(x, y);
    dispVals.set([ux, uy, 0], p * 3);
  }
  const nc = nx * ny * 2;
  const entityIds = new Int32Array(nc);
  const propertyIds = new Int32Array(nc);
  const connectivity = new Int32Array(nc * 3);
  let c = 0;
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const n00 = idx(ix, iy) + 1;
    const n10 = idx(ix + 1, iy) + 1;
    const n11 = idx(ix + 1, iy + 1) + 1;
    const n01 = idx(ix, iy + 1) + 1;
    entityIds[c] = c + 1; propertyIds[c] = 1;
    connectivity.set([n00, n10, n11], c * 3); c++;
    entityIds[c] = c + 1; propertyIds[c] = 1;
    connectivity.set([n00, n11, n01], c * 3); c++;
  }
  return {
    nodeCount: np,
    nodeIds,
    coords,
    blocks: [{
      kind: "Elements", name, vtkCellType: 5, count: nc, stride: 3,
      entityIds, propertyIds, connectivity,
    }],
    subModelParts: [],
    meta: [],
    fields: [{
      kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: nodeIds, values: dispVals,
    }],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
    properties: [{
      id: 1,
      variables: {
        YOUNG_MODULUS: { kind: "number", value: 210e9 },
        POISSON_RATIO: { kind: "number", value: 0.3 },
      },
      tables: [],
    }],
  };
}

test("stress error WASM matches TS on triangle patches, materials, groups and options", opts, () => {
  const m = triGrid(4, 3, (x, y) => [1e-3 * x, -3e-4 * y]);
  check(m, { variable: "DISPLACEMENT" }, "default");
  // Nested and overlapping parts: children win, later assignments keep first.
  m.subModelParts = [
    part("Body", [...Array(24).keys()].map((i) => i + 1), [
      part("Body/Left", [...Array(8).keys()].map((i) => i + 1)),
      part("Body/Dup", [...Array(8).keys()].map((i) => i + 1)),
    ]),
    part("Overlap", [...Array(12).keys()].map((i) => i + 5)),
    part("Body/Left", [9, 10, 11, 12]), // duplicate path: same recovery group
  ];
  check(m, { variable: "DISPLACEMENT", planeStrain: true, output: "  MY_ERR  " }, "groups");
  check(m, { variable: "DISPLACEMENT", output: "STRESS_ERROR", cornerShareThreshold: 0 }, "threshold zero");
  // Existing output field is replaced; other fields ride along.
  m.fields.push({
    kind: "Elemental", variable: "MY_ERR", components: 2,
    ids: Int32Array.of(1), values: Float64Array.of(7, 8),
  });
  check(m, { variable: "DISPLACEMENT", output: "MY_ERR" }, "replace field");
  check(m, { variable: "DISPLACEMENT", materials: { "1": { youngModulus: 1000, poissonRatio: 0.25 } } }, "override material");
});

test("stress error WASM matches TS across quad, tet, hex and quadratic cell families", opts, () => {
  // 2D quad with 4 nodes + planar 2D detections, plus a 4-node 3D tet ambiguity.
  const quadModel: MdpaModel = {
    nodeCount: 4,
    nodeIds: Int32Array.of(1, 2, 3, 4),
    coords: Float32Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0),
    blocks: [{
      kind: "Elements", name: "Element2D4N", vtkCellType: 9, count: 1, stride: 4,
      entityIds: Int32Array.of(1), propertyIds: Int32Array.of(1),
      connectivity: Int32Array.of(1, 2, 3, 4),
    }],
    subModelParts: [],
    fields: [{
      kind: "Nodal", variable: "DISPLACEMENT", components: 2,
      ids: Int32Array.of(1, 2, 3, 4),
      values: Float64Array.of(0, 0, 1e-3, 0, 1e-3, 2e-3, 0, 2e-3),
    }],
    meta: [], diagnostics: [], is3D: false, bounds: { min: [0, 0, 0], max: [1, 1, 0] },
    properties: [{ id: 1, variables: { YOUNG_MODULUS: { kind: "number", value: 1000 }, POISSON_RATIO: { kind: "number", value: 0.3 } }, tables: [] }],
  };
  check(quadModel, { variable: "DISPLACEMENT" }, "quad2d");
  check(quadModel, { variable: "DISPLACEMENT", planeStrain: true }, "quad2d strain");

  // Tet, named and ambiguous; hex named Hexa; hex with 20/27 stride; quadratic tet.
  const coords = new Float32Array([
    0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1,
  ]);
  const nodeIds = Int32Array.of(1, 2, 3, 4);
  const vals = Float64Array.of(0, 0, 0, 1e-3, 0, 0, 0, 1e-3, 0, 0, 0, 1e-3);
  const base = (): MdpaModel => ({
    nodeCount: 4,
    nodeIds,
    coords,
    blocks: [{
      kind: "Elements", name: "Tetra4", vtkCellType: 10, count: 1, stride: 4,
      entityIds: Int32Array.of(1), propertyIds: Int32Array.of(1),
      connectivity: Int32Array.of(1, 2, 3, 4),
    }],
    subModelParts: [],
    fields: [{ kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: nodeIds, values: vals }],
    meta: [], diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    properties: [{ id: 1, variables: { YOUNG_MODULUS: { kind: "number", value: 1000 }, POISSON_RATIO: { kind: "number", value: 0.25 } }, tables: [] }],
  });
  check(base(), { variable: "DISPLACEMENT" }, "tet4");
  const ambiguous = base();
  ambiguous.blocks[0].name = "Element3D4N";
  check(ambiguous, { variable: "DISPLACEMENT" }, "ambig tet");

  // Hex8 with a matching name, built from 8 distinct points.
  const hex = base();
  hex.nodeCount = 8;
  hex.nodeIds = Int32Array.from({ length: 8 }, (_, i) => i + 1);
  hex.coords = Float32Array.from([
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
  ]);
  hex.fields = [{
    kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: hex.nodeIds,
    values: Float64Array.from({ length: 24 }, (_, i) => (i % 3) * 2e-4 + i * 1e-5),
  }];
  hex.blocks = [{
    kind: "Elements", name: "Hexa8", vtkCellType: 12, count: 1, stride: 8,
    entityIds: Int32Array.of(1), propertyIds: Int32Array.of(1),
    connectivity: Int32Array.of(1, 2, 3, 4, 5, 6, 7, 8),
  }];
  check(hex, { variable: "DISPLACEMENT" }, "hex8");
  const hexWrongName = { ...hex, blocks: [{ ...hex.blocks[0], name: "Element3D8N" }] };
  check(hexWrongName, { variable: "DISPLACEMENT" }, "hex skipped by name");

  // Stride-20 hex (quadratic): only corner ids enter the strain, all nids enter recovery.
  const hex20 = base();
  const n20 = 20;
  hex20.nodeCount = n20;
  hex20.nodeIds = Int32Array.from({ length: n20 }, (_, i) => i + 1);
  hex20.coords = new Float32Array(n20 * 3);
  for (let i = 0; i < 8; i++) {
    hex20.coords.set([(i & 1), (i >> 1) & 1, (i >> 2) & 1], i * 3);
  }
  for (let i = 8; i < n20; i++) hex20.coords.set([0.5, 0.5 + i * 0.01, 0.5], i * 3);
  hex20.fields = [{
    kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: hex20.nodeIds,
    values: Float64Array.from({ length: n20 * 3 }, (_, i) => (i % 3 + 1) * 1e-4),
  }];
  hex20.blocks = [{
    kind: "Elements", name: "QuadHex20", vtkCellType: 25, count: 1, stride: 20,
    entityIds: Int32Array.of(1), propertyIds: Int32Array.of(1),
    connectivity: Int32Array.from({ length: n20 }, (_, i) => i + 1),
  }];
  check(hex20, { variable: "DISPLACEMENT" }, "hex20");

  // Quadratic quad / tri strides consume the first corner nodes and all nids in recovery.
  const q8 = quadModel;
  q8.nodeCount = 8;
  q8.nodeIds = Int32Array.from({ length: 8 }, (_, i) => i + 1);
  q8.coords = new Float32Array(24);
  for (let i = 0; i < 4; i++) {
    q8.coords.set([i & 1, (i >> 1) & 1, 0], i * 3);
  }
  for (let i = 4; i < 8; i++) q8.coords.set([0.5 + (i - 6) * 0.1, 0.5, 0], i * 3);
  q8.fields = [{
    kind: "Nodal", variable: "DISPLACEMENT", components: 2, ids: q8.nodeIds,
    values: Float64Array.from({ length: 16 }, (_, i) => (i % 2 === 0 ? 1e-3 : -2e-4) * (i + 1)),
  }];
  q8.blocks = [{
    kind: "Elements", name: "Quad8", vtkCellType: 23, count: 1, stride: 8,
    entityIds: Int32Array.of(1), propertyIds: Int32Array.of(1),
    connectivity: Int32Array.from({ length: 8 }, (_, i) => i + 1),
  }];
  check(q8, { variable: "DISPLACEMENT" }, "quad8");
});

test("stress error WASM skips missing materials, NaNs, degenerate cells and respects materials map", opts, () => {
  const m = triGrid(2, 1, (x, y) => [1e-3 * x, 0.5e-3 * y]);
  // Corrupt one triangle's property to a missing material, one node value to NaN,
  // and make one triangle duplicate a node (degenerate zero area).
  m.blocks[0].propertyIds![1] = 99;
  m.fields[0].values[1 * 3] = Number.NaN;
  m.blocks[0].connectivity.set([1, 1, 1], 2 * 3);
  check(m, { variable: "DISPLACEMENT" }, "skips");
  // Explicit materials override a property, but missing material still skips.
  check(m, { variable: "DISPLACEMENT", materials: { "99": { youngModulus: 5e8, poissonRatio: 0.2 } } }, "override missing");
});

test("stress error WASM propagates validation errors like the TS oracle", opts, () => {
  const m = triGrid(1, 1, (x, y) => [x, y]);
  const checkThrow = (model: MdpaModel, params: StressErrorParams, re: RegExp) => {
    assert.throws(() => estimateStressErrorModel(model, params), re);
    assert.throws(() => estimateStressErrorModelTs(model, params), re);
  };
  checkThrow(m, { variable: "NOPE" }, /requires a Nodal displacement field/);
  const bad = triGrid(1, 1, (x, y) => [x, y]);
  bad.fields[0].components = 4;
  checkThrow(bad, { variable: "DISPLACEMENT" }, /2- or 3-component/);
  const badMat = triGrid(1, 1, (x, y) => [x, y]);
  badMat.properties = [];
  checkThrow(badMat, { variable: "DISPLACEMENT" }, /requires elastic materials/);
  checkThrow(badMat, { variable: "DISPLACEMENT", materials: { "1": { youngModulus: 0, poissonRatio: 0.3 } } }, /YOUNG_MODULUS must be > 0/);
  checkThrow(badMat, { variable: "DISPLACEMENT", materials: { "1": { youngModulus: 100, poissonRatio: 0.5 } } }, /POISSON_RATIO must be in/);
});
