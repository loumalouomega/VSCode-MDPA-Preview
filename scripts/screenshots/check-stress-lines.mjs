// Chromium check for stress lines in the Streamlines panel: a plate with a hole
// under tension, traced by the real core and drawn by the real webview.
// `src/test/stressLines.test.ts` checks the lines themselves.
//
//   npm run compile && npm run build:tests
//   node scripts/screenshots/check-stress-lines.mjs [--shot <file.png>]
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require("playwright");
const { runMeshAnalysis } = require(path.join(ROOT, "out", "meshAnalysis.js"));
const { parseMeshFile } = require(path.join(ROOT, "out", "parser", "meshFileParser"));

// Rings from a hole of radius 1 to a square of half-side 5, with the exact stress of a wide plate pulled along x.
const [NT, NR] = [96, 24];
const points = [], stress = [], cells = [];
for (let j = 0; j <= NR; j++) for (let i = 0; i < NT; i++) {
  const a = (2 * Math.PI * i) / NT, r = 1 + (5 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) - 1) * (j / NR) ** 1.5;
  const k = 1 / (r * r), [c2, s2, c, s] = [Math.cos(2 * a), Math.sin(2 * a), Math.cos(a), Math.sin(a)];
  const rr = (1 - k) / 2 + ((1 - 4 * k + 3 * k * k) / 2) * c2, tt = (1 + k) / 2 - ((1 + 3 * k * k) / 2) * c2, rt = (-(1 + 2 * k - 3 * k * k) / 2) * s2;
  points.push(`${r * c} ${r * s} 0`);
  stress.push(`${rr * c * c + tt * s * s - 2 * rt * c * s} ${rr * s * s + tt * c * c + 2 * rt * c * s} ${(rr - tt) * c * s + rt * (c * c - s * s)}`);
  if (j < NR) cells.push(`4 ${j * NT + i} ${j * NT + ((i + 1) % NT)} ${(j + 1) * NT + ((i + 1) % NT)} ${(j + 1) * NT + i}`);
}
const mesh = path.join(ROOT, "out", "stress-lines.vtk");
fs.writeFileSync(mesh, `# vtk DataFile Version 3.0\nplate\nASCII\nDATASET UNSTRUCTURED_GRID\nPOINTS ${points.length} double\n${points.join("\n")}\nCELLS ${cells.length} ${cells.length * 5}\n${cells.join("\n")}\nCELL_TYPES ${cells.length}\n${cells.map(() => 9).join("\n")}\nPOINT_DATA ${points.length}\nFIELD FieldData 1\nCAUCHY_STRESS_TENSOR 3 ${points.length} double\n${stress.join("\n")}\n`);
execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], { env: { ...process.env, HARNESS_MESH: mesh }, stdio: "pipe" });

const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: process.argv.includes("--shot") ? 2 : 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
await page.waitForTimeout(3500);
await page.evaluate(() => document.querySelector('#advanced-popup [data-action="streamlines"]').click());

const panel = page.locator("#streamline-panel");
const choices = () => page.evaluate(() => [...document.querySelectorAll("#streamline-panel select")].map((s) => s.value));
assert.deepEqual((await choices()).slice(0, 4), ["stress", "CAUCHY_STRESS_TENSOR", "both", "mesh"], "a mesh with only a stress field opens on stress lines, spread over the mesh");
assert.match(await panel.innerText(), /They show direction only/);
await panel.getByRole("button", { name: "Trace", exact: true }).click();
const request = await page.evaluate(() => window.SENT_MESSAGES.filter((m) => m.kind === "streamlines").at(-1));
assert.equal(request.stress, "both");
assert.deepEqual(request.seeds, { kind: "mesh", count: 100 });

const model = await parseMeshFile(mesh);
const reply = await runMeshAnalysis(request, model, {});
assert.match(reply.summary, /^\d+ tension lines and \d+ compression lines? of "CAUCHY_STRESS_TENSOR" from \d+ seeds/);
await page.evaluate((r) => {
  const s = r.streamlines;
  window.dispatchEvent(new MessageEvent("message", { data: { ...r, streamlines: { ...s, points: Float32Array.from(s.points), lines: Uint32Array.from(s.lines), speed: Float32Array.from(s.speed) } } }));
}, { ...reply, streamlines: { ...reply.streamlines, points: [...reply.streamlines.points], lines: [...reply.streamlines.lines], speed: [...reply.streamlines.speed], termination: [] } });
await page.waitForTimeout(1500);
assert.match(await panel.innerText(), /tension lines and/);
const shot = process.argv.indexOf("--shot");
if (shot > 0) await page.screenshot({ path: process.argv[shot + 1] });
await panel.getByRole("button", { name: "Export…" }).click();
const exported = await page.evaluate(() => window.SENT_MESSAGES.filter((m) => m.type === "menuExportDerived").at(-1));
assert.deepEqual([exported.derive.kind, exported.derive.stress], ["streamlines", "both"]);
assert.deepEqual(errors, []);
await browser.close();
console.log(`check-stress-lines: OK. ${reply.summary}`);
