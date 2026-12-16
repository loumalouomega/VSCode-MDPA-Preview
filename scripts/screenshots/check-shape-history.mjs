// Harness check for the shape-history panel (roadmap item 83): the part form scans a
// SubModelPart's outline over a run, and the isovalue form contours one nodal field level
// at several frames the same way. A simulated `shapeHistorySeriesResult` fills the overlays,
// legend and skipped-frame note for each form; CSV export posts without editing or saving.
// Run (after `npm run compile` + `npm run build:tests`):
//   HARNESS_MESH=src/test/fixtures/mdpa/shape_history.mdpa node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core> CHROMIUM_PATH=<chromium> node scripts/screenshots/check-shape-history.mjs
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const fail = (m) => { throw new Error(m); };
const sent = () => page.evaluate(() => window.SENT_MESSAGES ?? []);

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
try {
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { window.SENT_MESSAGES = []; });

  // Open the panel by command; the part form is the default.
  await page.fill("#cmd-input", "shapeHistory");
  await page.press("#cmd-input", "Enter");
  await page.waitForSelector("#shape-history-panel", { state: "visible", timeout: 5000 });
  const segs = await page.$$eval("#shape-history-panel .ui-seg", (b) => b.map((x) => x.textContent?.trim()));
  if (!segs.includes("Part") || !segs.includes("Isovalue")) fail(`mode picker missing: ${segs.join("|")}`);

  // Part form: Draw posts the scan with the part; a simulated result draws the legend.
  await page.click("#shape-history-panel .meshsize-actions button:first-child");
  let m = (await sent()).find((x) => x.type === "shapeHistorySeries");
  if (!m || m.mode !== "part" || m.part !== "Parts") fail(`part scan not posted as expected: ${JSON.stringify(m)}`);
  await page.evaluate(() => {
    const seg = (x0, y0, x1, y1) => [x0, y0, 0, x1, y1, 0];
    window.postMessage({
      type: "shapeHistorySeriesResult",
      series: {
        part: "Parts",
        scale: 1,
        frames: [
          { label: "0", frameIndex: 0, time: 0, lines: new Float32Array(seg(0, 0, 2, 0)), segments: 1 },
          { label: "1", frameIndex: 1, time: 1, lines: new Float32Array(seg(0, 0, 2.5, 0)), segments: 1 },
        ],
        skipped: [{ label: "2", frameIndex: 2, reason: 'SubModelPart "Parts" is not in this frame' }],
        cancelled: false,
        totalSegments: 2,
        truncated: false,
      },
    }, "*");
  });
  await page.waitForSelector("#shape-history-panel table tr:nth-child(3)", { timeout: 5000 });
  let text = await page.$eval("#shape-history-panel", (el) => el.textContent ?? "");
  if (!/2 frame\(s\) · Parts/.test(text)) fail(`part summary missing: ${text.slice(0, 300)}`);
  if (!/frame\(s\) skipped/.test(text) || !/not in this frame/.test(text)) fail(`part skipped note missing: ${text.slice(0, 300)}`);

  // Isovalue form: switch mode, the field select offers TEMPERATURE, Draw posts the iso scan.
  await page.click('#shape-history-panel .ui-seg:nth-child(2)');
  await page.waitForSelector('#shape-history-panel select.field-select', { timeout: 5000 });
  const fieldOptions = await page.$$eval('#shape-history-panel select.field-select option', (o) => o.map((x) => x.value));
  if (!fieldOptions.includes("TEMPERATURE")) fail(`TEMPERATURE not offered: ${fieldOptions.join("|")}`);
  await page.fill('#shape-history-panel input[aria-label="Isovalue"]', "20");
  await page.evaluate(() => { window.SENT_MESSAGES = []; });
  await page.click("#shape-history-panel .meshsize-actions button:first-child");
  m = (await sent()).find((x) => x.type === "shapeHistorySeries");
  if (!m || m.mode !== "isovalue" || m.field !== "TEMPERATURE" || m.isoValue !== 20) fail(`iso scan not posted as expected: ${JSON.stringify(m)}`);
  await page.evaluate(() => {
    window.postMessage({
      type: "shapeHistorySeriesResult",
      series: {
        iso: { field: "TEMPERATURE", value: 20 },
        scale: 1,
        frames: [
          { label: "0", frameIndex: 0, time: 0, lines: new Float32Array([1, 0, 0, 1, 2, 0]), segments: 1 },
          { label: "1", frameIndex: 1, time: 1, lines: new Float32Array([1, 0, 0, 1, 2, 0]), segments: 1 },
        ],
        skipped: [{ label: "2", frameIndex: 2, reason: '"TEMPERATURE" never reaches 20 in this frame (range 0..15).' }],
        cancelled: false,
        totalSegments: 2,
        truncated: false,
      },
    }, "*");
  });
  await page.waitForSelector("#shape-history-panel table tr:nth-child(3)", { timeout: 5000 });
  text = await page.$eval("#shape-history-panel", (el) => el.textContent ?? "");
  if (!/TEMPERATURE = 20/.test(text)) fail(`iso summary missing: ${text.slice(0, 300)}`);
  if (!/never reaches 20/.test(text)) fail(`iso skipped note missing: ${text.slice(0, 300)}`);

  // CSV export posts the analysis CSV and nothing that edits or saves.
  await page.evaluate(() => { window.SENT_MESSAGES = []; });
  await page.click("#shape-history-panel .meshsize-actions button:nth-child(2)");
  await page.waitForTimeout(300);
  m = (await sent()).find((x) => x.type === "menuExportAnalysis");
  if (!m || !/mode,isovalue,field,TEMPERATURE/.test(String(m.csv))) fail(`CSV export not posted: ${JSON.stringify(m)?.slice(0, 200)}`);
  const bad = (await sent()).filter((x) => /^(applyOp|applyBatch|menuSave|menuExport(?!Analysis))/.test(x.type));
  if (bad.length) fail("posted an edit/save message: " + JSON.stringify(bad));
  console.log("ok: shape history part + isovalue forms draw, skip by name and export CSV without editing");
  if (pageErrors.length) fail("page errors: " + pageErrors.join("; "));
} finally {
  await browser.close();
}
