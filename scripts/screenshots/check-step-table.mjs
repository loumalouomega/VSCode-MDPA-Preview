// Chromium check for roadmap item 103 (Rayleigh damping + time-step table):
// the dynamic group gains a Compute α, β helper that fills the Rayleigh
// fields from two frequencies and a ratio (and refuses bad input by name),
// and the time-step row takes a table through the same pairs grid, which
// posts the marker into the case state. The math and the refusal rules are
// pinned numerically in rayleighHelper.test.ts and stepTable.test.ts
// (including generateCase writing the matrix and refusing a bad row); this
// check pins the sidebar half.
//
// Run (after `npm run compile` + `node scripts/screenshots/build-harness.mjs`):
//   NODE_PATH=<dir with playwright-core> CHROMIUM_PATH=... node scripts/screenshots/check-step-table.mjs
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const browser = await (async () => {
  const { chromium } = require("playwright-core");
  return chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
  });
})();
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
  await page.selectOption("#pt-select", "structural");
  await page.waitForTimeout(500);
  // Dynamic analysis shows the damping group and the helper.
  await page.evaluate(() => {
    const sel = [...document.querySelectorAll("#pt-forms select")].find((s) =>
      [...s.options].some((o) => o.value === "dynamic")
    );
    sel.value = "dynamic";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(500);
  const helper = await page.evaluate(() => !!document.querySelector(".pt-rayleigh-helper"));
  if (!helper) fail("no Rayleigh helper on the dynamic group");

  // A bad helper input refuses by name and writes nothing.
  await page.evaluate(() => {
    const inputs = [...document.querySelectorAll(".pt-rayleigh-helper input")];
    inputs[0].value = "10";
    inputs[0].dispatchEvent(new Event("input", { bubbles: true }));
    inputs[1].value = "10";
    inputs[1].dispatchEvent(new Event("input", { bubbles: true }));
    inputs[2].value = "0.05";
    inputs[2].dispatchEvent(new Event("input", { bubbles: true }));
    [...document.querySelectorAll(".pt-rayleigh-helper button")].find((b) => b.textContent.includes("Compute"))?.click();
  });
  await page.waitForTimeout(400);
  const refusal = await page.evaluate(() => document.querySelector(".pt-rayleigh-helper")?.textContent ?? "");
  if (!/must differ|differ/.test(refusal)) fail("equal frequencies not refused: " + refusal.slice(0, 200));
  console.log("ok: the helper refuses equal frequencies by name");

  // Good inputs fill Rayleigh α and β.
  await page.evaluate(() => {
    const inputs = [...document.querySelectorAll(".pt-rayleigh-helper input")];
    inputs[0].value = "12";
    inputs[0].dispatchEvent(new Event("input", { bubbles: true }));
    inputs[1].value = "38";
    inputs[1].dispatchEvent(new Event("input", { bubbles: true }));
    [...document.querySelectorAll(".pt-rayleigh-helper button")].find((b) => b.textContent.includes("Compute"))?.click();
  });
  await page.waitForTimeout(700);
  const filled = await page.evaluate(() => ({
    alpha: document.querySelector('[data-field="rayleighAlpha"] input')?.value,
    beta: document.querySelector('[data-field="rayleighBeta"] input')?.value,
    note: document.querySelector(".pt-rayleigh-helper")?.textContent ?? "",
  }));
  const w1 = 2 * Math.PI * 12;
  const w2 = 2 * Math.PI * 38;
  const alpha = (2 * 0.05 * w1 * w2) / (w1 + w2);
  const beta = (2 * 0.05) / (w1 + w2);
  if (Math.abs(Number(filled.alpha) - alpha) > 1e-9 || Math.abs(Number(filled.beta) - beta) > 1e-15) {
    fail(`helper did not fill the fields: ${JSON.stringify(filled)}`);
  }
  if (!/exact at 12 and 38/.test(filled.note)) fail("helper sentence missing: " + filled.note.slice(0, 200));
  console.log("ok: Compute α, β fills the Rayleigh fields with the exact pair");

  // The time-step row takes a table through the pairs grid.
  await page.evaluate(() => {
    [...document.querySelectorAll('[data-field="timeStepTable"] button')].find((b) => b.textContent.includes("Table"))?.click();
  });
  await page.waitForTimeout(400);
  if ((await page.locator('[data-field="timeStepTable"] .pt-table-grid').count()) !== 1) fail("no pairs grid on the time-step table");
  await page.evaluate(() => {
    const cells = () => [...document.querySelectorAll('[data-field="timeStepTable"] .pt-table-row input')];
    cells()[0].value = "0";
    cells()[0].dispatchEvent(new Event("input", { bubbles: true }));
    cells()[1].value = "0.1";
    cells()[1].dispatchEvent(new Event("input", { bubbles: true }));
    [...document.querySelectorAll('[data-field="timeStepTable"] button')].find((b) => b.textContent.includes("Add row"))?.click();
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const cells = [...document.querySelectorAll('[data-field="timeStepTable"] .pt-table-row input')];
    cells[2].value = "1";
    cells[2].dispatchEvent(new Event("input", { bubbles: true }));
    cells[3].value = "0.01";
    cells[3].dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(700);
  const st = await last();
  if (st?.values?.problem?.timeStepTable?.table !== "0,0.1; 1,0.01") {
    fail("table marker not posted: " + JSON.stringify(st?.values?.problem?.timeStepTable));
  }
  console.log("ok: the grid posts the time-step table marker");

  if (errors.length) fail("page errors: " + errors.join("; "));
  console.log("check-step-table: ok");
} finally {
  await browser.close();
}
