// Chromium check for Mesh Modification ▸ Insert crack: the outline follows the
// fields, bad input is explained, and Apply sends the operation. The cut is
// checked by `src/test/insertCrack.test.ts`.
//
//   npm run compile && npm run build:tests
//   node scripts/screenshots/check-insert-crack.mjs [--shot <file.png>]
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require("playwright");

// A 4 × 2 × 1 block of tetrahedra.
const [nx, ny, nz] = [8, 4, 2];
const id = (i, j, k) => i + (nx + 1) * (j + (ny + 1) * k);
const points = [], cells = [];
for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) points.push(`${i / 2} ${j / 2} ${k / 2}`);
for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (const [p, odd] of [[[0, 1, 2], 0], [[0, 2, 1], 1], [[1, 0, 2], 1], [[1, 2, 0], 0], [[2, 0, 1], 0], [[2, 1, 0], 1]]) {
  const c = [i, j, k], t = [id(...c)];
  for (const a of p) { c[a]++; t.push(id(...c)); }
  if (odd) [t[1], t[2]] = [t[2], t[1]];
  cells.push(`4 ${t.join(" ")}`);
}
const mesh = path.join(ROOT, "out", "insert-crack.vtk");
fs.writeFileSync(mesh, `# vtk DataFile Version 3.0\nblock\nASCII\nDATASET UNSTRUCTURED_GRID\nPOINTS ${points.length} double\n${points.join("\n")}\nCELLS ${cells.length} ${cells.length * 5}\n${cells.join("\n")}\nCELL_TYPES ${cells.length}\n${cells.map(() => 10).join("\n")}\n`);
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
const note = () => page.locator("#crack-note").innerText();
const last = () => page.evaluate(() => window.SENT_MESSAGES.filter((m) => m.type === "applyOp").at(-1));

await click('.sb-subsection[data-subsection="topology"] .sb-subsection-header');
await click("#crack-form .edit-form-title");
await page.waitForTimeout(300);
await page.locator("#crack-form").scrollIntoViewIfNeeded();
assert.deepEqual(await page.evaluate(() => ["x", "y", "z"].map((k) => document.getElementById(`crack-c-${k}`).value)), ["2", "1", "0.5"], "starts at the middle of the part");
assert.equal(await page.inputValue("#crack-a"), "0.1");
assert.match(await note(), /drawn in orange/);

await page.fill("#crack-size", "0.09");
assert.match(await note(), /too large for a crack this small/);
await page.fill("#crack-size", "small");
assert.match(await note(), /numbers only/);
await page.fill("#crack-size", "0.05");
for (const [k, v] of [["n-x", "1"], ["n-z", "0"], ["d-x", "0"], ["d-y", "1"], ["a", "0.5"], ["b", "0.3"]]) await page.fill(`#crack-${k}`, v);
assert.match(await note(), /drawn in orange/);
if (shot > 0) {
  await page.evaluate(() => {
    for (const label of ["Rotate left", "Rotate left", "Rotate up"]) {
      document.querySelector(`#nav-controls button[aria-label="${label}"]`)?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    }
    document.getElementById("nav-fit")?.click();
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: process.argv[shot + 1] });
}
await click('[data-op="insertCrack"]');
assert.deepEqual(await last(), { type: "applyOp", op: "insertCrack", shape: "ellipse", center: [2, 1, 0.5], normal: [1, 0, 0], direction: [0, 1, 0], size: 0.05, a: 0.5, b: 0.3 });

await page.selectOption("#crack-shape", "straight");
assert.equal(await page.locator("#crack-lengths").isVisible(), false, "a straight front has no lengths");
await page.fill("#crack-d-y", "0");
assert.match(await note(), /needs a direction/);
const before = await page.evaluate(() => window.SENT_MESSAGES.length);
await click('[data-op="insertCrack"]');
assert.equal(await page.evaluate(() => window.SENT_MESSAGES.length), before, "nothing is sent while it cannot run");
await click("#crack-form .edit-form-title");
assert.deepEqual(errors, []);
console.log("insert-crack: OK");
await browser.close();
