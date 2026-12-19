#!/usr/bin/env node
// Verification harness for structural contact authoring (former roadmap item
// 55) through real Kratos 10.4.4 solves:
//   - mesh tying: two blocks whose interface meshes do not match (2 vs 4 line
//     segments) reproduce the single-block displacement under tension within 2 %;
//   - Hertz frictionless contact: an elastic half-disk on a near-rigid plate
//     matches the closed-form line-contact half-width
//     a = sqrt(4 P R / (pi E*)), E* = E / (1 - nu^2), within 10 %.
//
// Usage:
//   node scripts/verify-contact/run.mjs [--python /usr/bin/python3]
//       [--install ~/src/Kratos/bin/Release] [--timeout 240]
//       [--out /tmp/verify-contact] [--list]
//
// Environment: KRATOS_PYTHON and KRATOS_INSTALL override the flags.
// Requires KratosMultiphysics with StructuralMechanicsApplication,
// ContactStructuralMechanicsApplication and LinearSolversApplication.
// Exit codes: 0 = passed, 1 = failed, 2 = environment error.

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = (p) => require(path.join(ROOT, "out", p));

function args(argv) {
  const o = { python: process.env.KRATOS_PYTHON, install: process.env.KRATOS_INSTALL, timeout: 240, outDir: "", list: false, help: false };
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

function baseStructural() {
  const { defaultCaseState } = out("problemtype/api.js");
  const { structural } = out("problemtype/builtins/structural.js");
  const s = defaultCaseState(structural.decl);
  s.problemtypeId = "structural";
  s.values.problem = {
    ...s.values.problem,
    solverType: "static",
    analysisType: "linear",
    elementBase: "SmallDisplacementElement",
    echoLevel: 0,
  };
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
  return s;
}

// Wooden blocks [0,1] x [0,1] (2 y-divisions at the interface) and [1,2] x
// [0,1] (4 y-divisions at the interface), with coincident but distinct nodes
// along x = 1. A displacement of 0.005 m is imposed on x = 2 under tension.
function tiedBarMesh() {
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  const coords = new Map();
  let next = 1;
  const add = (x, y) => {
    const id = next++;
    coords.set(id, [x, y]);
    lines.push(`${id} ${x} ${y} 0`);
    return id;
  };
  const blockRows = (x0, x1, nx, ny) => {
    const rows = [];
    for (let j = 0; j <= ny; j++) {
      const row = [];
      for (let i = 0; i <= nx; i++) row.push(add(x0 + ((x1 - x0) * i) / nx, j / ny));
      rows.push(row);
    }
    return rows;
  };
  const L = blockRows(0, 1, 2, 2), R = blockRows(1, 2, 2, 4);
  lines.push("End Nodes", "Begin Elements Element2D4N");
  let eid = 1;
  const elems = [];
  const quads = (rows) => {
    const ids = [];
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < rows[0].length - 1; i++) {
      lines.push(`${eid} 0 ${rows[j][i]} ${rows[j][i + 1]} ${rows[j + 1][i + 1]} ${rows[j + 1][i]}`);
      ids.push(eid++);
    }
    return ids;
  };
  elems.push(...quads(L), ...quads(R));
  lines.push("End Elements", "Begin Conditions LineLoadCondition2D2N");
  let cid = 1;
  const conds = { Support: [], Load: [], Slave: [], Master: [] };
  const cond = (part, p, q) => {
    lines.push(`${cid} 0 ${p} ${q}`);
    conds[part].push(cid++);
  };
  for (let j = 0; j < 2; j++) cond("Support", L[j][0], L[j + 1][0]);
  for (let j = 0; j < 4; j++) cond("Load", R[j][2], R[j + 1][2]);
  for (let j = 0; j < 2; j++) cond("Master", L[j][2], L[j + 1][2]);
  for (let j = 0; j < 4; j++) cond("Slave", R[j][0], R[j + 1][0]);
  lines.push("End Conditions");
  const part = (name, nodes, elems, condIds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elems?.length) a.push("  Begin SubModelPartElements", ...elems.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (condIds?.length) a.push("  Begin SubModelPartConditions", ...condIds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  const allNodes = [...coords.keys()];
  const Lnodes = L.flat(), Rnodes = R.flat();
  lines.push(part("Solid", allNodes, elems));
  lines.push(part("Support", Lnodes.filter((id) => coords.get(id)[0] === 0), null, conds.Support));
  lines.push(part("Load", Rnodes.filter((id) => coords.get(id)[0] === 2), null, conds.Load));
  lines.push(part("Master", L.map((row) => row[2]), null, conds.Master));
  lines.push(part("Slave", R.map((row) => row[0]), null, conds.Slave));
  return lines.join("\n");
}

function singleBarMesh() {
  const nx = 4, ny = 4;
  const id = (i, j) => 1 + i + (nx + 1) * j;
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) lines.push(`${id(i, j)} ${(2 * i) / nx} ${j / ny} 0`);
  lines.push("End Nodes", "Begin Elements Element2D4N");
  let eid = 1;
  const elems = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    lines.push(`${eid} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, j + 1)} ${id(i, j + 1)}`);
    elems.push(eid++);
  }
  lines.push("End Elements", "Begin Conditions LineLoadCondition2D2N");
  let cid = 1;
  const sup = [], load = [];
  for (let j = 0; j < ny; j++) { lines.push(`${cid} 0 ${id(0, j + 1)} ${id(0, j)}`); sup.push(cid++); }
  for (let j = 0; j < ny; j++) { lines.push(`${cid} 0 ${id(nx, j)} ${id(nx, j + 1)}`); load.push(cid++); }
  lines.push("End Conditions");
  const all = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) all.push(id(i, j));
  const part = (name, nodes, elems, condIds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elems?.length) a.push("  Begin SubModelPartElements", ...elems.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (condIds?.length) a.push("  Begin SubModelPartConditions", ...condIds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  lines.push(part("Solid", all, elems));
  lines.push(part("Support", Array.from({ length: ny + 1 }, (_, j) => id(0, j)), null, sup));
  lines.push(part("Load", Array.from({ length: ny + 1 }, (_, j) => id(nx, j)), null, load));
  return lines.join("\n");
}

// Elastic lower half-disk (radius R) pressed on a near-rigid plate. The
// structured polar mesh clusters rings at the curved contact surface and
// angular rays around the bottom contact point.
function hertzMesh({ R = 10, E_disk = 1000, nu = 0.3, a_target = 0.5, plateW = 25, plateH = 2, nAng = 160, nRad = 30, cluster = 0.25, nPlateX = 140, nPlateY = 2 }) {
  const EStar = E_disk / (1 - nu * nu);
  const P = (a_target * a_target * Math.PI * EStar) / (4 * R);
  const pTop = P / (2 * R);
  const nodeLines = [], elemLines = [], condLines = [];
  let next = 1;
  const add = (x, y) => {
    const id = next++;
    nodeLines.push(`${id} ${x} ${y} 0`);
    return id;
  };
  const center = add(0, R);
  const ring = [];
  for (let k = 1; k <= nRad; k++) {
    const s = 1 - k / nRad;
    const r = R * (1 - Math.pow(s, 1.8));
    const row = [];
    for (let j = 0; j <= nAng; j++) {
      const u = (2 * j) / nAng - 1;
      const phi = (cluster * u + (1 - cluster) * u * u * u) * Math.PI / 2;
      const th = 1.5 * Math.PI + phi;
      row.push(add(r * Math.cos(th), R + r * Math.sin(th)));
    }
    ring.push(row);
  }
  let eid = 1;
  const triIds = [], diskQuadIds = [];
  elemLines.push("Begin Elements Element2D3N");
  for (let j = 0; j < nAng; j++) {
    elemLines.push(`${eid} 0 ${center} ${ring[0][j]} ${ring[0][j + 1]}`);
    triIds.push(eid++);
  }
  elemLines.push("End Elements", "Begin Elements Element2D4N");
  for (let k = 0; k < nRad - 1; k++) for (let j = 0; j < nAng; j++) {
    elemLines.push(`${eid} 0 ${ring[k][j]} ${ring[k + 1][j]} ${ring[k + 1][j + 1]} ${ring[k][j + 1]}`);
    diskQuadIds.push(eid++);
  }
  elemLines.push("End Elements");
  const xcoords = [];
  for (let i = 0; i <= nPlateX; i++) {
    const u = (2 * i) / nPlateX - 1;
    xcoords.push(plateW * (cluster * u + (1 - cluster) * u * u * u));
  }
  const plate = [];
  for (let iy = 0; iy <= nPlateY; iy++) {
    const row = [];
    const y = -plateH + (plateH * iy) / nPlateY;
    for (let ix = 0; ix <= nPlateX; ix++) row.push(add(xcoords[ix], y));
    plate.push(row);
  }
  const plateQuadIds = [];
  elemLines.push("Begin Elements Element2D4N");
  for (let iy = 0; iy < nPlateY; iy++) for (let ix = 0; ix < nPlateX; ix++) {
    elemLines.push(`${eid} 0 ${plate[iy][ix]} ${plate[iy][ix + 1]} ${plate[iy + 1][ix + 1]} ${plate[iy + 1][ix]}`);
    plateQuadIds.push(eid++);
  }
  elemLines.push("End Elements");
  let cid = 1;
  const contactArc = [], topLoad = [], plateTop = [];
  const topNodes = new Set([center]), slaveNodes = new Set(), masterNodes = new Set();
  const plateBottomNodes = new Set();
  condLines.push("Begin Conditions LineLoadCondition2D2N");
  for (let j = 0; j < nAng; j++) {
    condLines.push(`${cid} 0 ${ring[nRad - 1][j]} ${ring[nRad - 1][j + 1]}`);
    contactArc.push(cid++);
    slaveNodes.add(ring[nRad - 1][j]);
    slaveNodes.add(ring[nRad - 1][j + 1]);
  }
  for (let k = 0; k < nRad; k++) {
    const inner = k === 0 ? center : ring[k - 1][0];
    const outer = ring[k][0];
    condLines.push(`${cid} 0 ${outer} ${inner}`);
    topLoad.push(cid++);
    topNodes.add(inner);
    topNodes.add(outer);
  }
  for (let k = 0; k < nRad; k++) {
    const inner = k === 0 ? center : ring[k - 1][nAng];
    const outer = ring[k][nAng];
    condLines.push(`${cid} 0 ${inner} ${outer}`);
    topLoad.push(cid++);
    topNodes.add(inner);
    topNodes.add(outer);
  }
  for (let ix = 0; ix < nPlateX; ix++) {
    const p = plate[nPlateY][ix], q = plate[nPlateY][ix + 1];
    condLines.push(`${cid} 0 ${p} ${q}`);
    plateTop.push(cid++);
    masterNodes.add(p);
    masterNodes.add(q);
  }
  condLines.push("End Conditions");
  for (let ix = 0; ix <= nPlateX; ix++) plateBottomNodes.add(plate[0][ix]);
  const part = (name, nodes, elems, condIds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes.length) a.push("  Begin SubModelPartNodes", ...[...new Set(nodes)].map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elems?.length) a.push("  Begin SubModelPartElements", ...elems.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (condIds?.length) a.push("  Begin SubModelPartConditions", ...condIds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  const text = [
    "Begin Properties 0", "End Properties", "Begin Nodes", ...nodeLines, "End Nodes",
    ...elemLines, ...condLines,
    part("Disk", [center, ...ring.flat()], [...triIds, ...diskQuadIds]),
    part("Plate", plate.flat(), plateQuadIds),
    part("Top", [...topNodes], null, topLoad),
    part("PlateBottom", [...plateBottomNodes], [], []),
    part("Slave", [...slaveNodes], null, contactArc),
    part("Master", [...masterNodes], null, plateTop),
  ].join("\n");
  return { text, P, pTop, R, EStar };
}

async function verify55(run) {
  const { checks, add } = passChecks();

  // --- Non-matching mesh tying ---
  const tieState = baseStructural();
  tieState.assignments = [
    { conditionId: "parts", smpPath: "Solid", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "displacement", smpPath: "Load", values: { value: [0.005, 0, 0], constrained: [true, false, false] } },
  ];
  tieState.materials = [
    { smpPath: "Solid", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 } },
  ];
  tieState.contact = { pairs: [{ slave: "Slave", master: "Master", formulation: "tie" }] };
  const tie = await run("tie-nonmatching", tiedBarMesh(), tieState);
  const singleState = { ...tieState, contact: undefined };
  const single = await run("single-block", singleBarMesh(), singleState);
  const tieVtk = await lastVtkModel(tie.dir);
  const singleVtk = await lastVtkModel(single.dir);
  const dispMap = (model) => {
    const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === "DISPLACEMENT");
    if (!field) throw new Error("result has no Nodal DISPLACEMENT field");
    const pos = new Map();
    for (let i = 0; i < model.nodeCount; i++) pos.set(model.nodeIds[i], [model.coords[3 * i], model.coords[3 * i + 1]]);
    const outMap = new Map();
    for (let i = 0; i < field.ids.length; i++) {
      const p = pos.get(field.ids[i]);
      const key = `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
      outMap.set(key, [field.values[i * field.components], field.values[i * field.components + 1]]);
    }
    return outMap;
  };
  const a = dispMap(tieVtk), b = dispMap(singleVtk);
  let maxDiff = 0, maxRef = 0, missing = 0;
  for (const [k, u] of a) {
    const ref = b.get(k);
    if (!ref) { missing++; continue; }
    maxDiff = Math.max(maxDiff, Math.hypot(u[0] - ref[0], u[1] - ref[1]));
    maxRef = Math.max(maxRef, Math.hypot(ref[0], ref[1]));
  }
  const relativeError = maxDiff / Math.max(maxRef, 1e-30);
  add(
    "two blocks with non-matching interface meshes tied together reproduce the single-block displacement within 2 %",
    missing === 0 && relativeError <= 0.02,
    {
      tiedNodes: tieVtk.nodeCount,
      singleNodes: singleVtk.nodeCount,
      matchedNodePositions: a.size,
      missing,
      maxDisplacementDifference: maxDiff,
      maxReferenceDisplacement: maxRef,
      relativeError,
      tolerancePercent: 2,
      seconds: tie.seconds,
    }
  );

  // --- Hertz line contact ---
  const params = { R: 10, E_disk: 1000, nu: 0.3, a_target: 0.5, plateW: 25, plateH: 2, nAng: 160, nRad: 30, cluster: 0.25, nPlateX: 140, nPlateY: 2 };
  const mesh = hertzMesh(params);
  const hertzState = baseStructural();
  hertzState.values.problem = {
    ...hertzState.values.problem,
    solverType: "static",
    analysisType: "non_linear",
    convergenceCriterion: "contact_residual_criterion",
    maxIteration: 20,
    timeStep: 1.0,
    endTime: 1.0,
    echoLevel: 0,
  };
  hertzState.assignments = [
    { conditionId: "parts", smpPath: "Disk", values: {} },
    { conditionId: "parts", smpPath: "Plate", values: {} },
    { conditionId: "displacement", smpPath: "PlateBottom", values: { value: [0, 0, 0], constrained: true } },
    // Hold the disk's top diameter horizontally while the load acts down.
    { conditionId: "displacement", smpPath: "Top", values: { value: [0, 0, 0], constrained: [true, false, false] } },
    { conditionId: "lineLoad", smpPath: "Top", values: { modulus: mesh.pTop, direction: [0, -1, 0] } },
  ];
  hertzState.materials = [
    { smpPath: "Disk", lawId: "linear_elastic_plane_strain", values: { DENSITY: 7850, YOUNG_MODULUS: params.E_disk, POISSON_RATIO: params.nu, THICKNESS: 1 } },
    { smpPath: "Plate", lawId: "linear_elastic_plane_strain", values: { DENSITY: 7850, YOUNG_MODULUS: 1e9, POISSON_RATIO: 0.3, THICKNESS: 1 } },
  ];
  hertzState.output = {
    ...hertzState.output,
    nodalVariables: ["DISPLACEMENT", "REACTION", "LAGRANGE_MULTIPLIER_CONTACT_PRESSURE", "WEIGHTED_GAP"],
  };
  hertzState.contact = { pairs: [{ slave: "Slave", master: "Master", formulation: "frictionless" }] };
  const hertz = await run("hertz-frictionless", mesh.text, hertzState);
  const hvtk = await lastVtkModel(hertz.dir);
  const lm = hvtk.fields.find((f) => f.kind === "Nodal" && f.variable === "LAGRANGE_MULTIPLIER_CONTACT_PRESSURE");
  if (!lm) throw new Error("Hertz result carries no LAGRANGE_MULTIPLIER_CONTACT_PRESSURE field");
  const pos = new Map();
  for (let i = 0; i < hvtk.nodeCount; i++) pos.set(hvtk.nodeIds[i], [hvtk.coords[3 * i], hvtk.coords[3 * i + 1]]);
  const contactPoints = [];
  for (let i = 0; i < lm.ids.length; i++) {
    const p = pos.get(lm.ids[i]);
    const pressure = Math.abs(lm.values[i * lm.components]);
    if (p && Math.abs(p[1]) < 0.5 && pressure > 1e-8) contactPoints.push([p[0], pressure]);
  }
  // Fit p^2 = A + B x^2 over the active slave nodes; p = p0 sqrt(1 - x^2/a^2)
  // gives a = sqrt(-A/B).
  let n = contactPoints.length, sx = 0, sx2 = 0, sy = 0, sxy = 0;
  for (const [x, p] of contactPoints) {
    const x2 = x * x, p2 = p * p;
    sx += x2; sy += p2; sx2 += x2 * x2; sxy += x2 * p2;
  }
  const det = n * sx2 - sx * sx;
  const A = (sy * sx2 - sx * sxy) / det;
  const B = (n * sxy - sx * sy) / det;
  const aFit = Math.sqrt(-A / B);
  const analytic = Math.sqrt((4 * mesh.P * mesh.R) / (Math.PI * mesh.EStar));
  const activeExtent = Math.max(...contactPoints.map(([x]) => Math.abs(x)));
  const fitError = Math.abs(aFit - analytic) / analytic;
  const extentError = Math.abs(activeExtent - analytic) / analytic;
  add(
    "Hertz frictionless contact matches the closed-form line-contact half-width within 10 %",
    contactPoints.length >= 5 && Number.isFinite(aFit) && fitError <= 0.1 && extentError <= 0.1,
    {
      loadPerThickness: mesh.P,
      radius: mesh.R,
      eStar: mesh.EStar,
      analyticHalfWidth: analytic,
      fittedHalfWidth: aFit,
      activeNodeExtent: activeExtent,
      fittedRelativeError: fitError,
      extentRelativeError: extentError,
      activeNodes: n,
      tolerancePercent: 10,
      seconds: hertz.seconds,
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
    console.log("verify-contact: run the mesh-tying and Hertz contact acceptance cases (roadmap item 55) through caseRun.");
    return;
  }
  if (opts.list) {
    console.log("55\tcontact: non-matching mesh tying within 2 % and Hertz half-width within 10 %");
    return;
  }
  const root = opts.outDir ? path.resolve(opts.outDir) : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-contact-"));
  fs.mkdirSync(root, { recursive: true });
  const python = opts.python || "python3";
  const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
  const { computeKratosEnv } = out("problemtype/kratosEnv.js");
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: opts.install ?? "", extraEnv: {}, base: {} });
  const requiredApps = ["StructuralMechanicsApplication", "ContactStructuralMechanicsApplication", "LinearSolversApplication"];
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
    const checks = await verify55(run);
    const passed = checks.every((c) => c.pass);
    result = { item: "55", status: passed ? "pass" : "fail", checks };
    console.log(`55: ${passed ? "PASS" : "FAIL"} (${checks.filter((c) => c.pass).length}/${checks.length} checks)`);
  } catch (e) {
    result = { item: "55", status: "fail", error: e instanceof Error ? e.message : String(e), checks: [] };
    console.log(`55: FAIL — ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  }
  writeFile(path.join(root, "verify-contact.json"), JSON.stringify({ python, install: opts.install, probe, results: [result] }, null, 2) + "\n");
  console.log(`report: ${path.join(root, "verify-contact.json")}`);
  process.exitCode = result.status === "fail" ? 1 : 0;
}

await main();
