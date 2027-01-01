// Chromium check for Edit ▸ Sew open borders: two shells meshed with different
// spacing along a curved seam. Finds the pairs, looks at the drawn borders,
// picks one and applies. `src/test/sewBorders.test.ts` checks the joining.
//
//   npm run compile && npm run build:tests
//   node scripts/screenshots/check-sew-borders.mjs [--shot <file.png>]
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require("playwright");
const { parseMeshFile } = require(path.join(ROOT, "out", "parser", "meshFileParser"));
const { sewBorders } = require(path.join(ROOT, "out", "parser", "sewBorders"));

const points = [], cells = [];
const patch = (nx, ny, at) => {
  const first = points.length;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) points.push(at(i / nx, j / ny).join(" "));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = first + j * (nx + 1) + i;
    cells.push(`3 ${a} ${a + 1} ${a + nx + 2}`, `3 ${a} ${a + nx + 2} ${a + nx + 1}`);
  }
};
// A half pipe with a flange 0.04 away, and a second length of pipe meshed more coarsely.
const pipe = (z0, z1) => (u, v) => [Math.cos(u * Math.PI), Math.sin(u * Math.PI), z0 + v * (z1 - z0)];
patch(12, 6, pipe(0, 2));
patch(19, 3, (u, v) => [(1 + v * 0.8) * Math.cos(u * Math.PI), (1 + v * 0.8) * Math.sin(u * Math.PI), 2.04]);
patch(8, 4, pipe(-1, 0));
const text = `# vtk DataFile Version 3.0\nshells\nASCII\nDATASET UNSTRUCTURED_GRID\nPOINTS ${points.length} double\n${points.join("\n")}\nCELLS ${cells.length} ${cells.length * 4}\n${cells.join("\n")}\nCELL_TYPES ${cells.length}\n${cells.map(() => 5).join("\n")}\n`;
const mesh = path.join(ROOT, "out", "sew-borders.vtk");
fs.writeFileSync(mesh, text);
execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], { env: { ...process.env, HARNESS_MESH: mesh }, stdio: "pipe" });

const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: process.argv.includes("--shot") ? 2 : 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
await page.waitForTimeout(3500);
const shot = process.argv.indexOf("--shot");
const click = (selector) => page.evaluate((s) => document.querySelector(s).click(), selector);
const note = () => page.locator("#sew-note").innerText();
const last = () => page.evaluate(() => window.SENT_MESSAGES.filter((m) => m.type === "applyOp").at(-1));

await click("#sew-form .edit-form-title");
await page.locator("#sew-form").scrollIntoViewIfNeeded();
await page.fill("#sew-tol", "zero");
await click("#sew-find");
assert.match(await note(), /above zero/);
await page.fill("#sew-tol", "0.001");
await click("#sew-find");
assert.match(await page.locator("#sew-pairs label").innerText(), /cannot be joined/, "a few nodes coincide, the rest are farther apart");
assert.equal(await page.locator("#sew-pairs input").isChecked(), false);

await page.fill("#sew-tol", "0.06");
await click("#sew-find");
const rows = page.locator("#sew-pairs label");
assert.equal(await rows.count(), 2);
assert.match((await rows.allInnerTexts()).join("; "), /13 and 9 nodes, gap 0\.0\d+.*13 and 20 nodes, gap 0\.04/);
await page.waitForTimeout(400);
if (shot > 0) {
  await page.evaluate(() => {
    for (const label of ["Rotate left", "Rotate left", "Rotate up", "Rotate up"]) {
      const b = document.querySelector(`#nav-controls button[aria-label="${label}"]`);
      b?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    }
    document.getElementById("nav-fit")?.click();
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: process.argv[shot + 1] });
}
await rows.nth(1).locator("input").click();
await page.selectOption("#sew-fixed", "middle");
await click('#sew-form [data-op="sewBorders"]');
assert.deepEqual(await last(), { type: "applyOp", op: "sewBorders", fixed: "middle", tolerance: 0.06, pairs: [1] });
await rows.nth(0).locator("input").click();
await click('#sew-form [data-op="sewBorders"]');
assert.match(await note(), /at least one pair/);
// Another gap makes the list out of date.
await page.fill("#sew-tol", "0.05");
assert.equal(await rows.count(), 0);

const joined = sewBorders(await parseMeshFile(mesh), { tolerance: 0.06 });
assert.equal(joined.joined, 2);
assert.deepEqual(errors, []);
console.log("sew-borders: OK");
await browser.close();
