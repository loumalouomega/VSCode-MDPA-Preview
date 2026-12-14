/**
 * Optional Python companion discovery (roadmap item 11, first increment).
 *
 * The meshio++ capabilities that only exist outside the WASM build
 * (node budgets, proximity graphs, PMSH/Zarr dataset shapes, inference)
 * need a Python environment that carries them. This probe asks the
 * configured Python — never silently, never as a bundled claim — what it
 * can actually import: classic `meshio`, `meshioplusplus`, and `zarr`,
 * with the format inventories each exposes. Whatever it cannot start or
 * import is reported by name (`unavailable`, or the library absent), so
 * `mesh_capabilities` can name the backend that provides a capability and
 * say plainly when there is none. Discovery only in this increment: no
 * operation runs through the companion yet.
 *
 * Mirrors `kratosAppProbe.ts`: spawn `python -c`, read one marker line,
 * timeout kills the child, failures resolve to `unavailable` rather than
 * throwing (a missing companion is a normal state, not an error).
 */

import { spawn } from "node:child_process";

const MARKER = "KKSS_COMPANION_PROBE ";

export const COMPANION_PROBE_SCRIPT = `import json, sys
out = {"meshio": None, "meshioplusplus": None, "zarr": None}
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
    for attr in ("WRITERS", "writers", "available_formats"):
        v = getattr(mp, attr, None)
        if v:
            try:
                info["writers"] = sorted(str(x) for x in v)
            except Exception:
                pass
            break
    if "writers" not in info and callable(getattr(mp, "formats", None)):
        try:
            d = mp.formats()
            w = d.get("writable") if isinstance(d, dict) else d
            if w:
                info["writers"] = sorted(str(x) for x in w)
        except Exception:
            pass
    if callable(getattr(mp, "has_zarr", None)):
        try:
            info["zarr"] = bool(mp.has_zarr())
        except Exception:
            pass
    out["meshioplusplus"] = info
except Exception:
    pass
try:
    import zarr
    out["zarr"] = getattr(zarr, "__version__", "?")
except Exception:
    pass
sys.stdout.flush()
print(${JSON.stringify(MARKER)} + json.dumps(out))
`;

export interface CompanionLibrary {
  version?: string | null;
  readers?: string[];
  writers?: string[];
  /** meshioplusplus only: whether its Zarr support is linked. */
  zarr?: boolean;
}

export interface CompanionProbeResult {
  /** At least one of meshio / meshioplusplus is importable. */
  available: boolean;
  meshio?: CompanionLibrary | null;
  meshioplusplus?: CompanionLibrary | null;
  zarr?: string | null;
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
    const value = JSON.parse(line.slice(MARKER.length)) as { meshio?: CompanionLibrary | null; meshioplusplus?: CompanionLibrary | null; zarr?: string | null };
    return {
      available: !!value.meshio || !!value.meshioplusplus,
      meshio: value.meshio ?? null,
      meshioplusplus: value.meshioplusplus ?? null,
      zarr: value.zarr ?? null,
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
