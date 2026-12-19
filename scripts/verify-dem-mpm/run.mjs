#!/usr/bin/env node
// Verification harness for roadmap item 69 (DEM and MPM problemtypes)
// against a real Kratos 10.4.4 installation:
//   - DEM: seeded spheres over a rigid wall, plain and cluster inlets (built-in
//     and custom .clu), pre-placed clusters (built-in and custom .clu), GiD
//     postprocess files read back through the native .post.bin reader with
//     VELOCITY and RADIUS (Nodal) fields;
//   - MPM: increments 1-6 — body/grid documents and linear elasticity, slip
//     boundary + particle load, coupling interface Dirichlet and Neumann,
//     particle Dirichlet, axisymmetric and UP formulations, hyperelastic,
//     Newtonian fluid, Mohr-Coulomb (perfect/softening) and Cam-Clay laws;
//   - deferred-law probes (Johnson-Cook explicit-only, no registered Hencky
//     perfect-plastic von Mises law in MPMApplication) recorded from the
//     installed Kratos app;
//   - checkInstall reporting a missing DEMApplication/MPMApplication before
//     generation, with no files written.
//
// Usage:
//   node scripts/verify-dem-mpm/run.mjs --python /path/to/python \
//       [--install ~/src/Kratos/bin/Release] [--timeout 120] \
//       [--out /tmp/opencode/verify-dem-mpm] [--list]
//
// Requires KratosMultiphysics with DEMApplication and MPMApplication.
// Exit codes: 0 passed, 1 failed, 2 environment error.

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = (p) => require(path.join(ROOT, "out", p));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function args(argv) {
  const o = { python: process.env.KRATOS_PYTHON, install: process.env.KRATOS_INSTALL, timeout: 120, outDir: "", list: false, help: false };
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
  return fs.existsSync(log) ? fs.readFileSync(log, "utf8").slice(-5000) : "(no log)";
}

function checks() {
  const list = [];
  const add = (name, pass, detail) => {
    list.push({ name, pass: !!pass, ...(detail !== undefined ? { detail } : {}) });
    console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== undefined ? ` ${JSON.stringify(detail)}` : ""}`);
  };
  return { list, add };
}

// One 3D seeding cube, a floor part, one injector node and a one-node cluster
// pair (the Clusters part is only included when assigned). Coordinates of the
// floor are moved just under the seeded spheres for the velocity case.
const DEM_BASE = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 1 0 1
7 1 1 1
8 0 1 1
9 0.5 0.5 0.5
10 -1 -1 -0.5
11 1 -1 -0.5
12 1 1 -0.5
13 -1 1 -0.5
14 0.5 2 0.5
15 0.2 0.2 0.2
16 0.6 0.2 0.2
End Nodes
Begin Elements Element3D4N
1 0 9 1 8 5
2 0 9 3 2 7
3 0 9 1 2 6
4 0 9 4 3 8
5 0 9 5 6 1
6 0 9 7 6 3
End Elements
Begin Elements Triangle3D3N
101 0 10 11 12
102 0 10 12 13
End Elements
Begin Elements Sphere3D1N
201 0 15
202 0 16
End Elements
Begin NodalData CHARACTERISTIC_LENGTH
15 0 0.4
16 0 0.4
End NodalData
Begin SubModelPart Body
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
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Floor
  Begin SubModelPartNodes
  10
  11
  12
  13
  End SubModelPartNodes
  Begin SubModelPartElements
  101
  102
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Inlet1
  Begin SubModelPartNodes
  14
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Clusters
  Begin SubModelPartNodes
  15
  16
  End SubModelPartNodes
  Begin SubModelPartElements
  201
  202
  End SubModelPartElements
End SubModelPart
`;

function demMesh({ count = 4, radius = 0.08, seed = 7, floorGap = 0.5 } = {}) {
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { writeMdpa } = out("parser/writers/mdpaWriter.js");
  const { seedParticles } = out("parser/particleSeed.js");
  const base = parseMdpa(DEM_BASE);
  const seeded = seedParticles(base, { part: "Body", count, radius, seed });
  if (!("model" in seeded)) throw new Error(`particleSeeding failed: ${JSON.stringify(seeded)}`);
  const model = seeded.model;
  const cluster = model.blocks.find((b) => b.name === "Sphere3D1N" && b.entityIds.some((id) => id >= 201 && id <= 202));
  const clusterNodes = new Set(model.blocks.filter((b) => b.name === "Sphere3D1N").flatMap((b) => {
    const ids = [];
    for (let c = 0; c < b.count; c++) if (b.connectivity[c] >= 15 && b.connectivity[c] <= 16) ids.push(b.connectivity[c]);
    return ids;
  }));
  // Seed particles are the highest-id Sphere3D1N block; find their centres.
  const sphereBlocks = model.blocks.filter((b) => b.name === "Sphere3D1N" && b.entityIds.some((id) => id > 202));
  const nodeIndex = new Map();
  for (let i = 0; i < model.nodeCount; i++) nodeIndex.set(model.nodeIds[i], i);
  let minBottom = Infinity;
  for (const b of sphereBlocks) {
    for (let c = 0; c < b.count; c++) {
      const i = nodeIndex.get(b.connectivity[c]);
      if (i !== undefined) minBottom = Math.min(minBottom, model.coords[i * 3 + 2] - radius);
    }
  }
  const floorZ = Number.isFinite(minBottom) ? minBottom - floorGap : -0.5;
  for (const id of [10, 11, 12, 13]) {
    const i = nodeIndex.get(id);
    if (i !== undefined) model.coords[i * 3 + 2] = floorZ;
  }
  void cluster;
  void clusterNodes;
  return writeMdpa(model);
}

// 2 x 2 background grid with condition-bearing boundary/interior parts, a
// separate material body square and a point-load node (a condition geometry
// point inside the grid, as GiD meshes write it).
const MPM_MESH = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 2 0 0
4 0 1 0
5 1 1 0
6 2 1 0
7 0 2 0
8 1 2 0
9 2 2 0
10 0.5 0.5 0
11 1.5 0.5 0
12 1.5 1.5 0
13 0.5 1.5 0
14 1 1 0
End Nodes
Begin Elements MPMUpdatedLagrangian2D4N
1 0 10 11 12 13
End Elements
Begin Elements Element2D4N
101 0 1 2 5 4
102 0 2 3 6 5
103 0 4 5 8 7
104 0 5 6 9 8
End Elements
Begin Conditions LineCondition2D2N
1 0 1 2
2 0 2 3
3 0 4 5
4 0 5 6
5 0 2 5
6 0 5 8
End Conditions
Begin Conditions MPMGridPointLoadCondition2D1N
7 0 14
End Conditions
Begin SubModelPart Body
  Begin SubModelPartNodes
  10
  11
  12
  13
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Grid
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
  101
  102
  103
  104
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Support
  Begin SubModelPartNodes
  1
  2
  3
  End SubModelPartNodes
  Begin SubModelPartConditions
  1
  2
  End SubModelPartConditions
End SubModelPart
Begin SubModelPart SlipWall
  Begin SubModelPartNodes
  7
  8
  9
  End SubModelPartNodes
  Begin SubModelPartConditions
  3
  4
  End SubModelPartConditions
End SubModelPart
Begin SubModelPart Contact
  Begin SubModelPartNodes
  2
  5
  8
  End SubModelPartNodes
  Begin SubModelPartConditions
  5
  6
  End SubModelPartConditions
End SubModelPart
Begin SubModelPart LoadPart
  Begin SubModelPartNodes
  14
  End SubModelPartNodes
  Begin SubModelPartConditions
  7
  End SubModelPartConditions
End SubModelPart
`;

function demBaseState({ finalTime = 0.0002, maxTimeStep = 1e-4, outputTimeStep = 1e-4 } = {}) {
  const { defaultCaseState } = out("problemtype/api.js");
  const { dem } = out("problemtype/builtins/dem.js");
  const s = defaultCaseState(dem.decl);
  s.problemtypeId = "dem";
  s.assignments = [
    { conditionId: "particles", smpPath: "Body", values: {} },
    { conditionId: "wall", smpPath: "Floor", values: {} },
  ];
  s.materials = [
    { smpPath: "Body", lawId: "sphereMaterial", values: { PARTICLE_DENSITY: 2800, YOUNG_MODULUS: 4.8e10, POISSON_RATIO: 0.2 } },
    { smpPath: "Floor", lawId: "wallMaterial", values: { YOUNG_MODULUS: 1e20, POISSON_RATIO: 0.25, COMPUTE_WEAR: false } },
  ];
  s.values.problem = {
    ...s.values.problem,
    maxTimeStep,
    finalTime,
    outputTimeStep,
    echoLevel: 0,
    postVelocity: true,
    postRadius: true,
    postDisplacement: true,
  };
  return s;
}

function demInletState(shape = "", clusterFile = "") {
  const s = demBaseState({ finalTime: 3e-4, maxTimeStep: 1e-4, outputTimeStep: 1e-4 });
  s.assignments.push({
    conditionId: "inlet",
    smpPath: "Inlet1",
    values: {
      velocity: [0, -1, 0],
      radius: 0.5,
      particleCount: 2,
      startTime: 0,
      stopTime: 1e-4,
      distribution: "normal",
      clusterShape: shape,
      ...(shape === "custom" ? { clusterFile } : {}),
    },
  });
  s.materials.push({ smpPath: "Inlet1", lawId: "sphereMaterial", values: { PARTICLE_DENSITY: 2800, YOUNG_MODULUS: 4.8e10, POISSON_RATIO: 0.2 } });
  return s;
}

function demClustersState(shape = "beadcluster3D", clusterFile = "") {
  const s = demBaseState({ finalTime: 2e-4, maxTimeStep: 1e-4, outputTimeStep: 1e-4 });
  s.assignments.push({ conditionId: "clusters", smpPath: "Clusters", values: {} });
  s.materials.push({
    smpPath: "Clusters",
    lawId: "clusterMaterial",
    values: {
      PARTICLE_DENSITY: 2500,
      YOUNG_MODULUS: 1e9,
      POISSON_RATIO: 0.2,
      clusterShape: shape,
      breakableCluster: false,
      ...(shape === "custom" ? { clusterFile } : {}),
    },
  });
  return s;
}

function mpmState({ law = "linearElasticPlaneStrain2D", extraAssignments = [], values = {}, materials = [] } = {}) {
  const { defaultCaseState } = out("problemtype/api.js");
  const { mpm } = out("problemtype/builtins/mpm.js");
  const s = defaultCaseState(mpm.decl);
  s.problemtypeId = "mpm";
  s.assignments = [
    { conditionId: "body", smpPath: "Body", values: {} },
    { conditionId: "grid", smpPath: "Grid", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0] } },
    ...extraAssignments,
  ];
  s.materials = [
    { smpPath: "Body", lawId: law, values: { DENSITY: 7850, MATERIAL_POINTS_PER_ELEMENT: 4 } },
    ...materials,
  ];
  s.values.problem = { ...s.values.problem, endTime: 0.02, timeStep: 0.01, echoLevel: 0, ...values };
  return s;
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

function makeRunner(opts, root) {
  const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const { caseRun, caseStatus } = out("mcp/tools.js");
  const { writeMdpa } = out("parser/writers/mdpaWriter.js");
  const { parseMdpa } = out("parser/mdpaParser.js");
  let serial = 0;
  return async (label, problemtype, meshText, state, { meshPath: presetPath, extraEnv } = {}) => {
    const dir = path.join(root, `${String(++serial).padStart(2, "0")}-${label}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const meshPath = presetPath ?? path.join(dir, "case.mdpa");
    if (!presetPath) writeFile(meshPath, typeof meshText === "string" ? meshText : writeMdpa(meshText));
    writeFile(caseFilePath(meshPath), serializeCase(state));
    const started = Date.now();
    const timeoutMs = Math.min(Math.max(30, opts.timeout), 600) * 1000;
    const reply = await caseRun({
      meshPath,
      ...(opts.python ? { python: opts.python } : {}),
      ...(opts.install ? { installPath: opts.install } : {}),
      ...(extraEnv ? { extraEnv } : {}),
      waitSeconds: Math.min(Math.max(10, opts.timeout), 600),
      generate: true,
      force: true,
      problemtype,
    });
    let status = await waitTerminal(caseStatus, meshPath, timeoutMs);
    const ok = status.status === "finished" && (status.exitCode === undefined || status.exitCode === 0);
    if (!ok) {
      throw new Error(
        `${label} ended ${status.status}${status.exitCode !== undefined ? ` (exit ${status.exitCode})` : ""}: ${status.message ?? reply.message ?? "no message"}\n${lastLog(dir)}`
      );
    }
    const elapsed = Math.round((Date.now() - started) / 100) / 10;
    return { dir, meshPath, status, reply, elapsed };
  };
}

function demPostSummary(caseDir) {
  const { discoverOutputs } = out("problemtype/outputDiscovery.js");
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const { sphereStats, radiusField } = out("parser/sphereElements.js");
  const discovered = discoverOutputs(caseDir);
  const file = discovered.results.find((f) => /\.post\.bin$/i.test(f));
  if (!file) return { file: null, discovered };
  return parseMeshFile(file).then((model) => {
    const stats = sphereStats(model);
    const vel = model.fields.find((f) => f.kind === "Nodal" && f.variable === "VELOCITY");
    const rad = model.fields.find((f) => f.variable === "RADIUS");
    const mags = [];
    if (vel) for (let i = 0; i < vel.ids.length; i++) mags.push(Math.hypot(vel.values[i * 3], vel.values[i * 3 + 1], vel.values[i * 3 + 2]));
    return {
      file,
      discovered,
      model,
      stats,
      hasVelocity: !!vel && vel.components === 3,
      velocityMin: mags.length ? Math.min(...mags) : null,
      velocityMax: mags.length ? Math.max(...mags) : null,
      velocitySpread: mags.length ? Math.max(...mags) - Math.min(...mags) : null,
      radius: rad ? { kind: rad.kind, components: rad.components, min: Math.min(...rad.values), max: Math.max(...rad.values) } : null,
      radiusFieldKind: radiusField(model)?.kind ?? null,
      particleCount: stats.cells,
      withRadius: stats.withRadius,
    };
  });
}

async function probeDeferredLaws(python) {
  const script = `
import json, sys
import KratosMultiphysics as KM
import KratosMultiphysics.MPMApplication
names = [
  "LinearElasticIsotropicPlaneStrain2DLaw",
  "HenckyMCPlasticPlaneStrain2DLaw",
  "HenckyBorjaCamClayPlasticPlaneStrain2DLaw",
  "HenckyBorjaCamClayPlasticAxisym2DLaw",
  "HenckyBorjaCamClayPlastic3DLaw",
  "JohnsonCookThermalPlastic2DPlaneStrainLaw",
  "JohnsonCookThermalPlastic3DLaw",
  "HenckyElasticPlasticPlaneStrain2DLaw",
  "HenckyPlasticPlaneStrain2DLaw",
  "HenckyVonMisesPlasticPlaneStrain2DLaw",
]
out = {name: bool(KM.KratosGlobals.HasConstitutiveLaw(name)) for name in names}
open(sys.argv[1], "w").write(json.dumps(out))
`;
  const file = path.join(fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "kkss-law-probe-")), "laws.json");
  const res = spawnSync(python, ["-c", script, file], { encoding: "utf8", timeout: 120000 });
  let parsed = null;
  try { parsed = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* reported below */ }
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
  const sourceProbe = {};
  for (const [key, filePath] of [
    ["johnsonCookHeader", "/home/vicente/src/Kratos/applications/MPMApplication/custom_constitutive/johnson_cook_thermal_plastic_3D_law.hpp"],
    ["johnsonCookSource", "/home/vicente/src/Kratos/applications/MPMApplication/custom_constitutive/johnson_cook_thermal_plastic_3D_law.cpp"],
    ["mpmApplication", "/home/vicente/src/Kratos/applications/MPMApplication/mpm_application.cpp"],
  ]) {
    if (fs.existsSync(filePath)) {
      const text = fs.readFileSync(filePath, "utf8");
      if (key === "johnsonCookHeader") sourceProbe.explicitOnlyLine = text.split(/\r?\n/).find((l) => /explicit time integration/i.test(l))?.trim() ?? null;
      if (key === "johnsonCookSource") sourceProbe.explicitOnlyCheck = text.split(/\r?\n/).find((l) => /currently limited to explicit time integration only/i.test(l))?.trim() ?? null;
      if (key === "mpmApplication") sourceProbe.registeredLaws = [...text.matchAll(/KRATOS_REGISTER_CONSTITUTIVE_LAW\("([^"]+)"/g)].map((m) => m[1]);
    }
  }
  return {
    status: res.status,
    stderr: res.stderr?.slice(-1000) ?? "",
    laws: parsed,
    sourceProbe,
  };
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
    console.log("verify-dem-mpm: DEM/MPM solver acceptance checks (roadmap item 69).");
    return;
  }
  if (opts.list) {
    console.log("69\tDEM/MPM: solver runs, viewers fields, deferred laws, checkInstall refusal");
    return;
  }
  const root = opts.outDir
    ? path.resolve(opts.outDir)
    : fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "verify-dem-mpm-"));
  fs.rmSync(path.join(root, "cases"), { recursive: true, force: true });
  const casesRoot = path.join(root, "cases");
  fs.mkdirSync(casesRoot, { recursive: true });
  const python = opts.python || "python3";
  const timeout = opts.timeout;
  const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
  const { computeKratosEnv } = out("problemtype/kratosEnv.js");
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: opts.install ?? "", extraEnv: {}, base: {} });
  const required = ["DEMApplication", "MPMApplication"];
  let probe;
  try {
    probe = await probeKratosApplications({ python, envDelta, applications: required, cwd: root, timeoutMs: 60000 });
  } catch (e) {
    probe = { missing: [], unavailable: String(e.message ?? e) };
  }
  if (probe.unavailable || probe.missing.includes("KratosMultiphysics") || required.some((a) => probe.missing.includes(a))) {
    console.log(JSON.stringify({ status: "environment-error", python, probe }, null, 2));
    console.error(probe.unavailable ? `cannot probe Python (${probe.unavailable})` : `Python lacks ${probe.missing.join(", ")}`);
    process.exitCode = 2;
    return;
  }

  const { caseValidate, caseGenerate, caseStatus, caseRun } = out("mcp/tools.js");
  const { defaultCaseState } = out("problemtype/api.js");
  const { dem } = out("problemtype/builtins/dem.js");
  const { mpm } = out("problemtype/builtins/mpm.js");
  const { DEM_CLUSTER_SHAPES } = out("problemtype/builtins/demClusters.js");
  const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
  const { writeMdpa } = out("parser/writers/mdpaWriter.js");
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { discoverOutputs } = out("problemtype/outputDiscovery.js");
  const { list, add } = checks();
  const runner = makeRunner(opts, casesRoot);
  const results = {};

  try {
    // ---- 0. checkInstall reports missing DEM/MPM applications before generation ----
    {
      const fakeRoot = path.join(root, "fake-kratos");
      fs.mkdirSync(path.join(fakeRoot, "KratosMultiphysics"), { recursive: true });
      fs.writeFileSync(path.join(fakeRoot, "KratosMultiphysics", "__init__.py"), "");
      const systemPython = ["python3", "python"].find((c) => {
        const r = spawnSync(c, ["-c", "print(40+2)"], { encoding: "utf8" });
        return r.status === 0 && r.stdout.trim() === "42";
      }) || python;
      const demDir = path.join(root, "install-refusal-dem");
      fs.mkdirSync(demDir, { recursive: true });
      const demMeshPath = path.join(demDir, "case.mdpa");
      fs.writeFileSync(demMeshPath, demMesh());
      fs.writeFileSync(caseFilePath(demMeshPath), serializeCase(demBaseState()));
      const demValidate = await caseValidate({
        meshPath: demMeshPath,
        problemtype: "dem",
        checkInstall: true,
        python: systemPython,
        extraEnv: { PYTHONPATH: fakeRoot },
      });
      const mpmDir = path.join(root, "install-refusal-mpm");
      fs.mkdirSync(mpmDir, { recursive: true });
      const mpmMeshPath = path.join(mpmDir, "case.mdpa");
      fs.writeFileSync(mpmMeshPath, MPM_MESH);
      fs.writeFileSync(caseFilePath(mpmMeshPath), serializeCase(mpmState()));
      const mpmValidate = await caseValidate({
        meshPath: mpmMeshPath,
        problemtype: "mpm",
        checkInstall: true,
        python: systemPython,
        extraEnv: { PYTHONPATH: fakeRoot },
      });
      const demFiles = fs.readdirSync(demDir).sort();
      const mpmFiles = fs.readdirSync(mpmDir).sort();
      const demDisabled = await caseValidate({ meshPath: demMeshPath, problemtype: "dem", checkInstall: true, python, ...(opts.install ? { installPath: opts.install } : {}) });
      const mpmDisabled = await caseValidate({ meshPath: mpmMeshPath, problemtype: "mpm", checkInstall: true, python, ...(opts.install ? { installPath: opts.install } : {}) });
      add(
        "checkInstall names missing DEMApplication/MPMApplication before generation, writing nothing",
        demValidate.ok === true &&
          mpmValidate.ok === true &&
          demValidate.install?.checked === true &&
          mpmValidate.install?.checked === true &&
          demValidate.install.missingApplications.includes("DEMApplication") &&
          mpmValidate.install.missingApplications.includes("MPMApplication") &&
          /DEMApplication/.test(demValidate.install.message ?? "") &&
          /MPMApplication/.test(mpmValidate.install.message ?? "") &&
          JSON.stringify(demFiles) === JSON.stringify(["case.kratoscase.json", "case.mdpa"]) &&
          JSON.stringify(mpmFiles) === JSON.stringify(["case.kratoscase.json", "case.mdpa"]) &&
          demDisabled.install?.missingApplications?.length === 0 &&
          mpmDisabled.install?.missingApplications?.length === 0,
        {
          demInstall: demValidate.install,
          mpmInstall: mpmValidate.install,
          demFilesAfterValidate: demFiles,
          mpmFilesAfterValidate: mpmFiles,
          realPythonMissing: { dem: demDisabled.install?.missingApplications, mpm: mpmDisabled.install?.missingApplications },
        }
      );
      results.install = { dem: demValidate.install, mpm: mpmValidate.install };
    }

    // ---- 1. DEM seeded particles + wall; native .post.bin with VELOCITY / RADIUS ----
    {
      const state = demBaseState({ finalTime: 0.05, maxTimeStep: 2e-5, outputTimeStep: 0.025 });
      const run = await runner("dem-basic", "dem", demMesh({ floorGap: 0.003 }), state);
      const post = await demPostSummary(run.dir);
      const records = post.discovered.results.filter((f) => /\.post\.bin$/i.test(f));
      const vtkOrPost = discoverOutputs(run.dir);
      add(
        "DEM seeded spheres over a wall run to completion; .post.bin carries VELOCITY and RADIUS",
        run.status.status === "finished" &&
          run.status.exitCode === 0 &&
          !!post.file &&
          records.length >= 2 &&
          post.particleCount >= 4 &&
          post.withRadius === post.particleCount &&
          post.hasVelocity &&
          post.velocityMax > 0 &&
          post.radius?.components === 1 &&
          Math.abs(post.radius.min - 0.08) < 1e-6 &&
          Math.abs(post.radius.max - 0.08) < 1e-6 &&
          post.radiusFieldKind === "Nodal" &&
          vtkOrPost.results.length >= 2 &&
          fs.existsSync(path.join(run.dir, "caseDEM.mdpa")) &&
          fs.existsSync(path.join(run.dir, "caseDEM_FEM_boundary.mdpa")),
        {
          status: run.status.status,
          exitCode: run.status.exitCode,
          seconds: run.elapsed,
          postFiles: records.length,
          particleCount: post.particleCount,
          withRadius: post.withRadius,
          velocityMin: post.velocityMin,
          velocityMax: post.velocityMax,
          velocitySpread: post.velocitySpread,
          radius: post.radius,
          radiusFieldKind: post.radiusFieldKind,
          outputDiscovered: vtkOrPost.results.length,
          outputFindings: vtkOrPost.findings,
        }
      );
      results.dem = { basic: { elapsed: run.elapsed, postFiles: records.length, particleCount: post.particleCount, velocityMin: post.velocityMin, velocityMax: post.velocityMax, velocitySpread: post.velocitySpread } };
    }

    // ---- 1b. DEM 2D circles + rigid edge wall (GiD CirclesDrop shape) ----
    {
      const MESH2D = `Begin Properties 0
End Properties
Begin Nodes
1 0 1 0
2 0.3 1 0
3 -2 -0.5 0
4 2 -0.5 0
End Nodes
Begin Elements CylinderParticle2D
1 0 1
2 0 2
End Elements
Begin Elements Element2D2N
101 0 3 4
End Elements
Begin NodalData RADIUS
1 0 0.15
2 0 0.15
End NodalData
Begin SubModelPart Body
  Begin SubModelPartNodes
  1
  2
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Floor
  Begin SubModelPartNodes
  3
  4
  End SubModelPartNodes
  Begin SubModelPartElements
  101
  End SubModelPartElements
End SubModelPart
`;
      const state = demBaseState({ finalTime: 0.002, maxTimeStep: 1e-4, outputTimeStep: 0.001 });
      state.materials[0].values.YOUNG_MODULUS = 1e7;
      const run = await runner("dem-2d", "dem", MESH2D, state);
      const pp = JSON.parse(fs.readFileSync(path.join(run.dir, "ProjectParametersDEM.json"), "utf8"));
      const boundary = fs.readFileSync(path.join(run.dir, "caseDEM_FEM_boundary.mdpa"), "utf8");
      const particles = fs.readFileSync(path.join(run.dir, "caseDEM.mdpa"), "utf8");
      const post = await demPostSummary(run.dir);
      add(
        "DEM 2D circles over a rigid edge wall run and parse as Circle particles with VELOCITY/RADIUS",
        run.status.status === "finished" &&
          run.status.exitCode === 0 &&
          pp.Dimension === 2 &&
          pp.ElementType === "CylinderPartDEMElement2D" &&
          /CylinderParticle2D/.test(particles) &&
          /RigidEdge2D2N/.test(boundary) &&
          !!post.file &&
          post.particleCount === 2 &&
          post.withRadius === 2 &&
          post.hasVelocity &&
          Math.abs(post.radius.min - 0.15) < 1e-6 &&
          post.radiusFieldKind === "Nodal",
        { elapsed: run.elapsed, dimension: pp.Dimension, elementType: pp.ElementType, particles: post.particleCount, velocityMin: post.velocityMin, velocityMax: post.velocityMax, radius: post.radius }
      );
      results.dem.circles2d = { elapsed: run.elapsed, elementType: pp.ElementType, particles: post.particleCount, radius: post.radius };
    }

    // ---- 2. DEM inlets: plain, built-in cluster, custom cluster ----
    {
      const customContent = DEM_CLUSTER_SHAPES.find((x) => x.id === "capsulecluster3D").content;
      const customSource = path.join(root, "sources", "custom_capsule.clu");
      writeFile(customSource, customContent);
      const mesh = demMesh({ floorGap: 0.5 });
      const cases = [
        ["dem-inlet-plain", demInletState("", ""), {}],
        ["dem-inlet-cluster", demInletState("beadcluster3D", ""), { clu: "beadcluster3D.clu" }],
        ["dem-inlet-custom", demInletState("custom", customSource), { custom: true, clu: "custom_capsule.clu", source: customSource }],
      ];
      const details = [];
      let allPass = true;
      for (const [label, state, expect] of cases) {
        const run = await runner(label, "dem", mesh, state);
        const inletMdpa = path.join(run.dir, "caseDEM_Inlet.mdpa");
        const inletText = fs.existsSync(inletMdpa) ? fs.readFileSync(inletMdpa, "utf8") : "";
        const pp = JSON.parse(fs.readFileSync(path.join(run.dir, "ProjectParametersDEM.json"), "utf8"));
        const post = await demPostSummary(run.dir);
        let shapeOk = pp.dem_inlet_option === true && /SubModelPartData/.test(inletText) && /INLET_NUMBER_OF_PARTICLES/.test(inletText);
        if (!expect.clu) shapeOk &&= /CONTAINS_CLUSTERS 0/.test(inletText) && /ELEMENT_TYPE SphericParticle3D/.test(inletText) && !fs.readdirSync(run.dir).some((n) => n.endsWith(".clu"));
        else {
          const clu = path.join(run.dir, expect.clu);
          shapeOk &&= /CONTAINS_CLUSTERS 1/.test(inletText) && /ELEMENT_TYPE Cluster3D/.test(inletText) && new RegExp(`CLUSTER_FILE_NAME ${expect.clu.replace(".", "\\.")}`).test(inletText) && fs.existsSync(clu);
          if (expect.custom) shapeOk &&= fs.readFileSync(clu, "utf8") === fs.readFileSync(expect.source, "utf8");
        }
        const pass = run.status.status === "finished" && run.status.exitCode === 0 && shapeOk && post.particleCount > 4;
        allPass &&= pass;
        details.push({ label, pass, elapsed: run.elapsed, particles: post.particleCount, shapeOk, postFile: post.file ? path.basename(post.file) : null });
      }
      add("DEM plain, built-in cluster and custom .clu inlets run to completion", allPass, { cases: details });
      results.dem.inlets = details;
    }

    // ---- 3. DEM pre-placed clusters: built-in and custom .clu ----
    {
      const customContent = DEM_CLUSTER_SHAPES.find((x) => x.id === "soybean3cluster3D").content;
      const customSource = path.join(root, "sources", "custom_players.clu");
      writeFile(customSource, customContent);
      const mesh = demMesh({ floorGap: 0.5 });
      const cases = [
        ["dem-clusters", demClustersState("beadcluster3D", ""), { clu: "beadcluster3D.clu" }],
        ["dem-clusters-custom", demClustersState("custom", customSource), { custom: true, clu: "custom_players.clu", source: customSource }],
      ];
      const details = [];
      let allPass = true;
      for (const [label, state, expect] of cases) {
        const run = await runner(label, "dem", mesh, state);
        const clusterMdpa = path.join(run.dir, "caseDEM_Clusters.mdpa");
        const clusterText = fs.existsSync(clusterMdpa) ? fs.readFileSync(clusterMdpa, "utf8") : "";
        const mats = JSON.parse(fs.readFileSync(path.join(run.dir, "MaterialsDEM.json"), "utf8"));
        const mat = mats.materials.find((m) => m.Variables?.CLUSTER_FILE_NAME);
        const clu = path.join(run.dir, expect.clu);
        const shapeOk =
          /Cluster3D/.test(clusterText) &&
          !!mat &&
          mat.Variables.CLUSTER_FILE_NAME === expect.clu &&
          mat.Variables.BREAKABLE_CLUSTER === false &&
          mat.Variables.DEM_CONTINUUM_CONSTITUTIVE_LAW_NAME === "DEM_KDEM" &&
          !("breakableCluster" in mat.Variables) &&
          fs.existsSync(clu) &&
          (!expect.custom || fs.readFileSync(clu, "utf8") === fs.readFileSync(expect.source, "utf8"));
        const pass = run.status.status === "finished" && run.status.exitCode === 0 && shapeOk;
        allPass &&= pass;
        details.push({ label, pass, elapsed: run.elapsed, shapeOk, clusterFile: expect.clu, materialVariables: mat?.Variables ?? null });
      }
      add("DEM pre-placed built-in and custom-cluster cases run to completion", allPass, { cases: details });
      results.dem.clusters = details;
    }

    // ---- 4. MPM solver increments 1-6 ----
    const mpmRuns = [];
    const runMpm = async (label, state, options = {}) => {
      const run = await runner(`mpm-${label}`, "mpm", MPM_MESH, state, options);
      const pp = JSON.parse(fs.readFileSync(path.join(run.dir, "ProjectParameters.json"), "utf8"));
      const mats = JSON.parse(fs.readFileSync(path.join(run.dir, "MpmMaterials.json"), "utf8"));
      const outputs = discoverOutputs(run.dir);
      const result = {
        label,
        status: run.status.status,
        exitCode: run.status.exitCode,
        elapsed: run.elapsed,
        law: mats.properties?.[0]?.Material?.constitutive_law?.name ?? null,
        outputResults: outputs.results.length,
        outputFindings: outputs.findings,
        generatedFiles: fs.readdirSync(run.dir).filter((n) => n.endsWith(".mdpa") || n.endsWith(".json") || n === "MainKratos.py"),
        projectParameters: pp,
      };
      mpmRuns.push(result);
      return { run, pp, mats, outputs, result };
    };

    {
      const basic = mpmState();
      const r = await runMpm("basic", basic);
      const hasBody = fs.existsSync(path.join(r.run.dir, "case_Body.mdpa"));
      const hasGrid = fs.existsSync(path.join(r.run.dir, "case_Grid.mdpa"));
      const vtk = r.outputs.results.filter((f) => /\.(?:vtk|vtu)$/i.test(f));
      add(
        "MPM increment 1: body/grid documents generated, linear-elastic solve finishes with MPM VTK output",
        r.run.status.status === "finished" &&
          r.run.status.exitCode === 0 &&
          hasBody &&
          hasGrid &&
          r.pp.solver_settings.model_import_settings.input_filename === "case_Body" &&
          r.pp.solver_settings.grid_model_import_settings.input_filename === "case_Grid" &&
          r.pp.solver_settings.model_part_name === "MPM_Material" &&
          r.mats.properties?.[0]?.model_part_name === "Initial_MPM_Material.Body" &&
          r.mats.properties?.[0]?.Material?.constitutive_law?.name === "LinearElasticIsotropicPlaneStrain2DLaw" &&
          r.pp.output_processes?.vtk_output?.[0]?.python_module === "mpm_vtk_output_process" &&
          vtk.some((f) => /MPM_Material_0_/.test(path.basename(f))) &&
          vtk.some((f) => /Background_Grid_0_/.test(path.basename(f))),
        { elapsed: r.run.elapsed, outputResults: r.outputs.results.length, outputFiles: vtk.map((f) => path.basename(f)).slice(0, 8), findings: r.outputs.findings }
      );
    }
    {
      const slip = mpmState({
        extraAssignments: [
          { conditionId: "slipBoundary", smpPath: "SlipWall", values: { frictionCoefficient: 0.3, tangentialPenaltyCoefficient: 1000 } },
          { conditionId: "particleLoad", smpPath: "LoadPart", values: { modulus: 800, direction: [0, -1, 0] } },
        ],
      });
      const r = await runMpm("slip-load", slip);
      const slipProc = (r.pp.processes?.list_other_processes ?? []).find((p) => p.python_module === "apply_mpm_slip_boundary_process");
      const loadProc = (r.pp.processes?.loads_process_list ?? []).find((p) => p.python_module === "apply_mpm_particle_neumann_condition_process");
      add(
        "MPM increment 2: conforming slip boundary (with friction) and particle point load run",
        r.run.status.status === "finished" &&
          r.run.status.exitCode === 0 &&
          slipProc?.process_name === "ApplyMPMSlipBoundaryProcess" &&
          slipProc?.Parameters?.model_part_name === "Background_Grid.SlipWall" &&
          slipProc?.Parameters?.friction_coefficient === 0.3 &&
          slipProc?.Parameters?.tangential_penalty_coefficient === 1000 &&
          loadProc?.Parameters?.model_part_name === "Background_Grid.LoadPart" &&
          loadProc?.Parameters?.modulus === 800,
        { elapsed: r.run.elapsed, slipProcessName: slipProc?.process_name, slipParams: slipProc?.Parameters, loadParams: loadProc?.Parameters }
      );
    }
    {
      const dirichlet = mpmState({
        extraAssignments: [
          { conditionId: "couplingDirichlet", smpPath: "Contact", values: { impositionType: "penalty", penaltyCoefficient: 1e9, constrained: "fixed", materialPointsPerCondition: 1 } },
        ],
      });
      const rD = await runMpm("coupling-dirichlet", dirichlet);
      const dProc = (rD.pp.processes?.constraints_process_list ?? []).find((p) => p.python_module === "apply_mpm_coupling_interface_dirichlet_condition_process");
      const neumann = mpmState({
        extraAssignments: [{ conditionId: "couplingNeumann", smpPath: "Contact", values: { materialPointsPerCondition: 1 } }],
      });
      const rN = await runMpm("coupling-neumann", neumann);
      const nProc = (rN.pp.processes?.loads_process_list ?? []).find((p) => p.python_module === "apply_mpm_coupling_interface_neumann_condition_process");
      add(
        "MPM increment 3: coupling interface Dirichlet and Neumann run with the process-valid parameters",
        rD.run.status.status === "finished" &&
          rD.run.status.exitCode === 0 &&
          rN.run.status.status === "finished" &&
          rN.run.status.exitCode === 0 &&
          dProc?.Parameters?.model_part_name === "Background_Grid.Contact" &&
          !("interval" in (dProc?.Parameters ?? {})) &&
          !("value" in (dProc?.Parameters ?? {})) &&
          nProc?.Parameters?.model_part_name === "Background_Grid.Contact" &&
          !("modulus" in (nProc?.Parameters ?? {})) &&
          !("direction" in (nProc?.Parameters ?? {})),
        { dirichlet: { elapsed: rD.run.elapsed, params: dProc?.Parameters }, neumann: { elapsed: rN.run.elapsed, params: nProc?.Parameters } }
      );
    }
    {
      const particleDirichlet = mpmState({
        extraAssignments: [
          { conditionId: "particleDirichlet", smpPath: "Support", values: { value: [0, 0, 0], impositionType: "penalty", penaltyCoefficient: 1e9, constrained: "slip" } },
        ],
      });
      const rPD = await runMpm("particle-dirichlet", particleDirichlet);
      const pdProc = (rPD.pp.processes?.constraints_process_list ?? []).find((p) => p.python_module === "apply_mpm_particle_dirichlet_condition_process");
      const axisym = mpmState({ law: "linearElasticAxisym2D", values: { axisymmetric: true } });
      const rA = await runMpm("axisym", axisym);
      const up = mpmState({ law: "hyperelasticUpPlaneStrain2D", values: { pressureDofs: true, stabilization: "none" } });
      const rU = await runMpm("up", up);
      add(
        "MPM increment 4: particle Dirichlet (slip), axisymmetric and UP formulations run",
        rPD.run.status.status === "finished" &&
          rPD.run.status.exitCode === 0 &&
          pdProc?.Parameters?.constrained === "slip" &&
          pdProc?.Parameters?.penalty_coefficient === 1e9 &&
          rA.run.status.status === "finished" &&
          rA.run.status.exitCode === 0 &&
          rA.pp.solver_settings.axis_symmetric_flag === true &&
          rA.mats.properties?.[0]?.Material?.constitutive_law?.name === "LinearElasticIsotropicAxisym2DLaw" &&
          rU.run.status.status === "finished" &&
          rU.run.status.exitCode === 0 &&
          rU.pp.solver_settings.pressure_dofs === true &&
          rU.pp.solver_settings.stabilization === "none" &&
          rU.mats.properties?.[0]?.Material?.constitutive_law?.name === "HyperElasticNeoHookeanPlaneStrainUP2DLaw",
        {
          particleDirichlet: { elapsed: rPD.run.elapsed, params: pdProc?.Parameters },
          axisym: { elapsed: rA.run.elapsed, law: rA.mats.properties?.[0]?.Material?.constitutive_law?.name },
          up: { elapsed: rU.run.elapsed, law: rU.mats.properties?.[0]?.Material?.constitutive_law?.name },
        }
      );
    }
    {
      const lawRuns = [];
      for (const [label, law, values] of [
        ["hyperelastic", "hyperelasticPlaneStrain2D", {}],
        ["fluid", "dispNewtonianFluidPlaneStrain2D", {}],
        ["mc", "henckyMcPlaneStrain2D", {}],
        ["mc-soft", "henckyMcSofteningPlaneStrain2D", { COHESION: 1000, COHESION_RESIDUAL: 100, INTERNAL_FRICTION_ANGLE: 30, INTERNAL_FRICTION_ANGLE_RESIDUAL: 25 }],
        ["borja", "henckyBorjaCamClayPlaneStrain2D", {}],
      ]) {
        const state = mpmState({ law });
        if (Object.keys(values).length > 0) state.materials[0].values = { ...state.materials[0].values, ...values };
        const r = await runMpm(label, state);
        lawRuns.push({ label, status: r.run.status.status, exitCode: r.run.status.exitCode, elapsed: r.run.elapsed, law: r.result.law });
      }
      const expectedLaws = {
        hyperelastic: "HyperElasticNeoHookeanPlaneStrain2DLaw",
        fluid: "DispNewtonianFluidPlaneStrain2DLaw",
        mc: "HenckyMCPlasticPlaneStrain2DLaw",
        "mc-soft": "HenckyMCStrainSofteningPlasticPlaneStrain2DLaw",
        borja: "HenckyBorjaCamClayPlasticPlaneStrain2DLaw",
      };
      add(
        "MPM increments 5-6: hyperelastic, Newtonian fluid, Mohr-Coulomb (perfect/softening) and Cam-Clay laws run",
        lawRuns.every((r) => r.status === "finished" && r.exitCode === 0 && r.law === expectedLaws[r.label]),
        { cases: lawRuns }
      );
    }
    results.mpm = mpmRuns.map(({ projectParameters, ...rest }) => rest);

    // ---- 5. Deferred-law probe ----
    {
      const deferred = await probeDeferredLaws(python);
      const laws = deferred.laws ?? {};
      const regs = deferred.sourceProbe?.registeredLaws ?? [];
      const jcExplicit =
        /explicit time integration/i.test(deferred.sourceProbe?.explicitOnlyLine ?? "") &&
        /explicit time integration only/i.test(deferred.sourceProbe?.explicitOnlyCheck ?? "");
      const noVmLaw = Object.keys(laws).filter((n) => /VonMises|HenckyPlastic/.test(n)).every((n) => laws[n] === false);
      const noRegisteredVm = regs.length === 0 || !regs.some((n) => /VonMises|HenckyPlasticPlane/.test(n));
      const pass =
        deferred.status === 0 &&
        laws.HenckyMCPlasticPlaneStrain2DLaw === true &&
        laws.HenckyBorjaCamClayPlasticPlaneStrain2DLaw === true &&
        laws.JohnsonCookThermalPlastic2DPlaneStrainLaw === true &&
        laws.JohnsonCookThermalPlastic3DLaw === true &&
        laws["HenckyElasticPlasticPlaneStrain2DLaw"] === false &&
        laws["HenckyPlasticPlaneStrain2DLaw"] === false &&
        laws["HenckyVonMisesPlasticPlaneStrain2DLaw"] === false &&
        noVmLaw &&
        noRegisteredVm &&
        jcExplicit;
      add(
        "deferred-law probe: Johnson-Cook explicit-only, no registered Hencky perfect-plastic von Mises law, Borja/MC registered",
        pass,
        {
          laws,
          johnsonCookExplicitOnly: jcExplicit,
          registeredMpmLaws: regs.filter((n) => /Hencky|Johnson|Linear|Hyper|Disp/.test(n)),
          sourceProbe: deferred.sourceProbe,
        }
      );
      results.laws = { ...deferred, johnsonCookExplicitOnly: jcExplicit, noRegisteredVonMises: noRegisteredVm };
    }
  } catch (error) {
    add("harness completed without an uncaught solver failure", false, { error: error instanceof Error ? error.message : String(error) });
    results.error = error instanceof Error ? error.message : String(error);
  }

  const failed = list.filter((c) => !c.pass);
  const summary = { status: failed.length ? "failed" : "passed", python, checks: list, failed: failed.map((c) => c.name), results };
  fs.writeFileSync(path.join(root, "verify-dem-mpm.json"), JSON.stringify(summary, null, 2));
  console.log(`wrote ${path.join(root, "verify-dem-mpm.json")}`);
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
