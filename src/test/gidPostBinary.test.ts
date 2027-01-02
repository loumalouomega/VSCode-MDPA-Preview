import { test } from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { parseMeshFile } from "../parser/meshFileParser";

// A solver-written GiD binary post file (EigenCheck, StructuralMechanicsApplication
// tests): 5 nodes, 4 triangles, DISPLACEMENT (vector), VOLUMETRIC_STRAIN (scalar)
// and CAUCHY_STRESS_VECTOR (matrix on Gauss points). meshio++'s gid reader returns
// the mesh but NO result data for .post.bin (verified 2026-12-14), so these values
// are the roadmap item 48a regression: independently decoded from the chunk stream
// (gunzip + record walk) and pinned here.
const FIXTURE = path.join(__dirname, "..", "..", "src", "test", "fixtures", "gid-post", "MainModelPartTriangle.post.bin");

const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-15 + Math.abs(b) * 1e-6;

test("native .post.bin reader surfaces mesh, nodal results and Gauss-point tensors (item 48a)", async () => {
  const model = await parseMeshFile(FIXTURE);
  assert.deepEqual([...model.nodeIds], [1, 2, 3, 4, 5]);
  const coords = [0.5, 0.5, 0, 0.7, 0.2, 0, 0.9, 0.8, 0, 0.3, 0.7, 0, 0.6, 0.6, 0];
  assert.equal(model.coords.length, coords.length);
  coords.forEach((v, i) => assert.ok(close(model.coords[i], v), `coord[${i}] ${model.coords[i]} != ${v}`));

  assert.equal(model.blocks.length, 1);
  assert.deepEqual([...model.blocks[0].entityIds], [1, 2, 3, 4]);
  assert.deepEqual([...model.blocks[0].connectivity], [1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 1, 5]);

  const disp = model.fields.find((f) => f.variable === "DISPLACEMENT")!;
  assert.ok(disp, "DISPLACEMENT field present");
  assert.equal(disp.kind, "Nodal");
  assert.equal(disp.components, 3, "the record's 4th magnitude float is dropped");
  assert.deepEqual([...disp.ids], [1, 2, 3, 4, 5]);
  const expected: Record<number, [number, number, number]> = {
    1: [2.0e-10, 4.0e-11, 0],
    2: [1.6e-10, 2.9e-11, 0],
    3: [3.0e-10, 8.1e-11, 0],
    4: [2.2e-10, 4.4e-11, 0],
    5: [2.3e-10, 5.2e-11, 0],
  };
  disp.ids.forEach((id, i) => {
    const e = expected[id];
    assert.ok(e, `unexpected node ${id}`);
    for (let k = 0; k < 3; k++) {
      assert.ok(close(disp.values[i * 3 + k], e[k]), `DISPLACEMENT node ${id} comp ${k}: ${disp.values[i * 3 + k]} != ${e[k]}`);
    }
  });

  const strain = model.fields.find((f) => f.variable === "VOLUMETRIC_STRAIN")!;
  assert.ok(strain, "scalar result present");
  assert.equal(strain.components, 1);
  assert.equal(strain.ids.length, 5);

  const stress = model.integrationFields?.find((f) => f.variable === "CAUCHY_STRESS_VECTOR");
  assert.ok(stress, "Gauss-point matrix result present as an integration field");
  assert.equal(stress.components, 6);
  assert.equal(stress.rule.pointsPerElement, 3);
  assert.deepEqual([...stress.elementIds], [1, 2, 3, 4]);
  assert.equal(stress.values.length, 4 * 3 * 6);
});

// The real KKSS eigen tutorial result (Kratos 10.4.2, StructuralMechanicsApplication):
// an eigen run writes one .post.bin containing three MESH sections (volume
// tetrahedra, boundary skin, point mesh) and 20 EigenVector_Animation steps per
// mode. Static reads must use the primary volume mesh and keep each mode's
// unscaled step 0 once — the bug this pins was 2858 concatenated nodes and 60
// duplicate fields, so the tutorial's modes never reached Mode animation.
const EIGEN_TUTORIAL = path.join(__dirname, "..", "..", "src", "test", "fixtures", "gid-post", "eigen_tutorial.post.bin");

test("native .post.bin reader keeps the primary mesh and one field per repeated eigen step (item 48)", async () => {
  const model = await parseMeshFile(EIGEN_TUTORIAL);
  assert.equal(model.nodeCount, 1048);
  assert.equal(model.blocks.length, 1);
  assert.equal(model.blocks[0].kind, "Elements");
  assert.equal(model.blocks[0].stride, 4);
  assert.equal(model.blocks[0].count, 3896, "the volume tetrahedra block, not the skin or point mesh");
  const names = model.fields.map((f) => f.variable);
  assert.deepEqual(names, [
    "1_EigenFrequency_[Hz]_10699.4_DISPLACEMENT",
    "2_EigenFrequency_[Hz]_12831.1_DISPLACEMENT",
    "3_EigenFrequency_[Hz]_44923.7_DISPLACEMENT",
  ]);
  for (const f of model.fields) {
    assert.equal(f.kind, "Nodal");
    assert.equal(f.components, 3);
    assert.equal(f.ids.length, 1048);
  }
  // Node 1, step 0 (cos 0 = 1): independently decoded from the chunk stream.
  const expected: [number, number, number][] = [
    [0.008569822646677494, 0.057970792055130005, -0.00004528492718236521],
    [0.010374035686254501, -0.000017275851860176772, -0.05739717558026314],
    [0.00020392859005369246, 0.048238061368465424, 0.03854156658053398],
  ];
  for (let m = 0; m < 3; m++) {
    const field = model.fields[m];
    const row = [...field.ids].indexOf(1);
    assert.ok(row >= 0);
    for (let k = 0; k < 3; k++) {
      assert.ok(close(field.values[row * 3 + k], expected[m][k]), `mode ${m + 1} node 1 comp ${k}: ${field.values[row * 3 + k]}`);
    }
  }
  assert.equal(model.integrationFields?.length ?? 0, 0, "the repeated eigen steps do not add integration fields");
});

// Kratos 10.4.4 DEMApplication `WriteSphereMesh` output (roadmap item 69):
// Sphere elements carry the radius in the element record and results are Nodal
// VELOCITY/RADIUS; the reader builds one-node VTK vertex cells and keeps the
// Nodal RADIUS that sphere rendering reads.
const DEM_SPHERES = path.join(__dirname, "..", "..", "src", "test", "fixtures", "gid-post", "dem_spheres.post.bin");

test("native .post.bin reader reads GiD Sphere particles with Nodal VELOCITY and RADIUS", async () => {
  const model = await parseMeshFile(DEM_SPHERES);
  assert.equal(model.nodeCount, 4);
  assert.equal(model.blocks.length, 1);
  assert.equal(model.blocks[0].vtkCellType, 1, "one-node Sphere elements become VTK vertex cells");
  assert.equal(model.blocks[0].stride, 1);
  assert.equal(model.blocks[0].count, 4);
  assert.deepEqual([...model.blocks[0].entityIds], [1, 2, 3, 4]);
  assert.deepEqual([...model.blocks[0].connectivity], [1, 2, 3, 4]);

  const names = model.fields.map((f) => `${f.kind}:${f.variable}`);
  assert.deepEqual(names, ["Nodal:DISPLACEMENT", "Nodal:VELOCITY", "Nodal:RADIUS"]);
  const velocity = model.fields.find((f) => f.variable === "VELOCITY")!;
  assert.equal(velocity.components, 3);
  const zAt = (id: number): number => {
    const row = [...velocity.ids].indexOf(id);
    assert.ok(row >= 0, `VELOCITY row for node ${id}`);
    return velocity.values[row * 3 + 2];
  };
  assert.ok(close(zAt(3), 0.5097465515136719));
  assert.ok(close(zAt(1), -0.49050000309944153));
  const radius = model.fields.find((f) => f.variable === "RADIUS")!;
  assert.equal(radius.kind, "Nodal");
  assert.equal(radius.components, 1);
  assert.equal(radius.ids.length, 4);
  for (let i = 0; i < radius.ids.length; i++) assert.ok(close(radius.values[i], 0.08));
});

// Kratos 10.4.4 DEMApplication 2D `WriteCircleMesh` output: a Circle element
// record carries [id][node][radius][normal xyz][material], one node per
// particle; the primary mesh becomes one-node cells with Nodal VELOCITY/RADIUS.
const DEM_CIRCLES = path.join(__dirname, "..", "..", "src", "test", "fixtures", "gid-post", "dem_circles.post.bin");

test("native .post.bin reader reads GiD Circle particles with Nodal VELOCITY and RADIUS", async () => {
  const model = await parseMeshFile(DEM_CIRCLES);
  assert.equal(model.nodeCount, 2);
  assert.equal(model.blocks.length, 1);
  assert.equal(model.blocks[0].vtkCellType, 1);
  assert.equal(model.blocks[0].stride, 1);
  assert.equal(model.blocks[0].count, 2);
  assert.deepEqual([...model.blocks[0].entityIds], [1, 2]);
  assert.deepEqual([...model.blocks[0].connectivity], [1, 2]);
  const names = model.fields.map((f) => `${f.kind}:${f.variable}`);
  assert.deepEqual(names, ["Nodal:VELOCITY", "Nodal:RADIUS"]);
  const radius = model.fields.find((f) => f.variable === "RADIUS")!;
  assert.equal(radius.kind, "Nodal");
  for (let i = 0; i < radius.ids.length; i++) assert.ok(close(radius.values[i], 0.15));
  const velocity = model.fields.find((f) => f.variable === "VELOCITY")!;
  assert.equal(velocity.components, 3);
  const row = [...velocity.ids].indexOf(1);
  assert.ok(row >= 0);
  assert.ok(close(velocity.values[row * 3 + 2], -0.019619999453425407));
});

// Kratos 10.4.3 vibration modes of a flat ring sector, whose quadrilaterals give
// two coordinates per integration point while the last mesh is one of 3D points.
test("native .post.bin reader finds the modes of a flat model with line conditions", async () => {
  const model = await parseMeshFile(path.join(__dirname, "..", "..", "src", "test", "fixtures", "gid-post", "flat_modes.post.bin"));
  assert.equal(model.nodeCount, 25);
  assert.deepEqual(model.fields.map((f) => f.variable), [510.715, 1389.89, 2496.45, 2555.42].map((f, i) => `${i + 1}_EigenFrequency_[Hz]_${f}_DISPLACEMENT`));
  assert.ok(model.fields.every((f) => f.kind === "Nodal" && f.components === 3 && f.ids.length === 25));
});
