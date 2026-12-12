// Browser check for roadmap item 91's follower camera: picking a node in
// Inspect offers "Follow this node" once a timeline exists; following states
// itself in the status bar; stepping to a frame where the node moved
// translates the camera by the node delta (the node stays at its screen
// point); a manual camera move stops following.
//
// Run after `npm run compile`, `npm run build:tests` and:
//   HARNESS_SCENE=panefields node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core>/node_modules node scripts/screenshots/check-follow-camera.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");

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
const fail = (m) => { throw new Error(m); };

async function openPage() {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, { timeout: 30000 });
  await page.waitForTimeout(800);
  return page;
}
const hostSends = (page, msg) => page.evaluate((m) => window.postMessage(m, "*"), msg);

function modelWith(nodeIds, coords) {
  return {
    nodeCount: nodeIds.length,
    nodeIds,
    coords,
    blocks: [{
      kind: "Elements", name: "Tri", vtkCellType: 5, count: 1, stride: 3,
      entityIds: [1], connectivity: nodeIds.slice(0, 3),
    }],
    subModelParts: [], fields: [], diagnostics: [], is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
    meta: [],
  };
}

try {
  const page = await openPage();
  await hostSends(page, { type: "viewLayers", layers: [] });
  await page.waitForTimeout(600);
  // A two-step timeline enables the Follow entry (it needs a series to follow).
  await hostSends(page, { type: "vtkGroup", group: { steps: ["0", "1"] } });
  await page.waitForTimeout(300);
  // Frame 0: a lone triangle. Typed arrays survive the harness postMessage.
  await page.evaluate(() => {
    const model = {
      nodeCount: 3, nodeIds: new Int32Array([1, 2, 3]),
      coords: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
      blocks: [{
        kind: "Elements", name: "Tri", vtkCellType: 5, count: 1, stride: 3,
        entityIds: new Int32Array([1]), connectivity: new Int32Array([1, 2, 3]),
      }],
      subModelParts: [], fields: [], diagnostics: [], is3D: true,
      bounds: { min: [0, 0, 0], max: [10, 10, 0] }, meta: [],
    };
    window.postMessage({ type: "vtkFrame", frameIndex: 0, totalFrames: 2, stepLabel: "0", model }, "*");
  });
  await page.waitForTimeout(1200);
  // Frame the triangle: the previous scene's camera framed a 10x10x4 grid.
  await page.click("#nav-fit");
  await page.waitForTimeout(600);

  // Pick a node in Inspect.
  await page.click('#toolbar button[data-action="inspect"]');
  const box = await page.$eval("#render-root", (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  for (const [fx, fy] of [[0.5, 0.5], [0.4, 0.4], [0.6, 0.6], [0.45, 0.55]]) {
    await page.mouse.click(box.x + box.w * fx, box.y + box.h * fy);
    await page.waitForTimeout(500);
    if (await page.evaluate(() => document.querySelectorAll("#inspect-panel .inspect-section").length)) break;
  }
  const nodeId = await page.evaluate(() => {
    const s = [...document.querySelectorAll("#inspect-panel .inspect-section")].map((e) => e.textContent ?? "").find((t) => t.startsWith("Nearest node"));
    return s ? Number(s.replace(/\D+/g, "")) : undefined;
  });
  if (!nodeId) fail("the pick did not resolve to a node");

  const followBtn = await page.evaluate(() => {
    const b = [...document.querySelectorAll("#inspect-panel button")].find((e) => (e.textContent ?? "").includes("Follow this node"));
    return b ? b.textContent : undefined;
  });
  if (!followBtn) fail("no Follow this node button with a two-step timeline");

  // Start following: the status bar states it.
  await page.evaluate(() => {
    [...document.querySelectorAll("#inspect-panel button")].find((e) => (e.textContent ?? "").includes("Follow this node"))?.click();
  });
  await page.waitForTimeout(400);
  const status = await page.$eval("#sb-follow", (el) => ({ hidden: el.hidden, text: el.textContent }));
  if (status.hidden || !status.text.includes(String(nodeId))) fail(`status bar does not state following: ${JSON.stringify(status)}`);

  const before = await page.evaluate(() => window.__followProbe?.());
  if (!before) fail("follow probe reports nothing while following");

  // Frame 1: the followed node moves +0.5 in x, the others stay.
  await page.evaluate((id) => {
    const coords = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]);
    const idx = [1, 2, 3].indexOf(id);
    if (idx >= 0) coords[idx * 3] += 0.5;
    const model = {
      nodeCount: 3, nodeIds: new Int32Array([1, 2, 3]), coords,
      blocks: [{
        kind: "Elements", name: "Tri", vtkCellType: 5, count: 1, stride: 3,
        entityIds: new Int32Array([1]), connectivity: new Int32Array([1, 2, 3]),
      }],
      subModelParts: [], fields: [], diagnostics: [], is3D: true,
      bounds: { min: [0, 0, 0], max: [10.5, 10, 0] }, meta: [],
    };
    window.postMessage({ type: "vtkFrame", frameIndex: 1, totalFrames: 2, stepLabel: "1", model }, "*");
  }, nodeId);
  await page.waitForTimeout(1200);

  const after = await page.evaluate(() => window.__followProbe?.());
  if (!after) fail("following stopped on a plain frame step");
  const dx = after.camera.position[0] - before.camera.position[0];
  const dy = after.camera.position[1] - before.camera.position[1];
  const dz = after.camera.position[2] - before.camera.position[2];
  if (Math.abs(dx - 0.5) > 1e-6 || Math.abs(dy) > 1e-6 || Math.abs(dz) > 1e-6) {
    fail(`camera did not translate with the node: delta ${JSON.stringify([dx, dy, dz])}, expected [0.5, 0, 0]`);
  }
  const fdx = after.camera.focalPoint[0] - before.camera.focalPoint[0];
  if (Math.abs(fdx - 0.5) > 1e-6) fail(`focal point did not translate with the node: ${fdx}`);
  if (Math.hypot(after.x - before.x, after.y - before.y) > 1) {
    fail(`followed node moved on screen: (${before.x},${before.y}) -> (${after.x},${after.y})`);
  }

  // A manual camera move stops following.
  await page.click("#nav-reset");
  await page.waitForTimeout(400);
  const stopped = await page.evaluate(() => window.__followProbe?.());
  if (stopped !== undefined) fail("a manual camera move did not stop following");
  const cleared = await page.$eval("#sb-follow", (el) => el.hidden);
  if (!cleared) fail("status bar still states following after a manual move");

  if (page.errors.length) fail(`page errors: ${page.errors.join("; ")}`);
  await page.close();
  console.log("check-follow-camera: OK");
} catch (e) {
  console.error("check-follow-camera FAILED:", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
