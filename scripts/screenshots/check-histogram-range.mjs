// Browser check for roadmap item 94's histogram range picker: the Field
// panel shows a canvas histogram of the selected field with outside counts;
// dragging its window commits a range override (legend follows); a
// double-click resets to the data range.
//
// Run after `npm run compile`, `npm run build:tests` and:
//   HARNESS_SCENE=panefields node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core>/node_modules node scripts/screenshots/check-histogram-range.mjs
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
const hostSends = (page, msg) => page.evaluate((m) => window.postMessage(m, "*"), msg);
const panelText = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? "", sel);

try {
  const page = await openPage();
  await hostSends(page, { type: "viewLayers", layers: [] });
  await page.waitForTimeout(900);

  await page.click('#toolbar button[data-action="field"]');
  await page.waitForTimeout(500);
  const variable = await page.$eval("#field-panel select", (sel) => {
    const o = [...sel.options].find((x) => x.textContent.startsWith("PRESSURE ("));
    return o?.value ?? "";
  });
  if (!variable) fail("no PRESSURE option in the field panel");
  await page.selectOption("#field-panel select", variable);
  await page.waitForTimeout(600);

  const hasHist = await page.evaluate(() => !!document.querySelector("#field-panel .field-histogram"));
  if (!hasHist) fail("no histogram canvas under the Range row");
  const ends0 = await panelText(page, "#field-panel .field-hist-ends");
  if (!/0 below/.test(ends0) || !/0 above/.test(ends0)) fail(`full data range should leave nothing outside, got ${JSON.stringify(ends0)}`);

  const inputs0 = await page.evaluate(() => [...document.querySelectorAll("#field-panel .field-range-input")].map((e) => e.value));
  const legend0 = await panelText(page, "#field-panel .field-legend, #field-panel .field-subform");

  // Drag the left handle toward the middle: the window narrows, values fall below.
  const box = await page.$eval("#field-panel .field-histogram", (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.move(box.x + 4, box.y + box.h / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(box.x + 4 + ((box.w / 2 - 4) * i) / 10, box.y + box.h / 2);
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
  await page.waitForTimeout(800);

  const inputs1 = await page.evaluate(() => [...document.querySelectorAll("#field-panel .field-range-input")].map((e) => e.value));
  if (inputs1[0] === inputs0[0]) fail(`dragging the left handle did not move the range: ${JSON.stringify(inputs0)} -> ${JSON.stringify(inputs1)}`);
  const ends1 = await panelText(page, "#field-panel .field-hist-ends");
  if (!/[1-9]\d* below/.test(ends1)) fail(`narrowing the window should leave values below, got ${JSON.stringify(ends1)}`);
  const legend1 = await panelText(page, "#field-panel .field-legend, #field-panel .field-subform");
  if (legend1 === legend0) fail("the legend did not follow the dragged range");

  // Double-click resets to the data range.
  await page.dblclick("#field-panel .field-histogram");
  await page.waitForTimeout(800);
  const inputs2 = await page.evaluate(() => [...document.querySelectorAll("#field-panel .field-range-input")].map((e) => e.value));
  if (inputs2[0] !== inputs0[0] || inputs2[1] !== inputs0[1]) {
    fail(`double-click did not restore the data range: ${JSON.stringify(inputs0)} -> ${JSON.stringify(inputs2)}`);
  }
  const ends2 = await panelText(page, "#field-panel .field-hist-ends");
  if (!/0 below/.test(ends2) || !/0 above/.test(ends2)) fail(`reset should leave nothing outside, got ${JSON.stringify(ends2)}`);

  if (page.errors.length) fail(`page errors: ${page.errors.join("; ")}`);
  await page.close();
  console.log("check-histogram-range: OK");
} catch (e) {
  console.error("check-histogram-range FAILED:", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
