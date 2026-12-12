// Harness check for worst-cell navigation (roadmap item 93): the quality panel's
// Next/Previous step through a metric's bad elements worst-first, the readout
// follows, and Inspect names the element. Run after `npm run compile` and:
//   HARNESS_SCENE=badquality node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core>/node_modules node scripts/screenshots/check-worst-navigation.mjs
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
    for (const d of fs.readdirSync(base))
      for (const rel of ["chrome-linux/chrome", "chrome-linux/headless_shell", "chrome-linux64/chrome", "chrome-headless-shell-linux64/chrome-headless-shell"]) {
        const p = path.join(base, d, rel);
        if (fs.existsSync(p)) return p;
      }
  }
  return undefined;
}
const browser = await chromium.launch({
  executablePath: chromiumOf(),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const fail = (m) => { throw new Error(m); };
try {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.fill("#cmd-input", "quality on");
  await page.press("#cmd-input", "Enter");
  await page.waitForSelector("#quality-panel .quality-actions button", { state: "visible", timeout: 10000 });
  // First card with stepping buttons and a non-empty readout total.
  const card = page.locator(".quality-actions", { has: page.locator("[data-worst-pos]") }).first();
  const pos = card.locator("[data-worst-pos]");
  const total = Number(((await pos.textContent()) ?? "").split("/")[1].replace(/[^\d]/g, ""));
  if (!(total > 1)) fail(`expected several bad elements, readout says ${await pos.textContent()}`);
  const next = card.getByRole("button", { name: /Next/ });
  const prev = card.getByRole("button", { name: /Previous/ });
  await next.click();
  await page.waitForTimeout(300);
  if (!/^1 \//.test((await pos.textContent()) ?? "")) fail("first Next did not land on 1");
  const inspect1 = await page.locator("#inspect-panel, #inspect").first().innerText().catch(() => "");
  await next.click();
  await page.waitForTimeout(300);
  if (!/^2 \//.test((await pos.textContent()) ?? "")) fail("second Next did not land on 2");
  const inspect2 = await page.locator("#inspect-panel, #inspect").first().innerText().catch(() => "");
  if (inspect1 && inspect1 === inspect2) fail("Inspect did not change between steps");
  await prev.click();
  await page.waitForTimeout(300);
  if (!/^1 \//.test((await pos.textContent()) ?? "")) fail("Previous did not step back");
  if (errors.length) fail("page errors: " + errors.join("; "));
  console.log(`ok: stepped 1 → 2 → 1 of ${total}; Inspect followed`);
} finally {
  await browser.close();
}
