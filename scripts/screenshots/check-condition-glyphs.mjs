// Chromium check for roadmap item 100: the structural case's Conditions card
// "Show conditions on model" toggle draws non-pickable support/load glyphs on
// the real preview and removes them again, without posting a case-state or
// edit operation; the per-condition Preview button opens the Field panel on a
// derived contour field showing the values the condition will write.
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
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "condition-glyphs-"));
const harnessDir = fs.mkdtempSync(path.join(root, "out", "condition-glyph-harness-"));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/home/vicente/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome",
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
let page;
try {
  execFileSync(process.execPath, ["scripts/screenshots/build-harness.mjs"], {
    cwd: root,
    env: { ...process.env, HARNESS_SCENE: "problemtype", HARNESS_OUT: harnessDir },
    stdio: "ignore",
  });
  page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`file://${path.join(harnessDir, "index.html")}`);
  await page.waitForSelector("#app", { state: "visible" });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0);
  await page.waitForSelector("#pt-select", { timeout: 30000 });
  await page.selectOption("#pt-select", "structural");
  await page.waitForTimeout(700);
  const sent = (type) => page.evaluate((t) => (window.SENT_MESSAGES ?? []).filter((m) => m.type === t), type);
  assert.equal(await page.locator("#pt-glyphs-toggle").count(), 1, "Conditions card offers the glyphs toggle");
  assert.equal(await page.locator("#pt-glyphs-toggle").isChecked(), false);
  // Glyphs follow their SubModelPart layer's visibility: show the three
  // assigned parts before comparing the rendered model.
  await page.evaluate(() => {
    for (const row of document.querySelectorAll("#outline .outline-row")) {
      const label = row.textContent ?? "";
      if (!/^(Parts_Parts_Auto1|DISPLACEMENT_Displacement_Auto1|CONTACT_Contact_Auto1)/.test(label.trim())) continue;
      const box = row.querySelector("input[type=checkbox]");
      if (box && !box.checked) box.click();
    }
  });
  await page.waitForTimeout(700);

  const renderShot = async () => {
    const box = await (await page.$("#render-root")).boundingBox();
    return page.screenshot({ clip: { x: box.x + 10, y: box.y + 70, width: box.width - 20, height: box.height - 190 } });
  };
  const compare = (first, second) => page.evaluate(async ({ a, b }) => {
    const load = async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height);
    };
    const left = await load(a), right = await load(b);
    if (left.width !== right.width || left.height !== right.height) return { sizeMismatch: true };
    let max = 0, changed = 0;
    for (let i = 0; i < left.data.length; i += 4) {
      const d = Math.max(Math.abs(left.data[i] - right.data[i]), Math.abs(left.data[i + 1] - right.data[i + 1]), Math.abs(left.data[i + 2] - right.data[i + 2]));
      if (d > max) max = d;
      if (d > 8) changed++;
    }
    return { sizeMismatch: false, max, changedFraction: changed / (left.width * left.height) };
  }, { a: "data:image/png;base64," + first.toString("base64"), b: "data:image/png;base64," + second.toString("base64") });

  const baseline = await renderShot();
  const ptBefore = (await sent("ptState")).length;
  const applyBefore = (await sent("applyOp")).length;
  await page.locator("#pt-glyphs-toggle").evaluate((el) => el.click());
  await page.waitForTimeout(900);
  const withGlyphs = await renderShot();
  const onDiff = await compare(baseline, withGlyphs);
  assert.equal(onDiff.sizeMismatch, false);
  assert.ok((onDiff.changedFraction ?? 0) > 0.0005, `condition glyphs must appear on the model: ${JSON.stringify(onDiff)}`);
  assert.equal((await sent("ptState")).length, ptBefore, "toggling glyphs must not change the case file");
  assert.equal((await sent("applyOp")).length, applyBefore, "toggling glyphs must not post an edit op");
  await page.locator("#pt-glyphs-toggle").evaluate((el) => el.click());
  await page.waitForTimeout(900);
  const offShot = await renderShot();
  const offDiff = await compare(baseline, offShot);
  assert.equal(offDiff.sizeMismatch, false);
  assert.ok((offDiff.max ?? 255) <= 8 && (offDiff.changedFraction ?? 1) <= 0.002, `turning glyphs off restores the model: ${JSON.stringify(offDiff)}`);

  // Preview the self-weight condition: derived field in the Field panel, no edit.
  const preview = page.locator('#pt-assignments .pt-assign[data-condition-id="selfWeight"] button', { hasText: "Preview" });
  assert.equal(await preview.count(), 1, "self-weight assignment has a Preview button");
  await preview.click();
  await page.waitForSelector("#field-panel", { state: "visible" });
  await page.waitForTimeout(500);
  const previewState = await page.evaluate(() => {
    const select = document.querySelector("#field-panel select.field-select");
    const option = [...select.options].find((o) => o.value === select.value);
    return { value: select.value, text: option?.textContent ?? "", panel: document.getElementById("field-panel")?.textContent ?? "" };
  });
  assert.match(previewState.value, /:VOLUME_ACCELERATION_preview$/);
  assert.match(previewState.text, /derived/);
  assert.match(previewState.panel, /Previewed condition values at the case end time: display-only, never saved or exported\./);
  assert.equal((await sent("applyOp")).length, applyBefore, "condition preview must not post an edit op");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ glyphsOnChanged: onDiff.changedFraction, glyphsOffRestored: offDiff.max, caseStateUntouched: true, applyOpPosted: false, previewField: previewState.value, previewDerived: /derived/.test(previewState.text), pageErrors: errors }, null, 2));
} catch (error) {
  if (page) console.error("condition-glyphs failure:", error?.message ?? error, "panel:", await page.locator("#field-panel").innerText().catch(() => "?"));
  throw error;
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(harnessDir, { recursive: true, force: true });
}
