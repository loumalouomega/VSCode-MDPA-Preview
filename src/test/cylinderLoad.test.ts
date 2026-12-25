import assert from "node:assert/strict";
import test from "node:test";
import { bearingFormulas, driveResultant, fitCylinder, type Cylinder } from "../problemtype/cylinderLoad";
import type { FaceQuadrature } from "../problemtype/remoteLoad";

/** An unevenly divided cylindrical face about an axis along z through (3, -2). */
function tube(n: number, radius: (z: number) => number = () => 0.5): Required<FaceQuadrature> {
  const face: Required<FaceQuadrature> = { centres: [], areas: [], normals: [], points: [] };
  const angle = (i: number) => (2 * Math.PI * i) / n + 0.3 * Math.sin((2 * Math.PI * i) / n);
  const at = (i: number, z: number) => [3 + radius(z) * Math.cos(angle(i)), -2 + radius(z) * Math.sin(angle(i)), z];
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < n; i++) {
      const p = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)];
      face.points.push(...p);
      const c = [0, 1, 2].map((d) => p.reduce((s, q) => s + q[d], 0) / 4) as [number, number, number];
      const e = p[1].map((v, d) => v - p[0][d]), f = p[3].map((v, d) => v - p[0][d]);
      const normal = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      const area = Math.hypot(...normal);
      face.centres.push(c);
      face.areas.push(area);
      face.normals.push(normal.map((v) => v / area));
    }
  }
  return face;
}

test("the cylinder is fitted, and a flat or tapered face is refused", () => {
  const fit = fitCylinder(tube(30));
  assert.ok(typeof fit !== "string", String(fit));
  assert.ok(Math.abs(fit.radius - 0.5) < 1e-9);
  [0, 0, 1].forEach((v, d) => assert.ok(Math.abs(fit.axis[d] - v) < 1e-9));
  [3, -2, 1].forEach((v, d) => assert.ok(Math.abs(fit.centre[d] - v) < 1e-9, `${fit.centre}`));
  assert.match(fitCylinder(tube(30, (z) => 0.5 + 0.2 * z)) as string, /not a cylinder/);
  const flat: FaceQuadrature = { centres: [[0, 0, 0]], areas: [1], normals: [[0, 0, 1]], points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] };
  assert.match(fitCylinder(flat) as string, /flat/);
});

test("the bearing pressure carries exactly the force, and only on the loaded half", () => {
  for (const seat of ["hole", "shaft"] as const) {
    const face = tube(17), cylinder = fitCylinder(face) as Cylinder, force = [300, -100, 0];
    const formulas = bearingFormulas(face, cylinder, force, seat) as string[];
    const t = formulas.map((f) => new Function("x", "y", "z", "sqrt", "abs", `return ${f}`));
    const F = [0, 0, 0];
    face.centres.forEach((c, i) => {
      const v = t.map((f) => f(...c, Math.sqrt, Math.abs) as number);
      // The load points into the material: away from the axis in a hole, towards it on a shaft.
      const out = (c[0] - 3) * v[0] + (c[1] + 2) * v[1];
      assert.ok(seat === "hole" ? out >= 0 : out <= 0);
      const facing = ((c[0] - 3) * force[0] + (c[1] + 2) * force[1]) * (seat === "hole" ? 1 : -1);
      if (facing < 0) assert.ok(Math.hypot(...v) < 1e-9);
      v.forEach((x, d) => (F[d] += face.areas[i] * x));
    });
    force.forEach((v, d) => assert.ok(Math.abs(F[d] - v) < 1e-9, `${seat} ${F}`));
  }
  const face = tube(17);
  assert.match(bearingFormulas(face, fitCylinder(face) as Cylinder, [1, 0, 1], "hole") as string, /along the axis/);
});

test("gear and belt loads on the shaft", () => {
  const cylinder: Cylinder = { axis: [0, 0, 1], centre: [0, 0, 0], radius: 0.02 };
  const gear = driveResultant("gearLoad", cylinder, { diameter: 0.3, torque: 120, pressureAngle: 20, meshDirection: [0, 1, 0] });
  assert.ok(typeof gear !== "string");
  assert.ok(Math.abs(gear.force[0] + 800) < 1e-9 && Math.abs(gear.force[1] + 800 * Math.tan(Math.PI / 9)) < 1e-9);
  assert.equal(gear.torque, 120);
  const belt = driveResultant("beltLoad", cylinder, { diameter: 0.2, otherDiameter: 0.4, centreDistance: 0.6, towards: [1, 0, 0], tightTension: 900, slackTension: 300, torqueSense: "positive" });
  assert.ok(typeof belt !== "string");
  assert.ok(Math.abs(belt.force[0] - 1200 * Math.sqrt(35) / 6) < 1e-9 && Math.abs(belt.force[1] + 100) < 1e-9, `${belt.force}`);
  assert.ok(Math.abs(belt.torque - 60) < 1e-9);
  assert.match(driveResultant("gearLoad", cylinder, { diameter: 0.3, torque: 1, pressureAngle: 20, meshDirection: [0, 0, 2] }) as string, /away from the axis/);
});
