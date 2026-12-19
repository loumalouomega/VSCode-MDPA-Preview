/**
 * Optional Python companion operations (roadmap item 11): real execution
 * through the configured Python environment that carries meshioplusplus'
 * Python-only capabilities (PMSH/Zarr/USD formats and streaming dataset
 * export). One JSON request goes to stdin, one marker line comes back on
 * stdout; failures name missing dependencies instead of dressing up absence
 * as availability. No operation here is claimed when the companion is absent.
 */
import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { defaultPythonPath } from "./kratosEnv";
import { plotSourceIdentity } from "../parser/plot/revision";
import { plotRunInputPaths, verifyPlotRun } from "../parser/plot/runs";
import type { PlotRunBinding } from "../parser/plot/types";

const MARKER = "KKSS_COMPANION_RESULT ";

export const COMPANION_OPERATIONS_SCRIPT = `import contextlib, importlib, importlib.metadata, io, json, os, platform, sys, time, warnings
try:
    import resource
except ImportError:
    resource = None

MARKER = ${JSON.stringify(MARKER)}

def emit(obj):
    sys.stdout.write(MARKER + json.dumps(obj) + "\\n")
    sys.stdout.flush()

def fail(message, missing=()):
    emit({"ok": False, "error": message, "missingDependencies": sorted(set(missing))})
    raise SystemExit(0)

def dependency_version(package, module, mod):
    version = getattr(mod, "__version__", None)
    if version is None:
        try:
            version = importlib.metadata.version(package)
        except Exception:
            version = None
    return str(version) if version is not None else None

def check_dep(package, module, capability, min_major=None):
    try:
        mod = importlib.import_module(module)
    except Exception as exc:
        fail("Missing companion dependency " + package + " (import " + module + ") required for " + capability + ": " + type(exc).__name__ + ": " + str(exc), [package])
    version = dependency_version(package, module, mod)
    if min_major is not None:
        try:
            major = int(str(version).split(".")[0])
        except Exception:
            major = 0
        if major < min_major:
            required = package + ">=" + str(min_major)
            fail(capability + " requires " + required + " (found " + str(version) + ")", [required])
    return version

def peak_rss_bytes():
    if resource is None:
        return None
    usage = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return int(usage if sys.platform == "darwin" else usage * 1024)

def storage(path):
    if os.path.isfile(path):
        return {"kind": "file", "bytes": os.path.getsize(path), "files": 1}
    if os.path.isdir(path):
        total, count = 0, 0
        for root, dirs, names in os.walk(path):
            dirs.sort(); names.sort()
            for name in names:
                file = os.path.join(root, name)
                if os.path.isfile(file):
                    total += os.path.getsize(file)
                    count += 1
        return {"kind": "directory", "bytes": total, "files": count}
    return None

def mesh_summary(mesh):
    blocks = []
    try:
        for block in mesh.cells:
            blocks.append({"type": str(getattr(block, "type", "unknown")), "count": len(getattr(block, "data", []))})
    except Exception:
        pass
    return {
        "points": len(mesh.points) if hasattr(mesh, "points") else None,
        "cellBlocks": blocks,
        "cellCount": sum(b["count"] for b in blocks) if blocks else None,
    }

def meshioplusplus_version(mio):
    return getattr(mio, "__version__", None)

def output_extension(path):
    return os.path.splitext(path)[1].lower()

FORMAT_EXTENSIONS = {
    ".pmsh": "pmsh", ".zarr": "zarr", ".usd": "usd", ".usda": "usd", ".usdc": "usd",
    ".vtu": "vtu", ".vtk": "vtk", ".vtp": "vtp", ".vti": "vti", ".vtr": "vtr",
    ".xdmf": "xdmf", ".xmf": "xdmf", ".med": "med", ".cgns": "cgns", ".exo": "exodus",
    ".e": "exodus", ".stl": "stl", ".obj": "obj", ".ply": "ply", ".msh": "gmsh",
    ".inp": "abaqus", ".bdf": "nastran", ".mesh": "medit", ".meshb": "medit",
}

def check_mesh_dependencies(input_path, output_format, input_format):
    check_dep("numpy", "numpy", "meshioplusplus operations")
    if output_format == "zarr":
        check_dep("zarr", "zarr", "writing a .zarr store", min_major=3)
    elif input_format == "zarr":
        check_dep("zarr", "zarr", "reading a .zarr store")
    if output_format == "usd" or input_format == "usd":
        check_dep("usd-core", "pxr", "reading or writing USD")
    if output_format == "pmsh" or input_format == "pmsh":
        check_dep("numpy", "numpy", "reading or writing .pmsh")

def operation_mesh_convert(req):
    source = req.get("input")
    target = req.get("output")
    if not isinstance(source, str) or not source or not os.path.exists(source):
        fail("Input path does not exist: " + str(source))
    if not isinstance(target, str) or not target:
        fail("Output path is required.")
    if os.path.exists(target):
        fail("Output already exists; refusing to overwrite: " + target)
    requested = req.get("format")
    in_ext = output_extension(source)
    out_ext = output_extension(target)
    input_format = FORMAT_EXTENSIONS.get(in_ext, in_ext.lstrip(".") or None)
    output_format = requested or FORMAT_EXTENSIONS.get(out_ext, out_ext.lstrip(".") or None)
    if not output_format:
        fail("Choose an output format or a file extension meshioplusplus can write.")
    check_mesh_dependencies(source, output_format, input_format)
    try:
        import meshioplusplus as mio
    except Exception as exc:
        fail("meshioplusplus is not importable in this companion Python: " + type(exc).__name__ + ": " + str(exc))
    error_text, warn_lines = io.StringIO(), []
    started = time.time()
    try:
        with contextlib.redirect_stderr(error_text), warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            mesh = mio.read(source)
            mio.write(target, mesh)
            summary = mesh_summary(mesh)
    except Exception as exc:
        text = error_text.getvalue().strip()
        fail("Companion mesh conversion failed: " + type(exc).__name__ + ": " + str(exc) + ((" | " + text) if text else ""))
    elapsed_ms = round((time.time() - started) * 1000, 3)
    warn_lines = [line.strip() for line in error_text.getvalue().splitlines() if line.strip()]
    for item in caught:
        message = "Warning: " + str(item.message)
        if message not in warn_lines:
            warn_lines.append(message)
    emit({
        "ok": True, "input": os.path.abspath(source), "output": os.path.abspath(target),
        "inputFormat": input_format, "outputFormat": output_format, "mesh": summary,
        "storage": storage(target), "warnings": warn_lines, "elapsedMs": elapsed_ms,
        "peakRssBytes": peak_rss_bytes(), "python": platform.python_version(),
        "meshioplusplusVersion": meshioplusplus_version(mio),
    })

def operation_dataset_export(req):
    target = req.get("output")
    fmt = req.get("format") or "parquet"
    location = req.get("location") or "point"
    mesh_id = req.get("meshId") or "stem"
    source = req.get("source")
    if not isinstance(target, str) or not target:
        fail("outputPath is required for dataset export.")
    if os.path.exists(target):
        fail("Output already exists; refusing to overwrite: " + target)
    if fmt not in ("parquet", "zarr", "hdf5"):
        fail("Unsupported companion dataset format: " + str(fmt) + " (expected parquet, zarr or hdf5).")
    if location not in ("point", "cell"):
        fail("Dataset location must be point or cell.")
    if mesh_id not in ("stem", "index"):
        fail("Dataset meshId must be stem or index.")
    if fmt == "parquet":
        check_dep("pyarrow", "pyarrow", "parquet dataset export")
    elif fmt == "zarr":
        check_dep("zarr", "zarr", "zarr dataset export", min_major=3)
    elif fmt == "hdf5":
        check_dep("h5py", "h5py", "hdf5 dataset export")
    check_dep("numpy", "numpy", "meshioplusplus dataset export")
    if isinstance(source, list) and not source:
        fail("Dataset source list is empty.")
    if not isinstance(source, (list, str)) or not source:
        fail("Choose dataset source paths, a pattern, or a run result path.")
    try:
        import meshioplusplus as mio
        from meshioplusplus import write_dataset
    except Exception as exc:
        fail("meshioplusplus is not importable in this companion Python: " + type(exc).__name__ + ": " + str(exc))
    error_text = io.StringIO()
    started = time.time()
    try:
        with contextlib.redirect_stderr(error_text), warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            manifest = write_dataset(source, target, location=location, format=fmt, mesh_id=mesh_id)
    except Exception as exc:
        text = error_text.getvalue().strip()
        fail("Companion dataset export failed: " + type(exc).__name__ + ": " + str(exc) + ((" | " + text) if text else ""))
    elapsed_ms = round((time.time() - started) * 1000, 3)
    warn_lines = [line.strip() for line in error_text.getvalue().splitlines() if line.strip()]
    for item in caught:
        message = "Warning: " + str(item.message)
        if message not in warn_lines:
            warn_lines.append(message)
    entries = manifest.get("entries") or []
    preview = entries[:200]
    manifest_path = None
    if isinstance(target, str):
        candidate = os.path.join(target, "meshioplusplus_dataset.json")
        if os.path.isfile(candidate):
            manifest_path = candidate
    emit({
        "ok": True, "output": os.path.abspath(target), "format": fmt, "location": location, "meshId": mesh_id,
        "columns": manifest.get("columns") or [], "entryCount": len(entries), "entries": preview,
        "entriesTruncated": len(entries) > len(preview),
        "layoutVersion": manifest.get("layout_version"), "manifestPath": manifest_path,
        "streaming": True, "streamingNote": "meshioplusplus.write_dataset keeps one mesh alive at a time",
        "storage": storage(target), "warnings": warn_lines, "elapsedMs": elapsed_ms,
        "peakRssBytes": peak_rss_bytes(), "python": platform.python_version(),
        "meshioplusplusVersion": meshioplusplus_version(mio),
    })

try:
    request = json.load(sys.stdin)
    action = request.get("action") if isinstance(request, dict) else None
    if action == "meshConvert":
        operation_mesh_convert(request)
    elif action == "datasetExport":
        operation_dataset_export(request)
    else:
        fail("Unknown companion operation: " + str(action))
except SystemExit:
    raise
except Exception as exc:
    fail("Companion operation crashed: " + type(exc).__name__ + ": " + str(exc))
`;

export interface CompanionOperationResult {
  ok: true;
  input?: string;
  output: string;
  inputFormat?: string | null;
  outputFormat?: string;
  format?: string;
  location?: string;
  meshId?: string;
  mesh?: { points?: number | null; cellBlocks: { type: string; count: number }[]; cellCount?: number | null };
  columns?: string[];
  entryCount?: number;
  entries?: { mesh_id: string; source_path: string; time?: number | null; time_source?: string; num_rows: number }[];
  entriesTruncated?: boolean;
  layoutVersion?: number;
  manifestPath?: string | null;
  streaming?: boolean;
  streamingNote?: string;
  storage?: { kind: string; bytes: number; files: number } | null;
  warnings: string[];
  elapsedMs: number;
  peakRssBytes: number | null;
  python: string;
  meshioplusplusVersion?: string | null;
}

export interface CompanionRunOptions {
  python: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Resolves the configured companion Python with the same precedence as mesh_capabilities. */
export function resolveCompanionPython(explicit?: string): string {
  return explicit || process.env.MDPA_PYTHON_COMPANION || defaultPythonPath(process.platform);
}

function spawnCompanion<T>(opts: CompanionRunOptions, request: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let child: ReturnType<typeof spawn>;
    const finish = (fn: () => void, kill = false): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", abort);
      if (kill) child?.kill();
      fn();
    };
    const abort = () => finish(() => reject(new Error("Companion operation cancelled.")), true);
    if (opts.signal?.aborted) { reject(new Error("Companion operation cancelled.")); return; }
    try {
      child = spawn(opts.python, ["-c", COMPANION_OPERATIONS_SCRIPT], { shell: false, windowsHide: true });
    } catch (err) {
      reject(new Error(`could not start companion Python ${opts.python}: ${err instanceof Error ? err.message : String(err)}`));
      return;
    }
    const timer = setTimeout(() => {
      finish(() => reject(new Error(`Companion operation did not answer within ${Math.round((opts.timeoutMs ?? 300000) / 1000)} s`)), true);
    }, opts.timeoutMs ?? 300000);
    opts.signal?.addEventListener("abort", abort, { once: true });
    child.on("error", (err) => finish(() => reject(new Error(`could not start companion Python ${opts.python}: ${err.message}`))));
    child.stdout?.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr?.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("close", (code) => {
      const line = stdout.split(/\r?\n/).reverse().find((l) => l.startsWith(MARKER));
      if (!line) {
        finish(() => reject(new Error(`Companion operation failed (exit ${code})${stderr.trim() ? `: ${stderr.trim().split(/\r?\n/).slice(-3).join(" ")}` : ""}`)));
        return;
      }
      let parsed: { ok?: boolean; error?: string; missingDependencies?: string[] } & Record<string, unknown>;
      try { parsed = JSON.parse(line.slice(MARKER.length)); }
      catch { finish(() => reject(new Error("Companion operation returned malformed JSON."))); return; }
      if (parsed.ok !== true) {
        const missing = Array.isArray(parsed.missingDependencies) && parsed.missingDependencies.length ? ` Missing dependencies: ${parsed.missingDependencies.join(", ")}.` : "";
        finish(() => reject(new Error(`${parsed.error ?? "Companion operation failed."}${missing}`)));
        return;
      }
      finish(() => resolve(parsed as T));
    });
    child.stdin?.end(JSON.stringify(request));
  });
}

async function canonicalPathForCompare(file: string): Promise<string> {
  const abs = path.resolve(file);
  try { return await fs.realpath(abs); } catch {
    const parent = path.dirname(abs);
    const realParent = await fs.realpath(parent).catch(() => parent);
    return path.join(realParent, path.basename(abs));
  }
}

const pathKey = (file: string): string => {
  const resolved = path.resolve(file);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
};

const sameOrInside = (directory: string, candidate: string): boolean => {
  const dir = pathKey(directory), file = pathKey(candidate);
  return file === dir || file.startsWith(dir + path.sep);
};

async function assertOutputAbsentAndOutside(outputPath: string, inputs: string[]): Promise<string> {
  const outAbs = path.resolve(outputPath);
  const outReal = await canonicalPathForCompare(outAbs);
  if (await fs.stat(outAbs).then(() => true, () => false)) throw new Error(`Output already exists; refusing to overwrite: ${outAbs}`);
  for (const input of inputs) {
    const inReal = await canonicalPathForCompare(input);
    if (sameOrInside(inReal, outReal)) {
      throw new Error(`Output path cannot overwrite or be inside a source/run input: ${outAbs}`);
    }
  }
  return outAbs;
}

/** Companion-only mesh conversion (PMSH/Zarr/USD or any meshioplusplus-written target). */
export async function companionMeshConvert(args: { path: string; outputPath: string; companionPython?: string }, execution: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<CompanionOperationResult & { ownership: { status: string; note: string } }> {
  const input = path.resolve(args.path);
  const stat = await fs.stat(input).catch(() => undefined);
  if (!stat) throw new Error(`Input path does not exist: ${input}`);
  const output = await assertOutputAbsentAndOutside(args.outputPath, [input]);
  await fs.mkdir(path.dirname(output), { recursive: true });
  const python = resolveCompanionPython(args.companionPython);
  const result = await spawnCompanion<CompanionOperationResult>(
    { python, signal: execution.signal, timeoutMs: execution.timeoutMs ?? 300000 },
    { action: "meshConvert", input, output }
  );
  return { ...result, ownership: { status: "unverified", note: "Companion mesh conversion is a file transformation, not a solver-run ownership claim." } };
}

export interface CompanionDatasetExportResult extends CompanionOperationResult {
  source: { kind: "paths" | "pattern" | "resultPath"; paths?: string[]; pattern?: string; resultPath?: string; frameCount?: number };
  ownership: { status: "verified" | "unverified"; note: string; runVerification?: Record<string, unknown> };
}

/** Streaming dataset export of existing run results or explicit mesh files through meshioplusplus.write_dataset. */
export async function companionExportDataset(args: {
  outputPath: string;
  format?: "parquet" | "zarr" | "hdf5";
  paths?: string[];
  pattern?: string;
  resultPath?: string;
  run?: PlotRunBinding;
  location?: "point" | "cell";
  meshId?: "stem" | "index";
  companionPython?: string;
}, execution: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<CompanionDatasetExportResult> {
  const format = args.format ?? "parquet";
  if (!["parquet", "zarr", "hdf5"].includes(format)) throw new Error("Dataset format must be parquet, zarr or hdf5.");
  if (args.location !== undefined && !["point", "cell"].includes(args.location)) throw new Error("Dataset location must be point or cell.");
  if (args.meshId !== undefined && !["stem", "index"].includes(args.meshId)) throw new Error("Dataset meshId must be stem or index.");
  const modes = [args.paths !== undefined, args.pattern !== undefined, args.resultPath !== undefined].filter(Boolean).length;
  if (modes !== 1) throw new Error("Choose exactly one dataset source: paths, pattern or resultPath.");
  if (args.run && !args.resultPath) throw new Error("`run` binds a resultPath; supply the bound resultPath too.");

  const runBinding = args.run;
  let source: CompanionDatasetExportResult["source"];
  let ownership: CompanionDatasetExportResult["ownership"];
  let inputs: string[] = [];
  let requestSource: string | string[];
  if (args.paths !== undefined) {
    if (!Array.isArray(args.paths) || !args.paths.length || args.paths.length > 5000 || args.paths.some(p => typeof p !== "string" || !p.trim())) {
      throw new Error("Dataset paths must be a non-empty list of at most 5000 file paths.");
    }
    const paths = args.paths.map(p => path.resolve(p));
    for (const file of paths) {
      const stat = await fs.stat(file).catch(() => undefined);
      if (!stat?.isFile()) throw new Error(`Dataset source is missing or not a file: ${file}`);
    }
    inputs = paths; requestSource = paths;
    source = { kind: "paths", paths, frameCount: paths.length };
    ownership = { status: "unverified", note: "Explicit paths are exported as present files without a run ownership binding." };
  } else if (args.pattern !== undefined) {
    if (typeof args.pattern !== "string" || !args.pattern.trim()) throw new Error("Dataset pattern must be a non-empty glob string.");
    const pattern = path.isAbsolute(args.pattern) ? args.pattern : path.resolve(args.pattern);
    requestSource = pattern;
    source = { kind: "pattern", pattern };
    ownership = { status: "unverified", note: "A glob pattern is exported as present files without a run ownership binding." };
  } else {
    const resultPath = path.resolve(args.resultPath!);
    const stat = await fs.stat(resultPath).catch(() => undefined);
    if (!stat) throw new Error(`Result path does not exist: ${resultPath}`);
    let identity;
    if (runBinding) {
      identity = await verifyPlotRun(runBinding, resultPath, execution.signal);
      inputs = await plotRunInputPaths(runBinding);
    } else {
      identity = await plotSourceIdentity(resultPath, execution.signal);
      inputs = identity.files.map(f => f.path).filter((p, i, a) => a.indexOf(p) === i);
    }
    const distinct = [...new Set(identity.steps.map(s => s.path).filter((p): p is string => typeof p === "string" && p.length > 0))];
    const paths = identity.timeline === "files" && distinct.length ? distinct : [resultPath];
    requestSource = paths;
    source = { kind: "resultPath", resultPath, paths, frameCount: paths.length };
    ownership = runBinding
      ? { status: "unverified", note: "Pending post-export verification." }
      : { status: "unverified", note: "No run binding supplied; resultPath files are exported as present content without ownership." };
  }
  const output = await assertOutputAbsentAndOutside(args.outputPath, inputs.length ? inputs : typeof requestSource === "string" ? [] : requestSource);
  if (runBinding) {
    const runPath = await canonicalPathForCompare(runBinding.recordPath);
    const runDir = path.dirname(runPath);
    const outputReal = await canonicalPathForCompare(output);
    if (sameOrInside(runDir, outputReal)) {
      throw new Error("Dataset export output cannot be placed inside the verified run directory.");
    }
  }
  await fs.mkdir(path.dirname(output), { recursive: true });
  const python = resolveCompanionPython(args.companionPython);
  const result = await spawnCompanion<CompanionOperationResult>(
    { python, signal: execution.signal, timeoutMs: execution.timeoutMs ?? 600000 },
    { action: "datasetExport", source: requestSource, output, format, location: args.location ?? "point", meshId: args.meshId ?? "stem" }
  );
  if (runBinding && args.resultPath) {
    try {
      await verifyPlotRun(runBinding, path.resolve(args.resultPath), execution.signal);
    } catch (error) {
      await fs.rm(output, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
    ownership = {
      status: "verified",
      note: "Owning isolated run and source/companion content revisions verified before and after export.",
      runVerification: {
        runId: runBinding.runId, ownerId: runBinding.ownerId, requestId: runBinding.requestId,
        receiptRevision: runBinding.receiptRevision, sourceRevision: runBinding.sourceRevision,
        verifiedBefore: true, verifiedAfter: true,
      },
    };
  }
  return { ...result, source, ownership };
}
