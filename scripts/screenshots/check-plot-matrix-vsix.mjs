// Packaged-extension matrix regression for the plotting increments delivered
// after the original acceptance run (roadmap item 19): the explicit resample
// transform through the real Plots UI with recipe/CSV/metadata persistence, and
// the user-supplied .kkss-legacy-evidence.json contract through the installed
// MCP server (verified/unverified/unresolved, discovery, export protection).
// First package/install the VSIX into UI_ROOT/extensions. No injected replies.
import {offerCommand} from "./palette.mjs";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const base = process.env.UI_ROOT ?? "/tmp/opencode/plot-matrix-ui";
const workspace = path.join(base, "workspace");
const port = 8204;
await fs.mkdir(workspace, { recursive: true });
await fs.mkdir(path.join(base, "user/User"), { recursive: true });
await fs.writeFile(path.join(base, "user/User/settings.json"), JSON.stringify({
  "workbench.startupEditor": "none", "files.autoSave": "off", "kratos.showWhatsNew": false,
  "workbench.colorTheme": "Default Dark Modern", "workbench.editor.enablePreview": false,
  "workbench.secondarySideBar.defaultVisibility": "hidden",
}));

const resampleCsv = path.join(workspace, "resample.csv");
await fs.writeFile(resampleCsv, "x [m],load [N]\n0,0\n1,2\n4,10\n");
const suffix = randomBytes(4).toString("hex");
const recipeFile = path.join(workspace, `resample-recipe-${suffix}.json`);
const dataCsv = path.join(workspace, `resample-data-${suffix}.csv`);

const installed = (await fs.readdir(path.join(base, "extensions")))
  .find((name) => name.startsWith("kratos-multiphysics.vscode-mdpa-"));
assert.ok(installed, "Install the target VSIX into UI_ROOT/extensions first.");
const env = { ...process.env };
delete env.VSCODE_IPC_HOOK_CLI;

// ---- packaged MCP: legacy evidence contract --------------------------------
const vtk = (value) => `# vtk DataFile Version 3.0\nLegacy evidence fixture\nASCII\nDATASET UNSTRUCTURED_GRID\nPOINTS 3 float\n0 0 0\n1 0 0\n0 1 0\nCELLS 1 4\n3 0 1 2\nCELL_TYPES 1\n5\nPOINT_DATA 3\nSCALARS PRESSURE float 1\nLOOKUP_TABLE default\n${value} ${value + 3} ${value + 8}\n`;
const hashFile = async (file) => `sha256:${createHash("sha256").update(await fs.readFile(file)).digest("hex")}`;
const legacyDir = path.join(workspace, `legacy-${suffix}`);
await fs.mkdir(legacyDir);
const legacyMesh = path.join(legacyDir, "input.mdpa");
const legacyResult = path.join(legacyDir, "Main_0_0.vtk");
const legacyNotes = path.join(legacyDir, "notes.csv");
const legacyRecord = path.join(legacyDir, ".kkss-legacy-evidence.json");
await fs.writeFile(legacyMesh, "Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\nEnd Nodes\nBegin Elements Element2D3N\n1 0 1 2 3\nEnd Elements\n");
await fs.writeFile(legacyResult, vtk(1));
await fs.writeFile(legacyNotes, "legacy-note,protected\n1,2\n");
const evidence = {
  version: 1, kind: "kkss-legacy-evidence",
  run: { runId: "legacy-matrix-run", ownerId: "legacy-matrix-study", requestId: "legacy-matrix-request", state: "succeeded" },
  evidence: { source: "archived matrix fixture report", recordedAt: "2025-06-01T12:00:00Z" },
  mesh: { path: "input.mdpa", revision: await hashFile(legacyMesh) },
  artifacts: [
    { role: "result", path: "Main_0_0.vtk", revision: await hashFile(legacyResult) },
    { role: "result-companion", path: "notes.csv", revision: await hashFile(legacyNotes) },
  ],
};
await fs.writeFile(legacyRecord, JSON.stringify(evidence, null, 2));

const mcp = spawn(process.execPath, [path.join(base, "extensions", installed, "dist/mcpServer.js")], {
  cwd: base, env, stdio: ["pipe", "pipe", "pipe"],
});
const pending = new Map();
let buffer = "", messageId = 0, mcpStderr = "";
mcp.stderr.on("data", (chunk) => { mcpStderr += chunk; });
mcp.stdout.on("data", (chunk) => {
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    if (pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  }
});
mcp.on("exit", (code) => { for (const resolve of pending.values()) resolve({ error: { message: `MCP exited (${code}): ${mcpStderr}` } }); pending.clear(); });
const rpc = (method, params) => new Promise((resolve, reject) => {
  const id = ++messageId;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Packaged MCP ${method} exceeded 60 s: ${mcpStderr}`)); }, 60000);
  pending.set(id, (msg) => { clearTimeout(timer); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result); });
  mcp.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
});
const tool = async (name, args) => {
  const result = await rpc("tools/call", { name, arguments: args });
  const text = result.content?.[0]?.text ?? result.error?.message ?? "";
  if (result.error || result.isError) return { ok: false, error: text };
  return { ok: true, value: JSON.parse(text) };
};
let legacyEvidence;
try {
  await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "plot-matrix-acceptance", version: "1" } });
  mcp.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const unverified = (await tool("plot_run_resolve", { path: legacyResult })).value;
  assert.equal(unverified.status, "unverified");
  assert.equal(unverified.binding, undefined);
  const verified = (await tool("plot_run_resolve", { path: legacyResult, recordPath: legacyRecord })).value;
  assert.equal(verified.status, "verified");
  assert.equal(verified.binding.runId, "legacy-matrix-run");
  assert.equal(verified.binding.recordPath, legacyRecord);
  assert.match(verified.evidence.join(" "), /Legacy evidence/);
  assert.match(verified.diagnostics.join(" "), /user-supplied legacy evidence/i);
  const bound = (await tool("plot_run_bind", { recordPath: legacyRecord, path: legacyResult })).value;
  assert.deepEqual(verified.binding, bound);
  const runs = (await tool("plot_runs", { paths: [legacyRecord] })).value;
  assert.equal(runs.runs.length, 1);
  assert.equal(runs.runs[0].runId, "legacy-matrix-run");
  assert.equal(runs.runs[0].verifiable, true);
  assert.deepEqual(runs.runs[0].results, [legacyResult]);
  const recipe = {
    version: 1,
    sources: [{ id: "owned", type: "mesh", path: legacyResult, kind: "Nodes", run: bound }],
    series: [{ id: "p", source: "owned", name: "Legacy pressure", x: "Nodes:id", y: "field:Nodal:PRESSURE:0" }],
    presentation: { family: "line", title: "Legacy evidence import" },
  };
  const bounded = await tool("plot_dataset", { recipe });
  assert.equal(bounded.ok, true, bounded.error);
  assert.deepEqual(bounded.value.series[0].points.map((p) => p.y), [1, 4, 9]);
  // A plot export cannot overwrite the evidence file, mesh or a recorded artifact.
  const notesBefore = await fs.readFile(legacyNotes);
  const conflict = await tool("plot_dataset", { recipe, outputPath: legacyNotes });
  assert.equal(conflict.ok, false);
  assert.match(conflict.error, /cannot overwrite its source, run record, input or companion file/i);
  assert.deepEqual(await fs.readFile(legacyNotes), notesBefore);
  // Changed evidence invalidates the old binding; changed result bytes are unresolved.
  await fs.writeFile(legacyRecord, JSON.stringify({ ...evidence, evidence: { ...evidence.evidence, source: "different report" } }, null, 2));
  const staleBinding = await tool("plot_dataset", { recipe });
  assert.equal(staleBinding.ok, true, staleBinding.error);
  assert.equal(staleBinding.value.partial, true);
  assert.deepEqual(staleBinding.value.series.flatMap((s) => s.points ?? []), []);
  assert.match(staleBinding.value.diagnostics.join(" "), /selected run\/source identity changed/i);
  await fs.writeFile(legacyRecord, JSON.stringify(evidence, null, 2));
  const rebound = await tool("plot_dataset", { recipe });
  assert.equal(rebound.ok, true, rebound.error);
  assert.deepEqual(rebound.value.series[0].points.map((p) => p.y), [1, 4, 9]);
  await fs.writeFile(legacyResult, vtk(7));
  const staleResult = (await tool("plot_run_resolve", { path: legacyResult, recordPath: legacyRecord })).value;
  assert.equal(staleResult.status, "unresolved");
  assert.equal(staleResult.binding, undefined);
  assert.match(staleResult.diagnostics.join(" "), /revision missing or changed|stale or unresolved/i);
  await fs.writeFile(legacyResult, vtk(1));
  for (const partial of [
    { ...evidence, run: { ...evidence.run, requestId: "" } },
    { ...evidence, run: { ...evidence.run, state: "running" } },
    { ...evidence, artifacts: [{ ...evidence.artifacts[0], path: "../outside.vtk" }, evidence.artifacts[1]] },
    { ...evidence, artifacts: [evidence.artifacts[1]] },
  ]) {
    await fs.writeFile(legacyRecord, JSON.stringify(partial));
    const unresolved = (await tool("plot_run_resolve", { path: legacyResult, recordPath: legacyRecord })).value;
    assert.equal(unresolved.status, "unresolved", JSON.stringify(partial));
    assert.equal(unresolved.binding, undefined);
  }
  await fs.writeFile(legacyRecord, JSON.stringify(evidence, null, 2));
  const renamed = path.join(legacyDir, "renamed-evidence.json");
  await fs.writeFile(renamed, JSON.stringify(evidence));
  const notLegacyName = (await tool("plot_run_resolve", { path: legacyResult, recordPath: renamed })).value;
  assert.equal(notLegacyName.status, "unverified");
  assert.equal(notLegacyName.binding, undefined);
  legacyEvidence = {
    unverifiedWithoutEvidence: true, verified: true, bindingMatchesResolve: true,
    discovery: true, evaluatedValues: [1, 4, 9], exportProtected: true,
    staleEvidenceRefused: true, staleResultUnresolved: true,
    malformedOrEscapingUnresolved: 4, renamedRecordUnverified: true,
  };
} finally {
  mcp.kill("SIGTERM");
}

// ---- packaged browser: resample transform + recipe/CSV export ---------------
const password = randomBytes(24).toString("hex");
env.PASSWORD = password;
const server = spawn(process.env.CODE_SERVER ?? "/tmp/opencode/code-server-dl/bin/code-server", [
  "--bind-addr", `127.0.0.1:${port}`, "--disable-workspace-trust", "--disable-telemetry",
  "--user-data-dir", path.join(base, "user"), "--extensions-dir", path.join(base, "extensions"), workspace,
], { env, stdio: ["ignore", "pipe", "pipe"] });
const log = await fs.open(path.join(base, "server.log"), "w");
server.stdout.on("data", (chunk) => void log.write(chunk));
server.stderr.on("data", (chunk) => void log.write(chunk));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/home/vicente/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome",
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
let page;
try {
  page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  page.setDefaultTimeout(30000);
  const errors = [], violations = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.exposeFunction("__plotCsp", (value) => violations.push(value));
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (event) => void window.__plotCsp({ directive: event.violatedDirective, blocked: event.blockedURI })));
  let listening = false;
  for (let i = 0; i < 100 && !listening; i++) {
    try { listening = (await fetch(`http://127.0.0.1:${port}/healthz`)).ok; } catch {}
    if (!listening) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.ok(listening, "code-server did not start");
  await page.goto(`http://127.0.0.1:${port}/?folder=${encodeURIComponent(workspace)}`);
  if (await page.locator('input[type="password"]').count()) {
    await page.locator('input[type="password"]').fill(password);
    await page.keyboard.press("Enter");
  }
  await page.locator(".monaco-workbench").waitFor();
  const command = async (text) => {
    await page.locator(".part.titlebar").click({ position: { x: 20, y: 10 } });
    await page.keyboard.press("F1");
    const input = page.locator(".quick-input-widget input").first();
    await input.waitFor({ state: "visible" });
    await page.waitForFunction(() => document.querySelector(".quick-input-widget input")?.value.startsWith(">"));
    await offerCommand(input,page.locator(".quick-input-widget .monaco-list-row"),text);
    await page.locator(".quick-input-widget .monaco-list-row").filter({ hasText: text }).first().waitFor({ state: "visible" });
    await input.press("Enter");
    await input.waitFor({ state: "hidden" });
  };
  const frame = async () => {
    for (let i = 0; i < 150; i++) {
      for (const candidate of page.frames()) {
        if (await candidate.locator("#plot-app").count() && await candidate.locator("#plot-app").isVisible()) return candidate;
      }
      await page.waitForTimeout(100);
    }
    throw new Error("Missing plot webview");
  };
  const ready = async (plot) => {
    await plot.waitForFunction(() => document.querySelector("#plot-status")?.textContent.includes("full-resolution points") && !document.querySelector("#plot-status").textContent.startsWith("Partial"));
    await plot.waitForFunction(() => document.querySelector("#plot-chart")?.data?.length > 0 && document.querySelector("#plot-chart").getAttribute("aria-busy") !== "true");
  };
  const dialogPath = async (file) => {
    const input = page.locator(".quick-input-widget input").first();
    await input.waitFor({ state: "visible" });
    await page.locator(".quick-input-widget .monaco-list-row").first().waitFor({ state: "visible" });
    await page.waitForTimeout(700);
    await input.fill(file);
    await page.waitForTimeout(700);
    await input.press("Enter");
  };
  const approx = (actual, expected, label) => {
    assert.equal(actual.length, expected.length, label);
    actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-8, `${label}[${index}]: ${value} != ${expected[index]}`));
  };

  await command("Kratos Mesh: Scientific Plot Builder");
  let plot = await frame();
  await plot.getByRole("button", { name: "Add source", exact: true }).click();
  await plot.getByLabel("File", { exact: true }).fill(resampleCsv);
  await plot.getByLabel("File", { exact: true }).press("Tab");
  await plot.getByRole("button", { name: "Inspect source", exact: true }).click();
  await ready(plot);
  // Inspecting the first source creates its default series, so there is one
  // series row with one Add analysis control.
  assert.deepEqual(await plot.evaluate(() => document.querySelector("#plot-chart").data[0].x), [0, 1, 4]);

  // Add analysis ▸ resample on the real recipe UI.
  await plot.locator("#plot-config").getByLabel("Add analysis", { exact: true }).selectOption("resample");
  await ready(plot);
  const derived = async () => plot.evaluate(() => {
    const trace = document.querySelector("#plot-chart")?.data?.[0];
    return { x: trace?.x ?? [], y: trace?.y ?? [] };
  });
  let trace = await derived();
  approx(trace.x, [0, 1, 2, 3, 4], "linear x");
  approx(trace.y, [0, 2, 14 / 3, 22 / 3, 10], "linear y");
  await plot.getByText("Sources, transformations and diagnostics", { exact: true }).click();
  await plot.waitForFunction(() => {
    const text = document.querySelector("#plot-diagnostics")?.textContent ?? "";
    return text.includes('"op":"resample"') && /resample \(linear\): spacing 1/.test(text) && /No extrapolation or interpolation across recorded gaps/.test(text);
  });
  const transformRow = plot.locator("#plot-config .plot-transform").first();
  await transformRow.getByLabel("Method", { exact: true }).selectOption("step");
  await plot.waitForFunction(() => {
    const y = document.querySelector("#plot-chart")?.data?.[0]?.y ?? [];
    return y.length === 5 && Math.abs(y[2] - 2) < 1e-9 && Math.abs(y[3] - 2) < 1e-9;
  });
  await transformRow.getByLabel("Method", { exact: true }).selectOption("linear");
  await plot.waitForFunction(() => {
    const y = document.querySelector("#plot-chart")?.data?.[0]?.y ?? [];
    return y.length === 5 && Math.abs(y[2] - 14 / 3) < 1e-9;
  });
  trace = await derived();
  approx(trace.y, [0, 2, 14 / 3, 22 / 3, 10], "restored linear y");

  // Save the recipe with the transform; the saved JSON is the version-1 recipe.
  await plot.getByRole("button", { name: "Save recipe", exact: true }).click();
  await dialogPath(recipeFile);
  await plot.waitForFunction(() => document.querySelector("#plot-status")?.textContent.startsWith("Recipe saved:"));
  const saved = JSON.parse(await fs.readFile(recipeFile, "utf8"));
  assert.deepEqual(saved.series[0].transforms, [{ op: "resample", spacing: 1, method: "linear" }]);

  // CSV + metadata: full-resolution derived grid plus original observations.
  await plot.getByRole("button", { name: "CSV + metadata", exact: true }).click();
  await dialogPath(dataCsv);
  await plot.waitForFunction(() => document.querySelector("#plot-status")?.textContent.startsWith("Full-resolution data saved:"));
  const csvLines = readFileSync(dataCsv, "utf8").split(/\r?\n/).filter(Boolean);
  const header = csvLines[0].split(",");
  const stage = header.indexOf("stage"), xCol = header.indexOf("x"), yCol = header.indexOf("y");
  const rows = csvLines.slice(1).map((line) => line.split(","));
  const derivedRows = rows.filter((row) => row[stage] === "derived").map((row) => [Number(row[xCol]), Number(row[yCol])]);
  const originalRows = rows.filter((row) => row[stage] === "original").map((row) => [Number(row[xCol]), Number(row[yCol])]);
  assert.deepEqual(derivedRows.map((r) => r[0]), [0, 1, 2, 3, 4]);
  derivedRows.map((r) => r[1]).forEach((v, i) => assert.ok(Math.abs(v - [0, 2, 14 / 3, 22 / 3, 10][i]) < 1e-8));
  assert.deepEqual(originalRows, [[0, 0], [1, 2], [4, 10]]);
  const manifest = JSON.parse(await fs.readFile(dataCsv + ".kratosplot.json", "utf8"));
  assert.deepEqual(manifest.recipe.series[0].transforms, [{ op: "resample", spacing: 1, method: "linear" }]);
  assert.match(manifest.series[0].id, /^series\d+$/);
  await plot.locator("#plot-config").evaluate((element) => { element.scrollTop = 0; });
  await page.screenshot({ path: path.join(root, "doc/public/screenshots/plot-resample-recipe.png") });

  assert.equal(await page.locator(".tab.dirty").count(), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(violations, []);
  console.log(JSON.stringify({
    packaged: true,
    resampleTransform: { method: ["linear", "step", "linear"], derivedPoints: derivedRows.length, originalPoints: originalRows.length, savedRecipe: true, csvManifest: true },
    legacyEvidence,
    meshDirty: false,
    pageErrors: errors,
    cspViolations: violations,
    screenshots: ["plot-resample-recipe.png"],
  }, null, 2));
} catch (error) {
  if (page) {
    await page.screenshot({ path: path.join(base, "failure.png") }).catch(() => {});
    await fs.writeFile(path.join(base, "failure.txt"), `${await page.locator("body").innerText()}\nFrames: ${page.frames().map((f) => f.url()).join("\n")}`).catch(() => {});
  }
  throw error;
} finally {
  await browser.close();
  server.kill("SIGTERM");
  await log.close();
}
