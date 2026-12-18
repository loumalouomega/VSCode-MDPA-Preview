// Roadmap item 70 (remainder): tracked terminal runs and manual terminal starts
// driven from VS CODE'S OWN integrated terminal, packaged extension host.
// No Kratos: stubKratos.mjs supplies a fake StructuralMechanicsAnalysis that
// writes the structural convergence records and honours the stop sentinel.
//
// 1. Run case with kratos.run.launchMode=terminal creates a VS Code terminal,
//    the driver claims .kratoslaunch.json, appears running in Kratos Runs with
//    its convergence row and stops through the sentinel only (finalized, cancelled).
// 2. Typing `fake-python MainKratos.py` in that same integrated terminal adopts
//    the one sidecar as a manual-… run, ends `finished` from its own exit record.
// 3. A long manual run killed by killing the terminal reads `orphaned`, never running.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/terminal-run.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";
import { installStubKratos } from "./stubKratos.mjs";

const ws = join(ROOT, "out/host/ws-terminal-run");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
writeFileSync(
  join(ws, "frame.mdpa"),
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
Begin SubModelParts
Begin SubModelPart Parts
Begin SubModelPartElements
1
End SubModelPartElements
End SubModelPart
End SubModelParts
`
);
const fakePython = installStubKratos(ws);
const sidecarFile = join(ws, "frame.kratosrun.json");
const convergenceFile = join(ws, "kkss-convergence-v2.jsonl");
const finalizedFile = join(ws, "finalized");
const stopFile = join(ws, "frame.kratosstop");

process.env.KKSS_STUB_MAX_STEPS = "600";
process.env.KKSS_STUB_SLEEP = "0.03";
process.env.KKSS_STUB_DIVERGE = "0";
const h = await startHost({
  workspace: ws,
  settings: {
    "kratos.pythonPath": fakePython,
    "kratos.run.launchMode": "terminal",
    "kratos.run.stopOnWindowClose": false,
  },
});
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const readSidecar = () => {
  try {
    return JSON.parse(readFileSync(sidecarFile, "utf8"));
  } catch {
    return undefined;
  }
};
const waitSidecar = async (predicate, what, timeout = 30000) => {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = readSidecar();
    if (last && predicate(last)) return last;
    await h.page.waitForTimeout(200);
  }
  throw new Error(`sidecar never satisfied ${what}: ${JSON.stringify(last)}`);
};
const stepCount = () => {
  try {
    return readFileSync(convergenceFile, "utf8").split("\n").filter((l) => /"event":\s*"step"/.test(l)).length;
  } catch {
    return 0;
  }
};
const waitSteps = async (min, timeout = 20000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (stepCount() >= min) return stepCount();
    await h.page.waitForTimeout(100);
  }
  throw new Error(`convergence file reached only ${stepCount()} steps`);
};
const visibleTreeRows = () =>
  h.page.locator(".monaco-list-row").evaluateAll((rows) =>
    rows.filter((r) => r.offsetParent !== null).map((r) => (r.textContent ?? "").replace(/\s+/g, " ").trim())
  );
const waitRunRow = async (pattern, timeout = 15000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const rows = await h.page.locator(".monaco-list-row").filter({ hasText: pattern }).all();
    for (const row of rows) {
      if (await row.isVisible().catch(() => false)) return row;
    }
    await h.page.waitForTimeout(250);
  }
  throw new Error(`run row ${pattern} not found; visible rows: ${JSON.stringify((await visibleTreeRows()).slice(0, 25))}`);
};
const focusRunsView = async () => {
  await h.page.locator(".part.titlebar").click({ position: { x: 20, y: 10 } });
  await h.page.keyboard.press("F1");
  const input = h.page.locator(".quick-input-widget input").first();
  await input.waitFor({ state: "visible", timeout: 10000 });
  await input.fill(">Focus on Kratos Runs");
  await h.page.waitForTimeout(500);
  await input.press("Enter");
  await h.page.waitForTimeout(1000);
};
const commandPalette = async (search, pick) => {
  await h.page.keyboard.press("F1");
  const input = h.page.locator(".quick-input-widget input").first();
  await input.waitFor({ state: "visible", timeout: 10000 });
  await input.fill(">" + search);
  await h.page.waitForTimeout(600);
  if (pick) {
    const row = h.page.locator(".quick-input-widget .monaco-list-row").filter({ hasText: pick }).first();
    if (await row.isVisible().catch(() => false)) {
      await row.click();
    } else {
      await input.press("Enter");
    }
  } else {
    await input.press("Enter");
  }
  await h.page.waitForTimeout(500);
};
const focusTerminal = async () => {
  await commandPalette("Terminal: Focus on Terminal");
  await h.page.locator(".xterm").first().waitFor({ state: "visible", timeout: 10000 });
  await h.page.waitForTimeout(300);
};
const typeInTerminal = async (text) => {
  const screen = h.page.locator(".xterm").first();
  await screen.click({ position: { x: 80, y: 30 } });
  await h.page.keyboard.type(text);
  await h.page.keyboard.press("Enter");
};
// Stop Run is an inline tree action (package.json view/item/context inline@1),
// so hover the row and click its stop button rather than a context menu item.
const stopInline = async (row) => {
  await row.hover();
  const button = row.locator('[title*="Stop Run"], [aria-label*="Stop Run"], .codicon-debug-stop').first();
  await button.waitFor({ state: "visible", timeout: 10000 });
  await button.click();
};
try {
  await openFile(h.page, "frame.mdpa");
  await palette(h.page, "Open MDPA Preview");
  const f = await webviewFrame(h.page, "#render-root", 60000);
  await f.waitForFunction(() => /Nodes\s*4(?!\d)/.test(document.querySelector("#stats")?.textContent ?? ""), null, { timeout: 60000 });
  await f.waitForSelector("#pt-select", { timeout: 30000 });
  await f.selectOption("#pt-select", "structural");
  await h.page.waitForTimeout(1000);

  // 1. Tracked terminal launch from Run case.
  await f.click("#pt-run");
  const started = await waitSidecar((s) => s.selfReported === true && s.status === "running" && s.launchMode === "terminal", "tracked terminal start");
  ok("Run case launched a tracked terminal run", started.launchedBy === "extension" && typeof started.pid === "number" && typeof started.pidStartTicks === "number", { runId: started.runId, pid: started.pid });
  ok("the driver consumed the .kratoslaunch.json claim", !existsSync(join(ws, ".kratoslaunch.json")));
  await h.page.locator(".xterm").first().waitFor({ state: "visible", timeout: 10000 });
  const terminalTab = await h.page.locator(".terminal-wrapper, .xterm").count();
  ok("the run executes in VS Code's own integrated terminal", terminalTab > 0, { terminalElements: terminalTab });
  const trackedId = started.runId;
  await waitSteps(2);
  await focusRunsView();
  const trackedRow = await waitRunRow(/frame.*running/);
  await trackedRow.locator(".monaco-tl-twistie").first().click({ force: true }).catch(() => {});
  await h.page.waitForTimeout(600);
  if (!(await h.page.locator(".monaco-list-row").filter({ hasText: /Convergence —/ }).first().isVisible().catch(() => false))) {
    await trackedRow.click().catch(() => {});
    await h.page.waitForTimeout(600);
  }
  const trackedRows = await visibleTreeRows();
  ok("Kratos Runs shows the tracked run and its convergence row", trackedRows.some((r) => /Convergence — step \d+/.test(r)), { rows: trackedRows.slice(0, 18) });

  // Stop through the sentinel only: the tree action writes the stop file; the
  // driver finalizes at a step boundary and records cancelled/sentinel.
  await focusRunsView();
  const liveRow = await waitRunRow(/frame.*running/);
  await stopInline(liveRow);
  const stopped = await waitSidecar((s) => s.runId === trackedId && s.status === "cancelled", "cancelled sentinel stop");
  ok("Stop Run on the terminal-launched row ends cancelled via the sentinel", stopped.stopRung === "sentinel" && stopped.selfReported === true && existsSync(finalizedFile) && /yes/.test(readFileSync(finalizedFile, "utf8")), { stopRung: stopped.stopRung, status: stopped.status });
  ok("the terminal stays open after the driver finalizes", (await h.page.locator(".xterm").count()) > 0);

  // 2. Manual start in VS Code's own terminal, ending finished from its exit record.
  await focusTerminal();
  await typeInTerminal(`KKSS_STUB_MAX_STEPS=4 KKSS_STUB_SLEEP=0.02 ${fakePython} MainKratos.py`);
  const manualFinished = await waitSidecar((s) => String(s.runId).startsWith("manual-") && s.status === "finished", "manual run finished", 30000);
  const firstManualId = manualFinished.runId;
  ok("a manual MainKratos.py in the integrated terminal adopts as manual-… and ends finished", manualFinished.launchedBy === "manual" && manualFinished.selfReported === true && manualFinished.exitCode === 0 && typeof manualFinished.endedAt === "number" && manualFinished.launchMode === "terminal", { runId: firstManualId, exitCode: manualFinished.exitCode });
  await focusRunsView();
  const finishedRow = await waitRunRow(new RegExp(`${manualFinished.stem}.*finished`));
  ok("the finished manual run appears in Kratos Runs", await finishedRow.isVisible());

  // 3. A long manual run killed with the terminal reads orphaned, never running.
  await focusTerminal();
  await typeInTerminal(`${fakePython} MainKratos.py`);
  const manualLive = await waitSidecar((s) => String(s.runId).startsWith("manual-") && s.runId !== firstManualId && s.status === "running", "second manual run live", 30000);
  const killedPid = manualLive.pid;
  await waitSteps(1);
  await focusRunsView();
  const liveManualRow = await waitRunRow(/frame.*running/);
  ok("the live manual run is listed as running before the terminal is killed", await liveManualRow.isVisible(), { runId: manualLive.runId, pid: killedPid });

  // Kill the integrated terminal (fall back to killing its process if the
  // palette title differs in this code-server build).
  await focusTerminal();
  await commandPalette("Kill Terminal", /Kill.*Terminal/i);
  let alive = true;
  const aliveEnd = Date.now() + 5000;
  while (Date.now() < aliveEnd) {
    try { process.kill(killedPid, 0); } catch { alive = false; break; }
    await h.page.waitForTimeout(150);
  }
  if (alive) {
    try { process.kill(killedPid, "SIGKILL"); } catch {}
    for (let i = 0; i < 30; i++) {
      try { process.kill(killedPid, 0); } catch { alive = false; break; }
      await h.page.waitForTimeout(100);
    }
  }
  await focusRunsView();
  const orphanRow = await waitRunRow(/frame.*orphaned/, 15000);
  const rowsAfterKill = await visibleTreeRows();
  ok("killing the terminal makes the run read orphaned, never running", (await orphanRow.isVisible()) && !rowsAfterKill.some((r) => /frame.*running/.test(r)), { rows: rowsAfterKill.slice(0, 18) });
  ok("no webview page error during the terminal-run checks", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/terminal-run-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
