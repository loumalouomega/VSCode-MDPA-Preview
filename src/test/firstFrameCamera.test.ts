// A result file's first frame arrives as `vtkFrame`, like every later step.
// It must fit the camera; later steps must leave it alone.
import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

test("only the first result frame fits the camera", () => {
  const main = fs.readFileSync(path.join(process.cwd(), "webview", "main.ts"), "utf8");
  const start = main.indexOf('case "vtkFrame": {');
  const frame = main.slice(start, main.indexOf('case "opState":', start));
  const asked = frame.indexOf("const firstFrame = !model;");
  assert.ok(asked > 0 && asked < frame.indexOf("model = adoptHostModel("), "asks before the model is replaced");
  assert.match(frame, /buildScene\(firstFrame\)/);
  assert.doesNotMatch(frame, /buildScene\((false|true)?\)/);
});
