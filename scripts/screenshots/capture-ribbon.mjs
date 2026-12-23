// Captures the ribbon with one section's list open, for doc/guide/ribbon.md.
//
// Run after `npm run compile && npm run build:tests`:
//   HARNESS_RIBBON=1 HARNESS_OUT=out/ribbon-harness node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/capture-ribbon.mjs
//
// Output: images/ribbon.png (2720×1520 = 1360×760 @2x, dark theme).
import * as path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1360, height: 760 }, deviceScaleFactor: 2 });
await page.goto(`file://${path.join(ROOT, "out", "ribbon-harness", "index.html")}`);
await page.waitForSelector("#ribbon .ribbon-btn", { state: "visible" });
await page.waitForTimeout(4000);
await page.click('#ribbon .ribbon-section[data-section="view/Display"]');
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(ROOT, "images", "ribbon.png") });
await browser.close();
console.log("Wrote images/ribbon.png");
