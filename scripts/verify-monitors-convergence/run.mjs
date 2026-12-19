#!/usr/bin/env node
// Verification harness for roadmap item 17:
//   - solver-live monitors (point history + surface region mean) written by the
//     generated driver at their own intervals, read while the run is live via
//     case_monitors and matched against saved-frame evaluation at shared steps;
//   - a user-defined JS problemtype's standard driver gains the generic
//     convergence adapter and writes real Kratos records;
//   - buoyancy and conjugate-heat-transfer drivers carry their coupled
//     convergence adapters, and an unsupported driver reports unavailable with
//     a reason instead of a value.
//
// Usage:
//   node scripts/verify-monitors-convergence/run.mjs --python /path/to/python \
//       [--install ~/src/Kratos/bin/Release] [--timeout 180] \
//       [--out /tmp/verify-monitors-convergence] [--list]
//
// Requires KratosMultiphysics with ConvectionDiffusionApplication and
// StructuralMechanicsApplication. Exit codes: 0 passed, 1 failed, 2 environment.

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = (p) => require(path.join(ROOT, "out", p));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function args(argv) {
  const o = {
    python: process.env.KRATOS_PYTHON,
    install: process.env.KRATOS_INSTALL,
    timeout: 180,
    outDir: "",
    list: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--python") o.python = argv[++i];
    else if (a === "--install") o.install = argv[++i];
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

function lastLog(dir) {
  const log = path.join(dir, "case.kratosrun.log");
  return fs.existsSync(log) ? fs.readFileSync(log, "utf8").slice(-4000) : "(no log)";
}

function checks() {
  const list = [];
  const add = (name, pass, detail) => {
    list.push({ name, pass: !!pass, ...(detail !== undefined ? { detail } : {}) });
    console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== undefined ? ` ${JSON.stringify(detail)}` : ""}`);
  };
  return { list, add };
}

function squareTriMesh(nx, ny) {
  const id = (i, j) => 1 + i + (nx + 1) * j;
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) lines.push(`${id(i, j)} ${i / nx} ${j / ny} 0`);
  lines.push("End Nodes", "Begin Elements Element2D3N");
  let eid = 1;
  const elems = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    lines.push(`${eid++} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i, j + 1)}`);
    lines.push(`${eid++} 0 ${id(i + 1, j)} ${id(i + 1, j + 1)} ${id(i, j + 1)}`);
  }
  elems.push(...Array.from({ length: eid - 1 }, (_, i) => i + 1));
  lines.push("End Elements", "Begin Conditions LineCondition2D2N");
  let cid = 1;
  const conds = { Left: [], Right: [], Top: [], Bottom: [] };
  const addEdge = (part, p, q) => {
    lines.push(`${cid} 0 ${p} ${q}`);
    conds[part].push(cid++);
  };
  for (let j = 0; j < ny; j++) {
    addEdge("Left", id(0, j), id(0, j + 1));
    addEdge("Right", id(nx, j), id(nx, j + 1));
  }
  for (let i = 0; i < nx; i++) {
    addEdge("Top", id(i, ny), id(i + 1, ny));
    addEdge("Bottom", id(i, 0), id(i + 1, 0));
  }
  lines.push("End Conditions");
  const all = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) all.push(id(i, j));
  const part = (name, nodes, elemIds, condIds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes?.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elemIds?.length) a.push("  Begin SubModelPartElements", ...elemIds.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (condIds?.length) a.push("  Begin SubModelPartConditions", ...condIds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  lines.push(
    part("Solid", all, elems),
    part("Left", Array.from({ length: ny + 1 }, (_, j) => id(0, j)), null, conds.Left),
    part("Right", Array.from({ length: ny + 1 }, (_, j) => id(nx, j)), null, conds.Right),
    part("Top", Array.from({ length: nx + 1 }, (_, i) => id(i, ny)), null, conds.Top),
    part("Bottom", Array.from({ length: nx + 1 }, (_, i) => id(i, 0)), null, conds.Bottom)
  );
  return lines.join("\n");
}

function thermalLiveState() {
  const { defaultCaseState } = out("problemtype/api.js");
  const { convectionDiffusion } = out("problemtype/builtins/convectionDiffusion.js");
  const s = defaultCaseState(convectionDiffusion.decl);
  s.values.problem = {
    ...s.values.problem,
    solverType: "transient",
    analysisType: "linear",
    timeStep: 0.01,
    endTime: 2.0,
    echoLevel: 0,
    convergenceCriterion: "residual_criterion",
  };
  s.assignments = [
    { conditionId: "parts", smpPath: "Solid", values: {} },
    { conditionId: "temperature", smpPath: "Left", values: { value: 300 } },
    { conditionId: "temperature", smpPath: "Right", values: { value: 400 } },
  ];
  s.materials = [{ smpPath: "Solid", lawId: "thermal", values: { DENSITY: 1000, CONDUCTIVITY: 1, SPECIFIC_HEAT: 1000 } }];
  s.output = { ...s.output, controlType: "step", interval: 50, nodalVariables: ["TEMPERATURE"] };
  return s;
}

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
  const conds = { Support: [], Load: [] };
  let cid = 1;
  const add = (part, p, q) => {
    lines.push(`${cid} 0 ${p} ${q}`);
    conds[part].push(cid++);
  };
  for (let j = 0; j < ny; j++) add("Support", id(0, j + 1), id(0, j));
  for (let j = 0; j < ny; j++) add("Load", id(nx, j), id(nx, j + 1));
  lines.push("End Conditions");
  const all = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) all.push(id(i, j));
  const part = (name, nodes, elemIds, condIds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes?.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elemIds?.length) a.push("  Begin SubModelPartElements", ...elemIds.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (condIds?.length) a.push("  Begin SubModelPartConditions", ...condIds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  lines.push(
    part("Solid", all, elems),
    part("Support", Array.from({ length: ny + 1 }, (_, j) => id(0, j)), null, conds.Support),
    part("Load", Array.from({ length: ny + 1 }, (_, j) => id(nx, j)), null, conds.Load)
  );
  return lines.join("\n");
}

function structuralNonlinearState() {
  const { defaultCaseState } = out("problemtype/api.js");
  const { structural } = out("problemtype/builtins/structural.js");
  const s = defaultCaseState(structural.decl);
  s.values.problem = {
    ...s.values.problem,
    solverType: "static",
    analysisType: "non_linear",
    elementBase: "SmallDisplacementElement",
    echoLevel: 0,
    timeStep: 0.5,
    endTime: 1.5,
    convergenceCriterion: "residual_criterion",
    maxIteration: 10,
    residualRelTol: 1e-4,
    residualAbsTol: 1e-9,
  };
  s.assignments = [
    { conditionId: "parts", smpPath: "Solid", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "surfacePressure", smpPath: "Load", values: { value: 1000 } },
  ];
  s.materials = [
    { smpPath: "Solid", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 } },
  ];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
  return s;
}

function customProblemtypeCode(decl) {
  return `defineProblemtype(${JSON.stringify(decl)}, {
  solverSettings: (v, ctx) => ({
    solver_type: "static", analysis_type: "non_linear",
    model_part_name: ctx.modelPartName, domain_size: ctx.domainSize,
    model_import_settings: { input_type: "mdpa", input_filename: ctx.mdpaStem },
    material_import_settings: { materials_filename: "StructuralMaterials.json" },
    time_stepping: { time_step: 0.5 },
    convergence_criterion: "residual_criterion",
    residual_relative_tolerance: 1e-4, residual_absolute_tolerance: 1e-9,
    max_iteration: 10
  })
});`;
}

async function waitTerminal(caseStatus, meshPath, timeoutMs) {
  const started = Date.now();
  let status = await caseStatus({ meshPath });
  while ((status.status === "running" || status.status === "detached") && Date.now() - started < timeoutMs) {
    await sleep(50);
    status = await caseStatus({ meshPath });
  }
  return status;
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
    console.log("verify-monitors-convergence: run solver-live monitor, adapter and convergence acceptance checks (roadmap item 17).");
    return;
  }
  if (opts.list) {
    console.log("17\tmonitors/convergence: solver-live monitor matches saved frames, user-defined generic adapter runs, coupled/unsupported adapters");
    return;
  }
  const root = opts.outDir
    ? path.resolve(opts.outDir)
    : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-monitors-convergence-"));
  fs.mkdirSync(root, { recursive: true });
  const python = opts.python || "python3";
  const timeout = opts.timeout;
  const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
  const { computeKratosEnv } = out("problemtype/kratosEnv.js");
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: opts.install ?? "", extraEnv: {}, base: {} });
  const required = ["ConvectionDiffusionApplication", "StructuralMechanicsApplication"];
  let probe;
  try {
    probe = await probeKratosApplications({ python, envDelta, applications: required, cwd: root, timeoutMs: 60000 });
  } catch (e) {
    probe = { missing: [], unavailable: String(e.message ?? e) };
  }
  if (probe.missing.includes("KratosMultiphysics") || probe.unavailable || required.some((a) => probe.missing.includes(a))) {
    console.log(JSON.stringify({ status: "environment-error", python, probe }, null, 2));
    console.error(probe.unavailable ? `cannot probe Python (${probe.unavailable})` : `Python lacks ${probe.missing.join(", ")}`);
    process.exitCode = 2;
    return;
  }

  const { defaultCaseState } = out("problemtype/api.js");
  const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const { writeMonitors, readMonitors } = out("problemtype/monitorsFile.js");
  const { structural } = out("problemtype/builtins/structural.js");
  const { buoyancy } = out("problemtype/builtins/buoyancy.js");
  const { conjugateHeatTransfer } = out("problemtype/builtins/conjugateHeatTransfer.js");
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { generateCase } = out("problemtype/generate.js");
  const { parseConvergenceJsonl, summarizeConvergence } = out("problemtype/convergence.js");
  const { readConvergence } = out("problemtype/convergenceFile.js");
  const { caseRun, caseStatus, caseMonitors, caseConvergence, caseGenerate } = out("mcp/tools.js");
  const { LIVE_MONITORS_OUTPUT } = out("problemtype/liveMonitorConstants.js");
  const { readLiveMonitors } = out("problemtype/monitorsFile.js");

  const { list, add } = checks();
  const runtimeExtra = {
    ...(opts.install ? { installPath: opts.install } : {}),
    extraEnv: {},
  };
  try {
    // ---- 1. Solver-live monitors: point history + surface region mean ----
    const liveDir = path.join(root, "live-monitors");
    fs.rmSync(liveDir, { recursive: true, force: true });
    fs.mkdirSync(liveDir, { recursive: true });
    const liveMesh = path.join(liveDir, "case.mdpa");
    fs.writeFileSync(liveMesh, squareTriMesh(16, 16));
    const liveState = thermalLiveState();
    fs.writeFileSync(caseFilePath(liveMesh), serializeCase(liveState));
    const centerNode = 1 + 8 + 17 * 8;
    const liveMonitors = [
      {
        id: "center",
        name: "Center temperature",
        source: { type: "history", kind: "Nodal", entityId: centerNode, variable: "TEMPERATURE" },
        liveInterval: 1,
      },
      {
        id: "topmean",
        name: "Top surface mean temperature",
        source: { type: "region", kind: "Nodal", variable: "TEMPERATURE", operation: "mean", submodelpart: "Top" },
        liveInterval: 25,
      },
      {
        id: "coord",
        name: "Coordinate probe",
        source: { type: "point", variable: "TEMPERATURE", coordinates: [0.5, 0.5, 0] },
      },
    ];
    writeMonitors(liveMesh, liveMonitors);
    const started = Date.now();
    await caseRun({
      meshPath: liveMesh,
      python,
      ...runtimeExtra,
      waitSeconds: 0,
      generate: true,
      force: true,
      problemtype: "convectionDiffusion",
    });
    const liveFile = path.join(liveDir, LIVE_MONITORS_OUTPUT);
    const vtkDir = path.join(liveDir, "vtk_output");
    let firstLiveAt;
    let vtkAtFirstLive = -1;
    let midRun = undefined;
    let liveDuringRun;
    let firstLiveStatus;
    while (Date.now() - started < timeout * 1000) {
      if (fs.existsSync(liveFile) && fs.readFileSync(liveFile, "utf8").trim().length > 0) {
        firstLiveAt = (Date.now() - started) / 1000;
        vtkAtFirstLive = fs.existsSync(vtkDir) ? fs.readdirSync(vtkDir).length : 0;
        firstLiveStatus = await caseStatus({ meshPath: liveMesh });
        liveDuringRun = await caseMonitors({ meshPath: liveMesh, action: "evaluate", limit: 500 });
        midRun = {
          status: firstLiveStatus.status,
          liveAvailable: liveDuringRun.live?.available === true,
          liveRows: liveDuringRun.live?.rows ?? 0,
          savedAvailable: liveDuringRun.available === true,
        };
        break;
      }
      await sleep(10);
    }
    const finalStatus = await waitTerminal(caseStatus, liveMesh, timeout * 1000);
    const finalEval = await caseMonitors({ meshPath: liveMesh, action: "evaluate", limit: 1000 });
    const liveRead = readLiveMonitors(liveMesh, readMonitors(liveMesh).parsed.monitors);
    const liveCenter = finalEval.live?.monitors?.find((m) => m.id === "center");
    const liveTop = finalEval.live?.monitors?.find((m) => m.id === "topmean");
    const savedCenter = finalEval.monitors?.find((m) => m.id === "center");
    const savedTop = finalEval.monitors?.find((m) => m.id === "topmean");
    const matchRows = (liveRows, savedRows) => {
      const savedByStep = new Map((savedRows ?? []).map((r) => [String(r.time), r.values]));
      const shared = [];
      let maxRel = 0;
      let maxAbs = 0;
      for (const row of liveRows ?? []) {
        const saved = savedByStep.get(String(row.step));
        if (!saved || saved.length !== row.values.length) continue;
        for (let k = 0; k < saved.length; k++) {
          const a = Number(saved[k]);
          const b = Number(row.values[k]);
          if (!Number.isFinite(a) || !Number.isFinite(b)) return { shared: [], maxRel: Infinity, maxAbs: Infinity };
          const abs = Math.abs(a - b);
          const rel = abs / Math.max(1, Math.abs(b));
          maxAbs = Math.max(maxAbs, abs);
          maxRel = Math.max(maxRel, rel);
        }
        shared.push({ step: row.step, saved: saved.map(Number), live: row.values });
      }
      return { shared, maxRel, maxAbs };
    };
    const centerMatch = matchRows(liveCenter?.rows, savedCenter?.rows);
    const topMatch = matchRows(liveTop?.rows, savedTop?.rows);
    const centerSteps = (liveCenter?.rows ?? []).map((r) => r.step);
    const topSteps = (liveTop?.rows ?? []).map((r) => r.step);
    add(
      "solver-live point and surface monitors match saved-frame evaluation at shared steps while running at their own intervals",
      finalStatus.status === "finished" &&
        finalStatus.exitCode === 0 &&
        liveDuringRun?.live?.available === true &&
        liveDuringRun?.live?.rows > 0 &&
        midRun !== undefined &&
        finalEval.live?.available === true &&
        finalEval.live?.source === "solver" &&
        liveRead.available === true &&
        finalEval.savedFrames === 4 &&
        centerMatch.shared.length === 4 &&
        topMatch.shared.length === 4 &&
        centerMatch.maxRel < 1e-5 &&
        topMatch.maxRel < 1e-5 &&
        centerSteps.length === 200 &&
        topSteps.length === 8 &&
        topSteps.every((s) => s % 25 === 0) &&
        centerSteps.length > finalEval.savedFrames &&
        topSteps.length > finalEval.savedFrames &&
        liveCenter?.frames === 200 &&
        liveTop?.frames === 8 &&
        finalEval.live.monitors.find((m) => m.id === "coord")?.supported === false &&
        /saved frames/.test(finalEval.live.monitors.find((m) => m.id === "coord")?.reason ?? "") &&
        vtkAtFirstLive >= 0 &&
        midRun.liveRows > 0,
      {
        status: finalStatus.status,
        exitCode: finalStatus.exitCode ?? null,
        firstLiveAt,
        vtkAtFirstLive,
        midRun,
        savedFrames: finalEval.savedFrames,
        liveSource: finalEval.live?.source,
        liveRows: finalEval.live?.rows,
        centerSteps: centerSteps.length,
        topSteps: topSteps.length,
        sharedCenter: centerMatch.shared.length,
        sharedSurface: topMatch.shared.length,
        centerMaxRel: centerMatch.maxRel,
        surfaceMaxRel: topMatch.maxRel,
        centerSaved: savedCenter?.rows?.map((r) => ({ time: r.time, values: r.values })),
        centerLive: centerMatch.shared.map((r) => ({ step: r.step, values: r.live })),
        surfaceSaved: savedTop?.rows?.map((r) => ({ time: r.time, values: r.values })),
        surfaceLive: topMatch.shared.map((r) => ({ step: r.step, values: r.live })),
        unsupportedReason: finalEval.live.monitors.find((m) => m.id === "coord")?.reason,
        seconds: Math.round((Date.now() - started) / 100) / 10,
      }
    );

    // ---- 2. User-defined JS problemtype gets the generic adapter and writes real records ----
    {
      const dir = path.join(root, "user-problemtype");
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(path.join(dir, ".kratos", "problemtypes"), { recursive: true });
      const mesh = path.join(dir, "case.mdpa");
      fs.writeFileSync(mesh, rectQuadMesh());
      const decl = JSON.parse(JSON.stringify(structural.decl));
      decl.id = "customStage";
      decl.name = "Custom Standard Stage";
      fs.writeFileSync(path.join(dir, ".kratos", "problemtypes", "custom.js"), customProblemtypeCode(decl));
      const state = structuralNonlinearState();
      state.problemtypeId = "customStage";
      fs.writeFileSync(caseFilePath(mesh), serializeCase(state));
      const run = await caseRun({
        meshPath: mesh,
        python,
        ...runtimeExtra,
        workspaceDirs: [dir],
        waitSeconds: Math.min(Math.max(30, timeout), 600),
        generate: true,
        force: true,
      });
      const driver = fs.existsSync(path.join(dir, "MainKratos.py")) ? fs.readFileSync(path.join(dir, "MainKratos.py"), "utf8") : "";
      const conv = await caseConvergence({ meshPath: mesh });
      const lines = fs.existsSync(path.join(dir, "kkss-convergence-v2.jsonl"))
        ? fs.readFileSync(path.join(dir, "kkss-convergence-v2.jsonl"), "utf8").trim().split("\n").filter(Boolean)
        : [];
      add(
        "a user-defined standard problemtype writes generic convergence records through a real Kratos run",
        run.status === "finished" &&
          run.exitCode === 0 &&
          driver.includes("kkss.generic-convergence") &&
          conv.available === true &&
          conv.summary?.adapter === "kkss.generic-convergence" &&
          conv.summary?.verdict === "converged" &&
          conv.summary?.steps === 3 &&
          conv.summary?.completed === true &&
          lines.length === 4,
        {
          status: run.status,
          exitCode: run.exitCode ?? null,
          driverHasGenericAdapter: driver.includes("kkss.generic-convergence"),
          adapter: conv.summary?.adapter,
          verdict: conv.summary?.verdict,
          steps: conv.summary?.steps,
          records: lines.length,
          seconds: run.seconds ?? undefined,
        }
      );
    }

    // ---- 3. Buoyancy / CHT adapters generated; unsupported adapter reports unavailable ----
    {
      const mdpa = `Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
5 0 0 0
6 1 0 0
7 0 1 0
8 0 0 -1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
2 0 5 6 7 8
End Elements
Begin Conditions SurfaceCondition3D3N
1 0 1 2 3
2 0 5 6 7
End Conditions
Begin SubModelPart Fluid
  Begin SubModelPartNodes
  1
  2
  3
  4
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Solid
  Begin SubModelPartNodes
  5
  6
  7
  8
  End SubModelPartNodes
  Begin SubModelPartElements
  2
  End SubModelPartElements
End SubModelPart
Begin SubModelPart FluidWall
  Begin SubModelPartNodes
  1
  2
  3
  End SubModelPartNodes
  Begin SubModelPartConditions
  1
  End SubModelPartConditions
End SubModelPart
Begin SubModelPart SolidWall
  Begin SubModelPartNodes
  5
  6
  7
  End SubModelPartNodes
  Begin SubModelPartConditions
  2
  End SubModelPartConditions
End SubModelPart
`;
      const model = parseMdpa(mdpa);
      const bState = defaultCaseState(buoyancy.decl);
      bState.assignments = [
        { conditionId: "parts", smpPath: "Fluid", values: {} },
        { conditionId: "noSlip", smpPath: "FluidWall", values: {} },
        { conditionId: "t_temperature", smpPath: "FluidWall", values: { value: 350 } },
      ];
      bState.materials = [{ smpPath: "Fluid", lawId: "newtonian_3d", values: {} }];
      const bOut = await generateCase(buoyancy, model, bState, "cavity");
      let chtDriver = "";
      let chtError = "";
      try {
        const chtMesh = parseMdpa(mdpa);
        const chtState = defaultCaseState(conjugateHeatTransfer.decl);
        chtState.assignments = [
          { conditionId: "parts", smpPath: "Fluid", values: {} },
          { conditionId: "fluidThermalInterface", smpPath: "FluidWall", values: {} },
          { conditionId: "s_parts", smpPath: "Solid", values: {} },
          { conditionId: "solidThermalInterface", smpPath: "SolidWall", values: {} },
        ];
        const fLaw = conjugateHeatTransfer.decl.materialLaws.find((l) => l.domain === "fluid").id;
        const sLaw = conjugateHeatTransfer.decl.materialLaws.find((l) => l.domain === "solid").id;
        chtState.materials = [
          { smpPath: "Fluid", lawId: fLaw, values: {} },
          { smpPath: "Solid", lawId: sLaw, values: {} },
        ];
        const outCht = await generateCase(conjugateHeatTransfer, chtMesh, chtState, "plate");
        chtDriver = outCht.mainScript;
      } catch (e) {
        chtError = e instanceof Error ? e.message : String(e);
      }
      const unsupportedDir = path.join(root, "unsupported-adapter");
      fs.rmSync(unsupportedDir, { recursive: true, force: true });
      fs.mkdirSync(unsupportedDir, { recursive: true });
      const unsupportedMesh = path.join(unsupportedDir, "case.mdpa");
      fs.writeFileSync(unsupportedMesh, "Begin Nodes\nEnd Nodes\n");
      fs.writeFileSync(path.join(unsupportedDir, "MainKratos.py"), "print('no adapter here')\n");
      fs.writeFileSync(path.join(unsupportedDir, "kkss-preparation-v1.json"), JSON.stringify({ problemtype: "optimization", driverScript: "MainKratos.py" }));
      const unsupported = await caseConvergence({ meshPath: unsupportedMesh });
      add(
        "Buoyancy and CHT generated drivers carry coupled convergence adapters, and an unsupported adapter reports unavailable with its reason",
        bOut.mainScript.includes("kkss.buoyancy-convergence") &&
          chtDriver.includes("kkss.cht-convergence") &&
          bOut.mainScript.includes('"event": "end", "completed": True') &&
          chtDriver.includes('"event": "end", "completed": True') &&
          bOut.mainScript.includes('"coupled"') &&
          chtDriver.includes("temperature_coupling") &&
          unsupported.available === false &&
          unsupported.supported === false &&
          /unsupported convergence adapter/.test(unsupported.reason) &&
          /case_optimization/.test(unsupported.reason),
        {
          buoyancyAdapter: bOut.mainScript.includes("kkss.buoyancy-convergence"),
          chtAdapter: chtDriver.includes("kkss.cht-convergence"),
          chtError,
          unsupported: { available: unsupported.available, supported: unsupported.supported, reason: unsupported.reason },
        }
      );
    }
  } catch (e) {
    add("harness completed", false, { error: e instanceof Error ? e.message : String(e) });
  }

  const passed = list.length > 0 && list.every((c) => c.pass);
  writeFile(
    path.join(root, "verify-monitors-convergence.json"),
    JSON.stringify({ python, install: opts.install, probe, checks: list, status: passed ? "pass" : "fail" }, null, 2) + "\n"
  );
  console.log(`${passed ? "17: PASS" : "17: FAIL"} (${list.filter((c) => c.pass).length}/${list.length} checks)`);
  console.log(`report: ${path.join(root, "verify-monitors-convergence.json")}`);
  process.exitCode = passed ? 0 : 1;
}

await main();
