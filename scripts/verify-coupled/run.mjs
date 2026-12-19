#!/usr/bin/env node
// Verification harness for coupled FSI and CoSimulation runs (roadmap item 16):
//   - the Mok 2D wall-style FSI tutorial case runs through the generated FSI
//     path in an isolated run workspace, writes both solver streams and records
//     its coupling iterations in kkss-convergence-v2.jsonl;
//   - the same case converted to the CoSimulation problemtype runs weak (no
//     ALE) and strong (with ALE and MVQN) to completion, writing both streams
//     and the weak/strong convergence records;
//   - each isolated run attributes fluid and structure result files separately
//     in caseStatus (output.solvers) and in the frozen receipt artifacts.
//
// Usage:
//   node scripts/verify-coupled/run.mjs --python <kratos-python> \
//       [--install ~/src/Kratos/bin/Release] \
//       [--mok-dir ~/src/KKSS/doc/public/examples/tutorials/fsi] \
//       [--steps 3] [--timeout 240] [--out /tmp/verify-coupled] [--list]
//
// The Mok tutorial assets are not part of this repository. `--mok-dir` (or
// KRATOS_MOK_FSI_DIR) must hold `mesh.mdpa` and `mesh.kratoscase.json`; the
// default looks beside this checkout in KKSS's docs tree. Requires a Kratos
// install with FSIApplication, CoSimulationApplication, FluidDynamicsApplication,
// StructuralMechanicsApplication, MappingApplication, MeshMovingApplication and
// LinearSolversApplication.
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
    mokDir: process.env.KRATOS_MOK_FSI_DIR,
    steps: 3,
    timeout: 240,
    outDir: "",
    list: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--python") o.python = argv[++i];
    else if (a === "--install") o.install = argv[++i];
    else if (a === "--mok-dir") o.mokDir = argv[++i];
    else if (a === "--steps") o.steps = Number(argv[++i]);
    else if (a === "--timeout") o.timeout = Number(argv[++i]);
    else if (a === "--out") o.outDir = argv[++i];
    else if (a === "--list") o.list = true;
    else if (a === "--help" || a === "-h") o.help = true;
    else throw new Error(`unknown flag "${a}"`);
  }
  return o;
}

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function defaultMokDir() {
  const candidates = [
    path.resolve(ROOT, "..", "KKSS", "doc", "public", "examples", "tutorials", "fsi"),
    path.resolve(ROOT, "..", "KKSS", "doc", ".vitepress", "dist", "examples", "tutorials", "fsi"),
  ];
  return candidates.find((d) => fs.existsSync(path.join(d, "mesh.mdpa")) && fs.existsSync(path.join(d, "mesh.kratoscase.json"))) ?? "";
}

function passChecks() {
  const checks = [];
  const add = (name, pass, detail) => {
    checks.push({ name, pass: !!pass, ...(detail !== undefined ? { detail } : {}) });
    console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== undefined ? ` ${JSON.stringify(detail)}` : ""}`);
  };
  return { checks, add };
}

function cosimState(fsiState, mode, endTime) {
  const { defaultCaseState } = out("problemtype/api.js");
  const { cosim } = out("problemtype/builtins/cosim.js");
  const state = defaultCaseState(cosim.decl);
  state.values.coupling = {
    ...state.values.coupling,
    startTime: fsiState.values.problem.startTime ?? 0,
    endTime,
    couplingType: mode === "strong" ? "strong" : "weak",
    numCouplingIterations: 10,
    absTolerance: 1e-5,
    relTolerance: 1e-5,
    accelerator: "mvqn",
    predictor: "average_value_based",
    mapperType: "nearest_element",
    aleMesh: mode === "strong",
    meshSolver: "structural_similarity",
  };
  state.values.fluid = { ...state.values.fluid, ...fsiState.values.fluid };
  state.values.structure = { ...state.values.structure, ...fsiState.values.structure };
  state.assignments = fsiState.assignments.filter((a) => mode === "strong" || a.conditionId !== "aleMeshBC");
  state.materials = fsiState.materials;
  state.output = {
    ...fsiState.output,
    controlType: "step",
    interval: 1,
    nodalVariables: ["VELOCITY", "PRESSURE", "MESH_DISPLACEMENT"],
  };
  return state;
}

function countFrames(dir, prefix) {
  const folder = path.join(dir, "vtk_output");
  if (!fs.existsSync(folder)) return 0;
  return fs.readdirSync(folder).filter((f) => new RegExp(`^${prefix}.*\\.vtk$`, "i").test(f)).length;
}

async function runIsolated(label, state, mokMesh, opts, root) {
  const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const { caseRun, caseStatus } = out("mcp/tools.js");
  const sourceDir = path.join(root, "sources", label);
  fs.rmSync(sourceDir, { recursive: true, force: true });
  fs.mkdirSync(sourceDir, { recursive: true });
  const sourceMesh = path.join(sourceDir, "case.mdpa");
  fs.copyFileSync(mokMesh, sourceMesh);
  writeFile(caseFilePath(sourceMesh), serializeCase(state));
  const runDirectory = path.join(root, "isolated", label);
  fs.rmSync(runDirectory, { recursive: true, force: true });
  const requestId = `verify-coupled-${label}`;
  const ownerId = "verify-coupled";
  const started = Date.now();
  const reply = await caseRun({
    meshPath: sourceMesh,
    python: opts.python,
    ...(opts.install ? { installPath: opts.install } : {}),
    waitSeconds: Math.min(Math.max(30, opts.timeout), 600),
    generate: true,
    force: true,
    requestId,
    ownerId,
    runDirectory,
  });
  const status = String(reply.status ?? "?");
  const seconds = Math.round((Date.now() - started) / 10) / 10;
  if (status !== "finished" || (reply.exitCode !== undefined && reply.exitCode !== 0)) {
    const log = path.join(runDirectory, "case.kratosrun.log");
    throw new Error(
      `${label} ended ${status}${reply.exitCode !== undefined ? ` (exit ${reply.exitCode})` : ""}: ${reply.message ?? "no message"}\n` +
        (fs.existsSync(log) ? fs.readFileSync(log, "utf8").slice(-4000) : "(no log)")
    );
  }
  const statusReply = await caseStatus({ requestId, ownerId, runDirectory });
  return { dir: runDirectory, meshPath: path.join(runDirectory, "case.mdpa"), reply, statusReply, seconds };
}

function readCouplingConvergence(caseDir) {
  const { CONVERGENCE_FILE, parseConvergenceJsonl, summarizeConvergence } = out("problemtype/convergence.js");
  const text = fs.readFileSync(path.join(caseDir, CONVERGENCE_FILE), "utf8");
  const parsed = parseConvergenceJsonl(text);
  return { parsed, summary: summarizeConvergence(parsed, "finished") };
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
    console.log("verify-coupled: run the Mok FSI and CoSimulation weak/strong acceptance cases (roadmap item 16).");
    return;
  }
  if (opts.list) {
    console.log(
      "16\tcoupled: Mok FSI, CoSimulation weak and strong+ALE runs with coupling convergence fixtures and per-solver isolated output attribution"
    );
    return;
  }
  if (!Number.isInteger(opts.steps) || opts.steps < 2) {
    console.error("--steps must be an integer >= 2");
    process.exitCode = 2;
    return;
  }
  const mokDir = path.resolve(opts.mokDir || defaultMokDir() || "");
  const meshFile = path.join(mokDir, "mesh.mdpa");
  const stateFile = path.join(mokDir, "mesh.kratoscase.json");
  if (!fs.existsSync(meshFile) || !fs.existsSync(stateFile)) {
    console.error(
      `Mok tutorial folder ${mokDir || "(not found)"} lacks mesh.mdpa or mesh.kratoscase.json; pass --mok-dir or KRATOS_MOK_FSI_DIR.`
    );
    process.exitCode = 2;
    return;
  }
  const python = opts.python || "python3";
  const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
  const { computeKratosEnv } = out("problemtype/kratosEnv.js");
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: opts.install ?? "", extraEnv: {}, base: {} });
  const requiredApps = [
    "FSIApplication",
    "CoSimulationApplication",
    "FluidDynamicsApplication",
    "StructuralMechanicsApplication",
    "MappingApplication",
    "MeshMovingApplication",
    "LinearSolversApplication",
  ];
  let probe = { missing: [], unavailable: undefined };
  try {
    probe = await probeKratosApplications({ python, envDelta, applications: requiredApps, cwd: mokDir, timeoutMs: 60000 });
  } catch (e) {
    probe = { missing: [], unavailable: String(e.message ?? e) };
  }
  if (probe.missing.includes("KratosMultiphysics") || probe.unavailable || requiredApps.some((app) => probe.missing.includes(app))) {
    console.log(JSON.stringify({ status: "environment-error", python, probe }, null, 2));
    console.error(probe.unavailable ? `cannot probe Kratos (${probe.unavailable})` : `Kratos installation lacks ${probe.missing.join(", ")}`);
    process.exitCode = 2;
    return;
  }
  const root = opts.outDir ? path.resolve(opts.outDir) : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-coupled-"));
  fs.mkdirSync(root, { recursive: true });
  const { parseCaseJson } = out("problemtype/caseFile.js");
  const parsed = parseCaseJson(fs.readFileSync(stateFile, "utf8"));
  if (!parsed.state || parsed.state.problemtypeId !== "fsi") {
    console.error(`The saved state ${stateFile} is not an FSI case state (${parsed.state?.problemtypeId ?? "unreadable"}).`);
    process.exitCode = 2;
    return;
  }
  const dt = Number(parsed.state.values.problem?.f_timeStep ?? parsed.state.values.fluid?.f_timeStep ?? 0.05) || 0.05;
  const endTime = opts.steps * dt;
  const fsiState = JSON.parse(JSON.stringify(parsed.state));
  fsiState.values.problem = { ...(fsiState.values.problem ?? {}), endTime };
  fsiState.output = { ...(fsiState.output ?? {}), controlType: "step", interval: 1 };

  const { checks, add } = passChecks();
  try {
    const fsi = await runIsolated("fsi", fsiState, meshFile, { ...opts, python }, root);
    const fsiConv = readCouplingConvergence(fsi.dir);
    const fsiFluid = countFrames(fsi.dir, "FluidModelPart");
    const fsiStructure = countFrames(fsi.dir, "Structure");
    const fsiSteps = fsiConv.parsed.steps;
    add(
      "the Mok FSI tutorial case runs in an isolated workspace and records its coupling iterations",
      fsiFluid === opts.steps &&
        fsiStructure === opts.steps &&
        fsiConv.parsed.ended &&
        fsiConv.summary.verdict === "converged" &&
        fsiConv.summary.adapter === "kkss.fsi-convergence" &&
        fsiSteps.length === opts.steps &&
        fsiSteps.every((s) => s.converged === true && Array.isArray(s.couplingResiduals) && s.couplingResiduals.length === s.nonlinearIteration && s.couplingResiduals.length > 0),
      {
        endTime,
        fluidFrames: fsiFluid,
        structureFrames: fsiStructure,
        adapter: fsiConv.summary.adapter,
        verdict: fsiConv.summary.verdict,
        couplingIterations: fsiSteps.map((s) => s.nonlinearIteration),
        finalResidual: fsiConv.summary.last?.residual,
        seconds: fsi.seconds,
      }
    );
    const fsiSolvers = fsi.statusReply.output?.solvers;
    add(
      "the isolated FSI run attributes fluid and structure outputs to separate solvers",
      Array.isArray(fsiSolvers) &&
        fsiSolvers.length === 2 &&
        fsiSolvers.find((r) => r.solver === "Fluid")?.files === opts.steps &&
        fsiSolvers.find((r) => r.solver === "Structure")?.files === opts.steps &&
        fsiSolvers.map((r) => r.folder).every((f) => f === "vtk_output"),
      { solvers: fsiSolvers, receiptResults: fsi.statusReply.executionReceipt?.artifacts?.filter((a) => a.role === "result").length }
    );

    const weakState = cosimState(fsiState, "weak", endTime);
    const weak = await runIsolated("cosim-weak", weakState, meshFile, { ...opts, python }, root);
    const weakConv = readCouplingConvergence(weak.dir);
    const weakFluid = countFrames(weak.dir, "FluidModelPart");
    const weakStructure = countFrames(weak.dir, "Structure");
    const weakSolvers = weak.statusReply.output?.solvers;
    add(
      "the same case runs through CoSimulation weak coupling to completion with both solver streams",
      weakFluid === opts.steps &&
        weakStructure === opts.steps &&
        weakConv.parsed.ended &&
        weakConv.summary.adapter === "kkss.cosim-convergence" &&
        weakConv.summary.verdict === "unavailable" &&
        weakConv.parsed.steps.length === opts.steps &&
        weakConv.parsed.steps.every((s) => s.converged === null && s.criterion === "none (weak coupling)" && (s.residualUnavailableReason ?? "").length > 0) &&
        Array.isArray(weakSolvers) &&
        weakSolvers.find((r) => r.solver === "Fluid")?.files === opts.steps &&
        weakSolvers.find((r) => r.solver === "Structure")?.files === opts.steps,
      {
        fluidFrames: weakFluid,
        structureFrames: weakStructure,
        adapter: weakConv.summary.adapter,
        criterion: weakConv.summary.criterion,
        verdict: weakConv.summary.verdict,
        solvers: weakSolvers,
        seconds: weak.seconds,
      }
    );

    const strongState = cosimState(fsiState, "strong", endTime);
    const strong = await runIsolated("cosim-strong", strongState, meshFile, { ...opts, python }, root);
    const strongConv = readCouplingConvergence(strong.dir);
    const strongFluid = countFrames(strong.dir, "FluidModelPart");
    const strongStructure = countFrames(strong.dir, "Structure");
    const strongSteps = strongConv.parsed.steps;
    const strongSolvers = strong.statusReply.output?.solvers;
    add(
      "the same case runs through CoSimulation strong coupling with ALE and records convergence",
      strongFluid === opts.steps &&
        strongStructure === opts.steps &&
        strongConv.parsed.ended &&
        strongConv.summary.adapter === "kkss.cosim-convergence" &&
        strongConv.summary.verdict === "converged" &&
        strongSteps.length === opts.steps &&
        strongSteps.every(
          (s) =>
            s.converged === true &&
            s.criterion === "relative_norm_previous_residual" &&
            Array.isArray(s.couplingResiduals) &&
            s.couplingResiduals.length === s.nonlinearIteration &&
            s.couplingResiduals.length > 0
        ) &&
        (strongConv.summary.last?.residual ?? Infinity) < 1e-5 &&
        Array.isArray(strongSolvers) &&
        strongSolvers.find((r) => r.solver === "Fluid")?.files === opts.steps &&
        strongSolvers.find((r) => r.solver === "Structure")?.files === opts.steps,
      {
        fluidFrames: strongFluid,
        structureFrames: strongStructure,
        adapter: strongConv.summary.adapter,
        criterion: strongConv.summary.criterion,
        verdict: strongConv.summary.verdict,
        couplingIterations: strongSteps.map((s) => s.nonlinearIteration),
        finalResidual: strongConv.summary.last?.residual,
        solvers: strongSolvers,
        seconds: strong.seconds,
      }
    );
    add(
      "all three isolated workspaces keep their result artifacts inside the run directory",
      [fsi, weak, strong].every((r) => {
        const dir = r.statusReply.output?.directory;
        const results = (r.statusReply.executionReceipt?.artifacts ?? []).filter((a) => a.role === "result");
        return (
          typeof dir === "string" &&
          path.resolve(dir).startsWith(r.dir + path.sep) &&
          results.length === opts.steps * 2 &&
          results.every((a) => path.resolve(a.path).startsWith(r.dir + path.sep))
        );
      }),
      {
        directories: [fsi, weak, strong].map((r) => r.statusReply.output?.directory),
        resultCounts: [fsi, weak, strong].map((r) => (r.statusReply.executionReceipt?.artifacts ?? []).filter((a) => a.role === "result").length),
      }
    );
  } catch (e) {
    add("coupled verification completed", false, { error: e instanceof Error ? e.message.split("\n")[0] : String(e) });
  }
  const passed = checks.every((c) => c.pass);
  writeFile(
    path.join(root, "verify-coupled.json"),
    JSON.stringify({ python, mokDir, steps: opts.steps, probe, result: { item: "16", status: passed ? "pass" : "fail", checks } }, null, 2) + "\n"
  );
  console.log(`16: ${passed ? "PASS" : "FAIL"} (${checks.filter((c) => c.pass).length}/${checks.length} checks)`);
  console.log(`report: ${path.join(root, "verify-coupled.json")}`);
  process.exitCode = passed ? 0 : 1;
}

await main();
