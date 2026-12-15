#!/usr/bin/env node
// Chromium regression verifying the completed VTK-wasm backend capabilities
// under the real preview CSP:
//   - displayFilters (Smooth shading toggle + restore flat)
//   - lightModes (Scene light + return to Headlight)
//   - gpuLabels (node labels projected + decluttered across 1x1 and 2x2 split)
//   - widgets (Clip plane 3D handle visibility + real pointer drag moves slider)
//   - volume (dense lattice: Volume, Slices, Iso, back to Surface)
//
// Usage:
//   NODE_PATH=<playwright-core dir> node scripts/vtk-wasm/check-capabilities.mjs

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "./serve.mjs";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require("playwright-core");

function buildHarness(outDir, extraEnv = {}) {
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/screenshots/build-harness.mjs")], {
    cwd: ROOT,
    env: { ...process.env, HARNESS_CSP: "1", HARNESS_RENDERER: "vtkwasm", HARNESS_OUT: outDir, ...extraEnv },
    encoding: "utf8",
  });
  if (r.status !== 0) throw new Error(`build-harness failed: ${r.stderr || r.stdout}`);
}

async function openHarness(browser, origin, relDir) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  const warnings = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    else if (m.type() === "warning" && m.text().includes("ERR|")) warnings.push(m.text());
  });
  await page.goto(`${origin}/${relDir}/index.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#vtk-wasm-canvas", { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const hash = async (clip = { x: 650, y: 110, width: 650, height: 650 }) =>
    createHash("sha256").update(await page.screenshot({ clip })).digest("hex").slice(0, 12);
  return { page, errors, warnings, hash };
}

const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`);
  if (!ok) failures.push(name);
};

const archRel = "out/vtk-wasm-caps-arch";
const latticeRel = "out/vtk-wasm-caps-lattice";
buildHarness(path.join(ROOT, archRel));
buildHarness(path.join(ROOT, latticeRel), { HARNESS_SCENE: "lattice" });

const server = await startServer(0);
const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

try {
  // 1. displayFilters, lightModes, gpuLabels, widgets on double_arch.mdpa
  const a = await openHarness(browser, server.origin, archRel);

  // --- displayFilters & lightModes ---
  await a.page.evaluate(() => window.postMessage({ type: "uiAction", action: "lighting" }, "*"));
  await a.page.waitForSelector("#lighting-panel", { state: "visible", timeout: 10_000 });
  await a.page.waitForTimeout(400);
  const baseHash = await a.hash();

  const toggleSmooth = () =>
    a.page.evaluate(() => {
      const ck = [...document.querySelectorAll("#lighting-panel label")].find((l) => /Smooth shading/.test(l.textContent ?? ""))?.querySelector("input");
      if (!ck) return false;
      ck.checked = !ck.checked;
      ck.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    });
  await toggleSmooth();
  await a.page.waitForTimeout(800);
  const smoothHash = await a.hash();
  await toggleSmooth();
  await a.page.waitForTimeout(800);
  const restoredHash = await a.hash();
  check(
    "displayFilters: smooth shading changes image and restores flat",
    smoothHash !== baseHash && restoredHash === baseHash,
    `${baseHash} -> ${smoothHash} -> ${restoredHash}`
  );

  const headHash = await a.hash();
  const setLightMode = (mode) =>
    a.page.evaluate((m) => {
      const sel = [...document.querySelectorAll("#lighting-panel select")].find((s) =>
        [...s.options].some((o) => o.value === m)
      );
      if (!sel) return false;
      sel.value = m;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }, mode);
  const hasSceneLight = await setLightMode("scene");
  await a.page.waitForTimeout(800);
  const sceneLightHash = await a.hash();
  await setLightMode("headlight");
  await a.page.waitForTimeout(800);
  const backHeadHash = await a.hash();
  check(
    "lightModes: scene light changes image and headlight restores",
    hasSceneLight && sceneLightHash !== headHash && backHeadHash === headHash,
    `${headHash} -> ${sceneLightHash} -> ${backHeadHash}`
  );
  await a.page.evaluate(() => window.postMessage({ type: "uiAction", action: "lighting" }, "*"));
  await a.page.waitForTimeout(300);

  // --- gpuLabels ---
  await a.page.evaluate(() => document.querySelector('[data-action="nodeIds"]')?.click());
  await a.page.waitForTimeout(1200);
  const shown1 = await a.page.evaluate(() => Number(document.querySelector("#labels")?.dataset.shown ?? "-1"));
  await a.page.evaluate(() => document.querySelector('[data-action="layout:2x2"]')?.click());
  await a.page.waitForTimeout(1000);
  const shown4 = await a.page.evaluate(() => Number(document.querySelector("#labels")?.dataset.shown ?? "-1"));
  await a.page.evaluate(() => document.querySelector('[data-action="layout:1x1"]')?.click());
  await a.page.evaluate(() => document.querySelector('[data-action="nodeIds"]')?.click());
  await a.page.waitForTimeout(400);
  check("gpuLabels: projects and lays out node labels in 1x1 and 2x2", shown1 > 0 && shown4 > 0, `1x1=${shown1} 2x2=${shown4}`);

  // --- widgets (clip plane handle + real pointer drag) ---
  await a.page.keyboard.press("i");
  await a.page.waitForTimeout(600);
  await a.page.evaluate(() => document.getElementById("cut-toggle")?.click());
  await a.page.waitForTimeout(800);
  const sliderVal = () => a.page.evaluate(() => Number(document.getElementById("cut-slider")?.value));
  const tBefore = await sliderVal();
  const p = await a.page.evaluate(() => window.__clipHandleProbe?.(0.25));
  let tAfter = tBefore;
  if (p?.plane) {
    await a.page.mouse.move(p.plane.x, p.plane.y);
    await a.page.mouse.down();
    await a.page.mouse.move(p.plane.x + 80, p.plane.y - 60, { steps: 8 });
    await a.page.mouse.up();
    await a.page.waitForTimeout(400);
    tAfter = await sliderVal();
  }
  check("widgets: dragging 3D clip plane handle moves the clip slider", !!p?.active && tAfter !== tBefore, `t: ${tBefore} -> ${tAfter}`);

  check("arch session clean (0 errors, 0 VTK ERR| warnings)", a.errors.length === 0 && a.warnings.length === 0, JSON.stringify({ errors: a.errors, warnings: a.warnings }));
  await a.page.close();

  // 2. volume (dense lattice: Volume, Slices, Iso, Surface)
  const v = await openHarness(browser, server.origin, latticeRel);
  await v.page.evaluate(() => window.postMessage({ type: "uiAction", action: "volume" }, "*"));
  await v.page.waitForSelector("#volume-panel", { state: "visible", timeout: 10_000 });
  await v.page.waitForTimeout(400);
  const surfHash = await v.hash();
  const clickVolMode = async (label) => {
    const btn = v.page.locator("#volume-panel button", { hasText: new RegExp(`^${label}$`, "i") }).first();
    if ((await btn.count()) === 0) return null;
    await btn.click();
    await v.page.waitForTimeout(800);
    return v.hash();
  };
  const volHash = await clickVolMode("Volume");
  const sliceHash = await clickVolMode("Slices");
  const isoHash = await clickVolMode("Iso");
  const backSurfHash = await clickVolMode("Surface");
  check(
    "volume: Volume, Slices, and Iso modes draw on VTK-wasm and Surface restores",
    !!volHash && !!sliceHash && !!isoHash && volHash !== surfHash && sliceHash !== surfHash && isoHash !== surfHash && backSurfHash === surfHash,
    `${surfHash} -> vol:${volHash} slice:${sliceHash} iso:${isoHash} -> ${backSurfHash}`
  );
  check("lattice session clean (0 errors, 0 VTK ERR| warnings)", v.errors.length === 0 && v.warnings.length === 0, JSON.stringify({ errors: v.errors, warnings: v.warnings }));
  await v.page.close();
} finally {
  await browser.close();
  await server.close();
}

if (failures.length) {
  console.error(`\n${failures.length} FAILED: ${failures.join(", ")}`);
  process.exit(1);
}
console.log("\nAll VTK-wasm capability checks passed.");
