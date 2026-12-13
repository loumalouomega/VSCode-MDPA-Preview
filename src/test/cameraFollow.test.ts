import test from "node:test";
import assert from "node:assert/strict";
import { followTranslation, translateCamera } from "../parser/cameraFollow";

test("followTranslation is the node delta", () => {
  assert.deepEqual(followTranslation([1, 2, 3], [4, 6, 8]), [3, 4, 5]);
  assert.deepEqual(followTranslation([1, 2, 3], [1, 2, 3]), [0, 0, 0]);
});

test("translateCamera moves position and focal point together", () => {
  const moved = translateCamera([0, 0, 10], [0, 0, 0], [1, -2, 3]);
  assert.deepEqual(moved.position, [1, -2, 13]);
  assert.deepEqual(moved.focalPoint, [1, -2, 3]);
});
