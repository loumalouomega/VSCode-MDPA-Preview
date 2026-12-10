// Harness check for the initial-field form (roadmap item 58): an initial value
// takes a field source through a small form (file/field/match land in the case
// state as a {"fieldSource": {...}} marker, Constant… leaves the mode).
// Run (after `npm run compile` + `node scripts/screenshots/build-harness.mjs`):
//   CHROMIUM_PATH=... NODE_PATH=... node scripts/screenshots/check-initial-field.mjs
// Written but not run in this environment (no Playwright here).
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
try {
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector('#pt-assignments .pt-assign[data-condition-id="initialVelocity"]', { timeout: 30000 });
  await page.waitForTimeout(400);

  const row = page.locator('#pt-assignments .pt-assign[data-condition-id="initialVelocity"]');
  const fromBtn = row.locator('button:has-text("From field…")');
  if ((await fromBtn.count()) !== 1) fail(`expected 1 From field… button, got ${await fromBtn.count()}`);
  await fromBtn.click();
  await page.waitForTimeout(400);
  const form = row.locator(".pt-field-source");
  if ((await form.count()) !== 1) fail("no field-source form on the initial row");
  const inputs = form.locator('input[type="text"]');
  if ((await inputs.count()) < 2) fail("the field-source form does not ask for file and field");
  await inputs.nth(0).fill("prev.vtu");
  await inputs.nth(1).fill("VELOCITY");
  await page.waitForTimeout(700);
  let st = await last();
  const v = st?.assignments?.find((a) => a.conditionId === "initialVelocity")?.values?.value;
  if (!v || v.fieldSource?.file !== "prev.vtu" || v.fieldSource?.field !== "VELOCITY") {
    fail("field-source marker not posted: " + JSON.stringify(v));
  }
  await row.locator('button:has-text("Constant…")').click();
  await page.waitForTimeout(400);
  st = await last();
  const v2 = st?.assignments?.find((a) => a.conditionId === "initialVelocity")?.values?.value;
  if (!Array.isArray(v2)) fail("Constant… did not restore a vector: " + JSON.stringify(v2));

  if (errors.length > 0) fail("page errors: " + errors.join("; "));
  console.log("check-initial-field: ok");
} finally {
  await browser.close();
}
