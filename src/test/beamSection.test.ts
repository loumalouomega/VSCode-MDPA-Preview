import { test } from "node:test";
import assert from "node:assert/strict";
import { sectionProperties } from "../problemtype/beamSection";

const near = (a: number, b: number, rel = 1e-9) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${a} != ${b}`);

test("section properties match the textbook values", () => {
  const rect = sectionProperties({ sectionShape: "rectangle", sectionWidth: 0.1, sectionHeight: 0.2 })!;
  near(rect.CROSS_AREA, 0.02);
  near(rect.I33, (0.1 * 0.2 ** 3) / 12);
  near(rect.I22, (0.2 * 0.1 ** 3) / 12);
  // Timoshenko's table: k = 0.229 for a 2:1 rectangle, 0.1406 for a square.
  near(rect.TORSIONAL_INERTIA, 0.229 * 0.2 * 0.1 ** 3, 0.01);
  near(sectionProperties({ sectionShape: "rectangle", sectionWidth: 1, sectionHeight: 1 })!.TORSIONAL_INERTIA, 0.1406, 0.01);
  const circle = sectionProperties({ sectionShape: "circle", sectionDiameter: 0.1 })!;
  near(circle.TORSIONAL_INERTIA, (Math.PI * 0.1 ** 4) / 32);
  const pipe = sectionProperties({ sectionShape: "pipe", sectionDiameter: 0.1, sectionWall: 0.01 })!;
  near(pipe.I22, (Math.PI * (0.1 ** 4 - 0.08 ** 4)) / 64);
  const ellipse = sectionProperties({ sectionShape: "ellipse", sectionWidth: 0.1, sectionHeight: 0.1 })!;
  near(ellipse.TORSIONAL_INERTIA, circle.TORSIONAL_INERTIA);
  near(sectionProperties({ sectionShape: "box", sectionWidth: 0.1, sectionHeight: 0.1, sectionWall: 0.001 })!.TORSIONAL_INERTIA, 0.099 ** 3 * 0.001);
  assert.equal(sectionProperties({ CROSS_AREA: 1 }), undefined);
});

test("a wall thicker than the section allows is refused", () => {
  assert.throws(() => sectionProperties({ sectionShape: "pipe", sectionDiameter: 0.1, sectionWall: 0.05 }), /does not fit/);
  assert.throws(() => sectionProperties({ sectionShape: "rectangle", sectionWidth: 0, sectionHeight: 1 }), /positive number/);
});
