// Roadmap item 104: the run-guards viewer wiring in a packaged VS Code host.
// Arms kratos.run.guardDivergenceFactor (2) and kratos.run.guardWallClockSeconds
// (8) in the workspace settings, launches Run case through the sidebar with the
// stdlib-only stub Kratos (whose residual doubles after step 12), and checks
// the RunManager timer reads the convergence stream, stops the run through the
// cooperative sentinel, records stopGuard=divergence with guards echoed on the
// sidecar, finalizes cleanly, and paints the cancelled row in Kratos Runs.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/run-guards.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";
import { installStubKratos } from "./stubKratos.mjs";

const ws = join(ROOT, "out/host/ws-run-guards");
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

process.env.KKSS_STUB_MAX_STEPS = "800";
process.env.KKSS_STUB_SLEEP = "0.02";
process.env.KKSS_STUB_DIVERGE = "1";
const h = await startHost({
  workspace: ws,
  settings: {
    "kratos.pythonPath": fakePython,
    "kratos.run.guardDivergenceFactor": 2,
    "kratos.run.guardWallClockSeconds": 8,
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
const visibleTreeRows = () =>
  h.page.locator(".monaco-list-row").evaluateAll((rows) =>
    rows.filter((r) => r.offsetParent !== null).map((r) => (r.textContent ?? "").replace(/\s+/g, " ").trim())
  );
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
try {
  await openFile(h.page, "frame.mdpa");
  await palette(h.page, "Open MDPA Preview");
  const f = await webviewFrame(h.page, "#render-root", 60000);
  await f.waitForFunction(() => /Nodes\s*4(?!\d)/.test(document.querySelector("#stats")?.textContent ?? ""), null, { timeout: 60000 });
  await f.waitForSelector("#pt-select", { timeout: 30000 });
  await f.selectOption("#pt-select", "structural");
  await h.page.waitForTimeout(1000);

  await f.click("#pt-run");
  const running = await waitSidecar((s) => s.status === "running" && s.guards !== undefined, "guarded run started");
  ok("the workspace settings arm both guards on the new run", running.guards.divergenceFactor === 2 && running.guards.wallClockLimitSeconds === 8, { guards: running.guards, runId: running.runId });

  const stopped = await waitSidecar((s) => s.status === "cancelled" && s.stopGuard !== undefined, "guard stop recorded", 20000);
  const convergedLines = existsSync(convergenceFile) ? readFileSync(convergenceFile, "utf8").trim().split("\n") : [];
  const ended = convergedLines.some((line) => /"event":\s*"end"/.test(line));
  ok("the divergence guard stops the viewer run through the sentinel", stopped.stopGuard === "divergence" && stopped.stopRung === "sentinel" && stopped.selfReported !== true, { stopGuard: stopped.stopGuard, stopRung: stopped.stopRung, status: stopped.status });
  ok("the guard stop message names the regime and finalizes cleanly", /divergence watchdog fired/i.test(stopped.message ?? "") && ended && existsSync(finalizedFile) && /yes/.test(readFileSync(finalizedFile, "utf8")), { message: stopped.message, ended });
  ok("the guard stop never records a convergence verdict as finished", stopped.status === "cancelled" && stopped.exitCode === 0, { status: stopped.status, exitCode: stopped.exitCode });

  await focusRunsView();
  const end = Date.now() + 10000;
  let rows = [];
  while (Date.now() < end) {
    rows = await visibleTreeRows();
    if (rows.some((r) => /frame.*cancelled/.test(r))) break;
    await h.page.waitForTimeout(250);
  }
  ok("Kratos Runs paints the cancelled row after the guard stop", rows.some((r) => /frame.*cancelled/.test(r)) && !rows.some((r) => /frame.*running/.test(r)), { rows: rows.slice(0, 18) });
  ok("no webview page error during the run-guard flow", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/run-guards-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
