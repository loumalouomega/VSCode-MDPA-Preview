// Chromium check for the round or box cut: a block with an hole whose
// stress is that of a pressurised hole. Picks the hole by clicking it, colours
// the cut, reads the unrolled plot and exports.
// `src/test/roundFace.test.ts` and `shapeCut.test.ts` check the geometry.
//
//   npm run compile && npm run build:tests
//   node scripts/screenshots/check-shape-cut.mjs [--shot <file.png>]
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require("playwright");

// Rings from a hole of radius 1 around the z axis to a square of half-side 3, three deep.
const [NT, NR, NZ] = [48, 10, 8];
const at = (i, j, k) => k * (NR + 1) * NT + (j % NT) * (NR + 1) + i;
const points = [], values = [], cells = [];
for (let k = 0; k <= NZ; k++) for (let j = 0; j < NT; j++) for (let i = 0; i <= NR; i++) {
  const a = (2 * Math.PI * j) / NT, r = 1 + (3 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) - 1) * (i / NR) ** 1.4;
  points.push(`${r * Math.cos(a)} ${r * Math.sin(a)} ${(k * 3) / NZ}`);
  values.push(((1 + Math.cos(2 * a)) / (r * r)) * (0.4 + (0.6 * k) / NZ));
}
for (let k = 0; k < NZ; k++) for (let j = 0; j < NT; j++) for (let i = 0; i < NR; i++) {
  cells.push(`8 ${[at(i, j, k), at(i + 1, j, k), at(i + 1, j + 1, k), at(i, j + 1, k), at(i, j, k + 1), at(i + 1, j, k + 1), at(i + 1, j + 1, k + 1), at(i, j + 1, k + 1)].join(" ")}`);
}
const mesh = path.join(ROOT, "out", "shape-cut.vtk");
fs.writeFileSync(mesh, `# vtk DataFile Version 3.0\nblock\nASCII\nDATASET UNSTRUCTURED_GRID\nPOINTS ${points.length} double\n${points.join("\n")}\nCELLS ${cells.length} ${cells.length * 9}\n${cells.join("\n")}\nCELL_TYPES ${cells.length}\n${cells.map(() => 12).join("\n")}\nPOINT_DATA ${points.length}\nSCALARS VON_MISES double 1\nLOOKUP_TABLE default\n${values.join("\n")}\n`);
execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], { env: { ...process.env, HARNESS_MESH: mesh }, stdio: "pipe" });

const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: process.argv.includes("--shot") ? 2 : 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
await page.waitForTimeout(3500);
const shot = process.argv.indexOf("--shot");
const save = async (suffix) => { if (shot > 0) await page.screenshot({ path: process.argv[shot + 1].replace(/\.png$/, `${suffix}.png`) }); };

await page.evaluate(() => document.querySelector('#toolbar button[data-action="field"]').click());
await page.waitForTimeout(500);
await page.evaluate(() => document.querySelector('#advanced-popup [data-action="shapeCut"]').click());
const panel = page.locator("#shape-cut-panel");
await page.waitForTimeout(800);
assert.match(await panel.innerText(), /Cut \d+ triangle\(s\) on cylinder surface/, "opens with a cut through the middle");
await save("-open");

// Click inside the hole: try points around the middle of the view until one lands on the round face.
await panel.getByRole("button", { name: "Pick a round face" }).click();
await page.waitForTimeout(400);
await save("-pick");
const view = await page.locator("#vtk-sub").boundingBox();
let picked = false;
for (let ring = 0; ring < 14 && !picked; ring++) for (let a = 0; a < 8 && !picked; a++) {
  await page.mouse.click(view.x + view.width / 2 + ring * 14 * Math.cos((a * Math.PI) / 4), view.y + view.height / 2 + ring * 14 * Math.sin((a * Math.PI) / 4));
  await page.waitForTimeout(120);
  picked = /Hole of radius 1\.0000/.test(await panel.innerText());
}
assert.ok(picked, `the hole was found by clicking it: ${await panel.innerText()}`);
const read = (label) => panel.getByLabel(label, { exact: true }).inputValue();
assert.deepEqual([await read("Axis X"), await read("Axis Y"), await read("Axis Z")], ["0", "0", "1"]);
assert.equal(await read("Point on axis X"), "0");
await panel.getByLabel("Radius", { exact: true }).fill("1.1");
await panel.getByLabel("Radius", { exact: true }).press("Enter");
await page.waitForTimeout(600);
const middle = [view.x + view.width / 2, view.y + view.height / 2];
await page.mouse.move(...middle);
await page.mouse.down();
await page.mouse.move(middle[0] + 110, middle[1] + 60, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(400);
await save("");

// The plot reads the exact field: (1 + cos 2a) / r^2 * (0.4 + 0.2 z), with 0 degrees along +X.
const plot = await page.locator(".shape-cut-plot").boundingBox();
await page.mouse.move(plot.x + 44 + (plot.width - 52) / 2, plot.y + 6 + (170 - 34) / 2);
const text = await page.locator(".shape-cut-readout").innerText();
const value = Number(text.split(":")[1]);
assert.match(text, /^180°/);
assert.ok(Math.abs(value - (2 / 1.21) * 0.7) < 0.03, `the plot reads ${text}`);

await panel.getByRole("button", { name: "Export…" }).click();
const exported = await page.evaluate(() => window.SENT_MESSAGES.filter((m) => m.type === "menuExportDerived").at(-1));
assert.deepEqual([exported.derive.kind, exported.derive.shape.kind, exported.derive.mode], ["slice", "cylinder", "surface"]);
assert.ok(Math.abs(exported.derive.shape.radius - 1.1) < 1e-9);

for (const kind of ["sphere", "box"]) {
  await panel.getByLabel("Shape", { exact: true }).selectOption(kind);
  await page.waitForTimeout(500);
  assert.match(await panel.innerText(), new RegExp(`Cut \\d+ triangle\\(s\\) on ${kind} surface`));
  await save(`-${kind}`);
}
await panel.getByTitle("Close").click();
await page.waitForTimeout(500);
await save("-closed");
assert.deepEqual(errors, []);
await browser.close();
console.log("check-shape-cut: OK");
