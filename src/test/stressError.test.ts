import * as assert from "node:assert/strict";
import { test } from "node:test";
import { estimateErrorModel } from "../parser/errorEstimate";
import { applyOpAsync, opRecordFromMessage } from "../parser/operations";
import { estimateStressErrorModel } from "../parser/stressError";
import type { MdpaModel } from "../parser/types";

function makeTriGrid(
  nx: number,
  ny: number,
  lx: number,
  ly: number,
  dispFn: (x: number, y: number) => [number, number]
): MdpaModel {
  const nodeIds: number[] = [];
  const coords: number[] = [];
  const disp: number[] = [];
  const idx = (ix: number, iy: number) => iy * (nx + 1) + ix + 1;

  for (let iy = 0; iy <= ny; iy++) {
    for (let ix = 0; ix <= nx; ix++) {
      const x = (ix / nx) * lx;
      const y = (iy / ny) * ly;
      const id = idx(ix, iy);
      nodeIds.push(id);
      coords.push(x, y, 0);
      const [ux, uy] = dispFn(x, y);
      disp.push(ux, uy, 0);
    }
  }

  const entityIds: number[] = [];
  const propIds: number[] = [];
  const conn: number[] = [];
  let eid = 1;
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const n00 = idx(ix, iy);
      const n10 = idx(ix + 1, iy);
      const n11 = idx(ix + 1, iy + 1);
      const n01 = idx(ix, iy + 1);
      entityIds.push(eid++, eid++);
      propIds.push(1, 1);
      conn.push(n00, n10, n11, n00, n11, n01);
    }
  }

  return {
    properties: [
      {
        id: 1,
        variables: {
          YOUNG_MODULUS: { kind: "number", value: 210e9 },
          POISSON_RATIO: { kind: "number", value: 0.3 },
        },
        tables: [],
      },
    ],
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(coords),
    nodeCount: nodeIds.length,
    blocks: [
      {
        kind: "Elements",
        name: "Element2D3N",
        entityIds: Int32Array.from(entityIds),
        propertyIds: Int32Array.from(propIds),
        connectivity: Int32Array.from(conn),
        count: entityIds.length,
        stride: 3,
      },
    ],
    subModelParts: [
      {
        name: "Body",
        path: "Body",
        nodeIds: Int32Array.from(nodeIds),
        elementIds: Int32Array.from(entityIds),
        conditionIds: Int32Array.from([]),
        geometryIds: Int32Array.from([]),
        constraintIds: Int32Array.from([]),
        children: [],
      },
    ],
    meta: [],
    is3D: false,
    fields: [
      {
        kind: "Nodal",
        variable: "DISPLACEMENT",
        components: 3,
        ids: Int32Array.from(nodeIds),
        values: Float64Array.from(disp),
      },
    ],
    constraints: [],
    diagnostics: [],
    bounds: { min: [0, 0, 0], max: [lx, ly, 0] },
  };
}

test("stressError is zero to round-off on a constant-stress patch test", () => {
  const nu = 0.3;
  const eps0 = 1e-3;
  const m = makeTriGrid(4, 3, 2, 1, (x, y) => [eps0 * x, -nu * eps0 * y]);
  const r = estimateStressErrorModel(m, { variable: "DISPLACEMENT" });
  assert.ok(r.relativeErrorPercent < 1e-6, `got ${r.relativeErrorPercent}%`);
  assert.equal(r.numSkipped, 0);
  const f = r.model.fields.find((x) => x.variable === "STRESS_ERROR")!;
  assert.ok(f && f.kind === "Elemental");
  for (let i = 0; i < f.values.length; i++) {
    assert.ok(f.values[i] < 10, `cell ${i} stress error ${f.values[i]}`);
  }
  assert.ok(r.advice.includes("Well resolved"));
});

test("stressError shows no error spike at a steel-aluminium interface under uniform tension", () => {
  // Left half (x in [0, 1]): Steel E1 = 210 GPa, nu = 0
  // Right half (x in [1, 2]): Aluminium E2 = 70 GPa, nu = 0
  // Uniform axial stress sigma0 = 100 MPa -> eps_x1 = sigma0/E1, eps_x2 = sigma0/E2
  const sigma0 = 100e6;
  const E1 = 210e9;
  const E2 = 70e9;
  const nu = 0;
  const m = makeTriGrid(4, 2, 2, 1, (x, _y) => {
    const ux =
      x <= 1
        ? (sigma0 / E1) * x
        : (sigma0 / E1) * 1 + (sigma0 / E2) * (x - 1);
    return [ux, 0];
  });
  m.properties = [
    {
      id: 1,
      variables: {
        YOUNG_MODULUS: { kind: "number", value: E1 },
        POISSON_RATIO: { kind: "number", value: nu },
      },
      tables: [],
    },
    {
      id: 2,
      variables: {
        YOUNG_MODULUS: { kind: "number", value: E2 },
        POISSON_RATIO: { kind: "number", value: nu },
      },
      tables: [],
    },
  ];
  // Assign property 1 to left half (ix=0,1 -> first 8 tris), property 2 to right half
  const b = m.blocks[0];
  const steelEids: number[] = [];
  const alumEids: number[] = [];
  for (let i = 0; i < b.count; i++) {
    const n0 = b.connectivity[i * 3] - 1;
    const n1 = b.connectivity[i * 3 + 1] - 1;
    const n2 = b.connectivity[i * 3 + 2] - 1;
    const xc = (m.coords[n0 * 3] + m.coords[n1 * 3] + m.coords[n2 * 3]) / 3;
    if (xc < 1) {
      b.propertyIds![i] = 1;
      steelEids.push(b.entityIds[i]);
    } else {
      b.propertyIds![i] = 2;
      alumEids.push(b.entityIds[i]);
    }
  }
  m.subModelParts = [
    {
      name: "Steel",
      path: "Steel",
      nodeIds: Int32Array.from([]),
      elementIds: Int32Array.from(steelEids),
      conditionIds: Int32Array.from([]),
      geometryIds: Int32Array.from([]),
      constraintIds: Int32Array.from([]),
      children: [],
    },
    {
      name: "Aluminium",
      path: "Aluminium",
      nodeIds: Int32Array.from([]),
      elementIds: Int32Array.from(alumEids),
      conditionIds: Int32Array.from([]),
      geometryIds: Int32Array.from([]),
      constraintIds: Int32Array.from([]),
      children: [],
    },
  ];

  const r = estimateStressErrorModel(m, { variable: "DISPLACEMENT" });
  assert.ok(r.relativeErrorPercent < 0.05, `interface spike: ${r.relativeErrorPercent}%`);
});

test("stressError falls monotonically over three refinements on a non-uniform field", () => {
  const dispFn = (x: number, y: number): [number, number] => [
    1e-3 * x * x,
    -0.3e-3 * x * y,
  ];
  const e1 = estimateStressErrorModel(makeTriGrid(2, 2, 1, 1, dispFn), { variable: "DISPLACEMENT" }).relativeErrorPercent;
  const e2 = estimateStressErrorModel(makeTriGrid(4, 4, 1, 1, dispFn), { variable: "DISPLACEMENT" }).relativeErrorPercent;
  const e3 = estimateStressErrorModel(makeTriGrid(8, 8, 1, 1, dispFn), { variable: "DISPLACEMENT" }).relativeErrorPercent;
  assert.ok(e1 > e2 && e2 > e3, `expected monotonic decrease, got ${e1} > ${e2} > ${e3}`);
});

test("stressError refuses missing materials or scalar fields by name", () => {
  const m = makeTriGrid(2, 2, 1, 1, (x, y) => [x, y]);
  m.properties = [];
  assert.throws(() => estimateStressErrorModel(m, { variable: "DISPLACEMENT" }), /materials|YOUNG_MODULUS/i);

  const m2 = makeTriGrid(2, 2, 1, 1, (x, y) => [x, y]);
  m2.fields.push({
    kind: "Nodal",
    variable: "TEMPERATURE",
    components: 1,
    ids: m2.nodeIds,
    values: new Float64Array(m2.nodeCount).fill(300),
  });
  assert.throws(() => estimateStressErrorModel(m2, { variable: "TEMPERATURE" }), /2- or 3-component/);
});

test("stressError works through estimateErrorModel, opRecordFromMessage, and applyOpAsync", async () => {
  const m = makeTriGrid(4, 4, 1, 1, (x, y) => [1e-3 * x * x, 0]);
  const r = await estimateErrorModel(m, { variable: "DISPLACEMENT", preset: "stressError" });
  assert.ok(r.relativeErrorPercent !== undefined && r.relativeErrorPercent > 0);
  assert.equal(r.output, "STRESS_ERROR");

  const rec = opRecordFromMessage({
    op: "estimateError",
    variable: "DISPLACEMENT",
    preset: "stressError",
  });
  assert.ok(rec && rec.op === "estimateError" && rec.preset === "stressError");
  const applied = await applyOpAsync(m, rec);
  assert.ok(!applied.noop);
  assert.ok(applied.message?.includes("relative energy-norm error"));
});
