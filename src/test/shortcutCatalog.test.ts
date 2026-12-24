import { test } from "node:test";
import assert from "node:assert/strict";
import { meshShortcutCatalog, STANDARD_VIEWS } from "../parser/shortcutCatalog";
import { stepDirection } from "../parser/pickStack";

test("the catalog lists every standard view key once", () => {
  const keys = meshShortcutCatalog().map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const key of Object.keys(STANDARD_VIEWS)) assert.ok(keys.includes(key), key);
});

test("the pick-step keys it names do step", () => {
  assert.equal(stepDirection("ArrowDown"), 1);
  assert.equal(stepDirection("-"), 1);
  assert.equal(stepDirection("ArrowUp"), -1);
  assert.equal(stepDirection("+"), -1);
});
