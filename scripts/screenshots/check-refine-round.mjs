// Chromium check for the Refine form's "new boundary nodes" choice and the
// quadratic checkbox: which rows show, and what each choice posts.
// `src/test/curvedBoundary.test.ts` checks the geometry.
//
//   npm run compile && npm run build:tests
//   node scripts/screenshots/check-refine-round.mjs [--shot <file.png>]
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = require("playwright");
execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], { env: { ...process.env, HARNESS_SCENE: "op", HARNESS_OP: "refine-round" }, stdio: "pipe" });

const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1360, height: 1100 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
await page.waitForTimeout(3000);
const last = (type) => page.evaluate((t) => window.SENT_MESSAGES.filter((m) => m.type === t).at(-1), type);
const click = (selector) => page.evaluate((s) => document.querySelector(s).click(), selector);

await click('.sb-subsection[data-subsection="topology"] .sb-subsection-header');
await page.evaluate(() => document.querySelector('[data-op="refine"]').closest(".edit-form").querySelector(".edit-form-title").click());
await page.waitForTimeout(400);
const body = page.locator('.sb-subsection[data-subsection="topology"] .sb-subsection-body');
await body.scrollIntoViewIfNeeded();
const shot = process.argv.indexOf("--shot");
const save = async (suffix) => { if (shot > 0) await body.screenshot({ path: process.argv[shot + 1].replace(/\.png$/, `${suffix}.png`) }); };
const visible = (id) => page.locator(id).isVisible();

await click('[data-op="refine"]');
assert.equal((await last("applyOp")).round, undefined, "straight edges by default");
assert.equal(await visible("#refine-round-part-row"), false);

await page.selectOption("#refine-round", "all");
await click('[data-op="refine"]');
assert.equal((await last("applyOp")).round, true);
assert.equal(await visible("#refine-round-part-row"), false);
await save("-all");

await page.selectOption("#refine-round", "part");
assert.equal(await visible("#refine-round-part-row"), true);
assert.equal(await visible("#refine-round-file-row"), false);
await click('[data-op="refine"]');
assert.deepEqual((await last("applyOp")).round, [{ part: "After" }], "the first part is ready to use");

await page.selectOption("#refine-round", "file");
assert.equal(await visible("#refine-round-file-row"), true);
await page.selectOption("#refine-round-part", "");
await click("#refine-round-browse");
assert.equal((await last("pickMeshFile")).target, "refineRound");
await page.evaluate(() => window.postMessage({ type: "mergeMeshPicked", target: "refineRound", paths: ["/meshes/fine.stl"] }, "*"));
await page.waitForTimeout(200);
await click('[data-op="refine"]');
assert.deepEqual((await last("applyOp")).round, [{ path: "/meshes/fine.stl" }]);
await save("-file");
const wide = await page.evaluate(() => { const b = document.querySelector('.sb-subsection[data-subsection="topology"] .sb-subsection-body'); return b.scrollWidth - b.clientWidth; });
assert.ok(wide <= 0, `the form overflows by ${wide} px`);

await click("#mesh-mod-quadratic-round");
await click("#mesh-mod-quadratic");
assert.deepEqual(await last("applyOp"), { type: "applyOp", op: "linearToQuadratic", round: true });
assert.deepEqual(errors, []);
console.log("refine-round: OK");
await browser.close();
