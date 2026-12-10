// Harness check for the Stages card (roadmap item 57): absent for potentialFlow; ticking it posts
// two stages; a stage's solver choices come from the problemtype's own fields (structural
// static/dynamic, fluid strategy); add, remove and untick round-trip.
// Run (after `npm run compile` + `node scripts/screenshots/build-harness.mjs`):
//   CHROMIUM_PATH=... node scripts/screenshots/check-multistage-card.mjs
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const fail = (m) => {
  throw new Error(m);
};
const last = async () => (await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "ptState").pop()))?.state;
const values = (selector) => page.$$eval(`${selector} option`, (o) => o.map((x) => x.value));
const enable = "#pt-stages .pt-field input[type=checkbox]";
try {
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#pt-select", { timeout: 30000 });
  await page.selectOption("#pt-select", "potentialFlow");
  await page.waitForTimeout(400);
  if ((await page.$("#pt-stages .edit-form-title")) !== null) fail("Stages card shown for an unsupported problemtype");

  await page.selectOption("#pt-select", "structural");
  await page.waitForTimeout(400);
  await page.click("#pt-stages .edit-form-title");
  await page.locator(enable).first().click();
  await page.waitForTimeout(700);
  let st = await last();
  if (st?.stages?.length !== 2) fail("two stages not posted: " + JSON.stringify(st?.stages));
  const solver = await values('[data-field="pt-stage-solverType-1"] select');
  if (JSON.stringify(solver) !== JSON.stringify(["", "static", "dynamic"])) fail("structural solver options: " + solver);
  await page.selectOption('[data-field="pt-stage-solverType-1"] select', "dynamic");
  await page.waitForTimeout(700);
  st = await last();
  if (st?.stages?.[1]?.solverType !== "dynamic") fail("solver not posted: " + JSON.stringify(st?.stages));

  await page.click("#pt-stages-add");
  await page.waitForTimeout(700);
  st = await last();
  if (st?.stages?.length !== 3) fail("add stage did not post three");
  await page.click('.pt-entry[data-stage="2"] .pt-assign-del');
  await page.waitForTimeout(700);
  st = await last();
  if (st?.stages?.length !== 2) fail("remove stage did not post two");
  await page.locator(enable).first().click();
  await page.waitForTimeout(700);
  st = await last();
  if (st?.stages) fail("unticking left stages set");

  await page.selectOption("#pt-select", "fluid");
  await page.waitForTimeout(400);
  if (!(await page.isVisible(enable))) await page.click("#pt-stages .edit-form-title");
  await page.locator(enable).first().click();
  await page.waitForTimeout(700);
  const strategy = await values('[data-field="pt-stage-solverType-0"] select');
  if (JSON.stringify(strategy) !== JSON.stringify(["", "monolithic", "fractional_step", "stokes"])) fail("fluid solver options: " + strategy);
  if (errors.length) fail("page errors: " + errors.join("; "));
  console.log("ok: Stages card toggles, offers each problemtype's solver choices and adds/removes stages");
} finally {
  await browser.close();
}
