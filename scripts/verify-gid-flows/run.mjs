#!/usr/bin/env node
// Solver verification of the GiDInterface-transcribed flow problemtypes
// (roadmap item 116): compressibleFluid, embeddedFluid, freeSurface, buoyancy
// and conjugateHeatTransfer. Each family generates its case through `caseRun`,
// solves it, reads the written results back with the extension's own reader and
// checks physical invariants. A family whose Kratos application cannot be
// imported is skipped (FreeSurfaceApplication ships in no PyPI wheel, so it
// needs a source build).
//
// Usage:
//   node scripts/verify-gid-flows/run.mjs [--python /usr/bin/python3]
//       [--install DIR] [--family compressible,embedded,free-surface,buoyancy,cht]
//       [--out /tmp/verify-gid-flows] [--list]
//
// Environment: KRATOS_PYTHON and KRATOS_INSTALL override the flags.
// Exit codes: 0 = every family passed or was skipped, 1 = a family failed,
// 2 = environment error.

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { MeshBuilder, box, rectangle } from "./meshes.mjs";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = (p) => require(path.join(ROOT, "out", p));

const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
const { defaultCaseState } = out("problemtype/api.js");
const { caseRun } = out("mcp/tools.js");
const { latestResultFile } = out("problemtype/runCore.js");
const { parseMeshFile } = out("parser/meshFileParser.js");
const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
const { computeKratosEnv } = out("problemtype/kratosEnv.js");
const builtin = (name) => out(`problemtype/builtins/${name}.js`)[name];

const assign = (conditionId, smpPath, values = {}) => ({ conditionId, smpPath, values });

/** A nodal field of the newest frame whose file name starts with `prefix`. */
async function latestFrame(dir, prefix) {
  const output = path.join(dir, "vtk_output");
  const names = fs.readdirSync(output).filter((f) => f.startsWith(prefix));
  const latest = latestResultFile(names);
  if (!latest) throw new Error(`no ${prefix} frame in ${output}`);
  return parseMeshFile(path.join(output, latest.fileName));
}

/** `[{ x, y, z, v: number[] }]` for one nodal variable; throws on any non-finite value. */
function samples(model, variable) {
  const f = model.fields.find((x) => x.variable === variable && x.kind === "Nodal");
  if (!f) throw new Error(`the result has no finite nodal ${variable} (a diverged solve writes NaN)`);
  const index = new Map();
  for (let i = 0; i < model.nodeCount; i++) index.set(model.nodeIds[i], i);
  return Array.from(f.ids, (id, row) => {
    const i = index.get(id);
    const v = Array.from(f.values.subarray(row * f.components, (row + 1) * f.components));
    if (v.some((x) => !Number.isFinite(x))) throw new Error(`${variable} is not finite at node ${id}`);
    return { x: model.coords[3 * i], y: model.coords[3 * i + 1], z: model.coords[3 * i + 2], v };
  });
}

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const range = (rows) => [Math.min(...rows.map((r) => r.v[0])), Math.max(...rows.map((r) => r.v[0]))];
const check = (condition, message) => {
  if (!condition) throw new Error(message);
};

// ---------------------------------------------------------------------------
// Families
// ---------------------------------------------------------------------------

/** Uniform inflow in a slip-walled channel: the explicit solver must keep it exactly. */
const compressible = (timeStepping) => ({
  id: `compressible-${timeStepping}`,
  problemtype: "compressibleFluid",
  apps: ["FluidDynamicsApplication"],
  mesh() {
    const b = new MeshBuilder();
    const r = rectangle(b, { x1: 1, y1: 0.2, nx: 20, ny: 4 });
    b.part("Parts", { elements: r.elements });
    b.part("Walls", { conditions: [...r.sides.bottom, ...r.sides.top] });
    return b.text("Element2D3N", "LineCondition2D2N");
  },
  state(s) {
    Object.assign(s.values.problem, { endTime: 2e-3, ...(timeStepping === "fixed" ? { timeStepMode: "fixed", timeStep: 2e-5 } : {}) });
    s.assignments = [
      assign("parts", "Parts"),
      assign("initialDensity", "Parts", { value: 1.225 }),
      assign("initialMomentum", "Parts", { value: [12.25, 0, 0] }),
      assign("initialEnergy", "Parts", { value: 250061.25 }),
      assign("slip", "Walls"),
    ];
    s.materials = [{ smpPath: "Parts", lawId: "newtonian_2d", values: {} }];
  },
  async check(dir) {
    const m = await latestFrame(dir, "FluidModelPart");
    for (const r of samples(m, "DENSITY")) check(near(r.v[0], 1.225, 1e-4), `density drifted to ${r.v[0]}`);
    for (const r of samples(m, "VELOCITY")) check(near(r.v[0], 10, 1e-3) && near(r.v[1], 0, 1e-3), `velocity drifted to ${r.v}`);
    for (const r of samples(m, "PRESSURE")) check(near(r.v[0], 1e5, 10), `pressure drifted to ${r.v[0]}`);
    return "uniform free stream preserved (rho 1.225, u 10, p 1e5)";
  },
});

/** A sphere described only by a DISTANCE field in a channel: flow goes around it and drags it. */
const embedded = {
  id: "embedded",
  problemtype: "embeddedFluid",
  apps: ["FluidDynamicsApplication"],
  mesh() {
    const b = new MeshBuilder();
    const bx = box(b, { size: [2, 1, 1], divisions: [16, 8, 8] });
    b.part("Parts", { elements: bx.elements });
    b.part("Inlet", { conditions: bx.sides.xmin });
    b.part("Outlet", { conditions: bx.sides.xmax });
    b.part("Walls", { conditions: [...bx.sides.ymin, ...bx.sides.ymax, ...bx.sides.zmin, ...bx.sides.zmax] });
    // Negative inside the body, the convention sdfDistance writes.
    b.nodalData.push({ variable: "DISTANCE", value: ([x, y, z]) => (Math.hypot(x - 0.6, y - 0.5, z - 0.5) - 0.22).toFixed(8) });
    return b.text("Element3D4N", "SurfaceCondition3D3N");
  },
  state(s) {
    Object.assign(s.values.problem, { timeStepMode: "fixed", timeStep: 0.02, endTime: 0.3, computeDrag: true });
    s.assignments = [
      assign("parts", "Parts"),
      assign("inlet", "Inlet", { modulus: 1, direction: "x" }),
      assign("outlet", "Outlet", { value: 0, hydrostatic: false }),
      assign("slip", "Walls"),
    ];
    s.materials = [{ smpPath: "Parts", lawId: "newtonian_3d", values: { DENSITY: 1, DYNAMIC_VISCOSITY: 0.01 } }];
  },
  async check(dir) {
    const m = await latestFrame(dir, "FluidModelPart");
    const vx = samples(m, "VELOCITY").map((r) => r.v[0]);
    check(Math.max(...vx) > 1.05, `the flow does not accelerate around the body (max u ${Math.max(...vx)})`);
    const drag = fs.readFileSync(path.join(dir, "FluidModelPart.Parts_drag.dat"), "utf8").trim().split("\n");
    const [, fx, fy, fz] = drag[drag.length - 1].trim().split(/\s+/).map(Number);
    check(fx > 0.05, `drag ${fx} is not positive`);
    check(Math.abs(fy) < 0.1 * fx && Math.abs(fz) < 0.1 * fx, `lateral force ${fy}, ${fz} is not small against drag ${fx}`);
    return `drag ${fx.toFixed(3)}, lateral ${Math.max(Math.abs(fy), Math.abs(fz)).toFixed(4)}, max u ${Math.max(...vx).toFixed(2)}`;
  },
};

/** A water column collapsing under gravity (dam break) with a level-set free surface. */
const freeSurface = {
  id: "free-surface",
  problemtype: "freeSurface",
  apps: ["FreeSurfaceApplication"],
  mesh() {
    const b = new MeshBuilder();
    const r = rectangle(b, { x1: 1, y1: 0.6, nx: 25, ny: 15 });
    b.part("Parts", { elements: r.elements });
    b.part("Walls", { conditions: [...r.sides.bottom, ...r.sides.left, ...r.sides.right] });
    // Negative in the water column x < 0.3, y < 0.4.
    b.nodalData.push({ variable: "DISTANCE", value: ([x, y]) => Math.max(x - 0.3, y - 0.4).toFixed(8) });
    return b.text("Element2D3N", "LineCondition2D2N");
  },
  state(s) {
    Object.assign(s.values.problem, { endTime: 0.2, density: 1000, viscosity: 1e-6 });
    s.assignments = [assign("parts", "Parts"), assign("slip", "Walls")];
    s.output = { ...s.output, controlType: "time", interval: 0.05 };
  },
  async check(dir) {
    const m = await latestFrame(dir, "FluidModelPart");
    const front = Math.max(...samples(m, "DISTANCE").filter((r) => r.v[0] <= 0 && r.y < 0.05).map((r) => r.x));
    const top = Math.max(...samples(m, "DISTANCE").filter((r) => r.v[0] <= 0 && r.x < 0.05).map((r) => r.y));
    check(front > 0.36, `the water front did not advance (x ${front})`);
    check(top < 0.41, `the column grew (height ${top})`);
    return `dam break: front at x ${front.toFixed(2)}, column height ${top.toFixed(2)} at t 0.2 s`;
  },
};

/** A differentially heated closed cavity with the pressure pinned at one node. */
const buoyancyCase = {
  id: "buoyancy",
  problemtype: "buoyancy",
  apps: ["FluidDynamicsApplication", "ConvectionDiffusionApplication"],
  mesh() {
    const b = new MeshBuilder();
    const r = rectangle(b, { nx: 16, ny: 16 });
    b.part("Parts", { elements: r.elements });
    b.part("Left", { conditions: r.sides.left });
    b.part("Right", { conditions: r.sides.right });
    b.part("Walls", { conditions: [...r.sides.bottom, ...r.sides.top, ...r.sides.left, ...r.sides.right] });
    b.part("Pin", { nodes: [r.at(0, 0)] });
    return b.text("Element2D3N", "LineCondition2D2N");
  },
  state(s) {
    Object.assign(s.values.problem, { timeStepMode: "fixed", timeStep: 0.1, endTime: 3, ambientTemperature: 293.15, gravityVector: [0, -9.81, 0] });
    s.assignments = [
      assign("parts", "Parts"),
      assign("noSlip", "Walls"),
      assign("outlet", "Pin", { value: 0, hydrostatic: false }),
      assign("t_temperature", "Left", { value: 303.15 }),
      assign("t_temperature", "Right", { value: 283.15 }),
      assign("t_initialTemperature", "Parts", { value: 293.15 }),
    ];
    s.materials = [{ smpPath: "Parts", lawId: "newtonian_2d", values: { DENSITY: 1.2, DYNAMIC_VISCOSITY: 5e-2, CONDUCTIVITY: 2, SPECIFIC_HEAT: 1000 } }];
  },
  async check(dir) {
    const m = await latestFrame(dir, "ThermalModelPart");
    const [tmin, tmax] = range(samples(m, "TEMPERATURE"));
    check(tmin > 283.0 && tmax < 303.3, `temperature left the wall bounds [${tmin}, ${tmax}]`);
    const v = samples(m, "VELOCITY");
    const column = (x) => v.filter((r) => near(r.x, x, 1e-6) && near(r.y, 0.5, 1e-6))[0].v[1];
    const hot = column(0.125);
    const cold = column(0.875);
    check(hot > 1e-4 && cold < -1e-4, `no convection roll (vy hot ${hot}, cold ${cold})`);
    return `roll: vy ${hot.toExponential(2)} at the hot wall, ${cold.toExponential(2)} at the cold one`;
  },
};

/** A heated solid warming a fluid across a shared interface. */
const conjugate = {
  id: "cht",
  problemtype: "conjugateHeatTransfer",
  apps: ["FluidDynamicsApplication", "ConvectionDiffusionApplication"],
  mesh() {
    const b = new MeshBuilder();
    const f = rectangle(b, { x1: 1, nx: 16, ny: 16 });
    const solid = rectangle(b, { x0: 1, x1: 1.4, nx: 8, ny: 16 });
    b.part("Fluid", { elements: f.elements });
    b.part("FluidLeft", { conditions: f.sides.left });
    b.part("FluidWalls", { conditions: [...f.sides.bottom, ...f.sides.top, ...f.sides.left, ...f.sides.right] });
    b.part("FluidInterface", { conditions: f.sides.right });
    b.part("Pin", { nodes: [f.at(0, 0)] });
    b.part("Solid", { elements: solid.elements });
    b.part("SolidInterface", { conditions: solid.sides.left });
    b.part("SolidRight", { conditions: solid.sides.right });
    return b.text("Element2D3N", "LineCondition2D2N");
  },
  state(s) {
    Object.assign(s.values.problem, { timeStepMode: "fixed", timeStep: 0.2, endTime: 6, ambientTemperature: 293.15, gravityVector: [0, -9.81, 0] });
    s.assignments = [
      assign("parts", "Fluid"),
      assign("noSlip", "FluidWalls"),
      assign("outlet", "Pin", { value: 0, hydrostatic: false }),
      assign("t_temperature", "FluidLeft", { value: 283.15 }),
      assign("t_initialTemperature", "Fluid", { value: 293.15 }),
      assign("fluidThermalInterface", "FluidInterface"),
      assign("s_parts", "Solid"),
      assign("s_temperature", "SolidRight", { value: 303.15 }),
      assign("s_initialTemperature", "Solid", { value: 293.15 }),
      assign("solidThermalInterface", "SolidInterface"),
    ];
    s.materials = [
      { smpPath: "Fluid", lawId: "newtonian_2d", values: { DENSITY: 1.2, DYNAMIC_VISCOSITY: 5e-2, CONDUCTIVITY: 2, SPECIFIC_HEAT: 1000 } },
      { smpPath: "Solid", lawId: "solid_thermal", values: { DENSITY: 10, CONDUCTIVITY: 20, SPECIFIC_HEAT: 100 } },
    ];
  },
  async check(dir) {
    const fluid = samples(await latestFrame(dir, "FluidModelPart"), "TEMPERATURE");
    const solid = samples(await latestFrame(dir, "ThermalModelPart"), "TEMPERATURE");
    const interfaceOf = (rows) => rows.filter((r) => near(r.x, 1)).sort((a, b) => a.y - b.y).map((r) => r.v[0]);
    const a = interfaceOf(fluid);
    const b = interfaceOf(solid);
    check(a.length === b.length, "the interface has a different number of nodes on each side");
    const jump = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    check(jump < 0.5, `temperature jumps ${jump} K across the interface`);
    const mid = a[Math.floor(a.length / 2)];
    check(mid > 297 && mid < 303.2, `the solid did not warm the fluid side (${mid} K)`);
    const [lo, hi] = range(fluid);
    check(lo > 283 && hi < 303.3, `fluid temperature out of bounds [${lo}, ${hi}]`);
    return `interface continuous (max jump ${jump.toExponential(1)} K), ${mid.toFixed(2)} K at mid height`;
  },
};

const FAMILIES = [compressible("adaptive"), compressible("fixed"), embedded, freeSurface, buoyancyCase, conjugate];

function parseArgs(argv) {
  const o = { python: process.env.KRATOS_PYTHON, install: process.env.KRATOS_INSTALL, outDir: "", families: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--python") o.python = argv[++i];
    else if (a === "--install") o.install = argv[++i];
    else if (a === "--out") o.outDir = argv[++i];
    else if (a === "--family") o.families = argv[++i];
    else if (a === "--list") o.list = true;
    else throw new Error(`unknown flag "${a}"`);
  }
  return o;
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
    return;
  }
  if (opts.list) {
    for (const f of FAMILIES) console.log(`${f.id}\t${f.problemtype}\tneeds ${f.apps.join("+")}`);
    return;
  }
  const wanted = opts.families ? opts.families.split(",") : FAMILIES.map((f) => f.id);
  const unknown = wanted.filter((id) => !FAMILIES.some((f) => f.id === id));
  if (unknown.length) {
    console.error(`unknown families: ${unknown.join(", ")}`);
    process.exitCode = 2;
    return;
  }
  const root = opts.outDir || fs.mkdtempSync(path.join(os.tmpdir(), "verify-gid-flows-"));
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: opts.install ?? "", extraEnv: {}, base: process.env });
  let failed = 0;
  for (const family of FAMILIES.filter((f) => wanted.includes(f.id))) {
    const probe = await probeKratosApplications({ python: opts.python ?? "python3", envDelta, applications: family.apps });
    if (probe.unavailable) {
      console.error(`cannot probe Kratos with this python: ${probe.unavailable}`);
      process.exitCode = 2;
      return;
    }
    if (probe.missing?.length) {
      console.log(`SKIP ${family.id}: ${probe.missing.join(", ")} not importable`);
      continue;
    }
    const dir = path.join(root, family.id);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const meshPath = path.join(dir, "case.mdpa");
    fs.writeFileSync(meshPath, family.mesh());
    const state = defaultCaseState(builtin(family.problemtype).decl);
    family.state(state);
    fs.writeFileSync(caseFilePath(meshPath), serializeCase(state));
    try {
      const reply = await caseRun({
        meshPath,
        ...(opts.python ? { python: opts.python } : {}),
        ...(opts.install ? { installPath: opts.install } : {}),
        waitSeconds: 600,
        generate: true,
        force: true,
        problemtype: family.problemtype,
      });
      check(reply.status === "finished" && (reply.exitCode ?? 0) === 0, `run ${reply.status} (exit ${reply.exitCode}): see ${dir}`);
      console.log(`PASS ${family.id}: ${await family.check(dir)}`);
    } catch (error) {
      failed++;
      console.log(`FAIL ${family.id}: ${error.message}\n     case kept in ${dir}`);
    }
  }
  console.log(failed ? `${failed} family(ies) failed` : `all run families passed (${root})`);
  process.exitCode = failed ? 1 : 0;
}

await main();
