// Roadmap item 70: tracked terminal runs and manual terminal starts with a
// REAL Kratos solver, driven from VS Code's own integrated terminal in the
// packaged extension host.
//
// 1. Run case with kratos.run.launchMode=terminal creates a VS Code terminal,
//    the driver claims .kratoslaunch.json, appears running in Kratos Runs with
//    its convergence row and stops through the sentinel only (cancelled,
//    stopRung sentinel).
// 2. Typing `<python> MainKratos.py` in that same integrated terminal adopts
//    the one sidecar as a manual-… run and ends `finished` with exitCode 0 from
//    its own exit record (real Kratos structural dynamic solve).
// 3. A long manual run killed by killing the terminal reads `orphaned`, never
//    running, while the solver process is dead.
//
// Package first (`npm run package` and
// `./node_modules/.bin/vsce package --no-dependencies -o out/host/ext.vsix`),
// build the tests (`npm run build:tests`) so the case state is serialised by
// the same helper as the rest of the repo, then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> \
//     KRATOS_PYTHON=<python with Kratos + StructuralMechanicsApplication> \
//     node scripts/vscode-host/terminal-run-solver.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { startHost, palette, openFile, webviewFrame } from "./host.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(import.meta.url);
const out = (p) => require(join(ROOT, "out", p));

const python = process.env.KRATOS_PYTHON || "python3";
const ws = join(ROOT, "out/host/ws-terminal-run-solver");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });

// 2D cantilever quad mesh [0,1]x[0,1], 6x3 quads; support on x=0, line load on
// the top edge. A dynamic solve runs many short steps so the watcher sees a
// live run before Stop.
const nx = 6, ny = 3;
const id = (i, j) => 1 + i + (nx + 1) * j;
const meshLines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) meshLines.push(`${id(i, j)} ${i / nx} ${j / ny} 0`);
meshLines.push("End Nodes", "Begin Elements Element2D4N");
let eid = 1;
const elems = [];
for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
  meshLines.push(`${eid} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, j + 1)} ${id(i, j + 1)}`);
  elems.push(eid++);
}
meshLines.push("End Elements", "Begin Conditions LineLoadCondition2D2N");
let cid = 1;
const supportConds = [], loadConds = [];
for (let j = 0; j < ny; j++) { meshLines.push(`${cid} 0 ${id(0, j + 1)} ${id(0, j)}`); supportConds.push(cid++); }
for (let i = 0; i < nx; i++) { meshLines.push(`${cid} 0 ${id(i + 1, ny)} ${id(i, ny)}`); loadConds.push(cid++); }
meshLines.push("End Conditions");
const all = [];
for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) all.push(id(i, j));
const part = (name, nodes, els, conds) => {
  const a = [`Begin SubModelPart ${name}`];
  if (nodes.length) a.push("  Begin SubModelPartNodes", ...nodes.map((x) => `  ${x}`), "  End SubModelPartNodes");
  if (els?.length) a.push("  Begin SubModelPartElements", ...els.map((x) => `  ${x}`), "  End SubModelPartElements");
  if (conds?.length) a.push("  Begin SubModelPartConditions", ...conds.map((x) => `  ${x}`), "  End SubModelPartConditions");
  a.push("End SubModelPart");
  return a.join("\n");
};
meshLines.push(
  part("Solid", all, elems),
  part("Support", Array.from({ length: ny + 1 }, (_, j) => id(0, j)), null, supportConds),
  part("Load", Array.from({ length: nx + 1 }, (_, i) => id(i, ny)), null, loadConds)
);
const meshPath = join(ws, "frame.mdpa");
writeFileSync(meshPath, meshLines.join("\n") + "\n");

const { defaultCaseState } = out("problemtype/api.js");
const { structural } = out("problemtype/builtins/structural.js");
const { serializeCase, caseFilePath } = out("problemtype/caseFile.js");
const state = defaultCaseState(structural.decl);
state.problemtypeId = "structural";
state.values.problem = {
  ...state.values.problem,
  solverType: "dynamic",
  analysisType: "linear",
  elementBase: "SmallDisplacementElement",
  schemeType: "bossak",
  timeStep: 0.001,
  endTime: 20,
  echoLevel: 0,
};
state.assignments = [
  { conditionId: "parts", smpPath: "Solid", values: {} },
  { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0], constrained: true } },
  { conditionId: "lineLoad", smpPath: "Load", values: { modulus: 1000, direction: [0, -1, 0] } },
];
state.materials = [
  { smpPath: "Solid", lawId: "linear_elastic_plane_stress", values: { DENSITY: 7850, YOUNG_MODULUS: 2.1e11, POISSON_RATIO: 0.3, THICKNESS: 1 } },
];
state.output = { ...state.output, controlType: "step", interval: 1000, nodalVariables: ["DISPLACEMENT"] };
writeFileSync(caseFilePath(meshPath), serializeCase(state) + "\n");

const sidecarFile = join(ws, "frame.kratosrun.json");
const convergenceFile = join(ws, "kkss-convergence-v2.jsonl");
const projectFile = join(ws, "ProjectParameters.json");
const setEndTime = (value) => {
  const pp = JSON.parse(readFileSync(projectFile, "utf8"));
  pp.problem_data = { ...(pp.problem_data ?? {}), end_time: value };
  writeFileSync(projectFile, JSON.stringify(pp, null, 2) + "\n");
};

const h = await startHost({
  workspace: ws,
  settings: {
    "kratos.pythonPath": python,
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
    if (await row.isVisible().catch(() => false)) await row.click();
    else await input.press("Enter");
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
  const box = await screen.boundingBox();
  if (box) await h.page.mouse.click(box.x + box.width * 0.5, box.y + box.height - 24);
  else await screen.click();
  await h.page.keyboard.type(text);
  await h.page.keyboard.press("Enter");
};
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
  await f.waitForFunction(() => /Nodes\s*28(?!\d)/.test(document.querySelector("#stats")?.textContent ?? ""), null, { timeout: 60000 });
  await f.waitForSelector("#pt-select", { timeout: 30000 });
  await f.selectOption("#pt-select", "structural");
  await h.page.waitForTimeout(1200);

  // 1. Tracked terminal launch from Run case with real Kratos.
  await f.click("#pt-run");
  const started = await waitSidecar((s) => s.selfReported === true && s.status === "running" && s.launchMode === "terminal", "tracked terminal start", 40000);
  ok("Run case launched a tracked terminal run with the real solver", started.launchedBy === "extension" && typeof started.pid === "number" && typeof started.pidStartTicks === "number", { runId: started.runId, pid: started.pid });
  ok("the driver consumed the .kratoslaunch.json claim", !existsSync(join(ws, ".kratoslaunch.json")));
  await h.page.locator(".xterm").first().waitFor({ state: "visible", timeout: 10000 });
  ok("the run executes in VS Code's own integrated terminal", (await h.page.locator(".terminal-wrapper, .xterm").count()) > 0);
  const trackedId = started.runId;
  await waitSteps(2);
  await focusRunsView();
  // Expand the tracked row deterministically, then wait for the watcher to
  // publish its convergence child (the live tree repaints every second).
  let trackedRows = await visibleTreeRows();
  const hasChild = (rows) => rows.some((r) => /Case folder —|Run workspace —/.test(r));
  if (!hasChild(trackedRows)) {
    const row = await waitRunRow(/frame.*running/);
    await row.click().catch(() => {});
    await h.page.keyboard.press("ArrowRight");
    await h.page.waitForTimeout(700);
    trackedRows = await visibleTreeRows();
    if (!hasChild(trackedRows)) {
      await row.locator(".monaco-tl-twistie").first().click({ force: true }).catch(() => {});
      await h.page.waitForTimeout(700);
    }
  }
  const convergenceDeadline = Date.now() + 15000;
  while (Date.now() < convergenceDeadline) {
    trackedRows = await visibleTreeRows();
    if (trackedRows.some((r) => /Convergence — step \d+/.test(r))) break;
    await h.page.waitForTimeout(400);
  }
  ok("Kratos Runs shows the tracked solver run and its convergence row", trackedRows.some((r) => /Convergence — step \d+/.test(r)), { rows: trackedRows.slice(0, 18) });
  await focusRunsView();
  const liveRow = await waitRunRow(/frame.*running/);
  await stopInline(liveRow);
  const stopped = await waitSidecar((s) => s.runId === trackedId && s.status === "cancelled", "cancelled sentinel stop", 30000);
  ok("Stop Run on the terminal-launched real run ends cancelled via the sentinel", stopped.stopRung === "sentinel" && stopped.selfReported === true, { stopRung: stopped.stopRung, status: stopped.status, pid: stopped.pid });
  ok("the terminal stays open after the solver finalizes", (await h.page.locator(".xterm").count()) > 0);

  // 2. Manual start in VS Code's own terminal, ending finished from its exit
  // record. Shorten the project's end time so the real solve completes quickly.
  setEndTime(0.004);
  await focusTerminal();
  await typeInTerminal(`${python} MainKratos.py`);
  const manualFinished = await waitSidecar((s) => String(s.runId).startsWith("manual-") && s.status === "finished", "manual run finished", 40000);
  const firstManualId = manualFinished.runId;
  ok("a manual real MainKratos.py in the integrated terminal adopts as manual-… and ends finished", manualFinished.launchedBy === "manual" && manualFinished.selfReported === true && manualFinished.exitCode === 0 && typeof manualFinished.endedAt === "number" && manualFinished.launchMode === "terminal", { runId: firstManualId, exitCode: manualFinished.exitCode, steps: stepCount() });
  await focusRunsView();
  const finishedRow = await waitRunRow(new RegExp(`${manualFinished.stem}.*finished`));
  ok("the finished manual real run appears in Kratos Runs", await finishedRow.isVisible());

  // 3. A long manual real run killed with the terminal reads orphaned, never running.
  setEndTime(20);
  await focusTerminal();
  await typeInTerminal(`${python} MainKratos.py`);
  const manualLive = await waitSidecar((s) => String(s.runId).startsWith("manual-") && s.runId !== firstManualId && s.status === "running", "second manual run live", 40000);
  const killedPid = manualLive.pid;
  await h.page.waitForTimeout(500);
  await focusRunsView();
  const liveManualRow = await waitRunRow(/frame.*running/);
  ok("the live manual real run is listed as running before the terminal is killed", await liveManualRow.isVisible(), { runId: manualLive.runId, pid: killedPid });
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
  const orphanRow = await waitRunRow(/frame.*orphaned/, 20000);
  const rowsAfterKill = await visibleTreeRows();
  ok("killing the terminal makes the real run read orphaned, never running", (await orphanRow.isVisible()) && !rowsAfterKill.some((r) => /frame.*running/.test(r)), { rows: rowsAfterKill.slice(0, 18), pidAlive: alive });
  ok("no webview page error during the terminal-run solver checks", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/terminal-run-solver-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
