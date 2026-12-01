import { test } from "node:test";
import assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";

// webview/style.css speaks the `--ui-*` token language (design-system.css): every
// font size, radius and animation goes through a token, so a redesign is an edit
// to one file rather than a hunt through 3,700 lines. Nothing here can render the
// stylesheet, so pin the invariants by reading it.
const CSS = fs
  .readFileSync(path.resolve(__dirname, "..", "..", "webview", "style.css"), "utf8")
  // Comments quote literal values on purpose; only declarations count.
  .replace(/\/\*[\s\S]*?\*\//g, "");

test("style.css: no literal font-size — every size is a --ui-fs-* token", () => {
  const hits = CSS.match(/font-size:\s*[\d.]+(px|em|rem)/g) ?? [];
  assert.deepStrictEqual(hits, []);
});

test("style.css: no literal border-radius except circles (50%)", () => {
  const hits = (CSS.match(/border-radius:\s*[\d.]+px/g) ?? []).filter((h) => !h.includes("50%"));
  assert.deepStrictEqual(hits, []);
});

test("style.css: no transitions (cad has none; the harness compares captures moments apart)", () => {
  assert.doesNotMatch(CSS, /^\s*transition:/m);
});

test("style.css: the three sanctioned animations keep a reduced-motion rule", () => {
  const anims = [...CSS.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual(anims, ["edit-progress-slide", "loading-turn", "var-row-flash"]);
  // One block per animation.
  assert.strictEqual((CSS.match(/@media \(prefers-reduced-motion: reduce\)/g) ?? []).length, anims.length);
});

test("design-system.css: --ds-border exists so `var(--ds-border, …)` never falls through", () => {
  const ds = fs.readFileSync(path.resolve(__dirname, "..", "..", "webview", "design-system.css"), "utf8");
  assert.match(ds, /--ds-border:\s*var\(--ds-widget-border\)/);
  assert.match(ds, /--ds-success:/);
});

test("style.css: no bare hex colours outside var(..., #...) fallbacks", () => {
  // Strip `var(--..., #...)` fallbacks, then check no `#hex` remains.
  const withoutFallbacks = CSS.replace(/var\([^)]*#[0-9a-fA-F]{3,8}[^)]*\)/g, "");
  const hits = withoutFallbacks.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
  // Filter out CSS id selectors like #flowgraph-frame? Id selectors start with # followed by letters, wait: #fff is hex!
  // Only match hex literals in property values (after `:`):
  const valHits = (withoutFallbacks.match(/:\s*[^;{}]*#[0-9a-fA-F]{3,8}\b/g) ?? []);
  assert.deepStrictEqual(valHits, []);
  void hits;
});

test("style.css: legacy segmented-picker class names are folded into .ui-segments / .ui-seg", () => {
  for (const cls of ["nav-segments", "nav-seg", "field-modes", "meshsize-modes"]) {
    const re = new RegExp(`\\.${cls}(?![-\\w])`);
    assert.strictEqual(re.test(CSS), false, `legacy class .${cls} still present in style.css`);
  }
});

test("style.css: includes forced-colors and high-contrast rules", () => {
  assert.match(CSS, /@media\s*\(forced-colors:\s*active\)/);
  assert.match(CSS, /body\.vscode-high-contrast/);
});
