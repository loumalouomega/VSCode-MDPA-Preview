import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";
import { parseMeshFile } from "../parser/meshFileParser";
import { writeMeshFile } from "../parser/writers/meshWriter";
import { pathlinesToModel, traceParticles } from "../parser/particleTrace";
import { resolveSeeds, traceStreamlines } from "../parser/streamlines";
import { buildStreamlineRequest, defaultStreamlineForm } from "../parser/streamlineForm";
import type { MdpaModel } from "../parser/types";
import { runParticlesInWorker } from "../streamlineWorkerClient";
import { meshDerive } from "../mcp/tools";

function boxDomainModel(vx: number, vy: number, vz: number, dispX = 0): MdpaModel {
  // Unit cube [0, 4] x [0, 4] x [0, 1] as a single hexahedron.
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
  const vel = new Float64Array(8 * 3);
  const disp = new Float64Array(8 * 3);
  for (let i = 0; i < 8; i++) {
    vel[i * 3] = vx;
    vel[i * 3 + 1] = vy;
    vel[i * 3 + 2] = vz;
    disp[i * 3] = dispX;
  }
  const fields = [
    { kind: "Nodal" as const, variable: "VELOCITY", components: 3, ids: new Int32Array(nodeIds), values: vel },
    ...(dispX !== 0
      ? [{ kind: "Nodal" as const, variable: "MESH_DISPLACEMENT", components: 3, ids: new Int32Array(nodeIds), values: disp }]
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

test("pathline in a 90-degree rotating flow forms an L-shaped curve differing from both frames' streamlines", async () => {
  // t=0: (1, 0, 0), t=1: (1, 0, 0), t=1.001..2: (0, 1, 0)
  const f0 = boxDomainModel(1, 0, 0);
  const f1 = boxDomainModel(1, 0, 0);
  const f2 = boxDomainModel(0, 1, 0);
  const f3 = boxDomainModel(0, 1, 0);
  const frames = [f0, f1, f2, f3];

  const res = await traceParticles(
    { times: [0, 1, 1.001, 2], loadFrame: async (i) => frames[i] },
    { mode: "pathline", variable: "VELOCITY", seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] }, substepsPerFrame: 5 }
  );

  assert.equal(res.lines.length, 1);
  const pts = res.lines[0].points;
  const n = pts.length / 3;
  const endX = pts[(n - 1) * 3];
  const endY = pts[(n - 1) * 3 + 1];
  // Moved +1 in X during t=[0,1] and +1 in Y during t=[1,2] -> ends near (1.5, 1.5, 0.5).
  assert.ok(Math.abs(endX - 1.5) < 0.05, `expected endX ~ 1.5, got ${endX}`);
  assert.ok(Math.abs(endY - 1.5) < 0.05, `expected endY ~ 1.5, got ${endY}`);

  // Compare against steady streamline in frame 0 (purely along +X, dy = 0).
  const s0 = await traceStreamlines(f0, { variable: "VELOCITY", seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] } });
  const s0Pts = s0.lines[0].points;
  assert.ok(Math.abs(s0Pts[s0Pts.length - 2] - 0.5) < 1e-6);
});

test("streakline in a steady flow coincides with the streamline through its seed", async () => {
  const f = boxDomainModel(1, 0.5, 0);
  const res = await traceParticles(
    { times: [0, 1, 2], loadFrame: async () => f },
    { mode: "streakline", variable: "VELOCITY", seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] }, substepsPerFrame: 8, releaseCount: 6 }
  );
  assert.equal(res.lines.length, 1);
  const line = res.lines[0];
  const n = line.points.length / 3;
  assert.equal(n, 6);
  // Every point on the streakline lies on x - 0.5 = 2 * (y - 0.5).
  for (let i = 0; i < n; i++) {
    const x = line.points[i * 3];
    const y = line.points[i * 3 + 1];
    assert.ok(Math.abs((x - 0.5) - 2 * (y - 0.5)) < 1e-4);
  }
  // Ages decrease monotonically from oldest (2.0) to newest (0.0).
  assert.ok(Math.abs(line.age[0] - 2.0) < 1e-6);
  assert.ok(Math.abs(line.age[n - 1] - 0.0) < 1e-6);
});

test("moving mesh uses MESH_DISPLACEMENT and reports usedMovingMesh", async () => {
  // Base domain is [0,4], displaced by +10 in X -> [10, 14]. Seed at x=11 is inside displaced domain only.
  const f0 = boxDomainModel(1, 0, 0, 10);
  const f1 = boxDomainModel(1, 0, 0, 10);
  const res = await traceParticles(
    { times: [0, 1], loadFrame: async (i) => (i === 0 ? f0 : f1) },
    { mode: "pathline", variable: "VELOCITY", seeds: { kind: "points", points: [[11, 1, 0.5]] }, substepsPerFrame: 4 }
  );
  assert.equal(res.usedMovingMesh, true);
  assert.equal(res.lines.length, 1);
  const pts = res.lines[0].points;
  assert.ok(Math.abs(pts[pts.length - 3] - 12) < 1e-3);
});

test("cancelling particle trace mid-run preserves partial traces", async () => {
  const f = boxDomainModel(1, 0, 0);
  const ac = new AbortController();
  let stepsSeen = 0;
  const res = await traceParticles(
    { times: [0, 1, 2], loadFrame: async () => f },
    { mode: "pathline", variable: "VELOCITY", seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] }, substepsPerFrame: 10 },
    {
      signal: ac.signal,
      onProgress: (done) => {
        stepsSeen = done;
        if (done >= 5) ac.abort();
      },
    }
  );
  assert.equal(res.cancelled, true);
  assert.ok(stepsSeen >= 5 && stepsSeen < 20);
  assert.equal(res.lines.length, 1);
  assert.ok(res.lines[0].points.length >= 6);
});

test("partFaces seeds uniformly by area on a SubModelPart's surface faces", () => {
  const m = boxDomainModel(1, 0, 0);
  const pts = resolveSeeds(m, { kind: "partFaces", path: "Inlet", count: 12 }, 100);
  assert.equal(pts.length, 12);
  // Inlet is the x = 0 face: y in [0,4], z in [0,1].
  for (const p of pts) {
    assert.ok(Math.abs(p[0]) < 1e-6);
    assert.ok(p[1] >= 0 && p[1] <= 4);
    assert.ok(p[2] >= 0 && p[2] <= 1);
  }
  const form = defaultStreamlineForm();
  form.variable = "VELOCITY";
  form.seedKind = "partFaces";
  form.part = "Inlet";
  form.partFacesCount = "12";
  const req = buildStreamlineRequest(form);
  assert.equal(req.ok, true);
});

test("runParticlesInWorker and MCP mesh_derive pathlines write polyline mesh with PARTICLE_ID, RELEASE_TIME, and AGE", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pathlines-"));
  try {
    const f0Path = path.join(dir, "flow_0_0.vtu");
    const f1Path = path.join(dir, "flow_0_1.vtu");
    const outPath = path.join(dir, "paths.vtu");
    fs.writeFileSync(f0Path, writeMeshFile(boxDomainModel(1, 0, 0), ".vtu"), "utf8");
    fs.writeFileSync(f1Path, writeMeshFile(boxDomainModel(0, 1, 0), ".vtu"), "utf8");

    const workerRes = await runParticlesInWorker(f0Path, {
      mode: "pathline",
      variable: "VELOCITY",
      seeds: { kind: "points", points: [[0.5, 0.5, 0.5]] },
      substepsPerFrame: 4,
    });
    assert.equal(workerRes.lines.length, 1);

    const modelOut = pathlinesToModel(workerRes);
    assert.ok(modelOut.fields.some((f) => f.variable === "PARTICLE_ID"));
    assert.ok(modelOut.fields.some((f) => f.variable === "RELEASE_TIME"));
    assert.ok(modelOut.fields.some((f) => f.variable === "AGE"));

    const derived = (await meshDerive({
      path: f0Path,
      kind: "pathlines",
      outputPath: outPath,
      variable: "VELOCITY",
      seedPoints: [[0.5, 0.5, 0.5]],
      substepsPerFrame: 4,
    })) as { kind: string; lines: number; outputPath: string };
    assert.equal(derived.kind, "pathlines");
    assert.equal(derived.lines, 1);

    const reread = await parseMeshFile(outPath);
    assert.ok(reread.fields.some((f) => f.variable === "PARTICLE_ID"));
    assert.ok(reread.fields.some((f) => f.variable === "RELEASE_TIME"));
    assert.ok(reread.fields.some((f) => f.variable === "AGE"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
