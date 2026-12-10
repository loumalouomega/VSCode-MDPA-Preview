// Harness check for the Contact card (roadmap item 55): absent for potentialFlow, present for
// structural; ticking it posts one tie pair, editing the sides and formulation posts them, adding a
// second pair and removing it round-trip; the Output card offers the contact result variables.
// Run (after `npm run compile` + `node scripts/screenshots/build-harness.mjs`):
//   CHROMIUM_PATH=... node scripts/screenshots/check-contact-card.mjs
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
  await page.waitForSelector("#pt-select", { timeout: 30000 });
  await page.selectOption("#pt-select", "potentialFlow");
  await page.waitForTimeout(400);
  if ((await page.$("#pt-contact .pt-card")) !== null) fail("Contact card shown for an unsupported problemtype");
  await page.selectOption("#pt-select", "structural");
  await page.waitForTimeout(400);
  await page.click("#pt-contact .edit-form-title");
  await page.click("#pt-contact .pt-field input[type=checkbox]");
  await page.waitForTimeout(700);
  let st = await last();
  if (!Array.isArray(st?.contact?.pairs) || st.contact.pairs.length !== 1) fail("contact not posted: " + JSON.stringify(st?.contact));
  if (st.contact.pairs[0].formulation !== "tie") fail("default formulation is not tie: " + JSON.stringify(st.contact.pairs[0]));

  // Switch the formulation to penalty; the friction field appears.
  await page.selectOption("#pt-contact-formulation-0", "penalty");
  await page.waitForTimeout(400);
  st = await last();
  if (st?.contact?.pairs?.[0]?.formulation !== "penalty") fail("formulation not posted");
  await page.fill("#pt-contact-friction-0", "0.4");
  await page.locator("#pt-contact-friction-0").dispatchEvent("change");
  await page.waitForTimeout(700);
  st = await last();
  if (st?.contact?.pairs?.[0]?.frictionCoefficient !== 0.4) fail("friction coefficient not posted: " + JSON.stringify(st?.contact?.pairs?.[0]));

  // Add a second pair and remove the first again.
  await page.click("#pt-contact-add");
  await page.waitForTimeout(400);
  st = await last();
  if (st?.contact?.pairs?.length !== 2) fail("add pair did not post two: " + JSON.stringify(st?.contact));
  await page.click('.pt-entry[data-contact-pair="0"] .pt-assign-del');
  await page.waitForTimeout(400);
  st = await last();
  if (st?.contact?.pairs?.length !== 1) fail("remove pair did not post one: " + JSON.stringify(st?.contact));
  await page.click("#pt-contact .pt-field input[type=checkbox]");
  await page.waitForTimeout(700);
  st = await last();
  if (st?.contact) fail("unticking left contact set");

  // The Output card offers the contact result variables once pairs exist.
  await page.click("#pt-contact .pt-field input[type=checkbox]");
  await page.waitForTimeout(400);
  await page.click("#pt-output .edit-form-title");
  await page.waitForTimeout(200);
  const chip = await page.$("#pt-output .pt-contact-results button.pt-chip");
  if (!chip) fail("no contact-result chips on the Output card while a pair exists");
  await chip.click();
  await page.waitForTimeout(700);
  st = await last();
  if (!st?.output?.nodalVariables?.includes("AUGMENTED_NORMAL_CONTACT_PRESSURE")) fail("chip did not add the contact variable: " + JSON.stringify(st?.output?.nodalVariables));
  if (errors.length) fail("page errors: " + errors.join("; "));
  console.log("ok: Contact card toggles, edits, adds/removes pairs and feeds the Output card");
} finally {
  await browser.close();
}
