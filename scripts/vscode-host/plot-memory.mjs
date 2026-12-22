// Roadmap item 19: latency, memory and cancellation of a million-row table in
// the packaged Plots webview under code-server (Linux `/proc` memory). It is
// NOT a desktop VS Code or Remote-SSH budget. `frameGapMs` is the longest gap
// between animation frames in the plot webview while the table was collected
// and drawn; it says nothing about the extension host's responsiveness.
//   PLOT_ROWS=1000000 PLOT_REPS=3 NODE_PATH=<dir with playwright-core> node scripts/vscode-host/plot-memory.mjs
import { closeSync, mkdirSync, openSync, statSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, webviewFrame, memoryByRole, roundedMB } from "./host.mjs";

const ROWS = Number(process.env.PLOT_ROWS ?? 1_000_000);
const REPS = Number(process.env.PLOT_REPS ?? 3);
const ws = join(ROOT, "out", "host", "ws-plot-memory");
mkdirSync(ws, { recursive: true });
const csv = join(ws, "large.csv");
{
  const fd = openSync(csv, "w");
  writeSync(fd, "t,a,b,c,d,e,f,g\n");
  for (let start = 0; start < ROWS; start += 10000) {
    let s = "";
    for (let i = start; i < Math.min(ROWS, start + 10000); i++)
      s += `${i},${i * 0.5},${i % 17},${i % 23},${i % 29},${i % 31},${i % 37},${i % 41}\n`;
    writeSync(fd, s);
  }
  closeSync(fd);
}

const status = () => document.querySelector("#plot-status")?.textContent ?? "";
const out = { rows: ROWS, fileMB: Math.round(statSync(csv).size / 1e6), runs: [] };
for (let rep = 0; rep < REPS; rep++) {
  let host;
  let timer;
  const run = {};
  out.runs.push(run);
  try {
    host = await startHost({ workspace: ws, port: 8302 });
    const page = host.page;
    await palette(page, "Kratos Mesh: Scientific Plot Builder");
    const plot = await webviewFrame(page, "#plot-app", 60000);
    await plot.getByRole("button", { name: "Add source", exact: true }).click();
    await plot.getByLabel("File", { exact: true }).fill(csv);
    await plot.getByLabel("File", { exact: true }).press("Tab");
    await page.waitForTimeout(1000);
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
    await plot.getByRole("button", { name: "Add series", exact: true }).click();
    await drawn();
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
