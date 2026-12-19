#!/usr/bin/env node
// Verification harness for the adaptive-remeshing recipe (former roadmap item
// 67): an L-shaped structural solve is adapted through `adaptToResultRecipe`
// and solved again, checking the whole acceptance loop:
//   - the adapted mesh concentrates elements at the re-entrant corner,
//   - the next solve's error indicator total falls,
//   - every boundary SubModelPart of the source survives non-empty,
//   - the adapted element count meets the requested target within 20 %.
//
// Usage:
//   node scripts/verify-adaptive/run.mjs [--python /usr/bin/python3]
//       [--install ~/src/Kratos/bin/Release] [--timeout 180]
//       [--out /tmp/verify-adaptive] [--list]
//
// Environment: KRATOS_PYTHON and KRATOS_INSTALL override the flags.
// Requires KratosMultiphysics with StructuralMechanicsApplication and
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
  const o = { python: process.env.KRATOS_PYTHON, install: process.env.KRATOS_INSTALL, timeout: 180, outDir: "", list: false, help: false };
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

function lastLog(caseDir) {
  const log = path.join(caseDir, "case.kratosrun.log");
  return fs.existsSync(log) ? fs.readFileSync(log, "utf8").slice(-4000) : "(no log)";
}

function vtkSteps(caseDir, subdir = "vtk_output") {
  const dir = path.join(caseDir, subdir);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /\.(vtk|vtu)$/i.test(f))
    .map((f) => ({ file: f, step: Number(f.match(/_(\d+)\.(?:vtk|vtu)$/i)?.[1] ?? 0) }))
    .sort((a, b) => a.step - b.step);
}

async function lastVtkModel(caseDir) {
  const steps = vtkSteps(caseDir);
  if (steps.length === 0) throw new Error(`the run wrote no VTK frames in ${caseDir}/vtk_output`);
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const last = steps[steps.length - 1];
  return parseMeshFile(path.join(caseDir, "vtk_output", last.file));
}

function makeRunner(opts, root) {
  const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const { caseRun } = out("mcp/tools.js");
  let serial = 0;
  return async (label, mesh, state) => {
    const dir = path.join(root, `${String(++serial).padStart(2, "0")}-${label}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const meshPath = path.join(dir, "case.mdpa");
    writeFile(meshPath, mesh);
    writeFile(caseFilePath(meshPath), serializeCase(state));
    const started = Date.now();
    const reply = await caseRun({
      meshPath,
      ...(opts.python ? { python: opts.python } : {}),
      ...(opts.install ? { installPath: opts.install } : {}),
      waitSeconds: Math.min(Math.max(30, opts.timeout), 600),
      generate: true,
      force: true,
      problemtype: state.problemtypeId,
    });
    const status = String(reply.status ?? "?");
    if (status !== "finished" || (reply.exitCode !== undefined && reply.exitCode !== 0)) {
      throw new Error(`${label} ended ${status}${reply.exitCode !== undefined ? ` (exit ${reply.exitCode})` : ""}: ${reply.message ?? "no message"}\n${lastLog(dir)}`);
    }
    return { dir, meshPath, seconds: Math.round((Date.now() - started) / 10) / 100, reply };
  };
}

function passChecks() {
  const checks = [];
  const add = (name, pass, detail) => {
    checks.push({ name, pass: !!pass, ...(detail !== undefined ? { detail } : {}) });
    console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== undefined ? ` ${JSON.stringify(detail)}` : ""}`);
  };
  return { checks, add };
}

/** L-shaped domain [0,1]^2 minus [0.5,1]x[0.5,1], split into triangles. */
function lshapeMesh(n = 6) {
  const step = 1 / n, half = n / 2;
  const nodeMap = new Map(), coords = [], ids = [];
  const node = (ix, iy) => {
    const k = `${ix},${iy}`;
    if (nodeMap.has(k)) return nodeMap.get(k);
    const id = ids.length + 1;
    nodeMap.set(k, id);
    ids.push(id);
    coords.push([ix * step, iy * step]);
    return id;
  };
  const triIds = [], triConn = [];
  let eid = 1;
  for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
    if (ix >= half && iy >= half) continue;
    const a = node(ix, iy), b = node(ix + 1, iy), c = node(ix + 1, iy + 1), d = node(ix, iy + 1);
    triIds.push(eid++, eid++);
    triConn.push(a, b, c, a, c, d);
  }
  const edgeCount = new Map();
  for (let e = 0; e < triConn.length; e += 3) {
    for (const [p, q] of [[triConn[e], triConn[e + 1]], [triConn[e + 1], triConn[e + 2]], [triConn[e + 2], triConn[e]]]) {
      const k = `${Math.min(p, q)},${Math.max(p, q)}`;
      edgeCount.set(k, (edgeCount.get(k) ?? 0) + 1);
    }
  }
  const boundary = new Map();
  for (let e = 0; e < triConn.length; e += 3) {
    for (const [p, q] of [[triConn[e], triConn[e + 1]], [triConn[e + 1], triConn[e + 2]], [triConn[e + 2], triConn[e]]]) {
      const k = `${Math.min(p, q)},${Math.max(p, q)}`;
      if (edgeCount.get(k) !== 1 || boundary.has(k)) continue;
      const [x1, y1] = coords[p - 1], [x2, y2] = coords[q - 1];
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      let part = "Interior";
      if (Math.abs(my) < 1e-9) part = "Bottom";
      else if (Math.abs(mx - 1) < 1e-9 && my < half * step) part = "Right";
      else if (Math.abs(my - 1) < 1e-9 && mx < half * step) part = "Top";
      else if (Math.abs(mx - half * step) < 1e-9 && my > half * step) part = "NotchVertical";
      else if (Math.abs(my - half * step) < 1e-9 && mx > half * step) part = "NotchHorizontal";
      else if (Math.abs(mx) < 1e-9) part = "Left";
      if (!boundary.has(k)) boundary.set(k, { p, q, part });
    }
  }
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let i = 0; i < ids.length; i++) lines.push(`${ids[i]} ${coords[i][0]} ${coords[i][1]} 0`);
  lines.push("End Nodes", "Begin Elements Element2D3N");
  for (let e = 0; e < triIds.length; e++) lines.push(`${e + 1} 0 ${triConn[3 * e]} ${triConn[3 * e + 1]} ${triConn[3 * e + 2]}`);
  lines.push("End Elements", "Begin Conditions LineLoadCondition2D2N");
  const partConds = new Map();
  let cid = 1;
  for (const { p, q, part } of boundary.values()) {
    lines.push(`${cid} 0 ${p} ${q}`);
    if (!partConds.has(part)) partConds.set(part, { conds: [], nodes: new Set() });
    const entry = partConds.get(part);
    entry.conds.push(cid++);
    entry.nodes.add(p);
    entry.nodes.add(q);
  }
  lines.push("End Conditions");
  const allNodes = [...ids];
  const partLines = (name, nodes, elems, conds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elems?.length) a.push("  Begin SubModelPartElements", ...elems.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (conds?.length) a.push("  Begin SubModelPartConditions", ...conds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  lines.push(partLines("Parts", allNodes, triIds));
  const boundaryParts = ["Bottom", "Right", "Top", "NotchHorizontal", "NotchVertical", "Left"];
  for (const name of boundaryParts) {
    const entry = partConds.get(name);
    if (!entry) throw new Error(`L-shaped mesh has no edges in boundary part ${name}`);
    lines.push(partLines(name, [...entry.nodes].sort((a, b) => a - b), null, entry.conds));
  }
  return { text: lines.join("\n"), boundaryParts };
}

async function verify67(run) {
  const { checks, add } = passChecks();
  const { defaultCaseState } = out("problemtype/api.js");
  const { structural } = out("problemtype/builtins/structural.js");
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { adaptToResultRecipe } = out("parser/adaptRecipe.js");
  const { estimateErrorModel } = out("parser/errorEstimate.js");
  const { writeMdpa } = out("parser/writers/mdpaWriter.js");

  const mesh = lshapeMesh(6);
  const state = defaultCaseState(structural.decl);
  state.problemtypeId = "structural";
  state.values.problem = {
    ...state.values.problem,
    solverType: "static",
    analysisType: "linear",
    elementBase: "SmallDisplacementElement",
    echoLevel: 0,
  };
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Bottom", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "surfacePressure", smpPath: "Top", values: { value: 1000 } },
  ];
  state.materials = [
    { smpPath: "Parts", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 } },
  ];
  state.output = { ...state.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT", "VON_MISES_STRESS"] };

  const first = await run("lshape-first", mesh.text, state);
  const firstVtk = await lastVtkModel(first.dir);
  const disp = firstVtk.fields.find((f) => f.kind === "Nodal" && f.variable === "DISPLACEMENT");
  if (!disp) throw new Error("first solve result carries no DISPLACEMENT field");

  const pp = JSON.parse(fs.readFileSync(path.join(first.dir, "ProjectParameters.json"), "utf8"));
  const stem = String(pp.solver_settings?.model_import_settings?.input_filename ?? "case");
  const solverMeshPath = path.join(first.dir, stem.endsWith(".mdpa") ? stem : `${stem}.mdpa`);
  const solverMesh = parseMdpa(fs.readFileSync(solverMeshPath, "utf8"));
  const target = 400;
  const adapted = await adaptToResultRecipe({ ...solverMesh, fields: [disp] }, {
    variable: "DISPLACEMENT",
    mode: "error",
    hMin: 0.01,
    hMax: 0.2,
    targetElements: target,
  });
  add(
    "the adapted element count meets the requested target within 20 %",
    Math.abs(adapted.elementCounts.after - target) / target <= 0.2,
    { before: adapted.elementCounts.before, after: adapted.elementCounts.after, target, tolerancePercent: 20, summary: adapted.summary }
  );

  // Corner concentration: element density near the re-entrant corner (0.5,0.5)
  // versus the rest of the domain. The near disk is 0.15 wide; density is
  // elements per unit area.
  const am = adapted.model;
  const idx = new Map();
  am.nodeIds.forEach((id, i) => idx.set(id, i));
  const pos = (id) => {
    const i = idx.get(id);
    return [am.coords[3 * i], am.coords[3 * i + 1]];
  };
  const block = am.blocks.find((b) => b.kind === "Elements");
  let nearCount = 0, nearArea = 0, farCount = 0, farArea = 0;
  const nearRadius = 0.15;
  for (let e = 0; e < block.count; e++) {
    const pts = [0, 1, 2].map((k) => pos(block.connectivity[e * block.stride + k]));
    const cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
    const cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
    const area = Math.abs((pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[2][0] - pts[0][0]) * (pts[1][1] - pts[0][1])) / 2;
    if (Math.hypot(cx - 0.5, cy - 0.5) < nearRadius) {
      nearCount++;
      nearArea += area;
    } else {
      farCount++;
      farArea += area;
    }
  }
  const nearDensity = nearCount / Math.max(nearArea, 1e-15);
  const farDensity = farCount / Math.max(farArea, 1e-15);
  add(
    "the adapted mesh concentrates elements at the re-entrant corner",
    nearDensity / farDensity >= 1.5,
    { nearElements: nearCount, farElements: farCount, nearDensity, farDensity, densityRatio: nearDensity / farDensity, radius: nearRadius }
  );

  // Every boundary SubModelPart of the source exists non-empty in the result.
  const sourceBoundary = mesh.boundaryParts;
  const resultParts = new Map(adapted.model.subModelParts.map((p) => [p.path, {
    nodes: p.nodeIds.length,
    elements: p.elementIds.length,
    conditions: p.conditionIds.length,
  }]));
  const missingParts = sourceBoundary.filter((name) => {
    const p = resultParts.get(name);
    return !p || p.nodes === 0 || p.conditions === 0;
  });
  add(
    "every source boundary SubModelPart exists non-empty in the adapted result",
    missingParts.length === 0,
    { checked: sourceBoundary, missingParts, resultParts: Object.fromEntries(sourceBoundary.map((n) => [n, resultParts.get(n)])) }
  );

  // Solve the adapted mesh and compare the error indicator totals.
  const adaptedText = writeMdpa(adapted.model);
  const second = await run("lshape-adapted", adaptedText, state);
  const secondVtk = await lastVtkModel(second.dir);
  const beforeErr = await estimateErrorModel(firstVtk, { variable: "DISPLACEMENT", marking: "none" });
  const afterErr = await estimateErrorModel(secondVtk, { variable: "DISPLACEMENT", marking: "none" });
  const indicatorSum = (model) => {
    const f = model.fields.find((x) => x.kind === "Elemental" && x.variable === "ERROR_INDICATOR");
    return f ? Array.from(f.values).filter(Number.isFinite).reduce((a, b) => a + b, 0) : NaN;
  };
  const sumBefore = indicatorSum(beforeErr.model);
  const sumAfter = indicatorSum(afterErr.model);
  add(
    "the next solve's error indicator total falls",
    Number.isFinite(afterErr.globalError) && afterErr.globalError < beforeErr.globalError && sumAfter < sumBefore,
    {
      before: { elements: adapted.elementCounts.before, globalError: beforeErr.globalError, indicatorSum: sumBefore },
      after: { elements: adapted.elementCounts.after, globalError: afterErr.globalError, indicatorSum: sumAfter },
      globalErrorRatio: afterErr.globalError / beforeErr.globalError,
      indicatorSumRatio: sumAfter / sumBefore,
      seconds: second.seconds,
    }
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
    console.log("verify-adaptive: run the adaptive-remeshing recipe acceptance loop (roadmap item 67) through caseRun.");
    return;
  }
  if (opts.list) {
    console.log("67\tadaptive recipe: L-shape corner concentration, falling indicator, boundary parts and target count");
    return;
  }
  const root = opts.outDir ? path.resolve(opts.outDir) : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-adaptive-"));
  fs.mkdirSync(root, { recursive: true });
  const python = opts.python || "python3";
  const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
  const { computeKratosEnv } = out("problemtype/kratosEnv.js");
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: opts.install ?? "", extraEnv: {}, base: {} });
  const requiredApps = ["StructuralMechanicsApplication", "LinearSolversApplication"];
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
  const run = makeRunner({ ...opts, python }, root);
  let result;
  try {
    const checks = await verify67(run);
    const passed = checks.every((c) => c.pass);
    result = { item: "67", status: passed ? "pass" : "fail", checks };
    console.log(`67: ${passed ? "PASS" : "FAIL"} (${checks.filter((c) => c.pass).length}/${checks.length} checks)`);
  } catch (e) {
    result = { item: "67", status: "fail", error: e instanceof Error ? e.message : String(e), checks: [] };
    console.log(`67: FAIL — ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  }
  writeFile(path.join(root, "verify-adaptive.json"), JSON.stringify({ python, install: opts.install, probe, results: [result] }, null, 2) + "\n");
  console.log(`report: ${path.join(root, "verify-adaptive.json")}`);
  process.exitCode = result.status === "fail" ? 1 : 0;
}

await main();
