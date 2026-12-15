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
