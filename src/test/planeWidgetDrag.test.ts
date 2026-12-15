import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  boundingBoxGeometry,
  clampOriginToBounds,
  closestLineParam,
  dragRotateNormal,
  hitTestPlaneWidget,
  invertMat4,
  planeWidgetFrame,
  planeWidgetGeometries,
  unprojectRay,
} from "../parser/render/planeWidgetDrag";
import type { Bounds6, Vec3 } from "../parser/render/types";

const BOUNDS: Bounds6 = [0, 10, 0, 10, 0, 10];

test("invertMat4 inverts a perspective-like matrix accurately and rejects singular matrices", () => {
  const m = [
    2, 0, 0, -1,
    0, 2, 0, -2,
    0, 0, -1, 5,
    0, 0, 0, 1,
  ];
  const inv = invertMat4(m);
  assert.ok(inv);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += m[r * 4 + k] * inv[k * 4 + c];
      assert.ok(Math.abs(sum - (r === c ? 1 : 0)) < 1e-10);
    }
  }
  assert.equal(invertMat4(new Array(16).fill(0)), undefined);
});

test("unprojectRay maps identity NDC center to +Z ray", () => {
  const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const ray = unprojectRay(id, 0, 0);
  assert.ok(ray);
  assert.deepEqual(ray.origin, [0, 0, -1]);
  assert.ok(Math.abs(ray.dir[2] - 1) < 1e-12);
});

test("hitTestPlaneWidget distinguishes arrow tip (rotate), quad (translate), and miss", () => {
  const frame = planeWidgetFrame([5, 5, 5], [1, 0, 0], BOUNDS);
  const tipX = 5 + frame.arrowLen;
  // Ray aimed straight at arrow tip from +Z.
  assert.equal(hitTestPlaneWidget({ origin: [tipX, 5, 20], dir: [0, 0, -1] }, frame), "rotate");
  // Ray aimed at plane quad from +X (clear of the arrow tip radius).
  assert.equal(hitTestPlaneWidget({ origin: [20, 8, 5], dir: [-1, 0, 0] }, frame), "translate");
  // Ray missing both.
  assert.equal(hitTestPlaneWidget({ origin: [20, 50, 50], dir: [-1, 0, 0] }, frame), undefined);
});

test("closestLineParam and clampOriginToBounds slide and clamp along the normal", () => {
  const s = closestLineParam({ origin: [8, 5, 20], dir: [0, 0, -1] }, [5, 5, 5], [1, 0, 0]);
  assert.ok(s !== undefined && Math.abs(s - 3) < 1e-9);
  const clamped = clampOriginToBounds([25, 5, 5], [1, 0, 0], BOUNDS);
  assert.ok(Math.abs(clamped[0] - 10) < 1e-9);
  const clampedNeg = clampOriginToBounds([-4, 5, 5], [1, 0, 0], BOUNDS);
  assert.ok(Math.abs(clampedNeg[0] - 0) < 1e-9);
});

test("dragRotateNormal aims normal toward dragged pointer position", () => {
  const origin: Vec3 = [5, 5, 5];
  const tipStart: Vec3 = [10, 5, 5];
  const n = dragRotateNormal({ origin: [5, 10, 20], dir: [0, 0, -1] }, origin, tipStart, [0, 0, -1]);
  assert.ok(n);
  assert.ok(Math.abs(n[0]) < 1e-9 && Math.abs(n[1] - 1) < 1e-9 && Math.abs(n[2]) < 1e-9);
});

test("planeWidgetGeometries and boundingBoxGeometry build valid non-empty geometries", () => {
  const frame = planeWidgetFrame([5, 5, 5], [0, 1, 0], BOUNDS);
  const g = planeWidgetGeometries(frame);
  assert.equal(g.quad.points.length, 12);
  assert.equal(g.border.lines?.length, 6);
  assert.ok((g.arrow.polys?.length ?? 0) > 0);
  const box = boundingBoxGeometry(BOUNDS);
  assert.equal(box.points.length, 24);
  assert.equal(box.lines?.length, 36);
});
