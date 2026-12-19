#!/usr/bin/env node
// Verification harness for the ALE mesh-quality analysis (former roadmap item
// 46): run the Mok FSI tutorial setup through the generated FSI case path to a
// small real Kratos result, then apply `mesh_ale_quality` to its fluid VTK
// frames. The acceptance check is that no frame has an inverted element and the
// worst relative shape quality is above zero.
//
// The Mok tutorial assets are not part of this repository. Point at a tutorial
// folder containing `mesh.mdpa`, `mesh.kratoscase.json` and the generated case
// files (for example KKSS's doc/public/examples/tutorials/fsi, or the Kratos
// FSIApplication MokBenchmarkTest files converted to a saved case state):
//   node scripts/verify-fsi-ale/run.mjs --python <python> \
//       --mok-dir ~/src/KKSS/doc/public/examples/tutorials/fsi \
//       [--steps 2] [--timeout 180] [--out /tmp/verify-fsi-ale]
//
// The run is shortened to a couple of coupled steps so the verification is
// quick: the Mok setup is the tutorial's mesh, materials and saved case state,
// with VTK output every step and end_time = steps * 0.05 s. Environment:
// KRATOS_PYTHON, KRATOS_MOK_FSI_DIR. Requires KratosMultiphysics with
// FSIApplication, FluidDynamicsApplication, StructuralMechanicsApplication,
// MappingApplication, MeshMovingApplication and LinearSolversApplication.
// Exit codes: 0 = passed, 1 = failed, 2 = environment error.

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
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
    steps: 2,
    timeout: 180,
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
    console.log("verify-fsi-ale: run the Mok FSI tutorial setup and check its fluid ALE frames (roadmap item 46).");
    return;
  }
  if (opts.list) {
    console.log("46\tALE quality: Mok FSI tutorial result has no inverted element and worst relative quality > 0");
    return;
  }
  if (!Number.isInteger(opts.steps) || opts.steps < 2) {
    console.error("--steps must be an integer >= 2 (a reference and at least one later frame are needed)");
    process.exitCode = 2;
    return;
  }
  const mokDir = path.resolve(opts.mokDir || defaultMokDir() || "");
  const meshFile = path.join(mokDir, "mesh.mdpa");
  const stateFile = path.join(mokDir, "mesh.kratoscase.json");
  if (!opts.mokDir && !defaultMokDir()) {
    console.error("Mok tutorial folder not found; pass --mok-dir or set KRATOS_MOK_FSI_DIR (needs mesh.mdpa and mesh.kratoscase.json).");
    process.exitCode = 2;
    return;
  }
  if (!fs.existsSync(meshFile) || !fs.existsSync(stateFile)) {
    console.error(`Mok tutorial folder ${mokDir} lacks mesh.mdpa or mesh.kratoscase.json.`);
    process.exitCode = 2;
    return;
  }
  const root = opts.outDir ? path.resolve(opts.outDir) : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-fsi-ale-"));
  fs.mkdirSync(root, { recursive: true });
  const python = opts.python || "python3";
  const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
  const { computeKratosEnv } = out("problemtype/kratosEnv.js");
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: opts.install ?? "", extraEnv: {}, base: {} });
  const requiredApps = [
    "FSIApplication",
    "FluidDynamicsApplication",
    "StructuralMechanicsApplication",
    "MappingApplication",
    "MeshMovingApplication",
    "LinearSolversApplication",
  ];
  let probe = { missing: [], unavailable: undefined };
  try {
    probe = await probeKratosApplications({ python, envDelta, applications: requiredApps, cwd: root, timeoutMs: 60000 });
  } catch (e) {
    probe = { missing: [], unavailable: String(e.message ?? e) };
  }
  if (probe.missing.includes("KratosMultiphysics") || probe.unavailable || requiredApps.some((app) => probe.missing.includes(app))) {
    console.log(JSON.stringify({ status: "environment-error", python, probe }, null, 2));
    console.error(probe.unavailable ? `cannot probe Kratos (${probe.unavailable})` : `Kratos installation lacks ${probe.missing.join(", ")}`);
    process.exitCode = 2;
    return;
  }

  const { parseCaseJson, serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const { caseRun } = out("mcp/tools.js");
  const { meshAleQuality } = out("mcp/tools.js");
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const parsed = parseCaseJson(fs.readFileSync(stateFile, "utf8"));
  if (!parsed.state || parsed.state.problemtypeId !== "fsi") {
    console.error(`The Mok saved state ${stateFile} is not an FSI case state (${parsed.state?.problemtypeId ?? "unreadable"}).`);
    process.exitCode = 2;
    return;
  }
  const state = parsed.state;
  const dt = Number(state.values.problem?.f_timeStep ?? state.values.fluid?.f_timeStep ?? 0.05) || 0.05;
  state.values.problem = { ...(state.values.problem ?? {}), endTime: opts.steps * dt };
  state.output = { ...(state.output ?? {}), interval: 1 };
  const dir = path.join(root, "mok-fsi");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const caseMesh = path.join(dir, "case.mdpa");
  fs.copyFileSync(meshFile, caseMesh);
  writeFile(caseFilePath(caseMesh), serializeCase(state) + "\n");
  const { checks, add } = passChecks();
  try {
    const started = Date.now();
    const reply = await caseRun({
      meshPath: caseMesh,
      ...(opts.python ? { python: opts.python } : {}),
      ...(opts.install ? { installPath: opts.install } : {}),
      waitSeconds: Math.min(Math.max(30, opts.timeout), 600),
      generate: true,
      force: true,
      problemtype: "fsi",
    });
    const status = String(reply.status ?? "?");
    const seconds = Math.round((Date.now() - started) / 10) / 10;
    if (status !== "finished" || (reply.exitCode !== undefined && reply.exitCode !== 0)) {
      const log = path.join(dir, "case.kratosrun.log");
      const tail = fs.existsSync(log) ? fs.readFileSync(log, "utf8").slice(-3000) : "(no log)";
      throw new Error(`Mok FSI case ended ${status}${reply.exitCode !== undefined ? ` (exit ${reply.exitCode})` : ""}: ${reply.message ?? "no message"}\n${tail}`);
    }
    const vtkDir = path.join(dir, "vtk_output");
    const fluidFiles = fs.existsSync(vtkDir) ? fs.readdirSync(vtkDir).filter((f) => /^FluidModelPart_.*\.vtk$/i.test(f)).sort() : [];
    add("the Mok FSI tutorial case runs through the generated FSI path to fluid VTK frames", fluidFiles.length >= opts.steps, {
      endTime: state.values.problem.endTime,
      timeStep: dt,
      fluidFrames: fluidFiles.length,
      seconds,
    });
    if (fluidFiles.length === 0) throw new Error(`the Mok FSI run wrote no fluid VTK frames in ${vtkDir}`);
    let maxMeshDisplacement = 0;
    for (const file of fluidFiles) {
      const model = await parseMeshFile(path.join(vtkDir, file));
      const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === "MESH_DISPLACEMENT");
      if (!field) continue;
      for (let i = 0; i < field.ids.length; i++) {
        const dx = field.values[i * field.components], dy = field.values[i * field.components + 1], dz = field.values[i * field.components + 2] ?? 0;
        maxMeshDisplacement = Math.max(maxMeshDisplacement, Math.hypot(dx, dy, dz));
      }
    }
    add("the Mok result carries non-zero ALE mesh displacement", maxMeshDisplacement > 0, { maxMeshDisplacement });
    const quality = await meshAleQuality({ path: path.join(vtkDir, fluidFiles[0]) });
    const worst = quality.worstFrame;
    add("the Mok FSI ALE quality analysis reports no inverted element", quality.anyInverted === false && quality.frames.every((f) => !f.error && (f.inverted ?? 0) === 0), {
      variable: quality.variable,
      frames: quality.frames.length,
      anyInverted: quality.anyInverted,
      invertedCounts: quality.frames.map((f) => f.inverted),
      elements: quality.frames[0]?.elements,
    });
    add("the Mok FSI ALE quality worst relative shape quality is above zero", !!worst && Number.isFinite(worst.minShapeRatio) && worst.minShapeRatio > 0 && Number.isFinite(worst.minMeasureRatio) && worst.minMeasureRatio > 0, {
      worstFrame: worst ? { label: worst.label, frameIndex: worst.frameIndex, minShapeRatio: worst.minShapeRatio, minMeasureRatio: worst.minMeasureRatio, worstElementId: worst.worstElementId } : null,
      referenceFrame: quality.referenceFrame,
    });
  } catch (e) {
    add("Mok FSI ALE verification completed", false, { error: e instanceof Error ? e.message.split("\n")[0] : String(e) });
  }
  const passed = checks.every((c) => c.pass);
  writeFile(path.join(root, "verify-fsi-ale.json"), JSON.stringify({ python, mokDir, steps: opts.steps, probe, result: { item: "46", status: passed ? "pass" : "fail", checks } }, null, 2) + "\n");
  console.log(`46: ${passed ? "PASS" : "FAIL"} (${checks.filter((c) => c.pass).length}/${checks.length} checks)`);
  console.log(`report: ${path.join(root, "verify-fsi-ale.json")}`);
  process.exitCode = passed ? 0 : 1;
}

await main();
