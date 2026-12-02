// Harness check for the Mode animation panel (roadmap item 48):
// - Opens #mode-panel via the `modeAnimation` command
// - Toggles "Show as mode shape", sweeps phase (0 -> pi/2 -> pi), checks readout & no op/save posted
// - Derives a complex-pair view (`P_REAL`/`P_IMAG` -> `P[amplitude]`) and verifies it appears in the Field panel
// Run (after `npm run compile` + `node scripts/screenshots/build-harness.mjs`):
//   NODE_PATH=/tmp/pw/node_modules CHROMIUM_PATH=/usr/bin/google-chrome node scripts/screenshots/check-mode-animation.mjs
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/google-chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
const fail = (m) => { throw new Error(m); };
const sent = () => page.evaluate(() => window.SENT_MESSAGES ?? []);

try {
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, { timeout: 30000 });
  await page.waitForTimeout(500);

  // Inject a synthetic model with a nodal vector field and a complex scalar pair.
  await page.evaluate(() => {
    const model = {
      nodeCount: 3,
      nodeIds: new Int32Array([1, 2, 3]),
      coords: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      bounds: { min: [0, 0, 0], max: [1, 1, 0] },
      blocks: [{ kind: "Elements", name: "Triangle2D3N", vtkCellType: 5, stride: 3, count: 1, entityIds: new Int32Array([1]), connectivity: new Int32Array([1, 2, 3]), propertyIds: new Int32Array([1]) }],
      subModelParts: [],
      properties: [],
      fields: [
        { kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: new Int32Array([1, 2, 3]), values: new Float64Array([0, 0, 0, 0, 0.1, 0, 0, 0, 0.2]) },
        { kind: "Nodal", variable: "P_REAL", components: 1, ids: new Int32Array([1, 2, 3]), values: new Float64Array([1, 0, -1]) },
        { kind: "Nodal", variable: "P_IMAG", components: 1, ids: new Int32Array([1, 2, 3]), values: new Float64Array([0, 1, 0]) },
      ],
      diagnostics: [],
    };
    window.postMessage({ type: "vtkFrame", model, stepLabel: "Mode 1 f=12.5 Hz", frameIndex: 0, totalFrames: 1 }, "*");
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.SENT_MESSAGES = []; });

  // Open Mode animation panel via command line.
  await page.fill("#cmd-input", "modeAnimation");
  await page.press("#cmd-input", "Enter");
  await page.waitForSelector("#mode-panel", { state: "visible", timeout: 5000 });

  const panelText = await page.$eval("#mode-panel", (el) => el.textContent ?? "");
  if (!/12\.5 Hz/.test(panelText)) fail("Frequency label missing: " + panelText);
  if (!/P \(P_REAL \+ i·P_IMAG\)/.test(panelText)) fail("Complex pair missing: " + panelText);
  if (!/_REAL\/_IMAG/.test(panelText)) fail("Complex name rules missing: " + panelText);

  // Turn on mode shape and sweep phase via command.
  await page.click("#mode-on");
  await page.fill("#cmd-input", "mode on phase=1.5707963 frames=12");
  await page.press("#cmd-input", "Enter");
  await page.waitForTimeout(200);
  const readout = await page.$eval("#mode-phase-readout", (el) => el.textContent ?? "");
  if (readout !== "90°") fail("Expected phase readout 90°, got " + readout);

  // Select complex derived view `amplitude`.
  await page.selectOption("#mode-view", "amplitude");
  await page.waitForSelector("#field-panel", { state: "visible", timeout: 5000 });
  const fieldText = await page.$eval("#field-panel", (el) => el.textContent ?? "");
  if (!/P\[amplitude\]/.test(fieldText)) fail("Derived complex field missing in Field panel: " + fieldText);

  // Verify no edit/save/export messages were posted.
  const bad = (await sent()).filter((x) => /^(applyOp|applyBatch|menuSave|menuExport)/.test(x.type));
  if (bad.length) fail("Posted edit/save message: " + JSON.stringify(bad));

  console.log("ok: mode animation panel sweeps phase, shows frequency, derives complex views, and never edits/saves");
  if (pageErrors.length) fail("page errors: " + pageErrors.join("; "));
} finally {
  await browser.close();
}
