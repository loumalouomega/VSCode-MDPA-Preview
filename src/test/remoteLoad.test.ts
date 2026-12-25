import assert from "node:assert/strict";
import test from "node:test";
import { linearLoad, loadFormulas, type FaceQuadrature } from "../problemtype/remoteLoad";

// An uneven grid on the face x = 2.
const face: FaceQuadrature = { centres: [], areas: [] };
for (const [y0, y1] of [[0, 0.2], [0.2, 1], [1, 1.5]]) {
  for (const [z0, z1] of [[0, 0.7], [0.7, 1]]) {
    face.areas.push((y1 - y0) * (z1 - z0));
    face.centres.push([2, (y0 + y1) / 2, (z0 + z1) / 2]);
  }
}
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

test("the formulas carry exactly the force and moment about the point", () => {
  const point = [5, 1, -1], force = [100, -200, 50], moment = [30, 40, -60];
  const load = linearLoad(face, point, force, moment);
  assert.ok(typeof load !== "string");
  // Evaluated the way Kratos does: each formula at each face's centre.
  const formulas = loadFormulas(load).map((f) => new Function("x", "y", "z", `return ${f}`));
  const F = [0, 0, 0], M = [0, 0, 0];
  face.centres.forEach((c, i) => {
    const t = formulas.map((f) => f(...c) as number);
    const m = cross(c.map((v, d) => v - point[d]), t);
    for (let d = 0; d < 3; d++) {
      F[d] += face.areas[i] * t[d];
      M[d] += face.areas[i] * m[d];
    }
  });
  for (let d = 0; d < 3; d++) {
    assert.ok(Math.abs(F[d] - force[d]) < 1e-9, `F ${F}`);
    assert.ok(Math.abs(M[d] - moment[d]) < 1e-9, `M ${M}`);
  }
});

test("a face too narrow for the moment, or with no area, is refused", () => {
  const strip: FaceQuadrature = { centres: [[0, 0, 0], [0, 1, 0], [0, 2, 0]], areas: [1, 1, 1] };
  assert.match(linearLoad(strip, [0, 1, 0], [0, 0, 0], [0, 5, 0]) as string, /too narrow/);
  // A force through the centre needs no moment, so the same strip carries it.
  assert.equal(typeof linearLoad(strip, [0, 1, 0], [1, 0, 0], [0, 0, 0]), "object");
  assert.match(linearLoad({ centres: [], areas: [] }, [0, 0, 0], [1, 0, 0], [0, 0, 0]) as string, /no surface conditions/);
});
