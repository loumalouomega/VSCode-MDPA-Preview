// Browser check for roadmap item 87, Phase 4: the webview runs the Rust core
// (media/mdpa-core/) for mesh quality, mesh size and surface defects under the
// REAL preview CSP, and falls back to TypeScript with identical numbers when
// the .wasm is unavailable.
//
// Run after `npm run compile`, `npm run build:tests` and:
//   HARNESS_CSP=1 HARNESS_CORE=1 node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core>/node_modules node scripts/screenshots/check-webview-wasm.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { startServer } from "../vtk-wasm/serve.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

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

const { origin, close } = await startServer(0);
const browser = await chromium.launch({
  executablePath: chromiumOf(),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const fail = (m) => { throw new Error(m); };

async function run(blockWasm) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  const problems = [];
  const warns = [];
  let wasmStatus;
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy|CSP/i.test(m.text())) problems.push(m.text());
    if (m.type() === "warning" && m.text().includes("[mdpa-core]")) warns.push(m.text());
  });
  page.on("response", (r) => { if (r.url().endsWith("mdpa_core_bg.wasm")) wasmStatus = r.status(); });
  if (blockWasm) await page.route("**/mdpa_core_bg.wasm", (r) => r.abort());
  await page.goto(`${origin}/out/screenshot-harness/index.html`);
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.click('#toolbar button[data-action="quality"]');
  await page.waitForSelector("#quality-panel", { state: "visible" });
  const quality = await page.evaluate(() => document.querySelector("#quality-panel").textContent);
  await page.evaluate(() => window.postMessage({ type: "uiAction", action: "meshSize" }, "*"));
  await page.waitForSelector("#meshsize-panel", { state: "visible", timeout: 10000 });
  const size = await page.evaluate(() => document.querySelector("#meshsize-panel").textContent);
  await page.close();
  return { quality, size, problems, warns, wasmStatus };
}

try {
  const withWasm = await run(false);
  if (withWasm.wasmStatus !== 200) fail(`the webview did not fetch the wasm (status ${withWasm.wasmStatus})`);
  if (withWasm.warns.length) fail(`wasm init warned: ${withWasm.warns.join(" | ")}`);
  if (withWasm.problems.length) fail(`page problems under the real CSP: ${withWasm.problems.join(" | ")}`);
  const without = await run(true);
  if (!without.warns.length) fail("a refused wasm fetch must warn once and fall back");
  if (without.problems.some((p) => !/Failed to fetch|net::ERR/i.test(p))) fail(`unexpected problems on fallback: ${without.problems}`);
  if (withWasm.quality !== without.quality) fail("Quality panel differs between the Rust core and TypeScript");
  if (withWasm.size !== without.size) fail("Mesh-size panel differs between the Rust core and TypeScript");
  if (withWasm.quality.length < 40 || withWasm.size.length < 40) fail("panels rendered empty");
  console.log("webview wasm: PASS (fetched, identical panels with and without, fallback warns once)");
} finally {
  await browser.close();
  close?.();
}
