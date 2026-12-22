/**
 * Reading a time series on several threads: every scan must return exactly what
 * the serial scan returns, whatever breaks on the way (a corrupt step, a missing
 * field, a cancel, a pool that dies), and small series must not start threads.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { writeMdpa } from "../parser/writers/mdpaWriter";
import { writeVtu } from "../parser/writers/vtkXmlWriter";
import { flowDuct } from "./fixtures/shapes";
import { groupVtkFiles, findGroupForFile } from "../parser/vtkFileGroup";
import { TIMELINE_EXTENSIONS } from "../parser/meshFormats";
import { runSeriesScan, serializeGroup, stepsForSource } from "../seriesScanJob";
import type { SeriesScan, SeriesScanSource } from "../seriesScanJob";
import { planForScan, poolSeriesSteps } from "../seriesStepPool";
import { MAX_POOL_WORKERS, WorkerPool, poolSize, transferables } from "../workerPool";
import type { FieldSeries } from "../parser/fieldSeries";

const STEPS = 9;

/** `Duct_0_<n>`: step 4 has no VELOCITY, step 6 is not a mesh. */
function makeSeries(ext: ".mdpa" | ".vtu"): SeriesScanSource {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "series-pool-"));
  for (let n = 1; n <= STEPS; n++) {
    const m = flowDuct({ velocity: () => [n, 0, 0], pressure: (x) => 10 * n - x });
    const kept = n === 4 ? { ...m, fields: m.fields.filter((f) => f.variable !== "VELOCITY") } : m;
    const text = n === 6 ? "<VTKFile broken" : ext === ".mdpa" ? writeMdpa(kept) : writeVtu(kept);
    fs.writeFileSync(path.join(dir, `Duct_0_${n}${ext}`), text);
  }
  const found = findGroupForFile(groupVtkFiles(fs.readdirSync(dir), TIMELINE_EXTENSIONS), `Duct_0_1${ext}`);
  assert.ok(found);
  return { kind: "group", group: serializeGroup(found.group), dir, rank: found.rank, ...(ext === ".mdpa" ? { mdpa: true } : {}) };
}

const SCANS: Record<string, SeriesScan> = {
  field: { kind: "field", spec: { kind: "Nodal", variable: "PRESSURE", entityId: 3 } },
  "field that one step lacks": { kind: "field", spec: { kind: "Nodal", variable: "VELOCITY", entityId: 3 } },
  flow: { kind: "flow", spec: { sections: [{ name: "in", part: "Inlet" }, { name: "out", part: "Outlet" }] } },
  ale: { kind: "ale", spec: { variable: "VELOCITY" } },
  stats: { kind: "stats", spec: { kind: "Nodal", variable: "PRESSURE", startFrame: 1, endFrame: 7 } },
  "shape history": { kind: "shapeHistory", spec: { iso: { field: "PRESSURE", value: 9.5 }, from: 1, stride: 2 } },
  "time extrude": { kind: "timeExtrude", spec: { scale: 1, stride: 2 } },
  modes: { kind: "modes", spec: { variable: "VELOCITY", density: 1000 } },
};

async function outcome(run: () => Promise<unknown>): Promise<unknown> {
  try {
    return await run();
  } catch (err) {
    return `threw ${(err as Error).message}`;
  }
}

for (const ext of [".mdpa", ".vtu"] as const) {
  test(`all seven scans over ${ext} files are the same on 3 threads as on one`, async () => {
    const source = makeSeries(ext);
    for (const [name, scan] of Object.entries(SCANS)) {
      const serial = await outcome(() => runSeriesScan(stepsForSource(source), scan));
      const pooled = poolSeriesSteps(source, stepsForSource(source), { plan: planForScan(scan), workers: 3, minBytes: 0 });
      assert.equal(pooled.workers, 3);
      const parallel = await outcome(() => runSeriesScan(pooled.steps, scan));
      pooled.close();
      assert.deepEqual(parallel, serial, name);
    }
  });
}

test("a window of the series reads its own files", async () => {
  const source = makeSeries(".mdpa");
  const window = stepsForSource(source).slice(2, 5);
  const pooled = poolSeriesSteps(source, window, { offset: 2, workers: 2, minBytes: 0 });
  const series = (await runSeriesScan(pooled.steps, SCANS.field)) as FieldSeries;
  pooled.close();
  assert.deepEqual(series, await runSeriesScan(window, SCANS.field));
});

test("cancelling returns the steps read so far", async () => {
  const source = makeSeries(".mdpa");
  const pooled = poolSeriesSteps(source, stepsForSource(source), { workers: 3, minBytes: 0 });
  const abort = new AbortController();
  const series = (await runSeriesScan(pooled.steps, SCANS.field, {
    signal: abort.signal,
    onProgress: (done) => { if (done === 3) abort.abort(); },
  })) as FieldSeries;
  pooled.close();
  assert.equal(series.cancelled, true);
  assert.equal(series.labels.length, 3);
});

test("a pool that goes away mid-scan falls back to reading here", async () => {
  const source = makeSeries(".mdpa");
  const pooled = poolSeriesSteps(source, stepsForSource(source), { workers: 2, minBytes: 0 });
  const series = await runSeriesScan(pooled.steps, SCANS.field, { onProgress: (done) => { if (done === 2) pooled.close(); } });
  assert.deepEqual(series, await runSeriesScan(stepsForSource(source), SCANS.field));
});

test("small series, single files and one-core machines stay serial", () => {
  const source = makeSeries(".mdpa");
  const steps = stepsForSource(source);
  assert.equal(poolSeriesSteps(source, steps).steps, steps, "small files");
  assert.equal(poolSeriesSteps(undefined, steps, { workers: 4 }).steps, steps, "no file group");
  assert.equal(poolSeriesSteps({ kind: "inFile", fsPath: "x", times: [0, 1] }, steps, { workers: 4 }).steps, steps, "steps inside one file");
  const GB = 2 ** 30;
  assert.equal(poolSize(100, 0, { cores: 1, memory: 64 * GB }), 1);
  assert.equal(poolSize(100, 0, { cores: 32, memory: 64 * GB }), MAX_POOL_WORKERS);
  assert.equal(poolSize(2, 0, { cores: 32, memory: 64 * GB }), 2);
  assert.equal(poolSize(100, GB, { cores: 32, memory: 5 * GB }), 2, "memory limits it");
  assert.equal(poolSize(100, 8 * GB, { cores: 32, memory: 5 * GB }), 1);
});

test("a worker that dies rejects its task and the queue instead of hanging", async () => {
  const script = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pool-")), "die.js");
  fs.writeFileSync(script, `require("node:worker_threads").parentPort.on("message", () => process.exit(3));`);
  const pool = new WorkerPool<number, number>(script, 1);
  const results = await Promise.allSettled([pool.run(1), pool.run(2)]);
  assert.deepEqual(results.map((r) => r.status), ["rejected", "rejected"]);
  await assert.rejects(pool.run(3), /not running/);
});

test("transferables never detaches a buffer the value only borrows from", () => {
  const shared = new Float64Array([1, 2, 3, 4]);
  const value = { whole: new Int32Array([1, 2]), nested: [{ part: shared.subarray(1, 3) }] };
  const buffers = transferables(value);
  structuredClone(value, { transfer: buffers });
  assert.deepEqual([...shared], [1, 2, 3, 4]);
  assert.equal(value.whole.length, 0, "a whole buffer moves");
});
