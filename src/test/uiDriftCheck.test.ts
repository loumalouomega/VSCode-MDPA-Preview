/** The drift logic behind scripts/ui-drift-check.mjs (roadmap item 74): extraction, diffing and the allow lists. The sibling comparison itself needs the other checkouts, so it is a script, not a test. */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

interface Drift {
  extractUiTokens(css: string): Record<string, string>;
  extractIconIds(src: string): string[];
  diffTokens(a: Record<string, string>, b: Record<string, string>): { onlyHere: string[]; onlyThere: string[]; changed: { name: string; here: string; there: string }[] };
  diffIds(a: string[], b: string[]): { onlyHere: string[]; onlyThere: string[] };
  diffRecipes(a: unknown, b: unknown): { onlyHere: string[]; onlyThere: string[]; changed: string[] };
  unallowedTokenDrift(d: ReturnType<Drift["diffTokens"]>, allow: Record<string, string>): string[];
  ALLOWED_CAD_DRIFT: Record<string, string>;
  ALLOWED_KKSS_DRIFT: Record<string, string>;
}
const importEsm = new Function("u", "return import(u)") as (u: string) => Promise<Drift>;
const load = (): Promise<Drift> => importEsm(pathToFileURL(path.resolve(__dirname, "..", "..", "scripts", "ui-drift-check.mjs")).href);

test("tokens extract with comments stripped, whitespace collapsed and last declaration winning", async () => {
  const d = await load();
  const tokens = d.extractUiTokens("/* --ui-x: 99px; */ :root { --ui-x: 1px; --ui-y: 0  2px\n 8px; --ui-x: 2px; --ds-other: 3px; }");
  assert.deepEqual(tokens, { "--ui-x": "2px", "--ui-y": "0 2px 8px" });
});

test("icon ids extract sorted from the ToolbarIconId union", async () => {
  const d = await load();
  assert.deepEqual(d.extractIconIds('export type ToolbarIconId =\n  | "fit"\n  | "add";\n'), ["add", "fit"]);
  assert.deepEqual(d.extractIconIds("no union here"), []);
});

test("diff categorises only-here / only-there / changed; allow lists absorb the known divergences", async () => {
  const d = await load();
  const here = { "--ui-a": "1px", "--ui-b": "2px", "--ui-cmdbar-h": "24px" };
  const there = { "--ui-a": "1px", "--ui-b": "3px", "--ui-icon-accent": "red" };
  const diff = d.diffTokens(here, there);
  assert.deepEqual(diff.onlyHere, ["--ui-cmdbar-h"]);
  assert.deepEqual(diff.onlyThere, ["--ui-icon-accent"]);
  assert.deepEqual(diff.changed, [{ name: "--ui-b", here: "2px", there: "3px" }]);
  // Both CAD-only tokens are allowed from either side; the changed value is not.
  assert.deepEqual(d.unallowedTokenDrift(diff, d.ALLOWED_CAD_DRIFT), ["changed: --ui-b (here=2px, there=3px)"]);
  // KKSS adopted the generator, so a shared token may no longer differ there.
  assert.equal(d.ALLOWED_KKSS_DRIFT["--ui-elev-3"], undefined);
  assert.equal(d.unallowedTokenDrift(d.diffTokens({ "--ui-elev-3": "a" }, { "--ui-elev-3": "b" }), d.ALLOWED_KKSS_DRIFT).length, 1);
});

test("recipe diff compares canonical objects by name regardless of JSON key order", async () => {
  const d = await load();
  const here = { recipes: [{ name: "ui-a", rules: [] }, { name: "ui-b", comment: "/* b */", rules: [] }] };
  const same = { recipes: [{ rules: [], name: "ui-a" }, { rules: [], comment: "/* b */", name: "ui-b" }] };
  assert.deepEqual(d.diffRecipes(here, same), { onlyHere: [], onlyThere: [], changed: [] });
  const there = { recipes: [{ name: "ui-a", rules: [{ selector: ".x" }] }, { name: "ui-c", rules: [] }] };
  assert.deepEqual(d.diffRecipes(here, there), { onlyHere: ["ui-b"], onlyThere: ["ui-c"], changed: ["ui-a"] });
});
