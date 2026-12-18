#!/usr/bin/env node
// Verification harness for the structural roadmap items whose code shipped
// without a real solve (former roadmap items 56, 89, 95 and 103):
//
//   56  Time-dependent values: a point load ramped linearly from 0 to P
//       produces a tip displacement history linear in time through a real
//       static solve, and a displacement driven by a generated CSV time table
//       runs through Kratos' csv_table reader.
//   89  Effective modal mass: a mass-normalised cantilever eigen solve has
//       φᵀMφ = 1 under the lumped masses modalMass.ts computes, and its first
//       bending mode carries ~61 % of the mass in the bending direction.
//   95  Discrete conditions: a spring to the synthesized ground node adds its
//       stiffness exactly (the ground node's DISPLACEMENT fixed-flag route),
//       a point mass changes a dynamic response through its NODAL_MASS
//       assignment, and a rigid link transfers a point load across a gap.
//   103 Rayleigh damping: a cantilever released by an initial velocity decays
//       at the damping ratio the computeRayleigh helper was given, fitted from
//       the solver's tip-displacement peaks.
//
// Usage:
//   node scripts/verify-structural/run.mjs [--python /usr/bin/python3]
//       [--install ~/src/Kratos/bin/Release] [--timeout 180]
//       [--out /tmp/verify-structural] [--item 56,89,95,103] [--list]
//
// Environment: KRATOS_PYTHON and KRATOS_INSTALL override the flags.
// Requires KratosMultiphysics with StructuralMechanicsApplication and
// LinearSolversApplication (the eigen solve for item 89).
// Exit codes: 0 = every wanted item passed, 1 = an item failed, 2 = environment
// error (no usable Kratos, bad flags).

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = (p) => require(path.join(ROOT, "out", p));

const ITEMS = [
  { id: "56", describe: "time-dependent function and csv_table values through a structural static solve" },
  { id: "89", describe: "mass-normalised cantilever eigen solve and first bending effective mass ~61%" },
  { id: "95", describe: "spring-to-ground, point-mass and rigid-link conditions through a structural solve" },
  { id: "103", describe: "Rayleigh damping decay of a released cantilever through a structural dynamic solve" },
];

function args(argv) {
  const o = { python: process.env.KRATOS_PYTHON, install: process.env.KRATOS_INSTALL, timeout: 180, outDir: "", items: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--python") o.python = argv[++i];
    else if (a === "--install") o.install = argv[++i];
    else if (a === "--timeout") o.timeout = Number(argv[++i]);
    else if (a === "--out") o.outDir = argv[++i];
    else if (a === "--item" || a === "--items") o.items = argv[++i];
    else if (a === "--list") o.list = true;
    else if (a === "--help" || a === "-h") o.help = true;
    else throw new Error(`unknown flag "${a}"`);
  }
  return o;
}

function usage() {
  return `verify-structural: run the generated structural cases for items 56, 89, 95 and 103 through caseRun.
Flags: --python PATH --install DIR [--timeout SECONDS] [--out DIR] [--item 56,89,95,103] --list`;
}

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function baseStructuralState() {
  return out("problemtype/api.js").defaultCaseState(out("problemtype/builtins/structural.js").structural.decl);
}

function parseProject(caseDir) {
  return JSON.parse(fs.readFileSync(path.join(caseDir, "ProjectParameters.json"), "utf8"));
}

function lastLog(caseDir) {
  const log = path.join(caseDir, "case.kratosrun.log");
  return fs.existsSync(log) ? fs.readFileSync(log, "utf8").slice(-4000) : "(no log)";
}

function vtkSteps(caseDir) {
  const dir = path.join(caseDir, "vtk_output");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /\.(vtk|vtu)$/i.test(f))
    .map((f) => ({ file: f, step: Number(f.match(/_(\d+)\.(?:vtk|vtu)$/i)?.[1] ?? 0) }))
    .sort((a, b) => a.step - b.step);
}

async function readDisplacementSeries(caseDir, nodeId, component) {
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const dir = path.join(caseDir, "vtk_output");
  const rows = [];
  for (const s of vtkSteps(caseDir)) {
    const model = await parseMeshFile(path.join(dir, s.file));
    const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === "DISPLACEMENT");
    if (!field) throw new Error(`${s.file} carries no Nodal DISPLACEMENT field`);
    const i = [...field.ids].indexOf(nodeId);
    if (i < 0) throw new Error(`${s.file} has no node ${nodeId} in DISPLACEMENT`);
    rows.push({ step: s.step, file: s.file, value: field.values[i * field.components + component] });
  }
  return rows;
}

async function finalDisplacement(caseDir, nodeId) {
  const series = {};
  for (const component of [0, 1, 2]) {
    const rows = await readDisplacementSeries(caseDir, nodeId, component);
    if (rows.length === 0) throw new Error("the run wrote no vtk_output files");
    series[component] = rows[rows.length - 1].value;
  }
  return [series[0], series[1], series[2]];
}

function makeRunner(opts, root) {
  const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const { caseRun } = out("mcp/tools.js");
  let serial = 0;
  return async (label, mesh, state) => {
    const dir = path.join(root, `${String(++serial).padStart(2, "0")}-${label.replace(/[^A-Za-z0-9._-]+/g, "-")}`);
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
      problemtype: "structural",
    });
    const status = String(reply.status ?? "?");
    if (status !== "finished" || (reply.exitCode !== undefined && reply.exitCode !== 0)) {
      throw new Error(`${label} ended ${status}${reply.exitCode !== undefined ? ` (exit ${reply.exitCode})` : ""}: ${reply.message ?? "no message"}\n${lastLog(dir)}`);
    }
    return { dir, meshPath, seconds: Math.round((Date.now() - started) / 10) / 100, reply };
  };
}

const TETRA_MESH = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
End Elements
Begin SubModelPart Parts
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
Begin SubModelPart Fixed
Begin SubModelPartNodes
1
2
3
End SubModelPartNodes
End SubModelPart
Begin SubModelPart Loaded
Begin SubModelPartNodes
4
End SubModelPartNodes
End SubModelPart
`;

const TETRA_WITH_GAP_NODE = TETRA_MESH.replace(
  "4 0 0 1\nEnd Nodes",
  "4 0 0 1\n5 2 0 1\nEnd Nodes"
).replace(
  "End SubModelPart\nBegin SubModelPart Fixed",
  `End SubModelPart
Begin SubModelPart Master
Begin SubModelPartNodes
4
End SubModelPartNodes
End SubModelPart
Begin SubModelPart Slave
Begin SubModelPartNodes
5
End SubModelPartNodes
End SubModelPart
Begin SubModelPart Fixed`
);

function steelState({ dynamic = false, timeStep = 0.25, endTime = 1 } = {}) {
  const s = baseStructuralState();
  Object.assign(s.values.problem, {
    solverType: dynamic ? "dynamic" : "static",
    ...(dynamic ? { schemeType: "newmark" } : {}),
    timeStep,
    startTime: 0,
    endTime,
  });
  s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: { YOUNG_MODULUS: 2.0e11, POISSON_RATIO: 0.3 } }];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
  return s;
}

function passChecks() {
  const checks = [];
  const add = (name, pass, detail) => {
    checks.push({ name, pass: !!pass, ...(detail !== undefined ? { detail } : {}) });
    console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== undefined ? ` ${JSON.stringify(detail)}` : ""}`);
  };
  return { checks, add };
}

async function verify56(run) {
  const { checks, add } = passChecks();
  // 1. Static ramp: F(t) = 1000*t over the case, solved at t = 0.25, 0.5, 0.75, 1.
  {
    const s = steelState({ timeStep: 0.25, endTime: 1 });
    s.assignments = [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
      { conditionId: "pointLoad", smpPath: "Loaded", values: { modulus: "1000*t", direction: [0, 0, -1] } },
    ];
    const r = await run("56-ramp-load", TETRA_MESH, s);
    const uz = await readDisplacementSeries(r.dir, 4, 2);
    const first = uz[0]?.value ?? NaN;
    const maxDeviation = Math.max(...uz.map((row, i) => Math.abs(row.value / first - (i + 1)) / (i + 1)));
    add(
      "a point load ramped linearly in t produces a tip displacement linear in time",
      uz.length === 4 && Number.isFinite(first) && first < 0 && maxDeviation < 1e-3,
      { steps: uz.length, values: uz.map((x) => x.value), maxRelativeDeviation: maxDeviation }
    );
  }
  // 2. Table-driven displacement: the generated CSV feeds Kratos' csv_table reader.
  {
    const table = "0,0; 0.5,0.005; 1,0.01";
    const s = steelState({ timeStep: 0.25, endTime: 1 });
    s.assignments = [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
      { conditionId: "displacement", smpPath: "Loaded", values: { value: [{ table }, 0, 0], constrained: [true, true, true] } },
    ];
    const r = await run("56-csv-table", TETRA_MESH, s);
    const ux = await readDisplacementSeries(r.dir, 4, 0);
    const expected = [0.0025, 0.005, 0.0075, 0.01];
    const maxError = Math.max(...ux.map((row, i) => Math.abs(row.value - expected[i])));
    const csv = fs.readdirSync(r.dir).find((f) => f.endsWith(".csv"));
    const csvText = csv ? fs.readFileSync(path.join(r.dir, csv), "utf8") : "";
    const pp = parseProject(r.dir);
    const value = pp.processes.constraints_process_list
      .flatMap((p) => (Array.isArray(p.Parameters?.value) ? p.Parameters.value : []))
      .find((v) => v && typeof v === "object" && v.name === "csv_table");
    add(
      "a time table written as csv_table + CSV drives the displacement through a real solve",
      ux.length === 4 && maxError < 1e-7 && csvText.trim().split("\n").length === 3 && value?.delimiter === "," && value?.skiprows === 0,
      { steps: ux.length, values: ux.map((x) => x.value), csv, maxError }
    );
  }
  return checks;
}

function cantileverMesh(nx = 16, ny = 2, nz = 2, L = 10, ly = 1, lz = 1) {
  const id = (i, j, k) => 1 + i + (nx + 1) * (j + (ny + 1) * k);
  const nodes = [];
  let s = "Begin Properties 0\nEnd Properties\nBegin Nodes\n";
  for (let k = 0; k <= nz; k++)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        nodes.push({ id: id(i, j, k), i, j, k });
        s += `${id(i, j, k)} ${(i * L) / nx} ${(j * ly) / ny} ${(k * lz) / nz}\n`;
      }
  s += "End Nodes\nBegin Elements Element3D8N\n";
  let e = 1;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = id(i, j, k), b = id(i + 1, j, k), c = id(i + 1, j + 1, k), d = id(i, j + 1, k);
        const e2 = id(i, j, k + 1), f = id(i + 1, j, k + 1), g = id(i + 1, j + 1, k + 1), h = id(i, j + 1, k + 1);
        s += `${e++} 0 ${a} ${b} ${c} ${d} ${e2} ${f} ${g} ${h}\n`;
      }
  s += "End Elements\n";
  s += "Begin SubModelPart Parts\nBegin SubModelPartNodes\n" + nodes.map((n) => n.id).join("\n") + "\nEnd SubModelPartNodes\n";
  s += "Begin SubModelPartElements\n" + Array.from({ length: e - 1 }, (_, i) => i + 1).join("\n") + "\nEnd SubModelPartElements\nEnd SubModelPart\n";
  s += "Begin SubModelPart Fixed\nBegin SubModelPartNodes\n" + nodes.filter((n) => n.i === 0).map((n) => n.id).join("\n") + "\nEnd SubModelPartNodes\nEnd SubModelPart\n";
  const tip = nodes.find((n) => n.i === nx && n.j === 0 && n.k === 0).id;
  return { mesh: s, tip };
}

async function verify89(run) {
  const { checks, add } = passChecks();
  const { mesh } = cantileverMesh();
  const s = baseStructuralState();
  Object.assign(s.values.problem, {
    solverType: "eigen_value",
    eigenCount: 3,
    eigenNormalizeEigenvectors: true,
    eigenSolver: "eigen_eigensystem",
  });
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
  ];
  s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: { DENSITY: 1, YOUNG_MODULUS: 2.0e11, POISSON_RATIO: 0.3 } }];
  const r = await run("89-cantilever-eigen", mesh, s);
  const eigDir = path.join(r.dir, "EigenResults");
  const files = fs.existsSync(eigDir)
    ? fs.readdirSync(eigDir).filter((f) => f.endsWith(".post.bin")).sort((a, b) => {
        const na = Number(a.match(/_(\d+)\.post\.bin$/)?.[1] ?? 0), nb = Number(b.match(/_(\d+)\.post\.bin$/)?.[1] ?? 0);
        return na - nb;
      })
    : [];
  if (files.length === 0) throw new Error(`eigen run wrote no EigenResults/*.post.bin\n${lastLog(r.dir)}`);
  const firstFile = path.join(eigDir, files[0]);
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const model = await parseMeshFile(firstFile);
  const { modalMassTable, lumpedNodalMasses } = out("parser/modalMass.js");
  const table = modalMassTable(
    model,
    model.fields.map((field, i) => ({ label: field.variable, frameIndex: i, field })),
    { density: 1 }
  );
  const rows = table.rows;
  const normsOk = rows.length === 3 && rows.every((row) => row.normalised && Math.abs((row.modalMassNorm ?? 0) - 1) <= 0.05);
  const bending = rows[0]?.fraction ? Math.max(...rows[0].fraction) : NaN;
  const lateral = rows[0]?.fraction ? rows[0].fraction[0] : NaN;
  add(
    "all three solver eigenvectors are mass-normalised (lumped φᵀMφ = 1)",
    normsOk,
    { modes: rows.length, modalMassNorm: rows.map((row) => row.modalMassNorm), totalMass: table.totalMass }
  );
  add(
    "the first bending mode carries ~61 % of the mass in its bending direction",
    Number.isFinite(bending) && Math.abs(bending - 0.6127) <= 0.03 && (lateral ?? 0) < 0.01,
    { fraction: rows[0]?.fraction, closedForm: 0.6127, eigenFiles: files.length }
  );
  // Exercise the public case_modes reader on the same solver-written post file.
  const { caseModes } = out("mcp/tools.js");
  const viaTool = await caseModes({ path: firstFile, density: 1 });
  const toolRow = viaTool.modes[0];
  add(
    "case_modes reads the solver-written eigen post file with the same normalisation and fraction",
    viaTool.modes.length === 1 && toolRow.normalised === true && Math.abs((toolRow.modalMassNorm ?? 0) - 1) <= 0.05 &&
      Math.abs(Math.max(...(toolRow.fraction ?? [0])) - 0.6127) <= 0.03,
    { modalMassNorm: toolRow.modalMassNorm, fraction: toolRow.fraction, totalMass: viaTool.totalMass }
  );
  return checks;
}

async function verify95(run) {
  const { checks, add } = passChecks();
  const F = 1000;
  // 1. Spring to ground: adding the parallel stiffness changes the node displacement exactly.
  const refState = steelState({ timeStep: 0.25, endTime: 1 });
  refState.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "pointLoad", smpPath: "Loaded", values: { modulus: F, direction: [0, 0, -1] } },
  ];
  const ref = await run("95-reference", TETRA_MESH, refState);
  const u0 = (await finalDisplacement(ref.dir, 4))[2];
  const kBody = F / Math.abs(u0);
  const kSpring = 5e10;
  const springState = steelState({ timeStep: 0.25, endTime: 1 });
  springState.assignments = [
    ...refState.assignments,
    { conditionId: "spring", smpPath: "Loaded", values: { stiffness: [0, 0, kSpring] } },
  ];
  const spring = await run("95-spring", TETRA_MESH, springState);
  const u1 = (await finalDisplacement(spring.dir, 4))[2];
  const expectedU1 = -F / (kBody + kSpring);
  const springErr = Math.abs(u1 - expectedU1) / Math.abs(expectedU1);
  const ground = await finalDisplacement(spring.dir, 5);
  const springPP = parseProject(spring.dir);
  const elementAssign = springPP.processes.list_other_processes?.find(
    (p) => p.process_name === "AssignVectorVariableToElementProcess" && p.Parameters?.variable_name === "NODAL_DISPLACEMENT_STIFFNESS"
  );
  add(
    "a spring to ground adds its stiffness exactly; the synthesized ground node is fixed",
    springErr < 1e-3 && ground.every((v) => Math.abs(v) < 1e-15) &&
      Math.abs((elementAssign?.Parameters?.value?.[2] ?? NaN) - kSpring) < 1e-6 &&
      springPP.solver_settings.rotation_dofs === true,
    { u0, u1, expectedU1, relativeError: springErr, groundNode: 5, groundDisplacement: ground, kBody }
  );

  // 2. Point mass: a dynamic solve with NODAL_MASS assigned to the element changes the response.
  const dynamicState = (mass) => {
    const s = steelState({ dynamic: true, timeStep: 1e-4, endTime: 5e-4 });
    s.assignments = [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
      { conditionId: "pointLoad", smpPath: "Loaded", values: { modulus: F, direction: [0, 0, -1] } },
      ...(mass ? [{ conditionId: "pointMass", smpPath: "Loaded", values: { mass } }] : []),
    ];
    s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: { DENSITY: 1e-9, YOUNG_MODULUS: 2.0e11, POISSON_RATIO: 0.3 } }];
    return s;
  };
  const noMass = await run("95-no-point-mass", TETRA_MESH, dynamicState(0));
  const withMass = await run("95-point-mass", TETRA_MESH, dynamicState(10));
  const uNoMass = (await finalDisplacement(noMass.dir, 4))[2];
  const uMass = (await finalDisplacement(withMass.dir, 4))[2];
  const massPP = parseProject(withMass.dir);
  const massAssign = massPP.processes.list_other_processes?.find(
    (p) => p.process_name === "AssignScalarVariableToElementsProcess" && p.Parameters?.variable_name === "NODAL_MASS"
  );
  add(
    "a point mass runs through the structural dynamic solve and changes the response via NODAL_MASS",
    Number.isFinite(uNoMass) && Number.isFinite(uMass) &&
      Math.abs(uMass - uNoMass) / Math.max(Math.abs(uNoMass), 1e-30) > 0.01 &&
      massAssign?.Parameters?.value === 10,
    { withoutMass: uNoMass, withMass: uMass, massProcess: massAssign?.Parameters?.value }
  );

  // 3. Rigid link across a gap: loading the isolated slave node equals loading its fixed-body master.
  const linkState = steelState({ timeStep: 0.25, endTime: 1 });
  linkState.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "pointLoad", smpPath: "Slave", values: { modulus: F, direction: [0, 0, -1] } },
    { conditionId: "rigidLink", smpPath: "Slave", values: { masterPart: "Master" } },
  ];
  const link = await run("95-rigid-link", TETRA_WITH_GAP_NODE, linkState);
  const linkMaster = await finalDisplacement(link.dir, 4);
  const linkSlave = await finalDisplacement(link.dir, 5);
  const refMaster = await finalDisplacement(ref.dir, 4);
  const linkErr = Math.abs(linkSlave[2] - refMaster[2]) / Math.abs(refMaster[2]);
  const masterErr = Math.abs(linkMaster[2] - refMaster[2]) / Math.abs(refMaster[2]);
  add(
    "a rigid link across a gap transfers the point load and ties the slave node to its master",
    Number.isFinite(linkSlave[2]) && linkErr < 1e-4 && masterErr < 1e-4,
    { masterDisplacement: linkMaster, slaveDisplacement: linkSlave, referenceMaster: refMaster, relativeError: linkErr }
  );
  return checks;
}

async function verify103(run) {
  const { checks, add } = passChecks();
  const { computeRayleigh } = out("problemtype/rayleighHelper.js");
  const { mesh, tip } = cantileverMesh();
  // First bending frequency of this 16x2x2 hexahedron cantilever (E=2e11, rho=7850, L=10).
  const f1 = 8.908;
  const targetZeta = 0.05;
  const coeffs = computeRayleigh({ zeta: targetZeta, f1, f2: 2 * f1 });
  if ("problem" in coeffs) throw new Error(`computeRayleigh refused the test inputs: ${coeffs.problem}`);
  const dt = 0.0025;
  const endTime = 0.6;
  const s = steelState({ dynamic: true, timeStep: dt, endTime });
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "initialVelocity", smpPath: "Parts", values: { value: [0, "sin(pi*x/20)", 0], constrained: false } },
  ];
  Object.assign(s.values.problem, { schemeType: "newmark", rayleighAlpha: coeffs.alpha, rayleighBeta: coeffs.beta });
  s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: { DENSITY: 7850, YOUNG_MODULUS: 2.0e11, POISSON_RATIO: 0.3 } }];
  s.output = { ...s.output, controlType: "step", interval: 2, nodalVariables: ["DISPLACEMENT"] };
  const r = await run("103-rayleigh-damping", mesh, s);
  const rows = await readDisplacementSeries(r.dir, tip, 1);
  const pp = parseProject(r.dir);
  const settings = pp.solver_settings;
  const values = rows.map((row) => row.value);
  const peaks = [];
  for (let i = 1; i < values.length - 1; i++) {
    if (values[i] > values[i - 1] && values[i] >= values[i + 1] && values[i] > 0) {
      // Parabolic refinement of the peak amplitude and time around the sample.
      const y0 = values[i - 1], y1 = values[i], y2 = values[i + 1];
      const denom = y0 - 2 * y1 + y2;
      const delta = denom !== 0 ? (0.5 * (y0 - y2)) / denom : 0;
      const amp = y1 - 0.25 * (y0 - y2) * delta;
      peaks.push({ t: (rows[i].step + delta) * dt, amp });
    }
  }
  // Regression of ln(amplitude) against time gives the exponential decay rate
  // -zeta*omega_n; use all peaks after the first quarter cycle to skip the
  // startup transient of the initial-velocity release.
  const use = peaks.filter((p) => p.t > 0.05);
  if (use.length >= 3) {
    const xs = use.map((p) => p.t);
    const ys = use.map((p) => Math.log(p.amp));
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let num = 0, den = 0;
    xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
    const slope = num / den;
    const measured = -slope / (2 * Math.PI * f1);
    const relErr = Math.abs(measured - targetZeta) / targetZeta;
    add(
      "a cantilever released from an initial velocity decays at the helper's damping ratio",
      relErr <= 0.05 && Math.abs(settings.rayleigh_alpha - coeffs.alpha) < 1e-12 && Math.abs(settings.rayleigh_beta - coeffs.beta) < 1e-15,
      {
        targetZeta,
        measuredZeta: measured,
        relativeError: relErr,
        alpha: coeffs.alpha,
        beta: coeffs.beta,
        peaks: use.map((p) => [Number(p.t.toFixed(4)), Number(p.amp.toExponential(4))]),
        steps: rows.length,
        seconds: r.seconds,
      }
    );
  } else {
    add("a cantilever released from an initial velocity decays at the helper's damping ratio", false, { peaks: peaks.length, samples: values.length });
  }
  return checks;
}

async function main() {
  let opts;
  try {
    opts = args(process.argv.slice(2));
  } catch (e) {
    console.error(String(e.message));
    console.error(usage());
    process.exitCode = 2;
    return;
  }
  if (opts.help) {
    console.log(usage());
    return;
  }
  if (opts.list) {
    for (const it of ITEMS) console.log(`${it.id}\t${it.describe}`);
    return;
  }
  const wanted = opts.items ? String(opts.items).split(",").map((x) => x.trim()).filter(Boolean) : ITEMS.map((it) => it.id);
  const unknown = wanted.filter((id) => !ITEMS.some((it) => it.id === id));
  if (unknown.length > 0) {
    console.error(`unknown items: ${unknown.join(", ")}`);
    process.exitCode = 2;
    return;
  }
  const root = opts.outDir ? path.resolve(opts.outDir) : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-structural-"));
  fs.mkdirSync(root, { recursive: true });
  const python = opts.python || "python3";
  const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
  const { computeKratosEnv } = out("problemtype/kratosEnv.js");
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: opts.install ?? "", extraEnv: {}, base: {} });
  let probe = { missing: [], unavailable: undefined };
  try {
    probe = await probeKratosApplications({ python, envDelta, applications: ["StructuralMechanicsApplication", "LinearSolversApplication"], cwd: root, timeoutMs: 60000 });
  } catch (e) {
    probe = { missing: [], unavailable: String(e.message ?? e) };
  }
  if (probe.missing.includes("KratosMultiphysics") || probe.unavailable || probe.missing.includes("StructuralMechanicsApplication") || probe.missing.includes("LinearSolversApplication")) {
    console.log(JSON.stringify({ status: "environment-error", python, probe }, null, 2));
    console.error(
      probe.unavailable
        ? `cannot probe Kratos (${probe.unavailable}); pass --python/--install for a Python with KratosMultiphysics and StructuralMechanicsApplication.`
        : `Kratos installation lacks ${probe.missing.join(", ")}; pass --python/--install with those applications.`
    );
    process.exitCode = 2;
    return;
  }
  const runners = { "56": verify56, "89": verify89, "95": verify95, "103": verify103 };
  const run = makeRunner({ ...opts, python }, root);
  const results = [];
  for (const id of wanted) {
    try {
      const checks = await runners[id](run);
      const passed = checks.every((c) => c.pass);
      results.push({ item: id, status: passed ? "pass" : "fail", checks });
      console.log(`${id}: ${passed ? "PASS" : "FAIL"} (${checks.filter((c) => c.pass).length}/${checks.length} checks)`);
    } catch (e) {
      results.push({ item: id, status: "fail", error: e instanceof Error ? e.message : String(e), checks: [] });
      console.log(`${id}: FAIL — ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
    }
  }
  writeFile(path.join(root, "verify-structural.json"), JSON.stringify({ python, install: opts.install, probe, results }, null, 2) + "\n");
  console.log(`report: ${path.join(root, "verify-structural.json")}`);
  process.exitCode = results.some((r) => r.status === "fail") ? 1 : 0;
}

await main();
