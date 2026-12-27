// Roadmap item 19: latency, memory, cancellation and extension-host round trips
// while the packaged Plots webview collects large inputs under code-server
// (Linux `/proc` memory). It is NOT a desktop VS Code or Remote-SSH budget.
// Cases: `table` (CSV rows), `mesh` (a nodal field of a hex block, one row per
// node) and `history` (one node of a VTK series). `frameGapMs` is the longest
// gap between animation frames in the plot webview; `hostRoundTripMs` is the
// round trip of a cheap message from a second preview while collecting.
//   PLOT_CASES=table,mesh,history PLOT_REPS=3 NODE_PATH=<dir with playwright-core> node scripts/vscode-host/plot-memory.mjs
import { plotFixtures } from "../plotFixtures.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame, memoryByRole, roundedMB } from "./host.mjs";

const ROWS = Number(process.env.PLOT_ROWS ?? 1_000_000);
const REPS = Number(process.env.PLOT_REPS ?? 3);
const CASES = (process.env.PLOT_CASES ?? "table,mesh,history").split(",");
const N = Number(process.env.PLOT_MESH_N ?? 99);
const STEPS = Number(process.env.PLOT_STEPS ?? 100);
const STEP_NODES = Number(process.env.PLOT_STEP_NODES ?? 50_000);
const ws = join(ROOT, "out", "host", "ws-plot-memory");
mkdirSync(ws, { recursive: true });
const { csv, recipes } = plotFixtures(ws, { ROWS, CASES, N, STEPS, STEP_NODES });
for (const [name, recipe] of Object.entries(recipes)) writeFileSync(join(ws, `${name}.recipe.json`), JSON.stringify(recipe));

const status = () => document.querySelector("#plot-status")?.textContent ?? "";
const out = { rows: ROWS, meshNodes: (N + 1) ** 3, steps: STEPS, stepNodes: STEP_NODES, runs: [] };
for (const kind of CASES) for (let rep = 0; rep < REPS; rep++) {
  let host;
  let timer;
  const run = { case: kind };
  out.runs.push(run);
  try {
    host = await startHost({
      workspace: ws,
      port: 8302,
      settings: { "workbench.editorAssociations": { "*.mdpa": "kratos.mdpaPreview" } },
    });
    const page = host.page;
    // Keep the webview's VS Code API so the test can send its own ping.
    await page.addInitScript(() => {
      let real;
      Object.defineProperty(window, "acquireVsCodeApi", {
        configurable: true,
        get() {
          return real ? () => (window.__api = real()) : undefined;
        },
        set(value) {
          real = value;
        },
      });
    });
    // The builder first: with a preview active the same command opens the plot
    // pane inside that preview instead.
    await palette(page, "Kratos Mesh: Scientific Plot Builder");
    const plot = await webviewFrame(page, "#plot-app", 60000);
    await openFile(page, "small.mdpa");
    const other = await webviewFrame(page, "#stats", 60000);
    await palette(page, "View: Move Editor into Next Group");
    await page.waitForTimeout(1500);
    const ping = () =>
      other.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const started = performance.now();
            const timer = setTimeout(() => reject(new Error("no reply to the ping in 30 s")), 30000);
            const onReply = (event) => {
              if (event.data?.type !== "viewLayers") return;
              clearTimeout(timer);
              window.removeEventListener("message", onReply);
              resolve(performance.now() - started);
            };
            window.addEventListener("message", onReply);
            window.__api.postMessage({ type: "viewLayersLoad" });
          })
      );
    if (kind === "table") {
      await plot.getByRole("button", { name: "Add source", exact: true }).click();
      await plot.getByLabel("File", { exact: true }).fill(csv);
      await plot.getByLabel("File", { exact: true }).press("Tab");
    } else {
      await plot.getByRole("button", { name: "Load recipe", exact: true }).click();
      // The file dialog lists the workspace; pick the recipe's row.
      const dialog = page.locator(".quick-input-widget");
      await dialog.locator(".monaco-list-row").filter({ hasText: `${kind}.recipe.json` }).first().click();
      await dialog.waitFor({ state: "hidden" });
    }
    await page.waitForTimeout(1000);
    run.idleRoundTripMs = Math.round(await ping());
    run.idleMB = roundedMB(memoryByRole());
    const peak = { ...memoryByRole() };
    timer = setInterval(() => {
      for (const [k, v] of Object.entries(memoryByRole())) peak[k] = Math.max(peak[k] ?? 0, v);
    }, 100);
    const drawn = () =>
      plot.waitForFunction(
        () => {
          const text = document.querySelector("#plot-status")?.textContent ?? "";
          const chart = document.querySelector("#plot-chart");
          return text.includes("full-resolution points") && !text.startsWith("Partial")
            && chart?.data?.length > 0 && chart.getAttribute("aria-busy") !== "true";
        },
        null,
        { timeout: 300000 }
      );
    await plot.evaluate(() => {
      window.__gap = 0;
      let last = performance.now();
      const tick = (now) => {
        window.__gap = Math.max(window.__gap, now - last);
        last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    let started = Date.now();
    await plot.getByRole("button", { name: kind === "table" ? "Add series" : "Refresh", exact: true }).click();
    let collecting = true;
    const trips = [];
    const pinger = (async () => {
      while (collecting) {
        trips.push(await ping());
        await page.waitForTimeout(100);
      }
    })();
    await drawn();
    collecting = false;
    await pinger;
    run.hostRoundTripMs = { max: Math.round(Math.max(...trips)), samples: trips.length };
    run.drawSeconds = Math.round((Date.now() - started) / 100) / 10;
    run.frameGapMs = Math.round(await plot.evaluate(() => window.__gap));
    run.status = await plot.evaluate(status);
    await page.waitForTimeout(5000);
    run.settledMB = roundedMB(memoryByRole());

    // Cancel a second collection of the same table and time the acknowledgement.
    await plot.getByRole("button", { name: "Refresh", exact: true }).click();
    await plot.waitForFunction(() => document.querySelector("#plot-status")?.textContent.startsWith("Collecting"));
    started = Date.now();
    await plot.getByRole("button", { name: "Cancel", exact: true }).click();
    await plot.waitForFunction(() => document.querySelector("#plot-status")?.textContent.startsWith("Partial result"));
    run.cancelMs = Date.now() - started;
    await page.waitForTimeout(5000);
    run.afterCancelMB = roundedMB(memoryByRole());
    clearInterval(timer);
    run.peakMB = roundedMB(peak);
    await palette(page, "View: Close All Editors");
    await page.waitForTimeout(15000);
    run.closedMB = roundedMB(memoryByRole());
    run.ok = true;
  } catch (err) {
    run.ok = false;
    run.error = String(err?.message ?? err);
    await host?.page?.screenshot({ path: join(ROOT, "out", "host", "plot-memory-fail.png") }).catch(() => {});
    process.exitCode = 1;
  } finally {
    clearInterval(timer);
    await host?.stop?.().catch(() => {});
    await new Promise((r) => setTimeout(r, 3000));
  }
  console.log(run.ok ? "PASS" : "FAIL", JSON.stringify(run));
}
writeFileSync(join(ROOT, "out", "host", "plot-memory.json"), JSON.stringify(out, null, 2));
