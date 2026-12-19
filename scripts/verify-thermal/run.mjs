#!/usr/bin/env node
// Verification harness for the thermal, thermo-mechanical and multi-stage
// roadmap items whose code shipped without a real solve (former roadmap items
// 57, 58, 68, 108 and 109):
//
//   57  Multi-stage: structural and convection-diffusion stage sequences run
//       through Kratos' SequentialOrchestrator (one shared model; staged frames
//       match the single-stage reference), and a SubModelPart removed from the
//       mesh is refused by the ordinary preflight assignment check.
//   58  Initial field: a transient thermal case started from a linear field —
//       as an expression and as a spatial field source on a finer mesh — reports
//       that linear field on its first output frame through a real solve.
//   68  Thermo-mechanical: a one-way thermal-elastic free bar expands at αΔT
//       with zero stress; the clamped bar reads −EαΔT; a material without a
//       thermal expansion coefficient is refused by name; and the two-way
//       staggered problemtype preflights clean and solves the steady linear
//       temperature and expansion through the shared mesh.
//   108 Still air: the 100 × 100 × 2 mm vertical plate at 5 W matches a hand
//       calculation of the same correlations (plate temperature within 0.1 K
//       and mean h) with and without radiation, and tilting it 90° switches to
//       the horizontal correlations, through a stationary multi-step solve.
//   109 Thermal contact layer: two blocks in series between fixed temperatures
//       carry ΔT / (L₁/k₁A + R/A + L₂/k₂A) within 1 %; the R = 0 conforming
//       perfect-contact case reproduces linear conduction to round-off; R = 0
//       as a layer is refused by name.
//
// Usage:
//   node scripts/verify-thermal/run.mjs [--python /usr/bin/python3]
//       [--install ~/src/Kratos/bin/Release] [--timeout 180]
//       [--out /tmp/verify-thermal] [--item 57,58,68,108,109] [--list]
//
// Environment: KRATOS_PYTHON and KRATOS_INSTALL override the flags.
// Requires KratosMultiphysics with StructuralMechanicsApplication,
// ConvectionDiffusionApplication, LinearSolversApplication and
// ConstitutiveLawsApplication.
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
  { id: "57", describe: "structural and convection-diffusion multi-stage sequences run; removed SubModelPart refused" },
  { id: "58", describe: "a thermal case started from a linear field reports it on its first output frame" },
  { id: "68", describe: "one-way free/clamped thermal bar closed forms and the two-way staggered shared-mesh solve" },
  { id: "108", describe: "still-air plate matches the hand correlations with/without radiation and tilted 90°" },
  { id: "109", describe: "thermal contact layer carries series conduction and R=0 is the perfect-contact limit" },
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
  return `verify-thermal: run the generated thermal, thermo-mechanical and multi-stage cases for items ${ITEMS.map((it) => it.id).join(", ")} through caseRun.
Flags: --python PATH --install DIR [--timeout SECONDS] [--out DIR] [--item ${ITEMS.map((it) => it.id).join(",")}] --list`;
}

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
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

async function readVtkFile(file) {
  const { parseMeshFile } = out("parser/meshFileParser.js");
  return parseMeshFile(file);
}

async function readVtkFrames(caseDir, subdir = "vtk_output") {
  const frames = [];
  for (const s of vtkSteps(caseDir, subdir)) {
    frames.push({ ...s, model: await readVtkFile(path.join(caseDir, subdir, s.file)) });
  }
  return frames;
}

function nodalField(model, variable) {
  return model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
}

function nodeCoords(model) {
  const map = new Map();
  for (let i = 0; i < model.nodeCount; i++) map.set(model.nodeIds[i], [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]]);
  return map;
}

function nodalRow(model, field, id) {
  const i = field.ids.indexOf(id);
  if (i < 0) throw new Error(`field ${field.variable} has no row for node ${id}`);
  const coords = nodeCoords(model);
  return { id, coords: coords.get(id), values: Array.from(field.values.subarray(i * field.components, (i + 1) * field.components)) };
}

function mean(values) {
  return values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
}

function makeRunner(opts, root) {
  const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const { caseRun } = out("mcp/tools.js");
  let serial = 0;
  return async (label, mesh, state, extraFiles = {}) => {
    const dir = path.join(root, `${String(++serial).padStart(2, "0")}-${label.replace(/[^A-Za-z0-9._-]+/g, "-")}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const meshPath = path.join(dir, "case.mdpa");
    writeFile(meshPath, mesh);
    for (const [name, content] of Object.entries(extraFiles)) writeFile(path.join(dir, name), content);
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

// ---------------------------------------------------------------------------
// Shared meshes
// ---------------------------------------------------------------------------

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

const SQUARE_PARTS = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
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
2
End SubModelPartElements
End SubModelPart
`;

const SQUARE_LEFT = SQUARE_PARTS + `Begin SubModelPart Left
Begin SubModelPartNodes
1
4
End SubModelPartNodes
End SubModelPart
`;

// 9-node square (4 coarse corners + mid-edge and centre nodes) used as the
// spatial field-source target in item 58.
const FINE_SQUARE_LEFT = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0.5 0 0
6 1 0.5 0
7 0.5 1 0
8 0 0.5 0
9 0.5 0.5 0
End Nodes
Begin Elements Element2D3N
1 0 1 5 9
2 0 5 2 9
3 0 2 6 9
4 0 6 3 9
5 0 3 7 9
6 0 7 4 9
7 0 4 8 9
8 0 8 1 9
End Elements
Begin SubModelPart Parts
Begin SubModelPartNodes
1
2
3
4
5
6
7
8
9
End SubModelPartNodes
Begin SubModelPartElements
1
2
3
4
5
6
7
8
End SubModelPartElements
End SubModelPart
Begin SubModelPart Left
Begin SubModelPartNodes
1
4
8
End SubModelPartNodes
End SubModelPart
`;

const SOURCE_COARSE = SQUARE_PARTS + `Begin NodalData TEMPERATURE
1 0 300
2 0 310
3 0 310
4 0 300
End NodalData
`;

function smp(name, nodes, elems) {
  return [
    `Begin SubModelPart ${name}`,
    "  Begin SubModelPartNodes",
    ...nodes.map((x) => `  ${x}`),
    "  End SubModelPartNodes",
    ...(elems ? ["  Begin SubModelPartElements", ...elems.map((x) => `  ${x}`), "  End SubModelPartElements"] : []),
    "End SubModelPart",
  ].join("\n");
}

/**
 * Structured tetrahedral bar along x: [0,L] × [0,h] × [0,h], nx cells long,
 * 1×1 cells across, each hex cell split into six Kuhn tetrahedra with positive
 * orientation. SubModelParts: Parts, X0, XL, Y0, Z0 (the symmetry planes).
 */
function boxBarMesh({ L = 1, h = 0.1, nx = 4 } = {}) {
  const xs = Array.from({ length: nx + 1 }, (_, i) => (L * i) / nx);
  const id = (i, j, k) => (i * 2 + j) * 2 + k + 1;
  const coords = (i, j, k) => [xs[i], j * h, k * h];
  const corner = (i, j, k, local) => id(i + (local & 1), j + ((local >> 1) & 1), k + ((local >> 2) & 1));
  const tetVol = (p) => {
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const w = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
    return (u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0])) / 6;
  };
  const kuhn = [[0, 1, 3, 7], [0, 1, 5, 7], [0, 2, 3, 7], [0, 2, 6, 7], [0, 4, 5, 7], [0, 4, 6, 7]];
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let i = 0; i <= nx; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) lines.push(`${id(i, j, k)} ${coords(i, j, k).join(" ")}`);
  lines.push("End Nodes", "Begin Elements Element3D4N");
  let eid = 1;
  const elems = [];
  for (let i = 0; i < nx; i++) {
    for (const t of kuhn) {
      let nodes = t.map((l) => corner(i, 0, 0, l));
      if (tetVol(t.map((l) => coords(i + (l & 1), (l >> 1) & 1, (l >> 2) & 1))) < 0) nodes = [nodes[0], nodes[2], nodes[1], nodes[3]];
      lines.push(`${eid} 0 ${nodes.join(" ")}`);
      elems.push(eid++);
    }
  }
  lines.push("End Elements");
  const all = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) all.push(id(i, j, k));
  const x0 = [0, 1, 2, 3].map((q) => id(0, q >> 1, q & 1));
  const xL = [0, 1, 2, 3].map((q) => id(nx, q >> 1, q & 1));
  const y0 = [], z0 = [];
  for (let i = 0; i <= nx; i++) {
    for (let k = 0; k < 2; k++) y0.push(id(i, 0, k));
    for (let j = 0; j < 2; j++) z0.push(id(i, j, 0));
  }
  lines.push(smp("Parts", all, elems), smp("X0", x0), smp("XL", xL), smp("Y0", y0), smp("Z0", z0));
  return lines.join("\n");
}

/** One hexahedron plate with six outward-oriented quad face conditions. */
function hexPlateMesh(Lx, Ly, Lz) {
  const nodes = [
    [0, 0, 0], [Lx, 0, 0], [Lx, Ly, 0], [0, Ly, 0],
    [0, 0, Lz], [Lx, 0, Lz], [Lx, Ly, Lz], [0, Ly, Lz],
  ];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const lines = [
    "Begin Properties 0", "End Properties", "Begin Nodes",
    ...nodes.map((p, i) => `${i + 1} ${p.join(" ")}`),
    "End Nodes", "Begin Elements Element3D8N", "1 0 1 2 3 4 5 6 7 8", "End Elements",
    "Begin Conditions SurfaceCondition3D4N",
    ...faces.map((f, i) => `${i + 1} 0 ${f.map((k) => k + 1).join(" ")}`),
    "End Conditions",
  ];
  const ids = [1, 2, 3, 4, 5, 6, 7, 8];
  const part = (name, conds) =>
    [`Begin SubModelPart ${name}`, "  Begin SubModelPartNodes", ...ids.map((x) => `  ${x}`), "  End SubModelPartNodes",
      ...(conds ? ["  Begin SubModelPartConditions", ...conds.map((x) => `  ${x}`), "  End SubModelPartConditions"] : []), "End SubModelPart"].join("\n");
  lines.push(
    ["Begin SubModelPart Parts", "  Begin SubModelPartNodes", ...ids.map((x) => `  ${x}`), "  End SubModelPartNodes",
      "  Begin SubModelPartElements", "  1", "  End SubModelPartElements", "End SubModelPart"].join("\n"),
    part("Faces", [1, 2, 3, 4, 5, 6])
  );
  return { text: lines.join("\n"), volume: Lx * Ly * Lz, area: 2 * (Lx * Ly + Ly * Lz + Lx * Lz) };
}

/**
 * Two unit blocks in series along x (A: 0..1, B: 1..2), split into structured
 * tetrahedra; Parts A/B plus Left (x=0) and Right (x=2) node SubModelParts.
 */
function twoBlockTetMesh() {
  const nx = 4, ny = 1, nz = 1, Lx = 2, Ly = 1, Lz = 1;
  const xs = Array.from({ length: nx + 1 }, (_, i) => (Lx * i) / nx);
  const ys = [0, Ly];
  const zs = [0, Lz];
  const nid = (i, j, k) => (i * (ny + 1) + j) * (nz + 1) + k + 1;
  const pos = (i, j, k) => [xs[i], ys[j], zs[k]];
  const corner = (i, j, k, local) => nid(i + (local & 1), j + ((local >> 1) & 1), k + ((local >> 2) & 1));
  const tetVol = (p) => {
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const w = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
    return (u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0])) / 6;
  };
  const kuhn = [[0, 1, 3, 7], [0, 1, 5, 7], [0, 2, 3, 7], [0, 2, 6, 7], [0, 4, 5, 7], [0, 4, 6, 7]];
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) for (let k = 0; k <= nz; k++) lines.push(`${nid(i, j, k)} ${pos(i, j, k).join(" ")}`);
  lines.push("End Nodes", "Begin Elements Element3D4N");
  let eid = 1;
  const aElems = [], bElems = [], aNodes = new Set(), bNodes = new Set();
  for (let i = 0; i < nx; i++) {
    const targetElems = i < nx / 2 ? aElems : bElems;
    const targetNodes = i < nx / 2 ? aNodes : bNodes;
    for (const t of kuhn) {
      let nodes = t.map((l) => corner(i, 0, 0, l));
      if (tetVol(t.map((l) => pos(i + (l & 1), (l >> 1) & 1, (l >> 2) & 1))) < 0) nodes = [nodes[0], nodes[2], nodes[1], nodes[3]];
      lines.push(`${eid} 0 ${nodes.join(" ")}`);
      targetElems.push(eid++);
      for (const n of nodes) targetNodes.add(n);
    }
  }
  lines.push("End Elements");
  const left = [0, 1, 2, 3].map((q) => nid(0, q >> 1, q & 1));
  const rightIndex = nx;
  const right = [0, 1, 2, 3].map((q) => nid(rightIndex, q >> 1, q & 1));
  lines.push(
    smp("A", [...aNodes].sort((x, y) => x - y), aElems),
    smp("B", [...bNodes].sort((x, y) => x - y), bElems),
    smp("Left", left),
    smp("Right", right)
  );
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Item 57 — Multi-stage structural and convection-diffusion sequences
// ---------------------------------------------------------------------------

function structuralStageState() {
  const { defaultCaseState } = out("problemtype/api.js");
  const { structural } = out("problemtype/builtins/structural.js");
  const s = defaultCaseState(structural.decl);
  s.values.problem.timeStep = 0.1;
  s.values.problem.startTime = 0;
  s.values.problem.endTime = 0.4;
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "pointLoad", smpPath: "Loaded", values: { modulus: 1000, direction: [0, 0, -1] } },
  ];
  s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: { YOUNG_MODULUS: 2e11, POISSON_RATIO: 0.3 } }];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
  s.stages = [
    { label: "linear", solverType: "static", analysisType: "linear", startTime: 0, endTime: 0.2 },
    { label: "nonlinear", solverType: "static", analysisType: "non_linear", startTime: 0.2, endTime: 0.4 },
  ];
  return s;
}

function thermalStageState(stages, endTime = 0.4) {
  const { defaultCaseState } = out("problemtype/api.js");
  const { convectionDiffusion } = out("problemtype/builtins/convectionDiffusion.js");
  const s = defaultCaseState(convectionDiffusion.decl);
  s.values.problem.solverType = "transient";
  s.values.problem.analysisType = "linear";
  s.values.problem.timeStep = 0.1;
  s.values.problem.startTime = 0;
  s.values.problem.endTime = endTime;
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "initialTemperature", smpPath: "Parts", values: { value: 300 } },
    { conditionId: "heatFlux", smpPath: "Parts", values: { value: 1000 } },
  ];
  s.materials = [{ smpPath: "Parts", lawId: "thermal", values: { DENSITY: 1, CONDUCTIVITY: 1, SPECIFIC_HEAT: 1 } }];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["TEMPERATURE"] };
  if (stages) s.stages = stages;
  return s;
}

function removeSubModelPart(meshText, name) {
  const re = new RegExp(`Begin SubModelPart ${name}[\\s\\S]*?End SubModelPart\\s*`);
  return meshText.replace(re, "");
}

async function verify57(run) {
  const { checks, add } = passChecks();
  const sState = structuralStageState();
  const s = await run("57-structural-stages", TETRA_MESH, sState);
  const stageFrames = (label) => {
    const folder = `vtk_output_${label}`;
    const steps = vtkSteps(s.dir, folder);
    if (steps.length === 0) return { folder, count: 0, u: NaN };
    return { folder, count: steps.length, steps };
  };
  const linearFolder = stageFrames("linear");
  const nonlinearFolder = stageFrames("nonlinear");
  const linearLast = await readVtkFile(path.join(s.dir, "vtk_output_linear", linearFolder.steps.at(-1).file));
  const nonlinearLast = await readVtkFile(path.join(s.dir, "vtk_output_nonlinear", nonlinearFolder.steps.at(-1).file));
  const uzLinear = nodalRow(linearLast, nodalField(linearLast, "DISPLACEMENT"), 4).values[2];
  const uzNonlinear = nodalRow(nonlinearLast, nodalField(nonlinearLast, "DISPLACEMENT"), 4).values[2];
  const conv = fs.existsSync(path.join(s.dir, "kkss-convergence-v2.jsonl"))
    ? fs.readFileSync(path.join(s.dir, "kkss-convergence-v2.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
    : [];
  const linearSteps = conv.filter((r) => r.event === "step" && r.stage === "linear").length;
  const nonlinearSteps = conv.filter((r) => r.event === "step" && r.stage === "nonlinear").length;
  const linearEnds = conv.filter((r) => r.event === "end" && r.stage === "linear").length;
  const nonlinearEnds = conv.filter((r) => r.event === "end" && r.stage === "nonlinear").length;
  const sameStructural = Number.isFinite(uzLinear) && Number.isFinite(uzNonlinear) && Math.abs(uzLinear - uzNonlinear) / Math.max(Math.abs(uzLinear), 1e-30) < 1e-6;
  add(
    "structural stages run through the orchestrator, write one output folder per stage and carry the stage labels",
    linearFolder.count > 0 && nonlinearFolder.count > 0 && linearSteps > 0 && nonlinearSteps > 0 && linearEnds > 0 && nonlinearEnds > 0 && sameStructural,
    {
      folders: { linear: linearFolder.count, nonlinear: nonlinearFolder.count },
      stageSteps: { linear: linearSteps, nonlinear: nonlinearSteps },
      endEvents: { linear: linearEnds, nonlinear: nonlinearEnds },
      tipUz: { linear: uzLinear, nonlinear: uzNonlinear },
      relativeDifference: Math.abs(uzLinear - uzNonlinear) / Math.max(Math.abs(uzLinear), 1e-30),
    }
  );

  // Convection-diffusion stages: uniform volumetric heating 300, 400, 500, 600
  // ... each 0.1 s step, split across two stages; the staged sequence must match
  // the single-stage reference frame by frame (one shared model carrying state).
  const stagedStages = [
    { label: "heat", solverType: "transient", analysisType: "linear", startTime: 0, endTime: 0.2 },
    { label: "hold", solverType: "transient", analysisType: "linear", startTime: 0.2, endTime: 0.4 },
  ];
  const staged = await run("57-thermal-stages", SQUARE_PARTS, thermalStageState(stagedStages));
  const single = await run("57-thermal-single", SQUARE_PARTS, thermalStageState(undefined));
  const frameMean = async (frame) => mean(Array.from(nodalField(frame.model, "TEMPERATURE").values));
  const stagedMeans = [];
  for (const sub of ["vtk_output_heat", "vtk_output_hold"]) {
    for (const f of await readVtkFrames(staged.dir, sub)) stagedMeans.push(await frameMean(f));
  }
  const singleMeans = [];
  for (const f of await readVtkFrames(single.dir)) singleMeans.push(await frameMean(f));
  const stagedMatch = stagedMeans.length === 4 && singleMeans.length === 4 && stagedMeans.every((v, i) => Math.abs(v - singleMeans[i]) <= 1e-3);
  const progression = stagedMeans.every((v, i) => i === 0 || v > stagedMeans[i - 1]);
  add(
    "convection-diffusion stages run through the orchestrator and continue the shared state",
    stagedMatch && progression && Math.abs(stagedMeans[0] - 400) < 1e-3,
    { stagedMeans, singleStageReference: singleMeans, framesInStageFolders: ["vtk_output_heat", "vtk_output_hold"] }
  );

  // Removing a SubModelPart still named by an assignment is refused by the
  // ordinary preflight assignment check.
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { preflightCase } = out("problemtype/preflight.js");
  const { structural } = out("problemtype/builtins/structural.js");
  const removed = removeSubModelPart(TETRA_MESH, "Loaded");
  const state = structuralStageState();
  const report = await preflightCase(structural, parseMdpa(removed), state, "57-removed", { quality: false });
  const missing = report.findings.find((f) => f.severity === "error" && f.code === "smp-missing" && /Loaded/.test(f.message));
  add(
    "a SubModelPart removed from the mesh is refused by the ordinary assignment check",
    report.ok === false && !!missing,
    { ok: report.ok, error: missing?.message ?? report.findings.map((f) => `${f.severity}:${f.code}:${f.message}`).join(" | ") }
  );
  return checks;
}

// ---------------------------------------------------------------------------
// Item 58 — Initial field through a real thermal solve
// ---------------------------------------------------------------------------

function initialFieldState(value, extra) {
  const { defaultCaseState } = out("problemtype/api.js");
  const { convectionDiffusion } = out("problemtype/builtins/convectionDiffusion.js");
  const s = defaultCaseState(convectionDiffusion.decl);
  s.values.problem.solverType = "transient";
  s.values.problem.analysisType = "linear";
  s.values.problem.startTime = 0;
  s.values.problem.timeStep = 1e-9;
  s.values.problem.endTime = 1e-9;
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "initialTemperature", smpPath: "Parts", values: { value } },
    { conditionId: "temperature", smpPath: "Left", values: { value: 300 } },
  ];
  s.materials = [{ smpPath: "Parts", lawId: "thermal", values: { DENSITY: 1000, CONDUCTIVITY: 1, SPECIFIC_HEAT: 1000 } }];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["TEMPERATURE"] };
  return s;
}

async function firstTemperatureFrame(caseDir) {
  const frames = await readVtkFrames(caseDir);
  if (frames.length === 0) throw new Error(`the run wrote no VTK frames in ${caseDir}`);
  const field = nodalField(frames[0].model, "TEMPERATURE");
  if (!field) throw new Error("the first output frame carries no Nodal TEMPERATURE field");
  const byId = new Map();
  for (let i = 0; i < field.ids.length; i++) byId.set(field.ids[i], field.values[i]);
  return { frame: frames[0].file, byId, coords: nodeCoords(frames[0].model) };
}

async function verify58(run) {
  const { checks, add } = passChecks();
  const expectedLinear = (x) => 300 + 10 * x;

  const exprState = initialFieldState("300 + 10*x");
  const expr = await run("58-expression", SQUARE_LEFT, exprState);
  const exprProject = parseProject(expr.dir);
  const initialProcess = (exprProject.processes.initial_conditions_process_list ?? []).find((p) => p.Parameters?.variable_name === "TEMPERATURE");
  const exprFrame = await firstTemperatureFrame(expr.dir);
  const exprErrors = [];
  let exprMaxErr = 0;
  for (let i = 0; i < exprFrame.byId.size; i++) {
    const id = [...exprFrame.byId.keys()][i];
    const [x] = exprFrame.coords.get(id);
    const err = Math.abs(exprFrame.byId.get(id) - expectedLinear(x));
    exprMaxErr = Math.max(exprMaxErr, err);
    exprErrors.push({ id, x, got: exprFrame.byId.get(id), expected: expectedLinear(x) });
  }
  add(
    "a thermal case whose initial temperature is an expression reports the linear field on its first output frame",
    initialProcess?.Parameters?.value === "300 + 10*x" && exprFrame.byId.size === 4 && exprMaxErr <= 1e-3,
    { processValue: initialProcess?.Parameters?.value, frame: exprFrame.frame, maxAbsError: exprMaxErr, values: exprErrors }
  );

  const sourceState = initialFieldState({ fieldSource: { file: "source.mdpa", field: "TEMPERATURE", match: "spatial" } });
  const source = await run("58-field-source", FINE_SQUARE_LEFT, sourceState, { "source.mdpa": SOURCE_COARSE });
  const sourceProject = parseProject(source.dir);
  const prep = JSON.parse(fs.readFileSync(path.join(source.dir, "kkss-preparation-v1.json"), "utf8"));
  const sourceStats = prep.fieldSources?.[0];
  const sourceFrame = await firstTemperatureFrame(source.dir);
  let sourceMaxErr = 0;
  const sourceErrors = [];
  for (const [id, value] of sourceFrame.byId) {
    const [x] = sourceFrame.coords.get(id);
    const err = Math.abs(value - expectedLinear(x));
    sourceMaxErr = Math.max(sourceMaxErr, err);
    sourceErrors.push({ id, x, got: value, expected: expectedLinear(x) });
  }
  const assignOmitted = (sourceProject.processes.initial_conditions_process_list ?? []).length === 0;
  add(
    "a thermal case whose initial temperature comes from a spatial field source reports the sampled linear field on its first output frame",
    sourceStats?.file === "source.mdpa" && sourceStats?.match === "spatial" && sourceStats?.covered === 9 && sourceStats?.total === 9 &&
      fs.existsSync(path.join(source.dir, "case_case.mdpa")) &&
      assignOmitted && sourceFrame.byId.size === 9 && sourceMaxErr <= 1e-3,
    {
      fieldSource: sourceStats,
      assignProcessOmitted: assignOmitted,
      caseMeshWritten: fs.existsSync(path.join(source.dir, "case_case.mdpa")),
      frame: sourceFrame.frame,
      maxAbsError: sourceMaxErr,
      values: sourceErrors,
    }
  );
  return checks;
}

// ---------------------------------------------------------------------------
// Item 68 — Thermo-mechanical one-way and two-way cases
// ---------------------------------------------------------------------------

const THERMO_E = 2e11;
const THERMO_NU = 0.3;
const THERMO_ALPHA = 1.2e-5;
const THERMO_TREF = 293.15;
const THERMO_DT = 10;

function oneWayThermalState(kind) {
  const { defaultCaseState } = out("problemtype/api.js");
  const { structural } = out("problemtype/builtins/structural.js");
  const s = defaultCaseState(structural.decl);
  s.values.problem.solverType = "static";
  s.values.problem.analysisType = "linear";
  s.values.problem.timeStep = 1;
  s.values.problem.startTime = 0;
  s.values.problem.endTime = 1;
  s.materials = [{
    smpPath: "Parts",
    lawId: "thermal_elastic_3d",
    values: { YOUNG_MODULUS: THERMO_E, POISSON_RATIO: THERMO_NU, THERMAL_EXPANSION_COEFFICIENT: THERMO_ALPHA, REFERENCE_TEMPERATURE: THERMO_TREF },
  }];
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "temperature", smpPath: "Parts", values: { value: THERMO_TREF + THERMO_DT } },
    { conditionId: "displacement", smpPath: "X0", values: { value: [0, 0, 0], constrained: [true, false, false] } },
    { conditionId: "displacement", smpPath: "Y0", values: { value: [0, 0, 0], constrained: [false, true, false] } },
    { conditionId: "displacement", smpPath: "Z0", values: { value: [0, 0, 0], constrained: [false, false, true] } },
    ...(kind === "clamped" ? [{ conditionId: "displacement", smpPath: "XL", values: { value: [0, 0, 0], constrained: [true, false, false] } }] : []),
  ];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT", "REACTION"] };
  return s;
}

function twoWayState() {
  const { defaultCaseState } = out("problemtype/api.js");
  const { thermoMechanical } = out("problemtype/builtins/thermoMechanical.js");
  const s = defaultCaseState(thermoMechanical.decl);
  s.values.problem.timeStep = 1e10;
  s.values.problem.startTime = 0;
  s.values.problem.endTime = 1e10;
  s.values.structure.s_solverType = "static";
  s.values.structure.s_analysisType = "linear";
  s.values.thermal.t_solverType = "stationary";
  s.values.thermal.t_analysisType = "non_linear";
  s.assignments = [
    { conditionId: "s_parts", smpPath: "Parts", values: {} },
    { conditionId: "s_displacement", smpPath: "X0", values: { value: [0, 0, 0], constrained: [true, false, false] } },
    { conditionId: "s_displacement", smpPath: "Y0", values: { value: [0, 0, 0], constrained: [false, true, false] } },
    { conditionId: "s_displacement", smpPath: "Z0", values: { value: [0, 0, 0], constrained: [false, false, true] } },
    { conditionId: "t_parts", smpPath: "Parts", values: {} },
    { conditionId: "t_temperature", smpPath: "X0", values: { value: 300 } },
    { conditionId: "t_temperature", smpPath: "XL", values: { value: 400 } },
  ];
  s.materials = [
    {
      smpPath: "Parts",
      lawId: "s_thermal_elastic_3d",
      values: { YOUNG_MODULUS: THERMO_E, POISSON_RATIO: THERMO_NU, THERMAL_EXPANSION_COEFFICIENT: THERMO_ALPHA, REFERENCE_TEMPERATURE: THERMO_TREF, DENSITY: 7850 },
    },
    { smpPath: "Parts", lawId: "t_thermal", values: { DENSITY: 1000, CONDUCTIVITY: 50, SPECIFIC_HEAT: 1000 } },
  ];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT", "TEMPERATURE"] };
  return s;
}

async function verify68(run) {
  const { checks, add } = passChecks();
  const mesh = boxBarMesh({ L: 1, h: 0.1, nx: 4 });
  const strain = THERMO_ALPHA * THERMO_DT;
  const expectedStress = THERMO_E * strain;

  const free = await run("68-free-bar", mesh, oneWayThermalState("free"));
  const freeModel = (await readVtkFrames(free.dir)).at(-1).model;
  const freeU = nodalField(freeModel, "DISPLACEMENT");
  const freeS = nodalField(freeModel, "VON_MISES_STRESS");
  const freeCoords = nodeCoords(freeModel);
  let freeStrainErr = 0;
  let freeAxial = 0;
  for (let r = 0; r < freeU.ids.length; r++) {
    const [x, y, z] = freeCoords.get(freeU.ids[r]);
    const u = Array.from(freeU.values.subarray(r * 3, (r + 1) * 3));
    if (x > 0) freeStrainErr = Math.max(freeStrainErr, Math.abs(u[0] / x - strain) / strain);
    if (y > 0) freeStrainErr = Math.max(freeStrainErr, Math.abs(u[1] / y - strain) / strain);
    if (z > 0) freeStrainErr = Math.max(freeStrainErr, Math.abs(u[2] / z - strain) / strain);
    if (Math.abs(x - 1) < 1e-12) freeAxial = u[0];
  }
  let freeStressMax = 0;
  for (const v of freeS.values) freeStressMax = Math.max(freeStressMax, Math.abs(v));
  add(
    "a free thermal-elastic bar expands at αΔT with zero stress",
    freeStrainErr <= 1e-5 && freeStressMax <= 1e-6 * expectedStress && Math.abs(freeAxial - strain) / strain <= 1e-5,
    {
      alphaDeltaT: strain,
      maxRelativeStrainError: freeStrainErr,
      axialTipDisplacement: freeAxial,
      expectedAxial: strain,
      maxAbsVonMisesStress: freeStressMax,
      stressRelativeToEAlphaDeltaT: freeStressMax / expectedStress,
    }
  );

  const clamped = await run("68-clamped-bar", mesh, oneWayThermalState("clamped"));
  const clampedModel = (await readVtkFrames(clamped.dir)).at(-1).model;
  const clampedS = nodalField(clampedModel, "VON_MISES_STRESS");
  const stressValues = Array.from(clampedS.values);
  const maxStressErr = Math.max(...stressValues.map((v) => Math.abs(Math.abs(v) - expectedStress) / expectedStress));
  add(
    "a clamped thermal-elastic bar reads |σ| = EαΔT within 1 %",
    maxStressErr <= 0.01,
    {
      expectedStress,
      minStress: Math.min(...stressValues),
      maxStress: Math.max(...stressValues),
      maxRelativeError: maxStressErr,
    }
  );

  // A material without an expansion coefficient (a plain elastic law on the
  // thermo-mechanical problemtype) is refused by name.
  const { generateCase } = out("problemtype/generate.js");
  const { thermoMechanical } = out("problemtype/builtins/thermoMechanical.js");
  const { parseMdpa } = out("parser/mdpaParser.js");
  const bad = twoWayState();
  bad.materials[0] = { smpPath: "Parts", lawId: "s_linear_elastic_3d", values: { YOUNG_MODULUS: THERMO_E, POISSON_RATIO: THERMO_NU } };
  let refusal = "";
  try {
    await generateCase(thermoMechanical, parseMdpa(mesh), bad, "thermo-refusal");
  } catch (e) {
    refusal = e instanceof Error ? e.message : String(e);
  }
  add(
    "a thermo-mechanical material without a thermal expansion coefficient is refused by name",
    /Thermal constitutive law/.test(refusal) && /THERMAL_EXPANSION_COEFFICIENT/.test(refusal),
    { refusal: refusal.split("\n")[0] }
  );

  const two = twoWayState();
  const { preflightCase } = out("problemtype/preflight.js");
  const pre = await preflightCase(thermoMechanical, parseMdpa(mesh), two, "68-preflight", { quality: false });
  const twoRun = await run("68-two-way", mesh, two);
  const twoModel = (await readVtkFrames(twoRun.dir)).at(-1).model;
  const T = nodalField(twoModel, "TEMPERATURE");
  const U = nodalField(twoModel, "DISPLACEMENT");
  const coords = nodeCoords(twoModel);
  let maxTErr = 0;
  for (let r = 0; r < T.ids.length; r++) {
    const [x] = coords.get(T.ids[r]);
    maxTErr = Math.max(maxTErr, Math.abs(T.values[r] - (300 + 100 * x)));
  }
  const tipUx = [];
  for (let r = 0; r < U.ids.length; r++) {
    const [x] = coords.get(U.ids[r]);
    if (Math.abs(x - 1) < 1e-12) tipUx.push(U.values[r * 3]);
  }
  const tipUxMean = mean(tipUx);
  const expectedTip = THERMO_ALPHA * ((300 - THERMO_TREF) * 1 + 0.5 * 100 * 1);
  const tipErr = Math.abs(tipUxMean - expectedTip) / expectedTip;
  add(
    "the two-way staggered thermo-mechanical case preflights clean and solves the steady linear temperature and expansion",
    pre.ok === true && pre.counts.error === 0 && maxTErr <= 0.01 && tipUx.length > 0 && tipErr <= 0.01 && !!U && !!T,
    {
      preflight: { ok: pre.ok, errors: pre.counts.error, warnings: pre.counts.warning },
      maxTemperatureError: maxTErr,
      expectedTemperatureAtX: "300 + 100*x",
      tipUxMean,
      expectedTipUx: expectedTip,
      tipRelativeError: tipErr,
      tipUxNodes: tipUx.length,
      seconds: twoRun.seconds,
    }
  );
  return checks;
}

// ---------------------------------------------------------------------------
// Item 108 — Still air plate correlations
// ---------------------------------------------------------------------------

const STILL_AIR_AMBIENT = 300;
const STILL_AIR_POWER = 5;
const STILL_AIR_EMISSIVITY = 0.9;
const STILL_AIR_SIGMA = 5.670374419e-8;

function plateState(info, { radiation, steps = 15, ambient = STILL_AIR_AMBIENT }) {
  const { defaultCaseState } = out("problemtype/api.js");
  const { convectionDiffusion } = out("problemtype/builtins/convectionDiffusion.js");
  const s = defaultCaseState(convectionDiffusion.decl);
  s.values.problem.solverType = "stationary";
  s.values.problem.analysisType = radiation ? "non_linear" : "linear";
  s.values.problem.startTime = 0;
  s.values.problem.timeStep = 1;
  s.values.problem.endTime = steps;
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    // Starting a little above ambient gives the natural-convection correlation a
    // positive Ra on the first fixed-point step; at exactly ΔT = 0 the correlation
    // is zero and a radiation-free pure-flux system would be singular.
    { conditionId: "initialTemperature", smpPath: "Parts", values: { value: ambient + 1 } },
    { conditionId: "heatFlux", smpPath: "Parts", values: { value: STILL_AIR_POWER / info.volume } },
    {
      conditionId: "thermalFace",
      smpPath: "Faces",
      values: {
        ambientTemperature: ambient,
        addRadiation: radiation,
        emissivity: radiation ? STILL_AIR_EMISSIVITY : 0,
        addConvection: true,
        convectionCoefficient: 5,
        stillAir: true,
        gravity: [0, -9.81, 0],
      },
    },
  ];
  s.materials = [{ smpPath: "Parts", lawId: "thermal", values: { DENSITY: 1000, CONDUCTIVITY: 400, SPECIFIC_HEAT: 1000 } }];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["TEMPERATURE"] };
  return s;
}

function stillAirFaceClasses(orientation) {
  const A = 0.1 * 0.1 * 2 + 0.1 * 0.002 * 4; // total surface area = 0.0208 m²
  if (orientation === "vertical") {
    // 100 × 100 mm faces and the two x sides vertical (L = 0.1 m); the two
    // 0.1 × 0.002 m edges horizontal (L = A/P).
    return {
      area: A,
      faces: [
        { area: 2 * 0.1 * 0.1 + 2 * 0.1 * 0.002, char: 0.1, cls: "vertical" },
        { area: 0.1 * 0.002, char: (0.1 * 0.002) / (2 * (0.1 + 0.002)), cls: "horizontalUp" },
        { area: 0.1 * 0.002, char: (0.1 * 0.002) / (2 * (0.1 + 0.002)), cls: "horizontalDown" },
      ],
    };
  }
  // The plate laid flat (tilted 90°): the two 100 × 100 mm faces are horizontal
  // (L = A/P = 0.1²/(2·0.2) = 0.025 m) and the four 0.1 × 0.002 m edges vertical
  // (L = gravity extent = 0.002 m).
  return {
    area: A,
    faces: [
      { area: 0.1 * 0.1, char: (0.1 * 0.1) / (2 * (0.1 + 0.1)), cls: "horizontalUp" },
      { area: 0.1 * 0.1, char: (0.1 * 0.1) / (2 * (0.1 + 0.1)), cls: "horizontalDown" },
      { area: 4 * 0.1 * 0.002, char: 0.002, cls: "vertical" },
    ],
  };
}

function stillAirHand(orientation, radiation) {
  const { airProperties, nusselt } = out("parser/stillAir.js");
  const { faces, area } = stillAirFaceClasses(orientation);
  const hAt = (T) => {
    const film = 0.5 * (T + STILL_AIR_AMBIENT);
    const p = airProperties(film);
    const beta = 1 / film;
    let weighted = 0;
    let areaSum = 0;
    for (const f of faces) {
      const ra = (9.81 * beta * Math.abs(T - STILL_AIR_AMBIENT) * f.char ** 3) / (p.nu * p.alpha);
      const nu = nusselt(f.cls, ra, p.pr, 0);
      const h = (nu * p.k) / f.char;
      weighted += f.area * h;
      areaSum += f.area;
    }
    return weighted / areaSum;
  };
  let lo = STILL_AIR_AMBIENT;
  let hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const q = hAt(mid) * area * (mid - STILL_AIR_AMBIENT) +
      (radiation ? STILL_AIR_EMISSIVITY * STILL_AIR_SIGMA * area * (mid ** 4 - STILL_AIR_AMBIENT ** 4) : 0);
    if (q < STILL_AIR_POWER) lo = mid;
    else hi = mid;
  }
  const T = (lo + hi) / 2;
  return { T, h: hAt(T), area: faces.reduce((s, f) => s + f.area, 0) };
}

async function verify108(run) {
  const { checks, add } = passChecks();
  const area = stillAirFaceClasses("vertical").area;
  const cases = [
    { label: "vertical-no-radiation", dims: [0.1, 0.1, 0.002], orientation: "vertical", radiation: false },
    { label: "vertical-radiation", dims: [0.1, 0.1, 0.002], orientation: "vertical", radiation: true },
    { label: "flat-no-radiation", dims: [0.1, 0.002, 0.1], orientation: "flat", radiation: false },
    { label: "flat-radiation", dims: [0.1, 0.002, 0.1], orientation: "flat", radiation: true },
  ];
  const handByKey = {};
  for (const c of cases) {
    const info = hexPlateMesh(...c.dims);
    const r = await run(`108-${c.label}`, info.text, plateState(info, { radiation: c.radiation }));
    const model = (await readVtkFrames(r.dir)).at(-1).model;
    const T = nodalField(model, "TEMPERATURE");
    const solverT = mean(Array.from(T.values));
    const qRad = c.radiation ? STILL_AIR_EMISSIVITY * STILL_AIR_SIGMA * area * (solverT ** 4 - STILL_AIR_AMBIENT ** 4) : 0;
    const hSolver = (STILL_AIR_POWER - qRad) / (area * (solverT - STILL_AIR_AMBIENT));
    const hand = stillAirHand(c.orientation, c.radiation);
    handByKey[`${c.orientation}:${c.radiation}`] = hand;
    const dT = Math.abs(solverT - hand.T);
    const dh = Math.abs(hSolver - hand.h);
    let switchOk = true;
    let verticalReference = undefined;
    if (c.orientation === "flat") {
      const verticalHand = stillAirHand("vertical", c.radiation);
      verticalReference = verticalHand;
      switchOk = Math.abs(hand.h - verticalHand.h) > 1 && Math.abs(hand.T - verticalHand.T) > 1;
    }
    add(
      c.orientation === "flat"
        ? `the plate tilted 90° (${c.radiation ? "with" : "without"} radiation) reads the horizontal correlations`
        : `the vertical plate ${c.radiation ? "with" : "without"} radiation matches the hand calculation of the correlations`,
      dT <= 0.1 && dh <= 0.1 && switchOk,
      {
        solverMeanTemperatureK: solverT,
        handTemperatureK: hand.T,
        temperatureDifferenceK: dT,
        solverMeanH: hSolver,
        handMeanH: hand.h,
        meanHDifference: dh,
        ...(verticalReference ? { verticalBranchHandTemperatureK: verticalReference.T, verticalBranchHandMeanH: verticalReference.h } : {}),
        steps: 15,
        seconds: r.seconds,
      }
    );
  }
  return checks;
}

// ---------------------------------------------------------------------------
// Item 109 — Thermal contact layer
// ---------------------------------------------------------------------------

function contactLayerState({ layer = true, resistance = 0.01, thickness = 0.001 } = {}) {
  const { defaultCaseState } = out("problemtype/api.js");
  const { convectionDiffusion } = out("problemtype/builtins/convectionDiffusion.js");
  const s = defaultCaseState(convectionDiffusion.decl);
  s.values.problem.solverType = "stationary";
  s.values.problem.analysisType = "linear";
  s.values.problem.startTime = 0;
  s.values.problem.timeStep = 1;
  s.values.problem.endTime = 1;
  s.assignments = [
    { conditionId: "parts", smpPath: "A", values: {} },
    { conditionId: "parts", smpPath: "B", values: {} },
    ...(layer ? [{ conditionId: "contactResistance", smpPath: "A", values: { partnerPart: "B", thickness, resistance } }] : []),
    { conditionId: "temperature", smpPath: "Left", values: { value: 300 } },
    { conditionId: "temperature", smpPath: "Right", values: { value: 400 } },
  ];
  s.materials = [
    { smpPath: "A", lawId: "thermal", values: { DENSITY: 1000, CONDUCTIVITY: 50, SPECIFIC_HEAT: 1000 } },
    { smpPath: "B", lawId: "thermal", values: { DENSITY: 1000, CONDUCTIVITY: 50, SPECIFIC_HEAT: 1000 } },
  ];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["TEMPERATURE"] };
  return s;
}

async function verify109(run) {
  const { checks, add } = passChecks();
  const mesh = twoBlockTetMesh();
  const k = 50;
  const thickness = 0.001;
  const resistance = 0.01;
  const deltaT = 100;
  const area = 1; // unit cross-section, per unit depth in 1D series conduction

  const layer = await run("109-contact-layer", mesh, contactLayerState({ layer: true, resistance, thickness }));
  const layerModel = (await readVtkFrames(layer.dir)).at(-1).model;
  const layerT = nodalField(layerModel, "TEMPERATURE");
  const layerCoords = nodeCoords(layerModel);
  const materials = JSON.parse(fs.readFileSync(path.join(layer.dir, "ConvectionDiffusionMaterials.json"), "utf8"));
  const layerMaterial = materials.properties.find((p) => /AContactLayer$/.test(p.model_part_name));
  const L1 = 1;
  const L2 = 2 - (1 + thickness); // B runs from 1 + t (the moved copies) to its far face at x = 2
  const resistanceTotal = L1 / (k * area) + resistance / area + L2 / (k * area);
  const qAnalytic = deltaT / resistanceTotal;
  const T_A = (x) => 300 + (qAnalytic / k) * x;
  const T_B = (x) => 400 - (qAnalytic / k) * (2 - x);
  let maxTempErr = 0;
  let T_Ainterface = 0;
  let T_Binterface = 0;
  let nA = 0;
  let nB = 0;
  for (let r = 0; r < layerT.ids.length; r++) {
    const [x] = layerCoords.get(layerT.ids[r]);
    const inB = x > 1 + thickness * 0.5;
    const expect = inB ? T_B(x) : T_A(x);
    maxTempErr = Math.max(maxTempErr, Math.abs(layerT.values[r] - expect));
    if (!inB && Math.abs(x - 1) < 1e-5) {
      T_Ainterface += layerT.values[r];
      nA++;
    }
    if (inB && Math.abs(x - (1 + thickness)) < 1e-5) {
      T_Binterface += layerT.values[r];
      nB++;
    }
  }
  T_Ainterface /= Math.max(1, nA);
  T_Binterface /= Math.max(1, nB);
  const qMeasured = (T_Binterface - T_Ainterface) / resistance;
  const qError = Math.abs(qMeasured - qAnalytic) / qAnalytic;
  const layerConductivity = layerMaterial?.Material?.Variables?.CONDUCTIVITY;
  add(
    "two blocks in series with a contact resistance carry ΔT/(L₁/k₁A + R/A + L₂/k₂A) within 1 %",
    layerMaterial !== undefined && Math.abs(layerConductivity - thickness / resistance) <= 1e-12 && nA > 0 && nB > 0 &&
      qError <= 0.01 && maxTempErr <= 0.1,
    {
      layerMaterialPart: layerMaterial?.model_part_name,
      layerConductivity,
      expectedLayerConductivity: thickness / resistance,
      analyticHeatFlux: qAnalytic,
      measuredHeatFlux: qMeasured,
      relativeHeatFluxError: qError,
      interfaceTemperatures: { A: T_Ainterface, B: T_Binterface, drop: T_Binterface - T_Ainterface },
      maxTemperatureError: maxTempErr,
      L1,
      L2,
      seconds: layer.seconds,
    }
  );

  // R = 0 is the perfect-contact limit: two blocks sharing their interface nodes
  // (no layer assignment) reproduce the linear conduction profile to output
  // precision.
  const conforming = await run("109-perfect-contact", mesh, contactLayerState({ layer: false }));
  const confModel = (await readVtkFrames(conforming.dir)).at(-1).model;
  const confT = nodalField(confModel, "TEMPERATURE");
  const confCoords = nodeCoords(confModel);
  const qPerfect = deltaT / ((1 + 1) / (k * area));
  let maxConfErr = 0;
  for (let r = 0; r < confT.ids.length; r++) {
    const [x] = confCoords.get(confT.ids[r]);
    maxConfErr = Math.max(maxConfErr, Math.abs(confT.values[r] - (300 + (qPerfect / k) * x)));
  }
  add(
    "the R = 0 perfect-contact limit reproduces linear conduction to round-off",
    maxConfErr <= 1e-3,
    {
      analyticHeatFlux: qPerfect,
      maxTemperatureError: maxConfErr,
      toleranceK: 1e-3,
      seconds: conforming.seconds,
    }
  );

  const { planCaseMesh } = out("problemtype/caseMesh.js");
  const { convectionDiffusion } = out("problemtype/builtins/convectionDiffusion.js");
  const { parseMdpa } = out("parser/mdpaParser.js");
  let refusal = "";
  try {
    planCaseMesh(convectionDiffusion, parseMdpa(mesh), contactLayerState({ layer: true, resistance: 0, thickness }), "contact-zero", true);
  } catch (e) {
    refusal = e instanceof Error ? e.message : String(e);
  }
  add(
    "a contact resistance layer with R = 0 is refused by name (R = 0 is the conforming perfect-contact case)",
    /resistance must be greater than zero/.test(refusal),
    { refusal: refusal.split("\n")[0] }
  );
  return checks;
}

async function main() {
  const argv = process.argv.slice(2);
  let opts;
  try {
    opts = args(argv);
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
  const root = opts.outDir ? path.resolve(opts.outDir) : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-thermal-"));
  fs.mkdirSync(root, { recursive: true });
  const python = opts.python || "python3";
  const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
  const { computeKratosEnv } = out("problemtype/kratosEnv.js");
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: opts.install ?? "", extraEnv: {}, base: {} });
  let probe = { missing: [], unavailable: undefined };
  const requiredApps = ["StructuralMechanicsApplication", "ConvectionDiffusionApplication", "LinearSolversApplication", "ConstitutiveLawsApplication"];
  try {
    probe = await probeKratosApplications({ python, envDelta, applications: requiredApps, cwd: root, timeoutMs: 60000 });
  } catch (e) {
    probe = { missing: [], unavailable: String(e.message ?? e) };
  }
  if (probe.missing.includes("KratosMultiphysics") || probe.unavailable || requiredApps.some((app) => probe.missing.includes(app))) {
    console.log(JSON.stringify({ status: "environment-error", python, probe }, null, 2));
    console.error(
      probe.unavailable
        ? `cannot probe Kratos (${probe.unavailable}); pass --python/--install for a Python with KratosMultiphysics, StructuralMechanicsApplication, ConvectionDiffusionApplication, LinearSolversApplication and ConstitutiveLawsApplication.`
        : `Kratos installation lacks ${probe.missing.join(", ")}; pass --python/--install with those applications.`
    );
    process.exitCode = 2;
    return;
  }
  const runners = { "57": verify57, "58": verify58, "68": verify68, "108": verify108, "109": verify109 };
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
  writeFile(path.join(root, "verify-thermal.json"), JSON.stringify({ python, install: opts.install, probe, results }, null, 2) + "\n");
  console.log(`report: ${path.join(root, "verify-thermal.json")}`);
  process.exitCode = results.some((r) => r.status === "fail") ? 1 : 0;
}

await main();
