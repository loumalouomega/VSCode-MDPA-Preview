// Roadmap item 2: end-to-end memory of one large-mesh open in a packaged
// code-server host, sampled from /proc (Linux only). It covers the extension
// host (which holds the workers and the meshio++ MEMFS staging) and the browser
// processes that hold the webview, at the same instants. code-server with
// headless software GL proves packaged behaviour: it is NOT a desktop VS Code
// or Remote-SSH budget.
// HOST_CYCLES repeats open and close in one host, which separates memory the
// process keeps after a close from memory that grows with every open. HOST_N
// must be large enough for a file above the 5 MB summary threshold of the
// streamed scenario (about 45).
//   HOST_N=100 HOST_CYCLES=3 NODE_PATH=<dir with playwright-core> node scripts/vscode-host/memory.mjs
import { createWriteStream, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const N = Number(process.env.HOST_N ?? 100);
const CYCLES = Number(process.env.HOST_CYCLES ?? 1);
const ws = join(ROOT, "out", "host", "ws-memory");
mkdirSync(ws, { recursive: true });

const idx = (i, j, k) => i + j * (N + 1) + k * (N + 1) * (N + 1) + 1;
const hex = (i, j, k) => [
  idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
  idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
];
// The same structured hex block as .mdpa (native parser) and Gmsh 2.2 .msh
// (meshio++, so the file is staged into the wasm filesystem first).
async function writeFixture(path, format) {
  const w = createWriteStream(path);
  const put = async (s) => {
    if (!w.write(s)) await once(w, "drain");
  };
  const msh = format === "msh";
  await put(msh ? `$MeshFormat\n2.2 0 8\n$EndMeshFormat\n$Nodes\n${(N + 1) ** 3}\n` : "Begin Nodes\n");
  for (let k = 0; k <= N; k++) {
    let s = "";
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) s += `${idx(i, j, k)} ${i} ${j} ${k}\n`;
    await put(s);
  }
  await put(msh ? `$EndNodes\n$Elements\n${N ** 3}\n` : "End Nodes\nBegin Elements Element3D8N\n");
  let c = 1;
  for (let k = 0; k < N; k++) {
    let s = "";
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) s += `${c++} ${msh ? "5 2 0 0" : "0"} ${hex(i, j, k).join(" ")}\n`;
    }
    await put(s);
  }
  await put(msh ? "$EndElements\n" : "End Elements\n");
  w.end();
  await once(w, "finish");
}
await writeFixture(join(ws, "grid.mdpa"), "mdpa");
await writeFixture(join(ws, "gmsh.msh"), "msh");

/** Resident MB per role, over every process the host and its browser own. */
function sample() {
  const mb = { extensionHost: 0, codeServerOther: 0, renderers: 0, browserOther: 0 };
  for (const pid of readdirSync("/proc")) {
    if (!/^\d+$/.test(pid) || Number(pid) === process.pid) continue;
    let cmd, rss;
    try {
      cmd = readFileSync(`/proc/${pid}/cmdline`, "utf8").replace(/\0/g, " ");
      rss = Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1] ?? 0) / 1024;
    } catch {
      continue; // the process ended between the two reads
    }
    if (cmd.includes("chrome-linux64")) mb[cmd.includes("--type=renderer") ? "renderers" : "browserOther"] += rss;
    else if (cmd.includes("--type=extensionHost")) mb.extensionHost += rss;
    else if (cmd.includes("code-server")) mb.codeServerOther += rss;
  }
  mb.total = Object.values(mb).reduce((a, b) => a + b, 0);
  return mb;
}
const rounded = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.round(v)]));

const scenarios = [
  { name: "mdpa full load", file: "grid.mdpa", settings: {} },
  { name: "msh full load (meshio++ staging)", file: "gmsh.msh", settings: {} },
  { name: "mdpa streamed preview", file: "grid.mdpa", stream: true, settings: { "kratos.preview.summaryThresholdMb": 5 } },
];

const out = { N, cells: N ** 3, nodes: (N + 1) ** 3, results: [] };
for (const sc of scenarios) {
  let host;
  let timer;
  const result = { name: sc.name, fileMB: Math.round(statSync(join(ws, sc.file)).size / 1e6) };
  out.results.push(result);
  try {
    host = await startHost({
      workspace: ws,
      port: 8301,
      settings: {
        "workbench.editorAssociations": { "*.mdpa": "kratos.mdpaPreview", "*.msh": "kratos.vtkPreview" },
        ...sc.settings,
      },
    });
    result.idleMB = rounded(sample());
    result.cycles = [];
    for (let cycle = 0; cycle < CYCLES; cycle++) {
      const peak = { ...sample() };
      timer = setInterval(() => {
        for (const [k, v] of Object.entries(sample())) peak[k] = Math.max(peak[k] ?? 0, v);
      }, 100);
      const started = Date.now();
      await openFile(host.page, sc.file);
      if (sc.stream) {
        const f = await webviewFrame(host.page, "#summary-preview-surface", 180000);
        await f.click("#summary-preview-surface");
        await f.waitForFunction(
          () => document.querySelector("#message")?.textContent?.includes("Streaming surface preview"),
          null,
          { timeout: 300000 }
        );
      } else {
        const f = await webviewFrame(host.page, "#stats", 180000);
        await f.waitForFunction(() => /Elements/.test(document.querySelector("#stats")?.innerText ?? ""), null, {
          timeout: 300000,
        });
      }
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      await host.page.waitForTimeout(10000);
      const settledMB = rounded(sample());
      clearInterval(timer);
      await palette(host.page, "View: Close All Editors");
      await host.page.waitForTimeout(15000);
      // Each role peaks on its own schedule; `total` is the largest simultaneous sum.
      result.cycles.push({ seconds, peakMB: rounded(peak), settledMB, closedMB: rounded(sample()) });
    }
    result.ok = true;
  } catch (err) {
    result.ok = false;
    result.error = String(err?.message ?? err);
    await host?.page?.screenshot({ path: join(ROOT, "out", "host", "memory-fail.png") }).catch(() => {});
    process.exitCode = 1;
  } finally {
    clearInterval(timer);
    await host?.stop?.().catch(() => {});
    await new Promise((r) => setTimeout(r, 3000));
  }
  console.log(result.ok ? "PASS" : "FAIL", JSON.stringify(result));
}
writeFileSync(join(ROOT, "out", "host", "memory.json"), JSON.stringify(out, null, 2));
