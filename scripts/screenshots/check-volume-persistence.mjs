// Chromium check for roadmap item 71b: volume-view settings persist through a
// layout rebuild, are written to the view sidecar (scalar, mode, colormap,
// opacity curve, slices, slice visibility, iso values) and restore on a fresh
// page without echoing a save. Display only: no applyOp is posted.
// Build the harness first:
//   HARNESS_SCENE=lattice node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core>/node_modules CHROMIUM_PATH=<chromium> node scripts/screenshots/check-volume-persistence.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const fail = (m) => { throw new Error(m); };

function chromiumOf() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  for (const base of [path.join(process.env.HOME ?? "~", ".cache", "ms-playwright"), "/opt/pw-browsers"]) {
    if (!fs.existsSync(base)) continue;
    for (const d of fs.readdirSync(base)) {
      for (const rel of ["chrome-linux/chrome", "chrome-linux/headless_shell", "chrome-linux64/chrome", "chrome-headless-shell-linux64/chrome-headless-shell"]) {
        const p = path.join(base, d, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  return undefined;
}

const browser = await chromium.launch({
  executablePath: chromiumOf(),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});

async function openPage() {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  page.setDefaultTimeout(20000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible" });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0);
  await page.waitForTimeout(600);
  return page;
}
const sent = (page, type) => page.evaluate((t) => (window.SENT_MESSAGES ?? []).filter((m) => m.type === t), type);
const viewSaves = async (page) => (await sent(page, "viewLayersSave")).filter((m) => m.view !== undefined);
const host = (page, msg) => page.evaluate((m) => window.postMessage(m, "*"), msg);
const clickAction = (page, action) => page.evaluate((a) => document.querySelector(`#advanced-popup button[data-action="${a}"]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true })), action);
const clickMode = async (page, label) => {
  const ok = await page.evaluate((l) => {
    const b = [...document.querySelectorAll("#volume-panel .meshsize-mode-btn")].find((x) => x.textContent === l);
    b?.click();
    return !!b;
  }, label);
  if (!ok) fail(`no volume mode button "${label}"`);
  await page.waitForTimeout(1800);
};
const panelState = (page) => page.evaluate(() => {
  const panel = document.getElementById("volume-panel");
  const mode = [...panel.querySelectorAll(".meshsize-mode-btn")].find((b) => b.classList.contains("active"))?.textContent ?? null;
  const selects = [...panel.querySelectorAll("select")];
  const colormap = selects.find((s) => [...s.options].some((o) => o.value === "Viridis"))?.value ?? null;
  const scalar = selects.find((s) => [...s.options].some((o) => o.value === "DENSITY"))?.value ?? null;
  const rangeChecks = [...panel.querySelectorAll("input[type=checkbox]")].filter((c) => ["X", "Y", "Z"].includes(c.parentElement?.textContent?.trim() ?? "")).map((c) => c.checked);
  const sliders = [...panel.querySelectorAll("input[type=range]")].map((r) => Number(r.value));
  const isoSliders = [...panel.querySelectorAll(".field-slider")].map((r) => Number(r.value));
  return { mode, colormap, scalar, rangeChecks, sliders, isoSliders };
});
const renderShot = async (page, out) => {
  const box = await (await page.$("#render-root")).boundingBox();
  // Right side of the left pane: avoids the volume panel and nav dock while
  // keeping the ray-marched volume itself in frame.
  const clip = { x: box.x + 360, y: box.y + 110, width: Math.max(80, box.width / 2 - 380), height: Math.max(80, box.height - 230) };
  if (out) await page.screenshot({ path: out, clip });
  return page.screenshot({ clip });
};
const compareShots = (page, first, second) => page.evaluate(async ({ a, b }) => {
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
  const left = await load(a);
  const right = await load(b);
  if (left.width !== right.width || left.height !== right.height) return { sizeMismatch: true };
  let max = 0, changed = 0;
  for (let i = 0; i < left.data.length; i += 4) {
    const d = Math.max(
      Math.abs(left.data[i] - right.data[i]),
      Math.abs(left.data[i + 1] - right.data[i + 1]),
      Math.abs(left.data[i + 2] - right.data[i + 2])
    );
    if (d > max) max = d;
    if (d > 8) changed++;
  }
  return { sizeMismatch: false, max, changedFraction: changed / (left.width * left.height) };
}, { a: "data:image/png;base64," + first.toString("base64"), b: "data:image/png;base64," + second.toString("base64") });

try {
  // ---- 1. Author and save a configured volume view ----------------------
  const a = await openPage();
  await host(a, { type: "viewLayers", layers: [] });
  await a.waitForTimeout(500);
  if ((await viewSaves(a)).length) fail("opening the mesh wrote a sidecar");
  await clickAction(a, "volume");
  await a.waitForSelector("#volume-panel", { state: "visible" });
  if (!/lattice/.test(await a.$eval("#volume-panel", (el) => el.textContent ?? ""))) fail("lattice was not detected");

  await clickMode(a, "Volume");
  // Pick a different colormap if one is available.
  const colormapChanged = await a.evaluate(() => {
    const panel = document.getElementById("volume-panel");
    const select = [...panel.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "Viridis"));
    if (!select) return "";
    const option = [...select.options].find((o) => o.value !== select.value);
    if (!option) return "";
    select.value = option.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return option.value;
  });
  if (!colormapChanged) fail("no alternate colormap option");
  await a.waitForTimeout(700);
  // Opacity: inverse preset, then add one custom point by clicking the curve.
  await a.evaluate(() => {
    const panel = document.getElementById("volume-panel");
    const presets = [...panel.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "inverse"));
    presets.value = "inverse";
    presets.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await a.waitForTimeout(500);
  const canvas = a.locator("#volume-panel canvas.volume-curve");
  const cbox = await canvas.boundingBox();
  await a.mouse.click(cbox.x + cbox.width * 0.55, cbox.y + cbox.height * 0.28);
  await a.waitForTimeout(500);

  await clickMode(a, "Slices");
  await a.evaluate(() => {
    const panel = document.getElementById("volume-panel");
    const sliders = panel.querySelectorAll("input[type=range]");
    sliders[0].value = "3";
    sliders[0].dispatchEvent(new Event("input", { bubbles: true }));
    const checks = [...panel.querySelectorAll("input[type=checkbox]")].filter((c) => ["X", "Y", "Z"].includes(c.parentElement?.textContent?.trim() ?? ""));
    if (checks[1].checked) checks[1].click();
  });
  await a.waitForTimeout(500);
  const sliceState = await panelState(a);
  if (sliceState.sliders[0] !== 3 || !sliceState.rangeChecks.includes(false)) fail(`slice settings not applied: ${JSON.stringify(sliceState)}`);
  await clickMode(a, "Iso");
  await a.evaluate(() => {
    const add = [...document.querySelectorAll("#volume-panel button")].find((b) => b.textContent === "Add iso value");
    add?.click();
  });
  await a.waitForTimeout(400);
  await a.evaluate(() => {
    const sliders = [...document.querySelectorAll("#volume-panel .field-slider")];
    const first = sliders[0];
    const min = Number(first.min), max = Number(first.max);
    first.value = String(min + (max - min) * 0.8);
    first.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await a.waitForTimeout(800);
  const authored = await panelState(a);
  if (authored.mode !== "Iso") fail(`expected Iso mode, got ${authored.mode}`);
  if (authored.colormap !== colormapChanged) fail("colormap choice was not applied");
  if (authored.isoSliders.length !== 2) fail(`expected two iso values, got ${authored.isoSliders.length}`);
  await a.waitForTimeout(700);
  const afterAuthored = (await viewSaves(a)).at(-1)?.view?.volume;
  if (!afterAuthored) fail("volume settings were not saved in the view");
  if (afterAuthored.mode !== "contour") fail(`saved mode should be contour (Iso), got ${afterAuthored.mode}`);
  if (afterAuthored.colormap !== colormapChanged) fail("saved colormap differs");
  if (!Array.isArray(afterAuthored.opacity) || afterAuthored.opacity.length !== 3) fail(`custom opacity curve not saved: ${JSON.stringify(afterAuthored.opacity)}`);
  if (!Array.isArray(afterAuthored.slice) || afterAuthored.slice[0] !== 3 || JSON.stringify(afterAuthored.sliceOn) !== JSON.stringify(sliceState.rangeChecks)) fail(`slice settings not saved: ${JSON.stringify(afterAuthored)} sliceState=${JSON.stringify(sliceState)}`);
  if (!Array.isArray(afterAuthored.isoValues) || afterAuthored.isoValues.length !== 2) fail(`iso values not saved: ${JSON.stringify(afterAuthored)}`);

  // Layout rebuild keeps the active volume view and its settings.
  await a.click('#toolbar button[data-action="viewMenu"]');
  await a.click('#view-popup [data-action="layout:1x2"]');
  await a.keyboard.press("Escape");
  await a.waitForTimeout(900);
  const rebuilt = await panelState(a);
  if (rebuilt.mode !== "Iso" || rebuilt.colormap !== colormapChanged || rebuilt.isoSliders.length !== 2) fail(`layout rebuild lost volume state: ${JSON.stringify(rebuilt)}`);
  await clickMode(a, "Slices");
  const rebuiltSlices = await panelState(a);
  if (rebuiltSlices.sliders[0] !== 3 || JSON.stringify(rebuiltSlices.rangeChecks) !== JSON.stringify(sliceState.rangeChecks)) fail(`layout rebuild lost slice state: ${JSON.stringify(rebuiltSlices)}`);
  await clickMode(a, "Iso");
  // Capture a reference Volume rendering under the saved layout to compare after reload.
  await clickMode(a, "Volume");
  const volumeReference = await renderShot(a, process.env.VOL_SHOTS ? "/tmp/opencode/vol-ref.png" : undefined);
  await clickMode(a, "Iso");
  await a.waitForTimeout(800);
  const savedView = (await viewSaves(a)).at(-1)?.view;
  if (!savedView?.volume || savedView.volume.mode !== "contour") fail("view after layout rebuild did not retain volume state");
  if (savedView.paneLayout !== "1x2") fail("layout was not saved");
  if ((await sent(a, "applyOp")).length) fail("volume settings posted an applyOp");
  if (a.errors.length) fail(`page A errors: ${a.errors.join("; ")}`);
  await a.close();

  // ---- 2. Fresh page restores the saved volume view without echoing ------
  const b = await openPage();
  await host(b, { type: "viewLayers", layers: [], view: savedView });
  await b.waitForTimeout(1200);
  if ((await viewSaves(b)).length) fail("restore echoed a viewLayersSave");
  await clickAction(b, "volume");
  await b.waitForSelector("#volume-panel", { state: "visible" });
  const restored = await panelState(b);
  if (restored.mode !== "Iso") fail(`restored mode should be Iso: ${JSON.stringify(restored)}`);
  if (restored.colormap !== colormapChanged) fail("restored colormap differs");
  if (restored.isoSliders.length !== 2) fail(`restored iso values missing: ${JSON.stringify(restored.isoSliders)}`);
  await clickMode(b, "Slices");
  const restoredSlices = await panelState(b);
  if (restoredSlices.sliders[0] !== 3 || JSON.stringify(restoredSlices.rangeChecks) !== JSON.stringify(sliceState.rangeChecks)) fail(`restored slice settings differ: ${JSON.stringify(restoredSlices)}`);
  await clickMode(b, "Volume");
  const restoredVolume = await renderShot(b, process.env.VOL_SHOTS ? "/tmp/opencode/vol-rest.png" : undefined);
  const volumeDiff = await compareShots(b, volumeReference, restoredVolume);
  if (volumeDiff.sizeMismatch || (volumeDiff.max ?? 255) > 8 || (volumeDiff.changedFraction ?? 1) > 0.2) {
    fail(`restored Volume rendering differs from the saved custom opacity/colormap rendering: ${JSON.stringify(volumeDiff)}`);
  }
  if ((await sent(b, "applyOp")).length) fail("restoring volume posted an applyOp");
  if (b.errors.length) fail(`page B errors: ${b.errors.join("; ")}`);

  console.log("PASS: volume-view settings persist through rebuild, save and restore without edits");
} finally {
  await browser.close();
}
