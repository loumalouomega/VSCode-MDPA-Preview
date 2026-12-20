import { test } from "node:test";
import assert from "node:assert/strict";
import {
  linearizeStressAlongPath,
  linearizeStressAlongPathTs,
  type StressLinearizationParams,
  type StressLinearizationReport,
} from "../parser/sectionResultantHost";
import type { MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmStressLinearization;
const opts = { skip: available ? false : "mdpa-core WASM with WasmStressLinearization not built" };

function near(a: number, b: number, label: string, tol = 1e-8): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function modelFromCells(
  vtkCellType: number,
  coords: number[][],
  connectivity: number[],
  stride: number,
  components = 6,
  values?: (nodeIndex: number, x: number, y: number, z: number) => number[]
): MdpaModel {
  const nodeIds = Int32Array.from({ length: coords.length }, (_, i) => i + 1);
  const flat = new Float32Array(coords.length * 3);
  coords.forEach((p, i) => flat.set(p, i * 3));
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of coords) for (let a = 0; a < 3; a++) {
    if (p[a] < min[a]) min[a] = p[a];
    if (p[a] > max[a]) max[a] = p[a];
  }
  const vals = new Float64Array(coords.length * components);
  for (let i = 0; i < coords.length; i++) {
    const v = values ? values(i, coords[i][0], coords[i][1], coords[i][2]) : Array.from({ length: components }, (_, k) => 5 + i * 3 + k + (i % 2) * k * 0.25);
    for (let k = 0; k < components; k++) vals[i * components + k] = v[k];
  }
  return {
    nodeCount: coords.length,
    nodeIds,
    coords: flat,
    blocks: [{
      kind: "Elements",
      name: "Cell",
      vtkCellType,
      count: connectivity.length / stride,
      stride,
      entityIds: Int32Array.from({ length: connectivity.length / stride }, (_, i) => i + 1),
      connectivity: Int32Array.from(connectivity),
    }],
    subModelParts: [],
    meta: [],
    fields: [{
      kind: "Nodal",
      variable: "CAUCHY_STRESS_TENSOR",
      components,
      ids: Int32Array.from(nodeIds),
      values: vals,
    }],
    diagnostics: [],
    is3D: true,
    bounds: { min, max },
  };
}

function hexBarModel(
  stressFn: (x: number, y: number, z: number) => number[],
  components = 6
): MdpaModel {
  const L = 4, hw = 1, hh = 1;
  const coords = [
    [0, -hw, -hh], [L, -hw, -hh], [L, hw, -hh], [0, hw, -hh],
    [0, -hw, hh], [L, -hw, hh], [L, hw, hh], [0, hw, hh],
  ];
  return modelFromCells(12, coords, [1, 2, 3, 4, 5, 6, 7, 8], 8, components, (_i, x, y, z) => stressFn(x, y, z));
}

function compareSummary(got: StressLinearizationReport["membrane"], want: StressLinearizationReport["membrane"], label: string): void {
  assert.equal(got.components.length, want.components.length, `${label}: components length`);
  for (let k = 0; k < want.components.length; k++) near(got.components[k], want.components[k], `${label}: components[${k}]`);
  near(got.vonMises, want.vonMises, `${label}: vonMises`);
}

function compareReports(got: StressLinearizationReport, want: StressLinearizationReport, label: string): void {
  assert.equal(got.variable, want.variable, `${label}: variable`);
  for (let p = 0; p < 2; p++) for (let a = 0; a < 3; a++) near(got.path[p][a], want.path[p][a], `${label}: path[${p}][${a}]`);
  near(got.length, want.length, `${label}: length`);
  assert.equal(got.sampleCount, want.sampleCount, `${label}: sampleCount`);
  assert.equal(got.covered, want.covered, `${label}: covered`);
  assert.equal(got.uncovered, want.uncovered, `${label}: uncovered`);
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) near(got.localAxes[a][b], want.localAxes[a][b], `${label}: axes[${a}][${b}]`);
  compareSummary(got.membrane, want.membrane, `${label}: membrane`);
  compareSummary(got.bendingAtStart, want.bendingAtStart, `${label}: bendingAtStart`);
  compareSummary(got.membranePlusBendingStart, want.membranePlusBendingStart, `${label}: membranePlusBendingStart`);
  compareSummary(got.membranePlusBendingEnd, want.membranePlusBendingEnd, `${label}: membranePlusBendingEnd`);
  near(got.peakMaxVonMises, want.peakMaxVonMises, `${label}: peakMaxVonMises`);
  near(got.totalMaxVonMises, want.totalMaxVonMises, `${label}: totalMaxVonMises`);
  assert.equal(got.samples.length, want.samples.length, `${label}: samples length`);
  for (let i = 0; i < want.samples.length; i++) {
    const g = got.samples[i];
    const w = want.samples[i];
    near(g.distance, w.distance, `${label}: sample[${i}].distance`);
    for (let a = 0; a < 3; a++) near(g.position[a], w.position[a], `${label}: sample[${i}].position[${a}]`);
    near(g.totalVonMises, w.totalVonMises, `${label}: sample[${i}].totalVonMises`);
    near(g.membraneVonMises, w.membraneVonMises, `${label}: sample[${i}].membraneVonMises`);
    near(g.bendingVonMises, w.bendingVonMises, `${label}: sample[${i}].bendingVonMises`);
    near(g.peakVonMises, w.peakVonMises, `${label}: sample[${i}].peakVonMises`);
  }
}

async function check(model: MdpaModel, params: StressLinearizationParams, label: string): Promise<StressLinearizationReport> {
  const before = JSON.stringify(model);
  const got = await linearizeStressAlongPath(model, params);
  const want = await linearizeStressAlongPathTs(model, params);
  compareReports(got, want, label);
  assert.equal(JSON.stringify(model), before, `${label}: input mutated`);
  return got;
}

async function expectSameError(model: MdpaModel, params: StressLinearizationParams, re: RegExp): Promise<void> {
  let hostMessage = "";
  let tsMessage = "";
  try {
    await linearizeStressAlongPath(model, params);
    assert.fail("WASM path did not reject");
  } catch (err) {
    hostMessage = err instanceof Error ? err.message : String(err);
  }
  try {
    await linearizeStressAlongPathTs(model, params);
    assert.fail("TS path did not reject");
  } catch (err) {
    tsMessage = err instanceof Error ? err.message : String(err);
  }
  assert.match(hostMessage, re);
  assert.equal(hostMessage, tsMessage);
}

test("stress linearisation WASM matches TS for linear through-thickness stress and exact membrane/bending split", opts, async () => {
  const sigmaM = 100, sigmaB = 60;
  const model = hexBarModel((_x, y) => [sigmaM - sigmaB * y, 0, 0, 0, 0, 0]);
  const params: StressLinearizationParams = {
    points: [[2, -1, 0], [2, 1, 0]],
    variable: "CAUCHY_STRESS_TENSOR",
    samples: 51,
  };
  const lin = await check(model, params, "linear hex bar");
  assert.equal(lin.sampleCount, 51);
  assert.equal(lin.covered, 51);
  near(lin.membrane.components[0], sigmaM, "membrane xx");
  near(lin.membrane.vonMises, sigmaM, "membrane vonMises");
  near(lin.bendingAtStart.components[0], sigmaB, "bending at start xx");
  near(lin.bendingAtStart.vonMises, sigmaB, "bending at start vonMises");
  assert.ok(lin.peakMaxVonMises < 1e-8, `expected zero peak, got ${lin.peakMaxVonMises}`);
});

test("stress linearisation WASM matches TS across tensor layouts, shear conventions and 1/3/4/9-component fields", opts, async () => {
  const shear = 0.4;
  const base: StressLinearizationParams = {
    points: [[2, -1, 0], [2, 1, 0]],
    variable: "CAUCHY_STRESS_TENSOR",
    samples: 21,
  };
  // 9-component full 3x3 field.
  const m9 = hexBarModel((_x, y, z) => {
    const xx = 20 + y, yy = 45 - y, zz = 7 + z, xy = shear, yz = 2, xz = 3;
    return [xx, xy, xz, xy, yy, yz, xz, yz, zz];
  }, 9);
  await check(m9, base, "full3x3");

  // 4-component full 2x2 field with layout "full2x2".
  const m4 = hexBarModel((_x, y) => [30 + y, shear, shear, 12 - y], 4);
  await check(m4, { ...base, layout: "full2x2" }, "full2x2");

  // Explicit component order with engineering shear (gamma = 2 * tensor).
  const m6 = hexBarModel((_x, y, z) => {
    const xx = 20 + y, yy = 45 - y, zz = 10 + z, xy = 2 * shear, yz = 2.5, xz = 1.5;
    // explicit layout [xx=1, yy=4, zz=0, xy=3, yz=2, xz=5]
    return [zz, xx, yz, xy, yy, xz];
  }, 6);
  await check(
    m6,
    { ...base, layout: { xx: 1, yy: 4, zz: 0, xy: 3, yz: 2, xz: 5 }, shear: "engineering" },
    "explicit engineering layout"
  );

  // Single-component field with an explicit layout (all entries index 0).
  const m1 = hexBarModel(() => [42], 1);
  await check(
    m1,
    { ...base, layout: { xx: 0, yy: 0, xy: 0 } },
    "single component explicit layout"
  );

  // 2D surface triangle with 3-component 2D Voigt field.
  const tri = modelFromCells(
    5,
    [[0, 0, 0], [2, 0, 0], [0, 2, 0]],
    [1, 2, 3],
    3,
    3,
    (i) => [10 + i, 20 - 2 * i, 1 + i]
  );
  const triReport = await check(
    tri,
    { points: [[0.2, 0.2, 0], [0.8, 0.8, 0]], variable: "CAUCHY_STRESS_TENSOR", samples: 11 },
    "2D triangle 3-component field"
  );
  assert.equal(triReport.covered, 11);
});

test("stress linearisation WASM matches TS across cell decompositions, including the linear wedge diagonal", opts, async () => {
  const cases: {
    name: string;
    model: MdpaModel;
    points: [[number, number, number], [number, number, number]];
  }[] = [
    {
      name: "hex8",
      model: modelFromCells(12, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [1, 2, 3, 4, 5, 6, 7, 8], 8),
      points: [[0.2, 0.3, 0.2], [0.8, 0.7, 0.8]],
    },
    {
      name: "tet4",
      model: modelFromCells(10, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], [1, 2, 3, 4], 4),
      points: [[0.1, 0.1, 0.1], [0.25, 0.5, 0.2]],
    },
    {
      name: "pyramid5",
      model: modelFromCells(14, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, 1]], [1, 2, 3, 4, 5], 5),
      points: [[0.4, 0.5, 0.1], [0.5, 0.5, 0.8]],
    },
    {
      name: "wedge6 nonlinear nodes",
      model: modelFromCells(13, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]], [1, 2, 3, 4, 5, 6], 6),
      points: [[1 / 3, 1 / 3, 0.05], [1 / 3, 1 / 3, 0.95]],
    },
    {
      name: "wedge15 nonlinear nodes",
      model: modelFromCells(
        26,
        [
          [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1],
          [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0],
          [0.5, 0, 1], [0.5, 0.5, 1], [0, 0.5, 1],
          [0, 0, 0.5], [1, 0, 0.5], [0, 1, 0.5],
        ],
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
        15
      ),
      points: [[0.2, 0.2, 0.1], [0.2, 0.2, 0.9]],
    },
    {
      name: "quad4 nonlinear nodes",
      model: modelFromCells(9, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [1, 2, 3, 4], 4),
      points: [[0.2, 0.3, 0], [0.8, 0.7, 0]],
    },
  ];
  for (const c of cases) {
    const report = await check(
      c.model,
      { points: c.points, variable: "CAUCHY_STRESS_TENSOR", samples: 15 },
      c.name
    );
    assert.ok(report.covered > 0, `${c.name} covered`);
  }
});

test("stress linearisation WASM matches TS for missing node values, uncovered path portions and node-id gaps", opts, async () => {
  const base = hexBarModel((_x, y) => [20 + y, 40 - y, 5, 1, 2, 3]);
  // Make one corner node non-finite: samples whose simplex interpolation uses it lose coverage.
  const withGap: MdpaModel = {
    ...base,
    fields: base.fields.map((f) => {
      const v = new Float64Array(f.values);
      v[3 * 6] = NaN;
      return { ...f, values: v };
    }),
  };
  const gap = await check(
    withGap,
    { points: [[2, -1, 0], [2, 1, 0]], variable: "CAUCHY_STRESS_TENSOR", samples: 21 },
    "non-finite node gap"
  );
  assert.ok(gap.uncovered > 0, `expected uncovered samples, got ${gap.uncovered}`);

  const outside = await check(
    base,
    { points: [[2, 0, 0], [6, 0, 0]], variable: "CAUCHY_STRESS_TENSOR", samples: 21 },
    "path leaving the mesh"
  );
  assert.ok(outside.covered >= 2 && outside.uncovered > 0);
  assert.equal(outside.samples.length, outside.covered);

  // Field ids covering only some nodes behave like missing node values.
  const partial: MdpaModel = {
    ...base,
    fields: base.fields.map((f) => ({
      ...f,
      ids: Int32Array.from([1, 2, 3, 5, 6, 7, 8]),
      values: Float64Array.from({ length: 7 * 6 }, (_, i) => f.values[(i / 6 | 0) * 6 + (i % 6)]),
    })),
  };
  await check(
    partial,
    { points: [[2, -1, 0], [2, 1, 0]], variable: "CAUCHY_STRESS_TENSOR", samples: 15 },
    "partial field ids"
  );
});

test("stress linearisation WASM matches TS refusals and error messages", opts, async () => {
  const model = hexBarModel((_x, y) => [20 + y, 40 - y, 5, 1, 2, 3]);
  const base: StressLinearizationParams = {
    points: [[2, -1, 0], [2, 1, 0]],
    variable: "CAUCHY_STRESS_TENSOR",
    samples: 11,
  };
  await expectSameError(model, { ...base, points: [[2, 0, 0], [2, 0, 0]] }, /endpoints must be distinct/);
  await expectSameError(model, { ...base, variable: "NOPE" }, /No Nodal stress field named "NOPE"/);
  await expectSameError(model, { ...base, samples: 1 }, /samples must be an integer from 2 to 100000/);
  await expectSameError(model, { ...base, samples: 100001 }, /samples must be an integer from 2 to 100000/);
  await expectSameError(model, { ...base, samples: 1.5 }, /samples must be an integer from 2 to 100000/);

  const scalarModel: MdpaModel = {
    ...model,
    fields: [{ ...model.fields[0], components: 1, values: new Float64Array(8).fill(1) }],
  };
  await expectSameError(scalarModel, base, /1 components; a 4-, 6- or 9-component tensor is required/);

  // Layout width and index errors are raised by tensorFromTuple on covered samples.
  await expectSameError(model, { ...base, layout: "full3x3" }, /Tensor layout full3x3 needs a 9-component field; this field has 6\./);
  await expectSameError(model, { ...base, layout: { xx: 0, yy: 1, xy: 9 } }, /Tensor component index 9 is outside this 6-component field\./);

  // Too few valid samples: fewer than 2 covered, or all outside.
  const tiny: MdpaModel = modelFromCells(10, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], [1, 2, 3, 4], 4);
  await expectSameError(
    tiny,
    { points: [[0.2, 0.2, 0.2], [5, 5, 5]], variable: "CAUCHY_STRESS_TENSOR", samples: 5 },
    /Fewer than 2 path samples lie inside the mesh with valid stress values\./
  );

  // Empty and non-simplexifiable cell models keep the sampling errors.
  const noCells: MdpaModel = { ...model, blocks: [] };
  await expectSameError(noCells, base, /The mesh has no cells to sample from\./);
  const lines: MdpaModel = {
    ...model,
    blocks: [{
      kind: "Elements", name: "Line", vtkCellType: 3, count: 1, stride: 2,
      entityIds: Int32Array.from([1]), connectivity: Int32Array.from([1, 2]),
    }],
  };
  await expectSameError(lines, base, /barycentric needs a source with triangle or tetrahedron cells after simplexification/);
});
