#!/usr/bin/env node
// Verification harness for the optimization and ROM acceptance slices
// (former roadmap items 77 and 18):
//   - item 77: a shape optimization case with MeshMovingApplication's
//     structural-similarity mesh motion runs through caseRun, lowers the mass
//     objective, and its design-field frames report no inverted element
//     through item 46's aleQualitySeries; the same step with design-surface-
//     only motion inverts elements; an RBF-enhanced Galerkin ROM case trains
//     and runs with the current Kratos master RomApplication; and missing
//     MeshMovingApplication/TensorFlow imports are refused by name.
//   - item 18: one optimization run per control (material, thickness, shape,
//     SIMP) through caseRun with their projection/filter/damping keys, design-
//     field naming and case_optimization reader; one ROM run per physics
//     (structural with HROM, thermal, fluid, potential flow) checking
//     singular values, HROM ids/weights, restored materials/assignments and
//     rom_data under the expected folder; and a cooperative stop of a long
//     optimization and ROM run that finalizes cleanly and reads stopped/partial.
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
    item: "all",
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
    else if (a === "--item") o.item = argv[++i];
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

// ---- Item 18 meshes and states ----

// 4x2 shell quad strip [0,1] x [0,0.5]; all quads are loaded by surface
// pressure and the left edge is supported. Shell thickness is the control.
function shellQuadMesh() {
  const nx = 4, ny = 2, w = 1, h = 0.5;
  const id = (i, j) => 1 + i + (nx + 1) * j;
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) lines.push(`${id(i, j)} ${(w * i) / nx} ${(h * j) / ny} 0`);
  lines.push("End Nodes", "Begin Elements Element2D4N");
  let eid = 1;
  const elems = [];
  const quads = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    lines.push(`${eid} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, j + 1)} ${id(i, j + 1)}`);
    elems.push(eid++);
    quads.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
  }
  lines.push("End Elements", "Begin Conditions SurfaceLoadCondition3D4N");
  let cid = 1;
  const conds = [];
  for (const q of quads) {
    lines.push(`${cid} 0 ${q.join(" ")}`);
    conds.push(cid++);
  }
  lines.push("End Conditions");
  const all = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) all.push(id(i, j));
  const support = Array.from({ length: ny + 1 }, (_, j) => id(0, j));
  const part = (name, nodes, elemIds, condIds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes?.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elemIds?.length) a.push("  Begin SubModelPartElements", ...elemIds.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (condIds?.length) a.push("  Begin SubModelPartConditions", ...condIds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  lines.push(part("Solid", all, elems), part("Support", support), part("Load", all, null, conds));
  return lines.join("\n");
}

// 4x1x1 box of 8-node hexahedra [0,1] x [0,0.2] x [0,0.2].
function boxHexMesh() {
  const nx = 4, ny = 1, nz = 1, lx = 1, ly = 0.2, lz = 0.2;
  const id = (i, j, k) => 1 + i + (nx + 1) * (j + (ny + 1) * k);
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) lines.push(`${id(i, j, k)} ${(lx * i) / nx} ${(ly * j) / ny} ${(lz * k) / nz}`);
  lines.push("End Nodes", "Begin Elements Element3D8N");
  let eid = 1;
  const elems = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    lines.push(`${eid} 0 ${id(i, j, k)} ${id(i + 1, j, k)} ${id(i + 1, j + 1, k)} ${id(i, j + 1, k)} ${id(i, j, k + 1)} ${id(i + 1, j, k + 1)} ${id(i + 1, j + 1, k + 1)} ${id(i, j + 1, k + 1)}`);
    elems.push(eid++);
  }
  lines.push("End Elements", "Begin Conditions SurfaceLoadCondition3D4N");
  const conds = { Support: [], Load: [] };
  let cid = 1;
  const addCond = (part, a, b, c, d) => {
    lines.push(`${cid} 0 ${a} ${b} ${c} ${d}`);
    conds[part].push(cid++);
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    addCond("Support", id(0, j, k), id(0, j + 1, k), id(0, j + 1, k + 1), id(0, j, k + 1));
    addCond("Load", id(nx, j, k), id(nx, j + 1, k), id(nx, j + 1, k + 1), id(nx, j, k + 1));
  }
  lines.push("End Conditions");
  const all = [];
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) all.push(id(i, j, k));
  const support = [];
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) support.push(id(0, j, k));
  const load = [];
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) load.push(id(nx, j, k));
  const part = (name, nodes, elemIds, condIds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elemIds?.length) a.push("  Begin SubModelPartElements", ...elemIds.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (condIds?.length) a.push("  Begin SubModelPartConditions", ...condIds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  lines.push(part("Solid", all, elems), part("Support", support, null, conds.Support), part("Load", load, null, conds.Load));
  return lines.join("\n");
}

// One 3D tetrahedron used by the thermal and fluid ROM physics.
const TET_MDPA = `Begin Properties 0
End Properties
Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
End Elements
Begin Conditions SurfaceCondition3D3N
1 0 2 3 4
End Conditions
Begin SubModelPart Solid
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
Begin SubModelPart Support
  Begin SubModelPartNodes
  1
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Load
  Begin SubModelPartNodes
  2
  3
  4
  End SubModelPartNodes
  Begin SubModelPartConditions
  1
  End SubModelPartConditions
End SubModelPart
`;

// 2D triangular square [0,2] x [0,2] with the whole boundary as Far. The
// potential-flow far-field process needs a closed boundary, unlike a single
// loaded face (which made the incompressible skyline factorization singular).
function triangleSquareMesh() {
  const nx = 4, ny = 4, w = 2, h = 2;
  const id = (i, j) => 1 + i + (nx + 1) * j;
  const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) lines.push(`${id(i, j)} ${(w * i) / nx} ${(h * j) / ny} 0`);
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
  const conds = [];
  const addEdge = (p, q) => {
    lines.push(`${cid} 0 ${p} ${q}`);
    conds.push(cid++);
  };
  for (let i = 0; i < nx; i++) addEdge(id(i, 0), id(i + 1, 0));
  for (let i = 0; i < nx; i++) addEdge(id(i + 1, ny), id(i, ny));
  for (let j = 0; j < ny; j++) addEdge(id(0, j), id(0, j + 1));
  for (let j = 0; j < ny; j++) addEdge(id(nx, j + 1), id(nx, j));
  lines.push("End Conditions");
  const all = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) all.push(id(i, j));
  const boundary = new Set();
  for (let i = 0; i <= nx; i++) { boundary.add(id(i, 0)); boundary.add(id(i, ny)); }
  for (let j = 0; j <= ny; j++) { boundary.add(id(0, j)); boundary.add(id(nx, j)); }
  const part = (name, nodes, elemIds, condIds) => {
    const a = [`Begin SubModelPart ${name}`];
    if (nodes?.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
    if (elemIds?.length) a.push("  Begin SubModelPartElements", ...elemIds.map((x) => `  ${x}`), "  End SubModelPartElements");
    if (condIds?.length) a.push("  Begin SubModelPartConditions", ...condIds.map((x) => `  ${x}`), "  End SubModelPartConditions");
    a.push("End SubModelPart");
    return a.join("\n");
  };
  lines.push(part("Solid", all, elems), part("Far", [...boundary], null, conds));
  return lines.join("\n");
}

function optControlState(type, name, parts, values, algorithm, base, material) {
  const { optimization, OPTIMIZATION_COLLECTIONS } = out("problemtype/builtins/optimization.js");
  const { newEntry } = out("problemtype/collections.js");
  const s = baseStructural(optimization.decl);
  if (base?.problem) s.values.problem = { ...s.values.problem, ...base.problem };
  if (base?.assignments) s.assignments = base.assignments;
  if (material) s.materials = [material];
  const entry = newEntry(OPTIMIZATION_COLLECTIONS.find((c) => c.id === "controls"), type, name);
  entry.parts = parts;
  Object.assign(entry.values, values);
  s.collections = { ...s.collections, controls: [entry] };
  s.values.algorithm = {
    ...s.values.algorithm,
    algorithmType: "algorithm_steepest_descent",
    objectiveType: "minimization",
    lsType: "const_step",
    gradientScaling: "inf_norm",
    writeDesignFields: true,
    designFieldsFormat: "ascii",
    optimizationEchoLevel: 0,
    ...algorithm,
  };
  return s;
}

function materialControlState() {
  return optControlState(
    "material",
    "material_control",
    ["Solid"],
    { variable: "YOUNG_MODULUS" },
    { objectiveResponse: "strain_energy", maxIter: 3, initStep: 1e4 },
    { problem: { solverType: "static", analysisType: "linear", elementBase: "SmallDisplacementElement", echoLevel: 0 } },
    { smpPath: "Solid", lawId: "linear_elastic_3d", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e6, POISSON_RATIO: 0.3 } }
  );
}

function thicknessControlState() {
  return optControlState(
    "thickness",
    "thickness_control",
    ["Solid"],
    { physicalThicknesses: [0.005, 0.011] },
    { objectiveResponse: "mass", maxIter: 3, initStep: 0.005 },
    { problem: { solverType: "static", analysisType: "linear", elementBase: "MITCThickShellElement", echoLevel: 0 } },
    { smpPath: "Solid", lawId: "shell", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 0.01 } }
  );
}

function shapeControlState() {
  const s = optimizationState("none");
  s.values.algorithm = {
    ...s.values.algorithm,
    objectiveResponse: "mass",
    objectiveType: "minimization",
    maxIter: 3,
    initStep: 0.25,
    writeDesignFields: true,
    designFieldsFormat: "ascii",
    optimizationEchoLevel: 0,
  };
  return s;
}

function simpControlState() {
  return optControlState(
    "simp",
    "topology",
    ["Solid"],
    {},
    { objectiveResponse: "strain_energy", maxIter: 3, initStep: 0.01 },
    { problem: { solverType: "static", analysisType: "linear", elementBase: "SmallDisplacementElement", echoLevel: 0 } },
    { smpPath: "Solid", lawId: "linear_elastic_3d", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3 } }
  );
}

function romWithParameter(state, name, target, min, max, romOverrides = {}, sampling = {}) {
  const { ROM_PARAMETERS } = out("problemtype/builtins/rom.js");
  const { newEntry } = out("problemtype/collections.js");
  const parameter = newEntry(ROM_PARAMETERS, "range", name);
  Object.assign(parameter.values, { target, min, max });
  state.collections = { ...state.collections, parameters: [parameter] };
  state.values.rom = {
    ...state.values.rom,
    romTrainStages: "ROM",
    romTestStages: "none",
    romProjection: "galerkin",
    typeOfDecoder: "linear",
    romSvdTolerance: 1e-6,
    romPrintSingularValues: true,
    romSaveVtk: true,
    ...romOverrides,
  };
  state.values.sampling = {
    ...state.values.sampling,
    sampleMethod: "lhs",
    sampleTest: 0,
    sampleSeed: 1,
    ...sampling,
  };
  return state;
}

function romStructuralState() {
  const { romStructural } = out("problemtype/builtins/rom.js");
  const s = baseStructural(romStructural.decl);
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
  return romWithParameter(
    s,
    "young",
    "material:Solid/YOUNG_MODULUS",
    1e11,
    3e11,
    { romTrainStages: "ROM_HROM" },
    { sampleTrain: 4 }
  );
}

function romThermalState() {
  const { romThermal } = out("problemtype/builtins/rom.js");
  const { defaultCaseState } = out("problemtype/api.js");
  const s = defaultCaseState(romThermal.decl);
  s.assignments = [
    { conditionId: "parts", smpPath: "Solid", values: {} },
    { conditionId: "temperature", smpPath: "Support", values: { value: 300 } },
  ];
  s.materials = [{ smpPath: "Solid", lawId: "thermal", values: {} }];
  return romWithParameter(s, "temp", "assignment:temperature@Support/value", 280, 320, {}, { sampleTrain: 3 });
}

function romFluidState() {
  const { romFluid } = out("problemtype/builtins/rom.js");
  const { defaultCaseState } = out("problemtype/api.js");
  const s = defaultCaseState(romFluid.decl);
  s.assignments = [
    { conditionId: "parts", smpPath: "Solid", values: {} },
    { conditionId: "inlet", smpPath: "Load", values: { modulus: 2 } },
  ];
  s.materials = [{ smpPath: "Solid", lawId: "newtonian_3d", values: {} }];
  return romWithParameter(s, "speed", "assignment:inlet@Load/modulus", 1, 3, {}, { sampleTrain: 3 });
}

function romPotentialFlowState() {
  const { romPotentialFlow } = out("problemtype/builtins/rom.js");
  const { defaultCaseState } = out("problemtype/api.js");
  const s = defaultCaseState(romPotentialFlow.decl);
  s.values.problem = { ...s.values.problem, formulation: "incompressible" };
  s.assignments = [
    { conditionId: "parts", smpPath: "Solid", values: {} },
    { conditionId: "farField", smpPath: "Far", values: { machInfinity: 0.1 } },
  ];
  return romWithParameter(s, "mach", "assignment:farField@Far/machInfinity", 0.05, 0.2, {}, { sampleTrain: 3 });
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitTerminalStatus(caseStatus, meshPath, timeoutMs = 30000) {
  const started = Date.now();
  let status = await caseStatus({ meshPath });
  while ((status.status === "running" || status.status === "detached") && Date.now() - started < timeoutMs) {
    await sleep(50);
    status = await caseStatus({ meshPath });
  }
  return status;
}

async function verify18(run, ctx) {
  const { checks, add } = passChecks();
  const { caseRun, caseStop, caseStatus, caseOptimization, caseRom } = out("mcp/tools.js");
  const { parseOptimizationSummary } = out("problemtype/optimization/summaryLog.js");
  const { readRomResults } = out("problemtype/rom/romResultsFile.js");
  const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

  // ---- One optimization run per control (material, thickness, shape, SIMP) ----
  const optCases = [
    {
      key: "material",
      stdoutName: "material_control",
      mesh: boxHexMesh(),
      state: materialControlState(),
      part: "Solid",
      objective: "strain_energy",
      check: (params, control) =>
        control?.type === "material.material_properties_control" &&
        control?.settings?.control_variable_name === "YOUNG_MODULUS" &&
        Array.isArray(params.algorithm_settings?.controls) &&
        params.algorithm_settings.controls[0] === "material_control",
      controlDetail: (control) => control?.settings?.control_variable_name,
    },
    {
      key: "thickness",
      stdoutName: "thickness_control",
      mesh: shellQuadMesh(),
      state: thicknessControlState(),
      part: "Solid",
      objective: "mass",
      check: (params, control) => {
        const s = control?.settings;
        return (
          control?.type === "thickness.shell_thickness_control" &&
          Array.isArray(s?.physical_thicknesses) &&
          s.physical_thicknesses.length === 2 &&
          s.filter_settings?.filter_type === "implicit_filter" &&
          s.thickness_projection_settings?.type === "adaptive_sigmoidal_projection" &&
          s.thickness_projection_settings?.penalty_factor === 1 &&
          typeof s.thickness_projection_settings?.initial_value === "number" &&
          typeof s.thickness_projection_settings?.max_value === "number" &&
          typeof s.thickness_projection_settings?.increase_fac === "number" &&
          typeof s.thickness_projection_settings?.update_period === "number" &&
          Array.isArray(params.algorithm_settings?.controls) &&
          params.algorithm_settings.controls[0] === "thickness_control"
        );
      },
      controlDetail: (control) => ({
        filter: control?.settings?.filter_settings?.filter_type,
        projection: control?.settings?.thickness_projection_settings?.type,
        penalty: control?.settings?.thickness_projection_settings?.penalty_factor,
        thicknesses: control?.settings?.physical_thicknesses,
      }),
    },
    {
      key: "shape",
      stdoutName: "shape_control",
      mesh: rectQuadMesh(),
      state: shapeControlState(),
      part: "Design",
      objective: "mass",
      check: (params, control) => {
        const s = control?.settings;
        const f = s?.filter_settings;
        return (
          control?.type === "shape.vertex_morphing_shape_control" &&
          f?.filter_type === "explicit_filter" &&
          f?.filter_function_type === "linear" &&
          f?.filter_radius_settings?.filter_radius === 0.4 &&
          f?.filtering_boundary_conditions?.damping_type === "nearest_entity" &&
          f?.filtering_boundary_conditions?.damping_function_type === "cosine" &&
          JSON.stringify(f?.filtering_boundary_conditions?.damped_model_part_settings?.["Structure.Support"]) === "[true,true,true]" &&
          s?.mesh_motion_solver_type === "none" &&
          Array.isArray(params.algorithm_settings?.controls) &&
          params.algorithm_settings.controls[0] === "shape_control"
        );
      },
      controlDetail: (control) => ({
        filter: control?.settings?.filter_settings?.filter_type,
        radius: control?.settings?.filter_settings?.filter_radius_settings?.filter_radius,
        damping: control?.settings?.filter_settings?.filtering_boundary_conditions?.damping_type,
      }),
    },
    {
      key: "simp",
      stdoutName: "topology",
      mesh: boxHexMesh(),
      state: simpControlState(),
      part: "Solid",
      objective: "strain_energy",
      check: (params, control) => {
        const s = control?.settings;
        return (
          control?.type === "material.simp_control" &&
          s?.filter_settings?.filter_type === "implicit_filter" &&
          s?.density_projection_settings?.type === "adaptive_sigmoidal_projection" &&
          s?.density_projection_settings?.penalty_factor === 1 &&
          s?.young_modulus_projection_settings?.type === "adaptive_sigmoidal_projection" &&
          s?.young_modulus_projection_settings?.penalty_factor === 3 &&
          Array.isArray(s?.list_of_materials) &&
          s.list_of_materials.length === 2 &&
          Array.isArray(params.algorithm_settings?.controls) &&
          params.algorithm_settings.controls[0] === "topology"
        );
      },
      controlDetail: (control) => ({
        type: control?.type,
        densityPenalty: control?.settings?.density_projection_settings?.penalty_factor,
        youngPenalty: control?.settings?.young_modulus_projection_settings?.penalty_factor,
        materials: control?.settings?.list_of_materials?.length,
      }),
    },
  ];

  for (const c of optCases) {
    const res = await run(`opt-${c.key}`, c.mesh, c.state, "optimization", ctx.main.python, ctx.main.extra);
    const params = readJson(path.join(res.dir, "optimization_parameters.json"));
    const control = params.controls?.[0];
    const summaryFile = path.join(res.dir, "summary.csv");
    const summaryText = fs.existsSync(summaryFile) ? fs.readFileSync(summaryFile, "utf8") : "";
    const parsed = parseOptimizationSummary(summaryText);
    const objectiveCol = parsed.columns.indexOf(`${c.objective}:value`);
    const first = parsed.rows.length > 0 && objectiveCol >= 0 ? Number(parsed.rows[0].cells[objectiveCol]) : NaN;
    const last = parsed.rows.length > 0 && objectiveCol >= 0 ? Number(parsed.rows[parsed.rows.length - 1].cells[objectiveCol]) : NaN;
    const vtuProcess = (params.processes?.optimization_data_processes?.output_processes ?? []).find((p) => p?.type === "optimization_problem_vtu_output_process");
    const vtuSettings = vtuProcess?.settings ?? {};
    const resultFolder = path.join(res.dir, "Optimization_Results");
    const files = fs.existsSync(resultFolder) ? fs.readdirSync(resultFolder) : [];
    const expectedVtm = new RegExp(`^Structure\\.${c.part}_0_\\d+\\.vtm$`);
    const frames = files.filter((f) => expectedVtm.test(f));
    const seriesFile = path.join(resultFolder, `Structure.${c.part}_0.vtm.series`);
    const framesFolder = path.join(resultFolder, `Structure.${c.part}_0`);
    const caseOpt = await caseOptimization({ meshPath: res.meshPath });
    const expectedSteps = parsed.rows[parsed.rows.length - 1]?.step ?? -1;
    add(
      `${c.key} control optimization runs to completion through the generated Output processes`,
      c.check(params, control) &&
        vtuSettings.file_name === "<model_part_full_name>_0" &&
        vtuSettings.output_path === "Optimization_Results" &&
        parsed.ended &&
        parsed.rows.length >= 4 &&
        expectedSteps >= 3 &&
        Number.isFinite(first) &&
        Number.isFinite(last) &&
        last < first &&
        frames.length >= 4 &&
        frames.some((f) => f.endsWith(`_${expectedSteps}.vtm`)) &&
        fs.existsSync(seriesFile) &&
        fs.existsSync(framesFolder) &&
        fs.statSync(seriesFile).size > 0 &&
        caseOpt.available === true &&
        caseOpt.summary?.verdict === "finished" &&
        caseOpt.summary?.lastStep === expectedSteps &&
        Array.isArray(caseOpt.rows) &&
        caseOpt.rowsTotal === parsed.rows.length,
      {
        control: c.controlDetail(control),
        summaryRows: parsed.rows.length,
        lastStep: expectedSteps,
        initial: first,
        final: last,
        collapsePercent: ((last - first) / Math.abs(first)) * 100,
        designFieldsFolder: vtuSettings.output_path,
        designField: vtuSettings.file_name,
        frames: frames.length,
        frameName: frames[0],
        seriesFile: path.basename(seriesFile),
        caseOptimizationVerdict: caseOpt.summary?.verdict,
        summaryChecksum: summaryText.length,
        seconds: res.seconds,
      }
    );
  }

  // ---- One ROM case per physics: structural (ROM+HROM), thermal, fluid, potential flow ----
  const romCases = [
    {
      key: "structural",
      problemtype: "romStructural",
      mesh: rectQuadMesh(),
      state: romStructuralState(),
      train: 4,
      startValue: "material:Solid/YOUNG_MODULUS",
      restored: (dir) => {
        const mats = readJson(path.join(dir, "StructuralMaterials.json"));
        return mats.properties?.[0]?.Material?.Variables?.YOUNG_MODULUS === 2.1e11;
      },
      restoredDetail: "StructuralMaterials.json YOUNG_MODULUS = 2.1e11",
      hrom: true,
    },
    {
      key: "thermal",
      problemtype: "romThermal",
      mesh: TET_MDPA,
      state: romThermalState(),
      train: 3,
      startValue: "assignment:temperature@Support/value",
      restored: (dir) => {
        const params = readJson(path.join(dir, "ProjectParameters.json"));
        return params.processes?.constraints_process_list?.[0]?.Parameters?.value === 300;
      },
      restoredDetail: "ProjectParameters.json temperature value = 300",
      hrom: false,
    },
    {
      key: "fluid",
      problemtype: "romFluid",
      mesh: TET_MDPA,
      state: romFluidState(),
      train: 3,
      startValue: "assignment:inlet@Load/modulus",
      restored: (dir) => {
        const params = readJson(path.join(dir, "ProjectParameters.json"));
        return params.processes?.constraints_process_list?.[0]?.Parameters?.modulus === 2;
      },
      restoredDetail: "ProjectParameters.json inlet modulus = 2",
      hrom: false,
    },
    {
      key: "potential-flow",
      problemtype: "romPotentialFlow",
      mesh: triangleSquareMesh(),
      state: romPotentialFlowState(),
      train: 3,
      startValue: "assignment:farField@Far/machInfinity",
      restored: (dir) => {
        const params = readJson(path.join(dir, "ProjectParameters.json"));
        return params.processes?.constraints_process_list?.[0]?.Parameters?.mach_infinity === 0.1;
      },
      restoredDetail: "ProjectParameters.json far-field mach_infinity = 0.1",
      hrom: false,
    },
  ];

  for (const c of romCases) {
    const res = await run(`rom-${c.key}`, c.mesh, c.state, c.problemtype, ctx.rom.python, ctx.rom.extra);
    const summaryPath = path.join(res.dir, "kkss-rom-summary-v1.json");
    const summary = fs.existsSync(summaryPath) ? readJson(summaryPath) : null;
    const results = readRomResults(res.dir);
    const mcp = await caseRom({ meshPath: res.meshPath });
    const dataDir = path.join(res.dir, "rom_data");
    const dataFiles = fs.existsSync(dataDir) ? fs.readdirSync(dataDir) : [];
    const required = ["NodeIds.npy", "RightBasisMatrix.npy", "SingularValuesVector.npy", "RomParameters.json"];
    if (c.hrom) required.push("HROM_ElementIds.npy", "HROM_ConditionIds.npy", "HROM_ElementWeights.npy", "HROM_ConditionWeights.npy");
    const filesPresent = required.every((f) => fs.existsSync(path.join(dataDir, f)) && fs.statSync(path.join(dataDir, f)).size > 0);
    const romParams = fs.existsSync(path.join(dataDir, "RomParameters.json")) ? readJson(path.join(dataDir, "RomParameters.json")) : null;
    const outputDir = path.join(res.dir, "Results", "vtk_output_ROM_Fit0");
    const outputFiles = fs.existsSync(outputDir) ? fs.readdirSync(outputDir) : [];
    const samples = readJson(path.join(res.dir, "RomSamples.json"));
    const hromOk = c.hrom
      ? summary?.hromElements > 0 &&
        summary?.hromConditions > 0 &&
        Array.isArray(results.hromElements) &&
        results.hromElements.length > 0 &&
        Array.isArray(results.hromConditions) &&
        results.hromConditions.length > 0 &&
        Array.isArray(results.hromElementWeights) &&
        results.hromElementWeights.length === results.hromElements.length &&
        Array.isArray(results.hromConditionWeights) &&
        results.hromConditionWeights.length === results.hromConditions.length &&
        Array.isArray(mcp.hromElementIds) &&
        mcp.hromElementIds.length > 0 &&
        Array.isArray(mcp.hromElementWeights) &&
        mcp.hromElementWeights.length > 0 &&
        Array.isArray(mcp.hromConditionIds) &&
        mcp.hromConditionIds.length > 0 &&
        Array.isArray(mcp.hromConditionWeights) &&
        mcp.hromConditionWeights.length > 0
      : true;
    const materialsRestored = c.restored(res.dir);
    add(
      `${c.key} ROM physics runs to completion with ${c.hrom ? "ROM and HROM" : "the Galerkin ROM"} and writes the expected files`,
      summary?.stopped === false &&
        Number(summary?.runs) > 0 &&
        summary?.projectionStrategy === "galerkin" &&
        summary?.singularValues === true &&
        Array.isArray(summary?.stagesToTrain) &&
        summary.stagesToTrain.includes("ROM") &&
        (!c.hrom || summary.stagesToTrain.includes("HROM")) &&
        romParams?.projection_strategy === "galerkin" &&
        Number(romParams?.rom_settings?.number_of_rom_dofs) > 0 &&
        filesPresent &&
        typeof results.projectionStrategy === "string" &&
        Number(results.modes) > 0 &&
        Array.isArray(results.singularValues) &&
        results.singularValues.length > 0 &&
        results.malformedProgress === 0 &&
        results.progress.length > 0 &&
        Array.isArray(results.warnings) &&
        results.warnings.length === 0 &&
        results.samples?.train === c.train &&
        Array.isArray(samples?.mu_train) &&
        samples.mu_train.length === c.train &&
        samples?.parameters?.[0]?.address === c.startValue &&
        outputFiles.length > 0 &&
        mcp.available === true &&
        mcp.rom?.stopped === false &&
        mcp.rom?.done === true &&
        mcp.rom?.modes === results.modes &&
        Array.isArray(mcp.singularValues) &&
        mcp.singularValues.length === results.singularValues.length &&
        hromOk &&
        materialsRestored,
      {
        runs: summary?.runs,
        train: summary?.train,
        stagesToTrain: summary?.stagesToTrain,
        projectionStrategy: summary?.projectionStrategy,
        modes: results.modes,
        singularValues: results.singularValues?.length,
        hromElements: results.hromElements?.length,
        hromConditions: results.hromConditions?.length,
        hromWeights: {
          elements: results.hromElementWeights?.length,
          conditions: results.hromConditionWeights?.length,
        },
        romDataFiles: dataFiles.filter((f) => fs.statSync(path.join(dataDir, f)).isFile()).sort(),
        outputFiles: outputFiles.length,
        sampleParameter: samples?.parameters?.[0]?.address,
        restored: materialsRestored,
        restoredDetail: c.restoredDetail,
        seconds: res.seconds,
      }
    );
  }

  // ---- Cooperative stop: optimization and ROM finalize cleanly and read stopped/partial ----
  {
    const state = shapeControlState();
    state.values.algorithm = { ...state.values.algorithm, maxIter: 500, writeDesignFields: false };
    const meshPath = prepareCaseDir(ctx.root, "stop-optimization", rectQuadMesh(), state);
    const dir = path.dirname(meshPath);
    await caseRun({
      meshPath,
      python: ctx.main.python,
      ...(ctx.main.extra.installPath ? { installPath: ctx.main.extra.installPath } : {}),
      ...(ctx.main.extra.extraEnv ? { extraEnv: ctx.main.extra.extraEnv } : {}),
      waitSeconds: 0,
      generate: true,
      force: true,
      problemtype: "optimization",
    });
    const summaryPath = path.join(dir, "summary.csv");
    let rowsBeforeStop = 0;
    const started = Date.now();
    while (Date.now() - started < 30000) {
      const text = fs.existsSync(summaryPath) ? fs.readFileSync(summaryPath, "utf8") : "";
      rowsBeforeStop = text.split(/\r?\n/).filter((line) => /^\s*\d+\s*,/.test(line)).length;
      if (rowsBeforeStop >= 1) break;
      await sleep(5);
    }
    const stop = await caseStop({ meshPath });
    const status = await waitTerminalStatus(caseStatus, meshPath);
    const text = fs.existsSync(summaryPath) ? fs.readFileSync(summaryPath, "utf8") : "";
    const parsed = parseOptimizationSummary(text);
    const log = fs.existsSync(path.join(dir, "case.kratosrun.log")) ? fs.readFileSync(path.join(dir, "case.kratosrun.log"), "utf8") : "";
    const caseOpt = await caseOptimization({ meshPath });
    add(
      "cooperative stop of optimization finalizes cleanly and reads stopped with a well-formed summary",
      stop.outcome === "sentinel" &&
        stop.stopRung === "sentinel" &&
        stop.status === "cancelled" &&
        status.status === "cancelled" &&
        status.exitCode === 0 &&
        log.includes("[stop requested - finalizing]") &&
        parsed.ended &&
        parsed.rows.length >= 1 &&
        parsed.warnings.every((w) => !/cut short/i.test(w)) &&
        caseOpt.available === true &&
        caseOpt.summary?.verdict === "stopped" &&
        Number(caseOpt.summary?.lastStep) < 500 &&
        rowsBeforeStop >= 1,
      {
        rowsBeforeStop,
        rowsWritten: parsed.rows.length,
        lastStep: caseOpt.summary?.lastStep,
        maxIter: caseOpt.summary?.maxIter,
        verdict: caseOpt.summary?.verdict,
        status: status.status,
        exitCode: status.exitCode,
        stopRung: stop.stopRung,
        cleanFinalizeInLog: log.includes("[stop requested - finalizing]"),
        warnings: parsed.warnings,
      }
    );
  }

  {
    const state = romStructuralState();
    state.values.rom = { ...state.values.rom, romTrainStages: "ROM", romSaveVtk: false };
    state.values.sampling = { ...state.values.sampling, sampleTrain: 300 };
    const meshPath = prepareCaseDir(ctx.root, "stop-rom", rectQuadMesh(), state);
    const dir = path.dirname(meshPath);
    await caseRun({
      meshPath,
      python: ctx.rom.python,
      ...(ctx.rom.extra.installPath ? { installPath: ctx.rom.extra.installPath } : {}),
      ...(ctx.rom.extra.extraEnv ? { extraEnv: ctx.rom.extra.extraEnv } : {}),
      waitSeconds: 0,
      generate: true,
      force: true,
      problemtype: "romStructural",
    });
    const progressPath = path.join(dir, "kkss-rom-progress.jsonl");
    let linesBeforeStop = 0;
    const started = Date.now();
    while (Date.now() - started < 30000) {
      const text = fs.existsSync(progressPath) ? fs.readFileSync(progressPath, "utf8") : "";
      linesBeforeStop = text.trim() ? text.trim().split(/\r?\n/).length : 0;
      if (linesBeforeStop >= 2) break;
      await sleep(5);
    }
    const stop = await caseStop({ meshPath });
    const status = await waitTerminalStatus(caseStatus, meshPath);
    const summaryPath = path.join(dir, "kkss-rom-summary-v1.json");
    const summary = fs.existsSync(summaryPath) ? readJson(summaryPath) : null;
    const log = fs.existsSync(path.join(dir, "case.kratosrun.log")) ? fs.readFileSync(path.join(dir, "case.kratosrun.log"), "utf8") : "";
    const results = readRomResults(dir);
    const mcp = await caseRom({ meshPath });
    const mats = readJson(path.join(dir, "StructuralMaterials.json"));
    const restored = mats.properties?.[0]?.Material?.Variables?.YOUNG_MODULUS === 2.1e11;
    add(
      "cooperative stop of ROM finalizes cleanly and reads stopped with a partial database summary",
      stop.outcome === "sentinel" &&
        stop.stopRung === "sentinel" &&
        stop.status === "cancelled" &&
        status.status === "cancelled" &&
        status.exitCode === 0 &&
        log.includes("[stop requested - the ROM database is partial]") &&
        summary?.stopped === true &&
        Number(summary?.runs) >= 1 &&
        Number(summary?.train) === 300 &&
        summary?.singularValues === false &&
        results.malformedProgress === 0 &&
        results.progress.length >= 1 &&
        results.summary?.stopped === true &&
        results.modes === undefined &&
        mcp.available === true &&
        mcp.rom?.stopped === true &&
        mcp.rom?.done === true &&
        linesBeforeStop >= 1 &&
        restored,
      {
        linesBeforeStop,
        progressRecords: results.progress.length,
        summaryStopped: summary?.stopped,
        runs: summary?.runs,
        train: summary?.train,
        singularValues: summary?.singularValues,
        status: status.status,
        exitCode: status.exitCode,
        stopRung: stop.stopRung,
        restored,
      }
    );
  }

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
  if (!["all", "18", "77"].includes(opts.item)) {
    console.error(`unknown --item "${opts.item}" (expected 18, 77 or all)`);
    process.exitCode = 2;
    return;
  }
  if (opts.help) {
    console.log(
      "verify-optimization-rom: run the optimization and ROM acceptance cases (former roadmap items 77 and 18) through caseRun; --item 18|77 runs one slice."
    );
    return;
  }
  if (opts.list) {
    console.log(
      "77\toptimization/ROM: mesh-motion shape run prevents inversion, RBF ROM trains/runs, MeshMoving/TensorFlow refusals name the dependency"
    );
    console.log(
      "18\toptimization/ROM: 4 controls and 4 ROM physics through caseRun, stop/finalize checks, design fields, restored materials, HROM and singular values"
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
  const requiredOptApps =
    opts.item === "18"
      ? ["OptimizationApplication", "StructuralMechanicsApplication"]
      : ["OptimizationApplication", "MeshMovingApplication", "StructuralMechanicsApplication"];
  const requiredRomApps =
    opts.item === "77"
      ? ["RomApplication", "StructuralMechanicsApplication"]
      : [
          "RomApplication",
          "StructuralMechanicsApplication",
          "ConvectionDiffusionApplication",
          "FluidDynamicsApplication",
          "CompressiblePotentialFlowApplication",
        ];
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
  const ctx18 = {
    root,
    main: { python, extra: { installPath: opts.install, extraEnv: {} } },
    rom: { python: romPython, extra: { installPath: romUsesMainInstall ? opts.install : "", extraEnv: opts.romEnv } },
  };
  const results = [];
  if (opts.item === "all" || opts.item === "77") {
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
    results.push(result);
  }
  if (opts.item === "all" || opts.item === "18") {
    let result;
    try {
      const checks = await verify18(run, ctx18);
      const passed = checks.every((c) => c.pass);
      result = { item: "18", status: passed ? "pass" : "fail", checks };
      console.log(`18: ${passed ? "PASS" : "FAIL"} (${checks.filter((c) => c.pass).length}/${checks.length} checks)`);
    } catch (e) {
      result = { item: "18", status: "fail", error: e instanceof Error ? e.message : String(e), checks: [] };
      console.log(`18: FAIL — ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
    }
    results.push(result);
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
        results,
      },
      null,
      2
    ) + "\n"
  );
  console.log(`report: ${path.join(root, "verify-optimization-rom.json")}`);
  process.exitCode = results.some((r) => r.status === "fail") ? 1 : 0;
}

await main();
