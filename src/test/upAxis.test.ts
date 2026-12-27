import test from "node:test";
import assert from "node:assert/strict";
import { displayVector, modelVector, snapUp } from "../parser/render/upAxis";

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
