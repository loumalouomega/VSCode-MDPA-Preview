#!/usr/bin/env node
// Render-parity for MCP `view_render` (roadmap item 64): the interactive
// harness screenshot of a saved view vs the tool's headless PNG of the SAME
// view state, compared with the catalog's tolerance machinery.
//
// Two cases, both on the axisym_rect fixture (tiny, carries Nodal
// TEMPERATURE): the default view (no view state) and a contour view posted
// through the same `viewLayers` restore path the tool drives. The tool and
// the harness share one page builder, so any pixel difference is a real
// rendering divergence, not chrome drift.
//
//   npm run compile && npm run build:tests
//   NODE_PATH=<playwright-core dir> [KRATOS_VIEW_RENDER_BROWSER=/path/to/chromium] \
//     node scripts/render-parity/view-render-check.mjs [--width 1280] [--height 720] [--threshold 24]
//
// Without a browser the tool answers supported:false and this script skips
// (exit 0 with a note) — parity runs where a browser exists.

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const require = createRequire(import.meta.url);

function arg(name, dflt) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : dflt;
}
function resolvePlaywright() {
  for (const c of ["playwright-core", join(process.env.NODE_PATH ?? "", "playwright-core")]) {
    try {
      return require(c);
    } catch {
      /* next */
    }
  }
  throw new Error("playwright-core not found — pass NODE_PATH");
}

const WIDTH = Number(arg("width", "1280"));
const HEIGHT = Number(arg("height", "720"));
const THRESHOLD = Number(arg("threshold", "24"));
const MESH = "src/test/fixtures/mdpa/axisym_rect.mdpa";
const VIEW = {
  panes: [{ field: { selectedKey: "Nodal:TEMPERATURE", modes: ["contour"] } }],
};

const build = spawnSync(process.execPath, [join(ROOT, "scripts", "screenshots", "build-harness.mjs")], {
  cwd: ROOT,
  env: { ...process.env, HARNESS_MESH: MESH, HARNESS_OUT: join(ROOT, "out", "render-parity", "harness", "view-render") },
  encoding: "utf8",
});
if (build.status !== 0) throw new Error(`build-harness failed:\n${build.stderr || build.stdout}`);

const { chromium } = resolvePlaywright();
const { BARE_CAPTURE_CSS } = require(join(ROOT, "out", "parser", "headlessRender.js"));
const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};
const problems = (list) => {
  if (list.length > 0) console.log(`   page issues: ${list.slice(0, 3).join(" | ")}`);
  return list.length === 0;
};
const waitSettled = async (page, timeoutMs = 120_000) => {
  const t0 = Date.now();
  let last = -1;
  let steady = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error("scene never settled");
    const s = await page.evaluate(() => ({
      frames: window.__mdpaFramesDrawn || 0,
      canvas: !!document.querySelector("#render-root canvas"),
      app: (() => { const el = document.getElementById("app"); return !!el && getComputedStyle(el).display !== "none"; })(),
    }));
    if (s && s.app && s.canvas && s.frames > 0) {
      if (s.frames === last) {
        steady++;
        if (steady >= 10) return;
      } else {
        steady = 0;
        last = s.frames;
      }
    }
    await page.waitForTimeout(100);
  }
};
try {
  const url = `file://${join(ROOT, "out", "render-parity", "harness", "view-render", "index.html")}`;

  for (const [id, view] of [["default", undefined], ["contour", VIEW]]) {
    const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`console: ${m.text()}`);
    });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120_000 });
    // Same bare framing as the tool (shared BARE_CAPTURE_CSS): pure 3D view
    // at exactly WIDTHxHEIGHT on both sides.
    await page.addStyleTag({ content: BARE_CAPTURE_CSS });
    if (view) {
      await page.evaluate((v) => window.postMessage({ type: "viewLayers", layers: [], view: v }, "*"), view);
    }
    await waitSettled(page);
    const interactive = await page.screenshot({ animations: "disabled" });
    await page.close();
    await context.close();

    const { viewRender } = require(join(ROOT, "out", "mcp", "tools.js"));
    const dir = mkdtempSync(join(tmpdir(), "view-render-check-"));
    const outFile = join(dir, `${id}.png`);
    const args = { path: resolve(ROOT, MESH), outputPath: outFile, width: WIDTH, height: HEIGHT };
    if (view) args.viewState = view;
    let result;
    try {
      result = await viewRender(args, {});
    } catch (e) {
      check(false, `${id}: view_render threw: ${String(e.message || e).slice(0, 200)}`);
      continue;
    }
    if (result.supported === false) {
      console.log(`SKIP ${id}: ${result.reason}`);
      continue;
    }
    check(result.width === WIDTH && result.height === HEIGHT, `${id}: requested size honoured (${result.width}x${result.height})`);
    check(!result.consoleErrors || result.consoleErrors.length === 0, `${id}: no console errors`);
    const headless = readFileSync(outFile);
    const cmpPage = await (await browser.newContext()).newPage();
    const { comparePngs } = await import("./compare.mjs");
    const cmp = await comparePngs(cmpPage, interactive, headless, { threshold: THRESHOLD });
    await cmpPage.close();
    if (cmp.sizeMismatch) {
      check(false, `${id}: size mismatch interactive ${cmp.sizeMismatch[0]}x${cmp.sizeMismatch[1]} vs headless ${cmp.sizeMismatch[2]}x${cmp.sizeMismatch[3]}`);
    } else {
      check(cmp.overThreshold === 0, `${id}: pixel-identical within threshold ${THRESHOLD} (differing ${cmp.differing}, maxChannel ${cmp.maxChannel})`);
    }
    check(problems(errors), `${id}: interactive page clean`);
  }
  console.log(failures.length ? `FAILURES: ${failures.join("; ")}` : "view_render parity: all cases passed");
  if (failures.length) process.exit(1);
} finally {
  await browser.close();
}
