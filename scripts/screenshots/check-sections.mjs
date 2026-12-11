// Chromium check for roadmap item 59 (shell slabs, beam profiles, local axes).
//
// Drives the real webview bundle in the harness on a plate-plus-frame mesh and
// asserts: the Shells panel opens with 1 face and toggles a slab that draws
// pixels; the Beams panel names the rectangular and I-beam profiles (not just
// circles); the Local axes panel opens and its glyph layer draws without page
// or console errors.
//
//   npm run compile
//   HARNESS_MESH=src/test/fixtures/mdpa/sections_shell_beam.mdpa \
//     node scripts/screenshots/build-harness.mjs
//   PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers NODE_PATH=<dir with playwright-core> \
//     node scripts/screenshots/check-sections.mjs
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require("playwright-core");

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};

const browser = await chromium.launch({
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const problems = [];
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") problems.push(`console: ${m.text()}`);
});
await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
await page.waitForTimeout(4000);

const openPanel = async (action) => {
  await page.evaluate((a) => {
    document
      .querySelector(`#advanced-popup button[data-action="${a}"]`)
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }, action);
  await page.waitForTimeout(800);
};
await page.evaluate(() => document.getElementById("nav-fit")?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
await page.waitForTimeout(1500);

// The fixture is a flat plate: the default side-on camera looks along the
// slab's extrusion, so even a correct slab adds no silhouette. Tilt to a
// 3/4 angle first (a modest drag is enough: +34k lit pixels at ex1).
const rootBox = await page.$eval("#render-root", (e) => {
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
await page.mouse.move(rootBox.x + rootBox.w * 0.5, rootBox.y + rootBox.h * 0.5);
await page.mouse.down();
await page.mouse.move(rootBox.x + rootBox.w * 0.5 + 120, rootBox.y + rootBox.h * 0.5 - 80, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(1500);

// Lit pixels in the viewport: anything not the scene background colour.
async function litPixels() {
  const shot = await page.screenshot({ clip: { x: 760, y: 110, width: 900, height: 820 } });
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const bg = [d[0], d[1], d[2]];
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 40) n++;
    }
    return n;
  }, shot.toString("base64"));
}

const panelText = async (id) =>
  page.evaluate((pid) => {
    const el = document.getElementById(pid);
    return { open: el && getComputedStyle(el).display !== "none", text: el?.textContent ?? "" };
  }, id);

// Shells: one THICKNESS face, slab draws.
await openPanel("shells");
const shells = await panelText("shell-panel");
check(shells.open, "shell panel is open");
check(/1 shell face/.test(shells.text), `shell panel counts the plate (${JSON.stringify(shells.text.slice(0, 120))})`);
const plain = await litPixels();
await page.evaluate(() => {
  [...document.querySelectorAll("#shell-panel .panel-btn")]
    .find((b) => b.textContent === "Show slabs")
    ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
await page.waitForTimeout(1500);
const slabbed = await litPixels();
check(slabbed > plain, `slab draws pixels (${plain} -> ${slabbed})`);

// Beams: the fixture names RECT and I profiles, so the summary must not read circular-only.
await openPanel("beams");
const beams = await panelText("beam-panel");
check(beams.open, "beam panel is open");
check(/rectangular/i.test(beams.text), "beam panel names the rectangular profile");
check(/I-beam/i.test(beams.text), "beam panel names the I-beam profile");

// Local axes: opens with anchors (not the empty note), draws, and a 90°
// LOCAL_AXIS_2 would rotate the glyphs (the frame math itself is pinned in
// sections.test.ts). The slab is switched back off first so the axes pixels
// are the axes' own, not the slab's.
await page.evaluate(() => {
  [...document.querySelectorAll("#shell-panel .panel-btn")]
    .find((b) => b.textContent === "Show slabs")
    ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
await page.waitForTimeout(800);
await openPanel("axes");
const axes = await panelText("axes-panel");
check(axes.open, "axes panel is open");
check(/anchors/.test(axes.text), `axes panel names its anchors (${JSON.stringify(axes.text.slice(0, 120))})`);
const noAxes = await litPixels();
await page.evaluate(() => {
  [...document.querySelectorAll("#axes-panel .panel-btn")]
    .find((b) => b.textContent === "Show axes")
    ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
await page.waitForTimeout(1500);
const axised = await litPixels();
check(axised > noAxes, `axes glyphs draw (${noAxes} -> ${axised})`);

check(problems.length === 0, `no page errors or console errors${problems.length ? ": " + problems.join(" | ") : ""}`);
await browser.close();
if (failures.length) process.exit(1);
