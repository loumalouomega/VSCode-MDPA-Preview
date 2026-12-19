// Chromium check for the early/streamed LOD preview protocol (roadmap item 2).
//
// Drives the real built webview bundle through the screenshot harness:
//   1. meshSummary (.mdpa) offers "Stream surface preview"; clicking it posts
//      meshSummaryPreview; a streamed lodPreview draws without loading a model
//      and hides the loading overlay while keeping the summary card.
//   2. While a full parse streams, progress shows the blocking overlay; a
//      non-streamed lodPreview keeps the canvas visible behind a compact
//      progress card, later progress does not cover it again, and error/model
//      clears the temporary surface.
//
// Run after `npm run compile && npm run build:tests`:
//   node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core>/node_modules node scripts/screenshots/check-lod-preview.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const harness = path.join(root, "out", "screenshot-harness", "index.html");
assert.ok(fs.existsSync(harness), "build the screenshot harness first: node scripts/screenshots/build-harness.mjs");

function chromiumOf() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = path.join(process.env.HOME ?? "~", ".cache", "ms-playwright");
  for (const dir of fs.existsSync(base) ? fs.readdirSync(base).filter((d) => d.startsWith("chromium-")).sort().reverse() : []) {
    for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
      const candidate = path.join(base, dir, rel);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

const browser = await chromium.launch({
  executablePath: chromiumOf(),
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(30000);
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));
const failures = [];
const check = (name, pass, detail = {}) => {
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${Object.keys(detail).length ? " " + JSON.stringify(detail) : ""}`);
  if (!pass) failures.push(name);
};

const preview = {
  type: "lodPreview",
  points: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
  triangles: [0, 1, 2, 0, 1, 3],
  sourceFaces: 10,
  keptFaces: 2,
  skin: true,
};

async function loadPage() {
  await page.goto(`file://${harness}`);
  await page.waitForSelector("#app", { timeout: 30000 });
  await page.waitForFunction(() => (window.__mdpaFramesDrawn ?? 0) > 0, undefined, { timeout: 30000 });
  await page.waitForTimeout(500);
}

const state = () =>
  page.evaluate(() => {
    const loading = document.getElementById("loading");
    const app = document.getElementById("app");
    return {
      dataset: document.body.dataset.lodPreview ?? null,
      loadingDisplay: loading ? getComputedStyle(loading).display : null,
      loadingClass: loading ? loading.className : null,
      appDisplay: app ? getComputedStyle(app).display : null,
      message: document.getElementById("message")?.textContent ?? "",
      frames: window.__mdpaFramesDrawn ?? 0,
      summaryHidden: document.getElementById("summary-overlay")?.hidden ?? null,
      previewButton: document.getElementById("summary-preview-surface")?.textContent ?? null,
      sent: (window.SENT_MESSAGES ?? []).map((m) => m.type),
    };
  });

try {
  // ---- Streamed summary preview -----------------------------------------
  await loadPage();
  const summary = {
    path: "/tmp/big.mdpa",
    fileName: "big.mdpa",
    ext: ".mdpa",
    fileSize: 900 * 1024 * 1024,
    bytesRead: 900 * 1024 * 1024,
    cost: "scan",
    method: "MDPA block scan",
    exact: true,
    nodeCount: 10_218_313,
    cellCount: 10_077_696,
    blocks: [{ type: "Element3D8N", count: 10_077_696, kind: "Elements" }],
    pointDataNames: [],
    cellDataNames: [],
    fieldDataNames: [],
    regions: [],
    timeValues: [],
    unknown: ["bounds"],
    notes: [],
  };
  await page.evaluate((s) => window.postMessage({ type: "meshSummary", fileName: s.fileName, summary: s }, "*"), summary);
  await page.waitForSelector("#summary-preview-surface", { timeout: 10000 });
  let st = await state();
  check("meshSummary shows the Stream surface preview action", st.previewButton === "Stream surface preview" && st.summaryHidden === false, st);
  await page.locator("#summary-preview-surface").click();
  await page.waitForTimeout(100);
  st = await state();
  check("clicking it posts meshSummaryPreview", st.sent.includes("meshSummaryPreview"), { sent: st.sent });

  const before = (await state()).frames;
  await page.evaluate(
    (p) => window.postMessage({ ...p, streamed: true, complete: true, totalCells: 10_077_696, sampledCells: 12_000, bytesRead: 900 * 1024 * 1024, totalBytes: 900 * 1024 * 1024 }, "*"),
    preview
  );
  await page.waitForTimeout(500);
  st = await state();
  check(
    "streamed lodPreview draws without loading a model and keeps the summary card",
    st.dataset === "1" && st.loadingDisplay === "none" && st.appDisplay !== "none" && st.frames > before && st.summaryHidden === false && /Streaming surface preview/.test(st.message),
    st
  );
  check("streamed preview marks the action loaded", st.previewButton === "Surface preview loaded", { button: st.previewButton });
  await page.evaluate(() => window.postMessage({ type: "lodPreviewError", message: "sample failed" }, "*"));
  await page.waitForTimeout(100);
  st = await state();
  check(
    "lodPreviewError clears the surface and re-enables the action",
    st.dataset === null && st.loadingDisplay === "none" && st.previewButton === "Stream surface preview" && /Surface preview failed/.test(st.message),
    st
  );
  await page.evaluate(
    (p) => window.postMessage({ ...p, streamed: true, complete: true, totalCells: 10, sampledCells: 2 }, "*"),
    preview
  );
  await page.waitForTimeout(200);
  await page.evaluate(() => window.postMessage({ type: "lodPreviewCancel" }, "*"));
  await page.waitForTimeout(100);
  st = await state();
  check(
    "lodPreviewCancel hides loading and restores the summary action",
    st.dataset === null && st.loadingDisplay === "none" && st.previewButton === "Stream surface preview" && /Surface preview cancelled/.test(st.message),
    st
  );

  // ---- Early preview during a full parse --------------------------------
  await loadPage();
  await page.evaluate(() => window.postMessage({ type: "progress", phase: "read", bytesRead: 30, totalBytes: 100 }, "*"));
  await page.waitForTimeout(100);
  st = await state();
  check(
    "normal progress shows the blocking loading overlay",
    st.loadingDisplay !== "none" && st.appDisplay === "none" && st.loadingClass === "",
    st
  );
  const beforeEarly = st.frames;
  await page.evaluate(
    (p) => window.postMessage({ ...p, bytesRead: 30, totalBytes: 100, partialCells: 500 }, "*"),
    preview
  );
  await page.waitForTimeout(500);
  st = await state();
  check(
    "early lodPreview shows the canvas behind a compact progress card",
    st.dataset === "1" && st.loadingDisplay !== "none" && /\bpreview-progress\b/.test(st.loadingClass ?? "") && st.appDisplay !== "none" && st.frames > beforeEarly && /Level of detail preview/.test(st.message),
    st
  );
  await page.evaluate(() => window.postMessage({ type: "progress", phase: "read", bytesRead: 60, totalBytes: 100 }, "*"));
  await page.waitForTimeout(100);
  st = await state();
  check(
    "later progress does not cover the early preview",
    st.appDisplay !== "none" && /\bpreview-progress\b/.test(st.loadingClass ?? ""),
    st
  );
  await page.evaluate(() => window.postMessage({ type: "lodPreviewClear" }, "*"));
  await page.waitForTimeout(100);
  st = await state();
  check(
    "lodPreviewClear removes the temporary surface and restores the blocking loader",
    st.dataset === null && st.loadingDisplay !== "none" && st.loadingClass === "" && st.appDisplay === "none",
    st
  );

  check("no page errors", pageErrors.length === 0, { pageErrors });
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`FAILED: ${failures.join("; ")}`);
  process.exit(1);
}
