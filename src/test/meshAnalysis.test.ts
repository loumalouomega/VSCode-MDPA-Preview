import assert from "node:assert/strict";
import test from "node:test";

import { MeshAnalysisMessage, runMeshAnalysis } from "../meshAnalysis";
import { probeAlongPath } from "../parser/pathProbe";
import { parseMdpa } from "../parser/mdpaParser";
import { MdpaModel } from "../parser/types";
import { flowDuct } from "./fixtures/shapes";

const model = (t: string): MdpaModel => {
  const r = parseMdpa(t) as unknown as { model?: MdpaModel };
  return (r.model ?? (r as unknown as MdpaModel)) as MdpaModel;
};

/** Two triangles over the unit square with T = x + 2y. */
const SQUARE =
  "Begin Nodes\n1 0 0 0\n2 1 0 0\n3 1 1 0\n4 0 1 0\nEnd Nodes\nBegin Elements Element2D3N\n1 0 1 2 3\n2 0 1 3 4\nEnd Elements\n" +
  "Begin NodalData T\n1 0 0\n2 0 1\n3 0 3\n4 0 2\nEnd NodalData\n";

const msg = (kind: string, extra: Record<string, unknown> = {}): MeshAnalysisMessage => ({
  type: "meshAnalysis",
  kind,
  ...extra,
} as MeshAnalysisMessage);

test("the probe analysis matches a direct probeAlongPath call for the same endpoints", async () => {
  const m = model(SQUARE);
  const direct = await probeAlongPath(m, { points: [[0, 0, 0], [1, 1, 0]], samples: 5, variable: "T" });
  const r = await runMeshAnalysis(msg("probe", { points: [[0, 0, 0], [1, 1, 0]], samples: 5, variable: "T", seq: 7 }), m);
  assert.equal(r.type, "meshAnalysisResult");
  assert.equal(r.kind, "probe");
  assert.equal(r.seq, 7, "the seq echo is what a stale-reply guard keys on");
  const probe = r.probe as typeof direct;
  assert.equal(probe.rows.length, direct.rows.length);
  for (let i = 0; i < probe.rows.length; i++) {
    assert.ok(Math.abs(probe.rows[i].values[0]! - direct.rows[i].values[0]!) < 1e-12);
    assert.ok(Math.abs(probe.rows[i].distance - direct.rows[i].distance) < 1e-12);
  }
  assert.equal(probe.columns.join(","), direct.columns.join(","));
});

test("a path leaving the mesh is a null-gap on the reply, never a fabricated value", async () => {
  const r = await runMeshAnalysis(msg("probe", { points: [[0.5, 0.5, 0], [3, 0.5, 0]], samples: 6, variable: "T" }), model(SQUARE));
  const probe = r.probe as { rows: { values: (number | null)[] }[]; covered: number; uncovered: number };
  assert.ok(probe.covered > 0 && probe.uncovered > 0);
  assert.ok(probe.rows[probe.rows.length - 1].values[0] === null);
});

test("a sample between the two endpoints is exact for a linear field", async () => {
  const r = await runMeshAnalysis(msg("probe", { points: [[0, 0, 0], [1, 1, 0]], samples: 3, variable: "T" }), model(SQUARE));
  const probe = r.probe as { rows: { values: (number | null)[] }[] };
  assert.ok(Math.abs(probe.rows[1].values[0]! - 1.5) < 1e-6, "T(0.5,0.5) = 1.5");
});

test("refusals and the no-model case arrive as a `message`, never an exception", async () => {
  const noModel = await runMeshAnalysis(msg("probe", { points: [[0, 0, 0], [1, 1, 0]], variable: "T" }), undefined);
  assert.match(String(noModel.message), /No mesh is loaded/);
  const noPoints = await runMeshAnalysis(msg("probe", { variable: "T" }), model(SQUARE));
  assert.match(String(noPoints.message), /at least two path points/);
  const noVariable = await runMeshAnalysis(msg("probe", { points: [[0, 0, 0], [1, 1, 0]] }), model(SQUARE));
  assert.match(String(noVariable.message), /Pick a field/);
  const unknownField = await runMeshAnalysis(msg("probe", { points: [[0, 0, 0], [1, 1, 0]], variable: "NOPE" }), model(SQUARE));
  assert.match(String(unknownField.message), /No nodal field/);
  const outOfRange = await runMeshAnalysis(msg("probe", { points: [[0, 0, 0], [1, 1, 0]], samples: 1, variable: "T" }), model(SQUARE));
  assert.match(String(outOfRange.message), /samples/);
});

test("the streamlines analysis traces the current frame and echoes seq on success, refusal and failure", async () => {
  const flow =
    SQUARE.replace("Begin NodalData T", "Begin NodalData V\n1 0 (1,0,0)\n2 0 (1,0,0)\n3 0 (1,0,0)\n4 0 (1,0,0)\nEnd NodalData\nBegin NodalData T");
  const m = model(flow);
  const ok = await runMeshAnalysis(msg("streamlines", { variable: "V", seeds: { kind: "points", points: [[0.1, 0.5, 0]] }, seq: 3 }), m);
  assert.equal(ok.kind, "streamlines");
  assert.equal(ok.seq, 3);
  const sl = ok.streamlines as { lineCount: number; points: Float32Array; lines: Uint32Array; speed: Float32Array };
  assert.equal(sl.lineCount, 1);
  assert.equal(sl.points.length / 3, sl.speed.length);
  assert.equal(sl.lines[0], sl.speed.length);
  assert.match(String(ok.summary), /1 streamline of "V"/);

  const noSeeds = await runMeshAnalysis(msg("streamlines", { variable: "V", seq: 4 }), m);
  assert.match(String(noSeeds.message), /where to seed/);
  assert.equal(noSeeds.seq, 4);
  const noVar = await runMeshAnalysis(msg("streamlines", { seeds: { kind: "points", points: [[0, 0, 0]] }, seq: 5 }), m);
  assert.match(String(noVar.message), /Nodal vector field/);
  const scalar = await runMeshAnalysis(msg("streamlines", { variable: "T", seeds: { kind: "points", points: [[0.5, 0.5, 0]] }, seq: 6 }), m);
  assert.match(String(scalar.message), /2- or 3-component/);
  assert.equal(scalar.seq, 6, "a delayed failure is still attributable to its request");
});

test("the streamlines analysis forwards signal and progress to its trace runner", async () => {
  const flow =
    SQUARE.replace("Begin NodalData T", "Begin NodalData V\n1 0 (1,0,0)\n2 0 (1,0,0)\n3 0 (1,0,0)\n4 0 (1,0,0)\nEnd NodalData\nBegin NodalData T");
  const m = model(flow);
  const seen: [number, number][] = [];
  const seeds = { kind: "points" as const, points: [[0.1, 0.5, 0] as [number, number, number], [0.2, 0.5, 0] as [number, number, number]] };
  const ok = await runMeshAnalysis(msg("streamlines", { variable: "V", seeds, seq: 9 }), m, {
    onProgress: (done, total) => seen.push([done, total]),
  });
  assert.equal(ok.kind, "streamlines");
  assert.deepEqual(seen[seen.length - 1], [2, 2], "per-seed progress reaches the panel");
  // A pre-aborted signal resolves the partial (here empty) result flagged as cancelled.
  const abort = new AbortController();
  abort.abort();
  const cancelled = await runMeshAnalysis(msg("streamlines", { variable: "V", seeds, seq: 10 }), m, { signal: abort.signal });
  assert.match(String(cancelled.summary), /cancelled/);
  assert.equal(cancelled.seq, 10);
});

test("the flowBalance analysis reports the flux of the current frame and echoes seq on success, refusal and failure", async () => {
  const m = flowDuct({ velocity: () => [2, 0, 0], pressure: (x) => 10 - x });
  const spec = { sections: [{ name: "in", part: "Inlet" }, { name: "out", part: "Outlet" }], pressureDrop: { from: "in", to: "out" } };
  const ok = await runMeshAnalysis(msg("flowBalance", { flow: spec, seq: 4 }), m);
  assert.equal(ok.kind, "flowBalance");
  assert.equal(ok.seq, 4);
  const flow = ok.flow as { sections: { flux: number }[]; netFlux: number; pressureDrop: { value: number } };
  assert.ok(Math.abs(flow.sections[0].flux + 2) < 1e-9 && Math.abs(flow.sections[1].flux - 2) < 1e-9);
  assert.ok(Math.abs(flow.netFlux) < 1e-9);
  assert.ok(Math.abs(flow.pressureDrop.value - 2) < 1e-9);
  assert.match(ok.summary as string, /net/);

  const noSpec = await runMeshAnalysis(msg("flowBalance", { seq: 5 }), m);
  assert.equal(noSpec.seq, 5);
  assert.match(noSpec.message as string, /Choose the sections/);
  // A failure carries its tag too, so a delayed error cannot be mistaken for the current request's.
  const bad = await runMeshAnalysis(msg("flowBalance", { flow: { sections: [{ part: "Nope" }] }, seq: 6 }), m);
  assert.equal(bad.seq, 6);
  assert.match(bad.message as string, /No SubModelPart "Nope"/);
  assert.equal(bad.flow, undefined);
});

test("the probe analysis hands its signal to the probe runner and keeps seq on a cancelled run", async () => {
  const m = model(SQUARE);
  const seen: { samples?: number; signal?: AbortSignal }[] = [];
  const abort = new AbortController();
  const runner = async (_m: MdpaModel, params: { samples?: number }, o?: { signal?: AbortSignal }) => {
    seen.push({ samples: params.samples, signal: o?.signal });
    throw new Error("cancelled");
  };
  const r = await runMeshAnalysis(msg("probe", { points: [[0, 0, 0], [1, 1, 0]], samples: 7, variable: "T", seq: 21 }), m, {
    probeRunner: runner as never,
    signal: abort.signal,
  });
  assert.equal(seen[0].samples, 7);
  assert.equal(seen[0].signal, abort.signal);
  assert.equal(r.cancelled, true);
  assert.equal(r.seq, 21);
  assert.equal(r.message, undefined);
});

test("hot spots take several finer meshes, separated by semicolons", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "hot-"));
  const files = await Promise.all([10, 20].map(async (peak, i) => {
    const file = path.join(dir, `fine${i}.mdpa`);
    await fs.writeFile(file, SQUARE.replace("3 0 3\n", `3 0 ${peak}\n`));
    return file;
  }));
  const r = await runMeshAnalysis(msg("hotSpots", { variable: "T", path: files.join(" ; ") }), model(SQUARE));
  const spot = (r.report as { hotSpots: { refined?: (number | null)[] }[] }).hotSpots[0];
  assert.deepEqual(spot.refined, [10, 20]);
});
