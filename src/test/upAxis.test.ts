import test from "node:test";
import assert from "node:assert/strict";
import { displayVector, flatViewNormal, modelVector, snapUp } from "../parser/render/upAxis";

test("the camera transform round trips without changing the model", () => {
  const v = Object.freeze([1, 2, 3]);
  assert.deepEqual(modelVector(v, "y"), v);
  assert.deepEqual(modelVector(v, "z"), [1, -3, 2]);
  assert.deepEqual(displayVector(modelVector(v, "z"), "z"), v);
});

test("front, top and bottom have perpendicular up vectors in either convention", () => {
  for (const axis of ["y", "z"] as const) {
    for (const normal of [[0, 0, 1], [0, 1, 0], [0, -1, 0], [1, 0, 0]]) {
      const up = snapUp(normal, axis);
      const dir = modelVector(normal, axis);
      assert.equal(Math.hypot(...up), 1);
      assert.equal(Math.abs(up.reduce((sum, n, i) => sum + n * dir[i], 0)), 0);
    }
  }
  assert.equal(snapUp([0, 0, 1], "z")[2], 1);
  assert.equal(snapUp([0, 1, 0], "z")[1], 1);
});

test("a flat model is seen from the side it is flat across", () => {
  const box = (x: number, y: number, z: number) => ({ min: [0, 0, 0], max: [x, y, z] });
  for (const axis of ["y", "z"] as const) {
    const from = (b: ReturnType<typeof box>) => modelVector(flatViewNormal(b, axis)!, axis).map((v) => v + 0);
    assert.deepEqual(from(box(0, 2, 1)), [1, 0, 0]);
    assert.deepEqual(from(box(3, 0, 1)), [0, -1, 0]);
    assert.deepEqual(from(box(3, 2, 0)), [0, 0, 1]);
    // Solids and straight lines keep the ordinary view.
    assert.equal(flatViewNormal(box(3, 2, 1), axis), undefined);
    assert.equal(flatViewNormal(box(3, 0, 0), axis), undefined);
  }
  assert.deepEqual(snapUp(flatViewNormal(box(3, 0, 1), "y")!, "y"), [0, 0, 1]);
});
