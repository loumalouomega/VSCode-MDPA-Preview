// Roadmap item 19: latency, memory, cancellation and extension-host round trips
// while the packaged Plots webview collects large inputs under code-server
// (Linux `/proc` memory). It is NOT a desktop VS Code or Remote-SSH budget.
// Cases: `table` (CSV rows), `mesh` (a nodal field of a hex block, one row per
// node) and `history` (one node of a VTK series). `frameGapMs` is the longest
// gap between animation frames in the plot webview; `hostRoundTripMs` is the
// round trip of a cheap message from a second preview while collecting.
//   PLOT_CASES=table,mesh,history PLOT_REPS=3 NODE_PATH=<dir with playwright-core> node scripts/vscode-host/plot-memory.mjs
import { closeSync, mkdirSync, openSync, writeFileSync, writeSync } from "node:fs";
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

// A hex block with one nodal field: the mesh source plots it against node id.
const mesh = join(ws, "grid.mdpa");
if (CASES.includes("mesh")) {
  const idx = (i, j, k) => i + j * (N + 1) + k * (N + 1) * (N + 1) + 1;
  const fd = openSync(mesh, "w");
  writeSync(fd, "Begin Nodes\n");
  for (let k = 0; k <= N; k++) {
    let s = "";
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) s += `${idx(i, j, k)} ${i} ${j} ${k}\n`;
    writeSync(fd, s);
  }
  writeSync(fd, "End Nodes\nBegin Elements Element3D8N\n");
  let c = 1;
  for (let k = 0; k < N; k++) {
    let s = "";
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++)
        s += `${c++} 0 ${[idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k), idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1)].join(" ")}\n`;
    writeSync(fd, s);
  }
  writeSync(fd, "End Elements\nBegin NodalData PRESSURE\n");
  for (let n = 1, s = ""; n <= (N + 1) ** 3; n++) {
    s += `${n} 0 ${Math.sin(n * 0.01)}\n`;
    if (n % 10000 === 0 || n === (N + 1) ** 3) {
      writeSync(fd, s);
      s = "";
    }
  }
  writeSync(fd, "End NodalData\n");
  closeSync(fd);
}
// A VTK series of point clouds: the history source reads one node from every step.
if (CASES.includes("history")) {
  let head = `# vtk DataFile Version 3.0\nhistory\nASCII\nDATASET UNSTRUCTURED_GRID\nPOINTS ${STEP_NODES} float\n`;
  for (let n = 0; n < STEP_NODES; n++) head += `${n % 100} ${Math.floor(n / 100)} 0\n`;
  head += `CELLS ${STEP_NODES} ${2 * STEP_NODES}\n`;
  for (let n = 0; n < STEP_NODES; n++) head += `1 ${n}\n`;
  head += `CELL_TYPES ${STEP_NODES}\n${"1\n".repeat(STEP_NODES)}POINT_DATA ${STEP_NODES}\nSCALARS TEMP float 1\nLOOKUP_TABLE default\n`;
  for (let step = 0; step < STEPS; step++) {
    let values = "";
    for (let n = 0; n < STEP_NODES; n++) values += `${(n + step) % 1000}\n`;
    writeFileSync(join(ws, `Main_0_${step}.vtk`), head + values);
  }
}
writeFileSync(
  join(ws, "small.mdpa"),
  "Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\nEnd Nodes\nBegin Elements Element2D3N\n1 0 1 2 3\nEnd Elements\n"
);
const recipes = {
  mesh: {
    version: 1,
    sources: [{ id: "m", type: "mesh", path: mesh, kind: "Nodes" }],
    series: [{ id: "s", source: "m", name: "Pressure", x: "Nodes:id", y: "field:Nodal:PRESSURE:0" }],
    presentation: { family: "line", title: "Scientific plot" },
  },
  history: {
    version: 1,
    sources: [{ id: "h", type: "history", path: join(ws, "Main_0_0.vtk"), kind: "Nodal", entityId: 5, variable: "TEMP" }],
    series: [{ id: "s", source: "h", name: "Temperature", x: "frame", y: "v0" }],
    presentation: { family: "line", title: "Scientific plot" },
  },
};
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
