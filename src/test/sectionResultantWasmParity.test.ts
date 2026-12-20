import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSectionResultant } from "../parser/sectionResultantHost";
import { computeSectionResultantTs } from "../parser/sectionResultant";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import type { SectionResultantOptions, SectionResultantReport } from "../parser/sectionResultant";
import type { MdpaModel, SubModelPart } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmSectionResultant && !!loadMdpaWasm()?.WasmSolidSectionResultant;
const opts = { skip: available ? false : "mdpa-core WASM with WasmSectionResultant not built" };

function near(a: number, b: number, label: string, tol = 1e-10): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function compareReports(got: SectionResultantReport, want: SectionResultantReport, label: string): void {
  assert.equal(got.source, want.source, `${label} source`);
  assert.equal(got.variable, want.variable, `${label} variable`);
  near(got.equilibriumError, want.equilibriumError, `${label} equilibrium`, 1e-10);
  for (const key of ["origin", "normal", "referencePoint"] as const) {
    for (let k = 0; k < 3; k++) near(got[key][k], want[key][k], `${label} ${key}[${k}]`);
  }
  const compareBucket = (g: SectionResultantReport["total"], w: SectionResultantReport["total"], where: string) => {
    assert.equal(g.part, w.part, `${where} part`);
    assert.equal(g.polygonCount, w.polygonCount, `${where} polygonCount`);
    near(g.area, w.area, `${where} area`);
    for (const key of ["centroid", "force", "moment"] as const) {
      for (let k = 0; k < 3; k++) near(g[key][k], w[key][k], `${where} ${key}[${k}]`);
    }
    near(g.normalForce, w.normalForce, `${where} normalForce`);
    near(g.shearForce, w.shearForce, `${where} shearForce`);
    near(g.torsionMoment, w.torsionMoment, `${where} torsionMoment`);
    near(g.bendingMoment, w.bendingMoment, `${where} bendingMoment`);
  };
  compareBucket(got.total, want.total, `${label} total`);
  assert.equal(got.byPart.length, want.byPart.length, `${label} byPart length`);
  for (let i = 0; i < want.byPart.length; i++) {
    compareBucket(got.byPart[i], want.byPart[i], `${label} part ${i}`);
  }
}

function check(model: MdpaModel, options: SectionResultantOptions, label: string): void {
  const got = computeSectionResultant(model, options);
  const want = computeSectionResultantTs(model, options);
  assert.equal(got.source, "sectionForces");
  compareReports(got, want, label);
}

function part(path: string, elements: number[], children: SubModelPart[] = []): SubModelPart {
  return {
    name: path.split("/").pop()!,
    path,
    nodeIds: new Int32Array(0),
    elementIds: Int32Array.from(elements),
    conditionIds: new Int32Array(0),
    geometryIds: new Int32Array(0),
    constraintIds: new Int32Array(0),
    children,
  };
}

function barModel(): MdpaModel {
  return {
    nodeCount: 2,
    nodeIds: Int32Array.of(1, 2),
    coords: Float32Array.of(0, 0, 0, 4, 0, 0),
    blocks: [{
      kind: "Elements", name: "Beam3D2N", vtkCellType: 3, count: 1, stride: 2,
      entityIds: Int32Array.of(1), propertyIds: Int32Array.of(0),
      connectivity: Int32Array.of(1, 2),
    }],
    subModelParts: [],
    meta: [],
    fields: [
      { kind: "Elemental", variable: "FORCE", components: 3, ids: Int32Array.of(1), values: Float64Array.of(50, 10, 0) },
      { kind: "Elemental", variable: "MOMENT", components: 3, ids: Int32Array.of(1), values: Float64Array.of(0, 0, 200) },
    ],
    diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [4, 0, 0] },
  };
}

function boxModel(): MdpaModel {
  const nodeIds = Int32Array.from({ length: 8 }, (_, i) => i + 1);
  const coords = Float32Array.of(
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1
  );
  const block = (name: string, ids: number[], conn: number[]) => ({
    kind: "Elements" as const, name, vtkCellType: 12, count: ids.length, stride: 8,
    entityIds: Int32Array.from(ids), propertyIds: new Int32Array(ids.length),
    connectivity: Int32Array.from(conn),
  });
  return {
    nodeCount: 8,
    nodeIds,
    coords,
    blocks: [
      block("HexaA", [1, 2], [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8]),
      block("HexaB", [3], [1, 2, 3, 4, 5, 6, 7, 8]),
    ],
    subModelParts: [
      part("Body", [1], [part("Body/Sub", [1, 2], [part("Body/Sub/Leaf", [2])])]),
      part("Other", [2, 3]),
      part("Body/Sub", [1]),
    ],
    meta: [],
    fields: [
      {
        kind: "Nodal", variable: "NFORCE", components: 2,
        ids: nodeIds, values: Float64Array.from({ length: 16 }, (_, i) => 1 + i * 0.25),
      },
    ],
    diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

test("section resultant WASM matches TS for section-force/moment fields and part filters", opts, () => {
  const bar = barModel();
  check(bar, { origin: [2, 0, 0], normal: [1, 0, 0], sectionForceField: "FORCE", sectionMomentField: "MOMENT" }, "beam");
  check(bar, { origin: [2, 0, 0], normal: [2, 0, 0], sectionForceField: "FORCE" }, "beam no moment, scaled normal");
  check(bar, { origin: [2, 0, 0], normal: [1, 0, 0], sectionForceField: "FORCE", referencePoint: [1, 2, 3] }, "beam reference");

  const box = boxModel();
  check(box, { origin: [0.5, 0.5, 0.5], normal: [1, 0, 0], sectionForceField: "NFORCE" }, "box all");
  check(box, { origin: [0.5, 0.5, 0.5], normal: [1, 0, 0], sectionForceField: "NFORCE", parts: ["Body/Sub"] }, "box filter");
  check(box, { origin: [0.5, 0.5, 0.5], normal: [0, 1, 0], sectionForceField: "NFORCE", parts: ["Other", "Body/Sub/Leaf"] }, "box multi filter");
  check(box, { origin: [0.2, 0.2, 0.2], normal: [1, 1, 1], sectionForceField: "NFORCE", referencePoint: [0.1, 0.2, 0.3] }, "box diagonal");
});

test("section resultant WASM errors and solid-stress plane-cut branch match TS", opts, () => {
  const bar = barModel();
  assert.throws(() => computeSectionResultant(bar, { origin: [2, 0, 0], normal: [1, 0, 0], sectionForceField: "NOPE" }), /No section force field named/);
  assert.throws(() => computeSectionResultant(bar, { origin: [2, 0, 0], normal: [0, 0, 0], sectionForceField: "FORCE" }), /Section normal must be a non-zero vector/);
  assert.throws(
    () => computeSectionResultant(bar, { origin: [9, 0, 0], normal: [1, 0, 0], sectionForceField: "FORCE" }),
    /does not intersect any structural elements carrying section forces/
  );
  const box = boxModel();
  assert.throws(() => computeSectionResultant(box, { origin: [0.5, 0.5, 0.5], normal: [1, 0, 0], sectionForceField: "NFORCE", parts: ["Nonexistent"] }), /does not intersect any structural elements carrying section forces/);
  assert.throws(() => computeSectionResultantTs(box, { origin: [0.5, 0.5, 0.5], normal: [1, 0, 0], sectionForceField: "NFORCE", parts: ["Nonexistent"] }), /does not intersect any structural elements carrying section forces/);
  // Solid-stress branch now runs the plane cut in WASM and matches the TS oracle.
  const solid = boxModel();
  solid.fields = [{
    kind: "Nodal", variable: "CAUCHY_STRESS_TENSOR", components: 6,
    ids: solid.nodeIds, values: Float64Array.from({ length: 48 }, (_, i) => (i % 6 === 0 ? 10 : 0)),
  }];
  const options: SectionResultantOptions = { origin: [0.5, 0.5, 0.5], normal: [1, 0, 0], stressField: "CAUCHY_STRESS_TENSOR" };
  const got = computeSectionResultant(solid, options);
  const want = computeSectionResultantTs(solid, options);
  assert.equal(got.source, "solidStress");
  compareReports(got, want, "solid");
});

function gridHexModel(): MdpaModel {
  const n = 2;
  const np = (n + 1) ** 3;
  const idx = (i: number, j: number, k: number) => i + j * (n + 1) + k * (n + 1) * (n + 1) + 1;
  const nodeIds = Int32Array.from({ length: np }, (_, i) => i + 1);
  const coords = new Float32Array(np * 3);
  const nvals = new Float64Array(np * 6);
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const p = idx(i, j, k) - 1;
    const x = i * 1.1, y = j * 0.9 + 0.02, z = k * 1.3;
    coords.set([x, y, z], p * 3);
    nvals.set([10 + x, 2 + y, -1 + z, 0.5 * x * y, 0.25 * y * z, 0.75 * x * z], p * 6);
  }
  const eids: number[] = [];
  const conn: number[] = [];
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    eids.push(eids.length + 1);
    conn.push(
      idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
      idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1)
    );
  }
  const entityIds = Int32Array.from(eids);
  const evalues = Float64Array.from({ length: eids.length * 6 }, (_, i) => (i % 6 === 0 ? 100 : (i % 6 === 3 ? 7 : 0)));
  return {
    nodeCount: np,
    nodeIds,
    coords,
    blocks: [
      { kind: "Elements", name: "Hexa", vtkCellType: 12, count: eids.length, stride: 8, entityIds, connectivity: Int32Array.from(conn) },
      { kind: "Elements", name: "Points", vtkCellType: 1, count: 1, stride: 1, entityIds: Int32Array.of(99), connectivity: Int32Array.of(1) },
    ],
    subModelParts: [
      part("Body", [1, 2, 3, 4], [part("Body/Top", [1, 2], [part("Body/Top/Far", [1])])]),
      part("Other", [5, 6, 7, 8]),
    ],
    meta: [],
    fields: [
      { kind: "Nodal", variable: "STRESS", components: 6, ids: nodeIds, values: nvals },
      { kind: "Elemental", variable: "STRESS_E", components: 6, ids: entityIds, values: evalues },
      {
        kind: "Nodal", variable: "STRESS4", components: 4, ids: nodeIds,
        values: Float64Array.from({ length: np * 4 }, (_, i) => (i % 4 === 0 ? 5 : i % 4 === 1 ? -2 : 0.5)),
      },
    ],
    diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [2.2, 1.82, 2.6] },
  };
}

test("solid-stress resultant WASM matches TS across layouts, parts, filters and element fields", opts, () => {
  const model = gridHexModel();
  const cases: SectionResultantOptions[] = [
    { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "STRESS" },
    { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "STRESS", parts: ["Body/Top"] },
    { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "STRESS", parts: ["Other", "Body/Top/Far"], referencePoint: [0.2, 0.3, 0.4] },
    { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "STRESS_E" },
    { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "STRESS_E", parts: ["Body"], referencePoint: [0.1, 0.1, 0.1] },
    { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "STRESS4", layout: "full2x2" },
    { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "STRESS", layout: { xx: 5, yy: 4, zz: 3, xy: 2, yz: 1, xz: 0 }, shear: "engineering" },
  ];
  for (let i = 0; i < cases.length; i++) {
    const got = computeSectionResultant(model, cases[i]);
    const want = computeSectionResultantTs(model, cases[i]);
    assert.equal(got.source, "solidStress");
    compareReports(got, want, `solid case ${i}`);
  }
  // Errors: missing stress field, unsupported width, non-intersecting plane, no values on cut.
  assert.throws(() => computeSectionResultant(model, { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "NOPE" }), /No Nodal or Elemental field named/);
  const bad = gridHexModel();
  bad.fields.push({ kind: "Nodal", variable: "STRESS5", components: 5, ids: bad.nodeIds, values: new Float64Array(bad.nodeCount * 5) });
  assert.throws(() => computeSectionResultant(bad, { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "STRESS5" }), /4-, 6- or 9-component tensor/);
  assert.throws(() => computeSectionResultant(model, { origin: [20, 0, 0], normal: [1, 0, 0], stressField: "STRESS" }), /does not intersect any volume cells/);
  const noValues = gridHexModel();
  noValues.fields[0].ids = Int32Array.of(1);
  noValues.fields[0].values = Float64Array.of(1, 0, 0, 0, 0, 0);
  assert.throws(() => computeSectionResultant(noValues, { origin: [0.73, 0.9, 0.45], normal: [1, 0.2, 0.05], stressField: "STRESS" }), /No cut polygons carried values/);
});
