// Chromium check for the line-profile comparison (roadmap item 118): the Plots
// pane overlays two sampled profiles, shows the difference table, adds another
// result through the file-pick round trip, and draws the shared probe line with
// a hover cursor on the mesh. The host bridge is a fixture that answers
// plotEvaluate with the real dataset builder; no mesh file is re-read.
// Run after `npm run compile` and `npm run build:tests`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { evaluatePlot, displayPlot } = require(path.join(root, "out/parser/plot/numerics.js"));
const { buildPlotPreset } = require(path.join(root, "out/parser/plot/presets.js"));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "profile-"));
fs.mkdirSync(path.join(root, "out"), { recursive: true });
const harnessDir = fs.mkdtempSync(path.join(root, "out", "profile-harness-"));
const meshPath = path.join(dir, "Run_0_0.mdpa");
fs.writeFileSync(meshPath, "Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\nEnd Nodes\nBegin Elements Element2D3N\n1 0 1 2 3\nEnd Elements\n");

const points = [[0, 0.2, 0], [0.8, 0.2, 0]];
const table = (id, offset) => ({
  columns: [{ id: "distance", label: "Distance", type: "number" }, { id: "v0", label: "TEMPERATURE", type: "number" }],
  rows: [0, 0.2, 0.4, 0.6, 0.8].map((s) => [s, s + offset]),
  origins: [0, 1, 2, 3, 4].map((rowIndex) => ({ source: id, rowIndex })),
  diagnostics: [],
});
const tables = { profile1: table("profile1", 0), profile2: table("profile2", 0.5) };
const recipe = buildPlotPreset("profileComparison", { results: [{ path: meshPath }, { path: path.join(dir, "other.mdpa") }], variable: "TEMPERATURE", points });
const evaluate = (r) => {
  for (const s of r.sources) tables[s.id] ??= table(s.id, 1);
  return displayPlot(evaluatePlot(r, tables));
};

let browser;
const errors = [];
try {
  execFileSync(process.execPath, ["scripts/screenshots/build-harness.mjs"], { cwd: root, env: { ...process.env, HARNESS_MESH: meshPath, HARNESS_OUT: harnessDir }, stdio: "ignore" });
  browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`file://${path.join(harnessDir, "index.html")}`);
  await page.waitForSelector("#app", { state: "visible" });
  await page.exposeFunction("evaluateRecipe", (r) => evaluate(r));
  await page.evaluate(({ meshPath, recipe }) => {
    const send = (m) => window.postMessage(m, "*");
    const context = () => ({ path: meshPath, frameIndex: 0, hasTimeline: false, fields: [{ variable: "TEMPERATURE", kind: "Nodal", components: 1 }], parts: [] });
    window.__posted = [];
    window.HARNESS_POST = (msg) => {
      window.__posted.push(msg);
      if (msg.type === "plotOpen") { send({ type: "plotContext", context: context() }); send({ type: "plotReveal" }); }
      else if (msg.type === "plotContextRequest") send({ type: "plotContext", context: context() });
      else if (msg.type === "plotReady") { send({ type: "plotContext", context: context() }); send({ type: "plotRecipe", recipe, evaluate: true }); }
      else if (msg.type === "plotEvaluate") window.evaluateRecipe(msg.recipe).then((dataset) => send({ type: "plotResult", requestId: msg.requestId, dataset, complete: true }));
      else if (msg.type === "plotBrowse") send({ type: "plotPicked", path: meshPath.replace("Run_0_0", "third"), target: msg.target });
    };
  }, { meshPath, recipe });
  await page.click('#toolbar button[data-action="plots"]');
  const rows = () => page.locator("#plot-comparisons tr").allTextContents();
  await page.waitForSelector("#plot-comparisons");
  await page.waitForFunction(() => document.querySelector("#plot-chart")?.data?.length === 2);
  assert.match((await rows())[1], /other\.mdpa.*0\.5000/);

  // The probe line is drawn on the mesh, and hovering a sample adds the cursor.
  const overlays = () => page.evaluate(() => document.querySelector("#render-root").dataset.plotProfile ?? "");
  await page.waitForFunction(() => document.querySelector("#render-root").dataset.plotProfile === "line");
  await page.locator("#plot-chart .scatterlayer .point").nth(2).hover({ force: true });
  await page.waitForFunction(() => document.querySelector("#render-root").dataset.plotProfile === "line+cursor");
  assert.equal(await overlays(), "line+cursor");

  await page.locator("#plot-quick button", { hasText: "Compare with result" }).click();
  await page.waitForFunction(() => document.querySelectorAll("#plot-comparisons tr").length === 3);
  assert.match((await rows()).join("|"), /third/);

  await page.locator("#plot-hide").click();
  await page.waitForFunction(() => document.querySelector("#render-root").dataset.plotProfile === undefined || document.querySelector("#render-root").dataset.plotProfile === "");
  assert.deepEqual(errors, []);
  console.log("PASS profile comparison: difference table, probe line and hover cursor, added result, cleared on close");
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(harnessDir, { recursive: true, force: true });
}
