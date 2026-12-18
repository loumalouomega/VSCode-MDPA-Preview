// Chromium check for roadmap item 82: the real webview wires View > Time
// extrude and the `timeExtrude scale= stride=` command to the series-scan
// request, renders the returned extruded model, saves view.timeExtrude in the
// sidecar, reports the source frame on a pick, and restores the original view
// on `timeExtrude off`.
//
// The harness page is the real preview bundle; the host bridge below answers
// `timeExtrudeSeries` with the production collector over a real planar PLY
// series (not a solver run), as the extension host's series-scan worker does.
//
// Run after `npm run compile` and `npm run build:tests`:
//   NODE_PATH=<dir with playwright-core> CHROMIUM_PATH=... node scripts/screenshots/check-time-extrude.mjs
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const { discoverSeriesSteps } = require(path.join(ROOT, "out", "parser", "fieldSeriesScan"));
const { collectTimeExtrudeSeries } = require(path.join(ROOT, "out", "parser", "timeExtrudeSeries"));

function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = path.join(process.env.HOME ?? "~", ".cache", "ms-playwright");
  if (fs.existsSync(base)) {
    for (const dir of fs.readdirSync(base).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
      for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
        const candidate = path.join(base, dir, rel);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "time-extrude-"));
const harnessDir = fs.mkdtempSync(path.join(ROOT, "out", "time-extrude-harness-"));
const writePly = (step) => {
  fs.writeFileSync(
    path.join(dir, `Heat_0_${step}.ply`),
    `ply
format ascii 1.0
element vertex 4
property float x
property float y
property float z
property float TEMP
element face 2
property list uchar int vertex_indices
end_header
0 0 0 ${step}
1 0 0 ${step + 1}
1 1 0 ${step + 2}
0 1 0 ${step + 3}
3 0 1 2
3 0 2 3
`
  );
};
const frames = [0, 1, 2];
frames.forEach(writePly);
const meshPath = path.join(dir, "Heat_0_0.ply");
let browser;
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};
try {
  execFileSync(process.execPath, [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], {
    cwd: ROOT,
    env: { ...process.env, HARNESS_MESH: meshPath, HARNESS_OUT: harnessDir },
    stdio: "pipe",
  });
  const { steps } = await discoverSeriesSteps(meshPath);
  check(steps.length === 3, `three-frame filename series discovered (${steps.map((s) => s.label).join(", ")})`);
  browser = await chromium.launch({
    executablePath: chromiumPath(),
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const send = async (message) => {
    const json = JSON.stringify(message, (_key, value) =>
      ArrayBuffer.isView(value) ? { __ta: value.constructor.name, data: [...value] } : value
    );
    await page.evaluate((text) => {
      const message = JSON.parse(text, (_k, v) => (v?.__ta ? new window[v.__ta](v.data) : v));
      window.postMessage(message, "*");
    }, json);
  };
  const requests = [];
  await page.exposeFunction("__host", async (message) => {
    if (message.type !== "timeExtrudeSeries") return;
    requests.push(message);
    try {
      await send({ type: "timeExtrudeSeriesProgress", done: 1, total: steps.length, label: steps[0].label });
      const series = await collectTimeExtrudeSeries(steps, { scale: message.scale, stride: message.stride });
      await send({ type: "timeExtrudeSeriesResult", series });
    } catch (error) {
      await send({ type: "timeExtrudeSeriesResult", message: error instanceof Error ? error.message : String(error) });
    }
  });
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0);
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.HARNESS_POST = (message) => void window.__host?.(message);
  });
  // Tell the viewer the host has finished loading the view sidecar, so view
  // changes are saved (the same reply the provider sends after reading it).
  await send({ type: "viewLayers", layers: [] });
  await page.waitForTimeout(300);
  // Announce the filename timeline, so the viewer offers the series source.
  await send({
    type: "vtkGroup",
    fileName: "Heat_0_0.ply",
    group: { modelPartName: "Heat", steps: steps.map((s) => s.label), subParts: [], ranks: [0] },
  });
  await page.waitForTimeout(500);
  const stats = () => page.$eval("#stats", (el) => el.textContent ?? "");
  const base = await stats();
  const shot = () => page.screenshot({ clip: { x: 620, y: 90, width: 760, height: 760 } });
  const baseShot = await shot();
  const sent = (type) => page.evaluate((wanted) => (window.SENT_MESSAGES ?? []).filter((m) => m.type === wanted), type);

  // View menu toggles it on with the default scale (1) and posts the request.
  await page.click('#toolbar button[data-action="viewMenu"]');
  await page.click('#view-popup button[data-action="timeExtrude"]');
  await page.waitForFunction(() => (window.SENT_MESSAGES ?? []).some((m) => m.type === "timeExtrudeSeries"));
  await page.waitForFunction(() => document.querySelector('[data-action="timeExtrude"]')?.classList.contains("active"));
  check(requests.at(-1)?.scale === 1 && requests.at(-1)?.stride === 1, `View menu posted timeExtrudeSeries scale=1 stride=1 (${JSON.stringify(requests.at(-1))})`);
  await page.waitForTimeout(1200);
  const extruded = await stats();
  check(extruded !== base, `extruded scene changes rendered stats (${base.slice(0, 90)} -> ${extruded.slice(0, 90)})`);
  check(!(await shot()).equals(baseShot), "extruded scene changes the viewport image");
  await page.waitForFunction(() => {
    const saves = (window.SENT_MESSAGES ?? []).filter((m) => m.type === "viewLayersSave");
    return saves.length > 0 && JSON.stringify(saves.at(-1)?.view?.timeExtrude) === JSON.stringify({ scale: 1 });
  });
  check(true, "view sidecar save carries view.timeExtrude {scale:1}");

  // Picking a copy reports its source frame in the status message.
  await page.evaluate(() => document.getElementById("nav-fit")?.click());
  await page.waitForTimeout(800);
  await page.click('#toolbar button[data-action="inspect"]');
  const box = await page.$eval("#render-root", (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  let sourceFrame;
  for (const [fx, fy] of [[0.5, 0.5], [0.45, 0.45], [0.55, 0.55], [0.5, 0.4], [0.4, 0.5], [0.6, 0.5]]) {
    await page.mouse.click(box.x + box.w * fx, box.y + box.h * fy);
    await page.waitForTimeout(250);
    const text = await page.$eval("#message", (el) => el.textContent ?? "");
    const m = text.match(/Time extrude frame (\d+)/);
    if (m) {
      sourceFrame = Number(m[1]);
      break;
    }
  }
  check(sourceFrame !== undefined && sourceFrame >= 0 && sourceFrame <= 2, `picking an extruded copy reports its source frame (${sourceFrame})`);
  await page.click('#toolbar button[data-action="inspect"]');

  // Turning it off restores the original scene exactly and cancels any scan.
  await page.evaluate(() => document.getElementById("nav-fit")?.click());
  await page.waitForTimeout(500);
  await page.fill("#cmd-input", "timeExtrude off");
  await page.press("#cmd-input", "Enter");
  await page.waitForFunction(() => !document.querySelector('[data-action="timeExtrude"]')?.classList.contains("active"));
  await page.waitForTimeout(1000);
  check((await stats()) === base, "timeExtrude off restores the original stats");
  check((await sent("timeExtrudeSeriesCancel")).length >= 1, "timeExtrude off posts timeExtrudeSeriesCancel");
  await page.evaluate(() => document.getElementById("nav-fit")?.click());
  await page.waitForTimeout(700);
  // Compare to a fresh no-extrude shot taken after the second fit: turning the
  // second extrusion off must reproduce this viewport exactly.
  const restoredShot = await shot();
  await page.fill("#cmd-input", "timeExtrude scale=2 stride=1");
  await page.press("#cmd-input", "Enter");
  await page.waitForFunction(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "timeExtrudeSeries").length >= 2);
  check(requests.at(-1)?.scale === 2 && requests.at(-1)?.stride === 1, `command posted timeExtrudeSeries scale=2 stride=1 (${JSON.stringify(requests.at(-1))})`);
  await page.waitForTimeout(1200);
  check((await stats()) !== base, "scale=2 stride=1 renders an extruded scene");
  await page.waitForFunction(() => {
    const saves = (window.SENT_MESSAGES ?? []).filter((m) => m.type === "viewLayersSave");
    return saves.length > 0 && JSON.stringify(saves.at(-1)?.view?.timeExtrude) === JSON.stringify({ scale: 2, stride: 1 });
  });
  check(true, "view sidecar save carries view.timeExtrude {scale:2,stride:1}");
  await page.fill("#cmd-input", "timeExtrude off");
  await page.press("#cmd-input", "Enter");
  await page.waitForFunction(() => !document.querySelector('[data-action="timeExtrude"]')?.classList.contains("active"));
  await page.waitForTimeout(1000);
  await page.evaluate(() => document.getElementById("nav-fit")?.click());
  await page.waitForTimeout(700);
  const restoredAgain = await shot();
  check(restoredAgain.equals(restoredShot), "turning the second extrusion off restores the exact viewport image");
  check(errors.length === 0, `no page errors${errors.length ? ": " + errors.join("; ") : ""}`);
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(harnessDir, { recursive: true, force: true });
}
process.exit(failures.length ? 1 : 0);
