import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSectionResultant } from "../parser/sectionResultantHost";
import { computeSectionResultantTs } from "../parser/sectionResultant";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import type { SectionResultantOptions, SectionResultantReport } from "../parser/sectionResultant";
import type { MdpaModel, SubModelPart } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmSectionResultant;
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
  assert.equal(got.equilibriumError, want.equilibriumError, `${label} equilibrium`);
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

test("section resultant WASM errors and solid-stress fallback match TS", opts, () => {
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
  // Solid-stress branch stays on the TS oracle but must match through the host dispatcher.
  const solid = boxModel();
  solid.fields = [{
    kind: "Nodal", variable: "CAUCHY_STRESS_TENSOR", components: 6,
    ids: solid.nodeIds, values: Float64Array.from({ length: 48 }, (_, i) => (i % 6 === 0 ? 10 : 0)),
  }];
  const options: SectionResultantOptions = { origin: [0.5, 0.5, 0.5], normal: [1, 0, 0], stressField: "CAUCHY_STRESS_TENSOR" };
  const got = computeSectionResultant(solid, options);
  const want = computeSectionResultantTs(solid, options);
  assert.equal(got.source, "solidStress");
  compareReports(got, want, "solid fallback");
});
