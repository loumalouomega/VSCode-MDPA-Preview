import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sampleNodalFieldAt,
  sampleNodalFieldAtTs,
  compareFieldModel,
  type SampleNodalFieldOutput,
} from "../parser/meshCompareHost";
import { compareFieldModel as compareFieldModelTs } from "../parser/meshCompare";
import {
  probeAroundAxis,
  probeAroundAxisTs,
  probeAlongPath,
  probeAlongPathTs,
  type ProbeParams,
  type ProbeResult,
  type RevolvedCircleParams,
} from "../parser/pathProbe";
import { parseMdpaTs } from "../parser/mdpaParser";
import type { FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmNodalFieldSample;
const opts = { skip: available ? false : "mdpa-core WASM with WasmNodalFieldSample not built" };

function near(a: number, b: number, label: string, tol = 1e-8): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function compareSample(got: SampleNodalFieldOutput, want: SampleNodalFieldOutput, label: string): void {
  assert.equal(got.covered.length, want.covered.length, `${label}: covered length`);
  assert.equal(got.values.length, want.values.length, `${label}: values length`);
  for (let i = 0; i < want.covered.length; i++) assert.equal(got.covered[i], want.covered[i], `${label}: covered[${i}]`);
  for (let i = 0; i < want.values.length; i++) near(got.values[i], want.values[i], `${label}: values[${i}]`);
}

function makeModel(
  vtkCellType: number,
  coords: number[][],
  connectivity: number[],
  stride: number,
  components = 1,
  kind: "Elements" | "Conditions" = "Elements"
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
  return {
    nodeCount: coords.length,
    nodeIds,
    coords: flat,
    blocks: [{
      kind,
      name: "Cell",
      vtkCellType,
      count: 1,
      stride,
      entityIds: Int32Array.from([1]),
      connectivity: Int32Array.from(connectivity),
    }],
    subModelParts: [],
    meta: [],
    fields: [{
      kind: "Nodal",
      variable: "S",
      components,
      ids: Int32Array.from(nodeIds),
      values: Float64Array.from({ length: coords.length * components }, (_, i) => 10 + i * 1.5 + (i % 3) * 0.25),
    }],
    diagnostics: [],
    is3D: true,
    bounds: { min, max },
  };
}

async function checkSample(model: MdpaModel, field: FieldData, points: number[][] | Float64Array, label: string): Promise<SampleNodalFieldOutput> {
  const pts = points instanceof Float64Array ? points : Float64Array.from(points.flat());
  const got = await sampleNodalFieldAt(model, field, pts);
  const want = await sampleNodalFieldAtTs(model, field, pts);
  compareSample(got, want, label);
  return got;
}

test("Nodal field sample WASM matches TS across cell decompositions, quadratic cells and layouts", opts, async () => {
  const cases: { name: string; model: MdpaModel; points: number[][] }[] = [
    { name: "tri3", model: makeModel(5, [[0, 0, 0], [1, 0, 0], [0, 1, 0]], [1, 2, 3], 3), points: [[0.2, 0.3, 0], [0.5, 0.2, 0]] },
    { name: "quad4", model: makeModel(9, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [1, 2, 3, 4], 4), points: [[0.2, 0.3, 0], [0.7, 0.6, 0]] },
    { name: "tet4", model: makeModel(10, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], [1, 2, 3, 4], 4), points: [[0.1, 0.1, 0.1], [0.2, 0.3, 0.1]] },
    { name: "pyramid5", model: makeModel(14, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, 1]], [1, 2, 3, 4, 5], 5), points: [[0.4, 0.5, 0.2], [0.5, 0.5, 0.5]] },
    { name: "wedge6", model: makeModel(13, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]], [1, 2, 3, 4, 5, 6], 6), points: [[1 / 3, 1 / 3, 0.5], [0.2, 0.2, 0.3]] },
    { name: "hex8", model: makeModel(12, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [1, 2, 3, 4, 5, 6, 7, 8], 8), points: [[0.2, 0.3, 0.4], [0.5, 0.5, 0.5]] },
    {
      name: "tri6",
      model: makeModel(22, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0]], [1, 2, 3, 4, 5, 6], 6),
      points: [[0.2, 0.2, 0], [0.3, 0.1, 0]],
    },
    {
      name: "quad8",
      model: makeModel(23, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0, 0], [1, 0.5, 0], [0.5, 1, 0], [0, 0.5, 0]], [1, 2, 3, 4, 5, 6, 7, 8], 8),
      points: [[0.3, 0.4, 0], [0.6, 0.2, 0]],
    },
    {
      name: "quad9",
      model: makeModel(28, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0, 0], [1, 0.5, 0], [0.5, 1, 0], [0, 0.5, 0], [0.5, 0.5, 0]], [1, 2, 3, 4, 5, 6, 7, 8, 9], 9),
      points: [[0.3, 0.4, 0], [0.6, 0.2, 0]],
    },
    {
      name: "tet10",
      model: makeModel(24, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0], [0, 0, 0.5], [0.5, 0, 0.5], [0, 0.5, 0.5]], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 10),
      points: [[0.1, 0.1, 0.1], [0.2, 0.2, 0.1]],
    },
    {
      name: "wedge15",
      model: makeModel(26, [
        [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1],
        [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0], [0.5, 0, 1], [0.5, 0.5, 1], [0, 0.5, 1],
        [0, 0, 0.5], [1, 0, 0.5], [0, 1, 0.5],
      ], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 15),
      points: [[0.2, 0.2, 0.3], [0.25, 0.25, 0.6]],
    },
  ];
  for (const c of cases) {
    const result = await checkSample(c.model, c.model.fields[0], c.points, `${c.name} scalar`);
    assert.equal(result.covered.length, c.points.length);
  }

  // Vector field with 3 components.
  const hexModel = makeModel(12, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [1, 2, 3, 4, 5, 6, 7, 8], 8, 3);
  const vec = await checkSample(
    hexModel,
    hexModel.fields[0],
    [[0.25, 0.35, 0.15], [0.5, 0.5, 0.5], [2, 0, 0]],
    "3-component field and outside point"
  );
  assert.equal(vec.covered[0], 1);
  assert.equal(vec.covered[2], 0);

  // Missing node value / field id coverage semantics, including a zero-weight
  // missing corner (covered on the opposite face).
  const base = makeModel(12, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [1, 2, 3, 4, 5, 6, 7, 8], 8);
  const gapField: FieldData = { ...base.fields[0], values: Float64Array.from([NaN, 20, 40, 5, 100, 7, 90, 33]) };
  const gap = await checkSample(base, gapField, [[0.5, 0.5, 1], [0.5, 0.5, 0.5], [0.5, 0.5, 0]], "non-finite corner coverage");
  assert.equal(gap.covered[0], 1);
  assert.equal(gap.covered[1], 0);
  assert.equal(gap.covered[2], 0);
  const partial: FieldData = { ...base.fields[0], ids: Int32Array.from([2, 3, 4, 5, 6, 7, 8]), values: Float64Array.from([20, 40, 5, 100, 7, 90, 33]) };
  await checkSample(base, partial, [[0.5, 0.5, 1], [0.5, 0.5, 0.5]], "partial field ids");
});

const SQUARE = `Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
End Elements
Begin NodalData T
1 0 0
2 0 1
3 0 3
4 0 2
End NodalData
Begin NodalData V
1 0 (0,0,0)
2 0 (1,0,0)
3 0 (1,1,0)
4 0 (0,1,0)
End NodalData
`;

function compareProbe(got: ProbeResult, want: ProbeResult, label: string): void {
  assert.equal(got.variable, want.variable, `${label}: variable`);
  assert.equal(got.components, want.components, `${label}: components`);
  assert.deepEqual(got.columns, want.columns, `${label}: columns`);
  assert.equal(got.unit, want.unit, `${label}: unit`);
  near(got.length, want.length, `${label}: length`);
  assert.equal(got.covered, want.covered, `${label}: covered`);
  assert.equal(got.uncovered, want.uncovered, `${label}: uncovered`);
  assert.deepEqual(got.anglesDegrees, want.anglesDegrees, `${label}: angles`);
  assert.equal(got.rows.length, want.rows.length, `${label}: rows length`);
  for (let i = 0; i < want.rows.length; i++) {
    const g = got.rows[i];
    const w = want.rows[i];
    near(g.distance, w.distance, `${label}: row[${i}].distance`);
    for (let a = 0; a < 3; a++) near(g.position[a], w.position[a], `${label}: row[${i}].position[${a}]`);
    assert.equal(g.values.length, w.values.length, `${label}: row[${i}].values length`);
    for (let k = 0; k < w.values.length; k++) {
      const gv = g.values[k];
      const wv = w.values[k];
      if (wv === null) assert.equal(gv, null, `${label}: row[${i}].values[${k}]`);
      else {
        assert.notEqual(gv, null, `${label}: row[${i}].values[${k}]`);
        near(gv as number, wv, `${label}: row[${i}].values[${k}]`);
      }
    }
  }
}

test("path probes and revolved circle probes match the TypeScript sampler", opts, async () => {
  const model = parseMdpaTs(SQUARE);
  const before = JSON.stringify(model);
  const pathParams: ProbeParams[] = [
    { points: [[0, 0, 0], [1, 1, 0]], samples: 5, variable: "T" },
    { points: [[0.25, 0.5, 0], [0.75, 0.5, 0]], samples: 3, variable: "V" },
    { points: [[0.5, 0.5, 0], [3, 0.5, 0]], samples: 6, variable: "T" },
    { points: [[0, 0, 0], [0.5, 0.5, 0], [1, 1, 0]], samples: 7, variable: "T" },
  ];
  for (const params of pathParams) {
    const got = await probeAlongPath(model, params);
    const want = await probeAlongPathTs(model, params);
    compareProbe(got, want, `probe ${params.variable} ${params.points.length} pts`);
  }
  const circleParams: RevolvedCircleParams = {
    circle: { center: [0.5, 0.5, 0], axis: [0, 0, 1], radius: 0.25 },
    samples: 16,
    variable: "T",
  };
  const circleGot = await probeAroundAxis(model, circleParams);
  const circleWant = await probeAroundAxisTs(model, circleParams);
  compareProbe(circleGot, circleWant, "revolved circle probe");
  assert.equal(circleGot.covered, 16);
  assert.equal(JSON.stringify(model), before, "input model mutated");
});

function grid(n: number, extraOutside = false): MdpaModel {
  const nodes: string[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) nodes.push(`${j * (n + 1) + i + 1} ${i / n} ${j / n} 0`);
  if (extraOutside) nodes.push(`${(n + 1) * (n + 1) + 1} 3 3 0`);
  const tris: string[] = [];
  let id = 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i + 1, b = a + 1, c = a + (n + 1) + 1, d = a + (n + 1);
    tris.push(`${id++} 0 ${a} ${b} ${c}`);
    tris.push(`${id++} 0 ${a} ${c} ${d}`);
  }
  const data = nodes.map((s) => {
    const [id, x, y] = s.split(" ");
    return `${id} 0 ${Number(x) + 2 * Number(y)}`;
  }).join("\n");
  return parseMdpaTs(
    "Begin Nodes\n" + nodes.join("\n") + "\nEnd Nodes\nBegin Elements Element2D3N\n" + tris.join("\n") +
    "\nEnd Elements\nBegin NodalData T\n" + data + "\nEnd NodalData\n"
  );
}

test("spatial field comparison matches the TypeScript path with gaps and an outside node", opts, async () => {
  const fine = grid(6, true);
  const coarse = grid(2);
  const got = await compareFieldModel(fine, coarse, { variable: "T", kind: "Nodal", correspondence: "spatial" });
  const want = await compareFieldModelTs(fine, coarse, { variable: "T", kind: "Nodal", correspondence: "spatial" });
  assert.deepEqual(got.written, want.written);
  assert.equal(got.uncovered, want.uncovered);
  assert.deepEqual(got.comparison, want.comparison);
  assert.equal(got.model.fields.length, want.model.fields.length);
  for (let i = 0; i < want.model.fields.length; i++) {
    const g = got.model.fields[i];
    const w = want.model.fields[i];
    assert.equal(g.variable, w.variable);
    assert.deepEqual(g.ids, w.ids);
    assert.equal(g.values.length, w.values.length);
    for (let k = 0; k < w.values.length; k++) near(g.values[k], w.values[k], `${w.variable}[${k}]`);
  }
});

test("Nodal sample WASM matches TS refusals and empty-cell errors", opts, async () => {
  const m = parseMdpaTs(SQUARE);
  const t = m.fields.find((f) => f.variable === "T")!;
  const pts = Float64Array.from([0, 0, 0]);
  const noCells: MdpaModel = { ...m, blocks: [] };
  const lines: MdpaModel = {
    ...m,
    blocks: [{
      kind: "Elements", name: "Line", vtkCellType: 3, count: 1, stride: 2,
      entityIds: Int32Array.from([1]), connectivity: Int32Array.from([1, 2]),
    }],
  };
  for (const [model, re] of [
    [noCells, /The mesh has no cells to sample from\./],
    [lines, /barycentric needs a source with triangle or tetrahedron cells after simplexification/],
  ] as const) {
    let hostMsg = "";
    let tsMsg = "";
    try { await sampleNodalFieldAt(model, t, pts); assert.fail("host did not reject"); }
    catch (err) { hostMsg = err instanceof Error ? err.message : String(err); }
    try { await sampleNodalFieldAtTs(model, t, pts); assert.fail("TS did not reject"); }
    catch (err) { tsMsg = err instanceof Error ? err.message : String(err); }
    assert.match(hostMsg, re);
    assert.equal(hostMsg, tsMsg);
  }
});
