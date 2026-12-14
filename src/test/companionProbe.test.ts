/** Optional Python companion discovery (roadmap item 11): marker parsing, the spawn boundary, and the mesh_capabilities report. */
import { test } from "node:test";
import assert from "node:assert/strict";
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

function fakePython(t: { after: (fn: () => void) => void }, writers: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "companion-fake-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const script = path.join(dir, "fakepython");
  const payload = JSON.stringify({ meshio: { version: "9.9", writers, readers: ["vtu"] }, meshioplusplus: null, zarr: null });
  fs.writeFileSync(script, `#!/bin/sh\nprintf '%s\\n' 'KKSS_COMPANION_PROBE ${payload.replaceAll("'", "'\\''")}'\n`, { mode: 0o755 });
  return script;
}

test("probeCompanion runs the configured python and reports what it can import", async (t) => {
  const r = await probeCompanion({ python: fakePython(t, ["vtu", "pmsh"]) });
  assert.equal(r.available, true);
  assert.deepEqual(r.meshio?.writers, ["vtu", "pmsh"]);

  const missing = await probeCompanion({ python: path.join(os.tmpdir(), "definitely-not-a-python-binary") });
  assert.equal(missing.available, false);
  assert.match(missing.unavailable ?? "", /could not start/);
});

test("mesh_capabilities names companion-only writers and reports absence honestly", async (t) => {
  const caps = (await meshCapabilities({ companionPython: fakePython(t, ["vtu", "pmsh"]) })) as {
    pythonCompanion: { available: boolean; onlyCompanionWriters: string[]; meshio?: { version?: string } };
  };
  assert.equal(caps.pythonCompanion.available, true);
  assert.deepEqual(caps.pythonCompanion.onlyCompanionWriters, ["pmsh"]);
  assert.equal(caps.pythonCompanion.meshio?.version, "9.9");

  const none = (await meshCapabilities({ companionPython: path.join(os.tmpdir(), "definitely-not-a-python-binary") })) as {
    pythonCompanion: { available: boolean; unavailable?: string; onlyCompanionWriters: string[] };
  };
  assert.equal(none.pythonCompanion.available, false);
  assert.match(none.pythonCompanion.unavailable ?? "", /could not start/);
  assert.deepEqual(none.pythonCompanion.onlyCompanionWriters, []);
});
