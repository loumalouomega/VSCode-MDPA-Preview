import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewComponent } from "../parser/reviewContour";

test("saved scalar, magnitude and raw components map to the field panel", () => {
  assert.equal(reviewComponent("scalar", 1), "mag");
  assert.equal(reviewComponent("magnitude", 3), "mag");
  assert.deepEqual(["x", "y", "z"].map(c => reviewComponent(c, 3)), [0, 1, 2]);
  assert.equal(reviewComponent("y", 6), 1);
});

test("incompatible shapes and unsupported components have no fallback", () => {
  for (const [component, width] of [["z", 2], ["x", 1], ["scalar", 3], ["magnitude", 1], ["vonMises", 6], ["scalar", 0]] as const) {
    assert.equal(reviewComponent(component, width), undefined);
  }
});
