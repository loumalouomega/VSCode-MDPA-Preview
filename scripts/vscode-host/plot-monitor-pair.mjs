// Roadmap item 102: Kratos Runs ▸ Plot Monitors Against Each Other… driven
// through the packaged extension's run-tree context menu and the three host
// QuickPicks (first monitor, second monitor, step/time basis). The resulting
// paired XY recipe opens in the Scientific Plots workspace and plots one point
// per shared step.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/plot-monitor-pair.mjs
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-plot-monitor-pair");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
copyFileSync(join(ROOT, "src/test/fixtures/mdpa/beam_frame.mdpa"), join(ws, "beam.mdpa"));
const runDir = join(ws, "runs", "monitor-source");
mkdirSync(join(runDir, "vtk_output"), { recursive: true });
writeFileSync(join(runDir, "beam.mdpa"), "Begin Nodes\nEnd Nodes\n");
for (const step of ["2", "4", "6"]) {
  copyFileSync(join(ROOT, "example", "VTK", `Main_0_${step}.vtk`), join(runDir, "vtk_output", `Main_0_${step}.vtk`));
}
writeFileSync(
  join(ws, "beam.kratosmonitors.json"),
  JSON.stringify({
    version: 1,
    monitors: [
      { id: "n4", name: "Pressure n4", source: { type: "history", kind: "Nodal", entityId: 4, variable: "PRESSURE" } },
      { id: "n9", name: "Pressure n9", source: { type: "history", kind: "Nodal", entityId: 9, variable: "PRESSURE" } },
    ],
  })
);

const h = await startHost({ workspace: ws });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const visibleRows = () =>
  h.page.locator(".quick-input-widget .monaco-list-row").evaluateAll((rows) =>
    rows.filter((r) => r.offsetParent !== null).map((r) => (r.textContent ?? "").replace(/\s+/g, " ").trim())
  );
const waitRows = async (predicate, what) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    const rows = await visibleRows().catch(() => []);
    if (rows.length > 0 && predicate(rows)) return rows;
    await h.page.waitForTimeout(150);
  }
  throw new Error(`QuickPick rows did not show ${what}: ${JSON.stringify(await visibleRows().catch(() => []))}`);
};
const clickRow = async (text) => {
  const row = h.page.locator(".quick-input-widget .monaco-list-row").filter({ hasText: text }).first();
  await row.waitFor({ state: "visible", timeout: 8000 });
  await row.click();
};
try {
  // Publish an isolated run sidecar after activation so the workspace watcher
  // adopts it, and the source case carries the two saved monitor definitions.
  writeFileSync(
    join(ws, "monitor-source.kratosrun.json"),
    JSON.stringify({
      version: 1,
      runId: "monitor-source-run",
      stem: "beam",
      meshFile: join(runDir, "beam.mdpa"),
      status: "finished",
      launchMode: "output",
      argv: ["python3", "MainKratos.py"],
      startedAt: 1,
      endedAt: 2000,
      exitCode: 0,
      launchedBy: "extension",
      requestId: "monitor-source-request",
      ownerId: "monitor-study",
      runDirectory: runDir,
      sourceMesh: join(ws, "beam.mdpa"),
    })
  );
  await h.page.waitForTimeout(2500);

  // Reveal the Kratos Runs view (contributed under the Explorer view container).
  await h.page.locator(".part.titlebar").click({ position: { x: 20, y: 10 } });
  await h.page.keyboard.press("F1");
  const paletteInput = h.page.locator(".quick-input-widget input").first();
  await paletteInput.waitFor({ state: "visible", timeout: 10000 });
  await paletteInput.fill(">Focus on Kratos Runs");
  await h.page.waitForTimeout(600);
  const commandRows = await h.page.locator(".quick-input-widget .monaco-list-row").allInnerTexts().catch(() => []);
  ok("command palette offers Focus on Kratos Runs", commandRows.length > 0, { commandRows });
  await paletteInput.press("Enter");
  await h.page.waitForTimeout(1200);
  // If the view row is not visible yet, try the Explorer header as a fallback.
  const runRow = h.page.locator(".monaco-list-row").filter({ hasText: /finished/ }).first();
  if (!(await runRow.isVisible().catch(() => false))) {
    const header = h.page.getByText("Kratos Runs", { exact: true }).first();
    if (await header.isVisible().catch(() => false)) await header.click().catch(() => {});
    await h.page.waitForTimeout(800);
  }
  if (!(await runRow.isVisible().catch(() => false))) {
    const rows = await h.page.locator(".monaco-list-row").allInnerTexts().catch(() => []);
    throw new Error(`Kratos Runs row not found; visible rows: ${JSON.stringify(rows.slice(0, 20))}`);
  }
  await runRow.click({ button: "right" });
  const menuItem = h.page.locator(".monaco-menu .action-item").filter({ hasText: "Plot Monitors Against Each Other…" }).first();
  await menuItem.waitFor({ state: "visible", timeout: 10000 });
  const label = menuItem.locator(".action-label").first();
  await label.click({ position: { x: 20, y: 10 } });
  await h.page.waitForTimeout(500);
  // Some code-server builds keep the context menu mounted briefly after the
  // action fires; if it is still open, activate the focused row with Enter.
  if (await h.page.locator(".monaco-menu").filter({ hasText: "Plot Monitors Against Each Other…" }).isVisible().catch(() => false)) {
    await h.page.keyboard.press("Enter");
  }

  const firstRows = await waitRows((rows) => rows.some((r) => /Pressure n4/.test(r)) && rows.some((r) => /Pressure n9/.test(r)), "both monitors");
  ok("first monitor QuickPick lists both saved monitors", firstRows.length === 2, { firstRows });
  await clickRow("Pressure n4");
  const secondRows = await waitRows((rows) => rows.length === 1 && /Pressure n9/.test(rows[0]), "the remaining monitor");
  ok("second monitor QuickPick excludes the first choice", secondRows.length === 1, { secondRows });
  await clickRow("Pressure n9");
  const basisRows = await waitRows((rows) => rows.some((r) => /^step/i.test(r)) && rows.some((r) => /^time/i.test(r)), "step/time basis");
  ok("basis QuickPick offers step and time pairing", basisRows.length === 2, { basisRows });
  await clickRow("step");

  let plot;
  for (let i = 0; i < 120 && !plot; i++) {
    for (const frame of h.page.frames()) {
      try {
        if ((await frame.locator("#plot-app").count()) > 0 && (await frame.locator("#plot-app").isVisible())) {
          plot = frame;
          break;
        }
      } catch {
        /* frame navigated */
      }
    }
    if (!plot) await h.page.waitForTimeout(100);
  }
  if (!plot) throw new Error("paired plot webview did not open");
  await plot.waitForFunction(() => document.querySelector("#plot-chart")?.data?.length > 0 && document.querySelector("#plot-chart").getAttribute("aria-busy") !== "true", null, { timeout: 60000 });
  const chart = await plot.evaluate(() => {
    const el = document.querySelector("#plot-chart");
    const trace = el?.data?.[0];
    return {
      x: Array.from(trace?.x ?? []),
      y: Array.from(trace?.y ?? []),
      title: document.querySelector('input[aria-label="Title"], #plot-title input, input[name="title"]')?.value ?? "",
      text: document.querySelector("#plot-app")?.textContent ?? "",
    };
  });
  const xs = chart.x.map(Number), ys = chart.y.map(Number);
  ok("paired plot has one point per shared step", xs.length === 3 && xs.every(Number.isFinite) && xs[0] > 0 && xs[2] > xs[0], { chart: { x: chart.x, y: chart.y } });
  ok("paired plot draws finite Y values from both monitors", ys.length === 3 && ys.every(Number.isFinite) && ys.every((v, i) => Math.abs(v / xs[i] - 2) < 1e-4), { y: chart.y, ratio: ys.map((v, i) => v / xs[i]) });
  ok("paired plot title names both monitors", /Pressure n9 vs Pressure n4/.test(chart.text) || /Pressure n9 vs Pressure n4/.test(chart.title), { title: chart.title, excerpt: chart.text.replace(/\s+/g, " ").slice(0, 200) });
  ok("no webview page error during the monitor-pair flow", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/plot-monitor-pair-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
