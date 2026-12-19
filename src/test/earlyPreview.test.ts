/** Early level-of-detail preview host path (roadmap item 2). */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import {
  buildLodPreviewMessage,
  createEarlyPreviewRun,
  EARLY_LOD_MIN_BYTES,
  postLodPreview,
  PREVIEW_SAMPLE_MAX_CELLS,
  shouldStreamEarlyLod,
  type PreviewLodRunner,
} from "../earlyPreviewHost";
import { runStreamedMdpaPreview } from "../mdpaPreviewHost";
import { parseMdpaFile, parseMdpaFileTs, type MdpaPartialParseInfo } from "../parser/mdpaParser";
import type { LodSurface } from "../parser/lodSurface";
import type { MdpaModel } from "../parser/types";

function withTmp(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mdpa-early-preview-"));
  return fn(dir).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

function writeHexGrid(p: string, n: number): void {
  const fd = fs.openSync(p, "w");
  const idx = (i: number, j: number, k: number) => i + j * (n + 1) + k * (n + 1) * (n + 1) + 1;
  fs.writeSync(fd, "Begin Nodes\n");
  for (let k = 0; k <= n; k++) {
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) fs.writeSync(fd, `${idx(i, j, k)} ${i} ${j} ${k}\n`);
    }
  }
  fs.writeSync(fd, "End Nodes\nBegin Elements Element3D8N\n");
  let c = 1;
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++, c++) {
        const q = [
          idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
          idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
        ];
        fs.writeSync(fd, `${c} 0 ${q.join(" ")}\n`);
      }
    }
  }
  fs.writeSync(fd, "End Elements\n");
  fs.closeSync(fd);
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const LOD: LodSurface = {
  points: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
  triangles: new Uint32Array([0, 1, 2]),
  sourceFaces: 12,
  keptFaces: 1,
  skin: true,
};

test("early preview gating and message shape", () => {
  assert.equal(shouldStreamEarlyLod(EARLY_LOD_MIN_BYTES - 1), false);
  assert.equal(shouldStreamEarlyLod(EARLY_LOD_MIN_BYTES), true);
  assert.equal(shouldStreamEarlyLod(Number.NaN), false);
  const msg = buildLodPreviewMessage(LOD, {
    bytesRead: 100,
    totalBytes: 400,
    partialCells: 500,
    streamed: true,
    complete: true,
  });
  assert.equal(msg.type, "lodPreview");
  assert.equal(msg.points, LOD.points);
  assert.equal(msg.triangles, LOD.triangles);
  assert.equal(msg.sourceFaces, 12);
  assert.equal(msg.keptFaces, 1);
  assert.equal(msg.skin, true);
  assert.equal(msg.streamed, true);
  assert.equal(msg.complete, true);
});

test("createEarlyPreviewRun posts once, and finish/cancel suppress late worker results", async () => {
  const posted: Record<string, unknown>[] = [];
  const calls: { model: MdpaModel; signal: AbortSignal }[] = [];
  const pending = deferred<LodSurface>();
  const runner: PreviewLodRunner = (model, _ratio, signal) => {
    calls.push({ model, signal });
    return pending.promise;
  };
  const run = createEarlyPreviewRun({ post: (m) => posted.push(m), lodRunner: runner });
  const model = { blocks: [] } as unknown as MdpaModel;
  run.offer(model, { bytesRead: 10, totalBytes: 100, cells: 2 });
  run.offer(model, { bytesRead: 20, totalBytes: 100, cells: 4 }); // ignored
  assert.equal(calls.length, 1);
  pending.resolve(LOD);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(posted.length, 1);
  assert.equal(posted[0].type, "lodPreview");
  assert.equal(posted[0].bytesRead, 10);
  assert.equal(posted[0].totalBytes, 100);
  assert.equal(posted[0].partialCells, 2);

  // Finish before the worker answers: aborted and never posted.
  const posted2: Record<string, unknown>[] = [];
  const pending2 = deferred<LodSurface>();
  let signal2: AbortSignal | undefined;
  const run2 = createEarlyPreviewRun({
    post: (m) => posted2.push(m),
    lodRunner: (_m, _r, signal) => {
      signal2 = signal;
      return pending2.promise;
    },
  });
  run2.offer(model, { bytesRead: 5, totalBytes: 100, cells: 1 });
  run2.finish();
  assert.equal(signal2?.aborted, true);
  pending2.resolve(LOD);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(posted2.length, 0);
  run2.offer(model, { bytesRead: 6, totalBytes: 100, cells: 1 }); // after finish ignored
  assert.equal(posted2.length, 0);

  // Cancel too, and a worker rejection is not surfaced once done.
  const errors: unknown[] = [];
  const pending3 = deferred<LodSurface>();
  let signal3: AbortSignal | undefined;
  const run3 = createEarlyPreviewRun({
    post: (m) => posted2.push(m),
    lodRunner: (_m, _r, signal) => {
      signal3 = signal;
      return pending3.promise;
    },
    onError: (e) => errors.push(e),
  });
  run3.offer(model, { bytesRead: 1, totalBytes: 100, cells: 1 });
  run3.cancel();
  assert.equal(signal3?.aborted, true);
  pending3.reject(new Error("late boom"));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(posted2.length, 0);
  assert.equal(errors.length, 0);

  // An active worker failure goes through onError and leaves the parse alone.
  let failed!: () => void;
  const run4 = createEarlyPreviewRun({
    post: (m) => posted2.push(m),
    lodRunner: () => Promise.reject(new Error("preview boom")),
    onError: (e) => {
      errors.push(e);
      failed?.();
    },
  });
  const errorSeen = new Promise<void>((resolve) => { failed = resolve; });
  run4.offer(model);
  await errorSeen;
  assert.equal(posted2.length, 0);
  assert.equal((errors[0] as Error).message, "preview boom");
});

test("postLodPreview reports abort and failure distinctly", async () => {
  const model = { blocks: [] } as unknown as MdpaModel;
  const posted: Record<string, unknown>[] = [];
  const ac = new AbortController();
  ac.abort();
  let called = false;
  assert.equal(
    await postLodPreview(model, { streamed: true }, {
      post: (m) => posted.push(m),
      lodRunner: async () => { called = true; return LOD; },
      signal: ac.signal,
    }),
    false
  );
  assert.equal(called, false);

  const ac2 = new AbortController();
  const pending = deferred<LodSurface>();
  const p = postLodPreview(model, { streamed: true }, {
    post: (m) => posted.push(m),
    lodRunner: () => pending.promise,
    signal: ac2.signal,
  });
  ac2.abort();
  pending.resolve(LOD);
  assert.equal(await p, false);
  assert.equal(posted.length, 0);

  await assert.rejects(
    postLodPreview(model, {}, {
      post: (m) => posted.push(m),
      lodRunner: async () => { throw new Error("boom"); },
    }),
    /boom/
  );
  assert.equal(
    await postLodPreview(model, { streamed: true, complete: true }, {
      post: (m) => posted.push(m),
      lodRunner: async () => LOD,
    }),
    true
  );
  assert.equal(posted.length, 1);
  assert.equal(posted[0].streamed, true);
});

test("streaming MDPA parse emits one bounded partial snapshot before the full model", async () => {
  await withTmp(async (dir) => {
    const p = path.join(dir, "grid.mdpa");
    writeHexGrid(p, 20);
    const events: string[] = [];
    const partials: { model: MdpaModel; info: MdpaPartialParseInfo }[] = [];
    const full = await parseMdpaFile(p, undefined, undefined, {
      partial: {
        maxCells: 500,
        fractions: [0.1, 0.3, 0.6, 0.8],
        onPartial: (model, info) => {
          events.push("partial");
          partials.push({ model, info });
        },
      },
    });
    events.push("model");
    assert.deepEqual(events, ["partial", "model"]);
    assert.equal(partials.length, 1);
    const { model, info } = partials[0];
    assert.ok(info.bytesRead > 0 && info.bytesRead < info.totalBytes);
    assert.equal(info.totalBytes, fs.statSync(p).size);
    assert.equal(info.cells, 500);
    assert.equal(model.blocks[0].count, 500);
    // Partial geometry is the leading prefix of the eventual full model.
    const pb = model.blocks[0];
    const fb = full.blocks[0];
    assert.equal(pb.stride, fb.stride);
    assert.deepEqual([...pb.entityIds], [...fb.entityIds.subarray(0, 500)]);
    assert.deepEqual([...pb.connectivity], [...fb.connectivity.subarray(0, 500 * 8)]);
    assert.equal(full.blocks[0].count, 8000);
  });
});

test("TS fallback partial snapshot matches the full parse prefix and aborts cleanly", async () => {
  await withTmp(async (dir) => {
    const p = path.join(dir, "grid.mdpa");
    writeHexGrid(p, 12);
    const partials: { model: MdpaModel; info: MdpaPartialParseInfo }[] = [];
    const full = await parseMdpaFileTs(p, undefined, undefined, {
      partial: {
        maxCells: 200,
        fractions: [0.3, 0.6, 0.8],
        onPartial: (model, info) => partials.push({ model, info }),
      },
    });
    assert.equal(partials.length, 1);
    const { model, info } = partials[0];
    assert.ok(info.bytesRead < info.totalBytes);
    assert.ok(info.cells > 0 && info.cells <= 200);
    const fb = full.blocks[0];
    assert.deepEqual([...model.blocks[0].entityIds], [...fb.entityIds.subarray(0, model.blocks[0].count)]);
    assert.deepEqual(
      [...model.blocks[0].connectivity],
      [...fb.connectivity.subarray(0, model.blocks[0].count * model.blocks[0].stride)]
    );

    const ac = new AbortController();
    let offers = 0;
    await assert.rejects(
      parseMdpaFileTs(p, undefined, ac.signal, {
        partial: {
          maxCells: 100,
          fractions: [0.1, 0.3, 0.6],
          onPartial: () => {
            offers++;
            ac.abort();
          },
        },
      }),
      /cancelled/
    );
    assert.equal(offers, 1);
  });
});

test("aborting in the partial callback cancels the streaming parse", async () => {
  await withTmp(async (dir) => {
    const p = path.join(dir, "grid.mdpa");
    writeHexGrid(p, 20);
    const ac = new AbortController();
    let offers = 0;
    await assert.rejects(
      parseMdpaFile(p, undefined, ac.signal, {
        partial: {
          maxCells: 100,
          fractions: [0.1, 0.3, 0.6],
          onPartial: () => {
            offers++;
            ac.abort();
          },
        },
      }),
      /cancelled/
    );
    assert.equal(offers, 1);
  });
});

test("runStreamedMdpaPreview posts a complete streamed preview and reports failures", async () => {
  await withTmp(async (dir) => {
    const p = path.join(dir, "grid.mdpa");
    writeHexGrid(p, 4);
    const posted: Record<string, unknown>[] = [];
    let runnerModel: MdpaModel | undefined;
    const ok = await runStreamedMdpaPreview({
      fsPath: p,
      fileName: "grid.mdpa",
      signal: new AbortController().signal,
      post: (m) => posted.push(m),
      maxSampleCells: 10,
      maxSampleNodes: 1000,
      lodRunner: async (model) => {
        runnerModel = model;
        return LOD;
      },
    });
    assert.equal(ok, true);
    assert.equal(posted.length, 1);
    const msg = posted[0];
    assert.equal(msg.type, "lodPreview");
    assert.equal(msg.streamed, true);
    assert.equal(msg.complete, true);
    assert.equal(msg.fileName, "grid.mdpa");
    assert.equal(msg.totalCells, 64);
    assert.ok((msg.sampledCells as number) > 0 && (msg.sampledCells as number) <= 10);
    assert.equal(msg.totalNodes, 125);
    assert.equal(msg.bytesRead, fs.statSync(p).size);
    assert.equal(msg.totalBytes, fs.statSync(p).size);
    assert.equal(runnerModel?.blocks[0].count, msg.sampledCells);

    // A superseded/cancelled stream posts nothing and does not report errors.
    const postedCancel: Record<string, unknown>[] = [];
    const ac = new AbortController();
    const cancelPromise = runStreamedMdpaPreview({
      fsPath: p,
      fileName: "grid.mdpa",
      signal: ac.signal,
      post: (m) => postedCancel.push(m),
      lodRunner: () => {
        ac.abort();
        return Promise.resolve(LOD);
      },
    });
    assert.equal(await cancelPromise, false);
    assert.equal(postedCancel.length, 0);

    // A non-abort failure becomes lodPreviewError, never a thrown rejection.
    const postedErr: Record<string, unknown>[] = [];
    const failed = await runStreamedMdpaPreview({
      fsPath: path.join(dir, "missing.mdpa"),
      fileName: "missing.mdpa",
      signal: new AbortController().signal,
      post: (m) => postedErr.push(m),
      lodRunner: async () => LOD,
    });
    assert.equal(failed, false);
    assert.equal(postedErr.length, 1);
    assert.equal(postedErr[0].type, "lodPreviewError");
    assert.ok(typeof postedErr[0].message === "string" && (postedErr[0].message as string).length > 0);
  });
});

test("a superseded frame's early preview never overwrites the newer one", async () => {
  const posted: Record<string, unknown>[] = [];
  const makePending = () => deferred<LodSurface>();
  const a = makePending();
  const b = makePending();
  const acA = new AbortController();
  const frameA = createEarlyPreviewRun({
    post: (m) => posted.push({ ...m, frame: "A" }),
    lodRunner: (_m, _r, signal) => {
      acA.signal.addEventListener("abort", () => undefined);
      return new Promise<LodSurface>((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("cancelled")));
        void a.promise.then(resolve, reject);
      });
    },
  });
  const frameB = createEarlyPreviewRun({
    post: (m) => posted.push({ ...m, frame: "B" }),
    lodRunner: async () => b.promise,
  });
  const model = { blocks: [] } as unknown as MdpaModel;
  frameA.offer(model, { bytesRead: 10, totalBytes: 100, cells: 1 });
  frameB.offer(model, { bytesRead: 10, totalBytes: 100, cells: 1 });
  frameA.cancel(); // the frame switched before A's worker answered
  a.resolve(LOD);
  b.resolve(LOD);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(posted.length, 1);
  assert.equal(posted[0].frame, "B");
});

test("default preview sample constants stay bounded", () => {
  assert.ok(PREVIEW_SAMPLE_MAX_CELLS > 0 && PREVIEW_SAMPLE_MAX_CELLS <= 100_000);
});
