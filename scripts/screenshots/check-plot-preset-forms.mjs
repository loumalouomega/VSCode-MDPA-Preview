// Chromium check for roadmap item 71d: the six minimal Plots quick-panel preset
// forms that were only Node-tested (tensorInvariants, tensorComponents,
// heatFluxBalance, volumeTotal, worstUtilisation, tableRelationship) build and
// post their validated recipes through the real embedded workspaces bundle.
// Host delivery is simulated; the sixth form's table path is a real temp CSV.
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
const { chromium } = require("playwright-core");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plot-preset-forms-"));
const harnessDir = fs.mkdtempSync(path.join(root, "out", "plot-preset-harness-"));
const meshPath = path.join(dir, "Slice_0_0.mdpa");
fs.writeFileSync(meshPath, "Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\nEnd Nodes\nBegin Elements Element2D3N\n1 0 1 2 3\nEnd Elements\n");
const csvPath = path.join(dir, "load.csv");
fs.writeFileSync(csvPath, "Displacement [mm],Load [N]\n0,0\n1,10\n");

let browser, page, errors = [];
try {
  execFileSync(process.execPath, ["scripts/screenshots/build-harness.mjs"], {
    cwd: root,
    env: { ...process.env, HARNESS_MESH: meshPath, HARNESS_OUT: harnessDir },
    stdio: "ignore",
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/home/vicente/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome",
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  page.setDefaultTimeout(30000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`file://${path.join(harnessDir, "index.html")}`);
  await page.waitForSelector("#app", { state: "visible" });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").includes("3"));

  await page.evaluate(({ meshPath }) => {
    const context = {
      path: meshPath,
      frameIndex: 0,
      hasTimeline: false,
      fields: [
        { variable: "PRESSURE", kind: "Nodal", components: 1, unit: "Pa" },
        { variable: "ENERGY", kind: "Elemental", components: 1, unit: "J" },
        { variable: "STRESS", kind: "Nodal", components: 9, unit: "Pa" },
        { variable: "HEAT_FLUX", kind: "Nodal", components: 3, unit: "W/m2" },
      ],
      parts: [
        { path: "Wall", nodes: 3, elements: 1, conditions: 1 },
        { path: "Inlet", nodes: 3, elements: 0, conditions: 1 },
      ],
    };
    const empty = { version: 1, sources: [], series: [], presentation: { family: "line", title: "Scientific plot", panels: 1 } };
    const send = (message) => window.postMessage(message, "*");
    window.HARNESS_POST = (msg) => {
      if (!msg || typeof msg.type !== "string") return;
      if (msg.type === "plotOpen") {
        send({ type: "plotContext", context });
        send({ type: "plotReveal" });
      } else if (msg.type === "plotContextRequest") {
        send({ type: "plotContext", context });
      } else if (msg.type === "plotReady") {
        send({ type: "plotContext", context });
        send({ type: "plotRecipe", recipe: empty, evaluate: false });
      } else if (msg.type === "plotEvaluate") {
        send({ type: "plotError", requestId: msg.requestId, message: "recipe captured" });
      }
    };
  }, { meshPath });

  await page.click('#toolbar button[data-action="plots"]');
  await page.waitForFunction(() => document.querySelector("#plot-app")?.dataset.plotReady === "true");
  const quick = page.locator("#plot-quick");
  const preset = quick.locator('select[aria-label="Preset"]');
  const countEvaluates = () => page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "plotEvaluate").length);
  const build = async () => {
    const before = await countEvaluates();
    await quick.getByRole("button", { name: "Build preset", exact: true }).click();
    await page.waitForFunction((count) => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "plotEvaluate").length > count, before);
    return page.evaluate(() => window.SENT_MESSAGES.filter((m) => m.type === "plotEvaluate").at(-1).recipe);
  };
  const choose = async (value) => {
    await preset.selectOption(value);
    await page.waitForTimeout(100);
  };

  // 1. Tensor invariants (explicit full3x3 auto layout, von Mises mean on Wall).
  await quick.locator('select[aria-label="Quantity"]').selectOption("Nodal:STRESS");
  await choose("tensorInvariants");
  const invariants = await build();
  assert.equal(invariants.sources.length, 1);
  assert.equal(invariants.sources[0].type, "region");
  assert.equal(invariants.sources[0].variable, "STRESS");
  assert.equal(invariants.sources[0].submodelpart, "Wall");
  assert.deepEqual(invariants.sources[0].tensor, { layout: "full3x3", invariant: "vonMises", shear: "tensor" });
  assert.match(invariants.presentation.title, /STRESS invariants: Wall/);

  // 2. Tensor/vector components (three components of HEAT_FLUX over time).
  await quick.locator('select[aria-label="Quantity"]').selectOption("Nodal:HEAT_FLUX");
  await choose("tensorComponents");
  const components = await build();
  assert.equal(components.sources.length, 3);
  assert.deepEqual(components.sources.map((s) => s.component), [0, 1, 2]);
  assert.ok(components.sources.every((s) => s.variable === "HEAT_FLUX" && s.submodelpart === "Wall" && s.scope === "history" && s.operation === "mean"));
  assert.deepEqual(components.series.map((s) => s.name), ["HEAT_FLUX [0] · Wall", "HEAT_FLUX [1] · Wall", "HEAT_FLUX [2] · Wall"]);

  // 3. Heat-flux balance (supplied nodal vector flux through Wall).
  await choose("heatFluxBalance");
  const flux = await build();
  assert.equal(flux.sources.length, 1);
  assert.equal(flux.sources[0].variable, "HEAT_FLUX");
  assert.equal(flux.sources[0].operation, "flux");
  assert.equal(flux.sources[0].kind, "Nodal");
  assert.equal(flux.sources[0].submodelpart, "Wall");
  assert.equal(flux.presentation.title, "HEAT_FLUX flux: Wall");

  // 4. Measure-weighted total of the scalar Elemental field (whole mesh default).
  await choose("volumeTotal");
  const total = await build();
  assert.equal(total.sources[0].variable, "ENERGY");
  assert.equal(total.sources[0].kind, "Elemental");
  assert.equal(total.sources[0].operation, "measureIntegral");
  assert.equal(total.sources[0].scope, "current");
  assert.equal(total.presentation.family, "bar");
  assert.equal(total.presentation.title, "ENERGY measure-weighted total");

  // 5. Worst utilisation per SubModelPart (all parts when no region is chosen).
  await choose("worstUtilisation");
  const worst = await build();
  assert.deepEqual(worst.sources.map((s) => s.submodelpart), ["Wall", "Inlet"]);
  assert.ok(worst.sources.every((s) => s.variable === "UTILISATION" && s.operation === "max" && s.scope === "current"));
  assert.equal(worst.presentation.family, "bar");
  assert.equal(worst.presentation.title, "Worst UTILISATION by SubModelPart");

  // 6. Table relationship (supplied path, importer column ids c0/c1).
  await choose("tableRelationship");
  const tablePath = quick.locator('input[aria-label="Table path"]');
  await tablePath.fill(csvPath);
  await tablePath.dispatchEvent("change");
  await page.waitForTimeout(100);
  const relation = await build();
  assert.equal(relation.sources.length, 1);
  assert.equal(relation.sources[0].type, "table");
  assert.equal(relation.sources[0].path, csvPath);
  assert.deepEqual(relation.series[0], { ...relation.series[0], id: "relation", source: "table", name: "c1 vs c0", x: "c0", y: "c1" });
  assert.equal(relation.presentation.family, "line");
  assert.equal(relation.presentation.title, "c1 vs c0");

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    presetForms: ["tensorInvariants", "tensorComponents", "heatFluxBalance", "volumeTotal", "worstUtilisation", "tableRelationship"],
    titles: [invariants, components, flux, total, worst, relation].map((r) => r.presentation.title),
    pageErrors: errors,
  }, null, 2));
} catch (error) {
  if (page) console.error("preset-form failure:", error?.message ?? error, "pageErrors:", errors);
  throw error;
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(harnessDir, { recursive: true, force: true });
}
