/** Optional Python companion discovery (roadmap item 11): marker parsing, the spawn boundary, and the mesh_capabilities report. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseCompanionOutput, probeCompanion } from "../problemtype/companionProbe";
import { meshCapabilities } from "../mcp/tools";

test("parseCompanionOutput reads the marker line behind banner noise", () => {
  const stdout = [
    "  ___  _   _      _",
    "KKSS_COMPANION_PROBE " + JSON.stringify({ meshio: { version: "5.3.5", writers: ["vtu", "abaqus"], readers: ["vtu"] }, meshioplusplus: null, zarr: "3.0.0" }),
    "",
  ].join("\n");
  const r = parseCompanionOutput(stdout);
  assert.ok(r);
  assert.equal(r.available, true);
  assert.equal(r.meshio?.version, "5.3.5");
  assert.equal(r.zarr, "3.0.0");
  assert.equal(parseCompanionOutput("no marker here"), undefined);
  assert.equal(parseCompanionOutput("KKSS_COMPANION_PROBE {not json"), undefined);
});

function findPython(): string | undefined {
  for (const cmd of ["python3", "python"]) {
    const r = spawnSync(cmd, ["-c", "print(40+2)"], { encoding: "utf8" });
    if (r.status === 0 && r.stdout.trim() === "42") return cmd;
  }
  return undefined;
}
const PYTHON = findPython();

/**
 * A fake `meshio` package placed first on PYTHONPATH, so a real interpreter
 * imports it when the probe runs, plus a `meshioplusplus` shadow that fails
 * to import so a companion installed on the machine cannot leak its writers
 * into the report. A shell-script stand-in for python itself only works where
 * `#!/bin/sh` is honoured, and the probe's spawn boundary has to be exercised
 * on Windows too. Restores PYTHONPATH and removes the tree after the test.
 */
function fakeCompanion(t: { after: (fn: () => void) => void }, writers: string[]): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "companion-fake-"));
  const pkg = path.join(root, "meshio");
  fs.mkdirSync(pkg);
  fs.writeFileSync(path.join(pkg, "__init__.py"), 'from . import _helpers\n__version__ = "9.9"\n');
  const entries = writers.map((w) => `${JSON.stringify(w)}: None`).join(", ");
  fs.writeFileSync(path.join(pkg, "_helpers.py"), `_writer_map = {${entries}}\nreader_map = {"vtu": None}\n`);
  const absent = path.join(root, "meshioplusplus");
  fs.mkdirSync(absent);
  fs.writeFileSync(path.join(absent, "__init__.py"), 'raise ImportError("not installed for this test")\n');
  const previous = process.env.PYTHONPATH;
  process.env.PYTHONPATH = previous ? `${root}${path.delimiter}${previous}` : root;
  t.after(() => {
    if (previous === undefined) delete process.env.PYTHONPATH;
    else process.env.PYTHONPATH = previous;
    fs.rmSync(root, { recursive: true, force: true });
  });
}

test("probeCompanion reports a python that cannot start without throwing", async () => {
  const missing = await probeCompanion({ python: path.join(os.tmpdir(), "definitely-not-a-python-binary") });
  assert.equal(missing.available, false);
  assert.match(missing.unavailable ?? "", /could not start/);
});

// The Python half runs under a real interpreter, skipped (reported, not
// passed) when none is installed, as applications.test.ts does.
test("probeCompanion runs the configured python and reports what it can import", { skip: !PYTHON }, async (t) => {
  fakeCompanion(t, ["vtu", "pmsh"]);
  const r = await probeCompanion({ python: PYTHON! });
  assert.equal(r.available, true);
  // The probe reports the writer map's keys sorted.
  assert.deepEqual(r.meshio?.writers, ["pmsh", "vtu"]);
});

test("mesh_capabilities reports an absent companion honestly", async () => {
  const none = (await meshCapabilities({ companionPython: path.join(os.tmpdir(), "definitely-not-a-python-binary") })) as {
    pythonCompanion: { available: boolean; unavailable?: string; onlyCompanionWriters: string[] };
  };
  assert.equal(none.pythonCompanion.available, false);
  assert.match(none.pythonCompanion.unavailable ?? "", /could not start/);
  assert.deepEqual(none.pythonCompanion.onlyCompanionWriters, []);
});

test("mesh_capabilities names companion-only writers", { skip: !PYTHON }, async (t) => {
  fakeCompanion(t, ["vtu", "pmsh"]);
  const caps = (await meshCapabilities({ companionPython: PYTHON! })) as {
    pythonCompanion: { available: boolean; onlyCompanionWriters: string[]; meshio?: { version?: string } };
  };
  assert.equal(caps.pythonCompanion.available, true);
  assert.deepEqual(caps.pythonCompanion.onlyCompanionWriters, ["pmsh"]);
  assert.equal(caps.pythonCompanion.meshio?.version, "9.9");
});
