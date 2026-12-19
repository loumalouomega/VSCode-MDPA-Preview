#!/usr/bin/env node
// Verification harness for the structural roadmap items whose code shipped
// without a real solve (former roadmap items 56, 89, 92, 95, 96, 98, 99, 103,
// 107 and 110):
//
//   56  Time-dependent values: a point load ramped linearly from 0 to P
//       produces a tip displacement history linear in time through a real
//       static solve, and a displacement driven by a generated CSV time table
//       runs through Kratos' csv_table reader.
//   89  Effective modal mass: a mass-normalised cantilever eigen solve has
//       φᵀMφ = 1 under the lumped masses modalMass.ts computes, and its first
//       bending mode carries ~61 % of the mass in the bending direction.
//   92  From-field boundary values: the PRESSURE field of a real fluid solve
//       on the cylinder tutorial mesh, mapped onto a structural surface
//       pressure, reproduces the fluid resultant force on the interface; a
//       source leaving the part uncovered is refused with its count.
//   95  Discrete conditions: a spring to the synthesized ground node adds its
//       stiffness exactly (the ground node's DISPLACEMENT fixed-flag route),
//       a point mass changes a dynamic response through its NODAL_MASS
//       assignment, and a rigid link transfers a point load across a gap.
//   96  Laminate: a symmetric [0/90]s flat plate under uniform edge load
//       matches classical lamination theory's mid-plane strain, and a ply
//       loaded to its supplied strength reads failure index 1.
//   98  Centrifugal load: a rotating annulus's radial stress at the bore
//       matches the closed-form rotating-disc stress within the mesh error.
//   99  Cyclic symmetry: a 45° (1/8) sector of a pressurised ring matches the
//       full ring's hoop stress and the Lamé closed form within mesh error.
//   103 Rayleigh damping: a cantilever released by an initial velocity decays
//       at the damping ratio the computeRayleigh helper was given, fitted from
//       the solver's tip-displacement peaks.
//   107 Stress error: zero to round-off on a constant-stress patch; a
//       two-material bar shows no interface spike; the plate-with-hole quarter
//       model falls monotonically over three refinements with the largest
//       contribution at the hole.
//   110 Shake table: on the cantilever with 2 % damping, the harmonic sweep
//       peaks at the first eigenfrequency within one sweep step with
//       amplification 1/(2ζ) = 25, and the lowest frequency approaches the
//       static deflection under the same acceleration.
//
// Usage:
//   node scripts/verify-structural/run.mjs [--python /usr/bin/python3]
//       [--install ~/src/Kratos/bin/Release] [--timeout 180]
//       [--out /tmp/verify-structural] [--item 56,89,92,95,96,98,99,103,107,110]
//       [--list]
//
// Environment: KRATOS_PYTHON and KRATOS_INSTALL override the flags.
// Requires KratosMultiphysics with StructuralMechanicsApplication and
// LinearSolversApplication, plus FluidDynamicsApplication for item 92.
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
  { id: "92", describe: "mapped fluid pressure reproduces its resultant force; uncovered source refused" },
  { id: "95", describe: "spring-to-ground, point-mass and rigid-link conditions through a structural solve" },
  { id: "96", describe: "laminate [0/90]s plate matches CLT strain and a ply at strength reads failure index 1" },
  { id: "98", describe: "rotating annulus bore stress matches the closed-form rotating disc" },
  { id: "99", describe: "45-degree cyclic sector matches the full ring hoop stress and Lamé solution" },
  { id: "103", describe: "Rayleigh damping decay of a released cantilever through a structural dynamic solve" },
  { id: "107", describe: "stress-error patch, interface and plate-with-hole refinements through structural solves" },
  { id: "110", describe: "2% damped cantilever shake-table sweep peak, amplification and static limit" },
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
  return `verify-structural: run the generated structural cases for items ${ITEMS.map((it) => it.id).join(", ")} through caseRun.
Flags: --python PATH --install DIR [--timeout SECONDS] [--out DIR] [--item ${ITEMS.map((it) => it.id).join(",")}] --list`;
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

function vtkSteps(caseDir, subdir = "vtk_output") {
  const dir = path.join(caseDir, subdir);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /\.(vtk|vtu)$/i.test(f))
    .map((f) => ({ file: f, step: Number(f.match(/_(\d+)\.(?:vtk|vtu)$/i)?.[1] ?? 0) }))
    .sort((a, b) => a.step - b.step);
}

/** The vtk_output folder of a run (the modal harmonic sweep writes vtk_output_harmonic). */
function vtkSubdir(caseDir) {
  if (vtkSteps(caseDir, "vtk_output").length > 0) return "vtk_output";
  for (const name of fs.readdirSync(caseDir)) {
    if (name.startsWith("vtk_output_") && fs.statSync(path.join(caseDir, name)).isDirectory() && vtkSteps(caseDir, name).length > 0) return name;
  }
  return "vtk_output";
}

async function lastVtkModel(caseDir, subdir) {
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const folder = subdir ?? vtkSubdir(caseDir);
  const steps = vtkSteps(caseDir, folder);
  if (steps.length === 0) throw new Error(`the run wrote no VTK frames in ${folder}`);
  const last = steps[steps.length - 1];
  return { model: await parseMeshFile(path.join(caseDir, folder, last.file)), file: path.join(caseDir, folder, last.file), folder };
}

function nodalField(model, variable) {
  return model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
}

function nodalValue(model, variable, nodeId, component = 0) {
  const field = nodalField(model, variable);
  if (!field) throw new Error(`result carries no Nodal ${variable} field; fields=${model.fields.map((f) => `${f.kind}:${f.variable}`).join(", ")}`);
  const i = [...field.ids].indexOf(nodeId);
  if (i < 0) throw new Error(`result has no node ${nodeId} in ${variable}`);
  return field.values[i * field.components + component];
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
      problemtype: opts.problemtype ?? "structural",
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

/** Shift only the Begin Nodes coordinates of an MDPA (used by item 92's refusal check). */
function shiftedMeshText(text, dx, dy) {
  const lines = text.split(/\r?\n/);
  let inNodes = false;
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^Begin\s+Nodes\b/.test(t)) {
      inNodes = true;
      out.push(line);
      continue;
    }
    if (/^End\s+Nodes\b/.test(t)) {
      inNodes = false;
      out.push(line);
      continue;
    }
    if (inNodes && t && !t.startsWith("//")) {
      const m = /^(\d+)\s+(\S+)\s+(\S+)\s+(\S+)$/.exec(t);
      if (m) {
        out.push(`  ${m[1]} ${Number(m[2]) + dx} ${Number(m[3]) + dy} ${m[4]}`);
        continue;
      }
    }
    out.push(line);
  }
  return out.join("\n");
}

/**
 * Plane-stress element stress sampled at each quad centroid from a VTK result's
 * Nodal DISPLACEMENT field. Returns the per-element hoop/radial components in
 * polar coordinates about the origin, plus the centroid (used by items 98/99).
 */
function planeStressQuadRows(model, E, nu) {
  const disp = nodalField(model, "DISPLACEMENT");
  if (!disp) throw new Error("result carries no Nodal DISPLACEMENT field");
  const dRow = new Map();
  for (let i = 0; i < disp.ids.length; i++) dRow.set(disp.ids[i], i);
  const coord = new Map();
  for (let i = 0; i < model.nodeCount; i++) {
    coord.set(model.nodeIds[i], [model.coords[i * 3], model.coords[i * 3 + 1]]);
  }
  const blk = model.blocks.find((b) => b.kind === "Elements");
  if (!blk) throw new Error("result has no Elements block");
  const rows = [];
  for (let e = 0; e < blk.count; e++) {
    const nids = [0, 1, 2, 3].map((k) => blk.connectivity[e * 4 + k]);
    const pts = nids.map((id) => coord.get(id));
    if (pts.some((p) => !p)) throw new Error(`element ${blk.entityIds[e]} references a missing node`);
    const cx = pts.reduce((a, p) => a + p[0], 0) / 4;
    const cy = pts.reduce((a, p) => a + p[1], 0) / 4;
    const r = Math.hypot(cx, cy);
    const th = Math.atan2(cy, cx);
    const dNdxi = [-0.25, 0.25, 0.25, -0.25];
    const dNdeta = [-0.25, -0.25, 0.25, 0.25];
    let j11 = 0, j12 = 0, j21 = 0, j22 = 0;
    const U = [], V = [];
    for (let k = 0; k < 4; k++) {
      j11 += dNdxi[k] * pts[k][0];
      j12 += dNdxi[k] * pts[k][1];
      j21 += dNdeta[k] * pts[k][0];
      j22 += dNdeta[k] * pts[k][1];
      const row = dRow.get(nids[k]);
      if (row === undefined) throw new Error(`node ${nids[k]} has no DISPLACEMENT value`);
      U.push(disp.values[row * disp.components]);
      V.push(disp.values[row * disp.components + 1]);
    }
    const det = j11 * j22 - j12 * j21;
    const inv = 1 / det;
    let exx = 0, eyy = 0, gxy = 0;
    for (let k = 0; k < 4; k++) {
      const dNdx = (j22 * dNdxi[k] - j12 * dNdeta[k]) * inv;
      const dNdy = (-j21 * dNdxi[k] + j11 * dNdeta[k]) * inv;
      exx += dNdx * U[k];
      eyy += dNdy * V[k];
      gxy += dNdy * U[k] + dNdx * V[k];
    }
    const sxx = E / (1 - nu * nu) * (exx + nu * eyy);
    const syy = E / (1 - nu * nu) * (eyy + nu * exx);
    const sxy = E / (2 * (1 + nu)) * gxy;
    const c = Math.cos(th), sn = Math.sin(th);
    const hoop = sxx * sn * sn + syy * c * c - 2 * sxy * sn * c;
    const radial = sxx * c * c + syy * sn * sn + 2 * sxy * sn * c;
    rows.push({ e, r, th, cx, cy, hoop, radial, exx, eyy, gxy });
  }
  return rows;
}

async function verify92(run, ctx) {
  const { checks, add } = passChecks();
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const { caseGenerate } = out("mcp/tools.js");
  const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const { defaultCaseState } = out("problemtype/api.js");
  const MESH = fs.readFileSync(path.join(ROOT, "example", "MDPA", "cylinder_Fluid.mdpa"), "utf8");
  const runFluid = ctx.makeRun("fluid");

  // A real fluid solve on the cylinder tutorial mesh, writing PRESSURE.
  const fstate = defaultCaseState(out("problemtype/builtins/fluid.js").fluid.decl);
  Object.assign(fstate.values.problem, {
    strategy: "monolithic",
    elementType: "qsvms",
    timeScheme: "bossak",
    timeStepMode: "fixed",
    timeStep: 0.1,
    startTime: 0,
    endTime: 0.3,
  });
  fstate.assignments = [
    { conditionId: "parts", smpPath: "Parts_Fluid", values: {} },
    { conditionId: "inlet", smpPath: "AutomaticInlet2D_Fluid_Left_Wall", values: { modulus: 0.1, direction: "x" } },
    { conditionId: "outlet", smpPath: "Outlet2D_Fluid_Right_Wall", values: { value: 0, hydrostatic: false } },
    { conditionId: "slip", smpPath: "Slip2D", values: {} },
    { conditionId: "noSlip", smpPath: "NoSlip2D_Fluid_Interface", values: {} },
  ];
  fstate.materials = [{ smpPath: "Parts_Fluid", lawId: "newtonian_2d", values: { DENSITY: 1000, DYNAMIC_VISCOSITY: 0.6 } }];
  fstate.output = { ...fstate.output, controlType: "step", interval: 1, nodalVariables: ["VELOCITY", "PRESSURE"] };
  const fluidRun = await runFluid("92-fluid", MESH, fstate);
  const fluidFolder = vtkSubdir(fluidRun.dir);
  const fluidSteps = vtkSteps(fluidRun.dir, fluidFolder);
  if (fluidSteps.length === 0) throw new Error("the fluid run wrote no vtk_output frames");
  const fluidVtkFile = path.join(fluidRun.dir, fluidFolder, fluidSteps[fluidSteps.length - 1].file);
  const fluidVtk = await parseMeshFile(fluidVtkFile);

  const source = parseMdpa(MESH);
  const nodeCoord = new Map();
  for (let i = 0; i < source.nodeCount; i++) nodeCoord.set(source.nodeIds[i], [source.coords[i * 3], source.coords[i * 3 + 1]]);
  const condBlock = source.blocks.find((b) => b.kind === "Conditions");
  if (!condBlock) throw new Error("cylinder_Fluid.mdpa carries no Conditions block");
  const condStride = condBlock.stride ?? Math.round(condBlock.connectivity.length / condBlock.count);
  const condById = new Map();
  for (let i = 0; i < condBlock.count; i++) {
    condById.set(condBlock.entityIds[i], Array.from({ length: condStride }, (_, k) => condBlock.connectivity[i * condStride + k]));
  }
  const interfacePart = source.subModelParts.find((p) => p.name === "NoSlip2D_Fluid_Interface");
  if (!interfacePart) throw new Error("cylinder_Fluid.mdpa has no NoSlip2D_Fluid_Interface part");
  const pressure = nodalField(fluidVtk, "PRESSURE");
  if (!pressure) throw new Error("fluid result carries no Nodal PRESSURE field");
  const pById = new Map();
  for (let i = 0; i < pressure.ids.length; i++) pById.set(pressure.ids[i], pressure.values[i * pressure.components]);
  const interfaceIds = Array.from(interfacePart.nodeIds);
  const interfaceCoords = interfaceIds.map((id) => nodeCoord.get(id));
  const center = [
    interfaceCoords.reduce((a, p) => a + p[0], 0) / interfaceCoords.length,
    interfaceCoords.reduce((a, p) => a + p[1], 0) / interfaceCoords.length,
  ];
  let fx = 0, fy = 0, perimeter = 0, pAbsMean = 0;
  for (const cid of interfacePart.conditionIds) {
    const conn = condById.get(cid);
    if (!conn || conn.length < 2) continue;
    const A = nodeCoord.get(conn[0]), B = nodeCoord.get(conn[1]);
    const p0 = pById.get(conn[0]), p1 = pById.get(conn[1]);
    if (!A || !B || p0 === undefined || p1 === undefined) throw new Error(`interface condition ${cid} lacks node/pressure data`);
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const len = Math.hypot(dx, dy);
    let nx = dy / len, ny = -dx / len;
    const mx = 0.5 * (A[0] + B[0]), my = 0.5 * (A[1] + B[1]);
    if ((center[0] - mx) * nx + (center[1] - my) * ny < 0) { nx = -nx; ny = -ny; }
    const pAvg = 0.5 * (p0 + p1);
    fx += pAvg * len * nx;
    fy += pAvg * len * ny;
    perimeter += len;
    pAbsMean += Math.abs(pAvg) * len;
  }

  // Structural case mapping the fluid result's PRESSURE onto surface pressure.
  const sstate = baseStructuralState();
  Object.assign(sstate.values.problem, { solverType: "static", elementBase: "SmallDisplacementElement" });
  sstate.assignments = [
    { conditionId: "parts", smpPath: "Parts_Fluid", values: {} },
    { conditionId: "displacement", smpPath: "AutomaticInlet2D_Fluid_Left_Wall", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "displacement", smpPath: "Outlet2D_Fluid_Right_Wall", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "displacement", smpPath: "Slip2D", values: { value: [0, 0, 0], constrained: true } },
    {
      conditionId: "surfacePressure",
      smpPath: "NoSlip2D_Fluid_Interface",
      values: { value: { fieldSource: { file: fluidVtkFile, field: "PRESSURE", match: "same" } } },
    },
  ];
  sstate.materials = [
    { smpPath: "Parts_Fluid", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 } },
  ];
  sstate.output = { ...sstate.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT", "REACTION"] };
  const srun = await run("92-field-pressure", MESH, sstate);
  const { model: svtk } = await lastVtkModel(srun.dir);
  const reaction = nodalField(svtk, "REACTION");
  if (!reaction) throw new Error("structural result carries no Nodal REACTION field");
  const rRow = new Map();
  for (let i = 0; i < reaction.ids.length; i++) {
    rRow.set(reaction.ids[i], [reaction.values[i * reaction.components], reaction.values[i * reaction.components + 1]]);
  }
  const fixedNames = ["AutomaticInlet2D_Fluid_Left_Wall", "Outlet2D_Fluid_Right_Wall", "Slip2D"];
  const fixedNodes = new Set();
  for (const name of fixedNames) {
    const part = source.subModelParts.find((p) => p.name === name);
    if (!part) throw new Error(`cylinder_Fluid.mdpa has no ${name} part`);
    for (const id of part.nodeIds) fixedNodes.add(id);
  }
  let rx = 0, ry = 0;
  for (const id of fixedNodes) {
    const r = rRow.get(id) ?? [0, 0];
    rx += r[0];
    ry += r[1];
  }
  const pp = parseProject(srun.dir);
  const prep = JSON.parse(fs.readFileSync(path.join(srun.dir, "kkss-preparation-v1.json"), "utf8"));
  const inputName = pp.solver_settings?.model_import_settings?.input_filename ?? "case";
  const solverMesh = path.join(srun.dir, inputName.endsWith(".mdpa") ? inputName : `${inputName}.mdpa`);
  const solverMeshText = fs.existsSync(solverMesh) ? fs.readFileSync(solverMesh, "utf8") : "";
  const caseModel = solverMeshText ? parseMdpa(solverMeshText) : undefined;
  const sampledPressure = caseModel ? nodalField(caseModel, "POSITIVE_FACE_PRESSURE") : undefined;
  const sourceStat = Array.isArray(prep.fieldSources) ? prep.fieldSources[0] : undefined;
  const coverageOk = sourceStat && sourceStat.covered === interfaceIds.length && sourceStat.total === interfaceIds.length;
  const relErr = Math.abs(rx - fx) + Math.abs(ry - fy) === 0 ? 0 : Math.hypot(rx - fx, ry - fy) / Math.hypot(fx, fy);
  const mappingOk =
    relErr < 1e-4 &&
    coverageOk &&
    Array.isArray(pp.processes?.loads_process_list) &&
    pp.processes.loads_process_list.length === 0 &&
    !!sampledPressure &&
    sampledPressure.ids.length > 0;
  add(
    "a fluid pressure field mapped from the cylinder tutorial reproduces its resultant force on the structural interface",
    mappingOk,
    {
      interfaceNodes: interfaceIds.length,
      covered: sourceStat?.covered,
      total: sourceStat?.total,
      fluidResultant: [fx, fy],
      structuralReaction: [rx, ry],
      relativeError: relErr,
      loadsProcesses: pp.processes?.loads_process_list?.length,
      sampledNodalData: !!sampledPressure,
      meanAbsPressure: pAbsMean / perimeter,
      perimeter,
    }
  );

  let refusal = "";
  try {
    const dir = path.join(ctx.root, "92-uncovered-refusal");
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const meshPath = path.join(dir, "case.mdpa");
    writeFile(meshPath, shiftedMeshText(MESH, 100, 100));
    const bad = baseStructuralState();
    Object.assign(bad.values.problem, { solverType: "static" });
    bad.assignments = [
      { conditionId: "parts", smpPath: "Parts_Fluid", values: {} },
      { conditionId: "displacement", smpPath: "AutomaticInlet2D_Fluid_Left_Wall", values: { value: [0, 0, 0], constrained: true } },
      { conditionId: "displacement", smpPath: "Outlet2D_Fluid_Right_Wall", values: { value: [0, 0, 0], constrained: true } },
      { conditionId: "displacement", smpPath: "Slip2D", values: { value: [0, 0, 0], constrained: true } },
      {
        conditionId: "surfacePressure",
        smpPath: "NoSlip2D_Fluid_Interface",
        values: { value: { fieldSource: { file: fluidVtkFile, field: "PRESSURE", match: "spatial", maxUnmatchedFraction: 0.05 } } },
      },
    ];
    bad.materials = [
      { smpPath: "Parts_Fluid", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 } },
    ];
    writeFile(caseFilePath(meshPath), serializeCase(bad));
    await caseGenerate({ meshPath, problemtype: "structural" });
  } catch (e) {
    refusal = e instanceof Error ? e.message : String(e);
  }
  const count = /leaves (\d+)\/(\d+) nodes uncovered/.exec(refusal);
  const refusalOk = !!count && Number(count[1]) === interfaceIds.length && Number(count[2]) === interfaceIds.length && /100\.0% exceeds/.test(refusal);
  add(
    "a non-covering source is refused with the uncovered count",
    refusalOk,
    { uncovered: count ? Number(count[1]) : undefined, total: count ? Number(count[2]) : undefined, message: refusal.slice(0, 320) }
  );
  return checks;
}

async function verify96(run) {
  const { checks, add } = passChecks();
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { plyFailureModel } = out("parser/plyFailure.js");
  const nx = 4, ny = 4, L = 1, H = 1, h = H / ny;
  const id = (i, j) => 1 + i + (nx + 1) * j;
  const nodes = [];
  let mesh = "Begin Properties 0\nEnd Properties\nBegin Nodes\n";
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      nodes.push({ id: id(i, j), i, j });
      mesh += `${id(i, j)} ${(i * L) / nx} ${(j * H) / ny} 0\n`;
    }
  }
  mesh += "End Nodes\nBegin Elements Element3D4N\n";
  let e = 1;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
      mesh += `${e++} 0 ${a} ${b} ${c} ${d}\n`;
    }
  }
  mesh += "End Elements\n";
  const part = (name, pred, els = null) => {
    mesh += `Begin SubModelPart ${name}\nBegin SubModelPartNodes\n${nodes.filter(pred).map((n) => n.id).join("\n")}\nEnd SubModelPartNodes\n`;
    if (els) mesh += "Begin SubModelPartElements\n" + els.join("\n") + "\nEnd SubModelPartElements\n";
    mesh += "End SubModelPart\n";
  };
  const allEls = Array.from({ length: e - 1 }, (_, i) => i + 1);
  part("Parts", () => true, allEls);
  part("X0", (n) => n.i === 0);
  part("Y0", (n) => n.j === 0);
  part("LoadedEnds", (n) => n.i === nx && (n.j === 0 || n.j === ny));
  part("LoadedMid", (n) => n.i === nx && n.j > 0 && n.j < ny);
  part("One", (n) => n.i === 0 && n.j === 0);

  const plies = [
    [0.001, 0, 135e9, 10e9, 0.3, 5e9],
    [0.001, 90, 135e9, 10e9, 0.3, 5e9],
    [0.001, 90, 135e9, 10e9, 0.3, 5e9],
    [0.001, 0, 135e9, 10e9, 0.3, 5e9],
  ];
  const PLIES = plies.map((p) => p.join(",")).join("; ");
  const qBar = plies.map(([t, ang, E1, E2, nu12, G12]) => {
    const nu21 = (nu12 * E2) / E1;
    const f = 1 - nu12 * nu21;
    const q11 = E1 / f, q22 = E2 / f, q12 = (nu12 * E2) / f, q66 = G12;
    const th = (ang * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
    return {
      t,
      q11b: q11 * c ** 4 + 2 * (q12 + 2 * q66) * s * s * c * c + q22 * s ** 4,
      q22b: q11 * s ** 4 + 2 * (q12 + 2 * q66) * s * s * c * c + q22 * c ** 4,
      q12b: (q11 + q22 - 4 * q66) * s * s * c * c + q12 * (s ** 4 + c ** 4),
      // q16b/q26b cancel between +0 and +90 plies in a symmetric cross-ply layup.
    };
  });
  const A11 = qBar.reduce((a, p) => a + p.t * p.q11b, 0);
  const A22 = qBar.reduce((a, p) => a + p.t * p.q22b, 0);
  const A12 = qBar.reduce((a, p) => a + p.t * p.q12b, 0);
  const detA = A11 * A22 - A12 * A12;
  const epsXFor = (q) => (A22 * q) / detA;
  const epsYFor = (q) => (-A12 * q) / detA;

  function plateState(q) {
    const s = baseStructuralState();
    Object.assign(s.values.problem, { solverType: "static", elementBase: "ShellThickElementCorotational" });
    s.assignments = [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "displacement", smpPath: "Parts", values: { value: [0, 0, 0], constrained: [false, false, true] } },
      { conditionId: "displacement", smpPath: "One", values: { value: [0, 0, 0], constrained: [false, false, false] } },
      { conditionId: "displacement", smpPath: "X0", values: { value: [0, 0, 0], constrained: [true, false, false] } },
      { conditionId: "displacement", smpPath: "Y0", values: { value: [0, 0, 0], constrained: [false, true, false] } },
      { conditionId: "pointLoad", smpPath: "LoadedEnds", values: { modulus: (q * h) / 2, direction: [1, 0, 0] } },
      { conditionId: "pointLoad", smpPath: "LoadedMid", values: { modulus: q * h, direction: [1, 0, 0] } },
    ];
    s.materials = [{ smpPath: "Parts", lawId: "laminate", values: { DENSITY: 1600, plies: PLIES } }];
    s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
    return s;
  }

  const q = 100000;
  const runClt = await run("96-clt", mesh, plateState(q));
  const cltVtk = (await lastVtkModel(runClt.dir)).model;
  // Node ids above: (nx,0)=5 and (0,ny)=21 for a 4x4 plate.
  const uxCorner = nodalValue(cltVtk, "DISPLACEMENT", id(nx, 0), 0);
  const uyCorner = nodalValue(cltVtk, "DISPLACEMENT", id(0, ny), 1);
  const epsXClt = epsXFor(q), epsYClt = epsYFor(q);
  const relX = Math.abs(uxCorner / L - epsXClt) / Math.abs(epsXClt);
  const relY = Math.abs(uyCorner / H - epsYClt) / Math.abs(epsYClt);
  const pp = parseProject(runClt.dir);
  const vtkParams = pp.output_processes?.vtk_output?.[0]?.Parameters ?? {};
  const extrap = vtkParams.gauss_point_variables_extrapolated_to_nodes ?? [];
  add(
    "a flat z=0 [0/90]s laminate plate matches CLT mid-plane strain within the mesh error",
    relX < 1e-4 && relY < 1e-4 && pp.solver_settings?.domain_size === 3 && !extrap.includes("VON_MISES_STRESS"),
    {
      epsXMeasured: uxCorner / L,
      epsXClt: epsXClt,
      relativeErrorX: relX,
      epsYMeasured: uyCorner / H,
      epsYClt: epsYClt,
      relativeErrorY: relY,
      domainSize: pp.solver_settings?.domain_size,
      extrapolated: extrap,
    }
  );

  const E1 = 135e9, E2 = 10e9, nu12 = 0.3, G12 = 5e9;
  const nu21 = (nu12 * E2) / E1;
  const Q11 = E1 / (1 - nu12 * nu21);
  const Q22 = E2 / (1 - nu12 * nu21);
  const Q12 = (nu12 * E2) / (1 - nu12 * nu21);
  const Q66 = G12;
  const targetXt = 750e6;
  const sig1Unit = Q11 * epsXFor(1) + Q12 * epsYFor(1); // stress per unit N/m
  const qTarget = targetXt / sig1Unit;
  const runFail = await run("96-ply-strength", mesh, plateState(qTarget));
  const failVtk = (await lastVtkModel(runFail.dir)).model;
  const uxFail = nodalValue(failVtk, "DISPLACEMENT", id(nx, 0), 0);
  const uyFail = nodalValue(failVtk, "DISPLACEMENT", id(0, ny), 1);
  const uyAtX = nodalValue(failVtk, "DISPLACEMENT", id(nx, 0), 1);
  const uxAtY = nodalValue(failVtk, "DISPLACEMENT", id(0, ny), 0);
  const epsX = uxFail / L;
  const epsY = uyFail / H;
  const gammaXY = uyAtX / L + uxAtY / H;
  const sxx = Q11 * epsX + Q12 * epsY;
  const syy = Q12 * epsX + Q22 * epsY;
  const sxy = Q66 * gammaXY;
  const srcModel = parseMdpa(mesh);
  const stressValues = new Float64Array(srcModel.nodeCount * 9);
  for (let i = 0; i < srcModel.nodeCount; i++) {
    stressValues.set([sxx, sxy, 0, sxy, syy, 0, 0, 0, 0], i * 9);
  }
  const stressModel = {
    ...srcModel,
    fields: [
      ...srcModel.fields.filter((f) => !(f.kind === "Nodal" && f.variable === "CAUCHY_STRESS_TENSOR")),
      {
        kind: "Nodal",
        variable: "CAUCHY_STRESS_TENSOR",
        components: 9,
        ids: Int32Array.from(srcModel.nodeIds),
        values: stressValues,
      },
    ],
  };
  const strengths = [{ Xt: targetXt, Xc: 1200e6, Yt: 50e6, Yc: 200e6, S: 70e6 }];
  const fr = plyFailureModel(stressModel, {
    variable: "CAUCHY_STRESS_TENSOR",
    kind: "Nodal",
    layout: "full3x3",
    angles: [0],
    strengths,
  });
  if ("problem" in fr) throw new Error(`plyFailureModel refused the solver stress: ${fr.problem}`);
  const maxIndex = fr.model.fields.find((f) => f.variable === "PLY_MAX_1")?.values[0];
  const tsaiWu = fr.model.fields.find((f) => f.variable === "PLY_TSAIWU_1")?.values[0];
  const reserve = fr.model.fields.find((f) => f.variable === "PLY_RESERVE_1")?.values[0];
  add(
    "a laminate ply loaded to its supplied strength reads failure index 1",
    Number.isFinite(maxIndex) && Math.abs(maxIndex - 1) <= 5e-4 && Number.isFinite(tsaiWu) && Number.isFinite(reserve),
    {
      targetStrength: targetXt,
      loadPerWidth: qTarget,
      plyStress: [sxx, syy, sxy],
      maxStressIndex: maxIndex,
      tsaiWuIndex: tsaiWu,
      reserveFactor: reserve,
    }
  );
  return checks;
}

async function verify98(run) {
  const { checks, add } = passChecks();
  const a = 1, b = 2, nTheta = 32, nR = 8;
  const id = (i, j) => 1 + i + (nR + 1) * j;
  const nodes = [];
  let mesh = "Begin Properties 0\nEnd Properties\nBegin Nodes\n";
  for (let j = 0; j < nTheta; j++) {
    const th = (2 * Math.PI * j) / nTheta;
    for (let i = 0; i <= nR; i++) {
      const r = a + ((b - a) * i) / nR;
      nodes.push({ id: id(i, j), i, j });
      mesh += `${id(i, j)} ${r * Math.cos(th)} ${r * Math.sin(th)} 0\n`;
    }
  }
  mesh += "End Nodes\nBegin Elements Element2D4N\n";
  let e = 1;
  for (let j = 0; j < nTheta; j++) {
    const jp = (j + 1) % nTheta;
    for (let i = 0; i < nR; i++) {
      mesh += `${e++} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, jp)} ${id(i, jp)}\n`;
    }
  }
  mesh += "End Elements\n";
  const part = (name, pred, els = null) => {
    mesh += `Begin SubModelPart ${name}\nBegin SubModelPartNodes\n${nodes.filter(pred).map((n) => n.id).join("\n")}\nEnd SubModelPartNodes\n`;
    if (els) mesh += "Begin SubModelPartElements\n" + els.join("\n") + "\nEnd SubModelPartElements\n";
    mesh += "End SubModelPart\n";
  };
  part("Parts", () => true, Array.from({ length: e - 1 }, (_, i) => i + 1));
  part("XAxis", (n) => n.j === 0 || n.j === nTheta / 2);
  part("YAxis", (n) => n.j === nTheta / 4 || n.j === (3 * nTheta) / 4);

  const E = 2.1e11, nu = 0.3, rho = 7850, omega = 10;
  const s = baseStructuralState();
  Object.assign(s.values.problem, { solverType: "static", elementBase: "SmallDisplacementElement" });
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "centrifugal", smpPath: "Parts", values: { axis: "z", omega } },
    { conditionId: "displacement", smpPath: "XAxis", values: { value: [0, 0, 0], constrained: [false, true, false] } },
    { conditionId: "displacement", smpPath: "YAxis", values: { value: [0, 0, 0], constrained: [true, false, false] } },
  ];
  s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_plane_stress", values: { DENSITY: rho, YOUNG_MODULUS: E, POISSON_RATIO: nu, THICKNESS: 1 } }];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
  const r = await run("98-rotating-disc", mesh, s);
  const vtk = (await lastVtkModel(r.dir)).model;
  const rows = planeStressQuadRows(vtk, E, nu);
  const C = (rho * omega * omega * (3 + nu)) / 8;
  const lam = (r0) => ({
    radial: C * (b * b + a * a - (a * a * b * b) / (r0 * r0) - r0 * r0),
    hoop: C * (b * b + a * a + (a * a * b * b) / (r0 * r0) - ((1 + 3 * nu) / (3 + nu)) * r0 * r0),
  });
  const layers = [];
  for (let i = 0; i < nR; i++) {
    const rlo = a + ((b - a) * i) / nR, rhi = a + ((b - a) * (i + 1)) / nR;
    const mid = (rlo + rhi) / 2;
    const arr = rows.filter((x) => x.r >= rlo && x.r <= rhi);
    if (arr.length === 0) throw new Error(`no elements in radial layer ${i}`);
    const avg = (key) => arr.reduce((z, x) => z + x[key], 0) / arr.length;
    const radial = avg("radial"), hoop = avg("hoop");
    const analytic = lam(mid);
    layers.push({
      rMid: mid,
      radial,
      radialClosedForm: analytic.radial,
      radialRelativeError: Math.abs(radial - analytic.radial) / Math.max(Math.abs(analytic.radial), 1e-12),
      hoop,
      hoopClosedForm: analytic.hoop,
      hoopRelativeError: Math.abs(hoop - analytic.hoop) / Math.abs(analytic.hoop),
    });
  }
  const maxRadial = Math.max(...layers.map((l) => l.radialRelativeError));
  const maxHoop = Math.max(...layers.map((l) => l.hoopRelativeError));
  const first = layers[0];
  add(
    "a rotating annulus's radial stress at the bore matches the closed-form rotating disc",
    rows.length === nTheta * nR && first.radialRelativeError < 0.02 && maxRadial < 0.02 && maxHoop < 0.015,
    {
      elements: rows.length,
      firstRingR: first.rMid,
      firstRingRadial: first.radial,
      firstRingRadialClosedForm: first.radialClosedForm,
      firstRingRelativeError: first.radialRelativeError,
      maxRadialRelativeError: maxRadial,
      maxHoopRelativeError: maxHoop,
      C,
    }
  );
  return checks;
}

async function verify99(run) {
  const { checks, add } = passChecks();
  function ringMesh({ a = 1, b = 2, angleDeg = 360, nTheta = 8, nR = 4, withCuts = false }) {
    const full = Math.abs(angleDeg - 360) < 1e-9;
    const nJ = nTheta;
    const nRows = full ? nTheta : nTheta + 1;
    const nI = nR;
    const id = (i, j) => 1 + i + (nI + 1) * j;
    const nodes = [];
    let s = "Begin Properties 0\nEnd Properties\nBegin Nodes\n";
    for (let j = 0; j < nRows; j++) {
      const th = ((angleDeg * j) / nJ) * Math.PI / 180;
      for (let i = 0; i <= nI; i++) {
        const r = a + ((b - a) * i) / nI;
        nodes.push({ id: id(i, j), i, j, th });
        s += `${id(i, j)} ${r * Math.cos(th)} ${r * Math.sin(th)} 0\n`;
      }
    }
    s += "End Nodes\nBegin Elements Element2D4N\n";
    let e = 1;
    for (let j = 0; j < nJ; j++) {
      for (let i = 0; i < nI; i++) {
        const jp = full ? (j + 1) % nJ : j + 1;
        s += `${e++} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, jp)} ${id(i, jp)}\n`;
      }
    }
    s += "End Elements\nBegin Conditions LineLoadCondition2D2N\n";
    const lineIds = [];
    let cond = 1;
    for (let j = 0; j < nJ; j++) {
      const jp = full ? (j + 1) % nJ : j + 1;
      lineIds.push(cond);
      s += `${cond++} 0 ${id(0, j)} ${id(0, jp)}\n`;
    }
    s += "End Conditions\n";
    const part = (name, pred, els = null, conds = null) => {
      s += `Begin SubModelPart ${name}\nBegin SubModelPartNodes\n${nodes.filter(pred).map((n) => n.id).join("\n")}\nEnd SubModelPartNodes\n`;
      if (els) s += "Begin SubModelPartElements\n" + els.join("\n") + "\nEnd SubModelPartElements\n";
      if (conds) s += "Begin SubModelPartConditions\n" + conds.join("\n") + "\nEnd SubModelPartConditions\n";
      s += "End SubModelPart\n";
    };
    part("Parts", () => true, Array.from({ length: e - 1 }, (_, i) => i + 1));
    part("Inner", (n) => n.i === 0, null, lineIds);
    if (!full && withCuts) {
      part("Master", (n) => n.j === 0);
      part("Slave", (n) => n.j === nJ);
    }
    if (full) {
      part("Anchor", (n) => n.j === 0 && n.i === 0);
      part("TopAnchor", (n) => n.j === Math.round(nJ / 4) && n.i === nI);
    }
    return { mesh: s };
  }
  const p = 1000, E = 2.1e11, nu = 0.3, a = 1, b = 2;
  const nThetaSector = 4, nR = 4;
  function stateFor(isSector) {
    const s = baseStructuralState();
    Object.assign(s.values.problem, { solverType: "static", elementBase: "SmallDisplacementElement" });
    s.assignments = [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "surfacePressure", smpPath: "Inner", values: { value: p } },
    ];
    if (isSector) {
      s.assignments.push(
        { conditionId: "cyclicLink", smpPath: "Slave", values: { masterPart: "Master", axis: "z", angle: 45, tolerance: 1e-6 } },
        { conditionId: "displacement", smpPath: "Master", values: { value: [0, 0, 0], constrained: [false, true, false] } }
      );
    } else {
      s.assignments.push(
        { conditionId: "displacement", smpPath: "Anchor", values: { value: [0, 0, 0], constrained: [true, true, false] } },
        { conditionId: "displacement", smpPath: "TopAnchor", values: { value: [0, 0, 0], constrained: [true, false, false] } }
      );
    }
    s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: E, POISSON_RATIO: nu, THICKNESS: 1 } }];
    s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
    return s;
  }
  const sec = await run("99-sector", ringMesh({ a, b, angleDeg: 45, nTheta: nThetaSector, nR, withCuts: true }).mesh, stateFor(true));
  const full = await run("99-full", ringMesh({ a, b, angleDeg: 360, nTheta: 8 * nThetaSector, nR }).mesh, stateFor(false));
  const sectorPP = parseProject(sec.dir);
  const repair = sectorPP.processes?.list_other_processes?.find((proc) => proc.process_name === "LinearConstraintRepairProcess");
  const repairFile = fs.existsSync(path.join(sec.dir, "kkss_linear_constraints.py"));
  add(
    "mixed-variable cyclic rows use the runtime constraint repair process",
    !!repair && repairFile,
    { process: repair?.process_name, extraFile: "kkss_linear_constraints.py" }
  );
  const sectorModel = (await lastVtkModel(sec.dir)).model;
  const fullModel = (await lastVtkModel(full.dir)).model;
  const sectorRows = planeStressQuadRows(sectorModel, E, nu);
  const fullRows = planeStressQuadRows(fullModel, E, nu);
  const lameHoop = (r0) => ((a * a * p) / (b * b - a * a)) * (1 + (b * b) / (r0 * r0));
  const layers = [];
  for (let i = 0; i < nR; i++) {
    const rlo = a + ((b - a) * i) / nR, rhi = a + ((b - a) * (i + 1)) / nR;
    const mid = (rlo + rhi) / 2;
    const pick = (rows) => {
      const arr = rows.filter((x) => x.r >= rlo && x.r <= rhi);
      if (arr.length === 0) throw new Error(`no elements in radial layer ${i}`);
      return arr.reduce((z, x) => z + x.hoop, 0) / arr.length;
    };
    const sAvg = pick(sectorRows), fAvg = pick(fullRows), analytic = lameHoop(mid);
    layers.push({
      rMid: mid,
      sectorHoop: sAvg,
      fullHoop: fAvg,
      lameHoop: analytic,
      sectorVsFull: Math.abs(sAvg - fAvg) / Math.abs(fAvg),
      sectorVsLame: Math.abs(sAvg - analytic) / Math.abs(analytic),
      fullVsLame: Math.abs(fAvg - analytic) / Math.abs(analytic),
    });
  }
  const maxSectorVsFull = Math.max(...layers.map((l) => l.sectorVsFull));
  const maxSectorVsLame = Math.max(...layers.map((l) => l.sectorVsLame));
  add(
    "a 45-degree cyclic sector reproduces the full ring hoop stress and the Lamé solution",
    sectorRows.length === nThetaSector * nR && fullRows.length === 8 * nThetaSector * nR && maxSectorVsFull < 1e-4 && maxSectorVsLame < 0.01,
    {
      sectorElements: sectorRows.length,
      fullElements: fullRows.length,
      maxSectorVsFullRelative: maxSectorVsFull,
      maxSectorVsLameRelative: maxSectorVsLame,
      layers,
    }
  );
  return checks;
}

async function verify107(run) {
  const { checks, add } = passChecks();
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { estimateStressErrorModel } = out("parser/stressError.js");

  function attachDisplacement(srcModel, vtkModel, varName = "DISPLACEMENT") {
    const f = vtkModel.fields.find((x) => x.kind === "Nodal" && x.variable === varName);
    if (!f) throw new Error(`result carries no Nodal ${varName}`);
    const row = new Map();
    for (let i = 0; i < f.ids.length; i++) row.set(f.ids[i], i);
    const ids = Int32Array.from(srcModel.nodeIds);
    const c = f.components;
    const vals = new Float64Array(ids.length * c);
    for (let i = 0; i < ids.length; i++) {
      const r = row.get(ids[i]);
      if (r === undefined) throw new Error(`node ${ids[i]} missing from ${varName}`);
      for (let k = 0; k < c; k++) vals[i * c + k] = f.values[r * c + k];
    }
    const clean = srcModel.fields.filter((x) => !(x.kind === "Nodal" && x.variable === varName));
    return { ...srcModel, fields: [...clean, { kind: "Nodal", variable: varName, components: c, ids, values: vals }] };
  }

  function quadRect({ nx = 4, ny = 3, L = 2, H = 1, twoMat = false } = {}) {
    const id = (i, j) => 1 + i + (nx + 1) * j;
    const nodes = [];
    let s = "Begin Properties 0\nEnd Properties\nBegin Properties 1\n  YOUNG_MODULUS 2.1e11\n  POISSON_RATIO 0.3\nEnd Properties\n";
    if (twoMat) s += "Begin Properties 2\n  YOUNG_MODULUS 7e10\n  POISSON_RATIO 0\nEnd Properties\n";
    s += "Begin Nodes\n";
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        nodes.push({ id: id(i, j), i, j });
        s += `${id(i, j)} ${(i * L) / nx} ${(j * H) / ny} 0\n`;
      }
    }
    s += "End Nodes\nBegin Elements Element2D4N\n";
    const steel = [], alum = [];
    let e = 1;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
        if (twoMat && i >= nx / 2) { alum.push(e); s += `${e++} 2 ${a} ${b} ${c} ${d}\n`; }
        else { steel.push(e); s += `${e++} 1 ${a} ${b} ${c} ${d}\n`; }
      }
    }
    s += "End Elements\nBegin Conditions LineLoadCondition2D2N\n";
    const lineIds = [];
    for (let j = 0; j < ny; j++) {
      lineIds.push(j + 1);
      s += `${j + 1} 0 ${id(nx, j)} ${id(nx, j + 1)}\n`;
    }
    s += "End Conditions\n";
    const part = (name, pred, els = null, conds = null) => {
      s += `Begin SubModelPart ${name}\nBegin SubModelPartNodes\n${nodes.filter(pred).map((n) => n.id).join("\n")}\nEnd SubModelPartNodes\n`;
      if (els) s += "Begin SubModelPartElements\n" + els.join("\n") + "\nEnd SubModelPartElements\n";
      if (conds) s += "Begin SubModelPartConditions\n" + conds.join("\n") + "\nEnd SubModelPartConditions\n";
      s += "End SubModelPart\n";
    };
    part("Parts", () => true, Array.from({ length: e - 1 }, (_, i) => i + 1));
    if (twoMat) {
      part("Steel", (n) => n.i <= nx / 2, steel);
      part("Aluminium", (n) => n.i >= nx / 2, alum);
    }
    part("Right", (n) => n.i === nx, null, lineIds);
    part("FixX", (n) => n.i === 0);
    part("FixY", (n) => n.i === 0 && n.j === 0);
    return s;
  }

  function holeMesh({ W = 1, H = 1, a = 0.25, nR = 4, nT = 4 }) {
    const id = (i, j) => 1 + i + (nR + 1) * j;
    const nodes = [];
    let s = "Begin Properties 0\nEnd Properties\nBegin Properties 1\n  YOUNG_MODULUS 2.1e11\n  POISSON_RATIO 0.3\nEnd Properties\nBegin Nodes\n";
    const outerR = (th) => Math.min(W / Math.max(Math.cos(th), 1e-300), H / Math.max(Math.sin(th), 1e-300));
    for (let j = 0; j <= nT; j++) {
      const th = (Math.PI / 2) * j / nT;
      const R = outerR(th);
      for (let i = 0; i <= nR; i++) {
        const r = a + ((R - a) * i) / nR;
        const x = r * Math.cos(th), y = r * Math.sin(th);
        nodes.push({ id: id(i, j), i, j, x, y });
        s += `${id(i, j)} ${x} ${y} 0\n`;
      }
    }
    s += "End Nodes\nBegin Elements Element2D4N\n";
    let e = 1;
    for (let j = 0; j < nT; j++) {
      for (let i = 0; i < nR; i++) {
        s += `${e++} 1 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, j + 1)} ${id(i, j + 1)}\n`;
      }
    }
    s += "End Elements\nBegin Conditions LineLoadCondition2D2N\n";
    const jStart = Math.ceil((Math.atan2(H, W) / (Math.PI / 2)) * nT - 1e-9);
    const topConds = [];
    let cid = 1;
    for (let j = jStart; j < nT; j++) {
      topConds.push(cid);
      s += `${cid++} 0 ${id(nR, j)} ${id(nR, j + 1)}\n`;
    }
    s += "End Conditions\n";
    const part = (name, pred, els = null, conds = null) => {
      s += `Begin SubModelPart ${name}\nBegin SubModelPartNodes\n${nodes.filter(pred).map((n) => n.id).join("\n")}\nEnd SubModelPartNodes\n`;
      if (els) s += "Begin SubModelPartElements\n" + els.join("\n") + "\nEnd SubModelPartElements\n";
      if (conds) s += "Begin SubModelPartConditions\n" + conds.join("\n") + "\nEnd SubModelPartConditions\n";
      s += "End SubModelPart\n";
    };
    part("Parts", () => true, Array.from({ length: e - 1 }, (_, i) => i + 1));
    part("Top", (n) => n.i === nR && Math.abs(n.y - H) < 1e-6, null, topConds);
    part("X0", (n) => Math.abs(n.x) < 1e-8);
    part("Y0", (n) => Math.abs(n.y) < 1e-8);
    return s;
  }

  function baseState(assignments, materials) {
    const s = baseStructuralState();
    Object.assign(s.values.problem, { solverType: "static", elementBase: "SmallDisplacementElement" });
    s.assignments = [{ conditionId: "parts", smpPath: "Parts", values: {} }, ...assignments];
    s.materials = materials;
    s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
    return s;
  }
  function stressResult(runResult, sourceMesh) {
    return (async () => {
      const vtk = (await lastVtkModel(runResult.dir)).model;
      const src = parseMdpa(sourceMesh);
      return estimateStressErrorModel(attachDisplacement(src, vtk), { variable: "DISPLACEMENT" });
    })();
  }
  const planeStress = [{ smpPath: "Parts", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 } }];

  const patchMesh = quadRect({ nx: 4, ny: 3, L: 2, H: 1 });
  const patchRun = await run(
    "107-patch",
    patchMesh,
    baseState(
      [
        { conditionId: "displacement", smpPath: "FixX", values: { value: [0, 0, 0], constrained: [true, false, false] } },
        { conditionId: "displacement", smpPath: "FixY", values: { value: [0, 0, 0], constrained: [false, true, false] } },
        { conditionId: "lineLoad", smpPath: "Right", values: { modulus: 1e8, direction: [1, 0, 0] } },
      ],
      planeStress
    )
  );
  const patch = await stressResult(patchRun, patchMesh);
  add(
    "the constant-stress patch test reads zero relative stress error to round-off",
    patch.relativeErrorPercent < 1e-4 && patch.numEvaluated === 12 && patch.numSkipped === 0,
    { relativeErrorPercent: patch.relativeErrorPercent, evaluated: patch.numEvaluated, skipped: patch.numSkipped, advice: patch.advice }
  );

  const twoMesh = quadRect({ nx: 4, ny: 2, L: 2, H: 1, twoMat: true });
  const twoRun = await run(
    "107-twomat",
    twoMesh,
    baseState(
      [
        { conditionId: "displacement", smpPath: "FixX", values: { value: [0, 0, 0], constrained: [true, false, false] } },
        { conditionId: "displacement", smpPath: "FixY", values: { value: [0, 0, 0], constrained: [false, true, false] } },
        { conditionId: "lineLoad", smpPath: "Right", values: { modulus: 1e8, direction: [1, 0, 0] } },
      ],
      [
        { smpPath: "Steel", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 } },
        { smpPath: "Aluminium", lawId: "linear_elastic_plane_stress", values: { DENSITY: 2700, YOUNG_MODULUS: 7e10, POISSON_RATIO: 0.33, THICKNESS: 1 } },
      ]
    )
  );
  const two = await stressResult(twoRun, twoMesh);
  const errs = Array.from(two.model.fields.find((f) => f.variable === "STRESS_ERROR")?.values ?? []);
  const errMean = errs.reduce((a, b) => a + b, 0) / Math.max(errs.length, 1);
  const errMax = Math.max(...errs);
  const maxOverMean = errMean > 0 ? errMax / errMean : NaN;
  add(
    "a two-material bar under uniform tension shows no stress-error spike at the interface",
    two.relativeErrorPercent < 5 && two.numEvaluated === 8 && two.numSkipped === 0 && maxOverMean < 2,
    { relativeErrorPercent: two.relativeErrorPercent, evaluated: two.numEvaluated, skipped: two.numSkipped, maxCellOverMean: maxOverMean, advice: two.advice }
  );

  const holeResults = [];
  for (const n of [4, 6, 8]) {
    const holeSource = holeMesh({ W: 1, H: 1, a: 0.25, nR: n, nT: n });
    const holeRun = await run(
      `107-hole-${n}`,
      holeSource,
      baseState(
        [
          { conditionId: "displacement", smpPath: "X0", values: { value: [0, 0, 0], constrained: [true, false, false] } },
          { conditionId: "displacement", smpPath: "Y0", values: { value: [0, 0, 0], constrained: [false, true, false] } },
          { conditionId: "lineLoad", smpPath: "Top", values: { modulus: 1e8, direction: [0, 1, 0] } },
        ],
        planeStress
      )
    );
    const res = await stressResult(holeRun, holeSource);
    const field = res.model.fields.find((f) => f.variable === "STRESS_ERROR");
    const blk = res.model.blocks.find((b) => b.kind === "Elements");
    const coord = new Map();
    for (let i = 0; i < res.model.nodeCount; i++) coord.set(res.model.nodeIds[i], [res.model.coords[i * 3], res.model.coords[i * 3 + 1]]);
    const bins = Array.from({ length: n }, () => 0);
    let total = 0, maxVal = -1, maxAtRadius = NaN;
    for (let ei = 0; ei < blk.count; ei++) {
      const nids = [0, 1, 2, 3].map((k) => blk.connectivity[ei * 4 + k]);
      const pts = nids.map((id) => coord.get(id));
      const cx = pts.reduce((a, p) => a + p[0], 0) / 4;
      const cy = pts.reduce((a, p) => a + p[1], 0) / 4;
      const rr = Math.hypot(cx, cy);
      const val = field.values[ei];
      const area = Math.abs(
        (pts[0][0] * pts[1][1] - pts[1][0] * pts[0][1]) +
        (pts[1][0] * pts[2][1] - pts[2][0] * pts[1][1]) +
        (pts[2][0] * pts[3][1] - pts[3][0] * pts[2][1]) +
        (pts[3][0] * pts[0][1] - pts[0][0] * pts[3][1])
      ) / 2;
      const energy = val * val * area;
      const bi = Math.min(n - 1, Math.max(0, Math.floor((rr - 0.25) / (0.75 / n))));
      bins[bi] += energy;
      total += energy;
      if (val > maxVal) { maxVal = val; maxAtRadius = rr; }
    }
    const fractions = bins.map((b) => b / total);
    const holeFraction = fractions[0];
    const maxBin = Math.max(...fractions);
    holeResults.push({
      n,
      relativeErrorPercent: res.relativeErrorPercent,
      evaluated: res.numEvaluated,
      skipped: res.numSkipped,
      holeFraction,
      largestAtHole: holeFraction >= maxBin - 1e-12,
      maxErrorAtRadius: maxAtRadius,
      maxErrorWithinHoleLayer: maxAtRadius < 0.25 + 0.75 / n + 1e-6,
    });
  }
  const monotonic = holeResults[0].relativeErrorPercent > holeResults[1].relativeErrorPercent && holeResults[1].relativeErrorPercent > holeResults[2].relativeErrorPercent;
  add(
    "the plate-with-hole stress error falls monotonically over three refinements with the largest contribution at the hole",
    monotonic &&
      holeResults.every((h) => h.evaluated === h.n * h.n && h.skipped === 0 && h.largestAtHole && h.holeFraction > 0.4 && h.maxErrorWithinHoleLayer),
    { refinements: holeResults }
  );
  return checks;
}

async function verify110(run) {
  const { checks, add } = passChecks();
  const { mesh, tip } = cantileverMesh(8, 2, 1, 10, 2, 1);
  const eig = baseStructuralState();
  Object.assign(eig.values.problem, { solverType: "eigen_value", eigenCount: 3, eigenNormalizeEigenvectors: true, eigenSolver: "eigen_eigensystem" });
  eig.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
  ];
  eig.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: { DENSITY: 7850, YOUNG_MODULUS: 2.0e11, POISSON_RATIO: 0.3 } }];
  const eigRun = await run("110-eigen", mesh, eig);
  const eigDir = path.join(eigRun.dir, "EigenResults");
  const eigFiles = fs.existsSync(eigDir) ? fs.readdirSync(eigDir).filter((f) => f.endsWith(".post.bin")).sort() : [];
  if (eigFiles.length === 0) throw new Error(`eigen run wrote no EigenResults/*.post.bin\n${lastLog(eigRun.dir)}`);
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const eigModel = await parseMeshFile(path.join(eigDir, eigFiles[0]));
  const { modalMassTable } = out("parser/modalMass.js");
  const mt = modalMassTable(eigModel, eigModel.fields.map((f, i) => ({ label: f.variable, frameIndex: i, field: f })), { density: 7850 });
  const f1 = mt.rows[0]?.frequencyHz;
  if (!Number.isFinite(f1)) throw new Error(`modalMassTable did not read a frequency from the Kratos eigen label: ${mt.rows[0]?.label}`);
  const bending = mt.rows[0]?.fraction ? Math.max(...mt.rows[0].fraction) : NaN;
  const { computeRayleigh } = out("problemtype/rayleighHelper.js");
  const coeffs = computeRayleigh({ zeta: 0.02, f1, f2: 2 * f1 });
  if ("problem" in coeffs) throw new Error(`computeRayleigh refused the test inputs: ${coeffs.problem}`);
  const fMin = 0.1, fMax = 12, points = 120;
  const hstate = baseStructuralState();
  Object.assign(hstate.values.problem, {
    timeStep: 1,
    startTime: 0,
    endTime: 1,
    solverType: "harmonic_analysis",
    harmonicType: "modal",
    eigenCount: 20,
    eigenSolver: "eigen_eigensystem",
    rayleighAlpha: coeffs.alpha,
    rayleighBeta: coeffs.beta,
  });
  hstate.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
    {
      conditionId: "baseExcitation",
      smpPath: "Fixed",
      values: { axis: "z", amplitude: 1, amplitudeUnit: "ms2", frequencyMin: fMin, frequencyMax: fMax, frequencyPoints: points, density: 7850 },
    },
  ];
  hstate.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: { DENSITY: 7850, YOUNG_MODULUS: 2.0e11, POISSON_RATIO: 0.3 } }];
  hstate.output = { ...hstate.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT", "REACTION"] };
  const harm = await run("110-harmonic", mesh, hstate);
  const folder = vtkSubdir(harm.dir);
  const steps = vtkSteps(harm.dir, folder);
  const df = (fMax - fMin) / (points - 1);
  const doc = parseProject(harm.dir);
  const stage = doc.stages?.harmonic?.stage_settings;
  const dtOmega = (2 * Math.PI * (fMax - fMin)) / (points - 1);
  const sweepOk =
    steps.length === points &&
    !!stage &&
    Math.abs(stage.problem_data.start_time - (2 * Math.PI * fMin - dtOmega)) < 1e-8 &&
    Math.abs(stage.problem_data.end_time - 2 * Math.PI * fMax) < 1e-8 &&
    Math.abs(stage.solver_settings.time_stepping.time_step - dtOmega) < 1e-8;
  const frames = [];
  for (let k = 0; k < steps.length; k++) {
    frames.push({ label: String(steps[k].step), frameIndex: k, model: await parseMeshFile(path.join(harm.dir, folder, steps[k].file)) });
  }
  const freqs = frames.map((_, k) => fMin + k * df);
  const { frequencyResponseTable } = out("parser/frequencyResponse.js");
  const table = frequencyResponseTable(frames, { frequencies: freqs, eigenFrequencies: [f1] });
  const rows = table[0]?.rows ?? [];
  const low = rows[0];
  const peak = table[0]?.peak;
  if (!low || !peak) throw new Error("frequencyResponseTable returned no peak for the harmonic sweep");
  add(
    "the modal harmonic sweep writes one frame per frequency from frequencyMin to frequencyMax",
    sweepOk && rows.length === points,
    {
      points,
      frames: steps.length,
      rows: rows.length,
      harmonicStartTime: stage?.problem_data?.start_time,
      expectedStartTime: 2 * Math.PI * fMin - dtOmega,
      harmonicEndTime: stage?.problem_data?.end_time,
      timeStep: stage?.solver_settings?.time_stepping?.time_step,
      framesFolder: folder,
    }
  );
  add(
    "the 2% damped cantilever peaks at its first eigenfrequency within one sweep step",
    Number.isFinite(f1) && bending > 0.55 && Math.abs(peak.frequencyHz - f1) <= df + 1e-9,
    {
      eigenFrequencyHz: f1,
      eigenLabel: mt.rows[0]?.label,
      firstBendingMassFraction: bending,
      peakFrequencyHz: peak.frequencyHz,
      sweepStepHz: df,
      differenceHz: peak.frequencyHz - f1,
      peakDisplacement: peak.displacementPeak,
    }
  );
  const amplification = peak.displacementPeak / low.displacementPeak;
  const amplificationError = Math.abs(amplification - 25) / 25;
  add(
    "the peak dynamic amplification is 1/(2ζ) = 25 within 5%",
    Number.isFinite(amplification) && amplificationError <= 0.05,
    {
      zeta: 0.02,
      theoretical: 25,
      measured: amplification,
      relativeError: amplificationError,
      rayleighAlpha: coeffs.alpha,
      rayleighBeta: coeffs.beta,
    }
  );
  const stat = baseStructuralState();
  Object.assign(stat.values.problem, { solverType: "static" });
  stat.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "selfWeight", smpPath: "Parts", values: { modulus: 1, direction: [0, 0, 1] } },
  ];
  stat.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: { DENSITY: 7850, YOUNG_MODULUS: 2.0e11, POISSON_RATIO: 0.3 } }];
  const statRun = await run("110-static", mesh, stat);
  const statVtk = (await lastVtkModel(statRun.dir)).model;
  const staticTip = Math.abs(nodalValue(statVtk, "DISPLACEMENT", tip, 2));
  const lowVsStatic = Math.abs(low.displacementPeak - staticTip) / staticTip;
  add(
    "the response at the lowest frequency approaches the static deflection under the same acceleration",
    Number.isFinite(staticTip) && staticTip > 0 && lowVsStatic <= 0.01,
    {
      lowestFrequencyHz: low.frequencyHz,
      lowestFrequencyDisplacement: low.displacementPeak,
      staticTipDisplacement: staticTip,
      relativeDifference: lowVsStatic,
      peakAcceleration: peak.accelerationPeak,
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
  const requiredApps = ["StructuralMechanicsApplication", "LinearSolversApplication", "FluidDynamicsApplication"];
  try {
    probe = await probeKratosApplications({ python, envDelta, applications: requiredApps, cwd: root, timeoutMs: 60000 });
  } catch (e) {
    probe = { missing: [], unavailable: String(e.message ?? e) };
  }
  if (probe.missing.includes("KratosMultiphysics") || probe.unavailable || requiredApps.some((app) => probe.missing.includes(app))) {
    console.log(JSON.stringify({ status: "environment-error", python, probe }, null, 2));
    console.error(
      probe.unavailable
        ? `cannot probe Kratos (${probe.unavailable}); pass --python/--install for a Python with KratosMultiphysics, StructuralMechanicsApplication, LinearSolversApplication and FluidDynamicsApplication.`
        : `Kratos installation lacks ${probe.missing.join(", ")}; pass --python/--install with those applications.`
    );
    process.exitCode = 2;
    return;
  }
  const runners = { "56": verify56, "89": verify89, "92": verify92, "95": verify95, "96": verify96, "98": verify98, "99": verify99, "103": verify103, "107": verify107, "110": verify110 };
  const run = makeRunner({ ...opts, python }, root);
  const ctx = {
    root,
    python,
    opts,
    makeRun: (problemtype) => makeRunner({ ...opts, python, problemtype }, root),
  };
  const results = [];
  for (const id of wanted) {
    try {
      const checks = await runners[id](run, ctx);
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
