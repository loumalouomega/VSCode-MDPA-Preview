/**
 * Optional Python companion discovery (roadmap item 11).
 *
 * The meshio++ capabilities that only exist outside the WASM build
 * (PMSH/Zarr/USD formats, streaming dataset export, predicted-field
 * inference) need a Python environment that carries them. This probe asks
 * the configured Python — never silently, never as a bundled claim — what it
 * can actually import: classic `meshio`, `meshioplusplus` (and its formats),
 * and the optional `numpy`/`zarr`/`pyarrow`/`usd-core`/`h5py` dependencies.
 * Whatever it cannot start or import is reported by name (`unavailable`, the
 * missing dependency table with package/module/error, and per-capability
 * `missingDependencies`), so `mesh_capabilities` can name the backend that
 * provides a capability and say plainly when there is none.
 *
 * Mirrors `kratosAppProbe.ts`: spawn `python -c`, read one marker line,
 * timeout kills the child, failures resolve to `unavailable` rather than
 * throwing (a missing companion is a normal state, not an error).
 */

import { spawn } from "node:child_process";

const MARKER = "KKSS_COMPANION_PROBE ";

export const COMPANION_PROBE_SCRIPT = `import importlib, importlib.metadata, json, platform, sys
def _version(package, module, mod):
    try:
        v = getattr(mod, "__version__", None)
    except Exception:
        v = None
    if v is None:
        try:
            v = importlib.metadata.version(package)
        except Exception:
            v = None
    return str(v) if v is not None else None
def _dep(package, module):
    try:
        mod = importlib.import_module(module)
        return {"package": package, "module": module, "available": True, "version": _version(package, module, mod)}
    except Exception as exc:
        return {"package": package, "module": module, "available": False, "error": type(exc).__name__ + ": " + str(exc)}
def _major(version):
    try:
        return int(str(version).split(".")[0])
    except Exception:
        return 0
def _missing(packages, deps):
    return [p for p in packages if not deps.get(p, {}).get("available")]
out = {
    "python": {"version": platform.python_version(), "executable": sys.executable},
    "dependencies": {},
    "missingDependencies": [],
    "meshio": None,
    "meshioplusplus": None,
    "zarr": None,
}
deps = out["dependencies"]
for package, module in [("numpy", "numpy"), ("zarr", "zarr"), ("pyarrow", "pyarrow"), ("usd-core", "pxr"), ("h5py", "h5py")]:
    deps[package] = _dep(package, module)
if deps["zarr"].get("available"):
    out["zarr"] = deps["zarr"].get("version")
out["missingDependencies"] = [
    {"package": d["package"], "module": d["module"], **({"error": d["error"]} if d.get("error") else {})}
    for d in deps.values() if not d.get("available")
]
try:
    import meshio
    def _names(attr):
        d = getattr(meshio._helpers, attr, None)
        return sorted(d) if isinstance(d, dict) else []
    out["meshio"] = {"version": getattr(meshio, "__version__", "?"), "writers": _names("_writer_map"), "readers": _names("reader_map")}
except Exception:
    pass
try:
    import meshioplusplus as mp
    info = {"version": getattr(mp, "__version__", None)}
    writable, readable = set(), set()
    for attr in ("WRITERS", "writers", "available_formats"):
        v = getattr(mp, attr, None)
        if v:
            try:
                writable = set(str(x) for x in v)
            except Exception:
                pass
            break
    if not writable and callable(getattr(mp, "formats", None)):
        try:
            d = mp.formats()
            if isinstance(d, dict):
                writable = set(str(x) for x in (d.get("writable") or []))
                readable = set(str(x) for x in (d.get("readable") or []))
            elif d:
                writable = set(str(x) for x in d)
        except Exception:
            pass
    if callable(getattr(mp, "formats", None)):
        try:
            d = mp.formats()
            if isinstance(d, dict):
                if d.get("writable") is not None:
                    writable = set(str(x) for x in d.get("writable") or [])
                if d.get("readable") is not None:
                    readable = set(str(x) for x in d.get("readable") or [])
        except Exception:
            pass
    if writable:
        info["writers"] = sorted(writable)
    if readable:
        info["readers"] = sorted(readable)
    linked_zarr = None
    if callable(getattr(mp, "has_zarr", None)):
        try:
            linked_zarr = bool(mp.has_zarr())
            info["zarr"] = linked_zarr
        except Exception:
            pass
    zarr_dep = deps["zarr"]
    zarr_major = _major(zarr_dep.get("version"))
    zarr_read = "zarr" in readable and bool(zarr_dep.get("available"))
    zarr_write = "zarr" in writable and bool(zarr_dep.get("available")) and zarr_major >= 3
    usd_dep = deps["usd-core"]
    dataset = {
        "parquet": {"available": bool(deps["pyarrow"].get("available")), "missingDependencies": _missing(["pyarrow"], deps)},
        "zarr": {"available": bool(zarr_dep.get("available")) and zarr_major >= 3, "missingDependencies": _missing(["zarr"], deps) + ([] if (not zarr_dep.get("available") or zarr_major >= 3) else ["zarr>=3"])},
        "hdf5": {"available": bool(deps["h5py"].get("available")), "missingDependencies": _missing(["h5py"], deps)},
    }
    if zarr_dep.get("available") and zarr_major < 3:
        dataset["zarr"]["note"] = "writing requires zarr>=3 (found " + str(zarr_dep.get("version")) + ")"
    info["capabilities"] = {
        "pmsh": {"available": "pmsh" in writable and "pmsh" in readable, "reader": "pmsh" in readable, "writer": "pmsh" in writable, "missingDependencies": []},
        "zarr": {"reader": zarr_read, "writer": zarr_write, "linked": linked_zarr, **({"note": "writing requires zarr>=3 (found " + str(zarr_dep.get("version")) + ")"} if (zarr_dep.get("available") and zarr_major < 3) else {}), "missingDependencies": _missing(["zarr"], deps)},
        "usd": {"reader": "usd" in readable and bool(usd_dep.get("available")), "writer": "usd" in writable and bool(usd_dep.get("available")), "missingDependencies": _missing(["usd-core"], deps)},
        "datasetExport": dataset,
    }
    out["meshioplusplus"] = info
except Exception:
    pass
sys.stdout.flush()
print(${JSON.stringify(MARKER)} + json.dumps(out))
`;

export interface CompanionPython {
  version?: string;
  executable?: string;
}
export interface CompanionDependency {
  package: string;
  module: string;
  available: boolean;
  version?: string | null;
  error?: string;
}
export interface CompanionMissingDependency {
  package: string;
  module: string;
  error?: string;
}
export interface CompanionFormatCapability {
  available?: boolean;
  reader?: boolean;
  writer?: boolean;
  linked?: boolean | null;
  note?: string;
  missingDependencies: string[];
}
export interface CompanionDatasetExportCapability {
  available: boolean;
  missingDependencies: string[];
  note?: string;
}
export interface CompanionCapabilities {
  pmsh?: CompanionFormatCapability;
  zarr?: CompanionFormatCapability;
  usd?: CompanionFormatCapability;
  datasetExport?: { parquet: CompanionDatasetExportCapability; zarr: CompanionDatasetExportCapability; hdf5: CompanionDatasetExportCapability };
  [key: string]: unknown;
}
export interface CompanionLibrary {
  version?: string | null;
  readers?: string[];
  writers?: string[];
  /** meshioplusplus only: whether its Zarr support is linked. */
  zarr?: boolean;
  capabilities?: CompanionCapabilities;
}

export interface CompanionProbeResult {
  /** At least one of meshio / meshioplusplus is importable. */
  available: boolean;
  python?: CompanionPython;
  meshio?: CompanionLibrary | null;
  meshioplusplus?: CompanionLibrary | null;
  zarr?: string | null;
  /** Optional companion dependencies probed by import; unavailable entries carry the error text. */
  dependencies?: Record<string, CompanionDependency>;
  /** Every unavailable dependency, named by package and import module. */
  missingDependencies?: CompanionMissingDependency[];
  /** Set when the probe could not run at all (no python, timeout, crash). */
  unavailable?: string;
}

export interface CompanionProbeOptions {
  python: string;
  timeoutMs?: number;
}

/** Reads the marker line out of the probe's stdout. */
export function parseCompanionOutput(stdout: string): CompanionProbeResult | undefined {
  const line = stdout.split(/\r?\n/).reverse().find((l) => l.startsWith(MARKER));
  if (!line) return undefined;
  try {
    const value = JSON.parse(line.slice(MARKER.length)) as {
      python?: CompanionPython;
      meshio?: CompanionLibrary | null;
      meshioplusplus?: CompanionLibrary | null;
      zarr?: string | null;
      dependencies?: Record<string, CompanionDependency>;
      missingDependencies?: CompanionMissingDependency[];
    };
    const available = !!value.meshio || !!value.meshioplusplus;
    return {
      available,
      ...(value.python ? { python: value.python } : {}),
      meshio: value.meshio ?? null,
      meshioplusplus: value.meshioplusplus ?? null,
      zarr: value.zarr ?? null,
      ...(value.dependencies ? { dependencies: value.dependencies } : {}),
      ...(value.missingDependencies ? { missingDependencies: value.missingDependencies } : {}),
    };
  } catch {
    return undefined;
  }
}

export function probeCompanion(opts: CompanionProbeOptions): Promise<CompanionProbeResult> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const done = (r: CompanionProbeResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(r);
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(opts.python, ["-c", COMPANION_PROBE_SCRIPT], { shell: false, windowsHide: true });
    } catch (err) {
      resolve({ available: false, unavailable: `could not start ${opts.python}: ${err instanceof Error ? err.message : String(err)}` });
      return;
    }
    const timer = setTimeout(() => {
      child.kill();
      done({ available: false, unavailable: `${opts.python} did not answer within ${Math.round((opts.timeoutMs ?? 15000) / 1000)} s` });
    }, opts.timeoutMs ?? 15000);
    child.stdout?.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr?.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("error", (err) => done({ available: false, unavailable: `could not start ${opts.python}: ${err.message}` }));
    child.on("close", (code) => {
      const parsed = parseCompanionOutput(stdout);
      if (parsed) done(parsed);
      else done({ available: false, unavailable: `${opts.python} exited with code ${code}${stderr.trim() ? `: ${stderr.trim().split(/\r?\n/).pop()}` : ""}` });
    });
  });
}
