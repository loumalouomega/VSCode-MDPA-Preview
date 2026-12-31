// Chromium check for the Stress intensity panel: a block with an edge crack
// carrying the exact displacements around a crack tip, K = 2. The answers come
// from the built analysis, fed back as the host would.
// `src/test/crackIntensity.test.ts` checks the numbers.
//
//   npm run compile && npm run build:tests
//   node scripts/screenshots/check-crack-intensity.mjs [--shot <file.png>] [--mesh <solved.mdpa> <E>]
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require("playwright");
const { parseMdpa } = require(path.join(ROOT, "out/parser/mdpaParser.js"));
const { insertCrack } = require(path.join(ROOT, "out/parser/insertCrack.js"));
const { writeMdpaTs: writeMdpa } = require(path.join(ROOT, "out/parser/writers/mdpaWriter.js"));
const { runMeshAnalysis } = require(path.join(ROOT, "out/meshAnalysis.js"));

const given = process.argv.indexOf("--mesh");
let file = given > 0 ? process.argv[given + 1] : path.join(ROOT, "out", "crack-intensity.mdpa");
const young = given > 0 ? Number(process.argv[given + 2]) : 1000;
if (given < 0) {
  const [nx, ny, nz] = [8, 4, 8], nodes = [], tets = [];
  const id = (i, j, k) => 1 + i + (nx + 1) * (j + (ny + 1) * k);
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) nodes.push(`${id(i, j, k)} ${i / 4 - 1} ${j / 4} ${k / 4 - 1}`);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (const [p, odd] of [[[0, 1, 2], 0], [[0, 2, 1], 1], [[1, 0, 2], 1], [[1, 2, 0], 0], [[2, 0, 1], 0], [[2, 1, 0], 1]]) {
    const c = [i, j, k], t = [id(...c)];
    for (const a of p) { c[a]++; t.push(id(...c)); }
    if (odd) [t[1], t[2]] = [t[2], t[1]];
    tets.push(`${tets.length + 1} 1 ${t.join(" ")}`);
  }
  const block = parseMdpa(`Begin Properties 1\nEnd Properties\nBegin Nodes\n${nodes.join("\n")}\nEnd Nodes\nBegin Elements SmallDisplacementElement3D4N\n${tets.join("\n")}\nEnd Elements\n`);
  const mesh = insertCrack(block, { shape: "straight", center: [0, 0.5, 0], normal: [0, 0, 1], direction: [1, 0, 0], size: 0.06, radius: 0.3 }).model;
  const lower = new Set(mesh.subModelParts.find((p) => p.name === "Crack").children.find((c) => c.name === "Lower").nodeIds);
  const values = new Float64Array(3 * mesh.nodeCount), nu = 0.3, kappa = 3 - 4 * nu;
  for (let i = 0; i < mesh.nodeCount; i++) {
    const x = mesh.coords[3 * i], z = mesh.coords[3 * i + 2];
    let a = Math.atan2(z, x);
    if (Math.abs(z) < 1e-6 && x < 0) a = lower.has(mesh.nodeIds[i]) ? -Math.PI : Math.PI;
    const f = (2 * Math.sqrt(Math.hypot(x, z) / (2 * Math.PI)) * (1 + nu)) / young, c = Math.cos(a / 2), s = Math.sin(a / 2);
    values[3 * i] = f * c * (kappa - 1 + 2 * s * s);
    values[3 * i + 2] = f * s * (kappa + 1 - 2 * c * c);
  }
  mesh.fields = [{ kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: Int32Array.from(mesh.nodeIds), values }];
  fs.writeFileSync(file, writeMdpa(mesh));
}
const solved = parseMdpa(fs.readFileSync(file, "utf8"));
execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], { env: { ...process.env, HARNESS_MESH: file }, stdio: "pipe" });

const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: process.argv.includes("--shot") ? 2 : 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
await page.waitForSelector("#app", { state: "visible", timeout: 60000 });
await page.waitForTimeout(3500);
const panel = page.locator("#crack-intensity-panel");
const sent = () => page.evaluate(() => window.SENT_MESSAGES.filter((m) => m.type === "meshAnalysis" && m.kind === "crackIntensity"));
const answer = async () => {
  const reply = await runMeshAnalysis((await sent()).at(-1), solved);
  await page.evaluate((m) => window.dispatchEvent(new MessageEvent("message", { data: m })), reply);
  await page.waitForTimeout(400);
};
await page.evaluate(() => document.querySelector('#advanced-popup [data-action="crackIntensity"]').click());
assert.equal(await panel.locator("#ki-crack").inputValue(), "Crack", "finds the crack");
await panel.locator("#ki-compute").click();
assert.match(await panel.innerText(), /Give Young's modulus/);
assert.equal((await sent()).length, 0, "asks nothing without a material");
await panel.locator("#ki-young").fill(String(young));
await panel.locator("#ki-toughness").fill(given > 0 ? "0.5" : "3");
await panel.locator("#ki-compute").click();
await answer();
const shot = process.argv.indexOf("--shot");
if (given < 0) {
  assert.match(await panel.innerText(), /Below the toughness/);
  const highest = Number((await panel.locator(".ki-value").innerText()).split(": ")[1]);
  assert.ok(Math.abs(highest - 2) < 0.16, `reads ${highest}, exact 2`);
}
if (shot > 0) {
  // Turn the part to see the crack from the side, then come closer.
  await page.mouse.move(900, 450);
  await page.mouse.down();
  await page.mouse.move(1270, 420, { steps: 8 });
  await page.mouse.up();
  for (let i = 0; i < (given > 0 ? 16 : 4); i++) await page.mouse.wheel(0, -120);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: process.argv[shot + 1] });
}
// Pointing at the end of the plot reads the node there; the keyboard moves back along the front.
const plot = await panel.locator(".ki-plot").boundingBox();
await page.mouse.move(plot.x + plot.width - 12, plot.y + 60);
const end = await panel.locator(".ki-readout").innerText();
if (given < 0) assert.match(end, /Too near the surface/);
await panel.locator(".ki-plot").press("ArrowLeft");
assert.notEqual(await panel.locator(".ki-readout").innerText(), end);
if (shot > 0) await page.screenshot({ path: process.argv[shot + 1].replace(/\.png$/, "-end.png") });
await panel.locator("#ki-export").click();
assert.match((await page.evaluate(() => window.SENT_MESSAGES.find((m) => m.type === "menuExportAnalysis"))).csv, /^node,s,x,y,z,K_energy/);
// A refusal takes the old plot away.
await panel.locator("#ki-poisson").fill("0.7");
await panel.locator("#ki-compute").click();
await answer();
assert.match(await panel.locator("[role=alert]").innerText(), /Poisson's ratio between 0 and 0.5/);
assert.equal(await panel.locator(".ki-plot").count(), 0);
await panel.locator(".meshsize-close").click();
assert.equal(await panel.isVisible(), false);
assert.deepEqual(errors, []);
await browser.close();
console.log("check-crack-intensity OK");
