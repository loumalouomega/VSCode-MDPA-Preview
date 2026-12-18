// Roadmap item 62 (remainder): probe the MP4/H.264 encoder inside KKSS's real
// Electron host. Desktop and code-server browsers were browser-verified on both
// renderers; this drives the Electron app's mesh renderer through the actual
// Record panel: capture two turntable frames, open Review, and assert the
// Export format options match what this host can encode — where H.264 is
// unavailable the MP4 option must be hidden AND the panel must name H.264 as
// the reason (never a silent fallback).
//
// Prerequisites: a built KKSS checkout (`npm run build` in KKSS, or the dev
// layout's out/ present) and playwright-core in its node_modules. Point
// KKSS_ROOT at the checkout if it does not sit beside this repository.
//
//   NODE_PATH=<dir with playwright-core> node scripts/kkss-host/mp4-probe.mjs
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const KKSS_ROOT = resolve(process.env.KKSS_ROOT ?? join(ROOT, "..", "KKSS"));
const requireKkss = createRequire(join(KKSS_ROOT, "package.json"));
let playwright;
try {
  playwright = requireKkss("playwright-core");
} catch {
  playwright = createRequire(import.meta.url)(process.env.NODE_PATH ? join(process.env.NODE_PATH, "playwright-core") : "playwright-core");
}
const { _electron } = playwright;
const electronBinary = requireKkss("electron");
const ws = join(ROOT, "out", "host", "kkss-mp4-probe");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
const meshFile = join(ws, "probe.mdpa");
writeFileSync(
  meshFile,
  `Begin ModelPartData
End ModelPartData
Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
End Elements
`
);
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
let app;
try {
  app = await _electron.launch({
    executablePath: typeof electronBinary === "string" ? electronBinary : join(KKSS_ROOT, "node_modules", "electron", "dist", "electron"),
    args: [
      ".",
      "--no-sandbox",
      "--enable-unsafe-swiftshader",
      "--disable-gpu-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--disable-gpu-compositing",
      "--disable-dev-shm-usage",
      `--user-data-dir=${join(ws, "profile")}`,
      meshFile,
    ],
    cwd: KKSS_ROOT,
    env: { ...process.env, KKSS_E2E: "1", KKSS_ALLOW_MULTIPLE_INSTANCES: "1" },
    timeout: 120000,
  });
  let mesh;
  const end = Date.now() + 120000;
  while (Date.now() < end && !mesh) {
    for (const page of app.windows()) if (page.url().includes("/renderer/mesh/")) mesh = page;
    if (!mesh) await new Promise((r) => setTimeout(r, 500));
  }
  if (!mesh) throw new Error(`no mesh renderer window: ${app.windows().map((p) => p.url()).join(", ")}`);
  await mesh.locator("#doc-chip-name").waitFor({ state: "visible", timeout: 60000 });
  const chip = await mesh.locator("#doc-chip-name").innerText();
  ok("KKSS Electron host opened the mesh in its embedded mesh renderer", /probe\.mdpa/.test(chip), { chip });

  // The Record panel opens through the webview's own uiAction handler (the same
  // action the File menu dispatches).
  await mesh.evaluate(() => window.postMessage({ type: "uiAction", action: "record" }, "*"));
  await mesh.waitForSelector("#record-panel", { state: "visible", timeout: 15000 });
  const control = (name) => mesh.locator(`#record-panel [data-record-control="${name}"]`);
  await control("Turntable frames").fill("2");
  await control("Turntable frames").dispatchEvent("change");
  await mesh.locator("#record-panel").getByRole("button", { name: "Capture frames", exact: true }).click();
  await mesh.waitForFunction(() => /Captured 2 frames/.test(document.querySelector("#record-panel [role=status]")?.textContent ?? ""), null, { timeout: 60000 });
  const options = await control("Export format").locator("option").evaluateAll((els) => els.map((e) => ({ value: e.value, text: e.textContent })));
  const panel = (await mesh.locator("#record-panel").innerText()).replace(/\s+/g, " ");
  const mp4 = options.find((o) => o.value === "mp4");
  if (!mp4) {
    ok("H.264 is unavailable here, so the MP4 export option is hidden", !options.some((o) => /mp4/i.test(o.value ?? "")) && !options.some((o) => /MP4/i.test(o.text ?? "")), { options });
    ok("the panel names H.264 as the reason and keeps WebM/GIF/PNG", /MP4\/H\.264 encoding is unavailable/i.test(panel) && ["png", "gif", "webm"].every((v) => options.some((o) => o.value === v)), { reason: panel.match(/MP4\/H\.264[^.]*\./)?.[0] ?? panel.slice(0, 240) });
  } else {
    ok("H.264 is available here, so MP4 is offered with its codec named", /MP4 video \(H\.264\)/i.test(mp4.text ?? ""), { options });
    ok("no false unavailability reason is shown", !/H\.264 encoding is unavailable/i.test(panel), { panel: panel.slice(0, 240) });
  }
  ok("the Record panel still captured the turntable frames", /Captured 2 frames/.test(panel) && options.some((o) => o.value === "png"), { options });
  writeFileSync(join(ws, "outcome.json"), JSON.stringify({ options, h264: !!mp4, panel: panel.slice(0, 800) }, null, 2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (app) {
    const pid = (() => { try { return app.process().pid; } catch { return undefined; } })();
    await Promise.race([app.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    if (pid) { try { process.kill(pid, "SIGKILL"); } catch {} }
  }
}
