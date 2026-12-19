#!/usr/bin/env node
// Compares the shared UI vocabulary of this repository — the `--ui-*` metric
// tokens in `webview/design-system.css` (generated from the canonical
// `design/ui-tokens.json`), the canonical control recipes in
// `design/ui-recipes.json`, and the toolbar icon ids — with the sibling
// checkouts it is copied to: CAD-Preview (`media/viewer.css` and
// `design/ui-recipes.json`) and KKSS (`app/renderer/theme/kkss-ui.css`,
// roadmap item 74). The extraction and diff helpers are the same convention
// CAD-Preview's `scripts/ui-drift-check.mjs` uses (verbatim-copy mechanism:
// no shared package, each repo carries a failing drift check).
//
// A missing sibling checkout is reported as "skipped" and exits 0 (CI has no
// siblings); a script error exits non-zero. Token drift beyond the allow
// lists below and any recipe drift exit non-zero. Icon-id drift is
// informational only — the two extensions legitimately carry different icon
// sets.
//
//   node scripts/ui-drift-check.mjs [--cad <path>] [--kkss <path>]

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as path from "node:path";

/** `--ui-*` custom properties declared in a stylesheet: name → trimmed value (last declaration wins). */
export function extractUiTokens(css) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens = {};
  for (const m of stripped.matchAll(/(--ui-[\w-]+)\s*:\s*([^;]+);/g)) tokens[m[1]] = m[2].trim().replace(/\s+/g, " ");
  return tokens;
}

/** Icon ids from the generated `export type ToolbarIconId = | "a" | "b"` union. */
export function extractIconIds(src) {
  const m = /export type ToolbarIconId\s*=([^;]+);/.exec(src);
  if (!m) return [];
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).sort();
}

/** Differences between two name→value maps (here = this repository). */
export function diffTokens(here, there) {
  const names = new Set([...Object.keys(here), ...Object.keys(there)]);
  const out = { onlyHere: [], onlyThere: [], changed: [] };
  for (const n of [...names].sort()) {
    if (!(n in there)) out.onlyHere.push(n);
    else if (!(n in here)) out.onlyThere.push(n);
    else if (here[n] !== there[n]) out.changed.push({ name: n, here: here[n], there: there[n] });
  }
  return out;
}

export function diffIds(here, there) {
  const a = new Set(here);
  const b = new Set(there);
  return { onlyHere: [...a].filter((x) => !b.has(x)).sort(), onlyThere: [...b].filter((x) => !a.has(x)).sort() };
}

/** Stable JSON for comparing canonical recipe objects irrespective of JSON key order/formatting. */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Differences between two canonical recipe documents, keyed by recipe name (here = this repository). */
export function diffRecipes(here, there) {
  const map = (doc) => new Map((Array.isArray(doc?.recipes) ? doc.recipes : []).filter((r) => r && typeof r.name === "string").map((r) => [r.name, r]));
  const a = map(here);
  const b = map(there);
  const names = new Set([...a.keys(), ...b.keys()]);
  const out = { onlyHere: [], onlyThere: [], changed: [] };
  for (const n of [...names].sort()) {
    if (!b.has(n)) out.onlyHere.push(n);
    else if (!a.has(n)) out.onlyThere.push(n);
    else if (canonicalJson(a.get(n)) !== canonicalJson(b.get(n))) out.changed.push(n);
  }
  return out;
}

/** CAD-Preview-only tokens (the same allow list its own drift check carries, from the other side). */
export const ALLOWED_CAD_DRIFT = Object.freeze({
  "--ui-cmdbar-h": "CAD-only lower command bar height (this repo has no parametric command bar).",
  "--ui-icon-accent": "CAD-only two-tone op icon accent fill (this repo uses one-tone toolbar icons).",
});

/** KKSS-only / not-yet-adopted canonical tokens (measured 2026-12-19; design/ui-tokens.json is canonical). */
export const ALLOWED_KKSS_DRIFT = Object.freeze({
  "--ui-cmdbar-h": "Canonical CAD/shared command-bar height; KKSS has not adopted the shared generator yet.",
  "--ui-icon-accent": "Canonical shared two-tone icon accent; KKSS has not adopted the shared generator yet.",
  "--ui-statusbar-h": "MDPA-only status bar height; KKSS has no status bar.",
  "--ui-h-btn": "KKSS-only button height; this repo's buttons use --ui-h-ctl.",
  "--ui-fs-display": "KKSS-only display type size; not part of the shared 29-token base.",
  "--ui-fs-title": "KKSS-only title type size; not part of the shared 29-token base.",
  "--ui-fs-title-sm": "KKSS-only small title type size; not part of the shared 29-token base.",
  "--ui-r-base": "KKSS-only base radius alias.",
  "--ui-spin": "KKSS-only spinner duration.",
  "--ui-spin-tool": "KKSS-only tool spinner duration.",
  "--ui-elev-3": "KKSS copy has the older 0.2 alpha; webview/design-system.css (0.22) is canonical.",
});

export function unallowedTokenDrift(tokens, allowList) {
  const unallowed = [];
  for (const n of tokens.onlyHere) {
    if (!(n in allowList)) unallowed.push(`only here: ${n}`);
  }
  for (const n of tokens.onlyThere) {
    if (!(n in allowList)) unallowed.push(`only there: ${n}`);
  }
  for (const c of tokens.changed) {
    if (!(c.name in allowList)) unallowed.push(`changed: ${c.name} (here=${c.here}, there=${c.there})`);
  }
  return unallowed;
}

export function formatReport(label, tokens, allowList, icons, recipes) {
  const lines = [];
  const tokenDrift = tokens.onlyHere.length + tokens.onlyThere.length + tokens.changed.length;
  lines.push(`${label} tokens: ${tokenDrift === 0 ? "in sync" : `${tokenDrift} difference(s)`}`);
  for (const n of tokens.onlyHere) lines.push(`  only here:  ${n}${n in allowList ? ` (allowed: ${allowList[n]})` : ""}`);
  for (const n of tokens.onlyThere) lines.push(`  only there: ${n}${n in allowList ? ` (allowed: ${allowList[n]})` : ""}`);
  for (const c of tokens.changed) lines.push(`  changed:    ${c.name}  here=${c.here}  there=${c.there}${c.name in allowList ? ` (allowed: ${allowList[c.name]})` : ""}`);
  if (recipes) {
    const recipeDrift = recipes.onlyHere.length + recipes.onlyThere.length + recipes.changed.length;
    lines.push(`${label} recipes: ${recipeDrift === 0 ? "in sync" : `${recipeDrift} difference(s)`}`);
    for (const n of recipes.onlyHere) lines.push(`  only here:  ${n}`);
    for (const n of recipes.onlyThere) lines.push(`  only there: ${n}`);
    for (const n of recipes.changed) lines.push(`  changed:    ${n}`);
  }
  if (icons) {
    const iconDrift = icons.onlyHere.length + icons.onlyThere.length;
    lines.push(`${label} icons: ${iconDrift === 0 ? "in sync" : `${iconDrift} difference(s) (informational)`}`);
    for (const n of icons.onlyHere) lines.push(`  only here:  ${n}`);
    for (const n of icons.onlyThere) lines.push(`  only there: ${n}`);
  }
  return lines.join("\n");
}

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

async function tryRead(p) {
  try {
    return await readFile(p, "utf8");
  } catch {
    return undefined;
  }
}

export async function run(argv, root = new URL("../", import.meta.url)) {
  const rootPath = fileURLToPath(root);
  const hereCss = await readFile(path.join(rootPath, "webview/design-system.css"), "utf8");
  const hereIcons = await readFile(path.join(rootPath, "src/toolbarIcons.ts"), "utf8");
  const hereRecipes = JSON.parse(await readFile(path.join(rootPath, "design/ui-recipes.json"), "utf8"));
  const hereTokens = extractUiTokens(hereCss);
  const hereIconIds = extractIconIds(hereIcons);
  const bad = [];

  const cadRoot = arg(argv, "--cad") ?? path.join(rootPath, "..", "CAD-Preview");
  const cadCss = await tryRead(path.join(cadRoot, "media/viewer.css"));
  if (cadCss === undefined) {
    console.log(`ui-drift-check: CAD-Preview skipped (no media/viewer.css under ${cadRoot})`);
  } else {
    const cadIconsSrc = await tryRead(path.join(cadRoot, "src/toolbarIcons.ts"));
    const icons = cadIconsSrc === undefined ? undefined : diffIds(hereIconIds, extractIconIds(cadIconsSrc));
    const cadRecipesSrc = await tryRead(path.join(cadRoot, "design/ui-recipes.json"));
    const recipes = cadRecipesSrc === undefined ? undefined : diffRecipes(hereRecipes, JSON.parse(cadRecipesSrc));
    const diff = diffTokens(hereTokens, extractUiTokens(cadCss));
    console.log(formatReport("CAD-Preview", diff, ALLOWED_CAD_DRIFT, icons, recipes));
    bad.push(...unallowedTokenDrift(diff, ALLOWED_CAD_DRIFT).map((d) => `CAD-Preview: ${d}`));
    if (recipes) {
      for (const n of recipes.onlyHere) bad.push(`CAD-Preview: recipe only here: ${n}`);
      for (const n of recipes.onlyThere) bad.push(`CAD-Preview: recipe only there: ${n}`);
      for (const n of recipes.changed) bad.push(`CAD-Preview: recipe changed: ${n}`);
    }
  }

  const kkssRoot = arg(argv, "--kkss") ?? path.join(rootPath, "..", "KKSS");
  const kkssCss = await tryRead(path.join(kkssRoot, "app/renderer/theme/kkss-ui.css"));
  if (kkssCss === undefined) {
    console.log(`ui-drift-check: KKSS skipped (no app/renderer/theme/kkss-ui.css under ${kkssRoot})`);
  } else {
    const diff = diffTokens(hereTokens, extractUiTokens(kkssCss));
    console.log(formatReport("KKSS", diff, ALLOWED_KKSS_DRIFT, undefined));
    bad.push(...unallowedTokenDrift(diff, ALLOWED_KKSS_DRIFT).map((d) => `KKSS: ${d}`));
  }

  if (bad.length > 0) {
    console.error(`ui-drift-check: ${bad.length} unallowed shared-design difference(s):\n  ${bad.join("\n  ")}`);
    return 1;
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error(err);
      process.exit(1);
    }
  );
}
