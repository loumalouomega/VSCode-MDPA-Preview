#!/usr/bin/env node
// Verification harness for the optimization and ROM acceptance slice (former
// roadmap item 77):
//   - a shape optimization case with MeshMovingApplication's structural-
//     similarity mesh motion runs through caseRun, lowers the mass objective,
//     and its design-field frames report no inverted element through item 46's
//     aleQualitySeries; the same step with design-surface-only motion inverts
//     elements, showing the mesh-motion path prevented it;
//   - an RBF-enhanced Galerkin ROM case trains and runs with the current
//     Kratos master RomApplication: `kkss-rom-summary-v1.json` records
//     galerkin_rbf, the log carries the RBF-PROM training line, singular values
//     and the RBF basis are written, and ROM frames are produced;
//   - mesh motion is refused by name when MeshMovingApplication cannot be
//     imported, and ANN ROM training is refused by name when TensorFlow
//     cannot be imported.
//
// Usage:
//   node scripts/verify-optimization-rom/run.mjs --python /path/to/opt-python \
//       [--install ~/src/Kratos/bin/Release] \
//       [--rom-python /path/to/rbf-python] [--rom-env KEY=VALUE]... \
//       [--timeout 240] [--out /tmp/verify-optimization-rom] [--list]
//
// The optimization/mesh-moving run uses `--python` (with `--install` when the
// Kratos build is not pip-installed). The RBF ROM run uses `--rom-python`
// (default: the same Python as `--python`) with optional `--rom-env` variables
// (for a compiled build: PYTHONPATH=<build>, LD_LIBRARY_PATH=<mkl>:/<build>/libs).
// Use a Kratos build with RBF-enabled RomApplication (master/10.4.4 lacks
// `rbf_enhanced_settings`).
//
// Environment: KRATOS_PYTHON, KRATOS_INSTALL and KRATOS_ROM_PYTHON override the
// flags. Requires KratosMultiphysics with OptimizationApplication,
// MeshMovingApplication, StructuralMechanicsApplication and (on the ROM Python)
// RomApplication. TensorFlow is deliberately not required: its absence is
// exercised through the refusal check.
// Exit codes: 0 = passed, 1 = failed, 2 = environment error.

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = (p) => require(path.join(ROOT, "out", p));

function args(argv) {
  const o = {
    python: process.env.KRATOS_PYTHON,
    install: process.env.KRATOS_INSTALL,
    romPython: process.env.KRATOS_ROM_PYTHON || "",
    romEnv: {},
    timeout: 240,
    outDir: "",
    list: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--python") o.python = argv[++i];
    else if (a === "--install") o.install = argv[++i];
    else if (a === "--rom-python") o.romPython = argv[++i];
    else if (a === "--rom-env") {
      const pair = argv[++i] ?? "";
      const eq = pair.indexOf("=");
      if (eq <= 0) throw new Error(`--rom-env expects KEY=VALUE, got "${pair}"`);
      o.romEnv[pair.slice(0, eq)] = pair.slice(eq + 1);
    } else if (a === "--timeout") o.timeout = Number(argv[++i]);
    else if (a === "--out") o.outDir = argv[++i];
    else if (a === "--list") o.list = true;
    else if (a === "--help" || a === "-h") o.help = true;
    else throw new Error(`unknown flag "${a}"`);
  }
  return o;
}

function writeFile(file, text, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  if (mode !== undefined) fs.chmodSync(file, mode);
}

function lastLog(caseDir) {
  const log = path.join(caseDir, "case.kratosrun.log");
  return fs.existsSync(log) ? fs.readFileSync(log, "utf8").slice(-4000) : "(no log)";
}

function passChecks() {
  const checks = [];
  const add = (name, pass, detail) => {
    checks.push({ name, pass: !!pass, ...(detail !== undefined ? { detail } : {}) });
    console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== undefined ? ` ${JSON.stringify(detail)}` : ""}`);
  };
  return { checks, add };
}

// Structured quad strip [0,1] x [0,0.5], 4x2 cells. Design is the top edge,
// Support the left edge (damped), Load the right edge under pressure.
function rectQuadMesh() {
  const nx = 4, ny = 2;
  const id = (i, j) => 1 + i + (nx + 1) * j;
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) lines.push(`${id(i, j)} ${i / nx} ${(0.5 * j) / ny} 0`);
  lines.push("End Nodes", "Begin Elements Element2D4N");
  let eid = 1;
  const elems = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    lines.push(`${eid} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, j + 1)} ${id(i, j + 1)}`);
    elems.push(eid++);
  }
  lines.push("End Elements", "Begin Conditions LineLoadCondition2D2N");
  const conds = { Design: [], Support: [], Load: [] };
  let cid = 1;
  const cond = (part, p, q) => {
    lines.push(`${cid} 0 ${p} ${q}`);
    conds[part].push(cid++);
  };
  for (let i = 0; i < nx; i++) cond("Design", id(i, ny), id(i + 1, ny));
  for (let j = 0; j < ny; j++) cond("Support", id(0, j + 1), id(0, j));
  for (let j = 0; j < ny; j++) cond("Load", id(nx, j), id(nx, j + 1));
  lines.push("End Conditions");
  const all = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) all.push(id(i, j));
  const part = (name, nodes, elemIds, condIds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elemIds?.length) a.push("  Begin SubModelPartElements", ...elemIds.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (condIds?.length) a.push("  Begin SubModelPartConditions", ...condIds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  const supportNodes = Array.from({ length: ny + 1 }, (_, j) => id(0, j));
  const designNodes = Array.from({ length: nx + 1 }, (_, i) => id(i, ny));
  const loadNodes = Array.from({ length: ny + 1 }, (_, j) => id(nx, j));
  lines.push(part("Solid", all, elems));
  lines.push(part("Support", supportNodes, null, conds.Support));
  lines.push(part("Design", designNodes, null, conds.Design));
  lines.push(part("Load", loadNodes, null, conds.Load));
  return lines.join("\n");
}

function baseStructural(decl) {
  const { defaultCaseState } = out("problemtype/api.js");
  const s = defaultCaseState(decl);
  s.values.problem = {
    ...s.values.problem,
    solverType: "static",
    analysisType: "linear",
    elementBase: "SmallDisplacementElement",
    echoLevel: 0,
  };
  s.assignments = [
    { conditionId: "parts", smpPath: "Solid", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "surfacePressure", smpPath: "Load", values: { value: 1000 } },
  ];
  s.materials = [
    {
      smpPath: "Solid",
      lawId: "linear_elastic_plane_stress",
      values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 },
    },
  ];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
  return s;
}

function optimizationState(meshMotion) {
  const { optimization, OPTIMIZATION_COLLECTIONS } = out("problemtype/builtins/optimization.js");
  const { newEntry } = out("problemtype/collections.js");
  const opt = baseStructural(optimization.decl);
  const entry = newEntry(OPTIMIZATION_COLLECTIONS.find((c) => c.id === "controls"), "shape", "shape_control");
  entry.parts = ["Design"];
  Object.assign(entry.values, {
    filterType: "explicit_filter",
    filterFunction: "linear",
    filterRadius: 0.4,
    dampedParts: ["Support"],
    meshMotion,
    meshMotionTimeStep: 1.0,
  });
  opt.collections = { ...opt.collections, controls: [entry] };
  opt.values.algorithm = {
    ...opt.values.algorithm,
    algorithmType: "algorithm_steepest_descent",
    objectiveResponse: "mass",
    objectiveType: "minimization",
    maxIter: 2,
    lsType: "const_step",
    initStep: 0.25,
    gradientScaling: "inf_norm",
    writeDesignFields: true,
  };
  return opt;
}

function romState(decoder) {
  const { romStructural, ROM_PARAMETERS } = out("problemtype/builtins/rom.js");
  const { newEntry } = out("problemtype/collections.js");
  const rs = baseStructural(romStructural.decl);
  const parameter = newEntry(ROM_PARAMETERS, "range", "poisson");
  Object.assign(parameter.values, { target: "material:Solid/POISSON_RATIO", min: 0.2, max: 0.4 });
  rs.collections = { ...rs.collections, parameters: [parameter] };
  rs.values.rom = {
    ...rs.values.rom,
    romTrainStages: "ROM",
    romTestStages: "none",
    romProjection: "galerkin",
    typeOfDecoder: decoder,
    decoderModesFrom: 1,
    decoderModesTo: 2,
    romSvdTolerance: 1e-12,
    romPrintSingularValues: true,
    romSaveVtk: true,
  };
  rs.values.sampling = { ...rs.values.sampling, sampleMethod: "lhs", sampleTrain: 6, sampleTest: 0, sampleSeed: 1 };
  return rs;
}

function prepareCaseDir(root, name, mesh, state) {
  const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const dir = path.join(root, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const meshPath = path.join(dir, "case.mdpa");
  writeFile(meshPath, mesh);
  writeFile(caseFilePath(meshPath), serializeCase(state));
  return meshPath;
}

function makeRunner(opts, root) {
  const { caseRun } = out("mcp/tools.js");
  let serial = 0;
  return async (label, mesh, state, problemtype, python, extra = {}) => {
    const meshPath = prepareCaseDir(root, `${String(++serial).padStart(2, "0")}-${label}`, mesh, state);
    const started = Date.now();
    const reply = await caseRun({
      meshPath,
      python,
      ...(extra.installPath ? { installPath: extra.installPath } : {}),
      ...(extra.extraEnv ? { extraEnv: extra.extraEnv } : {}),
      waitSeconds: Math.min(Math.max(30, opts.timeout), 600),
      generate: true,
      force: true,
      problemtype,
    });
    const status = String(reply.status ?? "?");
    if (status !== "finished" || (reply.exitCode !== undefined && reply.exitCode !== 0)) {
      const dir = path.dirname(meshPath);
      throw new Error(`${label} ended ${status}${reply.exitCode !== undefined ? ` (exit ${reply.exitCode})` : ""}: ${reply.message ?? "no message"}\n${lastLog(dir)}`);
    }
    return { dir: path.dirname(meshPath), meshPath, seconds: Math.round((Date.now() - started) / 10) / 100, reply };
  };
}

// Optimization design-field frames (`.vtm` per iteration) store the already
// moved coordinates, not a separate MESH_DISPLACEMENT field. Adding a zero
// displacement field lets item 46's comparator measure those coordinates
// exactly against the first frame.
async function designFrameQuality(caseDir) {
  const { aleQualitySeries } = out("parser/aleQuality.js");
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const folder = path.join(caseDir, "Optimization_Results");
  if (!fs.existsSync(folder)) throw new Error(`no Optimization_Results folder in ${caseDir}`);
  const files = fs
    .readdirSync(folder)
    .filter((f) => /\.vtm$/i.test(f))
    .sort((a, b) => Number(a.match(/_(\d+)\.vtm$/i)?.[1] ?? 0) - Number(b.match(/_(\d+)\.vtm$/i)?.[1] ?? 0));
  if (files.length === 0) throw new Error(`no .vtm design-field frames in ${folder}`);
  const steps = files.map((file, i) => ({
    label: file,
    frameIndex: i,
    load: async () => {
      const model = await parseMeshFile(path.join(folder, file));
      const values = new Float64Array(model.nodeCount * 3);
      model.fields.push({
        kind: "Nodal",
        variable: "MESH_DISPLACEMENT",
        components: 3,
        ids: Int32Array.from(model.nodeIds),
        values,
      });
      return model;
    },
  }));
  return aleQualitySeries(steps);
}

function seriesSummary(series) {
  const worst = series.worstFrame !== undefined ? series.frames[series.worstFrame] : undefined;
  return {
    anyInverted: series.frames.some((f) => !f.error && (f.inverted ?? 0) > 0),
    frames: series.frames.length,
    invertedCounts: series.frames.map((f) => (f.error ? null : f.inverted)),
    errors: series.frames.filter((f) => f.error).map((f) => f.error),
    worstFrame: worst
      ? {
          label: worst.label,
          frameIndex: worst.frameIndex,
          minShapeRatio: worst.minShapeRatio,
          minMeasureRatio: worst.minMeasureRatio,
          inverted: worst.inverted,
          worstElementId: worst.worstElementId,
        }
      : null,
  };
}

function shQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

// A Python launcher that hides one import, to exercise the refusal path for a
// specific option deterministically even if the host Python happens to have
// the module installed. The blocker also answers `-c` probes and runs scripts.
function writeBlockedPython(root, name, python, moduleName) {
  const blocker = path.join(root, `${name}-blocker.py`);
  writeFile(
    blocker,
    `import runpy, sys\n` +
      `BLOCKED = ${JSON.stringify(moduleName)}\n` +
      `class _Block:\n` +
      `    def find_spec(self, fullname, path=None, target=None):\n` +
      `        if fullname == BLOCKED:\n` +
      `            raise ModuleNotFoundError("blocked for refusal check", name=fullname)\n` +
      `        return None\n` +
      `sys.meta_path.insert(0, _Block())\n` +
      `if len(sys.argv) >= 3 and sys.argv[1] == "-c":\n` +
      `    code = sys.argv[2]\n` +
      `    sys.argv = [sys.argv[0], *sys.argv[3:]]\n` +
      `    exec(compile(code, "<string>", "exec"), {"__name__": "__main__"})\n` +
      `else:\n` +
      `    script = sys.argv[1]\n` +
      `    sys.argv = sys.argv[1:]\n` +
      `    runpy.run_path(script, run_name="__main__")\n`
  );
  const wrapper = path.join(root, name);
  writeFile(wrapper, `#!/bin/sh\nexec ${shQuote(python)} ${shQuote(blocker)} "$@"\n`, 0o755);
  return wrapper;
}

async function verify77(run, refusal) {
  const { checks, add } = passChecks();
  const mesh = rectQuadMesh();

  // --- Shape optimization with mesh-moving analysis ---
  const moving = await run("shape-mesh-moving", mesh, optimizationState("mesh_moving_analysis"), "optimization", refusal.python, refusal.mainExtra);
  const params = JSON.parse(fs.readFileSync(path.join(moving.dir, "optimization_parameters.json"), "utf8"));
  const control = params.controls?.[0]?.settings;
  const summaryText = fs.readFileSync(path.join(moving.dir, "summary.csv"), "utf8");
  const { parseOptimizationSummary } = out("problemtype/optimization/summaryLog.js");
  const parsed = parseOptimizationSummary(summaryText);
  const massCol = parsed.columns.indexOf("mass:value");
  const massValue = (row) => (massCol >= 0 ? Number(row.cells[massCol]) : NaN);
  const firstMass = parsed.rows.length > 0 ? massValue(parsed.rows[0]) : NaN;
  const lastMass = parsed.rows.length > 0 ? massValue(parsed.rows[parsed.rows.length - 1]) : NaN;
  const prep = JSON.parse(fs.readFileSync(path.join(moving.dir, "kkss-preparation-v1.json"), "utf8"));
  add(
    "shape optimization with MeshMovingApplication runs to completion and lowers the mass objective",
    control?.mesh_motion_solver_type === "mesh_moving_analysis" &&
      control?.mesh_motion_solver_settings?.solver_settings?.solver_type === "structural_similarity" &&
      prep.applications?.includes("MeshMovingApplication") &&
      parsed.ended &&
      parsed.rows.length >= 3 &&
      Number.isFinite(firstMass) &&
      Number.isFinite(lastMass) &&
      lastMass < firstMass,
    {
      meshMotion: control?.mesh_motion_solver_type,
      meshMotionSolver: control?.mesh_motion_solver_settings?.solver_settings?.solver_type,
      preparationApplications: prep.applications,
      summaryRows: parsed.rows.length,
      ended: parsed.ended,
      initialMass: firstMass,
      finalMass: lastMass,
      seconds: moving.seconds,
    }
  );

  const motionLog = fs.readFileSync(path.join(moving.dir, "case.kratosrun.log"), "utf8");
  const motionSeries = await designFrameQuality(moving.dir);
  const motionSummary = seriesSummary(motionSeries);
  add(
    "the mesh-motion design frames report no inverted element through item 46's series",
    motionLog.includes("Mesh Moving Simulation") &&
      motionSummary.errors.length === 0 &&
      motionSummary.frames >= 3 &&
      !motionSummary.anyInverted &&
      motionSummary.worstFrame !== null &&
      Number.isFinite(motionSummary.worstFrame.minShapeRatio) &&
      motionSummary.worstFrame.minShapeRatio > 0 &&
      Number.isFinite(motionSummary.worstFrame.minMeasureRatio) &&
      motionSummary.worstFrame.minMeasureRatio > 0,
    {
      meshMovingSimulationInLog: motionLog.includes("Mesh Moving Simulation"),
      ...motionSummary,
    }
  );

  // --- Same step without interior mesh motion ---
  const none = await run("shape-surface-only", mesh, optimizationState("none"), "optimization", refusal.python, refusal.mainExtra);
  const noneSeries = await designFrameQuality(none.dir);
  const noneSummary = seriesSummary(noneSeries);
  add(
    "the same shape step with design-surface-only motion inverts elements, so mesh motion made the difference",
    noneSummary.errors.length === 0 &&
      noneSummary.frames >= 3 &&
      noneSummary.anyInverted &&
      noneSummary.worstFrame !== null &&
      Number.isFinite(noneSummary.worstFrame.minShapeRatio) &&
      noneSummary.worstFrame.minShapeRatio < 0,
    { ...noneSummary, seconds: none.seconds }
  );

  // --- RBF-enhanced Galerkin ROM ---
  const rom = await run("rom-rbf", mesh, romState("rbf_enhanced"), "romStructural", refusal.romPython, refusal.romExtra);
  const romSummaryPath = path.join(rom.dir, "kkss-rom-summary-v1.json");
  const romSummary = fs.existsSync(romSummaryPath) ? JSON.parse(fs.readFileSync(romSummaryPath, "utf8")) : null;
  const romLog = fs.readFileSync(path.join(rom.dir, "case.kratosrun.log"), "utf8");
  const romData = path.join(rom.dir, "rom_data");
  const romDataFiles = fs.existsSync(romData) ? fs.readdirSync(romData).sort() : [];
  const romParamsPath = path.join(romData, "RomParameters.json");
  const romParams = fs.existsSync(romParamsPath) ? JSON.parse(fs.readFileSync(romParamsPath, "utf8")) : null;
  const requiredFiles = ["RightBasisMatrix.npy", "SingularValuesVector.npy", "RomParameters.json"];
  const filesPresent = requiredFiles.every((f) => fs.existsSync(path.join(romData, f)) && fs.statSync(path.join(romData, f)).size > 0);
  const resultsDir = path.join(rom.dir, "Results");
  const romOutputDirs = fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir).filter((f) => /^vtk_output_ROM/i.test(f)) : [];
  add(
    "the RBF-enhanced ROM trains and runs with the Galerkin RBF decoder",
    romSummary?.stopped === false &&
      Number(romSummary?.runs) > 0 &&
      romSummary?.projectionStrategy === "galerkin_rbf" &&
      romSummary?.singularValues === true &&
      Array.isArray(romSummary?.stagesToTrain) &&
      romSummary.stagesToTrain.includes("ROM") &&
      romParams?.projection_strategy === "galerkin_rbf" &&
      Number(romParams?.rom_settings?.number_of_rom_dofs) > 0 &&
      romLog.includes("Table RBF created successfully.") &&
      /RBF-PROM:/.test(romLog) &&
      filesPresent &&
      romOutputDirs.length > 0,
    {
      runs: romSummary?.runs,
      train: romSummary?.train,
      stagesToTrain: romSummary?.stagesToTrain,
      projectionStrategy: romSummary?.projectionStrategy,
      singularValues: romSummary?.singularValues,
      romDofs: romParams?.rom_settings?.number_of_rom_dofs,
      rbfTableLogged: romLog.includes("Table RBF created successfully."),
      rbfTrainingLogged: /RBF-PROM:/.test(romLog),
      romDataFiles,
      romOutputDirs: romOutputDirs.length,
      seconds: rom.seconds,
    }
  );

  // --- Named refusal: MeshMovingApplication ---
  const blockedMeshPython = writeBlockedPython(
    refusal.root,
    "python-without-meshmoving",
    refusal.python,
    "KratosMultiphysics.MeshMovingApplication"
  );
  const refuseMeshMesh = prepareCaseDir(refusal.root, "refuse-mesh-moving", mesh, optimizationState("mesh_moving_analysis"));
  let meshRefusal = "";
  try {
    await refusal.caseRun({
      meshPath: refuseMeshMesh,
      python: blockedMeshPython,
      ...(refusal.mainExtra.installPath ? { installPath: refusal.mainExtra.installPath } : {}),
      ...(refusal.mainExtra.extraEnv ? { extraEnv: refusal.mainExtra.extraEnv } : {}),
      waitSeconds: Math.min(Math.max(30, refusal.timeout), 600),
      generate: true,
      force: true,
      problemtype: "optimization",
    });
  } catch (e) {
    meshRefusal = e instanceof Error ? e.message : String(e);
  }
  add(
    "mesh motion is refused by name when MeshMovingApplication cannot be imported",
    /MeshMovingApplication/.test(meshRefusal) && /cannot import/.test(meshRefusal),
    { message: meshRefusal }
  );

  // --- Named refusal: TensorFlow for ANN ROM training ---
  const blockedTfPython = writeBlockedPython(refusal.root, "python-without-tensorflow", refusal.romPython, "tensorflow");
  const refuseTfMesh = prepareCaseDir(refusal.root, "refuse-ann-tensorflow", mesh, romState("ann_enhanced"));
  let tfRefusal = "";
  try {
    await refusal.caseRun({
      meshPath: refuseTfMesh,
      python: blockedTfPython,
      ...(refusal.romExtra.installPath ? { installPath: refusal.romExtra.installPath } : {}),
      ...(refusal.romExtra.extraEnv ? { extraEnv: refusal.romExtra.extraEnv } : {}),
      waitSeconds: Math.min(Math.max(30, refusal.timeout), 600),
      generate: true,
      force: true,
      problemtype: "romStructural",
    });
  } catch (e) {
    tfRefusal = e instanceof Error ? e.message : String(e);
  }
  add(
    "ANN-enhanced ROM training is refused by name when TensorFlow cannot be imported",
    /tensorflow/i.test(tfRefusal) && /Python module/i.test(tfRefusal),
    { message: tfRefusal }
  );

  return checks;
}

async function main() {
  let opts;
  try {
    opts = args(process.argv.slice(2));
  } catch (e) {
    console.error(String(e.message));
    process.exitCode = 2;
    return;
  }
  if (opts.help) {
    console.log(
      "verify-optimization-rom: run the shape mesh-motion and RBF ROM acceptance cases (roadmap item 77) through caseRun."
    );
    return;
  }
  if (opts.list) {
    console.log(
      "77\toptimization/ROM: mesh-motion shape run prevents inversion, RBF ROM trains/runs, MeshMoving/TensorFlow refusals name the dependency"
    );
    return;
  }
  const root = opts.outDir
    ? path.resolve(opts.outDir)
    : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-optimization-rom-"));
  fs.mkdirSync(root, { recursive: true });
  const python = opts.python || "python3";
  const romPython = opts.romPython || python;
  const romUsesMainInstall = !opts.romPython;
  const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
  const { computeKratosEnv } = out("problemtype/kratosEnv.js");
  const mainEnvDelta = computeKratosEnv({
    platform: process.platform,
    installPath: opts.install ?? "",
    extraEnv: {},
    base: {},
  });
  const romEnvDelta = {
    ...computeKratosEnv({
      platform: process.platform,
      installPath: romUsesMainInstall ? opts.install ?? "" : "",
      extraEnv: {},
      base: {},
    }),
    ...opts.romEnv,
  };
  const requiredOptApps = ["OptimizationApplication", "MeshMovingApplication", "StructuralMechanicsApplication"];
  const requiredRomApps = ["RomApplication", "StructuralMechanicsApplication"];
  let optProbe = { missing: [], unavailable: undefined };
  let romProbe = { missing: [], unavailable: undefined };
  try {
    optProbe = await probeKratosApplications({
      python,
      envDelta: mainEnvDelta,
      applications: requiredOptApps,
      cwd: root,
      timeoutMs: 60000,
    });
  } catch (e) {
    optProbe = { missing: [], unavailable: String(e.message ?? e) };
  }
  try {
    romProbe = await probeKratosApplications({
      python: romPython,
      envDelta: romEnvDelta,
      applications: requiredRomApps,
      cwd: root,
      timeoutMs: 60000,
    });
  } catch (e) {
    romProbe = { missing: [], unavailable: String(e.message ?? e) };
  }
  const optBad =
    optProbe.missing.includes("KratosMultiphysics") ||
    optProbe.unavailable ||
    requiredOptApps.some((app) => optProbe.missing.includes(app));
  const romBad =
    romProbe.missing.includes("KratosMultiphysics") ||
    romProbe.unavailable ||
    requiredRomApps.some((app) => romProbe.missing.includes(app));
  if (optBad || romBad) {
    console.log(JSON.stringify({ status: "environment-error", python, optProbe, romPython, romProbe }, null, 2));
    if (optBad) {
      console.error(
        optProbe.unavailable
          ? `cannot probe optimization Python (${optProbe.unavailable})`
          : `optimization Python lacks ${optProbe.missing.join(", ")}`
      );
    }
    if (romBad) {
      console.error(
        romProbe.unavailable
          ? `cannot probe ROM Python (${romProbe.unavailable})`
          : `ROM Python lacks ${romProbe.missing.join(", ")}`
      );
    }
    process.exitCode = 2;
    return;
  }
  const run = makeRunner({ ...opts }, root);
  const refusal = {
    root,
    timeout: opts.timeout,
    python,
    romPython,
    mainExtra: { installPath: opts.install, extraEnv: {} },
    romExtra: { installPath: romUsesMainInstall ? opts.install : "", extraEnv: opts.romEnv },
  };
  const { caseRun } = out("mcp/tools.js");
  const refusalCtx = { ...refusal, caseRun };
  let result;
  try {
    const checks = await verify77(run, refusalCtx);
    const passed = checks.every((c) => c.pass);
    result = { item: "77", status: passed ? "pass" : "fail", checks };
    console.log(`77: ${passed ? "PASS" : "FAIL"} (${checks.filter((c) => c.pass).length}/${checks.length} checks)`);
  } catch (e) {
    result = { item: "77", status: "fail", error: e instanceof Error ? e.message : String(e), checks: [] };
    console.log(`77: FAIL — ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  }
  writeFile(
    path.join(root, "verify-optimization-rom.json"),
    JSON.stringify(
      {
        python,
        install: opts.install,
        romPython,
        romEnvKeys: Object.keys(opts.romEnv).sort(),
        probes: { optimization: optProbe, rom: romProbe },
        results: [result],
      },
      null,
      2
    ) + "\n"
  );
  console.log(`report: ${path.join(root, "verify-optimization-rom.json")}`);
  process.exitCode = result.status === "fail" ? 1 : 0;
}

await main();
