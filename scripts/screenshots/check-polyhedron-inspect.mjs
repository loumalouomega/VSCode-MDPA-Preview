// Harness check for the polyhedral Inspect line (roadmap item 10): a picked tetrahedron
// that came from decomposing a read polyhedron names that polyhedron in Inspect
// ("Polyhedron #1 (decomposed into N tetrahedra)"). The fixture is a single unit-cube
// polyhedron, so any successful pick on the fitted cube qualifies; the sweep is bounded
// and asserts rather than notes.
//   npm run compile && npm run build:tests
//   HARNESS_MESH=src/test/fixtures/vtk/polyhedron_cube.vtu node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core> CHROMIUM_PATH=<chromium> node scripts/screenshots/check-polyhedron-inspect.mjs
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const fail = (m) => { throw new Error(m); };

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
try {
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { window.SENT_MESSAGES = []; });

  await page.click('#toolbar button[data-action="inspect"]');
  await page.waitForSelector("#inspect-panel", { state: "visible", timeout: 5000 });
  const box = await page.$eval("#render-root", (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let found = false;
  for (let i = 0; i < 7 && !found; i++) {
    for (let j = 0; j < 7 && !found; j++) {
      await page.mouse.click(box.x + box.w * (0.35 + i * 0.05), box.y + box.h * (0.35 + j * 0.05));
      await page.waitForTimeout(150);
      found = await page.evaluate(() => /decomposed into \d+ tetrahedra/.test(document.getElementById("inspect-panel")?.textContent ?? ""));
    }
  }
  if (!found) fail("no pick landed on a decomposed tetrahedron in the sweep");
  const text = await page.$eval("#inspect-panel", (e) => e.textContent ?? "");
  if (!/Polyhedron#1/.test(text)) fail("polyhedron line missing: " + text.slice(0, 300));
  console.log("ok:", text.match(/Polyhedron#1 \(decomposed into \d+ tetrahedra\)/)?.[0]);
  const sent = await page.evaluate(() => window.SENT_MESSAGES ?? []);
  const bad = sent.filter((x) => /^(applyOp|applyBatch|menuSave)/.test(x.type));
  if (bad.length) fail("posted an edit/save message: " + JSON.stringify(bad));
  if (pageErrors.length) fail("page errors: " + pageErrors.join("; "));
} finally {
  await browser.close();
}
