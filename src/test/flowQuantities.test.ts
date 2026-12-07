import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseMdpa } from "../parser/mdpaParser";
import { computeFlowQuantities } from "../parser/flowQuantities";
import { deriveMesh } from "../parser/deriveMesh";
import { attachNodalField } from "../parser/meshioAdapter";
import { MdpaModel } from "../parser/types";

function makeTetBox(nx = 3, ny = 3, nz = 3, Lx = 1, Ly = 1, Lz = 1): MdpaModel {
  const lines: string[] = ["Begin Nodes"];
  const idx = (i: number, j: number, k: number) => 1 + i + (nx + 1) * (j + (ny + 1) * k);
  for (let k = 0; k <= nz; k++) {
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        lines.push(`${idx(i, j, k)} ${(i / nx) * Lx} ${(j / ny) * Ly} ${(k / nz) * Lz}`);
      }
    }
  }
  lines.push("End Nodes", "Begin Elements Element3D4N");
  let eid = 1;
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const n000 = idx(i, j, k), n100 = idx(i + 1, j, k);
        const n010 = idx(i, j + 1, k), n110 = idx(i + 1, j + 1, k);
        const n001 = idx(i, j, k + 1), n101 = idx(i + 1, j, k + 1);
        const n011 = idx(i, j + 1, k + 1), n111 = idx(i + 1, j + 1, k + 1);
        const tets = [
          [n000, n100, n110, n111],
          [n000, n110, n010, n111],
          [n000, n010, n011, n111],
          [n000, n011, n001, n111],
          [n000, n001, n101, n111],
          [n000, n101, n100, n111],
        ];
        for (const t of tets) lines.push(`${eid++} 1 ${t.join(" ")}`);
      }
    }
  }
  lines.push("End Elements", "Begin Conditions SurfaceCondition3D3N");
  let cid = 1;
  const wallCondIds: number[] = [];
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      // Bottom wall y = 0
      const b00 = idx(i, 0, k), b10 = idx(i + 1, 0, k), b01 = idx(i, 0, k + 1), b11 = idx(i + 1, 0, k + 1);
      wallCondIds.push(cid);
      lines.push(`${cid++} 1 ${b00} ${b10} ${b11}`);
      wallCondIds.push(cid);
      lines.push(`${cid++} 1 ${b00} ${b11} ${b01}`);
      // Top wall y = Ly
      const t00 = idx(i, ny, k), t10 = idx(i + 1, ny, k), t01 = idx(i, ny, k + 1), t11 = idx(i + 1, ny, k + 1);
      wallCondIds.push(cid);
      lines.push(`${cid++} 1 ${t00} ${t11} ${t10}`);
      wallCondIds.push(cid);
      lines.push(`${cid++} 1 ${t00} ${t01} ${t11}`);
    }
  }
  lines.push("End Conditions", "Begin SubModelPart Walls", "Begin SubModelPartConditions");
  for (const id of wallCondIds) lines.push(String(id));
  lines.push("End SubModelPartConditions", "End SubModelPart");
  return parseMdpa(lines.join("\n"));
}

test("solid-body rotation reads vorticity 2*omega and Q = omega^2 everywhere", async () => {
  const omega = 3.5;
  let m = makeTetBox(2, 2, 2);
  const vel = new Float64Array(m.nodeCount * 3);
  for (let i = 0; i < m.nodeCount; i++) {
    const x = m.coords[i * 3];
    const y = m.coords[i * 3 + 1];
    vel[i * 3] = -omega * y;
    vel[i * 3 + 1] = omega * x;
    vel[i * 3 + 2] = 0;
  }
  m = attachNodalField(m, { variable: "VELOCITY", components: 3, ids: Int32Array.from(m.nodeIds), values: vel }).model;
  const res = await computeFlowQuantities(m, {
    quantities: ["vorticity", "vorticityMagnitude", "qCriterion", "strainRate", "lambda2"],
    method: "green-gauss",
  });
  const wMag = res.model.fields.find((f) => f.variable === "VORTICITY_MAGNITUDE")!;
  const qCrit = res.model.fields.find((f) => f.variable === "Q_CRITERION")!;
  const strain = res.model.fields.find((f) => f.variable === "STRAIN_RATE")!;
  assert.ok(wMag && qCrit && strain);
  for (let i = 0; i < m.nodeCount; i++) {
    assert.ok(Math.abs(wMag.values[i] - 2 * omega) < 1e-6, `vorticity ${wMag.values[i]}`);
    assert.ok(Math.abs(qCrit.values[i] - omega * omega) < 1e-5, `Q ${qCrit.values[i]}`);
    assert.ok(strain.values[i] < 1e-6, `strain ${strain.values[i]}`);
  }
});

test("plane Couette field reads wall shear mu*U/h on both walls within 1%", async () => {
  const U = 2.0, h = 0.5, mu = 0.015;
  let m = makeTetBox(2, 2, 2, 1, h, 1);
  const vel = new Float64Array(m.nodeCount * 3);
  for (let i = 0; i < m.nodeCount; i++) {
    const y = m.coords[i * 3 + 1];
    vel[i * 3] = (U * y) / h;
  }
  m = attachNodalField(m, { variable: "VELOCITY", components: 3, ids: Int32Array.from(m.nodeIds), values: vel }).model;
  const res = await computeFlowQuantities(m, {
    quantities: ["wallShearStress"],
    viscosity: mu,
    wallPart: "Walls",
    wallFunctionActive: true,
    method: "least-squares",
  });
  const wss = res.model.fields.find((f) => f.variable === "WALL_SHEAR_STRESS")!;
  assert.ok(wss && wss.ids.length > 0);
  const expected = (mu * U) / h;
  for (let i = 0; i < wss.ids.length; i++) {
    const mag = Math.hypot(wss.values[i * 3], wss.values[i * 3 + 1], wss.values[i * 3 + 2]);
    assert.ok(Math.abs(mag - expected) / expected < 0.01, `got ${mag}, expected ${expected}`);
  }
  assert.match(res.summary, /resolved tangential shear part only/);
});

test("Cp at stagnation point reads 1 and missing references are refused by name", async () => {
  let m = makeTetBox(1, 1, 1);
  const pRef = 101325, rho = 1.225, uRef = 10;
  const pStag = pRef + 0.5 * rho * uRef * uRef;
  const pVals = new Float64Array(m.nodeCount).fill(pStag);
  const uVals = new Float64Array(m.nodeCount * 3).fill(0);
  m = attachNodalField(m, { variable: "PRESSURE", components: 1, ids: Int32Array.from(m.nodeIds), values: pVals }).model;
  m = attachNodalField(m, { variable: "VELOCITY", components: 3, ids: Int32Array.from(m.nodeIds), values: uVals }).model;

  await assert.rejects(
    computeFlowQuantities(m, { quantities: ["pressureCoefficient"], density: rho, refSpeed: uRef }),
    /refPressure/
  );
  await assert.rejects(
    computeFlowQuantities(m, { quantities: ["totalPressure"] }),
    /density/
  );
  await assert.rejects(
    computeFlowQuantities(m, { quantities: ["wallShearStress"], viscosity: 0.01 }),
    /wallPart/
  );

  const res = await computeFlowQuantities(m, {
    quantities: ["pressureCoefficient", "totalPressure"],
    refPressure: pRef,
    density: rho,
    refSpeed: uRef,
  });
  const cp = res.model.fields.find((f) => f.variable === "CP")!;
  const p0 = res.model.fields.find((f) => f.variable === "TOTAL_PRESSURE")!;
  assert.ok(Math.abs(cp.values[0] - 1) < 1e-12);
  assert.ok(Math.abs(p0.values[0] - pStag) < 1e-9);

  // Also check deriveMesh integration
  const derived = await deriveMesh(m, {
    kind: "flowQuantities",
    quantities: ["pressureCoefficient"],
    refPressure: pRef,
    density: rho,
    refSpeed: uRef,
  });
  assert.match(derived.summary, /CP \(Cp =/);
  assert.equal(derived.suffix, "flow");
  void fs; void os; void path;
});
