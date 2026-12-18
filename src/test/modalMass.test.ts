import { test } from "node:test";
import assert from "node:assert/strict";
import { lumpedNodalMasses, modalMassTable, modeFrequencyHz } from "../parser/modalMass";
import type { MdpaModel } from "../parser/types";
import { VtkCellType } from "../parser/geometryMap";

/** A prismatic bar of hexahedra along x; nodes shared on a structured grid. */
function bar(nx: number, ny: number, nz: number, L: number): { model: MdpaModel; pos: Map<number, [number, number, number]> } {
  const dx = L / nx, dy = 1 / ny, dz = 1 / nz;
  const id = (ix: number, iy: number, iz: number): number => 1 + ix + (nx + 1) * (iy + (ny + 1) * iz);
  const nodeIds: number[] = [];
  const coords: number[] = [];
  const pos = new Map<number, [number, number, number]>();
  for (let iz = 0; iz <= nz; iz++)
    for (let iy = 0; iy <= ny; iy++)
      for (let ix = 0; ix <= nx; ix++) {
        const nid = id(ix, iy, iz);
        nodeIds.push(nid);
        coords.push(ix * dx, iy * dy, iz * dz);
        pos.set(nid, [ix * dx, iy * dy, iz * dz]);
      }
  const conn: number[] = [];
  const eids: number[] = [];
  let eid = 1;
  for (let iz = 0; iz < nz; iz++)
    for (let iy = 0; iy < ny; iy++)
      for (let ix = 0; ix < nx; ix++) {
        // VTK hex order: bottom face then top face.
        conn.push(
          id(ix, iy, iz), id(ix + 1, iy, iz), id(ix + 1, iy + 1, iz), id(ix, iy + 1, iz),
          id(ix, iy, iz + 1), id(ix + 1, iy, iz + 1), id(ix + 1, iy + 1, iz + 1), id(ix, iy + 1, iz + 1)
        );
        eids.push(eid++);
      }
  const count = eids.length;
  const model: MdpaModel = {
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(coords),
    blocks: [{
      kind: "Elements", name: "Hexahedra3D8", vtkCellType: VtkCellType.HEXAHEDRON,
      count, stride: 8, entityIds: Int32Array.from(eids),
      propertyIds: Int32Array.from(eids.map(() => 1)),
      connectivity: Int32Array.from(conn),
    }],
    subModelParts: [], meta: [], fields: [], diagnostics: [], is3D: true,
    bounds: { min: [0, 0, 0], max: [L, 1, 1] },
    properties: [{ id: 1, variables: { DENSITY: { kind: "number", value: 1 } }, tables: [] }],
  };
  return { model, pos };
}

/** Cantilever first bending mode (exact eigenfunction), tip-normalised. */
function cantileverPhi(x: number, L: number): number {
  const beta = 1.875_104_068_711_961;
  const xi = (beta * x) / L;
  const sigma = (Math.cosh(beta) + Math.cos(beta)) / (Math.sinh(beta) + Math.sin(beta));
  return Math.cosh(xi) - Math.cos(xi) - sigma * (Math.sinh(xi) - Math.sin(xi));
}

test("first bending mode of a cantilever carries ~61% of the mass in the bending direction", () => {
  const L = 10;
  const { model, pos } = bar(40, 2, 2, L);
  const { masses } = lumpedNodalMasses(model);
  const ids = [...model.nodeIds];
  let q = 0;
  const raw = ids.map((id) => cantileverPhi(pos.get(id)![0], L));
  ids.forEach((id, i) => { q += (masses.get(id) ?? 0) * raw[i] * raw[i]; });
  const scale = 1 / Math.sqrt(q);
  const values = new Float64Array(ids.length * 3);
  ids.forEach((id, i) => { values[i * 3 + 1] = raw[i] * scale; });
  const mode = {
    kind: "Nodal" as const, variable: "DISPLACEMENT", components: 3,
    ids: Int32Array.from(ids), values,
  };
  const r = modalMassTable(model, [{ label: "Mode 1 f=2.5 Hz", frameIndex: 0, field: mode }], { density: 1 });
  const row = r.rows[0];
  assert.equal(row.normalised, true);
  assert.ok(row.fraction, "mass columns present");
  assert.ok(Math.abs(row.fraction[1] - 0.6127) < 0.03, `fractionY ${row.fraction[1]}`);
  assert.ok(row.fraction[0] < 1e-9 && row.fraction[2] < 1e-9);
  assert.equal(row.frequencyHz, 2.5);
});

test("un-normalised eigenvectors get no mass columns, with the reason", () => {
  const L = 10;
  const { model, pos } = bar(8, 1, 1, L);
  const ids = [...model.nodeIds];
  const values = new Float64Array(ids.length * 3);
  ids.forEach((id, i) => { values[i * 3 + 1] = 3 * cantileverPhi(pos.get(id)![0], L); });
  const mode = { kind: "Nodal" as const, variable: "DISPLACEMENT", components: 3, ids: Int32Array.from(ids), values };
  const r = modalMassTable(model, [{ label: "Mode 1", frameIndex: 0, field: mode }], { density: 1 });
  assert.equal(r.rows[0].normalised, false);
  assert.equal(r.rows[0].effectiveMass, undefined);
  assert.match(r.rows[0].reason ?? "", /not 1/);
});

test("band flags and cumulative fractions", () => {
  const { model, pos } = bar(8, 1, 1, 10);
  const { masses } = lumpedNodalMasses(model, 1);
  const mk = (label: string, f: (x: number) => number, frameIndex: number) => {
    const ids = [...model.nodeIds];
    let q = 0;
    const raw = ids.map((id) => f(pos.get(id)![0]));
    ids.forEach((id, i) => { q += (masses.get(id) ?? 0) * raw[i] * raw[i]; });
    const s = 1 / Math.sqrt(q);
    const values = new Float64Array(ids.length * 3);
    ids.forEach((id, i) => { values[i * 3 + 1] = raw[i] * s; });
    return { label, frameIndex, field: { kind: "Nodal" as const, variable: "DISPLACEMENT", components: 3, ids: Int32Array.from(ids), values } };
  };
  const r = modalMassTable(model, [
    mk("Mode 1 f=2 Hz", (x) => cantileverPhi(x, 10), 0),
    mk("Mode 2 f=12 Hz", (x) => 1 - Math.cos((2 * Math.PI * x) / 10), 1),
  ], { density: 1, band: [1.8, 2.2], bandMargin: 0.05 });
  assert.equal(r.rows[0].inBand, true);
  assert.equal(r.rows[1].inBand, false);
  assert.ok((r.rows[1].cumulative?.[1] ?? 0) > (r.rows[0].fraction?.[1] ?? 0));
});

test("frequency labels: eigenvalue converts, omega converts, plain f passes", () => {
  assert.ok(Math.abs(modeFrequencyHz("EIGENVALUE = 246.74")! - 2.5) < 1e-6);
  assert.ok(Math.abs(modeFrequencyHz("omega=15.708")! - 2.5) < 1e-3);
  assert.equal(modeFrequencyHz("Mode 3 f=7.25 Hz"), 7.25);
  // Kratos' eigen post labels: <mode>_EigenFrequency_[Hz]_<f>_<VAR>.
  assert.equal(modeFrequencyHz("1_EigenFrequency_[Hz]_10.8096_DISPLACEMENT"), 10.8096);
  assert.equal(modeFrequencyHz("no number here"), undefined);
});
