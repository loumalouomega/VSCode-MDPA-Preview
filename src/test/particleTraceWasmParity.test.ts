import { test } from "node:test";
import assert from "node:assert/strict";
import {
  traceParticles,
  traceParticlesTs,
  type ParticleFrameProvider,
  type ParticleTraceParams,
  type ParticleTraceResult,
} from "../parser/particleTraceHost";
import type { MdpaModel } from "../parser/types";
import { parseMdpaTs } from "../parser/mdpaParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmParticleTracer;
const opts = { skip: available ? false : "mdpa-core WASM with WasmParticleTracer not built" };

function near(a: number, b: number, label: string, tol = 1e-8): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function boxDomainModel(vx: number, vy: number, vz: number, dispX = 0, components: 2 | 3 = 3): MdpaModel {
  const nodeIds = Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const coords = Float32Array.from([
    0, 0, 0,
    4, 0, 0,
    4, 4, 0,
    0, 4, 0,
    0, 0, 1,
    4, 0, 1,
    4, 4, 1,
    0, 4, 1,
  ]);
  const vel = new Float64Array(8 * components);
  const disp = new Float64Array(8 * components);
  for (let i = 0; i < 8; i++) {
    vel[i * components] = vx;
    vel[i * components + 1] = vy;
    if (components === 3) vel[i * components + 2] = vz;
    disp[i * components] = dispX;
  }
  const fields: MdpaModel["fields"] = [
    { kind: "Nodal", variable: "VELOCITY", components, ids: new Int32Array(nodeIds), values: vel },
    ...(dispX !== 0
      ? [{ kind: "Nodal" as const, variable: "MESH_DISPLACEMENT", components, ids: new Int32Array(nodeIds), values: disp }]
      : []),
  ];
  return {
    nodeCount: 8,
    nodeIds,
    coords,
    blocks: [
      {
        kind: "Elements",
        name: "Hexahedra3D8N",
        vtkCellType: 12,
        count: 1,
        stride: 8,
        entityIds: Int32Array.from([1]),
        connectivity: Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8]),
      },
      {
        kind: "Conditions",
        name: "Surface3D4N",
        vtkCellType: 9,
        count: 1,
        stride: 4,
        entityIds: Int32Array.from([10]),
        connectivity: Int32Array.from([1, 4, 8, 5]),
      },
    ],
    subModelParts: [
      {
        name: "Inlet",
        path: "Inlet",
        nodeIds: Int32Array.from([1, 4, 5, 8]),
        elementIds: new Int32Array(0),
        conditionIds: Int32Array.from([10]),
        geometryIds: new Int32Array(0),
        constraintIds: new Int32Array(0),
        children: [],
      },
    ],
    meta: [],
    fields,
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [4, 4, 1] },
  };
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

function withVelocity(m: MdpaModel, components: 2 | 3, fn: (x: number, y: number, z: number) => number[]): MdpaModel {
  const values = new Float64Array(m.nodeCount * components);
  for (let i = 0; i < m.nodeCount; i++) {
    const v = fn(m.coords[i * 3], m.coords[i * 3 + 1], m.coords[i * 3 + 2]);
    for (let k = 0; k < components; k++) values[i * components + k] = v[k];
  }
  const field = {
    kind: "Nodal" as const,
    variable: "VELOCITY",
    components,
    ids: Int32Array.from(m.nodeIds.subarray(0, m.nodeCount)),
    values,
  };
  return { ...m, fields: [...m.fields.filter((f) => f.variable !== "VELOCITY"), field] };
}

function compareResult(got: ParticleTraceResult, want: ParticleTraceResult, label: string): void {
  assert.equal(got.mode, want.mode, `${label}: mode`);
  assert.equal(got.variable, want.variable, `${label}: variable`);
  assert.equal(got.components, want.components, `${label}: components`);
  assert.equal(got.cancelled, want.cancelled, `${label}: cancelled`);
  assert.equal(got.usedMovingMesh, want.usedMovingMesh, `${label}: usedMovingMesh`);
  assert.equal(got.seeds.length, want.seeds.length, `${label}: seeds length`);
  for (let i = 0; i < want.seeds.length; i++) {
    for (let a = 0; a < 3; a++) near(got.seeds[i][a], want.seeds[i][a], `${label}: seed[${i}][${a}]`);
  }
  for (let a = 0; a < 2; a++) near(got.times[a], want.times[a], `${label}: times[${a}]`);
  assert.equal(got.lines.length, want.lines.length, `${label}: lines length`);
  for (let i = 0; i < want.lines.length; i++) {
    const g = got.lines[i];
    const w = want.lines[i];
    assert.equal(g.seedIndex, w.seedIndex, `${label}: line[${i}].seedIndex`);
    assert.equal(g.termination, w.termination, `${label}: line[${i}].termination`);
    assert.equal(g.points.length, w.points.length, `${label}: line[${i}].points.length`);
    assert.equal(g.releaseTime.length, w.releaseTime.length, `${label}: line[${i}].releaseTime.length`);
    assert.equal(g.age.length, w.age.length, `${label}: line[${i}].age.length`);
    assert.equal(g.speed.length, w.speed.length, `${label}: line[${i}].speed.length`);
    assert.equal(g.velocity.length, w.velocity.length, `${label}: line[${i}].velocity.length`);
    assert.ok(g.points instanceof Float64Array && g.releaseTime instanceof Float64Array);
    assert.ok(g.age instanceof Float64Array && g.speed instanceof Float64Array && g.velocity instanceof Float64Array);
    for (let k = 0; k < w.points.length; k++) near(g.points[k], w.points[k], `${label}: line[${i}].points[${k}]`);
    for (let k = 0; k < w.releaseTime.length; k++) {
      near(g.releaseTime[k], w.releaseTime[k], `${label}: line[${i}].releaseTime[${k}]`);
      near(g.age[k], w.age[k], `${label}: line[${i}].age[${k}]`);
      near(g.speed[k], w.speed[k], `${label}: line[${i}].speed[${k}]`);
    }
    for (let k = 0; k < w.velocity.length; k++) near(g.velocity[k], w.velocity[k], `${label}: line[${i}].velocity[${k}]`);
  }
}

async function check(
  provider: () => ParticleFrameProvider,
  params: ParticleTraceParams,
  label: string
): Promise<ParticleTraceResult> {
  const got = await traceParticles(provider(), params);
  const want = await traceParticlesTs(provider(), params);
  compareResult(got, want, label);
  return got;
}

test("particle WASM matches TS for pathlines across rotating frames with progress and lazy frame loads", opts, async () => {
  const frames = [
    boxDomainModel(1, 0, 0),
    boxDomainModel(1, 0, 0),
    boxDomainModel(0, 1, 0),
    boxDomainModel(0, 1, 0),
  ];
  const params: ParticleTraceParams = {
    mode: "pathline",
    variable: "VELOCITY",
    seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] },
    substepsPerFrame: 5,
  };
  const provider = () => {
    const loaded: number[] = [];
    return {
      times: [0, 1, 1.001, 2],
      loadFrame: async (i: number) => {
        loaded.push(i);
        return frames[i];
      },
    };
  };
  const got = await traceParticles(provider(), params);
  const want = await traceParticlesTs(provider(), params);
  compareResult(got, want, "rotating pathline");

  const progressHost: [number, number][] = [];
  const progressTs: [number, number][] = [];
  const loadedHost: number[] = [];
  const loadedTs: number[] = [];
  const providerWith = (loaded: number[]) => ({
    times: [0, 1, 1.001, 2],
    loadFrame: async (i: number) => {
      loaded.push(i);
      return frames[i];
    },
  });
  const resHost = await traceParticles(providerWith(loadedHost), params, { onProgress: (d, t) => progressHost.push([d, t]) });
  const resTs = await traceParticlesTs(providerWith(loadedTs), params, { onProgress: (d, t) => progressTs.push([d, t]) });
  compareResult(resHost, resTs, "rotating pathline progress");
  assert.deepEqual(progressHost, progressTs);
  assert.deepEqual(loadedHost, loadedTs);
  assert.deepEqual(loadedHost, [0, 1, 2, 3]);
  assert.equal(resHost.lines.length, 1);
  const pts = resHost.lines[0].points;
  const n = pts.length / 3;
  assert.ok(Math.abs(pts[(n - 1) * 3] - 1.5) < 0.05);
  assert.ok(Math.abs(pts[(n - 1) * 3 + 1] - 1.5) < 0.05);
});

test("particle WASM matches TS for streaklines, moving meshes and 2-component surface flows", opts, async () => {
  const steady = boxDomainModel(1, 0.5, 0);
  const streak = await check(
    () => ({ times: [0, 1, 2], loadFrame: async () => steady }),
    {
      mode: "streakline",
      variable: "VELOCITY",
      seeds: { kind: "points", points: [[0.5, 0.5, 0.5], [9, 0, 0]] },
      substepsPerFrame: 8,
      releaseCount: 6,
    },
    "steady streakline"
  );
  assert.equal(streak.lines.length, 1);
  assert.equal(streak.lines[0].points.length / 3, 6);
  assert.ok(Math.abs(streak.lines[0].age[0] - 2) < 1e-6);
  assert.ok(Math.abs(streak.lines[0].age[5]) < 1e-6);

  const moved0 = boxDomainModel(1, 0, 0, 10);
  const moved1 = boxDomainModel(1, 0, 0, 10);
  const movedFrames = [moved0, moved1];
  const moved = await check(
    () => ({ times: [0, 1], loadFrame: async (i) => movedFrames[i] }),
    {
      mode: "pathline",
      variable: "VELOCITY",
      seeds: { kind: "points", points: [[11, 1, 0.5]] },
      substepsPerFrame: 4,
    },
    "moving mesh pathline"
  );
  assert.equal(moved.usedMovingMesh, true);
  assert.equal(moved.lines.length, 1);
  assert.ok(Math.abs(moved.lines[0].points[moved.lines[0].points.length - 3] - 12) < 1e-3);

  const surfaceFrames = [
    withVelocity(plane(10, 2), 2, (x, y) => [-y, x, 0]),
    withVelocity(plane(10, 2), 2, (x, y) => [-y, 0.8 * x, 0]),
  ];
  const surface = await check(
    () => ({ times: [0, 1], loadFrame: async (i) => surfaceFrames[i] }),
    {
      mode: "pathline",
      variable: "VELOCITY",
      seeds: { kind: "points", points: [[1, 0, 0], [0, 0.5, 0]] },
      substepsPerFrame: 6,
    },
    "2-component surface pathline"
  );
  assert.equal(surface.components, 2);
  assert.equal(surface.lines.length, 2);
  const surfaceStreak = await check(
    () => ({ times: [0, 1], loadFrame: async (i) => surfaceFrames[i] }),
    {
      mode: "streakline",
      variable: "VELOCITY",
      seeds: { kind: "points", points: [[0.5, 0.5, 0]] },
      substepsPerFrame: 4,
      releaseCount: 5,
    },
    "2-component surface streakline"
  );
  assert.equal(surfaceStreak.components, 2);
});

test("particle WASM matches TS for missing data, left-domain ends, seed kinds and pre-aborted runs", opts, async () => {
  const box = boxDomainModel(2, 0, 0);
  const missingFrames = [box, box, (() => {
    const m = boxDomainModel(2, 0, 0);
    return {
      ...m,
      fields: m.fields.map((f) => f.variable === "VELOCITY" ? { ...f, values: new Float64Array(f.values.length).fill(NaN) } : f),
    };
  })()];
  const missing = await check(
    () => ({ times: [0, 1, 2], loadFrame: async (i) => missingFrames[i] }),
    {
      mode: "pathline",
      variable: "VELOCITY",
      seeds: { kind: "points", points: [[0.5, 0.5, 0.5], [8, 0, 0]] },
      substepsPerFrame: 2,
    },
    "missing mid-run and outside seed"
  );
  assert.equal(missing.lines.length, 1);
  assert.equal(missing.lines[0].seedIndex, 0);
  assert.equal(missing.lines[0].termination, 4);
  assert.equal(missing.lines[0].points.length / 3, 3);

  const leaving = await check(
    () => ({ times: [0, 1], loadFrame: async () => box }),
    {
      mode: "pathline",
      variable: "VELOCITY",
      seeds: { kind: "line", from: [0.5, 0.5, 0.5], to: [3.5, 0.5, 0.5], count: 2 },
      substepsPerFrame: 5,
    },
    "line seeds leaving the domain"
  );
  assert.equal(leaving.lines.length, 2);
  assert.ok(leaving.lines.some((l) => l.termination === 0));

  const faceSeeds = await check(
    () => ({ times: [0, 1], loadFrame: async () => box }),
    {
      mode: "pathline",
      variable: "VELOCITY",
      seeds: { kind: "partFaces", path: "Inlet", count: 3, seed: 42 },
      substepsPerFrame: 2,
    },
    "partFaces seeds"
  );
  assert.equal(faceSeeds.seeds.length, 3);
  const partSeeds = await check(
    () => ({ times: [0, 1], loadFrame: async () => box }),
    {
      mode: "streakline",
      variable: "VELOCITY",
      seeds: { kind: "part", path: "Inlet" },
      substepsPerFrame: 2,
      releaseCount: 3,
    },
    "part seeds"
  );
  assert.equal(partSeeds.seeds.length, 4);

  const ac = new AbortController();
  ac.abort();
  const before = JSON.stringify(box);
  const pre = await check(
    () => ({ times: [0, 1], loadFrame: async () => box }),
    { mode: "pathline", variable: "VELOCITY", seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] }, substepsPerFrame: 4 },
    "pre-aborted base check"
  );
  assert.equal(pre.lines.length, 1);
  const preAborted = await traceParticles(
    { times: [0, 1], loadFrame: async () => box },
    { mode: "pathline", variable: "VELOCITY", seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] }, substepsPerFrame: 4 },
    { signal: ac.signal }
  );
  const preAbortedTs = await traceParticlesTs(
    { times: [0, 1], loadFrame: async () => box },
    { mode: "pathline", variable: "VELOCITY", seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] }, substepsPerFrame: 4 },
    { signal: ac.signal }
  );
  compareResult(preAborted, preAbortedTs, "pre-aborted pathline");
  assert.equal(preAborted.cancelled, true);
  assert.equal(preAborted.lines.length, 0);
  assert.equal(JSON.stringify(box), before, "input model was mutated");
});

test("particle WASM matches TS for mid-run cancellation", opts, async () => {
  const frames = [boxDomainModel(1, 0, 0), boxDomainModel(1, 0, 0), boxDomainModel(0, 1, 0)];
  const runWithAbort = async (trace: typeof traceParticles) => {
    const ac = new AbortController();
    const progress: number[] = [];
    const result = await trace(
      { times: [0, 1, 2], loadFrame: async (i) => frames[i] },
      {
        mode: "pathline",
        variable: "VELOCITY",
        seeds: { kind: "line", from: [0.5, 0.5, 0.5], to: [0.5, 0.8, 0.5], count: 4 },
        substepsPerFrame: 5,
      },
      {
        signal: ac.signal,
        onProgress: (done) => {
          progress.push(done);
          if (done >= 3) ac.abort();
        },
      }
    );
    return { result, progress };
  };
  const host = await runWithAbort(traceParticles);
  const ts = await runWithAbort(traceParticlesTs);
  compareResult(host.result, ts.result, "mid-run cancellation");
  assert.deepEqual(host.progress, ts.progress);
  assert.equal(host.result.cancelled, true);
  assert.ok(host.result.lines.length > 0 && host.result.lines.length <= 4);
});

test("particle WASM matches TS refusals and locator errors", opts, async () => {
  const box = boxDomainModel(1, 0, 0);
  const boxExtra: MdpaModel = {
    ...box,
    fields: [
      ...box.fields,
      { kind: "Nodal", variable: "T", components: 1, ids: Int32Array.from(box.nodeIds), values: new Float64Array(8) },
      { kind: "Elemental", variable: "C", components: 1, ids: Int32Array.from([1]), values: Float64Array.from([1]) },
    ],
  };
  const provider = () => ({ times: [0, 1], loadFrame: async () => box });
  const providerExtra = () => ({ times: [0, 1], loadFrame: async () => boxExtra });
  const base: ParticleTraceParams = {
    mode: "pathline",
    variable: "VELOCITY",
    seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] },
  };
  const badProviders: [ParticleFrameProvider, ParticleTraceParams, RegExp][] = [
    [{ times: [0], loadFrame: async () => box }, base, /at least 2 frames/],
    [{ times: [0, 1, 1], loadFrame: async () => box }, base, /strictly increasing/],
    [provider(), { ...base, substepsPerFrame: 0 }, /substepsPerFrame/],
    [provider(), { ...base, substepsPerFrame: 1001 }, /substepsPerFrame/],
    [provider(), { ...base, substepsPerFrame: 1.5 }, /substepsPerFrame/],
    [provider(), { ...base, maxSeeds: 0 }, /maxSeeds/],
    [provider(), { ...base, maxSeeds: 10001 }, /maxSeeds/],
    [providerExtra(), { ...base, variable: "T" }, /2- or 3-component/],
    [providerExtra(), { ...base, variable: "C" }, /Elemental field.*Average field/],
    [providerExtra(), { ...base, variable: "NOPE" }, /Nodal vector fields: VELOCITY/],
    [provider(), { ...base, mode: "streakline", releaseCount: 1 }, /releaseCount must be an integer of at least 2/],
  ];
  for (const [prov, params, re] of badProviders) {
    await assert.rejects(traceParticles(prov, params), re);
    await assert.rejects(traceParticlesTs(prov, params), re);
  }

  const noCells = { ...box, blocks: [] };
  const noCellProvider = () => ({ times: [0, 1], loadFrame: async () => noCells });
  const expected = /The mesh has no cell with an interior \(triangle, quad or volume cell\) to interpolate in\./;
  await assert.rejects(traceParticles(noCellProvider(), base), expected);
  await assert.rejects(traceParticlesTs(noCellProvider(), base), expected);

  // releaseCount validation happens after frame 0 loads and seeds resolve.
  let loaded = 0;
  await assert.rejects(
    traceParticles(
      { times: [0, 1], loadFrame: async () => { loaded++; return box; } },
      { ...base, mode: "streakline", releaseCount: 1 }
    ),
    /releaseCount/
  );
  assert.equal(loaded, 1);
});
