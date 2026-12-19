// Roadmap item 25 (first half): the Kratos Runs ▸ Quantity Across Runs…
// tree command and its monitor QuickPick under a packaged VS Code host. Two
// isolated runs with recorded settings and result series are listed by the run
// tree; choosing the saved monitor opens the per-run Markdown table with the
// varied parameter column and the last evaluated value of each run.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/quantity-across-runs.mjs
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { ROOT, startHost } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-quantity-across-runs");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
copyFileSync(join(ROOT, "src/test/fixtures/mdpa/beam_frame.mdpa"), join(ws, "beam.mdpa"));
const hash = (value) => createHash("sha256").update(value).digest("hex");
writeFileSync(
  join(ws, "beam.kratosmonitors.json"),
  JSON.stringify({
    version: 1,
    monitors: [
      { id: "p4", name: "Pressure n4", source: { type: "history", kind: "Nodal", entityId: 4, variable: "PRESSURE" } },
    ],
  })
);

function makeRun(name, frames, load, requestId) {
  const dir = join(ws, "runs", name);
  mkdirSync(join(dir, "vtk_output"), { recursive: true });
  writeFileSync(join(dir, "beam.mdpa"), "Begin Nodes\nEnd Nodes\n");
  for (const step of frames) copyFileSync(join(ROOT, "example", "VTK", `Main_0_${step}.vtk`), join(dir, "vtk_output", `Main_0_${step}.vtk`));
  writeFileSync(
    join(dir, ".kkss-execution.json"),
    JSON.stringify({
      version: 1,
      requestId,
      ownerId: "quantity-study",
      state: "succeeded",
      runDirectory: dir,
      meshPath: join(dir, "beam.mdpa"),
      createdAt: 1,
      updatedAt: 2,
      artifacts: [],
    })
  );
  const settings = {
    version: 1,
    problemtypeId: "structural",
    values: { problem: { endTime: 1 } },
    assignments: [{ conditionId: "load", smpPath: "Top", values: { modulus: load } }],
    materials: [],
    output: {},
  };
  writeFileSync(
    join(dir, "kkss-preparation-v1.json"),
    JSON.stringify({
      version: 1,
      producer: { name: "vscode-mdpa.case-generator", source: "builtin", scriptRevision: hash("m") },
      problemtype: "structural",
      sourceMesh: { name: "beam.mdpa", revision: "1".repeat(64) },
      solverMesh: { name: "beam.mdpa", revision: "1".repeat(64) },
      primaryDocument: "ProjectParameters.json",
      driverScript: "MainKratos.py",
      settings,
      settingsRevision: hash(JSON.stringify(settings)),
      effectiveParameters: {},
      units: { state: "undeclared", reason: "none" },
      findings: [],
      inputs: [
        { name: "MainKratos.py", revision: hash("m") },
        { name: "ProjectParameters.json", revision: hash("p") },
      ],
    })
  );
  writeFileSync(
    join(ws, `${name}.kratosrun.json`),
    JSON.stringify({
      version: 1,
      runId: `${name}-run`,
      stem: name,
      meshFile: join(dir, "beam.mdpa"),
      status: "finished",
      launchMode: "output",
      argv: ["python3", "MainKratos.py"],
      startedAt: 1,
      endedAt: 2000,
      exitCode: 0,
      launchedBy: "extension",
      requestId,
      ownerId: "quantity-study",
      runDirectory: dir,
      sourceMesh: join(ws, "beam.mdpa"),
    })
  );
}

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
const waitQuick = async (predicate, what) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    const rows = await visibleRows().catch(() => []);
    if (rows.length > 0 && predicate(rows)) return rows;
    await h.page.waitForTimeout(150);
  }
  throw new Error(`QuickPick did not show ${what}: ${JSON.stringify(await visibleRows().catch(() => []))}`);
};
try {
  // Sidecars exist only after activation so the workspace watcher adopts both
  // runs into the Kratos Runs tree (as on a reload or a terminal driver).
  makeRun("run-a", ["2", "4", "6"], 100, "req-a");
  makeRun("run-b", ["2", "4"], 200, "req-b");
  await h.page.waitForTimeout(2500);
  await h.page.locator(".part.titlebar").click({ position: { x: 20, y: 10 } });
  await h.page.keyboard.press("F1");
  const paletteInput = h.page.locator(".quick-input-widget input").first();
  await paletteInput.waitFor({ state: "visible", timeout: 10000 });
  await paletteInput.fill(">Focus on Kratos Runs");
  await h.page.waitForTimeout(600);
  await paletteInput.press("Enter");
  await h.page.waitForTimeout(1200);
  const runRow = h.page.locator(".monaco-list-row").filter({ hasText: /run-a.*finished/ }).first();
  if (!(await runRow.isVisible().catch(() => false))) {
    const rows = await h.page.locator(".monaco-list-row").allInnerTexts().catch(() => []);
    throw new Error(`run row not found; visible rows: ${JSON.stringify(rows.slice(0, 20))}`);
  }
  await runRow.click({ button: "right" });
  const menuItem = h.page.locator(".monaco-menu .action-item").filter({ hasText: "Quantity Across Runs…" }).first();
  await menuItem.waitFor({ state: "visible", timeout: 10000 });
  await menuItem.locator(".action-label").first().click({ position: { x: 20, y: 10 } });
  await h.page.waitForTimeout(500);
  if (await h.page.locator(".monaco-menu").filter({ hasText: "Quantity Across Runs…" }).isVisible().catch(() => false)) {
    await h.page.keyboard.press("Enter");
  }
  const rows = await waitQuick((items) => items.some((row) => /Pressure n4/.test(row)), "the saved monitor");
  ok("Quantity Across Runs QuickPick lists the saved monitor", rows.length === 2 || rows.length === 1, { rows });
  await h.page.locator(".quick-input-widget .monaco-list-row").filter({ hasText: /Pressure n4/ }).first().click();
  // The Markdown document opens in a text editor with the report table.
  let report = "";
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    report = await h.page.locator(".monaco-editor .view-lines").first().innerText().catch(() => "");
    if (/Quantity across runs/.test(report)) break;
    await h.page.waitForTimeout(250);
  }
  ok("Quantity Across Runs opened the Markdown report", /Quantity\s+across\s+runs/.test(report) && /p4|Pressure n4/.test(report), { excerpt: report.replace(/\s+/g, " ").slice(0, 260) });
  ok("report has one row per isolated run with the varied parameter column", /req-a/.test(report) && /req-b/.test(report) && /assignments/.test(report), { excerpt: report.replace(/\s+/g, " ").slice(0, 600) });
  ok("report carries the last-frame values (6.948 in req-a, 3.032 in req-b)", /6\.94|6\.947/.test(report) && /3\.03|3\.032/.test(report), { excerpt: report.replace(/\s+/g, " ").slice(0, 600) });
  ok("no webview page error during Quantity Across Runs", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/quantity-across-runs-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
