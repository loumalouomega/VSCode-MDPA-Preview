#!/usr/bin/env node
// Solver verification of the GeoMechanics problemtype (roadmap item 117):
// Terzaghi one-dimensional consolidation against the series solution, a steady
// seepage column against the linear pressure profile, and a K0 -> loading ->
// excavation staged case. Each case is generated and solved through `caseRun`
// and read back with the extension's own reader.
//
// Usage: node scripts/verify-geomechanics/run.mjs [--python P] [--install DIR] [--family terzaghi,seepage,excavation]
// Exit codes: 0 = pass or skipped, 1 = a case failed, 2 = environment error.

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = (p) => require(path.join(ROOT, "out", p));

const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
const { defaultCaseState } = out("problemtype/api.js");
const { caseRun } = out("mcp/tools.js");
const { parseMeshFile } = out("parser/meshFileParser.js");
const { probeKratosApplications } = out("problemtype/kratosAppProbe.js");
const { computeKratosEnv } = out("problemtype/kratosEnv.js");
const { geomechanics } = out("problemtype/builtins/geomechanics.js");

const assign = (conditionId, smpPath, values = {}) => ({ conditionId, smpPath, values });
const check = (ok, message) => {
  if (!ok) throw new Error(message);
};

/** A column of nx x ny quadrilaterals of width w and height h (y from 0 to h). */
export function column({ w, h, nx, ny, excavateAbove }) {
  const node = (i, j) => j * (nx + 1) + i + 1;
  const nodes = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) nodes.push(`${node(i, j)} ${(w * i) / nx} ${(h * j) / ny} 0`);
  const elements = [];
  const upper = [];
  let e = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    elements.push(`${++e} 0 ${node(i, j)} ${node(i + 1, j)} ${node(i + 1, j + 1)} ${node(i, j + 1)}`);
    if (excavateAbove !== undefined && (h * (j + 0.5)) / ny > excavateAbove) upper.push(e);
  }
  const conditions = [];
  for (let i = 0; i < nx; i++) conditions.push(`${i + 1} 0 ${node(i, ny)} ${node(i + 1, ny)}`);
  const row = (j) => Array.from({ length: nx + 1 }, (_, i) => node(i, j));
  const sides = Array.from({ length: ny + 1 }, (_, j) => [node(0, j), node(nx, j)]).flat();
  const all = Array.from({ length: (nx + 1) * (ny + 1) }, (_, i) => i + 1);
  const part = (name, { n = [], el = [], co = [] }) =>
    `Begin SubModelPart ${name}\n Begin SubModelPartNodes\n${n.join("\n")}\n End SubModelPartNodes\n Begin SubModelPartElements\n${el.join("\n")}\n End SubModelPartElements\n Begin SubModelPartConditions\n${co.join("\n")}\n End SubModelPartConditions\nEnd SubModelPart\n`;
  const allElements = Array.from({ length: e }, (_, i) => i + 1);
  return (
    "Begin Properties 0\nEnd Properties\nBegin Nodes\n" + nodes.join("\n") + "\nEnd Nodes\n" +
    "Begin Elements Element2D4N\n" + elements.join("\n") + "\nEnd Elements\n" +
    "Begin Conditions LineCondition2D2N\n" + conditions.join("\n") + "\nEnd Conditions\n" +
    part("Soil", { n: all, el: allElements }) +
    part("Bottom", { n: row(0) }) +
    part("Sides", { n: sides }) +
    part("Top", { n: row(ny), co: conditions.map((_, i) => i + 1) }) +
    (upper.length ? part("Dig", { n: all.filter((id) => (h * Math.floor((id - 1) / (nx + 1))) / ny >= excavateAbove - 1e-9), el: upper }) : "")
  );
}

/** Nodal rows `[{y, v}]` of one variable in the newest frame of an output folder; non-finite throws. */
async function stageValues(dir, output, variable) {
  const folder = path.join(dir, output);
  const mine = fs
    .readdirSync(folder)
    .filter((f) => f.endsWith(".vtk"))
    .map((f) => ({ f: path.join(folder, f), step: Number(/_(\d+)\.vtk$/.exec(f)?.[1] ?? NaN) }))
    .filter((x) => Number.isFinite(x.step))
    .sort((a, b) => a.step - b.step);
  check(mine.length > 0, `no frame under ${folder}`);
  const model = await parseMeshFile(mine[mine.length - 1].f);
  const field = model.fields.find((x) => x.variable === variable && x.kind === "Nodal");
  check(field, `${variable} is missing from ${mine[mine.length - 1].f}`);
  const at = new Map(Array.from(model.nodeIds, (id, i) => [id, i]));
  return Array.from(field.ids, (id, r) => {
    const i = at.get(id);
    const v = Array.from(field.values.subarray(r * field.components, (r + 1) * field.components));
    check(v.every(Number.isFinite), `${variable} is not finite at node ${id}`);
    return { x: model.coords[3 * i], y: model.coords[3 * i + 1], v };
  });
}

const soil = (values) => ({ smpPath: "Soil", lawId: "geoElastic2D", values });
const TERZAGHI = {
  YOUNG_MODULUS: 1000, POISSON_RATIO: 0, DENSITY_SOLID: 2000, DENSITY_WATER: 1000, POROSITY: 0.3,
  BULK_MODULUS_SOLID: 1e12, BULK_MODULUS_FLUID: 2e9, PERMEABILITY_XX: 1.17982e-15, PERMEABILITY_YY: 1.17982e-15,
  DYNAMIC_VISCOSITY: 1e-6,
};

/** Terzaghi: p(y, t) / p0 for a column drained at the top and impermeable at the bottom. */
function terzaghi(y, h, tv) {
  let sum = 0;
  for (let n = 0; n < 200; n++) {
    const m = (Math.PI / 2) * (2 * n + 1);
    sum += (2 / m) * Math.sin((m * (h - y)) / h) * Math.exp(-m * m * tv);
  }
  return sum;
}

const CASES = [
  {
    id: "terzaghi",
    mesh: () => column({ w: 0.05, h: 1, nx: 2, ny: 40 }),
    state(s) {
      // cv = k / (mu (1/(K + 4G/3) + n / Kf)) ~ 1/864000 m2/s, so Tv = 0.2 at 172800 s.
      Object.assign(s.values.problem, { formulation: "UPwSmallStrainFICElement", initialStage: "none", selfWeight: false, endTime: 172800, timeStep: 432, outputInterval: 50, theta: 1, maxIterations: 20 });
      s.materials = [soil(TERZAGHI)];
      s.assignments = [
        assign("parts", "Soil"),
        assign("displacement", "Bottom"),
        assign("displacement", "Sides", { fixX: true, fixY: false, fixZ: true }),
        assign("waterPressure", "Top", { value: 0 }),
        assign("lineLoad", "Top", { value: [0, -1, 0] }),
      ];
    },
    async check(dir) {
      const rows = await stageValues(dir, "vtk_output", "WATER_PRESSURE");
      const cv = 1 / 864000;
      const tv = (cv * 172800) / 1;
      let sq = 0;
      for (const r of rows) sq += (-r.v[0] - terzaghi(r.y, 1, tv)) ** 2;
      const rmse = Math.sqrt(sq / rows.length);
      const top = (await stageValues(dir, "vtk_output", "DISPLACEMENT")).filter((r) => Math.abs(r.y - 1) < 1e-9);
      const settle = -top[0].v[1];
      // U(t) from the same series; the final settlement is q H / E (nu = 0).
      let u = 1;
      for (let n = 0; n < 200; n++) { const m = (Math.PI / 2) * (2 * n + 1); u -= (2 / (m * m)) * Math.exp(-m * m * tv); }
      const expected = u / 1000;
      check(rmse < 0.03, `pore pressure RMSE ${rmse.toFixed(4)} against Terzaghi at Tv = ${tv}`);
      check(Math.abs(settle - expected) / expected < 0.05, `settlement ${settle} differs from ${expected}`);
      return `pore-pressure RMSE ${rmse.toFixed(4)}, settlement ${settle.toExponential(3)} m (theory ${expected.toExponential(3)})`;
    },
  },
  {
    id: "seepage",
    mesh: () => column({ w: 0.5, h: 2, nx: 2, ny: 8 }),
    state(s) {
      Object.assign(s.values.problem, { formulation: "SteadyStatePwElement", endTime: 1, timeStep: 1, outputInterval: 1 });
      s.materials = [soil({ ...TERZAGHI, PERMEABILITY_XX: 1e-12, PERMEABILITY_YY: 1e-12 })];
      s.assignments = [
        assign("parts", "Soil"),
        assign("hydrostatic", "Top", { level: 2, specificWeight: 9810 }),
        assign("waterPressure", "Bottom", { value: -40000 }),
      ];
    },
    async check(dir) {
      const rows = await stageValues(dir, "vtk_output", "WATER_PRESSURE");
      // Steady flow between p(2) = 0 and p(0) = -40000: linear (gravity is uniform).
      let worst = 0;
      for (const r of rows) worst = Math.max(worst, Math.abs(r.v[0] - -40000 * (1 - r.y / 2)));
      check(worst < 1, `steady pressure profile deviates by ${worst} Pa`);
      return `linear steady pressure profile within ${worst.toExponential(1)} Pa`;
    },
  },
  {
    id: "excavation",
    mesh: () => column({ w: 1, h: 2, nx: 4, ny: 8, excavateAbove: 1.5 }),
    state(s) {
      Object.assign(s.values.problem, { formulation: "UPwSmallStrainFICElement", initialStage: "k0", selfWeight: true, endTime: 1e5, timeStep: 1e4, excavationTime: 1e5, outputInterval: 5 });
      s.materials = [{ smpPath: "Soil", lawId: "geoMohr2D", values: { ...TERZAGHI, YOUNG_MODULUS: 2e7, POISSON_RATIO: 0.3, PERMEABILITY_XX: 1e-10, PERMEABILITY_YY: 1e-10, DYNAMIC_VISCOSITY: 1e-3, K0_NC: 0.5, GEO_COHESION: 5000, GEO_FRICTION_ANGLE: 30 } }];
      s.assignments = [
        assign("parts", "Soil"),
        assign("displacement", "Bottom"),
        assign("displacement", "Sides", { fixX: true, fixY: false, fixZ: true }),
        // Pore pressure held on the walls, so the soil stays drained after the top is dug out.
        assign("hydrostatic", "Sides", { level: 2, specificWeight: 9810 }),
        assign("excavation", "Dig"),
      ];
    },
    async check(dir) {
      const before = await stageValues(dir, "vtk_output_loading", "DISPLACEMENT");
      const after = await stageValues(dir, "vtk_output", "DISPLACEMENT");
      const heave = (rows) => Math.max(...rows.filter((r) => Math.abs(r.y - 1.5) < 1e-9).map((r) => r.v[1]));
      // Removing 0.5 m of soil unloads the column: the excavation floor rises.
      check(heave(after) - heave(before) > 1e-6, `no heave at the excavation floor (${heave(before)} -> ${heave(after)})`);
      return `excavation floor heaves ${(heave(after) - heave(before)).toExponential(2)} m after removing 0.5 m`;
    },
  },
];

async function main() {
  const argv = process.argv.slice(2);
  const opt = (name, env) => {
    const i = argv.indexOf(name);
    return process.env[env] || (i >= 0 ? argv[i + 1] : undefined);
  };
  const python = opt("--python", "KRATOS_PYTHON");
  const install = opt("--install", "KRATOS_INSTALL");
  const wanted = opt("--family", "VERIFY_FAMILY")?.split(",") ?? CASES.map((c) => c.id);
  const envDelta = computeKratosEnv({ platform: process.platform, installPath: install ?? "", extraEnv: {}, base: process.env });
  const probe = await probeKratosApplications({ python: python ?? "python3", envDelta, applications: ["GeoMechanicsApplication", "LinearSolversApplication"] });
  if (probe.unavailable) {
    console.error(`cannot probe Kratos with this python: ${probe.unavailable}`);
    process.exitCode = 2;
    return;
  }
  if (probe.missing?.length) {
    console.log(`SKIP: ${probe.missing.join(", ")} not importable`);
    return;
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "verify-geomechanics-"));
  let failed = 0;
  for (const c of CASES.filter((x) => wanted.includes(x.id))) {
    const dir = path.join(root, c.id);
    fs.mkdirSync(dir, { recursive: true });
    const meshPath = path.join(dir, "case.mdpa");
    fs.writeFileSync(meshPath, c.mesh());
    const state = defaultCaseState(geomechanics.decl);
    c.state(state);
    fs.writeFileSync(caseFilePath(meshPath), serializeCase(state));
    try {
      const reply = await caseRun({ meshPath, ...(python ? { python } : {}), ...(install ? { installPath: install } : {}), waitSeconds: 600, generate: true, force: true, problemtype: "geomechanics" });
      check(reply.status === "finished" && (reply.exitCode ?? 0) === 0, `run ${reply.status} (exit ${reply.exitCode}): see ${dir}`);
      console.log(`PASS ${c.id}: ${await c.check(dir)}`);
    } catch (error) {
      failed++;
      console.log(`FAIL ${c.id}: ${error.message}\n     case kept in ${dir}`);
    }
  }
  console.log(failed ? `${failed} case(s) failed` : "all cases passed");
  process.exitCode = failed ? 1 : 0;
}

await main();
