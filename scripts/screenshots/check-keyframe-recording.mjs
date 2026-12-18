// Chromium check for roadmap item 71f: with three saved camera bookmarks the
// Record panel's Camera keyframes source honours First/Last keyframe and Pause
// frames at keyframes, refuses an inverted range before capture, and captures
// the planned number of frames through the real recording controller/drafts.
// Build a harness (panefields scene) as the script does internally; host
// recording drafts use the production controller under a temp directory.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { attachRecordingHost } from "./recording-host.mjs";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { chromium } = require("playwright-core");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keyframe-record-"));
const recordings = path.join(dir, "recordings");
fs.mkdirSync(recordings, { recursive: true });
const harnessDir = fs.mkdtempSync(path.join(root, "out", "keyframe-harness-"));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/home/vicente/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome",
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
let page;
try {
  execFileSync(process.execPath, ["scripts/screenshots/build-harness.mjs"], {
    cwd: root,
    env: { ...process.env, HARNESS_SCENE: "panefields", HARNESS_OUT: harnessDir },
    stdio: "ignore",
  });
  page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const host = await attachRecordingHost(page, dir);
  await page.goto(`file://${path.join(harnessDir, "index.html")}`);
  await page.waitForSelector("#app", { state: "visible" });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0);
  await page.waitForTimeout(800);

  const cameras = [
    { name: "Front", state: { position: [3, 4, 5], focalPoint: [0, 0, 0], viewUp: [0, 1, 0], parallelScale: 3 } },
    { name: "Right", state: { position: [-3, 4, 5], focalPoint: [0, 0, 0], viewUp: [0, 1, 0], parallelScale: 3 } },
    { name: "Top", state: { position: [0, 8, 2], focalPoint: [0, 0, 0], viewUp: [1, 0, 0], parallelScale: 3 } },
  ];
  await page.evaluate((bookmarks) => window.postMessage({ type: "viewLayers", layers: [], view: { bookmarks } }, "*"), cameras);
  await page.waitForTimeout(600);
  await page.click('#toolbar button[data-action="viewMenu"]');
  await page.click('#view-popup [data-action="record"]');
  await page.waitForSelector("#record-panel", { state: "visible" });
  const control = (name) => page.locator(`#record-panel [data-record-control="${name}"]`);
  const setValue = async (name, value, event = "change") => {
    await control(name).evaluate((el, { value, event }) => {
      el.value = String(value);
      el.dispatchEvent(new Event(event, { bubbles: true }));
    }, { value, event });
    await page.waitForTimeout(120);
  };
  await control("Source").selectOption("keyframes");
  await page.waitForTimeout(200);
  // Tick all three bookmarks in order (the panel lists them in bookmarks order).
  for (const name of ["Front", "Right", "Top"]) {
    await control(name).evaluate((el) => el.click());
    await page.waitForTimeout(120);
  }
  await setValue("Seconds per segment", 0.1);
  await setValue("First keyframe", 2);
  await setValue("Last keyframe", 3);
  await setValue("Pause frames at keyframes", 2);
  const summary = async () => page.locator("#record-panel p").filter({ hasText: /frame|valid|Choose/ }).last().textContent();
  const validSummary = await summary();
  assert.match(validSummary, /6 frames/, `expected range 2..3 with pause 2 to plan 6 frames, got: ${validSummary}`);
  const captureButton = page.locator('#record-panel').getByRole("button", { name: "Capture frames", exact: true });
  assert.equal(await captureButton.isEnabled(), true);

  // An inverted range is refused in the panel and disables capture before any work starts.
  await setValue("First keyframe", 3);
  await setValue("Last keyframe", 2);
  const invalidSummary = await summary();
  assert.match(invalidSummary, /valid keyframe range/i);
  assert.equal(await captureButton.isDisabled(), true, "capture must be disabled for an invalid keyframe range");
  await setValue("First keyframe", 2);
  await setValue("Last keyframe", 3);
  assert.match(await summary(), /6 frames/);

  const setCapture = async (name, value) => {
    await page.locator(`#record-panel [data-setting="${name}"]`).evaluate((el, value) => {
      el.value = String(value);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
    await page.waitForTimeout(80);
  };
  await setCapture("resolution", "custom");
  await setCapture("width", 160);
  await setCapture("height", 120);
  await page.locator('#record-panel').getByRole("button", { name: "Capture frames", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#record-panel [role=status]')?.textContent.includes("Captured 6 frames"), { timeout: 60000 });
  const ids = fs.readdirSync(recordings).filter((name) => fs.existsSync(path.join(recordings, name, "manifest.json")));
  assert.equal(ids.length, 1, "one keyframe draft was written");
  const manifest = JSON.parse(fs.readFileSync(path.join(recordings, ids[0], "manifest.json"), "utf8"));
  assert.equal(manifest.settings.source, "keyframes");
  assert.equal(manifest.settings.firstKeyframe, 2);
  assert.equal(manifest.settings.lastKeyframe, 3);
  assert.equal(manifest.settings.pauseFrames, 2);
  assert.equal(manifest.frames.length, 6);
  assert.deepEqual(manifest.frames.map((f) => f.index), [0, 1, 2, 3, 4, 5]);
  assert.equal(manifest.status, "complete");
  assert.match(await page.locator('#record-panel .meshsize-header').textContent(), /Record · Review/);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ keyframes: 3, range: [2, 3], pauseFrames: 2, capturedFrames: manifest.frames.length, invalidRangeDisabledCapture: true, pageErrors: errors }, null, 2));
  host.controller.dispose();
} catch (error) {
  if (page) {
    console.error("keyframe-recording failure:", error?.message ?? error);
    console.error("status:", await page.locator('#record-panel [role=status]').textContent().catch(() => "?"));
  }
  throw error;
} finally {
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(harnessDir, { recursive: true, force: true });
}
