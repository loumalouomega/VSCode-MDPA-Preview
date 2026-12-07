import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";
import {
  computeSectionResultant,
  linearizeStressAlongPath,
  sectionResultantToCsv,
  stressLinearizationToCsv,
} from "../parser/sectionResultant";
import { VtkCellType } from "../parser/geometryMap";
import type { MdpaModel } from "../parser/types";
import { writeMeshFile } from "../parser/writers/meshWriter";
import { meshLinearizeStress, meshSectionResultant } from "../mcp/tools";
import { runMeshAnalysis, WORKER_KINDS } from "../meshAnalysis";

function hexBarModel(
  L: number,
  w: number,
  h: number,
  stressFn: (x: number, y: number, z: number) => [number, number, number, number, number, number]
): MdpaModel {
  // Single hexahedron [0, L] x [-w/2, w/2] x [-h/2, h/2]
  const nodeIds = Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const hw = w / 2;
  const hh = h / 2;
  const coords = Float32Array.from([
    0, -hw, -hh,
    L, -hw, -hh,
    L, hw, -hh,
    0, hw, -hh,
    0, -hw, hh,
    L, -hw, hh,
    L, hw, hh,
    0, hw, hh,
  ]);
  const stressVals = new Float64Array(8 * 6);
  for (let i = 0; i < 8; i++) {
    const s = stressFn(coords[i * 3], coords[i * 3 + 1], coords[i * 3 + 2]);
    for (let k = 0; k < 6; k++) stressVals[i * 6 + k] = s[k];
  }
  return {
    nodeCount: 8,
    nodeIds,
    coords,
    blocks: [
      {
        kind: "Elements",
        name: "Hexahedra3D8N",
        vtkCellType: VtkCellType.HEXAHEDRON,
        count: 1,
        stride: 8,
        entityIds: Int32Array.from([1]),
        connectivity: Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8]),
      },
    ],
    subModelParts: [
      {
        name: "Bar",
        path: "Bar",
        nodeIds: Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8]),
        elementIds: Int32Array.from([1]),
        conditionIds: new Int32Array(0),
        geometryIds: new Int32Array(0),
        constraintIds: new Int32Array(0),
        children: [],
      },
    ],
    meta: [],
    fields: [
      {
        kind: "Nodal",
        variable: "CAUCHY_STRESS_TENSOR",
        components: 6,
        ids: new Int32Array(nodeIds),
        values: stressVals,
      },
    ],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, -hw, -hh], max: [L, hw, hh] },
  };
}

test("axial bar under load P reads section force P and zero moment at any cut", () => {
  const P = 120;
  const w = 2;
  const h = 3;
  const sigma = P / (w * h);
  const model = hexBarModel(10, w, h, () => [sigma, 0, 0, 0, 0, 0]);

  const r = computeSectionResultant(model, {
    origin: [4, 0, 0],
    normal: [1, 0, 0],
    stressField: "CAUCHY_STRESS_TENSOR",
  });

  assert.equal(r.source, "solidStress");
  assert.ok(Math.abs(r.total.area - w * h) < 1e-6);
  assert.ok(Math.abs(r.total.force[0] - P) < 1e-6);
  assert.ok(Math.abs(r.total.force[1]) < 1e-6);
  assert.ok(Math.abs(r.total.force[2]) < 1e-6);
  assert.ok(Math.abs(r.total.moment[0]) < 1e-6);
  assert.ok(Math.abs(r.total.moment[1]) < 1e-6);
  assert.ok(Math.abs(r.total.moment[2]) < 1e-6);
  assert.ok(r.equilibriumError < 1e-12);
  assert.equal(r.byPart.length, 1);
  assert.equal(r.byPart[0].part, "Bar");
  assert.ok(sectionResultantToCsv(r).includes("normal_force"));
});

test("cantilever cut at distance d from tip load P reads shear P and moment P*d", () => {
  const L = 10;
  const b = 2;
  const h = 2; // I_z = b * h^3 / 12 = 16 / 12 = 4/3
  const Iz = (b * h * h * h) / 12;
  const P = 24;
  // Bending stress sigma_xx = -P*(L - x)*y / Iz, shear tau_xy = P / (b*h)
  // Note: Voigt 6-component order in tensorInvariants.ts is [xx, yy, zz, xy, yz, xz]
  const model = hexBarModel(L, h, b, (x, y) => [
    (-P * (L - x) * y) / Iz,
    0,
    0,
    P / (b * h),
    0,
    0,
  ]);

  const cutX = 3; // distance from tip = L - 3 = 7
  const d = L - cutX;
  const r = computeSectionResultant(model, {
    origin: [cutX, 0, 0],
    normal: [1, 0, 0],
    stressField: "CAUCHY_STRESS_TENSOR",
  });

  assert.ok(Math.abs(r.total.force[0]) < 1e-5, `expected Fx ~ 0, got ${r.total.force[0]}`);
  assert.ok(Math.abs(r.total.force[1] - P) < 1e-5, `expected Fy ~ ${P}, got ${r.total.force[1]}`);
  // Moment about z: integral of (-y * sigma_xx) dA = P * d * (integral y^2 dA) / Iz = P * d
  assert.ok(Math.abs(Math.abs(r.total.moment[2]) - P * d) < 1e-4, `expected |Mz| ~ ${P * d}, got ${r.total.moment[2]}`);
});

test("beam section forces are summed directly without recomputing from stress", () => {
  const model: MdpaModel = {
    nodeCount: 2,
    nodeIds: Int32Array.from([1, 2]),
    coords: Float32Array.from([0, 0, 0, 4, 0, 0]),
    blocks: [
      {
        kind: "Elements",
        name: "Beam3D2N",
        vtkCellType: VtkCellType.LINE,
        count: 1,
        stride: 2,
        entityIds: Int32Array.from([1]),
        connectivity: Int32Array.from([1, 2]),
      },
    ],
    subModelParts: [],
    meta: [],
    fields: [
      { kind: "Elemental", variable: "FORCE", components: 3, ids: Int32Array.from([1]), values: Float64Array.from([50, 10, 0]) },
      { kind: "Elemental", variable: "MOMENT", components: 3, ids: Int32Array.from([1]), values: Float64Array.from([0, 0, 200]) },
    ],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [4, 0, 0] },
  };
  const r = computeSectionResultant(model, {
    origin: [2, 0, 0],
    normal: [1, 0, 0],
    sectionForceField: "FORCE",
    sectionMomentField: "MOMENT",
  });
  assert.equal(r.source, "sectionForces");
  assert.deepEqual(r.total.force, [50, 10, 0]);
  assert.deepEqual(r.total.moment, [0, 0, 200]);
});

test("linear through-thickness stress linearises to exact membrane and bending parts with zero peak", async () => {
  const sigmaM = 100;
  const sigmaB = 60;
  const h = 2;
  // y goes from -1 to +1 (thickness t = 2). At y=-1 (dist=0): sigmaM + sigmaB; at y=+1 (dist=2): sigmaM - sigmaB.
  const model = hexBarModel(4, h, 2, (_x, y) => [sigmaM - (sigmaB * y) / (h / 2), 0, 0, 0, 0, 0]);

  const lin = await linearizeStressAlongPath(model, {
    points: [
      [2, -1, 0],
      [2, 1, 0],
    ],
    variable: "CAUCHY_STRESS_TENSOR",
    samples: 51,
  });

  assert.equal(lin.sampleCount, 51);
  assert.equal(lin.covered, 51);
  assert.ok(Math.abs(lin.membrane.components[0] - sigmaM) < 1e-6);
  assert.ok(Math.abs(lin.membrane.vonMises - sigmaM) < 1e-6);
  assert.ok(Math.abs(lin.bendingAtStart.components[0] - sigmaB) < 1e-6);
  assert.ok(Math.abs(lin.bendingAtStart.vonMises - sigmaB) < 1e-6);
  assert.ok(lin.peakMaxVonMises < 1e-9, `expected zero peak, got ${lin.peakMaxVonMises}`);
  assert.ok(stressLinearizationToCsv(lin).includes("membrane_von_mises"));
});

test("MCP mesh_section_resultant and mesh_linearize_stress return reports and write CSV", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "section-lin-"));
  try {
    const meshPath = path.join(dir, "bar.vtu");
    const secCsv = path.join(dir, "section.csv");
    const linCsv = path.join(dir, "linearize.csv");
    const model = hexBarModel(4, 2, 2, (_x, y) => [100 - 50 * y, 0, 0, 0, 0, 0]);
    fs.writeFileSync(meshPath, writeMeshFile(model, ".vtu"), "utf8");

    const sec = (await meshSectionResultant({
      path: meshPath,
      origin: [2, 0, 0],
      normal: [1, 0, 0],
      stressField: "CAUCHY_STRESS_TENSOR",
      outputPath: secCsv,
    })) as { total: { normalForce: number }; outputPath: string };
    assert.ok(Math.abs(sec.total.normalForce - 400) < 1e-4);
    assert.ok(fs.existsSync(secCsv));

    const lin = (await meshLinearizeStress({
      path: meshPath,
      points: [
        [2, -1, 0],
        [2, 1, 0],
      ],
      variable: "CAUCHY_STRESS_TENSOR",
      samples: 21,
      outputPath: linCsv,
    })) as { membrane: { vonMises: number }; peakMaxVonMises: number; outputPath: string };
    assert.ok(Math.abs(lin.membrane.vonMises - 100) < 1e-4);
    assert.ok(lin.peakMaxVonMises < 1e-6);
    assert.ok(fs.existsSync(linCsv));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("runMeshAnalysis handles sectionResultant and linearizeStress with seq echo", async () => {
  assert.ok(WORKER_KINDS.has("sectionResultant"));
  assert.ok(WORKER_KINDS.has("linearizeStress"));
  const model = hexBarModel(4, 2, 2, (_x, y) => [100 - 50 * y, 0, 0, 0, 0, 0]);
  const secRes = (await runMeshAnalysis(
    {
      type: "meshAnalysis",
      kind: "sectionResultant",
      seq: 11,
      sectionResultant: { origin: [2, 0, 0], normal: [1, 0, 0], stressField: "CAUCHY_STRESS_TENSOR" },
    },
    model
  )) as { seq: number; report: { total: { normalForce: number } } };
  assert.equal(secRes.seq, 11);
  assert.ok(Math.abs(secRes.report.total.normalForce - 400) < 1e-4);

  const linRes = (await runMeshAnalysis(
    {
      type: "meshAnalysis",
      kind: "linearizeStress",
      seq: 12,
      linearizeStress: { points: [[2, -1, 0], [2, 1, 0]], variable: "CAUCHY_STRESS_TENSOR", samples: 21 },
    },
    model
  )) as { seq: number; report: { membrane: { vonMises: number }; peakMaxVonMises: number } };
  assert.equal(linRes.seq, 12);
  assert.ok(Math.abs(linRes.report.membrane.vonMises - 100) < 1e-4);
  assert.ok(linRes.report.peakMaxVonMises < 1e-6);
});

