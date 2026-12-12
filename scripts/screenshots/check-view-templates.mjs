// Browser check for roadmap item 65's View-menu template entries: opening
// View ▾ requests the template list, the host's list reply populates the
// menu with one one-shot entry per name, clicking one posts
// viewTemplateApply, and the apply reply applies without an edit.
// Run after `npm run compile`, `npm run build:tests` and:
//   HARNESS_SCENE=panefields node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core>/node_modules node scripts/screenshots/check-view-templates.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");

function chromiumOf() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  for (const base of [path.join(process.env.HOME ?? "~", ".cache", "ms-playwright"), "/opt/pw-browsers"]) {
    if (!fs.existsSync(base)) continue;
    for (const d of fs.readdirSync(base)) {
      for (const rel of ["chrome-linux/chrome", "chrome-linux/headless_shell", "chrome-linux64/chrome", "chrome-headless-shell-linux64/chrome-headless-shell"]) {
        const p = path.join(base, d, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  return undefined;
}

const browser = await chromium.launch({
  executablePath: chromiumOf(),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const fail = (m) => { throw new Error(m); };

async function openPage() {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, { timeout: 30000 });
  await page.waitForTimeout(800);
  return page;
}
const sent = (page, type) => page.evaluate((t) => (window.SENT_MESSAGES ?? []).filter((m) => m.type === t), type);
const hostSends = (page, msg) => page.evaluate((m) => window.postMessage(m, "*"), msg);

try {
  const page = await openPage();
  await hostSends(page, { type: "viewLayers", layers: [] });
  await page.waitForTimeout(900);

  // Opening View requests the template list.
  await page.click('#toolbar button[data-action="viewMenu"]');
  await page.waitForTimeout(500);
  const lists = await sent(page, "viewTemplateList");
  if (lists.length === 0) fail("opening View did not post viewTemplateList");

  // The host answers with two names; both appear as one-shot entries.
  await hostSends(page, { type: "viewTemplateResult", action: "list", ok: true, names: ["Thermal", "Pressure"], message: "Thermal, Pressure" });
  await page.waitForTimeout(400);
  const entries = await page.$$eval('#view-template-list button[data-action^="viewTemplate:"]', (els) => els.map((e) => e.dataset.action));
  if (!entries.includes("viewTemplate:Thermal") || !entries.includes("viewTemplate:Pressure")) fail(`template entries missing: ${JSON.stringify(entries)}`);

  // Clicking one posts the apply and closes the menu.
  await page.click('#view-template-list button[data-action="viewTemplate:Thermal"]');
  await page.waitForTimeout(400);
  const applies = await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "viewTemplateApply"));
  if (!applies.some((m) => m.name === "Thermal")) fail("clicking the Thermal entry did not post viewTemplateApply");
  if (await page.$eval("#view-popup", (el) => !el.classList.contains("hidden"))) fail("template entry did not close the View menu");

  // The apply reply applies without an edit.
  const beforeSaves = (await sent(page, "viewLayersSave")).length;
  const beforeOps = (await sent(page, "applyOp")).length;
  await hostSends(page, { type: "viewTemplateResult", action: "apply", ok: true, template: { version: 1, name: "Thermal", view: { panes: [] } } });
  await page.waitForTimeout(700);
  if ((await sent(page, "applyOp")).length !== beforeOps) fail("applying a view template posted an applyOp");
  if ((await sent(page, "viewLayersSave")).length !== beforeSaves) fail("applying a view template echoed a viewLayersSave");
  const toast = await page.$eval("#message", (el) => el.textContent);
  if (!/Thermal/.test(toast)) fail(`no toast naming the applied template: ${JSON.stringify(toast)}`);
  if (page.errors.length) fail(`page errors: ${page.errors.join("; ")}`);
  await page.close();

  console.log("check-view-templates: OK");
} catch (e) {
  console.error("check-view-templates FAILED:", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
