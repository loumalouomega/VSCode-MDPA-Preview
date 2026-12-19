#!/usr/bin/env node
// Verification harness for symmetry expansions (former roadmap item 24)
// against real structural Kratos solves:
//   - a quarter-plate result mirrored twice matches a full-plate solve at
//     shared nodes, checking displacement components and the reflection sign;
//   - a revolved axisymmetric pipe keeps hoop-constant scalar fields and
//     rotates displacement into the radial/axial frame with zero hoop motion;
//   - every copy node maps back to its source node through sourceNodeId.
//
// Usage:
//   node scripts/verify-symmetry/run.mjs [--python /usr/bin/python3]
//       [--install ~/src/Kratos/bin/Release] [--timeout 180]
//       [--out /tmp/verify-symmetry] [--list]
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

// A bounded rectangular plate with symmetric supports on x=0 and y=0 and
// pressure on the outer right edge: the full plate is the quadrant mirrored
// across both symmetry axes (the left pressure is produced by the mirror).
function quarterAndFullPlate() {
  // Quarter: [0,1]x[0,1], 4x4 quads, load on right edge.
  const qLines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  const nx = 4, ny = 4;
  const id = (i, j) => 1 + i + (nx + 1) * j;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) qLines.push(`${id(i, j)} ${i / nx} ${j / ny} 0`);
  qLines.push("End Nodes", "Begin Elements Element2D4N");
  let eid = 1;
  const qElems = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    qLines.push(`${eid} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, j + 1)} ${id(i, j + 1)}`);
    qElems.push(eid++);
  }
  qLines.push("End Elements", "Begin Conditions LineLoadCondition2D2N");
  let cid = 1;
  const qConds = [];
  for (let j = 0; j < ny; j++) { qLines.push(`${cid} 0 ${id(nx, j)} ${id(nx, j + 1)}`); qConds.push(cid++); }
  qLines.push("End Conditions");
  const qAll = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) qAll.push(id(i, j));
  const part = (name, nodes, elems, conds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elems?.length) a.push("  Begin SubModelPartElements", ...elems.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (conds?.length) a.push("  Begin SubModelPartConditions", ...conds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  qLines.push(part("Parts", qAll, qElems));
  qLines.push(part("X0", Array.from({ length: ny + 1 }, (_, j) => id(0, j))));
  qLines.push(part("Y0", Array.from({ length: nx + 1 }, (_, i) => id(i, 0))));
  qLines.push(part("Loaded", Array.from({ length: ny + 1 }, (_, j) => id(nx, j)), null, qConds));
  const quarterMesh = qLines.join("\n");

  // Full: [-1,1]x[-1,1], 8x8 quads, pressure on both outer x edges; the
  // symmetry lines x=0 and y=0 carry the same normal constraints.
  const fx = 8, fy = 8;
  const fid = (i, j) => 1 + i + (fx + 1) * j;
  const fxcoord = (i) => -1 + (2 * i) / fx;
  const fycoord = (j) => -1 + (2 * j) / fy;
  const fLines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let j = 0; j <= fy; j++) for (let i = 0; i <= fx; i++) fLines.push(`${fid(i, j)} ${fxcoord(i)} ${fycoord(j)} 0`);
  fLines.push("End Nodes", "Begin Elements Element2D4N");
  eid = 1;
  const fElems = [];
  for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) {
    fLines.push(`${eid} 0 ${fid(i, j)} ${fid(i + 1, j)} ${fid(i + 1, j + 1)} ${fid(i, j + 1)}`);
    fElems.push(eid++);
  }
  fLines.push("End Elements", "Begin Conditions LineLoadCondition2D2N");
  cid = 1;
  const rightConds = [], leftConds = [];
  for (let j = 0; j < fy; j++) { fLines.push(`${cid} 0 ${fid(fx, j)} ${fid(fx, j + 1)}`); rightConds.push(cid++); }
  for (let j = fy - 1; j >= 0; j--) { fLines.push(`${cid} 0 ${fid(0, j + 1)} ${fid(0, j)}`); leftConds.push(cid++); }
  fLines.push("End Conditions");
  const fAll = [];
  for (let j = 0; j <= fy; j++) for (let i = 0; i <= fx; i++) fAll.push(fid(i, j));
  const x0Nodes = Array.from({ length: fy + 1 }, (_, j) => fid(fx / 2, j));
  const y0Nodes = Array.from({ length: fx + 1 }, (_, i) => fid(i, fy / 2));
  const rightNodes = Array.from({ length: fy + 1 }, (_, j) => fid(fx, j));
  const leftNodes = Array.from({ length: fy + 1 }, (_, j) => fid(0, j));
  fLines.push(part("Parts", fAll, fElems));
  fLines.push(part("X0", x0Nodes));
  fLines.push(part("Y0", y0Nodes));
  fLines.push(part("LoadedRight", rightNodes, null, rightConds));
  fLines.push(part("LoadedLeft", leftNodes, null, leftConds));
  return { quarterMesh, fullMesh: fLines.join("\n") };
}

function pipeMesh(a = 1, b = 2, length = 1, nR = 4, nY = 4) {
  const xs = Array.from({ length: nR + 1 }, (_, i) => a + ((b - a) * i) / nR);
  const ys = Array.from({ length: nY + 1 }, (_, i) => (length * i) / nY);
  const id = (i, j) => 1 + i + (nR + 1) * j;
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let j = 0; j <= nY; j++) for (let i = 0; i <= nR; i++) lines.push(`${id(i, j)} ${xs[i]} ${ys[j]} 0`);
  lines.push("End Nodes", "Begin Elements Element2D4N");
  let eid = 1;
  const elems = [];
  for (let j = 0; j < nY; j++) for (let i = 0; i < nR; i++) {
    lines.push(`${eid} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, j + 1)} ${id(i, j + 1)}`);
    elems.push(eid++);
  }
  lines.push("End Elements");
  const all = [];
  for (let j = 0; j <= nY; j++) for (let i = 0; i <= nR; i++) all.push(id(i, j));
  const inner = Array.from({ length: nY + 1 }, (_, j) => id(0, j));
  const part = (name, nodes, elems) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elems?.length) a.push("  Begin SubModelPartElements", ...elems.map((x) => `  ${x}`), "  End SubModelPartElements");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  lines.push(part("Parts", all, elems), part("Inner", inner));
  return lines.join("\n");
}

function baseStructuralState(analysisType = "linear") {
  const { defaultCaseState } = out("problemtype/api.js");
  const { structural } = out("problemtype/builtins/structural.js");
  const s = defaultCaseState(structural.decl);
  s.problemtypeId = "structural";
  s.values.problem = {
    ...s.values.problem,
    solverType: "static",
    analysisType,
    elementBase: "SmallDisplacementElement",
    echoLevel: 0,
  };
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT", "VON_MISES_STRESS"] };
  return s;
}

async function verify24(run) {
  const { checks, add } = passChecks();
  const { mirrorExpand } = out("parser/render/mirrorDisplay.js");
  const { revolveExpand } = out("parser/render/revolveDisplay.js");
  const { quarterMesh, fullMesh } = quarterAndFullPlate();
  const plateState = baseStructuralState();
  plateState.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "X0", values: { value: [0, 0, 0], constrained: [true, false, false] } },
    { conditionId: "displacement", smpPath: "Y0", values: { value: [0, 0, 0], constrained: [false, true, false] } },
    { conditionId: "surfacePressure", smpPath: "Loaded", values: { value: 1000 } },
  ];
  plateState.materials = [
    { smpPath: "Parts", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 } },
  ];
  const quarter = await run("quarter-plate", quarterMesh, plateState);
  const quarterVtk = await lastVtkModel(quarter.dir);
  const m1 = mirrorExpand(quarterVtk, { origin: [0, 0, 0], normal: [1, 0, 0] });
  const m2 = mirrorExpand(m1.model, { origin: [0, 0, 0], normal: [0, 1, 0] });
  const fullState = { ...plateState, assignments: [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "X0", values: { value: [0, 0, 0], constrained: [true, false, false] } },
    { conditionId: "displacement", smpPath: "Y0", values: { value: [0, 0, 0], constrained: [false, true, false] } },
    { conditionId: "surfacePressure", smpPath: "LoadedRight", values: { value: 1000 } },
    { conditionId: "surfacePressure", smpPath: "LoadedLeft", values: { value: 1000 } },
  ] };
  const full = await run("full-plate", fullMesh, fullState);
  const fullVtk = await lastVtkModel(full.dir);

  const byCoord = (model, variable) => {
    const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
    if (!field) throw new Error(`result has no Nodal ${variable} field`);
    const pos = new Map();
    for (let i = 0; i < model.nodeCount; i++) pos.set(model.nodeIds[i], [model.coords[3 * i], model.coords[3 * i + 1], model.coords[3 * i + 2]]);
    const outMap = new Map();
    for (let i = 0; i < field.ids.length; i++) {
      const p = pos.get(field.ids[i]);
      const key = `${p[0].toFixed(6)},${p[1].toFixed(6)},${p[2].toFixed(6)}`;
      outMap.set(key, Array.from(field.values.subarray(i * field.components, (i + 1) * field.components)));
    }
    return outMap;
  };
  const compare = (expanded, fullModel, variable) => {
    const A = byCoord(expanded, variable), B = byCoord(fullModel, variable);
    let max = 0, missing = 0, compared = 0;
    const comps = new Set();
    for (const [k, va] of A) {
      const vb = B.get(k);
      if (!vb) { missing++; continue; }
      compared++;
      for (let c = 0; c < va.length; c++) {
        max = Math.max(max, Math.abs(va[c] - vb[c]));
        comps.add(c);
      }
    }
    return { maxDifference: max, missing, compared, components: [...comps].sort() };
  };
  const uCmp = compare(m2.model, fullVtk, "DISPLACEMENT");
  const sCmp = compare(m2.model, fullVtk, "VON_MISES_STRESS");
  const fullU = fullVtk.fields.find((f) => f.kind === "Nodal" && f.variable === "DISPLACEMENT");
  let maxAbsUx = 0, minUx = Infinity, maxUx = -Infinity;
  for (let i = 0; i < fullU.ids.length; i++) {
    const ux = fullU.values[i * fullU.components];
    maxAbsUx = Math.max(maxAbsUx, Math.abs(ux));
    minUx = Math.min(minUx, ux);
    maxUx = Math.max(maxUx, ux);
  }
  add(
    "a quarter-plate result mirrored twice matches the full-plate solve at shared nodes, component by component",
    uCmp.missing === 0 && uCmp.compared === m2.model.nodeCount && uCmp.maxDifference <= 1e-11 && sCmp.maxDifference <= 1e-8 && maxAbsUx > 1e-12 && minUx < 0 && maxUx > 0,
    {
      quarterNodes: quarterVtk.nodeCount,
      expandedNodes: m2.model.nodeCount,
      fullNodes: fullVtk.nodeCount,
      displacementComparison: uCmp,
      stressComparison: sCmp,
      fullPlateUxRange: { min: minUx, max: maxUx, maxAbs: maxAbsUx },
      signRule: "the full plate carries opposite-sign Ux on the two sides of x=0; the mirrored copies match both signs",
    }
  );

  // Axisymmetric pipe: inner radial expansion, axial displacement fixed.
  const axisState = baseStructuralState();
  axisState.values.problem = { ...axisState.values.problem, elementBase: "AxisymSmallDisplacementElement" };
  axisState.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Parts", values: { value: [0, 0, 0], constrained: [false, true, false] } },
    { conditionId: "displacement", smpPath: "Inner", values: { value: [0.01, 0, 0], constrained: [true, false, false] } },
  ];
  axisState.materials = [
    { smpPath: "Parts", lawId: "linear_elastic_axisym", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3 } },
  ];
  const axis = await run("axisym-pipe", pipeMesh(), axisState);
  const axisVtk = await lastVtkModel(axis.dir);
  const revolved = revolveExpand(axisVtk, { axis: "y", startDeg: 0, sweepDeg: 360, layers: 12 });
  const srcStress = axisVtk.fields.find((f) => f.kind === "Nodal" && f.variable === "VON_MISES_STRESS");
  const revStress = revolved.model.fields.find((f) => f.kind === "Nodal" && f.variable === "VON_MISES_STRESS");
  const srcDisp = axisVtk.fields.find((f) => f.kind === "Nodal" && f.variable === "DISPLACEMENT");
  const revDisp = revolved.model.fields.find((f) => f.kind === "Nodal" && f.variable === "DISPLACEMENT");
  const stressByNode = new Map();
  for (let i = 0; i < srcStress.ids.length; i++) stressByNode.set(srcStress.ids[i], srcStress.values[i * srcStress.components]);
  const dispByNode = new Map();
  for (let i = 0; i < srcDisp.ids.length; i++) dispByNode.set(srcDisp.ids[i], [srcDisp.values[i * srcDisp.components], srcDisp.values[i * srcDisp.components + 1]]);
  const coords = new Map();
  for (let i = 0; i < revolved.model.nodeCount; i++) coords.set(revolved.model.nodeIds[i], [revolved.model.coords[3 * i], revolved.model.coords[3 * i + 1], revolved.model.coords[3 * i + 2]]);
  let maxScalarDiff = 0, maxHoop = 0, maxRadialErr = 0, maxAxialErr = 0, wrongSource = 0;
  let checkedNodes = 0;
  for (let i = 0; i < revStress.ids.length; i++) {
    const id = revStress.ids[i];
    const srcId = revolved.sourceNodeId(id);
    if (srcId < 1 || srcId > axisVtk.nodeCount) wrongSource++;
    maxScalarDiff = Math.max(maxScalarDiff, Math.abs(revStress.values[i * revStress.components] - stressByNode.get(srcId)));
    const p = coords.get(id);
    const rr = Math.hypot(p[0], p[2]);
    const ur = revDisp.values[i * 3], uy = revDisp.values[i * 3 + 1], uz = revDisp.values[i * 3 + 2];
    const radial = rr > 1e-12 ? (ur * p[0] + uz * p[2]) / rr : 0;
    const hoop = rr > 1e-12 ? (-ur * p[2] + uz * p[0]) / rr : 0;
    const [srcRadial, srcAxial] = dispByNode.get(srcId);
    maxHoop = Math.max(maxHoop, Math.abs(hoop));
    maxRadialErr = Math.max(maxRadialErr, Math.abs(radial - srcRadial));
    maxAxialErr = Math.max(maxAxialErr, Math.abs(uy - srcAxial));
    checkedNodes++;
  }
  add(
    "a revolved axisymmetric pipe keeps hoop-constant scalar fields and rotates displacement into radial/axial components",
    revolved.diagnostics.length === 0 && checkedNodes === revolved.model.nodeCount && wrongSource === 0 && maxScalarDiff <= 1e-12 && maxHoop <= 1e-8 && maxRadialErr <= 1e-10 && maxAxialErr <= 1e-10,
    {
      sourceNodes: axisVtk.nodeCount,
      revolvedNodes: revolved.model.nodeCount,
      layers: 12,
      diagnostics: revolved.diagnostics,
      maxScalarDifference: maxScalarDiff,
      maxHoopDisplacement: maxHoop,
      maxRadialDifference: maxRadialErr,
      maxAxialDifference: maxAxialErr,
      checkedNodes,
      wrongSourceMappings: wrongSource,
      seconds: axis.seconds,
    }
  );
  add(
    "every copy node reports its source node through sourceNodeId",
    wrongSource === 0 && revolved.model.nodeIds.every((id) => revolved.sourceNodeId(id) >= 1 && revolved.sourceNodeId(id) <= axisVtk.nodeCount),
    { copyNodes: revolved.model.nodeCount, sourceNodes: axisVtk.nodeCount }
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
    console.log("verify-symmetry: run the mirror and revolve acceptance cases (roadmap item 24) through caseRun.");
    return;
  }
  if (opts.list) {
    console.log("24\tsymmetry expansion: mirrored quarter plate vs full solve and revolved axisymmetric pipe");
    return;
  }
  const root = opts.outDir ? path.resolve(opts.outDir) : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-symmetry-"));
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
    const checks = await verify24(run);
    const passed = checks.every((c) => c.pass);
    result = { item: "24", status: passed ? "pass" : "fail", checks };
    console.log(`24: ${passed ? "PASS" : "FAIL"} (${checks.filter((c) => c.pass).length}/${checks.length} checks)`);
  } catch (e) {
    result = { item: "24", status: "fail", error: e instanceof Error ? e.message : String(e), checks: [] };
    console.log(`24: FAIL — ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  }
  writeFile(path.join(root, "verify-symmetry.json"), JSON.stringify({ python, install: opts.install, probe, results: [result] }, null, 2) + "\n");
  console.log(`report: ${path.join(root, "verify-symmetry.json")}`);
  process.exitCode = result.status === "fail" ? 1 : 0;
}

await main();
