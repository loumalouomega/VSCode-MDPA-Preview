/**
 * Canonical shared design-layer gate (roadmap item 74): `design/ui-tokens.json`
 * and `design/ui-recipes.json` are the canonical files copied verbatim from
 * CAD-Preview; `webview/design-system.css` is generated from them through the
 * `GENERATED:UI_TOKENS` / `GENERATED:UI_RECIPES` marker blocks by
 * `scripts/ui-tokens.mjs`. A manual token or recipe edit fails this test until
 * the canonical source changes and `npm run ui:tokens` is run.
 */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const root = path.join(__dirname, "..", "..");
const cssFile = path.join(root, "webview", "design-system.css");
const tokensFile = path.join(root, "design", "ui-tokens.json");
const recipesFile = path.join(root, "design", "ui-recipes.json");
const moduleUrl = pathToFileURL(path.join(root, "scripts", "ui-tokens.mjs")).href;

test("design-system.css matches the canonical tokens and recipes", async () => {
  const dynamicImport = new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<unknown>;
  const mod = (await dynamicImport(moduleUrl)) as {
    validateCanonical(doc: unknown): any;
    validateRecipes(doc: unknown): any;
    canonicalTokenMap(doc: unknown): Record<string, string>;
    renderRecipeSection(doc: unknown): string;
    replaceRecipeBlock(css: string, doc: unknown): string;
    checkViewerCss(css: string, doc: unknown): { ok: boolean; message?: string };
    checkRecipeCss(css: string, doc: unknown): { ok: boolean; message?: string };
  };
  const tokensDoc = mod.validateCanonical(JSON.parse(fs.readFileSync(tokensFile, "utf8")));
  const recipesDoc = mod.validateRecipes(JSON.parse(fs.readFileSync(recipesFile, "utf8")));
  const css = fs.readFileSync(cssFile, "utf8");

  assert.deepEqual(mod.checkViewerCss(css, tokensDoc), { ok: true });
  assert.deepEqual(mod.checkRecipeCss(css, recipesDoc), { ok: true });
  const crlf = css.replace(/\r?\n/g, "\r\n");
  assert.deepEqual(mod.checkViewerCss(crlf, tokensDoc), { ok: true }, "Windows CRLF checkout is not drift");
  assert.deepEqual(mod.checkRecipeCss(crlf, recipesDoc), { ok: true }, "Windows CRLF checkout is not drift");

  // The canonical token set stays pinned: 29 base --ui-* metrics + the
  // high-contrast icon-accent reset + the light elevation overrides.
  const map = mod.canonicalTokenMap(tokensDoc);
  assert.equal(Object.keys(map).length, 29);
  assert.equal(map["--ui-r-xs"], "3px");
  assert.equal(map["--ui-elev-3"], "0 6px 20px rgba(0, 0, 0, 0.44)");
  assert.equal(tokensDoc.overrides.length, 2);
  assert.equal(recipesDoc.recipes.length, 11);
  assert.deepEqual(
    recipesDoc.recipes.map((r: { name: string }) => r.name),
    [
      "ui-num", "ui-glyph", "ui-badge", "ui-dot",
      "ui-button", "ui-icon-button", "ui-field", "ui-segmented", "ui-section-header", "ui-toast", "ui-spinner",
    ],
  );
  const renderedRecipes = mod.renderRecipeSection(recipesDoc);
  assert.match(renderedRecipes, /\.ui-button:focus-visible\s*\{/);
  assert.match(renderedRecipes, /\.ui-icon-button:focus-visible\s*\{/);
  assert.match(renderedRecipes, /\.ui-segmented > button\.active\s*\{/);
  assert.match(renderedRecipes, /\.ui-section-header\s*\{/);
  assert.match(renderedRecipes, /\.ui-toast-error\s*\{/);
  assert.match(renderedRecipes, /\.ui-spinner\s*\{[^}]*animation:\s*ui-spin 0\.9s linear infinite/);
  assert.match(renderedRecipes, /@keyframes ui-spin\s*\{\s*to\s*\{/);
  // Shared recipe motion obeys the reduced-motion contract in the local sheet.
  const design = fs.readFileSync(path.join(root, "webview", "design-system.css"), "utf8");
  assert.match(design, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.ui-spinner\s*\{\s*animation:\s*none;/);

  // A local divergence fails the gate and names the generator command.
  const driftedToken = css.replace("--ui-r-xs: 3px;", "--ui-r-xs: 4px;");
  assert.notEqual(driftedToken, css);
  const tokenCheck = mod.checkViewerCss(driftedToken, tokensDoc);
  assert.equal(tokenCheck.ok, false);
  assert.match(tokenCheck.message ?? "", /drifted from design\/ui-tokens\.json/);
  assert.match(tokenCheck.message ?? "", /scripts\/ui-tokens\.mjs --write/);

  const driftedRecipe = css.replace("font-variant-numeric: tabular-nums;", "font-variant-numeric: normal;");
  assert.notEqual(driftedRecipe, css);
  const recipeCheck = mod.checkRecipeCss(driftedRecipe, recipesDoc);
  assert.equal(recipeCheck.ok, false);
  assert.match(recipeCheck.message ?? "", /recipes drifted from design\/ui-recipes\.json/);

  // Removing a marker is a failure too, not silently "in sync".
  const missingRecipe = css.replace(/\/\* GENERATED:UI_RECIPES:START[\s\S]*?\*\//, "");
  assert.equal(mod.checkRecipeCss(missingRecipe, recipesDoc).ok, false);

  // Keyframe recipes validate their names, selectors and declarations and
  // regenerate through the same marker block as plain rules.
  const clone = () => JSON.parse(JSON.stringify(recipesDoc));
  const invalidKeyframe = (mutate: (doc: any) => void) => {
    const doc = clone();
    mutate(doc.recipes.find((r: { name: string }) => r.name === "ui-spinner").keyframes[0]);
    assert.throws(() => mod.validateRecipes(doc));
  };
  invalidKeyframe((kf) => { kf.name = "1bad"; });
  invalidKeyframe((kf) => { kf.frames[0].select = "to { color: red }"; });
  invalidKeyframe((kf) => { kf.frames[0].declarations[0][1] = "#ff00ff"; });
  const changed = clone();
  changed.recipes.find((r: { name: string }) => r.name === "ui-spinner").keyframes[0].frames[0].declarations[0][1] = "rotate(180deg)";
  const rewritten = mod.replaceRecipeBlock(css, changed);
  assert.match(rewritten, /transform: rotate\(180deg\);/);
  assert.equal(mod.checkRecipeCss(rewritten, changed).ok, true);
  assert.equal(mod.checkRecipeCss(rewritten, recipesDoc).ok, false);
});
