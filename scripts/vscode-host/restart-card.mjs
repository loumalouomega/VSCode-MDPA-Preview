// Roadmap item 29 (remainder): the Restart card's Choose run… QuickPick under
// a real packaged VS Code host. An isolated run sidecar with restart files
// feeds the two host QuickPicks (run, then restart label), the reply fills the
// sidebar label and persists `restart.from` in <stem>.kratoscase.json.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/restart-card.mjs
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-restart-card");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
copyFileSync(join(ROOT, "src/test/fixtures/mdpa/beam_frame.mdpa"), join(ws, "beam.mdpa"));
const runDir = join(ws, "runs", "restart-source");
mkdirSync(join(runDir, "beam__restart_files"), { recursive: true });
copyFileSync(join(ws, "beam.mdpa"), join(runDir, "beam.mdpa"));
writeFileSync(join(runDir, "beam__restart_files", "beam_3.rest"), "restart label 3\n");
writeFileSync(join(runDir, "beam__restart_files", "beam_4.rest"), "restart label 4\n");
const caseFile = join(ws, "beam.kratoscase.json");

const h = await startHost({ workspace: ws });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const readCase = () => {
  try {
    return JSON.parse(readFileSync(caseFile, "utf8"));
  } catch {
    return undefined;
  }
};
const waitCase = async (predicate, what) => {
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    const state = readCase();
    if (state && predicate(state)) return state;
    await h.page.waitForTimeout(200);
  }
  throw new Error(`case file did not satisfy ${what}: ${JSON.stringify(readCase()).slice(0, 400)}`);
};
const waitQuickRows = async (minRows = 1) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    const visible = await h.page.locator(".quick-input-widget").isVisible().catch(() => false);
    const rows = visible ? await h.page.locator(".quick-input-widget .monaco-list-row").allInnerTexts() : [];
    if (rows.length >= minRows) return rows;
    await h.page.waitForTimeout(150);
  }
  throw new Error(`QuickPick rows did not appear (widget text: ${await h.page.locator(".quick-input-widget").innerText().catch(() => "")})`);
};
try {
  await openFile(h.page, "beam.mdpa");
  await palette(h.page, "Open MDPA Preview");
  const f = await webviewFrame(h.page, "#render-root", 60000);
  await f.waitForFunction(() => (document.querySelector("#stats")?.textContent ?? "").includes("Nodes"), null, { timeout: 60000 });
  // Publish an isolated run sidecar after activation so the extension's
  // workspace sidecar watcher adopts it, as a driver-maintained terminal or
  // isolated run would.
  writeFileSync(
    join(ws, "restart-source.kratosrun.json"),
    JSON.stringify({
      version: 1,
      runId: "restart-source-run",
      stem: "beam",
      meshFile: join(runDir, "beam.mdpa"),
      status: "finished",
      launchMode: "output",
      argv: ["python3", "MainKratos.py"],
      startedAt: 1,
      endedAt: 2000,
      exitCode: 0,
      launchedBy: "extension",
      requestId: "restart-source-request",
      ownerId: "restart-study",
      runDirectory: runDir,
      sourceMesh: join(ws, "beam.mdpa"),
    })
  );
  await h.page.waitForTimeout(2000);
  await f.waitForSelector("#pt-select", { timeout: 30000 });
  await f.selectOption("#pt-select", "structural");
  await h.page.waitForTimeout(1000);
  await f.waitForSelector("#pt-restart .pt-card", { timeout: 15000 });
  await f.click("#pt-restart .edit-form-title");
  await h.page.waitForTimeout(400);
  await f.click("#pt-restart-choose");
  const runRows = await waitQuickRows(1);
  ok("Choose run opened a QuickPick listing the isolated run", runRows.some((row) => /beam|finished/i.test(row)), { runRows });
  await h.page.locator(".quick-input-widget .monaco-list-row").filter({ hasText: /beam/i }).first().click();
  const labelRows = await waitQuickRows(2);
  ok("label QuickPick lists the restart labels with latest marked", labelRows.some((row) => /4/.test(row) && /latest/.test(row)) && labelRows.some((row) => /\b3\b/.test(row)), { labelRows });
  await h.page.locator(".quick-input-widget .monaco-list-row").filter({ hasText: /^\s*3\s*$/ }).first().click();
  await f.waitForFunction(() => /runs\/restart-source @ 3/.test(document.querySelector("#pt-restart-from-label")?.textContent ?? ""), null, { timeout: 10000 });
  ok("Restart card label shows the chosen run and label", true, { label: await f.locator("#pt-restart-from-label").innerText() });
  const state = await waitCase((s) => s.restart?.from?.runDirectory === "runs/restart-source" && s.restart?.from?.label === 3, "restart.from run and label");
  ok("host persisted restart.from in the case file", true, { restart: state.restart });
  ok("no webview page error during the Restart QuickPick flow", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/restart-card-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
