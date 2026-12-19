// Harness check for the view-only Mirror (roadmap item 24): `mirror` on doubles the displayed
// mesh (stats change, `_mirror` layers appear), posts no applyOp/save, a pick on a mirrored copy
// names its source node (view only), and `mirror off` restores the original scene.
// Run (after `npm run compile`):
//   NODE_PATH=/tmp/pw/node_modules CHROMIUM_PATH=... node scripts/screenshots/check-mirror-view.mjs
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
// Build a harness over the small axisymmetric rectangle fixture so the copy
// is visible and pickable without loading the default multi-thousand-cell arch.
execFileSync("node", [path.join(process.cwd(), "scripts", "screenshots", "build-harness.mjs")], {
  env: {
    ...process.env,
    HARNESS_MESH: path.join(process.cwd(), "src", "test", "fixtures", "mdpa", "axisym_rect.mdpa"),
  },
  stdio: "pipe",
});
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
const fail = (m) => { throw new Error(m); };
const stats = () => page.$eval("#stats", (el) => el.textContent ?? "");
const outline = () => page.$eval("#outline", (el) => el.textContent ?? "");
const run = async (t) => { await page.fill("#cmd-input", t); await page.press("#cmd-input", "Enter"); await page.waitForTimeout(1500); };
try {
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, { timeout: 30000 });
  await page.waitForTimeout(800);
  const before = { stats: await stats(), outline: await outline() };
  await page.evaluate(() => { window.SENT_MESSAGES = []; });
  await run("mirror axis=x side=min");
  const on = { stats: await stats(), outline: await outline() };
  if (on.stats === before.stats) fail("stats did not change after mirror on");
  if (!/_mirror/.test(on.outline)) fail("no _mirror layers in the outline");
  const sent = await page.evaluate(() => window.SENT_MESSAGES ?? []);
  const bad = sent.filter((m) => /^(applyOp|applyBatch|menuSave|menuExport)/.test(m.type));
  if (bad.length) fail("mirror posted an edit/save message: " + JSON.stringify(bad));
  console.log("ok: mirror on doubles the scene and posts no edit");
  // Frame the expanded mesh from the front, turn Inspect on, and sweep clicks
  // until one lands on a mirrored copy. The toast must name its source node,
  // and the source id must lie in the original mesh's 9-node range.
  await run("view front");
  await run("reset");
  if (!(await page.$eval('#toolbar button[data-action="inspect"]', (el) => el.classList.contains("active")))) {
    await page.click('#toolbar button[data-action="inspect"]');
  }
  const box = await page.$eval("#render-root", (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let sourceNodeNamed = false;
  let copyToast = "";
  for (let iy = 0; iy < 8 && !sourceNodeNamed; iy++) for (let ix = 0; ix < 12 && !sourceNodeNamed; ix++) {
    await page.mouse.click(box.x + box.w * (0.25 + ix * 0.045), box.y + box.h * (0.25 + iy * 0.06));
    await page.waitForTimeout(60);
    const msg = await page.$eval("#message", (el) => el.textContent ?? "");
    if (!/^Symmetry copy of /.test(msg)) continue;
    copyToast = msg;
    if (/Symmetry copy of node \d+ \(view only\)/.test(msg)) {
      const id = Number(msg.match(/node (\d+)/)?.[1]);
      if (id >= 1 && id <= 9) sourceNodeNamed = true;
    } else {
      const m = msg.match(/source node (\d+)/);
      if (m && Number(m[1]) >= 1 && Number(m[1]) <= 9) sourceNodeNamed = true;
    }
  }
  if (!sourceNodeNamed) {
    const panel = await page.$eval("#inspect-panel", (el) => (el.textContent ?? "").slice(0, 240));
    fail(`no mirrored copy pick named its source node (last toast: ${JSON.stringify(copyToast)}, panel: ${JSON.stringify(panel)})`);
  }
  console.log("ok: a pick on a mirrored copy names its source node:", copyToast);
  await run("mirror off");
  const off = { stats: await stats(), outline: await outline() };
  if (off.stats !== before.stats || /_mirror/.test(off.outline)) fail("mirror off did not restore the scene: " + JSON.stringify({b: before.stats.slice(0,200), o: off.stats.slice(0,200), mir: /_mirror/.test(off.outline), echo: await page.$eval("#cmd-echo", (e) => e.textContent)}));
  console.log("ok: mirror off restores the original scene");
  if (pageErrors.length) fail("page errors: " + pageErrors.join("; "));
} finally {
  await browser.close();
}
