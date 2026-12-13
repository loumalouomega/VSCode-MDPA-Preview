/**
 * runFile.ts — the `<stem>.kratosrun.json` sidecar.
 *
 * Mirrors caseFile.test.ts: the contract is that a corrupt or foreign file
 * degrades to warnings and never throws, because this file is read on startup
 * and a crash there would take the whole run view with it.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { RunRecord } from "../problemtype/runCore";
import { parseRunJson, reconcileStatus, serializeRun, sidecarFromRecord } from "../problemtype/runFile";

function record(over: Partial<RunRecord> = {}): RunRecord {
  return {
    id: "abc-1",
    caseKey: "/w/beam.mdpa",
    meshFsPath: "/w/beam.mdpa",
    caseDir: "/w",
    stem: "beam",
    argv: ["python3", "MainKratos.py"],
    launchMode: "output",
    startedAt: 1700,
    status: "running",
    pid: 4242,
    ...over,
  };
}

test("a record round-trips through the sidecar", () => {
  const text = serializeRun(sidecarFromRecord(record(), "extension"));
  const { sidecar, warnings } = parseRunJson(text);
  assert.deepEqual(warnings, []);
  assert.equal(sidecar?.runId, "abc-1");
  assert.equal(sidecar?.status, "running");
  assert.equal(sidecar?.pid, 4242);
  assert.deepEqual(sidecar?.argv, ["python3", "MainKratos.py"]);
  assert.equal(sidecar?.launchedBy, "extension");
  assert.equal(sidecar?.version, 1);
});

test("finished runs carry their exit code, including zero", () => {
  const text = serializeRun(
    sidecarFromRecord(record({ status: "finished", endedAt: 9000, exitCode: 0 }), "extension")
  );
  const { sidecar } = parseRunJson(text);
  assert.equal(sidecar?.status, "finished");
  // 0 must survive: a falsy-check bug here would report "no exit code".
  assert.equal(sidecar?.exitCode, 0);
  assert.equal(sidecar?.endedAt, 9000);
});

test("garbage never throws", () => {
  for (const bad of ["", "{", "null", "[]", '"a string"', "12"]) {
    const r = parseRunJson(bad);
    assert.equal(r.sidecar, undefined, `${JSON.stringify(bad)} should yield no record`);
    assert.ok(r.warnings.length > 0);
  }
});

test("a newer version is reported, not refused", () => {
  const { sidecar, warnings } = parseRunJson(
    JSON.stringify({ version: 99, runId: "x", status: "finished" })
  );
  assert.ok(sidecar, "a future file is still read as best it can be");
  assert.ok(warnings.some((w) => w.includes("99")));
});

test("an unreadable status degrades to orphaned, never to running", () => {
  const { sidecar, warnings } = parseRunJson(
    JSON.stringify({ runId: "x", status: "sprinting", pid: 1 })
  );
  assert.equal(sidecar?.status, "orphaned");
  assert.ok(warnings.some((w) => w.includes("sprinting")));
});

test("missing optional fields are tolerated", () => {
  const { sidecar, warnings } = parseRunJson(JSON.stringify({ runId: "x", status: "running" }));
  assert.deepEqual(warnings, []);
  assert.equal(sidecar?.pid, undefined);
  assert.equal(sidecar?.exitCode, undefined);
  assert.deepEqual(sidecar?.argv, []);
  assert.equal(sidecar?.startedAt, 0);
});

test("reconcile never promotes a stale record back to running", () => {
  const base = parseRunJson(
    serializeRun(sidecarFromRecord(record({ status: "running" }), "extension"))
  ).sidecar!;

  // A live pid is only a maybe — pids get reused.
  const live = reconcileStatus(base, true);
  assert.equal(live.status, "detached");
  assert.match(live.message ?? "", /may still be running/);

  const dead = reconcileStatus(base, false);
  assert.equal(dead.status, "orphaned");
  assert.match(dead.message ?? "", /no exit code/);

  // No pid at all cannot be checked either way.
  const noPid = reconcileStatus({ ...base, pid: undefined }, undefined);
  assert.equal(noPid.status, "orphaned");
  assert.match(noPid.message ?? "", /No pid/);
});

test("reconcile leaves settled runs alone", () => {
  const finished = parseRunJson(
    serializeRun(
      sidecarFromRecord(record({ status: "finished", exitCode: 0, endedAt: 5 }), "extension")
    )
  ).sidecar!;
  // Even told the pid is alive (it was reused), a finished run stays finished.
  assert.equal(reconcileStatus(finished, true).status, "finished");
});

test("stopRequested round-trips, so a stop can cross a process boundary", () => {
  // The in-memory latch cannot reach the process that will write the terminal
  // record. This is what makes an MCP-issued stop of an extension-owned run
  // read `cancelled` instead of `failed`.
  const text = serializeRun(sidecarFromRecord(record({ stopRequested: true }), "mcp"));
  const { sidecar } = parseRunJson(text);
  assert.equal(sidecar!.stopRequested, true);
  assert.equal(sidecar!.launchedBy, "mcp");
});

test("stopRequested is absent, not false, when no stop was asked for", () => {
  const text = serializeRun(sidecarFromRecord(record({}), "extension"));
  assert.equal(JSON.parse(text).stopRequested, undefined);
  assert.equal(parseRunJson(text).sidecar!.stopRequested, undefined);
});

test("a non-boolean stopRequested never claims a stop", () => {
  for (const bogus of ['"yes"', "1", "null", "{}"]) {
    const text = `{"version":1,"runId":"r","stem":"s","meshFile":"m","status":"running",` +
      `"launchMode":"output","argv":["python"],"startedAt":1,"launchedBy":"mcp","stopRequested":${bogus}}`;
    const { sidecar } = parseRunJson(text);
    assert.equal(sidecar!.stopRequested, undefined, `stopRequested:${bogus} must not latch`);
  }
});

test("a sidecar written before stopRequested existed still parses", () => {
  const text = `{"version":1,"runId":"r","stem":"s","meshFile":"m","status":"running",` +
    `"launchMode":"output","argv":["python"],"startedAt":1,"launchedBy":"extension"}`;
  const { sidecar, warnings } = parseRunJson(text);
  assert.ok(sidecar);
  assert.equal(sidecar!.stopRequested, undefined);
  assert.deepEqual(warnings, []);
});

test("a detached run records its log file", () => {
  const text = serializeRun(sidecarFromRecord(record({}), "mcp", "/tmp/beam.kratosrun.log"));
  assert.equal(parseRunJson(text).sidecar!.logFile, "/tmp/beam.kratosrun.log");
});

test("stopSentinel and stopRung round-trip, so a stop from another process knows the rung exists", () => {
  const text = serializeRun(
    sidecarFromRecord(record({ stopSentinel: "/w/beam.kratosstop", stopRung: "sentinel" }), "mcp")
  );
  const { sidecar } = parseRunJson(text);
  assert.equal(sidecar!.stopSentinel, "/w/beam.kratosstop");
  assert.equal(sidecar!.stopRung, "sentinel");
});

test("a run launched without the cooperative stop writes neither key", () => {
  const raw = JSON.parse(serializeRun(sidecarFromRecord(record(), "mcp")));
  assert.equal("stopSentinel" in raw, false);
  assert.equal("stopRung" in raw, false);
});

test("garbage stopSentinel / stopRung values are dropped rather than trusted", () => {
  const base =
    `{"runId":"r","stem":"s","meshFile":"m","status":"running","launchMode":"output",` +
    `"argv":["python"],"startedAt":1,"launchedBy":"mcp"`;
  for (const extra of [
    `,"stopSentinel":42,"stopRung":"nuke"`,
    `,"stopSentinel":"","stopRung":null`,
    `,"stopSentinel":{},"stopRung":7`,
  ]) {
    const { sidecar } = parseRunJson(base + extra + "}");
    assert.equal(sidecar!.stopSentinel, undefined, extra);
    assert.equal(sidecar!.stopRung, undefined, extra);
  }
});

test("an isolated run's identity round-trips, so a reader resolves the run and not a filename", () => {
  const text = serializeRun(
    sidecarFromRecord(
      record({
        runDirectory: "/w/runs/beam-r1",
        sourceMeshFsPath: "/w/beam.mdpa",
        requestId: "r1",
        ownerId: "extension",
      }),
      "extension"
    )
  );
  const { sidecar, warnings } = parseRunJson(text);
  assert.deepEqual(warnings, []);
  assert.equal(sidecar!.runDirectory, "/w/runs/beam-r1");
  assert.equal(sidecar!.sourceMesh, "/w/beam.mdpa");
  assert.equal(sidecar!.requestId, "r1");
  assert.equal(sidecar!.ownerId, "extension");
});

test("an in-folder run writes no run-workspace identity", () => {
  const raw = JSON.parse(serializeRun(sidecarFromRecord(record(), "extension")));
  for (const key of ["runDirectory", "sourceMesh", "requestId", "ownerId"]) {
    assert.equal(key in raw, false, key);
  }
});

test("garbage run-workspace identity is dropped rather than trusted", () => {
  const base =
    `{"runId":"r","stem":"s","meshFile":"m","status":"running","launchMode":"output",` +
    `"argv":["python"],"startedAt":1,"launchedBy":"extension"`;
  for (const extra of [`,"runDirectory":42,"sourceMesh":{},"requestId":[],"ownerId":null`, `,"sourceMesh":""`]) {
    const { sidecar } = parseRunJson(base + extra + "}");
    assert.equal(sidecar!.runDirectory, undefined, extra);
    assert.equal(sidecar!.sourceMesh, undefined, extra);
    assert.equal(sidecar!.requestId, undefined, extra);
    assert.equal(sidecar!.ownerId, undefined, extra);
  }
});

test("a sidecar from before run workspaces existed still reads as an in-folder run", () => {
  const text =
    `{"version":1,"runId":"r","stem":"s","meshFile":"m","status":"running",` +
    `"launchMode":"output","argv":["python"],"startedAt":1,"launchedBy":"extension"}`;
  const { sidecar, warnings } = parseRunJson(text);
  assert.ok(sidecar);
  assert.deepEqual(warnings, []);
  assert.equal(sidecar!.runDirectory, undefined);
  assert.equal(sidecar!.sourceMesh, undefined);
});

test("a driver-maintained run round-trips its trust fields", () => {
  const text = JSON.stringify({
    version: 1,
    runId: "r",
    stem: "s",
    meshFile: "m",
    status: "running",
    launchMode: "terminal",
    argv: ["python", "MainKratos.py"],
    startedAt: 1,
    pid: 4242,
    launchedBy: "manual",
    selfReported: true,
    pidStartTicks: 123456,
  });
  const { sidecar, warnings } = parseRunJson(text);
  assert.deepEqual(warnings, []);
  assert.equal(sidecar!.selfReported, true);
  assert.equal(sidecar!.pidStartTicks, 123456);
  assert.equal(sidecar!.launchedBy, "manual");
});

test("garbage trust fields are dropped rather than trusted", () => {
  const base =
    `{"runId":"r","stem":"s","meshFile":"m","status":"running","launchMode":"terminal",` +
    `"argv":["python"],"startedAt":1,"pid":4242,"launchedBy":"extension"`;
  // A non-boolean selfReported must never promote a run to the trusted path.
  for (const extra of [`,"selfReported":"yes","pidStartTicks":"soon"`, `,"selfReported":1,"pidStartTicks":-1`]) {
    const { sidecar } = parseRunJson(base + extra + "}");
    assert.equal(sidecar!.selfReported, undefined, extra);
  }
  // pidStartTicks survives only as a finite number; anything else is dropped.
  for (const extra of [`,"selfReported":true,"pidStartTicks":"x"`, `,"selfReported":true,"pidStartTicks":null`]) {
    const { sidecar } = parseRunJson(base + extra + "}");
    assert.equal(sidecar!.selfReported, true, extra);
    assert.equal(sidecar!.pidStartTicks, undefined, extra);
  }
  // -1 is a finite number so it parses, but reconcile still refuses trust
  // without an exact match against the OS reading.
  const neg = parseRunJson(base + `,"selfReported":true,"pidStartTicks":-1}`).sidecar!;
  assert.equal(reconcileStatus(neg, true, 999).status, "orphaned");
});

test("reconcile trusts a driver-maintained pid only with a matching start time", () => {
  const base = {
    version: 1,
    runId: "r",
    stem: "s",
    meshFile: "m",
    status: "running",
    launchMode: "terminal",
    argv: ["python"],
    startedAt: 1,
    pid: 4242,
    launchedBy: "manual",
    selfReported: true,
    pidStartTicks: 777,
  } as const;
  const matching = parseRunJson(JSON.stringify(base)).sidecar!;
  assert.equal(reconcileStatus(matching, true, 777).status, "running");

  // Same live pid, different start time: the pid was reused by another process.
  assert.equal(reconcileStatus(matching, true, 778).status, "orphaned");
  assert.match(reconcileStatus(matching, true, 778).message ?? "", /another process/);

  // Without either side of the check there is nothing to trust: the
  // detached maybe, never running.
  assert.equal(reconcileStatus(matching, true, undefined).status, "detached");
  const noTicks = parseRunJson(JSON.stringify({ ...base, pidStartTicks: undefined })).sidecar!;
  // parse drops the absent field; without the driver's reading there is no match.
  assert.equal(noTicks.pidStartTicks, undefined);
  assert.equal(reconcileStatus(noTicks, true, 777).status, "detached");
});

test("reconcile never trusts a non-driver run as running, even with matching ticks", () => {
  const base = parseRunJson(
    serializeRun(sidecarFromRecord(record({ status: "running" }), "extension"))
  ).sidecar!;
  // A reused pid with a coincidental match is still only a maybe.
  assert.equal(reconcileStatus({ ...base, pidStartTicks: 5 }, true, 5).status, "detached");
});
