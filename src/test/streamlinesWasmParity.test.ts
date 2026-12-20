import { test } from "node:test";
import assert from "node:assert/strict";
import {
  traceStreamlines,
  traceStreamlinesTs,
  type StreamSeeds,
  type StreamlineParams,
  type StreamlineResult,
} from "../parser/streamlinesHost";
import { STREAM_TERMINATION } from "../parser/streamlines";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import type { MdpaModel } from "../parser/types";
import { tetBar } from "./fixtures/shapes";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmStreamlineTracer;
const opts = { skip: available ? false : "mdpa-core WASM with WasmStreamlineTracer not built" };

function near(a: number, b: number, label: string, tol = 1e-9): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function withField(
  m: MdpaModel,
  name: string,
  components: 2 | 3,
  fn: (x: number, y: number, z: number) => number[]
): MdpaModel {
  const values = new Float64Array(m.nodeCount * components);
  for (let i = 0; i < m.nodeCount; i++) {
    const v = fn(m.coords[i * 3], m.coords[i * 3 + 1], m.coords[i * 3 + 2]);
    for (let k = 0; k < components; k++) values[i * components + k] = v[k];
  }
  const field = {
    kind: "Nodal" as const,
    variable: name,
    components,
    ids: Int32Array.from(m.nodeIds.subarray(0, m.nodeCount)),
    values,
  };
  return { ...m, fields: [...m.fields.filter((f) => f.variable !== name), field] };
}

function plane(n: number, half: number): MdpaModel {
  const at = (i: number, j: number): number => j * (n + 1) + i + 1;
  const nodes: string[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) nodes.push(`${at(i, j)} ${-half + (2 * half * i) / n} ${-half + (2 * half * j) / n} 0`);
  const tris: string[] = [];
  let id = 1;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      tris.push(`${id++} 0 ${at(i, j)} ${at(i + 1, j)} ${at(i + 1, j + 1)}`);
      tris.push(`${id++} 0 ${at(i, j)} ${at(i + 1, j + 1)} ${at(i, j + 1)}`);
    }
  }
  return parseMdpaTs("Begin Nodes\n" + nodes.join("\n") + "\nEnd Nodes\nBegin Elements Element2D3N\n" + tris.join("\n") + "\nEnd Elements\n");
}

function cellModel(
  vtkCellType: number,
  coords: number[][],
  connectivity: number[],
  stride: number,
  vtkName: string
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
  const base: MdpaModel = {
    nodeCount: coords.length,
    nodeIds,
    coords: flat,
    blocks: [{
      kind: "Elements",
      name: vtkName,
      vtkCellType,
      count: connectivity.length / stride,
      stride,
      entityIds: Int32Array.from({ length: connectivity.length / stride }, (_, i) => i + 1),
      connectivity: Int32Array.from(connectivity),
    }],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min, max },
  };
  return withField(base, "V", 3, (x, y, z) => [1 + 0.1 * x, 0.2 * y + 0.05, 0.2 * z + 0.02]);
}

function compareStreamlines(got: StreamlineResult, want: StreamlineResult, label: string): void {
  assert.equal(got.variable, want.variable, `${label}: variable`);
  assert.equal(got.components, want.components, `${label}: components`);
  assert.equal(got.seeds.length, want.seeds.length, `${label}: seeds length`);
  for (let i = 0; i < want.seeds.length; i++) {
    for (let a = 0; a < 3; a++) near(got.seeds[i][a], want.seeds[i][a], `${label}: seed[${i}][${a}]`);
  }
  assert.deepEqual(got.terminationCounts, want.terminationCounts, `${label}: terminationCounts`);
  assert.equal(got.cancelled, want.cancelled, `${label}: cancelled`);
  assert.equal(got.truncated, want.truncated, `${label}: truncated`);
  assert.equal(got.maxLength, want.maxLength, `${label}: maxLength`);
  assert.equal(got.maxSteps, want.maxSteps, `${label}: maxSteps`);
  assert.equal(got.stepFraction, want.stepFraction, `${label}: stepFraction`);
  assert.equal(got.speedTolerance, want.speedTolerance, `${label}: speedTolerance`);
  assert.equal(got.lines.length, want.lines.length, `${label}: lines length`);
  for (let i = 0; i < want.lines.length; i++) {
    const g = got.lines[i];
    const w = want.lines[i];
    assert.equal(g.seedIndex, w.seedIndex, `${label}: line[${i}].seedIndex`);
    assert.equal(g.direction, w.direction, `${label}: line[${i}].direction`);
    assert.equal(g.termination, w.termination, `${label}: line[${i}].termination`);
    assert.equal(g.speed.length, w.speed.length, `${label}: line[${i}].speed.length`);
    assert.equal(g.points.length, w.points.length, `${label}: line[${i}].points.length`);
    assert.equal(g.velocity.length, w.velocity.length, `${label}: line[${i}].velocity.length`);
    assert.equal(g.arclength.length, w.arclength.length, `${label}: line[${i}].arclength.length`);
    for (let k = 0; k < w.points.length; k++) near(g.points[k], w.points[k], `${label}: line[${i}].points[${k}]`);
    for (let k = 0; k < w.speed.length; k++) {
      near(g.speed[k], w.speed[k], `${label}: line[${i}].speed[${k}]`);
      near(g.arclength[k], w.arclength[k], `${label}: line[${i}].arclength[${k}]`);
    }
    for (let k = 0; k < w.velocity.length; k++) near(g.velocity[k], w.velocity[k], `${label}: line[${i}].velocity[${k}]`);
  }
  assert.equal(got.rejected.length, want.rejected.length, `${label}: rejected length`);
  for (let i = 0; i < want.rejected.length; i++) {
    const g = got.rejected[i];
    const w = want.rejected[i];
    assert.equal(g.seedIndex, w.seedIndex, `${label}: rejected[${i}].seedIndex`);
    assert.equal(g.direction, w.direction, `${label}: rejected[${i}].direction`);
    assert.equal(g.termination, w.termination, `${label}: rejected[${i}].termination`);
    for (let a = 0; a < 3; a++) near(g.point[a], w.point[a], `${label}: rejected[${i}].point[${a}]`);
  }
}

async function check(model: MdpaModel, params: StreamlineParams, label: string): Promise<StreamlineResult> {
  const before = JSON.stringify(model);
  const got = await traceStreamlines(model, params);
  const want = await traceStreamlinesTs(model, params);
  compareStreamlines(got, want, label);
  assert.equal(JSON.stringify(model), before, `${label}: input mutated`);
  return got;
}

test("streamline WASM matches TS on a tet bar with both directions and progress reporting", opts, async () => {
  const bar = withField(tetBar(4), "V", 3, () => [2, 0, 0]);
  const forward = await check(
    bar,
    { variable: "V", seeds: { kind: "part", path: "Left" }, maxSteps: 8 },
    "part seeds"
  );
  assert.equal(forward.lines.length, 4);
  const both = await check(
    bar,
    {
      variable: "V",
      seeds: { kind: "line", from: [0.5, 0.2, 0.5], to: [0.5, 0.8, 0.5], count: 3 },
      direction: "both",
      stepFraction: 0.2,
    },
    "line seeds both directions"
  );
  assert.equal(both.lines.length, 6);
  assert.ok(both.lines.every((l) => l.termination === STREAM_TERMINATION.leftDomain));
  const planeSeeds: StreamSeeds = { kind: "plane", origin: [0.4, 0.3, 0.3], u: [0, 0.4, 0], v: [0, 0, 0.4], nu: 2, nv: 2 };
  const progressHost: [number, number][] = [];
  const progressTs: [number, number][] = [];
  const got = await traceStreamlines(bar, { variable: "V", seeds: planeSeeds, maxSteps: 6 }, { onProgress: (d, t) => progressHost.push([d, t]) });
  const want = await traceStreamlinesTs(bar, { variable: "V", seeds: planeSeeds, maxSteps: 6 }, { onProgress: (d, t) => progressTs.push([d, t]) });
  compareStreamlines(got, want, "plane seeds progress");
  assert.deepEqual(progressHost, progressTs);
  assert.deepEqual(progressHost[progressHost.length - 1], [4, 4]);
});

test("streamline WASM matches TS for 2-component rotational flow, missing values, zero fields and rejections", opts, async () => {
  const rotating = withField(plane(12, 2), "V", 2, (x, y) => [-y, x, 0]);
  const closed = await check(
    rotating,
    { variable: "V", seeds: { kind: "points", points: [[1, 0, 0]] }, maxLength: 2 * Math.PI, maxSteps: 600 },
    "rotating 2-component"
  );
  assert.equal(closed.lines.length, 1);
  assert.equal(closed.lines[0].termination, STREAM_TERMINATION.maxLength);

  const rotating3 = withField(plane(10, 2), "V", 3, (x, y) => [-y, x, 0]);
  await check(
    rotating3,
    { variable: "V", seeds: { kind: "points", points: [[0.5, 0, 0], [1.2, 0.3, 0]] }, maxSteps: 120 },
    "rotating 3-component"
  );

  const missing = withField(tetBar(4), "V", 3, (x) => (x >= 2 ? [NaN, NaN, NaN] : [1, 0, 0]));
  const missingResult = await check(
    missing,
    { variable: "V", seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] } },
    "missing data"
  );
  assert.equal(missingResult.lines[0].termination, STREAM_TERMINATION.missingData);

  const zero = withField(plane(6, 1), "V", 2, () => [0, 0, 0]);
  const rejected = await check(
    zero,
    { variable: "V", seeds: { kind: "points", points: [[0, 0, 0], [5, 0, 0], [-0.5, 0, 0]] } },
    "zero field and outside seed"
  );
  assert.equal(rejected.lines.length, 0);
  assert.equal(rejected.rejected.length, 3);
  assert.deepEqual(rejected.rejected.map((r) => r.termination), [6, 5, 6]);
});

test("streamline WASM matches TS across cell decompositions and quadratic stride", opts, async () => {
  const cases: { type: number; name: string; coords: number[][]; conn: number[]; stride: number; seed: [number, number, number] }[] = [
    {
      type: 5, name: "Tri3", stride: 3, conn: [1, 2, 3],
      coords: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
      seed: [0.2, 0.2, 0],
    },
    {
      type: 9, name: "Quad4", stride: 4, conn: [1, 2, 3, 4],
      coords: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
      seed: [0.5, 0.5, 0],
    },
    {
      type: 10, name: "Tet4", stride: 4, conn: [1, 2, 3, 4],
      coords: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
      seed: [0.15, 0.15, 0.15],
    },
    {
      type: 14, name: "Pyramid5", stride: 5, conn: [1, 2, 3, 4, 5],
      coords: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, 1]],
      seed: [0.4, 0.5, 0.2],
    },
    {
      type: 13, name: "Wedge6", stride: 6, conn: [1, 2, 3, 4, 5, 6],
      coords: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]],
      seed: [0.2, 0.2, 0.3],
    },
    {
      type: 12, name: "Hex8", stride: 8, conn: [1, 2, 3, 4, 5, 6, 7, 8],
      coords: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
      seed: [0.5, 0.5, 0.5],
    },
    {
      type: 22, name: "Tri6", stride: 6, conn: [1, 2, 3, 4, 5, 6],
      coords: [
        [0, 0, 0], [1, 0, 0], [0, 1, 0],
        [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0],
      ],
      seed: [0.25, 0.25, 0],
    },
  ];
  for (const c of cases) {
    const model = cellModel(c.type, c.coords, c.conn, c.stride, c.name);
    const result = await check(
      model,
      { variable: "V", seeds: { kind: "points", points: [c.seed] }, maxSteps: 25 },
      `${c.name} decomposition`
    );
    assert.equal(result.lines.length + result.rejected.length, 1, `${c.name} produced an outcome`);
  }
});

test("streamline WASM matches TS refusals, locator error and pre-aborted signal", opts, async () => {
  const bar = withField(tetBar(2), "V", 3, () => [1, 0, 890]);
  const seeds = { kind: "points" as const, points: [[0.5, 0.5, 0.5] as [number, number, number]] };
  const badCases: [StreamlineParams, RegExp][] = [
    [{ variable: "T", seeds }, /2- or 3-component/],
    [{ variable: "C", seeds }, /Elemental field.*Average field/],
    [{ variable: "nope", seeds }, /Nodal vector fields: V/],
    [{ variable: "V", seeds: { kind: "line", from: [0, 0, 0], to: [1, 0, 0], count: 50 }, maxSeeds: 10 }, /exceed the limit of 10/],
    [{ variable: "V", seeds, stepFraction: 0 }, /stepFraction/],
    [{ variable: "V", seeds, maxSteps: 0 }, /maxSteps/],
    [{ variable: "V", seeds, direction: "sideways" as never }, /direction/],
  ];
  for (const [params, re] of badCases) {
    await assert.rejects(traceStreamlines(bar, params), re);
    await assert.rejects(traceStreamlinesTs(bar, params), re);
  }

  const noCells = withField(
    { ...bar, blocks: [] },
    "V",
    3,
    () => [1, 0, 0]
  );
  const expected = /The mesh has no cell with an interior \(triangle, quad or volume cell\) to interpolate in\./;
  await assert.rejects(traceStreamlines(noCells, { variable: "V", seeds }), expected);
  await assert.rejects(traceStreamlinesTs(noCells, { variable: "V", seeds }), expected);

  const ac = new AbortController();
  ac.abort();
  const cancelled = await traceStreamlines(
    bar,
    { variable: "V", seeds: { kind: "line", from: [0.1, 0.5, 0.5], to: [0.1, 0.9, 0.5], count: 4 } },
    { signal: ac.signal }
  );
  const cancelledTs = await traceStreamlinesTs(
    bar,
    { variable: "V", seeds: { kind: "line", from: [0.1, 0.5, 0.5], to: [0.1, 0.9, 0.5], count: 4 } },
    { signal: ac.signal }
  );
  compareStreamlines(cancelled, cancelledTs, "pre-aborted signal");
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.lines.length, 0);
});
