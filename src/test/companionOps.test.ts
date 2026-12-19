/** Optional Python companion operations and predicted-field comparison (roadmap item 11). */
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs/promises";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { companionExportDataset, companionMeshConvert, companionComparePrediction } from "../mcp/tools";
import { bindPlotRun } from "../parser/plot/runs";
import { plotHash } from "../parser/plot/revision";
import { EXECUTION_FILE } from "../problemtype/runReceipt";
import { removeScratchDir } from "./scratchCleanup";

function findPython(): string | undefined {
  for (const cmd of ["python3", "python"]) {
    const r = spawnSync(cmd, ["-c", "print(40+2)"], { encoding: "utf8" });
    if (r.status === 0 && r.stdout.trim() === "42") return cmd;
  }
  return undefined;
}
const PYTHON = findPython();

function fakeCompanion(t: { after: (fn: () => void) => void }, opts: { missing?: string[]; zarrVersion?: string } = {}): void {
  const root = mkdtempSync(path.join(os.tmpdir(), "companion-ops-"));
  const missing = new Set(opts.missing ?? []);
  const writePkg = (dir: string, body: string) => {
    const folder = path.join(root, dir);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, "__init__.py"), body);
  };
  writePkg("numpy", missing.has("numpy") ? 'raise ImportError("No module named numpy")\n' : '__version__ = "2.5.5"\n');
  writePkg("zarr", missing.has("zarr") ? 'raise ImportError("No module named zarr")\n' : `__version__ = ${JSON.stringify(opts.zarrVersion ?? "3.4.2")}\n`);
  writePkg("pyarrow", missing.has("pyarrow") ? 'raise ImportError("No module named pyarrow")\n' : '__version__ = "26.0.1"\n');
  writePkg("h5py", missing.has("h5py") ? 'raise ImportError("No module named h5py")\n' : '__version__ = "3.13.0"\n');
  if (missing.has("usd-core")) writePkg("pxr", 'raise ImportError("No module named pxr")\n');
  else writePkg("pxr", '__version__ = "26.11"\n');
  writePkg("meshioplusplus", `import json, os, shutil
from types import SimpleNamespace
__version__ = "21.3.0"
class Mesh:
    def __init__(self, source, points=3, cells=(("triangle", 1),)):
        self.source = source
        self.points = [[0.0, 0.0, 0.0] for _ in range(points)]
        self.cells = [SimpleNamespace(type=t, data=[0] * n) for t, n in cells]
def read(path):
    source = path
    if os.path.isdir(path):
        meta = os.path.join(path, "meta.json")
        if os.path.isfile(meta):
            source = json.load(open(meta))["source"]
    return Mesh(source)
def write(path, mesh, file_format=None, **kwargs):
    if path.endswith((".pmsh", ".zarr")):
        os.makedirs(path)
        json.dump({"source": mesh.source}, open(os.path.join(path, "meta.json"), "w"))
    elif path.endswith(".usd"):
        open(path, "wb").write(b"fake usd")
    else:
        shutil.copyfile(mesh.source, path)
def write_dataset(source, path, location="point", format="parquet", mesh_id="stem", **kwargs):
    if isinstance(source, str):
        import glob
        entries = glob.glob(source)
    else:
        entries = list(source)
    if format == "parquet":
        os.makedirs(path)
        manifest = {"layout_version": 1, "meshioplusplus_version": __version__, "location": location, "columns": ["x", "y", "z", "TEMP"], "entries": [{"mesh_id": "frame_%d" % i, "source_path": str(p), "time": None, "time_source": "file", "num_rows": 3} for i, p in enumerate(entries)]}
        json.dump(manifest, open(os.path.join(path, "meshioplusplus_dataset.json"), "w"))
        return manifest
    if format == "zarr":
        os.makedirs(path)
        open(os.path.join(path, "zarr.json"), "w").write("{}")
        return {"layout_version": 1, "meshioplusplus_version": __version__, "location": location, "columns": ["x", "y", "z", "TEMP"], "entries": [{"mesh_id": "frame_%d" % i, "source_path": str(p), "time": None, "time_source": "file", "num_rows": 3} for i, p in enumerate(entries)]}
    if format == "hdf5":
        open(path, "wb").write(b"hdf5")
        return {"layout_version": 1, "meshioplusplus_version": __version__, "location": location, "columns": [], "entries": []}
    raise ValueError("unknown format " + str(format))
`);
  const previous = process.env.PYTHONPATH;
  process.env.PYTHONPATH = previous ? `${root}${path.delimiter}${previous}` : root;
  t.after(() => {
    if (previous === undefined) delete process.env.PYTHONPATH;
    else process.env.PYTHONPATH = previous;
    rmSync(root, { recursive: true, force: true });
  });
}

async function scratch(): Promise<string> { return fs.mkdtemp(path.join(os.tmpdir(), "companion-ops-case-")); }

const vtk = (values: number[], name = "TEMP") => `# vtk DataFile Version 3.0\nFixture\nASCII\nDATASET UNSTRUCTURED_GRID\nPOINTS ${values.length} float\n${values.map((_, i) => `${i} 0 0`).join("\n")}\nCELLS 1 2\n1 0\nCELL_TYPES 1\n1\nPOINT_DATA ${values.length}\nSCALARS ${name} float 1\nLOOKUP_TABLE default\n${values.join(" ")}\n`;
const vtu = (values: number[], name = "TEMP") => `<?xml version="1.0"?>\n<VTKFile type="UnstructuredGrid" version="0.1" byte_order="LittleEndian">\n<UnstructuredGrid><Piece NumberOfPoints="${values.length}" NumberOfCells="1">\n<Points><DataArray type="Float32" Name="Points" NumberOfComponents="3" format="ascii">${values.map((_, i) => `${i} 0 0`).join(" ")}</DataArray></Points>\n<Cells><DataArray type="Int32" Name="connectivity" format="ascii">${values.map((_, i) => i).join(" ")}</DataArray><DataArray type="Int32" Name="offsets" format="ascii">${values.length}</DataArray><DataArray type="UInt8" Name="types" format="ascii">4</DataArray></Cells>\n<PointData><DataArray type="Float64" Name="${name}" format="ascii">${values.join(" ")}</DataArray></PointData>\n</Piece></UnstructuredGrid></VTKFile>\n`;

test("companion mesh conversion reports output metadata and refuses existing outputs", { skip: !PYTHON }, async (t) => {
  fakeCompanion(t);
  const dir = await scratch();
  try {
    const input = path.join(dir, "mesh.vtk"); await fs.writeFile(input, vtk([1, 2, 3]));
    const output = path.join(dir, "mesh.pmsh");
    const result = await companionMeshConvert({ path: input, outputPath: output, companionPython: PYTHON! }) as any;
    assert.equal(result.ok, true); assert.equal(result.inputFormat, "vtk"); assert.equal(result.outputFormat, "pmsh");
    assert.equal(result.mesh.points, 3); assert.equal(result.mesh.cellCount, 1);
    assert.equal(result.storage.kind, "directory"); assert.equal(result.ownership.status, "unverified");
    assert.equal(result.meshioplusplusVersion, "21.3.0"); assert.ok(Array.isArray(result.warnings));
    await assert.rejects(() => companionMeshConvert({ path: input, outputPath: output, companionPython: PYTHON! }), /refusing to overwrite/);
    // Companion-only input can be converted back for the existing parsers.
    const back = path.join(dir, "back.vtk");
    const restored = await companionMeshConvert({ path: output, outputPath: back, companionPython: PYTHON! }) as any;
    assert.equal(restored.outputFormat, "vtk"); assert.equal(await fs.readFile(back, "utf8"), await fs.readFile(input, "utf8"));
    // Overwriting/inside the input source is refused.
    await assert.rejects(() => companionMeshConvert({ path: input, outputPath: input, companionPython: PYTHON! }), /cannot overwrite|refusing to overwrite/);
  } finally { await removeScratchDir(dir); }
});

test("companion operations name missing dependencies by package and enforce zarr>=3", { skip: !PYTHON }, async (t) => {
  fakeCompanion(t, { missing: ["usd-core", "h5py"] });
  const dir = await scratch();
  try {
    const input = path.join(dir, "mesh.vtk"); await fs.writeFile(input, vtk([1, 2, 3]));
    await assert.rejects(() => companionMeshConvert({ path: input, outputPath: path.join(dir, "mesh.usd"), companionPython: PYTHON! }), /usd-core/);
    await assert.rejects(() => companionExportDataset({ paths: [input], outputPath: path.join(dir, "data"), format: "hdf5", companionPython: PYTHON! }), /h5py/);
    assert.equal(existsSync(path.join(dir, "mesh.usd")), false);
    assert.equal(existsSync(path.join(dir, "data")), false);
  } finally { await removeScratchDir(dir); }
  fakeCompanion(t, { zarrVersion: "2.18.0" });
  const dir2 = await scratch();
  try {
    const input = path.join(dir2, "mesh.vtk"); await fs.writeFile(input, vtk([1, 2, 3]));
    await assert.rejects(() => companionMeshConvert({ path: input, outputPath: path.join(dir2, "mesh.zarr"), companionPython: PYTHON! }), /zarr>=3/);
    await assert.rejects(() => companionExportDataset({ paths: [input], outputPath: path.join(dir2, "data.zarr"), format: "zarr", companionPython: PYTHON! }), /zarr>=3/);
  } finally { await removeScratchDir(dir2); }
});

test("companion dataset export streams paths, patterns and verified run results", { skip: !PYTHON }, async (t) => {
  fakeCompanion(t);
  const dir = await scratch(), outRoot = await scratch();
  try {
    const files = [path.join(dir, "Main_0_0.vtk"), path.join(dir, "Main_0_1.vtk")];
    for (const [i, file] of files.entries()) await fs.writeFile(file, vtk([i + 1, i + 2, i + 3]));
    const output = path.join(dir, "dataset");
    const exported = await companionExportDataset({ paths: files, outputPath: output, format: "parquet", companionPython: PYTHON! }) as any;
    assert.equal(exported.ok, true); assert.equal(exported.format, "parquet"); assert.equal(exported.streaming, true);
    assert.equal(exported.entryCount, 2); assert.equal(exported.entries.length, 2); assert.equal(exported.columns.includes("TEMP"), true);
    assert.equal(exported.manifestPath, path.join(output, "meshioplusplus_dataset.json"));
    assert.equal(exported.ownership.status, "unverified");
    assert.ok(existsSync(exported.manifestPath));
    await assert.rejects(() => companionExportDataset({ paths: files, outputPath: output, companionPython: PYTHON! }), /refusing to overwrite/);
    // Glob pattern form.
    const patternOutput = path.join(dir, "pattern.zarr");
    const patterned = await companionExportDataset({ pattern: path.join(dir, "Main_0_*.vtk"), outputPath: patternOutput, format: "zarr", companionPython: PYTHON! }) as any;
    assert.equal(patterned.source.kind, "pattern"); assert.equal(patterned.entryCount, 2);
    // Verified run binding: before/after verification and verified ownership.
    const mesh = path.join(dir, "input.mdpa"), recordPath = path.join(dir, EXECUTION_FILE);
    await fs.writeFile(mesh, "Begin Nodes\n1 0 0 0\nEnd Nodes\n");
    const receipt = {
      version: 1, ownerId: "study-a", requestId: "request-a", jobId: "run-a", state: "succeeded", runDirectory: dir, meshPath: mesh, createdAt: 1, updatedAt: 2,
      artifacts: [{ role: "mesh", path: mesh, revision: plotHash(await fs.readFile(mesh)) }, ...await Promise.all(files.map(async file => ({ role: "result", path: file, revision: plotHash(await fs.readFile(file)) })))],
    };
    await fs.writeFile(recordPath, JSON.stringify(receipt));
    const run = await bindPlotRun(recordPath, files[0]);
    const ownedOutput = path.join(outRoot, "owned-dataset");
    const owned = await companionExportDataset({ resultPath: files[0], run, outputPath: ownedOutput, companionPython: PYTHON! }) as any;
    assert.equal(owned.ownership.status, "verified"); assert.equal(owned.ownership.runVerification.verifiedBefore, true); assert.equal(owned.ownership.runVerification.verifiedAfter, true);
    assert.deepEqual(owned.source.paths, files); assert.equal(owned.entryCount, 2);
    await assert.rejects(() => companionExportDataset({ resultPath: files[0], run, outputPath: path.join(dir, "inside"), companionPython: PYTHON! }), /inside the verified run directory/);
    // Tampered run file refuses before writing any output.
    await fs.writeFile(files[1], vtk([9, 9, 9]));
    const tamperedOutput = path.join(outRoot, "tampered");
    await assert.rejects(() => companionExportDataset({ resultPath: files[0], run, outputPath: tamperedOutput, companionPython: PYTHON! }), /revision missing or changed|stale or unresolved/);
    assert.equal(existsSync(tamperedOutput), false);
  } finally { await removeScratchDir(dir); await removeScratchDir(outRoot); }
});

test("predicted field comparison labels sources separately, matches by entity ID and computes explicit metrics", async () => {
  const dir = await scratch();
  try {
    const reference = path.join(dir, "solver.vtk"), predicted = path.join(dir, "prediction.vtk");
    await fs.writeFile(reference, vtk([1, 2, 4], "TEMP"));
    await fs.writeFile(predicted, vtk([1, 3, 6], "TEMP_pred"));
    const result = await companionComparePrediction({ path: reference, predictedPath: predicted, variable: "TEMP" }) as any;
    assert.equal(result.reference.association, "solver-output");
    assert.equal(result.predicted.association, "predicted");
    assert.match(result.predicted.label, /not solver output/);
    assert.equal(result.labelled.reference, "solver-output reference");
    assert.equal(result.labelled.predicted, "predicted field, not solver output");
    assert.equal(result.models.reference.nodeCount, 3);
    assert.equal(result.models.reference.cellCount, 1);
    assert.equal(result.comparison.comparable, true);
    const m = result.comparison.metrics;
    assert.equal(m.matchedEntities, 3); assert.equal(m.finitePairs, 3);
    assert.ok(Math.abs(m.bias - 1) < 1e-12); assert.ok(Math.abs(m.mae - 1) < 1e-12);
    assert.ok(Math.abs(m.rmse - Math.sqrt(5 / 3)) < 1e-12); assert.equal(m.maxAbsError, 2);
    assert.ok(Math.abs(m.relativeL2 - Math.sqrt(5 / 21)) < 1e-12);
    assert.ok(Math.abs(m.r2 - (-1 / 14)) < 1e-12);
    assert.equal(result.samples.length, 3); assert.deepEqual(result.samples[1].error, [1]);
    // A missing predicted entity is a gap, not zero.
    const partial = path.join(dir, "partial.vtk");
    await fs.writeFile(partial, vtk([1, 3], "TEMP_pred"));
    const partialResult = await companionComparePrediction({ path: reference, predictedPath: partial, variable: "TEMP" }) as any;
    assert.equal(partialResult.comparison.metrics.matchedEntities, 2);
    assert.equal(partialResult.comparison.metrics.missingPredictedEntities, 1);
    assert.match(partialResult.comparison.diagnostics.join(" "), /no predicted value/);
    // A constant reference has no R²; no arbitrary score is invented.
    const constant = path.join(dir, "constant.vtk"), constantPred = path.join(dir, "constant_pred.vtk");
    await fs.writeFile(constant, vtk([2, 2], "TEMP")); await fs.writeFile(constantPred, vtk([3, 1], "TEMP_pred"));
    const constantResult = await companionComparePrediction({ path: constant, predictedPath: constantPred, variable: "TEMP" }) as any;
    assert.equal(constantResult.comparison.metrics.r2, null);
    assert.match(constantResult.comparison.diagnostics.join(" "), /constant/);
    await assert.rejects(() => companionComparePrediction({ path: reference, predictedPath: reference, variable: "TEMP" }), /distinct files/);
    await assert.rejects(() => companionComparePrediction({ path: reference, predictedPath: predicted, variable: "MISSING" }), /Available fields/);
  } finally { await removeScratchDir(dir); }
});

test("prediction comparison converts companion-only predicted formats and names missing dependencies", { skip: !PYTHON }, async (t) => {
  fakeCompanion(t);
  const dir = await scratch();
  try {
    const reference = path.join(dir, "solver.vtk"), sourcePredicted = path.join(dir, "prediction.vtk");
    await fs.writeFile(reference, vtk([1, 2, 4], "TEMP"));
    await fs.writeFile(sourcePredicted, vtu([1, 3, 6], "TEMP_pred"));
    const pmsh = path.join(dir, "prediction.pmsh");
    await fs.mkdir(pmsh); await fs.writeFile(path.join(pmsh, "meta.json"), JSON.stringify({ source: sourcePredicted }));
    const result = await companionComparePrediction({ path: reference, predictedPath: pmsh, variable: "TEMP", companionPython: PYTHON! }) as any;
    assert.equal(result.comparison.comparable, true);
    assert.equal(result.predicted.convertedFromCompanionFormat, "pmsh");
    assert.match(String(result.predicted.label), /not solver output/);
    assert.ok(Math.abs(result.comparison.metrics.rmse - Math.sqrt(5 / 3)) < 1e-12);
  } finally { await removeScratchDir(dir); }
});
