import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

import { parseMdpa } from "../parser/mdpaParser";
import {
  buildConstraintLinks,
  describeConstraint,
  linearConstraintLine,
  nearestConstraintSegment,
  segmentsOfConstraint,
} from "../parser/constraintLinks";
import type { MdpaModel } from "../parser/types";

function hangingModel(): MdpaModel {
  const text = fs.readFileSync(path.join(__dirname, "..", "..", "src", "test", "fixtures", "mdpa", "hanging_two_level.mdpa"), "utf8");
  return parseMdpa(text) as unknown as MdpaModel;
}

test("the fixture's links: 36 segments, the face constraint contributes four", () => {
  const links = buildConstraintLinks(hangingModel());
  assert.equal(links.segments, 36);
  assert.equal(links.missing, 0);
  const face = segmentsOfConstraint(links, 5);
  assert.ok(face);
  assert.equal(face.length / 3, 4);
  assert.equal(segmentsOfConstraint(links, 999), undefined);
});

test("describeConstraint reads a constraint whole (edge and face forms)", () => {
  const m = hangingModel();
  assert.deepEqual(describeConstraint(m, 1), {
    id: 1,
    variables: "DISPLACEMENT_X",
    lines: ["#1 DISPLACEMENT_X: slave of 2×0.5 + 3×0.5"],
  });
  assert.deepEqual(describeConstraint(m, 5), {
    id: 5,
    variables: "DISPLACEMENT_X",
    lines: ["#5 DISPLACEMENT_X: slave of 2×0.25 + 3×0.25 + 6×0.25 + 7×0.25"],
  });
  assert.equal(describeConstraint(m, 999), undefined);
});

test("linearConstraintLine keeps the node-card formats (slave, master, constant)", () => {
  const m = hangingModel();
  const row = m.constraints![0].rows[0];
  assert.equal(row.kind, "linear");
  if (row.kind !== "linear") return;
  const v = "DISPLACEMENT_X";
  assert.equal(linearConstraintLine(v, row, 11), "#1 DISPLACEMENT_X: slave of 2×0.5 + 3×0.5");
  assert.equal(linearConstraintLine(v, row, 2), "#1 DISPLACEMENT_X: master of 11 (weight 0.5)");
  assert.equal(linearConstraintLine(v, { ...row, constant: 1.5 }, 11), "#1 DISPLACEMENT_X: slave of 2×0.5 + 3×0.5 + 1.5");
  // Without a node the line names the slave side (the whole-constraint view).
  assert.equal(linearConstraintLine(v, row), "#1 DISPLACEMENT_X: slave of 2×0.5 + 3×0.5");
});

// Screen-space picking over hand-built projected points:
//   p0 (0,0) — p1 (10,0)        seg0, constraint 7
//   p2 (0,10) — p3 (20,10)      seg1, constraint 9
//   p1 (10,0) — p3 (20,10)      seg2, constraint 7 (diagonal)
const XS = Float32Array.from([0, 10, 0, 20]);
const YS = Float32Array.from([0, 0, 10, 10]);
const LINES = Uint32Array.from([2, 0, 1, 2, 2, 3, 2, 1, 3]);
const IDS = Int32Array.from([7, 9, 7]);

test("nearestConstraintSegment finds the clicked segment's constraint", () => {
  assert.deepEqual(nearestConstraintSegment(XS, YS, LINES, IDS, 5, 1, 6), { constraintId: 7, segment: 0, distancePx: 1 });
  assert.deepEqual(nearestConstraintSegment(XS, YS, LINES, IDS, 5, 11, 6), { constraintId: 9, segment: 1, distancePx: 1 });
  const diag = nearestConstraintSegment(XS, YS, LINES, IDS, 15, 5, 6);
  assert.equal(diag?.constraintId, 7);
  assert.equal(diag?.segment, 2);
  assert.ok(Math.abs((diag?.distancePx ?? 99) - 0) < 1e-9);
});

test("beyond tolerance is no pick; the boundary itself counts; past the endpoint clamps", () => {
  assert.equal(nearestConstraintSegment(XS, YS, LINES, IDS, 5, 17, 6), undefined);
  assert.deepEqual(nearestConstraintSegment(XS, YS, LINES, IDS, 0, -6, 6), { constraintId: 7, segment: 0, distancePx: 6 });
  assert.equal(nearestConstraintSegment(XS, YS, LINES, IDS, 0, -6.01, 6), undefined);
  const end = nearestConstraintSegment(XS, YS, LINES, IDS, -3, 0, 6);
  assert.equal(end?.segment, 0);
  assert.equal(end?.distancePx, 3);
});

test("ties go to the lowest segment index; off-tile endpoints drop their segments", () => {
  // (0,5) is exactly 5 px from seg0 and seg1.
  const tie = nearestConstraintSegment(XS, YS, LINES, IDS, 0, 5, 6);
  assert.equal(tie?.segment, 0);
  assert.equal(tie?.constraintId, 7);
  const inside = Uint8Array.from([0, 1, 0, 0]);
  assert.equal(nearestConstraintSegment(XS, YS, LINES, IDS, 5, 1, 6, inside), undefined);
});
