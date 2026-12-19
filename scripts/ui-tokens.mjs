#!/usr/bin/env node
/**
 * Canonical shared-design generator for the shared design layer (mechanism (a)
 * generated copies): `design/ui-tokens.json` and `design/ui-recipes.json` are
 * the two sources; the token section (GENERATED:UI_TOKENS) and recipe section
 * (GENERATED:UI_RECIPES) in `webview/design-system.css` are rendered from them
 * and checked by `npm test` (`src/test/uiTokens.test.ts`). The canonical files
 * and generator are shared verbatim with CAD-Preview (design/ui-*.json ->
 * webview/design-system.css) and KKSS so tokens and recipes copy mechanically.
 *
 * CLI:
 *   node scripts/ui-tokens.mjs                    # same as --check
 *   node scripts/ui-tokens.mjs --write            # regenerate webview/design-system.css
 *   node scripts/ui-tokens.mjs --emit-css         # print both CSS blocks
 *   node scripts/ui-tokens.mjs --emit-json        # print the canonical token JSON
 *   node scripts/ui-tokens.mjs --emit-recipes-css # print the recipe CSS block
 *   node scripts/ui-tokens.mjs --emit-recipes-json# print the canonical recipe JSON
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as path from "node:path";

export const START_MARKER = "/* GENERATED:UI_TOKENS:START — design/ui-tokens.json; run node scripts/ui-tokens.mjs --write */";
export const END_MARKER = "/* GENERATED:UI_TOKENS:END */";
export const RECIPES_START_MARKER = "/* GENERATED:UI_RECIPES:START — design/ui-recipes.json; run node scripts/ui-tokens.mjs --write */";
export const RECIPES_END_MARKER = "/* GENERATED:UI_RECIPES:END */";
export const TOKENS_FILE = "design/ui-tokens.json";
export const RECIPES_FILE = "design/ui-recipes.json";
export const VIEWER_CSS_FILE = "webview/design-system.css";
const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/;
const COLOR_TOKENS_ALLOWED = new Set(["--ui-elev-1", "--ui-elev-2", "--ui-elev-3", "--ui-icon-accent"]);

function fail(message) {
  throw new Error(`ui-tokens: ${message}`);
}

function validateToken(token, where, seen, baseNames) {
  if (!token || typeof token !== "object" || Array.isArray(token)) fail(`${where}: token must be an object`);
  if (typeof token.name !== "string" || !/^--ui-[\w-]+$/.test(token.name)) fail(`${where}: token name must start with --ui- (got ${JSON.stringify(token.name)})`);
  if (baseNames && !baseNames.has(token.name)) fail(`${where}: ${token.name} overrides a token not declared in base`);
  if (seen.has(token.name)) fail(`${where}: duplicate token ${token.name}`);
  seen.add(token.name);
  if (typeof token.value !== "string" || !token.value.trim() || /[;\n\r]/.test(token.value)) fail(`${where}: ${token.name} has an invalid value`);
  if (token.note !== undefined && (typeof token.note !== "string" || !token.note.trim() || /[*\n\r]/.test(token.note))) fail(`${where}: ${token.name} has an invalid note`);
  if (COLOR_RE.test(token.value) && !COLOR_TOKENS_ALLOWED.has(token.name)) fail(`${where}: ${token.name} carries a colour — --ui-* is metrics-only except --ui-icon-accent and elevation shadows`);
}

export function validateCanonical(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) fail("canonical document must be an object");
  if (doc.version !== 1) fail(`unsupported canonical version ${JSON.stringify(doc.version)}`);
  const base = doc.base;
  if (!base || typeof base.selector !== "string" || !Array.isArray(base.groups) || base.groups.length === 0) fail("base must {selector, groups[]}");
  const baseSeen = new Set();
  for (const [gi, group] of base.groups.entries()) {
    if (!group || typeof group !== "object" || typeof group.comment !== "string" || !Array.isArray(group.tokens) || group.tokens.length === 0) fail(`base.groups[${gi}] must {comment, tokens[]}`);
    for (const token of group.tokens) validateToken(token, `base.groups[${gi}]`, baseSeen, null);
  }
  if (!Array.isArray(doc.overrides)) fail("overrides must be an array");
  for (const [oi, block] of doc.overrides.entries()) {
    if (!block || typeof block.selector !== "string" || !Array.isArray(block.tokens) || block.tokens.length === 0) fail(`overrides[${oi}] must {selector, tokens[]}`);
    if (block.comment !== undefined && typeof block.comment !== "string") fail(`overrides[${oi}].comment must be a string`);
    const seen = new Set();
    for (const token of block.tokens) validateToken(token, `overrides[${oi}]`, seen, baseSeen);
  }
  return doc;
}

/** Canonical base + override values flattened for quick lookups (does not apply selector cascade). */
export function canonicalTokenMap(doc) {
  validateCanonical(doc);
  const out = {};
  for (const group of doc.base.groups) for (const t of group.tokens) out[t.name] = t.value;
  return out;
}

const indentLines = (text, pad) =>
  text
    .split("\n")
    .map((line) => (line.length ? pad + line : ""))
    .join("\n");

/** Renders the CSS section exactly as webview/design-system.css carries it. */
export function renderTokenSection(doc) {
  validateCanonical(doc);
  const chunks = [];
  const baseLines = [`${doc.base.selector} {`];
  for (const [gi, group] of doc.base.groups.entries()) {
    if (gi > 0) baseLines.push("");
    baseLines.push(indentLines(group.comment, "  "));
    for (const token of group.tokens) {
      baseLines.push(`  ${token.name}: ${token.value};${token.note ? ` /* ${token.note} */` : ""}`);
    }
  }
  baseLines.push("}");
  chunks.push(baseLines.join("\n"));
  for (const block of doc.overrides) {
    const lines = [];
    if (block.comment) lines.push(block.comment);
    for (const selectorLine of block.selector.split("\n")) lines.push(`${selectorLine}${selectorLine.endsWith(",") ? "" : " {"}`);
    for (const token of block.tokens) lines.push(`  ${token.name}: ${token.value};`);
    lines.push("}");
    chunks.push(lines.join("\n"));
  }
  return chunks.join("\n\n");
}

export function markedTokenSection(doc) {
  return `${START_MARKER}\n${renderTokenSection(doc)}\n${END_MARKER}`;
}

/** Returns the markup between markers, including the marker lines; null when absent. */
export function extractMarkedBlock(css) {
  const start = css.indexOf(START_MARKER);
  const end = css.indexOf(END_MARKER);
  if (start < 0 || end < 0 || end < start) return null;
  return css.slice(start, end + END_MARKER.length);
}

export function replaceMarkedBlock(css, doc) {
  const normalized = normalizeEol(css);
  const start = normalized.indexOf(START_MARKER);
  const end = normalized.indexOf(END_MARKER);
  if (start < 0 || end < 0 || end < start) {
    fail(`webview/design-system.css has no ${START_MARKER} / ${END_MARKER} markers`);
  }
  return normalized.slice(0, start) + markedTokenSection(doc) + normalized.slice(end + END_MARKER.length);
}

const normalizeEol = (text) => text.replace(/\r\n?/g, "\n");

export function checkViewerCss(css, doc) {
  const expected = markedTokenSection(doc);
  const actual = extractMarkedBlock(normalizeEol(css));
  if (actual === null) return { ok: false, message: "webview/design-system.css is missing the GENERATED:UI_TOKENS markers" };
  if (actual === expected) return { ok: true };
  const firstDiff = [...actual].findIndex((ch, i) => ch !== expected[i]);
  return {
    ok: false,
    message: `webview/design-system.css tokens drifted from ${TOKENS_FILE} at char ${firstDiff} — run node scripts/ui-tokens.mjs --write`,
  };
}

function validateRecipeDeclaration(decl, where) {
  if (!Array.isArray(decl) || decl.length !== 2) fail(`${where}: declaration must be [property, value]`);
  const [prop, value] = decl;
  if (typeof prop !== "string" || !/^[a-z-]+$/.test(prop)) fail(`${where}: invalid property ${JSON.stringify(prop)}`);
  if (typeof value !== "string" || !value.trim() || /[;{}\n\r]/.test(value)) fail(`${where}: invalid value for ${prop}`);
  if (COLOR_RE.test(value) && !/^var\(--(?:vscode|ui)-/.test(value)) {
    fail(`${where}: ${prop} carries a literal colour — use var(--vscode-*) / var(--ui-*)`);
  }
}

export function validateRecipes(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) fail("recipes document must be an object");
  if (doc.version !== 1) fail(`unsupported recipes version ${JSON.stringify(doc.version)}`);
  if (!Array.isArray(doc.recipes) || doc.recipes.length === 0) fail("recipes must be a non-empty array");
  const seen = new Set();
  for (const [ri, recipe] of doc.recipes.entries()) {
    const where = `recipes[${ri}]`;
    if (!recipe || typeof recipe !== "object" || Array.isArray(recipe)) fail(`${where}: must be an object`);
    if (typeof recipe.name !== "string" || !/^ui-[\w-]+$/.test(recipe.name)) fail(`${where}: name must start with ui-`);
    if (seen.has(recipe.name)) fail(`${where}: duplicate recipe ${recipe.name}`);
    seen.add(recipe.name);
    if (
      typeof recipe.comment !== "string" ||
      !recipe.comment.startsWith("/*") ||
      !recipe.comment.endsWith("*/") ||
      recipe.comment.slice(2, -2).includes("*/")
    ) {
      fail(`${where}: comment must be a non-empty /* ... */ comment without an inner terminator`);
    }
    if (!Array.isArray(recipe.rules) || recipe.rules.length === 0) fail(`${where}: rules must be a non-empty array`);
    for (const [rri, rule] of recipe.rules.entries()) {
      if (!rule || typeof rule.selector !== "string" || !rule.selector.trim() || /[{};\n\r]/.test(rule.selector)) {
        fail(`${where}.rules[${rri}]: invalid selector`);
      }
      if (!Array.isArray(rule.declarations) || rule.declarations.length === 0) fail(`${where}.rules[${rri}]: declarations must be a non-empty array`);
      for (const decl of rule.declarations) validateRecipeDeclaration(decl, `${where}.rules[${rri}]`);
    }
    if (recipe.keyframes !== undefined) {
      if (!Array.isArray(recipe.keyframes)) fail(`${where}.keyframes must be an array`);
      for (const [ki, kf] of recipe.keyframes.entries()) {
        const kw = `${where}.keyframes[${ki}]`;
        if (!kf || typeof kf !== "object" || Array.isArray(kf)) fail(`${kw}: must be {name, frames[]}`);
        if (typeof kf.name !== "string" || !/^[A-Za-z][\w-]*$/.test(kf.name)) fail(`${kw}: invalid keyframes name ${JSON.stringify(kf.name)}`);
        if (!Array.isArray(kf.frames) || kf.frames.length === 0) fail(`${kw}: frames must be a non-empty array`);
        for (const [fi, frame] of kf.frames.entries()) {
          const fw = `${kw}.frames[${fi}]`;
          if (!frame || typeof frame !== "object" || typeof frame.select !== "string" || !frame.select.trim() || /[{};\n\r]/.test(frame.select)) fail(`${fw}: invalid frame selector`);
          if (!Array.isArray(frame.declarations) || frame.declarations.length === 0) fail(`${fw}: declarations must be a non-empty array`);
          for (const decl of frame.declarations) validateRecipeDeclaration(decl, fw);
        }
      }
    }
  }
  return doc;
}

/** Renders the shared recipe CSS section (generic .ui-* classes, token/theme driven). */
export function renderRecipeSection(doc) {
  validateRecipes(doc);
  const chunks = [];
  for (const recipe of doc.recipes) {
    const lines = [recipe.comment];
    for (const rule of recipe.rules) {
      lines.push(`${rule.selector} {`);
      for (const [prop, value] of rule.declarations) lines.push(`  ${prop}: ${value};`);
      lines.push("}");
    }
    for (const kf of recipe.keyframes ?? []) {
      lines.push(`@keyframes ${kf.name} {`);
      for (const frame of kf.frames) {
        lines.push(`  ${frame.select} {`);
        for (const [prop, value] of frame.declarations) lines.push(`    ${prop}: ${value};`);
        lines.push("  }");
      }
      lines.push("}");
    }
    chunks.push(lines.join("\n"));
  }
  return chunks.join("\n\n");
}

export function markedRecipeSection(doc) {
  return `${RECIPES_START_MARKER}\n${renderRecipeSection(doc)}\n${RECIPES_END_MARKER}`;
}

/** Returns the recipe markup between markers (including the marker lines); null when absent. */
export function extractRecipeBlock(css) {
  const start = css.indexOf(RECIPES_START_MARKER);
  const end = css.indexOf(RECIPES_END_MARKER);
  if (start < 0 || end < 0 || end < start) return null;
  return css.slice(start, end + RECIPES_END_MARKER.length);
}

export function replaceRecipeBlock(css, doc) {
  const normalized = normalizeEol(css);
  const start = normalized.indexOf(RECIPES_START_MARKER);
  const end = normalized.indexOf(RECIPES_END_MARKER);
  if (start < 0 || end < 0 || end < start) {
    fail(`webview/design-system.css has no ${RECIPES_START_MARKER} / ${RECIPES_END_MARKER} markers`);
  }
  return normalized.slice(0, start) + markedRecipeSection(doc) + normalized.slice(end + RECIPES_END_MARKER.length);
}

export function checkRecipeCss(css, doc) {
  const expected = markedRecipeSection(doc);
  const actual = extractRecipeBlock(normalizeEol(css));
  if (actual === null) return { ok: false, message: "webview/design-system.css is missing the GENERATED:UI_RECIPES markers" };
  if (actual === expected) return { ok: true };
  const firstDiff = [...actual].findIndex((ch, i) => ch !== expected[i]);
  return {
    ok: false,
    message: `webview/design-system.css recipes drifted from ${RECIPES_FILE} at char ${firstDiff} — run node scripts/ui-tokens.mjs --write`,
  };
}

export async function run(argv, root = new URL("../", import.meta.url)) {
  const repoRoot = path.resolve(fileURLToPath(root));
  const canonicalPath = path.join(repoRoot, TOKENS_FILE);
  const cssPath = path.join(repoRoot, VIEWER_CSS_FILE);
  const raw = await readFile(canonicalPath, "utf8");
  const doc = validateCanonical(JSON.parse(raw));
  if (argv.includes("--emit-json")) {
    process.stdout.write(`${JSON.stringify(doc, null, 2)}\n`);
    return 0;
  }
  const recipesPath = path.join(repoRoot, RECIPES_FILE);
  const recipes = validateRecipes(JSON.parse(await readFile(recipesPath, "utf8")));
  if (argv.includes("--emit-css")) {
    process.stdout.write(`${renderTokenSection(doc)}\n\n${renderRecipeSection(recipes)}\n`);
    return 0;
  }
  if (argv.includes("--emit-recipes-css")) {
    process.stdout.write(`${renderRecipeSection(recipes)}\n`);
    return 0;
  }
  if (argv.includes("--emit-recipes-json")) {
    process.stdout.write(`${JSON.stringify(recipes, null, 2)}\n`);
    return 0;
  }
  if (argv.includes("--write")) {
    let css = await readFile(cssPath, "utf8");
    const eol = css.includes("\r\n") ? "\r\n" : "\n";
    css = replaceMarkedBlock(css, doc);
    css = replaceRecipeBlock(css, recipes);
    if (eol === "\r\n") css = css.replace(/\n/g, "\r\n");
    await writeFile(cssPath, css, "utf8");
    console.log(`ui-tokens: wrote ${VIEWER_CSS_FILE} from ${TOKENS_FILE} + ${RECIPES_FILE}`);
    return 0;
  }
  const css = await readFile(cssPath, "utf8");
  const result = checkViewerCss(css, doc);
  if (!result.ok) {
    console.error(`ui-tokens: ${result.message}`);
    return 1;
  }
  const recipeResult = checkRecipeCss(css, recipes);
  if (!recipeResult.ok) {
    console.error(`ui-tokens: ${recipeResult.message}`);
    return 1;
  }
  console.log(`ui-tokens: ${VIEWER_CSS_FILE} matches ${TOKENS_FILE} + ${RECIPES_FILE}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    }
  );
}
