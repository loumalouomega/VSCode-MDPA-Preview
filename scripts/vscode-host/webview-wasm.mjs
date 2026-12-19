// Roadmap item 87: the Rust/WASM core (`media/mdpa-core/`) driven inside a
// real packaged VS Code webview. The Chromium CSP parity check lives in
// check-webview-wasm.mjs; this check proves the installed extension's webview
// fetches mdpa_core_bg.wasm, computes the Quality and Mesh-size panels with it,
// and falls back to nothing (no [mdpa-core] warning).
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/webview-wasm.mjs
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-webview-wasm");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
copyFileSync(join(ROOT, "src/test/fixtures/mdpa/hanging_two_level.mdpa"), join(ws, "mesh.mdpa"));

const h = await startHost({ workspace: ws });
const pageErrors = [];
const wasmResponses = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
h.page.on("response", (response) => {
  if (response.url().endsWith("mdpa_core_bg.wasm")) wasmResponses.push({ url: response.url(), status: response.status() });
});
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
try {
  await openFile(h.page, "mesh.mdpa");
  await palette(h.page, "Open MDPA Preview");
  const f = await webviewFrame(h.page, "#render-root", 60000);
  await f.waitForFunction(() => (document.querySelector("#stats")?.textContent ?? "").includes("Nodes"), null, { timeout: 60000 });
  await h.page.waitForTimeout(1500);
  const coreAttr = await f.locator("body").getAttribute("data-mdpa-core-base");
  ok("packaged webview advertises the shipped mdpa-core directory", !!coreAttr && /mdpa-core/.test(coreAttr), { coreAttr });
  await f.click('#toolbar button[data-action="quality"]');
  await f.waitForSelector("#quality-panel", { state: "visible", timeout: 15000 });
  await h.page.waitForTimeout(800);
  const quality = await f.locator("#quality-panel").innerText();
  ok("Quality panel rendered in the packaged webview", quality.trim().length > 40 && /(scaled|Jacobian|quality|mean)/i.test(quality), { quality: quality.replace(/\s+/g, " ").slice(0, 180) });
  await f.evaluate(() => window.postMessage({ type: "uiAction", action: "meshSize" }, "*"));
  await f.waitForSelector("#meshsize-panel", { state: "visible", timeout: 15000 });
  await h.page.waitForTimeout(800);
  const size = await f.locator("#meshsize-panel").innerText();
  ok("Mesh-size panel rendered in the packaged webview", size.trim().length > 40 && /(size|edge|element|median)/i.test(size), { size: size.replace(/\s+/g, " ").slice(0, 180) });
  await f.waitForFunction(() => true);
  const loaded = wasmResponses.find((r) => r.status === 200);
  ok("webview fetched mdpa_core_bg.wasm successfully", !!loaded, { wasmResponses });
  const fallbackWarnings = h.consoleLines.filter((line) => /\[mdpa-core\]/.test(line));
  ok("webview used the Rust/WASM core without a TypeScript-fallback warning", loaded && fallbackWarnings.length === 0, { fallbackWarnings });
  ok("no webview page errors in the packaged session", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/webview-wasm-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
