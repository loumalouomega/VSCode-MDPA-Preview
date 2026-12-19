// Chromium check for roadmap item 97: the Field panel's Coord frame picker
// applies a display-only Cartesian/cylindrical transform to vector and tensor
// fields, refuses a collinear frame by name, requires an explicit tensor layout,
// exposes the derived-field note and Clear action, and never posts an edit op.
// Run after `npm run compile`.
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
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coord-frame-"));
const harnessDir = fs.mkdtempSync(path.join(root, "out", "coord-frame-harness-"));
const meshPath = path.join(dir, "cylinder.mdpa");
fs.writeFileSync(meshPath, `Begin Nodes
1 1.5 0 0
2 0 1.5 0
3 -1.5 0 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
End Elements
Begin NodalData DISPLACEMENT
1 0 [3] (1,0,0)
2 0 [3] (0,1,0)
3 0 [3] (-1,0,0)
End NodalData
Begin NodalData STRESS
1 0 [9] (1,0,0,0,2,0,0,0,3)
2 0 [9] (1,0,0,0,2,0,0,0,3)
3 0 [9] (1,0,0,0,2,0,0,0,3)
End NodalData
`);

let browser, page;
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
  page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`file://${path.join(harnessDir, "index.html")}`);
  await page.waitForSelector("#app", { state: "visible" });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0);
  await page.waitForTimeout(500);
  await page.click('#toolbar button[data-action="field"]');
  await page.waitForSelector("#field-panel", { state: "visible" });
  const panel = page.locator("#field-panel");
  const variableSelect = panel.locator("select.field-select").first();
  const text = () => panel.innerText();
  const frameType = async (value) => {
    await page.evaluate((next) => {
      const row = [...document.querySelectorAll("#field-panel .field-row")].find((r) => r.querySelector(".field-label")?.textContent.trim() === "Coord frame");
      const select = row?.querySelector("select");
      select.value = next;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
    await page.waitForTimeout(100);
  };
  const setFrameInput = async (label, value) => {
    await page.evaluate(({ label, value }) => {
      const row = [...document.querySelectorAll("#field-panel .field-row")].find((r) => r.querySelector(".field-label")?.textContent.trim() === label);
      const input = row?.querySelector("input");
      input.value = value;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, { label, value });
    await page.waitForTimeout(100);
  };
  const clickButton = async (label) => {
    const clicked = await page.evaluate((text) => {
      const button = [...document.querySelectorAll("#field-panel button")].find((b) => b.textContent.trim() === text);
      button?.click();
      return !!button;
    }, label);
    assert.equal(clicked, true, `missing field-panel button ${label}`);
    await page.waitForTimeout(200);
  };
  const apply = async () => {
    const before = await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "applyOp").length);
    await clickButton("Apply frame");
    const after = await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "applyOp").length);
    assert.equal(after, before, "the display-only frame transform must not post applyOp");
  };
  const options = () => variableSelect.locator("option").evaluateAll((opts) => opts.map((o) => ({ value: o.value, text: o.textContent })));
  const selected = () => variableSelect.inputValue();

  // Vector field: cartesian frame with a 90-degree basis; derived note and Clear.
  await variableSelect.selectOption("Nodal:DISPLACEMENT");
  await page.waitForTimeout(150);
  assert.match(await text(), /Coord frame/);
  await frameType("cartesian");
  await setFrameInput("X axis", "0,1,0");
  await setFrameInput("Y axis", "-1,0,0");
  await apply();
  assert.equal(await selected(), "Nodal:DISPLACEMENT_cartesian");
  assert.match(await text(), /Transformed field shown as derived \(display-only, never saved or exported\)\./);
  assert.match(await text(), /Clear/);
  const derivedOptions = await options();
  assert.ok(derivedOptions.some((o) => o.value === "Nodal:DISPLACEMENT_cartesian" && /derived/.test(o.text)), JSON.stringify(derivedOptions));
  // A collinear cartesian basis is refused by name and leaves the derived field selected.
  await setFrameInput("X axis", "1,0,0");
  await setFrameInput("Y axis", "2,0,0");
  await clickButton("Apply frame");
  assert.match(await text(), /collinear/);
  // Fix the basis and Clear restores the source field and removes the derived option.
  await setFrameInput("X axis", "0,1,0");
  await setFrameInput("Y axis", "-1,0,0");
  await apply();
  await clickButton("Clear");
  assert.equal(await selected(), "Nodal:DISPLACEMENT");
  assert.doesNotMatch(await text(), /Transformed field shown as derived/);
  assert.ok(!(await options()).some((o) => o.value === "Nodal:DISPLACEMENT_cartesian"), "Clear must remove the derived field");

  // Tensor field: layout is required and named, then full3x3 cylindrical succeeds.
  await variableSelect.selectOption("Nodal:STRESS");
  await page.waitForTimeout(150);
  await frameType("cylindrical");
  await clickButton("Apply frame");
  assert.match(await text(), /needs an explicit tensor layout/);
  assert.equal(await selected(), "Nodal:STRESS");
  await setFrameInput("Layout", "full3x3");
  await apply();
  assert.equal(await selected(), "Nodal:STRESS_cylindrical");
  assert.match(await text(), /Transformed field shown as derived/);
  assert.match(await text(), /Clear/);
  await clickButton("Clear");
  assert.equal(await selected(), "Nodal:STRESS");
  assert.ok(!(await options()).some((o) => o.value === "Nodal:STRESS_cylindrical"));

  // Toggling back to Global (off) removes the apply/clear controls and keeps the source field.
  await frameType("off");
  const applyButtons = await panel.getByRole("button", { name: "Apply frame", exact: true }).count();
  assert.equal(applyButtons, 0);
  assert.equal(await selected(), "Nodal:STRESS");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ vectorDerived: "DISPLACEMENT_cartesian", collinearRefusedByName: true, tensorLayoutRequired: true, tensorDerived: "STRESS_cylindrical", clearRestoredSource: true, applyOpPosted: false, pageErrors: errors }, null, 2));
} catch (error) {
  if (page) console.error("coord-frame failure:", error?.message ?? error, "panel:", await page.locator("#field-panel").innerText().catch(() => "?"));
  throw error;
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(harnessDir, { recursive: true, force: true });
}
