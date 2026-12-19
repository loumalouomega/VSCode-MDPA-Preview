// Packaged-extension hot-exit check (roadmap item 2): an edit written through
// the real MDPA custom editor is backed up as an operation recipe, survives a
// VS Code window reload through hot exit, and comes back marked unsaved with
// the translated geometry visible. The file on disk is never modified.
//
// Package first (`npm run package`, `npx vsce package --no-dependencies -o
// out/host/ext.vsix`), then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/hot-exit.mjs
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-hot-exit");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
const file = join(ws, "frame.mdpa");
copyFileSync(join(ROOT, "src/test/fixtures/mdpa/beam_frame.mdpa"), file);
const before = readFileSync(file, "utf8");
const out = { checks: {}, backup: undefined };
const ok = (name, pass, extra = {}) => {
  out.checks[name] = { pass, ...extra };
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findRecipeBackup(dir, depth = 0) {
  if (depth > 8 || !existsSync(dir)) return undefined;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findRecipeBackup(full, depth + 1);
      if (found) return found;
    } else {
      try {
        if (statSync(full).size > 64_000) continue;
        const text = readFileSync(full, "utf8");
        if (text.includes('"operations"') && text.includes('"translate"') && text.includes('"source"')) return { path: full, text };
      } catch {
        /* unreadable transient file */
      }
    }
  }
  return undefined;
}

const statsText = (frame) => frame.locator("#stats").innerText();
const boundsOf = (text) => {
  const m = /Bounds\s*\[([^\]]+)\]\s*[–-]\s*\[([^\]]+)\]/.exec(text.replace(/\s+/g, " "));
  return m ? { min: m[1].split(",").map(Number), max: m[2].split(",").map(Number) } : undefined;
};

const h = await startHost({ workspace: ws });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
try {
  await h.page.addInitScript(() => {
    let real;
    Object.defineProperty(window, "acquireVsCodeApi", {
      configurable: true,
      get() { return real ? () => { const api = real(); window.__api = api; return api; } : undefined; },
      set(value) { real = value; },
    });
  });
  await openFile(h.page, "frame.mdpa");
  await palette(h.page, "Open Preview");
  let frame = await webviewFrame(h.page, "#stats", 60000);
  await frame.waitForFunction(() => document.querySelector("#stats")?.textContent.includes("Elements"), null, { timeout: 60000 });
  const beforeStats = await statsText(frame);
  const beforeBounds = boundsOf(beforeStats);
  ok("preview opens the fixture with the original bounds", beforeBounds?.min?.[0] === 0 && beforeBounds?.max?.[0] === 4, { beforeBounds });

  await frame.evaluate(() => window.__api.postMessage({ type: "applyOp", op: "translate", dx: 1, dy: 0, dz: 0 }));
  await h.page.waitForFunction(() => !!document.querySelector(".tab.dirty, .tab.active.dirty"), null, { timeout: 15000 });
  let backup;
  for (let i = 0; i < 40 && !backup; i++) {
    backup = findRecipeBackup(join(ROOT, "out/host/profile/data/User"));
    if (!backup) await wait(250);
  }
  out.backup = backup ? { path: backup.path, text: backup.text.trim() } : undefined;
  ok("an edit writes a hot-exit operation-recipe backup", !!backup && /"op":\s*"translate"/.test(backup.text), { path: backup?.path });
  ok("backup leaves the source file untouched", readFileSync(file, "utf8") === before);

  // Developer: Reload Window shuts the workbench down and restarts it on the
  // same workspace/profile; VS Code's hot exit restores the custom editor.
  await h.page.keyboard.press("Escape");
  await h.page.locator(".part.titlebar").click({ position: { x: 20, y: 10 } });
  await h.page.keyboard.press("F1");
  const input = h.page.locator(".quick-input-widget input").first();
  await input.waitFor({ state: "visible", timeout: 10000 });
  await input.fill(">Developer: Reload Window");
  await h.page.waitForTimeout(700);
  await input.press("Enter");

  const end = Date.now() + 90000;
  let restored;
  while (Date.now() < end && !restored) {
    await h.page.waitForTimeout(500);
    for (const candidate of h.page.frames()) {
      try {
        if (!(await candidate.locator("#render-root").count())) continue;
        const stats = await candidate.locator("#stats").innerText();
        if (stats.includes("Elements") && stats.includes("Bounds")) {
          restored = { frame: candidate, stats };
          break;
        }
      } catch {
        /* frame navigating */
      }
    }
  }
  ok("reload restores the custom editor from the backup", !!restored, { restored: !!restored });
  if (restored) {
    frame = restored.frame;
    const afterBounds = boundsOf(restored.stats);
    ok("restored preview shows the translated geometry", afterBounds?.min?.[0] === 1 && afterBounds?.max?.[0] === 5, { beforeBounds, afterBounds });
    await h.page.waitForFunction(() => !!document.querySelector(".tab.dirty, .tab.active.dirty"), null, { timeout: 30000 });
    ok("restored tab remains marked unsaved", true);
    ok("reload still leaves the source file untouched", readFileSync(file, "utf8") === before);
  }
  ok("no page error during hot-exit restore", pageErrors.length === 0, { pageErrors });
  writeFileSync(join(ROOT, "out/host/hot-exit.json"), JSON.stringify(out, null, 2));
  await h.page.screenshot({ path: join(ROOT, "out/host/hot-exit.png") });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/hot-exit-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
