/**
 * runProcess.ts — the spawn core.
 *
 * These run real child processes, but never Kratos or python: `process.execPath`
 * is node itself, which is guaranteed present, so the whole lifecycle (exit
 * codes, output capture, cancellation, a failed launch) is exercised with no
 * solver and no new dependency.
 *
 * **Platform coverage.** The stop tests used to be skipped wholesale on win32
 * and to assert POSIX-shaped facts (`exit.signal === "SIGKILL"`) that Windows
 * cannot report, which left the `windows-latest` CI leg exercising almost none
 * of the process handling it exists to guard. They are now split: the portable
 * claim — *the process is really gone* — is asserted everywhere, using
 * `isPidAlive`, whose `process.kill(pid, 0)` libuv maps to an `OpenProcess`
 * existence check on Windows; the signal NAME is asserted only where signals
 * are real. Two tests stay skipped there, and every `t.skip` now returns, so a
 * skipped test actually skips instead of running its body unreported.
 */

import assert from "node:assert/strict";
import * as os from "node:os";
import test from "node:test";

import * as fs from "node:fs";
import * as path from "node:path";

import { isPidAlive, processStartTicks, spawnRun, stopPid, stopRungFromOutcome } from "../problemtype/runProcess";

const NODE = process.execPath;

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "run-process-"));
}

/** Waits for a predicate, polling — for facts an event cannot deliver. */
async function until(fn: () => boolean, timeoutMs = 5000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return fn();
}

test("a run reports its exit code and its output", async () => {
  let out = "";
  const handle = spawnRun({
    argv: [NODE, "-e", "process.stdout.write('hello from the solver'); process.exit(3)"],
    cwd: os.tmpdir(),
    envDelta: {},
    onStdout: (c) => {
      out += c;
    },
  });
  const exit = await handle.exited;
  assert.equal(exit.reason, "exit");
  assert.equal(exit.exitCode, 3);
  assert.equal(exit.signal, null);
  assert.match(out, /hello from the solver/);
});

test("a successful run reports exit code 0, not a falsy nothing", async () => {
  const handle = spawnRun({
    argv: [NODE, "-e", "process.exit(0)"],
    cwd: os.tmpdir(),
    envDelta: {},
  });
  const exit = await handle.exited;
  assert.equal(exit.exitCode, 0);
  assert.equal(exit.reason, "exit");
});

test("stderr is captured separately from stdout", async () => {
  let out = "";
  let err = "";
  const handle = spawnRun({
    argv: [NODE, "-e", "process.stdout.write('O'); process.stderr.write('E'); process.exit(0)"],
    cwd: os.tmpdir(),
    envDelta: {},
    onStdout: (c) => { out += c; },
    onStderr: (c) => { err += c; },
  });
  await handle.exited;
  assert.equal(out, "O");
  assert.equal(err, "E");
});

test("the env delta is spread over process.env, not substituted for it", async () => {
  // The hazard this whole wrapper exists for: computeKratosEnv returns a DELTA,
  // and a child given only that delta would have no PATH at all.
  let out = "";
  const handle = spawnRun({
    argv: [
      NODE,
      "-e",
      "process.stdout.write(JSON.stringify({extra: process.env.KRATOS_TEST_VAR, inherited: Boolean(process.env.PATH)}))",
    ],
    cwd: os.tmpdir(),
    envDelta: { KRATOS_TEST_VAR: "set-by-delta" },
    onStdout: (c) => { out += c; },
  });
  await handle.exited;
  const seen = JSON.parse(out) as { extra: string; inherited: boolean };
  assert.equal(seen.extra, "set-by-delta", "the delta reaches the child");
  assert.equal(seen.inherited, true, "and the inherited environment survives");
});

test("a launch failure is reported with a message, not a bare code", async () => {
  const handle = spawnRun({
    argv: ["definitely-not-a-real-python-binary-xyz", "MainKratos.py"],
    cwd: os.tmpdir(),
    envDelta: {},
  });
  const exit = await handle.exited;
  assert.equal(exit.reason, "spawn-error");
  assert.equal(exit.exitCode, null);
  // A wrong kratos.pythonPath is the most common real failure, so the message
  // has to survive to the run row rather than being an anonymous non-zero exit.
  assert.ok(exit.message && exit.message.length > 0, "carries the OS error");
  assert.match(exit.message, /ENOENT|not.*found|spawn/i);
});

test("stop() ends a long-running process", async () => {
  const handle = spawnRun({
    // Holds the loop open indefinitely without spinning the CPU.
    argv: [NODE, "-e", "setInterval(() => {}, 1000)"],
    cwd: os.tmpdir(),
    envDelta: {},
  });
  assert.ok(handle.pid && handle.pid > 0, "a real pid is available while running");
  const pid = handle.pid!;
  handle.stop();
  const exit = await handle.exited;
  // The portable claim, and the one that actually matters to a user pressing
  // Stop: the process is gone, and it did not finish cleanly.
  assert.equal(isPidAlive(pid), false, "the process is really gone");
  assert.notEqual(exit.exitCode, 0);
  // Windows has no graceful rung — stop() is TerminateProcess, which libuv
  // reports as an ordinary non-zero exit and never as a signal.
  if (process.platform === "win32") return;
  // Node with no SIGINT handler dies from the signal; either shape is a stop,
  // and the caller's own stopRequested latch is what makes it read "cancelled"
  // rather than "failed".
  assert.ok(exit.reason === "signal" || exit.reason === "exit");
});

test("kill() is immediate, for a window that is closing", async () => {
  const handle = spawnRun({
    argv: [NODE, "-e", "setInterval(() => {}, 1000)"],
    cwd: os.tmpdir(),
    envDelta: {},
  });
  const pid = handle.pid!;
  handle.kill();
  const exit = await handle.exited;
  assert.equal(isPidAlive(pid), false, "the process is really gone");
  // Only POSIX can name the signal; TerminateProcess reports none.
  if (process.platform === "win32") return;
  assert.equal(exit.signal, "SIGKILL");
});

test("exited resolves once, whatever happens after", async () => {
  const handle = spawnRun({
    argv: [NODE, "-e", "process.exit(0)"],
    cwd: os.tmpdir(),
    envDelta: {},
  });
  const first = await handle.exited;
  handle.stop();
  handle.kill();
  const second = await handle.exited;
  assert.deepEqual(first, second, "the settled result never changes");
});

test("isPidAlive answers for this process and denies a free pid", () => {
  assert.equal(isPidAlive(process.pid), true);
  // Very high pids are beyond the default max on Linux and macOS.
  assert.equal(isPidAlive(0x7ffffff0), false);
});

test("processStartTicks reads this process and refuses garbage", () => {
  if (process.platform !== "linux") {
    // The proc filesystem exists only on Linux; elsewhere the check is
    // unavailable and callers fall back to the untrusted detached reading.
    assert.equal(processStartTicks(process.pid), undefined);
    return;
  }
  const ticks = processStartTicks(process.pid);
  assert.ok(typeof ticks === "number" && Number.isInteger(ticks) && ticks >= 0);
  // A second read of the same live process agrees with itself.
  assert.equal(processStartTicks(process.pid), ticks);
  for (const bad of [0, -1, NaN, 0x7ffffff0]) {
    assert.equal(processStartTicks(bad), undefined, `pid ${String(bad)}`);
  }
});

// --- logFile / unref: the detached shape the MCP server needs ---------------

test("logFile captures BOTH streams, and onStdout is never called", async () => {
  const dir = tmpDir();
  const log = path.join(dir, "run.log");
  let piped = "";
  const handle = spawnRun({
    argv: [NODE, "-e", "process.stdout.write('to out\\n'); process.stderr.write('to err\\n')"],
    cwd: dir,
    envDelta: {},
    logFile: log,
    // Passed deliberately: with no pipes there is nothing to read, so this must
    // stay silent rather than half-work.
    onStdout: (c) => {
      piped += c;
    },
    onStderr: (c) => {
      piped += c;
    },
  });
  await handle.exited;
  await until(() => fs.existsSync(log) && fs.readFileSync(log, "utf8").includes("to err"));
  const text = fs.readFileSync(log, "utf8");
  assert.match(text, /to out/);
  assert.match(text, /to err/);
  assert.equal(piped, "", "onStdout/onStderr must not fire when logFile is set");
});

test("logFile APPENDS, so a second run does not erase the first", async () => {
  const dir = tmpDir();
  const log = path.join(dir, "run.log");
  for (const word of ["first", "second"]) {
    const h = spawnRun({
      argv: [NODE, "-e", `process.stdout.write('${word}\\n')`],
      cwd: dir,
      envDelta: {},
      logFile: log,
    });
    await h.exited;
  }
  await until(() => fs.readFileSync(log, "utf8").includes("second"));
  const text = fs.readFileSync(log, "utf8");
  assert.match(text, /first/);
  assert.match(text, /second/);
});

test("a log file that cannot be opened is a spawn-error, not a throw", async () => {
  // A path inside a parent directory that does not exist: ENOENT on every
  // platform. (Opening a *directory itself* in append mode was tried here
  // first, but Windows does not reliably refuse that the way POSIX does.)
  const dir = tmpDir();
  const handle = spawnRun({
    argv: [NODE, "-e", "0"],
    cwd: dir,
    envDelta: {},
    logFile: path.join(dir, "no-such-subdir", "run.log"),
  });
  const exit = await handle.exited;
  assert.equal(exit.reason, "spawn-error");
  assert.match(exit.message ?? "", /log file/i);
  // The degenerate handle must still be safe to call.
  handle.stop();
  handle.kill();
});

test("unref + logFile lets a child outlive the process that spawned it", async (t) => {
  if (process.platform === "win32") {
    t.skip("process-group semantics differ on win32");
    return;
  }
  // The only honest proof: a node child spawns a detached grandchild the same
  // way we do, then exits. If unref/detached/fd do not all hold, the grandchild
  // dies with it and never writes its second line.
  const dir = tmpDir();
  const marker = path.join(dir, "grandchild.txt");
  const runner = path.join(dir, "runner.js");
  // No escape sequences anywhere in the generated source: one stray level of
  // collapsing puts a real newline inside a quoted string and the grandchild
  // dies of a syntax error, which looks exactly like unref not working.
  const grandchild = [
    "process.stdout.write('alive');",
    "setTimeout(function () { process.stdout.write('outlived'); }, 900);",
  ].join(" ");
  fs.writeFileSync(
    runner,
    [
      'const { spawn } = require("node:child_process");',
      'const fs = require("node:fs");',
      `const fd = fs.openSync(${JSON.stringify(marker)}, "a");`,
      `const c = spawn(process.execPath, ["-e", ${JSON.stringify(grandchild)}], ` +
        '{ detached: true, stdio: ["ignore", fd, fd] });',
      "fs.closeSync(fd);",
      "c.unref();",
      "setTimeout(function () { process.exit(0); }, 100);",
    ].join("\n")
  );
  const parent = spawnRun({ argv: [NODE, runner], cwd: dir, envDelta: {} });
  await parent.exited;
  assert.ok(
    await until(() => fs.existsSync(marker) && fs.readFileSync(marker, "utf8").includes("outlived")),
    "the grandchild must keep running after its spawner exited"
  );
});

// --- stopPid: the ladder for a pid read off disk ----------------------------

test("stopPid on a pid that is already gone reports so without signalling", async () => {
  const sent: string[] = [];
  const outcome = await stopPid(999_999_999, {
    platform: "linux",
    isAlive: () => false,
    signal: (_p, sig) => sent.push(sig),
    sleep: async () => undefined,
  });
  assert.equal(outcome, "already-gone");
  assert.deepEqual(sent, []);
});

test("stopPid stops at the FIRST rung that works", async () => {
  const sent: string[] = [];
  let alive = true;
  const outcome = await stopPid(1234, {
    platform: "linux",
    isAlive: () => alive,
    signal: (_p, sig) => {
      sent.push(sig);
      if (sig === "SIGINT") alive = false; // python honoured the interrupt
    },
    sleep: async () => undefined,
  });
  assert.equal(outcome, "sigint");
  assert.deepEqual(sent, ["SIGINT"], "a process that stops on SIGINT is never SIGTERMed");
});

test("stopPid escalates SIGINT -> SIGTERM -> SIGKILL when ignored", async () => {
  const sent: string[] = [];
  let alive = true;
  const outcome = await stopPid(1234, {
    platform: "linux",
    isAlive: () => alive,
    signal: (_p, sig) => {
      sent.push(sig);
      if (sig === "SIGKILL") alive = false;
    },
    sleep: async () => undefined,
  });
  assert.equal(outcome, "sigkill");
  assert.deepEqual(sent, ["SIGINT", "SIGTERM", "SIGKILL"]);
});

test("stopPid on win32 has no graceful rung at all", async () => {
  // Not a limitation of this function: signals are not real there, so a caller
  // must not imply a clean shutdown. (A Ctrl+Break rung was tried and reverted
  // — see the doc comment above `stopPid` in runProcess.ts.)
  //
  // Every dep is injected, `platform` included, so this is platform-independent
  // BY CONSTRUCTION: it asserts the same thing on ubuntu and contributes
  // nothing to the windows leg. "stopPid really stops a real process" below is
  // the one that does.
  const sent: string[] = [];
  let alive = true;
  const outcome = await stopPid(1234, {
    platform: "win32",
    isAlive: () => alive,
    signal: (_p, sig) => {
      sent.push(sig);
      alive = false;
    },
    sleep: async () => undefined,
  });
  assert.equal(outcome, "sigkill");
  assert.deepEqual(sent, ["SIGKILL"]);
});

test("stopPid really stops a real process", async () => {
  // The unmocked counterpart of the three deps-injected ladder tests above, and
  // — unlike them — a genuine win32 assertion: `stopPid` there is one rung, and
  // this proves that rung actually terminates a process rather than only that
  // the mock recorded the name of a signal.
  const handle = spawnRun({
    argv: [NODE, "-e", "setInterval(() => {}, 1000)"],
    cwd: os.tmpdir(),
    envDelta: {},
  });
  const pid = handle.pid!;
  assert.ok(isPidAlive(pid));
  const outcome = await stopPid(pid);
  await handle.exited;
  assert.equal(isPidAlive(pid), false);
  if (process.platform === "win32") {
    assert.equal(outcome, "sigkill", "the single Windows rung, named honestly");
    return;
  }
  assert.ok(outcome === "sigint" || outcome === "sigterm" || outcome === "sigkill", outcome);
});

test("release() lets a detached run outlive the spawner", async (t) => {
  if (process.platform === "win32") {
    // The `return` is not decoration: `t.skip()` does NOT end the function, so
    // without it this body really ran on Windows and asserted unreported.
    t.skip("process-group semantics differ on win32");
    return;
  }
  // What `kratos.run.stopOnWindowClose: false` needs: the child keeps running
  // and keeps WRITING after the host stops holding it. Without the logFile the
  // stdio pipes die with the host and the next print kills the solver.
  const dir = tmpDir();
  const log = path.join(dir, "run.log");
  const handle = spawnRun({
    argv: [NODE, "-e", "setInterval(() => console.log('tick'), 50)"],
    cwd: dir,
    envDelta: {},
    detached: true,
    unref: true,
    logFile: log,
  });
  assert.ok(handle.pid, "spawned");
  handle.release();

  await until(() => fs.existsSync(log) && fs.readFileSync(log, "utf8").includes("tick"));
  const first = fs.readFileSync(log, "utf8").length;
  await until(() => fs.readFileSync(log, "utf8").length > first);
  assert.equal(isPidAlive(handle.pid!), true, "still running after release()");
  handle.kill();
});

// --- the cooperative rung -------------------------------------------------
//
// Real node children, real files, no signals involved — which is the point:
// this is the rung that works the same on windows-latest as anywhere else.

/** A child that finalizes (exit 0, a marker file) when the stop file holds its id. */
function cooperativeChild(dir: string, extra = ""): string {
  return [
    "const fs = require('fs');",
    `const stop = ${JSON.stringify(path.join(dir, "case.kratosstop"))};`,
    "const id = 'run-1';",
    extra,
    "setInterval(function () {",
    "  try {",
    "    if (fs.readFileSync(stop, 'utf8').trim() === id) {",
    `      fs.writeFileSync(${JSON.stringify(path.join(dir, "finalized"))}, 'yes');`,
    "      process.exit(0);",
    "    }",
    "  } catch (e) {}",
    "}, 25);",
  ].join("\n");
}

test("stop() with a sentinel lets the child finalize and exit 0, with no signal", async () => {
  const dir = tmpDir();
  const stopFile = path.join(dir, "case.kratosstop");
  const handle = spawnRun({
    argv: [NODE, "-e", cooperativeChild(dir)],
    cwd: dir,
    envDelta: {},
    stopSentinel: { write: () => fs.writeFileSync(stopFile, "run-1") },
  });
  assert.equal(handle.stopRung, undefined, "no rung before a stop");
  handle.stop();
  const exit = await handle.exited;
  assert.equal(exit.exitCode, 0, "it left through its own normal exit");
  assert.equal(exit.signal, null, "and no signal was needed");
  assert.equal(fs.readFileSync(path.join(dir, "finalized"), "utf8"), "yes");
  assert.equal(handle.stopRung, "sentinel");
});

test("a child that ignores the sentinel is still stopped once the grace runs out", async () => {
  const dir = tmpDir();
  const handle = spawnRun({
    argv: [NODE, "-e", "setInterval(() => {}, 1000)"],
    cwd: dir,
    envDelta: {},
    stopSentinel: { write: () => fs.writeFileSync(path.join(dir, "case.kratosstop"), "x"), graceMs: 150 },
  });
  const pid = handle.pid!;
  handle.stop();
  await handle.exited;
  assert.ok(await until(() => !isPidAlive(pid)), "escalation reached it");
  assert.equal(handle.stopRung, process.platform === "win32" ? "terminate" : "sigint");
});

test("an unwritable sentinel does not make the run unstoppable", async () => {
  const handle = spawnRun({
    argv: [NODE, "-e", "setInterval(() => {}, 1000)"],
    cwd: os.tmpdir(),
    envDelta: {},
    stopSentinel: {
      write: () => {
        throw new Error("read-only folder");
      },
    },
  });
  const pid = handle.pid!;
  handle.stop();
  await handle.exited;
  assert.ok(await until(() => !isPidAlive(pid)), "the process is gone");
  assert.notEqual(handle.stopRung, "sentinel");
});

test("a second stop() while one is in progress is ignored", async () => {
  let writes = 0;
  const dir = tmpDir();
  const handle = spawnRun({
    argv: [NODE, "-e", cooperativeChild(dir)],
    cwd: dir,
    envDelta: {},
    stopSentinel: {
      write: () => {
        writes++;
        fs.writeFileSync(path.join(dir, "case.kratosstop"), "run-1");
      },
    },
  });
  handle.stop();
  handle.stop();
  await handle.exited;
  assert.equal(writes, 1);
});

test("stopPid offers the sentinel first and stops there when it works", async () => {
  const sent: string[] = [];
  let written = 0;
  let alive = true;
  const outcome = await stopPid(1234, {
    platform: "win32", // the platform that has nothing else graceful
    sentinel: {
      write: () => {
        written++;
        alive = false; // the script saw the file and finalized
      },
    },
    isAlive: () => alive,
    signal: (_p, sig) => void sent.push(sig),
    sleep: async () => undefined,
  });
  assert.equal(outcome, "sentinel");
  assert.equal(written, 1);
  assert.deepEqual(sent, [], "no signal is sent to a process that stopped by itself");
});

test("stopPid falls through to the ladder when the sentinel is ignored or unwritable", async () => {
  for (const write of [
    () => undefined, // written, never answered
    () => {
      throw new Error("EACCES");
    },
  ]) {
    const sent: string[] = [];
    let alive = true;
    const outcome = await stopPid(1234, {
      platform: "linux",
      sentinel: { write, graceMs: 500 },
      isAlive: () => alive,
      signal: (_p, sig) => {
        sent.push(sig);
        if (sig === "SIGINT") alive = false;
      },
      sleep: async () => undefined,
    });
    assert.equal(outcome, "sigint");
    assert.deepEqual(sent, ["SIGINT"]);
  }
});

test("stopPid never writes the sentinel for a process that is already gone", async () => {
  let written = 0;
  const outcome = await stopPid(1234, {
    sentinel: { write: () => void written++ },
    isAlive: () => false,
    sleep: async () => undefined,
  });
  assert.equal(outcome, "already-gone");
  assert.equal(written, 0);
});

test("stopRungFromOutcome names Windows' kill honestly and ignores non-actions", () => {
  assert.equal(stopRungFromOutcome("sentinel", "linux"), "sentinel");
  assert.equal(stopRungFromOutcome("sigkill", "linux"), "sigkill");
  assert.equal(stopRungFromOutcome("sigkill", "win32"), "terminate");
  assert.equal(stopRungFromOutcome("alive"), undefined);
  assert.equal(stopRungFromOutcome("already-gone"), undefined);
});
