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

function fakeCompanionCapabilities(t: { after: (fn: () => void) => void }, opts: { zarr?: string; pyarrow?: string; pxr?: string; h5py?: string } = {}): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "companion-cap-"));
  const writePkg = (dir: string, init: string, version?: string) => {
    const folder = path.join(root, dir);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "__init__.py"), init);
    if (version !== undefined) fs.writeFileSync(path.join(folder, "version.py"), `__version__ = ${JSON.stringify(version)}\n`);
  };
  writePkg("meshio", 'raise ImportError("meshio shadow absent")\n');
  writePkg("numpy", '__version__ = "2.5.5"\n');
  writePkg("meshioplusplus",
    'from . import _helpers\n__version__ = "21.3.0"\n' +
    'def formats(): return {"readable": ["pmsh", "zarr", "usd", "vtu"], "writable": ["pmsh", "zarr", "usd", "vtu"]}\n' +
    'def has_zarr(): return True\n');
  fs.writeFileSync(path.join(root, "meshioplusplus", "_helpers.py"), "");
  if (opts.zarr !== undefined) writePkg("zarr", `__version__ = ${JSON.stringify(opts.zarr)}\n`);
  else writePkg("zarr", 'raise ImportError("No module named zarr")\n');
  if (opts.pyarrow !== undefined) writePkg("pyarrow", `__version__ = ${JSON.stringify(opts.pyarrow)}\n`);
  else writePkg("pyarrow", 'raise ImportError("No module named pyarrow")\n');
  if (opts.pxr !== undefined) {
    writePkg("pxr", "");
    const dist = path.join(root, "usd_core-26.11.dist-info"); fs.mkdirSync(dist); fs.writeFileSync(path.join(dist, "METADATA"), "Name: usd-core\nVersion: 26.11\n");
  } else writePkg("pxr", 'raise ImportError("No module named pxr")\n');
  if (opts.h5py !== undefined) writePkg("h5py", `__version__ = ${JSON.stringify(opts.h5py)}\n`);
  else writePkg("h5py", 'raise ImportError("No module named h5py")\n');
  const previous = process.env.PYTHONPATH;
  process.env.PYTHONPATH = previous ? `${root}${path.delimiter}${previous}` : root;
  t.after(() => {
    if (previous === undefined) delete process.env.PYTHONPATH;
    else process.env.PYTHONPATH = previous;
    fs.rmSync(root, { recursive: true, force: true });
  });
}

test("parseCompanionOutput retains python, dependency errors and capability reports", () => {
  const marker = "KKSS_COMPANION_PROBE " + JSON.stringify({
    python: { version: "3.12.4", executable: "/usr/bin/python3" },
    dependencies: {
      zarr: { package: "zarr", module: "zarr", available: true, version: "3.4.2" },
      "usd-core": { package: "usd-core", module: "pxr", available: false, error: "ModuleNotFoundError: No module named 'pxr'" },
    },
    missingDependencies: [{ package: "usd-core", module: "pxr", error: "ModuleNotFoundError: No module named 'pxr'" }],
    meshio: null,
    meshioplusplus: { version: "21.3.0", capabilities: { usd: { reader: false, writer: false, missingDependencies: ["usd-core"] } } },
    zarr: "3.4.2",
  });
  const r = parseCompanionOutput(marker);
  assert.ok(r);
  assert.equal(r.python?.version, "3.12.4");
  assert.equal(r.missingDependencies?.[0].package, "usd-core");
  assert.equal(r.missingDependencies?.[0].module, "pxr");
  assert.deepEqual(r.meshioplusplus?.capabilities?.usd?.missingDependencies, ["usd-core"]);
});

test("probeCompanion reports missing companion dependencies by name and capability availability", { skip: !PYTHON }, async (t) => {
  fakeCompanionCapabilities(t, { zarr: "3.4.2", pyarrow: "26.0.1" });
  const r = await probeCompanion({ python: PYTHON! });
  assert.equal(r.available, true);
  assert.ok(r.python?.version && r.python.version.length > 0);
  assert.equal(r.meshioplusplus?.version, "21.3.0");
  assert.equal(r.meshioplusplus?.capabilities?.pmsh?.available, true);
  assert.equal(r.meshioplusplus?.capabilities?.zarr?.writer, true);
  assert.equal(r.meshioplusplus?.capabilities?.usd?.writer, false);
  assert.deepEqual(r.meshioplusplus?.capabilities?.usd?.missingDependencies, ["usd-core"]);
  assert.equal(r.meshioplusplus?.capabilities?.datasetExport?.parquet?.available, true);
  assert.deepEqual(r.meshioplusplus?.capabilities?.datasetExport?.hdf5?.missingDependencies, ["h5py"]);
  assert.ok(r.missingDependencies?.some(d => d.package === "usd-core" && d.module === "pxr" && /No module named '?pxr'?/.test(d.error ?? "")));
  assert.ok(r.missingDependencies?.some(d => d.package === "h5py" && d.module === "h5py"));
  assert.equal(r.dependencies?.pyarrow?.version, "26.0.1");
});

test("probeCompanion reports zarr<3 as non-writable and all-present capabilities without missing names", { skip: !PYTHON }, async (t) => {
  fakeCompanionCapabilities(t, { zarr: "2.18.0", pyarrow: "26.0.1", pxr: "26.11", h5py: "3.13.0" });
  const r = await probeCompanion({ python: PYTHON! });
  assert.equal(r.meshioplusplus?.capabilities?.zarr?.reader, true);
  assert.equal(r.meshioplusplus?.capabilities?.zarr?.writer, false);
  assert.match(r.meshioplusplus?.capabilities?.zarr?.note ?? "", /zarr>=3/i);
  assert.deepEqual(r.meshioplusplus?.capabilities?.datasetExport?.zarr?.missingDependencies, ["zarr>=3"]);
  assert.equal(r.meshioplusplus?.capabilities?.usd?.writer, true);
  assert.equal(r.meshioplusplus?.capabilities?.datasetExport?.hdf5?.available, true);
  assert.deepEqual(r.missingDependencies, []);
});

test("mesh_capabilities exposes companion readers/writers, dependencies and capability inventory", { skip: !PYTHON }, async (t) => {
  fakeCompanionCapabilities(t, { zarr: "3.4.2", pyarrow: "26.0.1", pxr: "26.11", h5py: "3.13.0" });
  const caps = (await meshCapabilities({ companionPython: PYTHON! })) as {
    pythonCompanion: {
      available: boolean; python?: { version?: string }; dependencies?: Record<string, { available: boolean }>;
      meshioplusplus?: { capabilities?: { pmsh?: { available: boolean }; usd?: { writer: boolean } } };
      onlyCompanionWriters: string[]; onlyCompanionReaders: string[];
    };
  };
  assert.equal(caps.pythonCompanion.available, true);
  assert.ok(caps.pythonCompanion.python?.version);
  assert.ok(caps.pythonCompanion.onlyCompanionWriters.includes("pmsh"));
  assert.ok(caps.pythonCompanion.onlyCompanionReaders.includes("pmsh"));
  assert.equal(caps.pythonCompanion.meshioplusplus?.capabilities?.pmsh?.available, true);
  assert.equal(caps.pythonCompanion.meshioplusplus?.capabilities?.usd?.writer, true);
  assert.equal(caps.pythonCompanion.dependencies?.zarr?.available, true);
});
