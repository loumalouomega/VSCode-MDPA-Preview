// Roadmap item 74: an icon the two viewers share by name draws the same artwork.
// CAD-Preview is the visual reference; CI has no sibling checkout, so this is
// skipped unless one sits beside the repository (or CAD_PREVIEW_DIR names it).
import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { TOOLBAR_ICONS } from "../toolbarIcons";
import { UI_GLYPHS } from "../uiGlyphs";

const ROOT = path.join(__dirname, "..", "..");
const CAD = process.env.CAD_PREVIEW_DIR ?? path.join(ROOT, "..", "CAD-Preview");
const missing = !fs.existsSync(path.join(CAD, "src", "uiGlyphs.ts"));

/** The `name: '<svg>'`-style entries of a sibling's icon module, without importing it. */
function svgFiles(dir: string, ids: string[]): [string, string][] {
  return ids.flatMap((id) => {
    const file = path.join(dir, "icons", "svg-ui", `${id}.svg`);
    return fs.existsSync(file) ? [[id, fs.readFileSync(file, "utf8")] as [string, string]] : [];
  });
}

test("toolbar icons shared with CAD-Preview have identical sources", { skip: missing }, () => {
  const ids = Object.keys(TOOLBAR_ICONS);
  const theirs = svgFiles(CAD, ids);
  assert.ok(theirs.length > 0);
  const differ = theirs.filter(([id, svg]) => fs.readFileSync(path.join(ROOT, "icons", "svg-ui", `${id}.svg`), "utf8") !== svg);
  assert.deepEqual(differ.map(([id]) => id), []);
});

test("line glyphs shared with CAD-Preview are identical", { skip: missing }, () => {
  const source = fs.readFileSync(path.join(CAD, "src", "uiGlyphs.ts"), "utf8");
  const mine = fs.readFileSync(path.join(ROOT, "src", "uiGlyphs.ts"), "utf8");
  const entries = (text: string) => new Map([...text.matchAll(/^ {2}(\w+): (g\(.*\)),\r?$/gm)].map((m) => [m[1], m[2]]));
  const ours = entries(mine);
  const differ = [...entries(source)].filter(([id, body]) => id in UI_GLYPHS && ours.has(id) && ours.get(id) !== body);
  assert.deepEqual(differ.map(([id]) => id), []);
});
