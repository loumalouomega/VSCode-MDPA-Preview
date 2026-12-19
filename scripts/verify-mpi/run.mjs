#!/usr/bin/env node
// Verification harness for the MPI/Trilinos generator variant (roadmap item 32):
//   - a generated structural tutorial-style cantilever runs as the OpenMP
//     baseline and under `mpiexec -n 2` and `-n 4`, matching its max and signed
//     x displacement within solver output tolerance;
//   - a generated fluid fractional-step channel runs the same 2- and 4-rank
//     comparison on its final velocity frame;
//   - a serial-only linear solver is refused by name during generation.
//
// Usage:
//   node scripts/verify-mpi/run.mjs --python /usr/bin/python3 \
//       [--mpiexec mpiexec] [--env KEY=VALUE]... [--timeout 180] \
//       [--out /tmp/verify-mpi] [--list]
//
// The selected Python and mpiexec must belong to an MPI-enabled Kratos build
// carrying MetisApplication, TrilinosApplication, StructuralMechanicsApplication
// and FluidDynamicsApplication. Environment variables needed to load that build
// (LD_LIBRARY_PATH, PYTHONPATH, ...) can be supplied with repeated `--env` or
// inherited from the caller. Exit codes: 0 = passed, 1 = failed, 2 = environment
// error.

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = (p) => require(path.join(ROOT, "out", p));

function args(argv) {
  const o = {
    python: process.env.KRATOS_PYTHON || "/usr/bin/python3",
    mpiexec: process.env.KRATOS_MPIEXEC || "mpiexec",
    timeout: 180,
    outDir: "",
    env: [],
    list: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--python") o.python = argv[++i];
    else if (a === "--mpiexec") o.mpiexec = argv[++i];
    else if (a === "--timeout") o.timeout = Number(argv[++i]);
    else if (a === "--out") o.outDir = argv[++i];
    else if (a === "--env") o.env.push(argv[++i]);
    else if (a === "--list") o.list = true;
    else if (a === "--help" || a === "-h") o.help = true;
    else throw new Error(`unknown flag "${a}"`);
  }
  return o;
}

function envPairs(list, base = process.env) {
  const env = { ...base };
  for (const pair of list) {
    const at = pair.indexOf("=");
    if (at < 1) throw new Error(`--env expects KEY=VALUE (got "${pair}")`);
    env[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return env;
}

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function emitCheck(checks, name, pass, detail) {
  checks.push({ name, pass: !!pass, ...(detail !== undefined ? { detail } : {}) });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== undefined ? ` ${JSON.stringify(detail)}` : ""}`);
}

function cantileverMesh(nx = 8, ny = 2, nz = 2, L = 4, ly = 1, lz = 1) {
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
  return s;
}

// Two tetrahedra of a unit box, split into a left/right channel pair, with
// inlet/outlet/walls surfaces (same topology as scripts/verify-fluid/run.mjs).
const FLUID_MESH = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 0 0 1
3 0 1 0
4 0 1 1
5 1 0 0
6 1 0 1
7 1 1 0
8 1 1 1
9 2 0 0
10 2 0 1
11 2 1 0
12 2 1 1
End Nodes
Begin Elements Element3D4N
1 0 1 5 7 8
2 0 1 6 5 8
3 0 1 7 3 8
4 0 1 3 4 8
5 0 1 2 6 8
6 0 1 4 2 8
7 0 5 9 11 12
8 0 5 10 9 12
9 0 5 11 7 12
10 0 5 7 8 12
11 0 5 6 10 12
12 0 5 8 6 12
End Elements
Begin Conditions SurfaceCondition3D3N
1 0 1 5 7
2 0 1 6 5
3 0 1 7 3
4 0 7 3 8
5 0 1 3 4
6 0 3 4 8
7 0 1 2 6
8 0 2 6 8
9 0 1 4 2
10 0 4 2 8
11 0 5 9 11
12 0 9 11 12
13 0 5 10 9
14 0 10 9 12
15 0 5 11 7
16 0 11 7 12
17 0 7 8 12
18 0 5 6 10
19 0 6 10 12
20 0 8 6 12
End Conditions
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
10
11
12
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
9
10
11
12
End SubModelPartElements
End SubModelPart
Begin SubModelPart Inlet
Begin SubModelPartNodes
1
2
3
4
End SubModelPartNodes
Begin SubModelPartConditions
5
9
End SubModelPartConditions
End SubModelPart
Begin SubModelPart Outlet
Begin SubModelPartNodes
9
10
11
12
End SubModelPartNodes
Begin SubModelPartConditions
12
14
End SubModelPartConditions
End SubModelPart
Begin SubModelPart Walls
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
10
11
12
End SubModelPartNodes
Begin SubModelPartConditions
1
2
3
4
6
7
8
10
11
13
15
16
17
18
19
20
End SubModelPartConditions
End SubModelPart
`;

function structuralState() {
  const { defaultCaseState } = out("problemtype/api.js");
  const { structural } = out("problemtype/builtins/structural.js");
  const s = defaultCaseState(structural.decl);
  Object.assign(s.values.problem, { solverType: "static", timeStep: 1, startTime: 0, endTime: 1 });
  s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: { DENSITY: 7850, YOUNG_MODULUS: 2.0e11, POISSON_RATIO: 0.3 } }];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["DISPLACEMENT"] };
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "displacement", smpPath: "Fixed", values: { value: [0, 0, 0], constrained: true } },
    { conditionId: "selfWeight", smpPath: "Parts", values: { modulus: 1000, direction: [0, 0, -1] } },
  ];
  return s;
}

function fluidState() {
  const { defaultCaseState } = out("problemtype/api.js");
  const { fluid } = out("problemtype/builtins/fluid.js");
  const s = defaultCaseState(fluid.decl);
  Object.assign(s.values.problem, { solverType: "monolithic", timeStep: 0.5, startTime: 0, endTime: 1, domainSize: 3 });
  s.materials = [{ smpPath: "Parts", lawId: "newtonian_3d", values: { DENSITY: 1000, DYNAMIC_VISCOSITY: 1e-3 } }];
  s.output = { ...s.output, controlType: "step", interval: 1, nodalVariables: ["VELOCITY", "PRESSURE"] };
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "inlet", smpPath: "Inlet", values: { modulus: 1, direction: [1, 0, 0] } },
    { conditionId: "outlet", smpPath: "Outlet", values: { value: 0, hydrostatic: false } },
    { conditionId: "slip", smpPath: "Walls", values: {} },
  ];
  return s;
}

async function writeCase(dir, problemtype, meshText, state) {
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { planCaseMesh } = out("problemtype/caseMesh.js");
  const { writeMdpa } = out("parser/writers/mdpaWriter.js");
  const { generateCase } = out("problemtype/generate.js");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const source = path.join(dir, "case.mdpa");
  fs.writeFileSync(source, meshText);
  const model = parseMdpa(meshText);
  const plan = planCaseMesh(problemtype, model, state, "case", true);
  if (plan.shouldWriteMesh) fs.writeFileSync(path.join(dir, `${plan.caseStem}.mdpa`), writeMdpa(plan.caseModel));
  const generated = await generateCase(problemtype, plan.caseModel, state, plan.caseStem);
  for (const f of generated.extraFiles ?? []) writeFile(path.join(dir, f.name), f.content);
  fs.writeFileSync(path.join(dir, generated.primaryDocumentName), generated.projectParameters);
  fs.writeFileSync(path.join(dir, generated.materialsFileName), generated.materials);
  fs.writeFileSync(path.join(dir, generated.driverScriptName), generated.mainScript);
  return { dir, generated };
}

function runCommand(label, command, commandArgs, cwd, env, timeoutMs) {
  const started = Date.now();
  const r = spawnSync(command, commandArgs, { cwd, env, encoding: "utf8", timeout: timeoutMs });
  const log = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  fs.writeFileSync(path.join(cwd, `${label}.log`), log);
  return {
    status: r.status,
    signal: r.signal,
    error: r.error ? r.error.message : undefined,
    elapsed: Math.round((Date.now() - started) / 10) / 100,
    tail: log.slice(-2500),
  };
}

async function finalFrameStats(dir, variable) {
  const { parseMeshFile } = out("parser/meshFileParser.js");
  const folder = path.join(dir, "vtk_output");
  if (!fs.existsSync(folder)) throw new Error(`no vtk_output folder in ${dir}`);
  const files = fs.readdirSync(folder).filter((f) => f.endsWith(".vtk"));
  if (files.length === 0) throw new Error(`no .vtk results in ${folder}`);
  const stepOf = (f) => Number(f.match(/_(\d+)\.vtk$/)?.[1] ?? 0);
  const last = Math.max(...files.map(stepOf));
  const finalFiles = files.filter((f) => stepOf(f) === last).sort();
  const stats = { step: last, files: finalFiles, nodes: 0, maxMagnitude: 0, maxComponent: -Infinity, minComponent: Infinity };
  let found = false;
  for (const file of finalFiles) {
    const model = await parseMeshFile(path.join(folder, file));
    const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
    if (!field) continue;
    found = true;
    stats.nodes += model.nodeCount;
    for (let i = 0; i < field.ids.length; i++) {
      const values = Array.from({ length: field.components }, (_, c) => field.values[i * field.components + c]);
      const mag = Math.hypot(...values);
      if (mag > stats.maxMagnitude) stats.maxMagnitude = mag;
      if (values[0] > stats.maxComponent) stats.maxComponent = values[0];
      if (values[0] < stats.minComponent) stats.minComponent = values[0];
    }
  }
  if (!found) throw new Error(`no Nodal ${variable} field in the final frame(s) of ${folder}`);
  return stats;
}

function relDiff(a, b) {
  return Math.abs(a - b) / Math.max(1e-30, Math.abs(a));
}

async function main() {
  let opts;
  try {
    opts = args(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 2;
    return;
  }
  if (opts.help) {
    console.log("verify-mpi: run the structural and fluid MPI/Trilinos 2/4-rank acceptance cases against an MPI-enabled Kratos.");
    return;
  }
  if (opts.list) {
    console.log("32\tMPI/Trilinos: structural and fluid cases on 2 and 4 ranks match the OpenMP baseline; serial-only solver refused");
    return;
  }
  const root = opts.outDir ? path.resolve(opts.outDir) : path.join("/tmp", "verify-mpi");
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(root, { recursive: true });
  const env = envPairs(opts.env);
  const runTimeout = Math.min(Math.max(30, opts.timeout), 600) * 1000;

  const checks = [];
  const probe = spawnSync(
    opts.mpiexec,
    ["-n", "2", opts.python, "-c", "import KratosMultiphysics as KM; import KratosMultiphysics.mpi; import KratosMultiphysics.MetisApplication; import KratosMultiphysics.TrilinosApplication; c = KM.ParallelEnvironment.GetDefaultDataCommunicator(); print('MPI', c.Rank(), c.Size())"],
    { env: { ...env, OMP_NUM_THREADS: "1" }, encoding: "utf8", timeout: Math.min(runTimeout, 120000) }
  );
  if (probe.status !== 0) {
    const text = `${probe.stdout ?? ""}${probe.stderr ?? ""}`.slice(-1200);
    console.error(`verify-mpi: environment is not an MPI-enabled Kratos (${opts.mpiexec} + ${opts.python})\n${text}`);
    process.exitCode = 2;
    return;
  }
  emitCheck(checks, "MPI-enabled Kratos imports mpi, MetisApplication and TrilinosApplication on 2 ranks", /MPI 0 2/.test(probe.stdout ?? "") && /MPI 1 2/.test(probe.stdout ?? ""));

  const { structural } = out("problemtype/builtins/structural.js");
  const { fluid } = out("problemtype/builtins/fluid.js");
  const { parseMdpa } = out("parser/mdpaParser.js");
  const { generateCase } = out("problemtype/generate.js");

  const cases = [
    {
      name: "structural",
      problemtype: structural,
      mesh: cantileverMesh(),
      state: structuralState,
      variable: "DISPLACEMENT",
    },
    {
      name: "fluid",
      problemtype: fluid,
      mesh: FLUID_MESH,
      state: fluidState,
      variable: "VELOCITY",
    },
  ];

  for (const c of cases) {
    const baselineState = c.state();
    const base = await writeCase(path.join(root, `${c.name}-openmp`), c.problemtype, c.mesh, baselineState);
    const baseRun = runCommand("openmp", opts.python, ["MainKratos.py"], base.dir, { ...env, OMP_NUM_THREADS: "4" }, runTimeout);
    if (baseRun.status !== 0 || baseRun.signal) {
      throw new Error(`${c.name} OpenMP baseline failed (status ${baseRun.status}, signal ${baseRun.signal}):\n${baseRun.tail}`);
    }
    const baselineStats = await finalFrameStats(base.dir, c.variable);
    const reported = [];
    for (const ranks of [2, 4]) {
      const mpiState = c.state();
      mpiState.parallel = { type: "mpi", partitionInMemory: true };
      const dir = path.join(root, `${c.name}-mpi${ranks}`);
      await writeCase(dir, c.problemtype, c.mesh, mpiState);
      const run = runCommand(`mpi${ranks}`, opts.mpiexec, ["-n", String(ranks), opts.python, "MainKratos.py"], dir, { ...env, OMP_NUM_THREADS: "1" }, runTimeout);
      if (run.status !== 0 || run.signal) {
        throw new Error(`${c.name} MPI ${ranks} ranks failed (status ${run.status}, signal ${run.signal}):\n${run.tail}`);
      }
      const stats = await finalFrameStats(dir, c.variable);
      const diffs = {
        maxMagnitude: relDiff(baselineStats.maxMagnitude, stats.maxMagnitude),
        maxComponent: relDiff(baselineStats.maxComponent, stats.maxComponent),
        minComponent: relDiff(baselineStats.minComponent, stats.minComponent),
      };
      const maxRel = Math.max(...Object.values(diffs));
      const tolerance = 1e-5;
      reported.push({ ranks, seconds: run.elapsed, files: stats.files.length, maxRel, baseline: baselineStats, ranksStats: stats });
      emitCheck(checks, `${c.name} on ${ranks} MPI ranks matches the OpenMP baseline within ${tolerance}`, maxRel <= tolerance, {
        ranks,
        seconds: run.elapsed,
        resultFiles: stats.files.length,
        nodesAcrossRanks: stats.nodes,
        baseline: {
          maxMagnitude: baselineStats.maxMagnitude,
          maxComponent: baselineStats.maxComponent,
          minComponent: baselineStats.minComponent,
        },
        mpi: {
          maxMagnitude: stats.maxMagnitude,
          maxComponent: stats.maxComponent,
          minComponent: stats.minComponent,
        },
        maxRelativeDifference: maxRel,
        tolerance,
      });
    }
    if (reported.length === 2) {
      // Keep the comparison numbers in the report even when every check passes.
      writeFile(path.join(root, `${c.name}-comparison.json`), JSON.stringify({ baselineRun: baseRun.elapsed, baselineStats, reported }, null, 2) + "\n");
    }
  }

  // Generator refusal: a serial-only solver choice is refused by name.
  {
    const state = structuralState();
    state.values.problem = { ...state.values.problem, linearSolver: "LinearSolversApplication.sparse_lu" };
    state.parallel = { type: "mpi", partitionInMemory: true };
    let message = "";
    try {
      await generateCase(structural, parseMdpa(cantileverMesh(1, 1, 1)), state, "case");
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
    const pass = /sparse_lu/.test(message) && /serial-only/.test(message) && /no case files were written/i.test(message);
    emitCheck(checks, "a serial-only solver choice is refused by name before any case file is written", pass, { message });
  }

  const passed = checks.filter((c) => c.pass).length;
  writeFile(path.join(root, "verify-mpi.json"), JSON.stringify({ checks, passed, total: checks.length }, null, 2) + "\n");
  console.log(`${passed === checks.length ? "PASS" : "FAIL"} (${passed}/${checks.length} checks)`);
  if (passed !== checks.length) process.exitCode = 1;
}

try {
  await main();
} catch (err) {
  console.error(`verify-mpi: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
