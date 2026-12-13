/**
 * runGuards.ts — automatic stops for tracked runs (roadmap item 104).
 *
 * Pure rules over caller-gathered evidence: a wall-clock limit, a divergence
 * watchdog over the convergence stream (best-so-far after a warm-up, NaN
 * fires), and a plateau stop when every saved monitor settles. Parsing is
 * tolerant on disk (warnings, never throws) and strict for fresh MCP input
 * (refused by name).
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { parseRunJson, serializeRun, sidecarFromRecord } from "../problemtype/runFile";
import type { RunRecord } from "../problemtype/runCore";
import {
  DIVERGENCE_WARMUP_STEPS,
  evaluateGuards,
  parseGuards,
  plateauSeriesFromMonitorResults,
  readResidualSeries,
  validateGuardInput,
} from "../problemtype/runGuards";

function record(over: Partial<RunRecord> = {}): RunRecord {
  return {
    id: "g-1",
    caseKey: "/w/beam.mdpa",
    meshFsPath: "/w/beam.mdpa",
    caseDir: "/w",
    stem: "beam",
    argv: ["python3", "MainKratos.py"],
    launchMode: "output",
    startedAt: 1000,
    status: "running",
    ...over,
  };
}

/** Residuals decaying then steady: 1, 0.5, 0.25, ... plus warm-up filler. */
function decaying(n: number, start = 8): (number | null)[] {
  const out: (number | null)[] = [];
  for (let i = 0; i < n; i++) out.push(start / 2 ** i);
  return out;
}

test("parseGuards tolerates garbage per field and treats empty as no guards", () => {
  assert.deepEqual(parseGuards(undefined), { warnings: [] });
  const empty = parseGuards({});
  assert.equal(empty.guards, undefined);
  assert.deepEqual(empty.warnings, []);
  for (const raw of ["yes", 42, []] as const) {
    const r = parseGuards(raw);
    assert.equal(r.guards, undefined);
    assert.ok(r.warnings.length > 0, JSON.stringify(raw));
  }
  // Each bad field drops with a warning while the good ones survive.
  const mixed = parseGuards({ wallClockLimitSeconds: -5, divergenceFactor: 1, plateau: { windowFrames: 1, tolerance: -1 } });
  assert.equal(mixed.guards, undefined);
  assert.equal(mixed.warnings.length, 3);
  const partial = parseGuards({ wallClockLimitSeconds: 60, divergenceFactor: 0.5 });
  assert.deepEqual(partial.guards, { wallClockLimitSeconds: 60 });
  assert.equal(partial.warnings.length, 1);
  const full = parseGuards({ wallClockLimitSeconds: 60, divergenceFactor: 2, plateau: { windowFrames: 5, tolerance: 0.01 } });
  assert.deepEqual(full.guards, { wallClockLimitSeconds: 60, divergenceFactor: 2, plateau: { windowFrames: 5, tolerance: 0.01 } });
  assert.deepEqual(full.warnings, []);
});

test("validateGuardInput refuses malformed guards by name", () => {
  assert.equal(validateGuardInput(undefined), undefined);
  assert.deepEqual(validateGuardInput({}), undefined);
  assert.deepEqual(validateGuardInput({ wallClockLimitSeconds: 30 }), { wallClockLimitSeconds: 30 });
  for (const raw of [{ wallClockLimitSeconds: 0 }, { divergenceFactor: 1 }, { plateau: { windowFrames: 1, tolerance: 0 } }, { plateau: { windowFrames: 5, tolerance: -1 } }, "guards"]) {
    assert.throws(() => validateGuardInput(raw), /guards/, JSON.stringify(raw));
  }
});

test("wall-clock guard fires at the limit and never early", () => {
  const guards = { wallClockLimitSeconds: 60 };
  assert.equal(evaluateGuards(guards, { nowMs: 1000 + 59_999, startedAtMs: 1000, residuals: [], monitorSeries: [] }).fired, undefined);
  const fired = evaluateGuards(guards, { nowMs: 1000 + 60_000, startedAtMs: 1000, residuals: [], monitorSeries: [] });
  assert.equal(fired.fired, "wallClock");
  assert.match(fired.message ?? "", /60s/);
});

test("divergence needs a warm-up and compares against the best so far", () => {
  const guards = { divergenceFactor: 2 };
  const base = { nowMs: 2000, startedAtMs: 1000, monitorSeries: [] as (number | null)[][] };
  // Too few steps: silence, however spiky.
  assert.equal(evaluateGuards(guards, { ...base, residuals: [8, 16, 32] }).fired, undefined);
  // Decaying residuals: the solver converging, not diverging.
  assert.equal(evaluateGuards(guards, { ...base, residuals: decaying(DIVERGENCE_WARMUP_STEPS + 2) }).fired, undefined);
  // A latest below the factor: iteration noise, not divergence.
  const noisy = [...decaying(DIVERGENCE_WARMUP_STEPS + 1), 8 / 2 ** DIVERGENCE_WARMUP_STEPS * 1.5];
  assert.equal(evaluateGuards(guards, { ...base, residuals: noisy }).fired, undefined);
  // At the factor: fires, naming both numbers.
  const best = 8 / 2 ** DIVERGENCE_WARMUP_STEPS;
  const fired = evaluateGuards(guards, { ...base, residuals: [...decaying(DIVERGENCE_WARMUP_STEPS + 1), best * 2] });
  assert.equal(fired.fired, "divergence");
  assert.match(fired.message ?? "", new RegExp(`${best * 2}.*2.*${best}`));
});

test("divergence fires on NaN after a publishing stream, never on a silent one", () => {
  const guards = { divergenceFactor: 2 };
  const base = { nowMs: 2000, startedAtMs: 1000, monitorSeries: [] as (number | null)[][] };
  // A stream that went from publishing to NaN: the solver lost it.
  const nan = evaluateGuards(guards, { ...base, residuals: [...decaying(DIVERGENCE_WARMUP_STEPS + 1), null] });
  assert.equal(nan.fired, "divergence");
  assert.match(nan.message ?? "", /no usable residual/);
  // A stream that never published: nothing to diverge from.
  assert.equal(evaluateGuards(guards, { ...base, residuals: new Array(DIVERGENCE_WARMUP_STEPS + 2).fill(null) }).fired, undefined);
  // A best of zero is convergence to nothing-left, not growth.
  assert.equal(
    evaluateGuards(guards, { ...base, residuals: [...decaying(DIVERGENCE_WARMUP_STEPS), 0, 0.5] }).fired,
    undefined
  );
});

test("plateau fires only when every monitor settles over the whole window", () => {
  const guards = { plateau: { windowFrames: 4, tolerance: 0.01 } };
  const base = { nowMs: 2000, startedAtMs: 1000, residuals: [] as (number | null)[] };
  // Both settled: fires, naming the count.
  const settled = evaluateGuards(guards, {
    ...base,
    monitorSeries: [
      [1.0, 1.001, 1.002, 1.003],
      [5.0, 5.0, 5.0, 5.0],
    ],
  });
  assert.equal(settled.fired, "plateau");
  assert.match(settled.message ?? "", /2.*4/);
  // One monitor still moving: quiet.
  assert.equal(
    evaluateGuards(guards, { ...base, monitorSeries: [[1.0, 1.001, 1.002, 1.003], [5.0, 5.5, 5.0, 5.0]] }).fired,
    undefined
  );
  // A gap is never read as settled.
  assert.equal(
    evaluateGuards(guards, { ...base, monitorSeries: [[1.0, 1.001, null, 1.003]] }).fired,
    undefined
  );
  // Fewer frames than the window: not enough evidence.
  assert.equal(evaluateGuards(guards, { ...base, monitorSeries: [[1.0, 1.0, 1.0]] }).fired, undefined);
  // No monitors saved: inert, never fires.
  assert.equal(evaluateGuards(guards, { ...base, monitorSeries: [] }).fired, undefined);
});

test("guards are checked wall-clock first, then divergence, then plateau", () => {
  const guards = {
    wallClockLimitSeconds: 60,
    divergenceFactor: 2,
    plateau: { windowFrames: 2, tolerance: 0 },
  };
  const evidence = {
    nowMs: 1000 + 61_000,
    startedAtMs: 1000,
    residuals: [...decaying(DIVERGENCE_WARMUP_STEPS + 1), 999],
    monitorSeries: [[1, 1]],
  };
  assert.equal(evaluateGuards(guards, evidence).fired, "wallClock");
  const { wallClockLimitSeconds: _drop, ...rest } = guards;
  assert.equal(evaluateGuards(rest, evidence).fired, "divergence");
});

test("guards and stopGuard round-trip through the sidecar", () => {
  const guards = { wallClockLimitSeconds: 60, divergenceFactor: 2, plateau: { windowFrames: 3, tolerance: 0.01 } };
  const text = serializeRun(sidecarFromRecord(record({ guards, stopGuard: "divergence" }), "mcp"));
  const { sidecar, warnings } = parseRunJson(text);
  assert.deepEqual(warnings, []);
  assert.deepEqual(sidecar!.guards, guards);
  assert.equal(sidecar!.stopGuard, "divergence");
  // Absent guards stay absent: a run with no guard behaves exactly as before.
  const bare = parseRunJson(serializeRun(sidecarFromRecord(record(), "extension"))).sidecar!;
  assert.equal(bare.guards, undefined);
  assert.equal(bare.stopGuard, undefined);
  // Garbage guards degrade to absent with a warning, never to an armed guard.
  const bad = parseRunJson(JSON.stringify({ runId: "x", status: "running", guards: { divergenceFactor: "lots" } }));
  assert.equal(bad.sidecar!.guards, undefined);
  assert.ok(bad.warnings.some((w) => w.includes("divergenceFactor")));
  assert.equal(bad.sidecar!.stopGuard, undefined);
  const badGuard = parseRunJson(JSON.stringify({ runId: "x", status: "running", stopGuard: "nuke" }));
  assert.equal(badGuard.sidecar!.stopGuard, undefined);
});

test("readResidualSeries reads the tail in step order and tolerates foreign files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "guards-"));
  assert.deepEqual(readResidualSeries(dir), [], "no file is no evidence");
  const file = path.join(dir, "kkss-convergence-v2.jsonl");
  const step = (iteration: number, residual?: number) =>
    JSON.stringify({ version: 2, adapter: "kkss.structural-convergence", event: "step", iteration, time: iteration, ...(residual === undefined ? {} : { residual }) });
  fs.writeFileSync(file, [`not json`, step(1, 8), step(2), step(3, 2), JSON.stringify({ version: 2, adapter: "kkss.structural-convergence", event: "end", completed: true })].join("\n") + "\n");
  assert.deepEqual(readResidualSeries(dir), [8, null, 2]);
  fs.writeFileSync(file, "garbage{{{");
  assert.deepEqual(readResidualSeries(dir), [], "a corrupt tail is no evidence, never a throw");
});

test("plateauSeriesFromMonitorResults takes the first value column of the window", () => {
  const table = (rows: (number | string | null)[][]) => ({
    columns: [
      { id: "time", label: "t", type: "number", domain: "physicalTime" },
      { id: "frame", label: "f", type: "number", domain: "frameIndex" },
      { id: "v0", label: "v", type: "number" },
    ],
    rows,
    diagnostics: [],
    partial: false,
  });
  const series = plateauSeriesFromMonitorResults(
    [
      { def: { id: "a" }, table: table([[0, 0, 1], [1, 1, 2], [2, 2, 3], [3, 3, "gap"]]) },
      { def: { id: "b" }, table: table([[0, 0, 5], [1, 1, 5]]) },
    ] as never,
    3
  );
  assert.deepEqual(series, [[2, 3, null], [5, 5]]);
});
