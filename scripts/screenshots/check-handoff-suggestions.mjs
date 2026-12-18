// Chromium check for the CAD handoff-suggestions banner (roadmap item 72).
// Drives the real webview bundle over the committed CAD-Preview export fixture:
// the host's ptPreflight carries the suggestions computed by the real
// suggestHandoffAssignments, the banner's Review lists every suggestion plus
// the unmappable far-field role, Apply writes the ordinary assignments and
// material into the working case state (posted as ptState), and the follow-up
// clean preflight shows no error or warning while the unused role stays listed.
//
// Run after `npm run compile && npm run build:tests`:
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-handoff-suggestions.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
function resolvePlaywright() {
  for (const c of ["playwright-core", path.join(process.env.NODE_PATH ?? "", "playwright-core")]) {
    try {
      return require(c);
    } catch {
      /* next */
    }
  }
  throw new Error("playwright-core not found — see the header comment.");
}
const FIXTURE = path.join(ROOT, "src", "test", "fixtures", "handoff", "fluid.mdpa");
execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], {
  stdio: "pipe",
  env: { ...process.env, HARNESS_MESH: FIXTURE },
});

const { parseMdpaFile } = require(path.join(ROOT, "out", "parser", "mdpaParser"));
const { BUILTIN_PROBLEMTYPES } = require(path.join(ROOT, "out", "problemtype", "builtins"));
const { defaultCaseState } = require(path.join(ROOT, "out", "problemtype", "api"));
const { readHandoff } = require(path.join(ROOT, "out", "problemtype", "handoffFile"));
const { suggestHandoffAssignments, applyHandoffSuggestions } = require(path.join(ROOT, "out", "problemtype", "handoffSuggestions"));
const { preflightCase } = require(path.join(ROOT, "out", "problemtype", "preflight"));

const model = await parseMdpaFile(FIXTURE);
const entry = BUILTIN_PROBLEMTYPES.find((p) => p.decl.id === "fluid");
const read = readHandoff(FIXTURE);
assert.ok(read.manifest, read.problem);
const state = defaultCaseState(entry.decl);
const report = suggestHandoffAssignments(read.manifest, entry.decl, model, state);
const applied = applyHandoffSuggestions(state, entry.decl, report);
const preBefore = await preflightCase(entry, model, state, "fluid", { handoff: read });
const preAfter = await preflightCase(entry, model, applied.state, "fluid", { handoff: read });
assert.equal(preAfter.counts.error, 0, JSON.stringify(preAfter.findings));
assert.equal(preAfter.counts.warning, 0, JSON.stringify(preAfter.findings));

const { chromium } = resolvePlaywright();
const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
await page.waitForTimeout(2500);

const deliver = (data) => page.evaluate((d) => window.dispatchEvent(new MessageEvent("message", { data: d })), data);
await page.evaluate(() => {
  const sel = document.getElementById("pt-select");
  sel.value = "fluid";
  sel.dispatchEvent(new Event("change", { bubbles: true }));
});
await page.waitForTimeout(300);
await deliver({
  type: "ptPreflight",
  active: true,
  counts: preBefore.counts,
  findings: preBefore.findings,
  handoffSuggestions: report,
});

await page.waitForSelector(".pt-handoff-banner", { state: "visible", timeout: 10000 });
assert.match(await page.locator(".pt-handoff-banner").innerText(), /5 assignments suggested by the CAD model/);
assert.equal(await page.locator(".pt-handoff-apply").count(), 1, "Apply is offered while there are suggestions");
await page.locator(".pt-handoff-review").click();
const review = await page.locator(".pt-handoff-review-list").innerText();
assert.match(review, /Assign Inlet velocity to "Inlet"/);
assert.match(review, /Assign Fluid body to "Fluid"/);
assert.match(review, /Water/);
assert.match(review, /Unused role "far-field" on Far field/, "the unmappable role is listed, not dropped");
assert.equal(await page.locator(".pt-handoff-row.unused").count(), 1);
assert.equal(await page.locator(".pt-handoff-review-list b, .pt-handoff-review-list script").count(), 0, "review rows are text, never markup");

await page.evaluate(() => { window.SENT_MESSAGES = []; });
await page.locator(".pt-handoff-apply").click();
await page.waitForTimeout(500);
const sent = await page.evaluate(() => (window.SENT_MESSAGES ?? []).map((m) => m.type));
assert.ok(sent.includes("ptState"), `Apply posts ptState (sent: ${sent.join(", ")})`);
const posted = await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "ptState").at(-1)?.state);
assert.ok(posted, "the posted state is present");
assert.deepEqual(posted.assignments.map((a) => [a.smpPath, a.conditionId]).sort(), [
  ["Fluid", "parts"],
  ["Inlet", "inlet"],
  ["Outlet", "outlet"],
  ["Wall", "noSlip"],
]);
assert.equal(posted.materials.length, 1);
assert.equal(posted.materials[0].smpPath, "Fluid");
assert.equal(posted.materials[0].lawId, "newtonian_3d");

// The host's next preflight: no errors/warnings, only the unmappable role remains.
await deliver({
  type: "ptPreflight",
  active: true,
  counts: preAfter.counts,
  findings: preAfter.findings,
  handoffSuggestions: { suggestions: [], unusedRoles: report.unusedRoles, summary: "" },
});
await page.waitForTimeout(300);
const summary = await page.locator(".pt-preflight-summary").innerText();
assert.doesNotMatch(summary, /error|warning/, `preflight is clean after one Apply (summary: ${summary})`);
assert.equal(await page.locator(".pt-preflight-row.error, .pt-preflight-row.warning").count(), 0);
assert.match(await page.locator(".pt-handoff-banner").innerText(), /CAD model roles need review/);
assert.equal(await page.locator(".pt-handoff-apply").count(), 0, "the applied suggestions no longer offer Apply");
const reviewAfter = await page.locator(".pt-handoff-review-list").innerText();
assert.match(reviewAfter, /Unused role "far-field" on Far field/);

await browser.close();
assert.deepEqual(errors, [], `page errors: ${errors.join(" | ")}`);
console.log("check-handoff-suggestions: ok");
