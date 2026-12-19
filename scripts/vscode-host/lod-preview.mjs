// Roadmap item 2 in a packaged VS Code host (code-server proves packaged
// behaviour, not desktop/Remote-SSH budgets): the real MDPA provider streams
// an early `lodPreview` from partial geometry before the full `model` on a
// >8 MB file, and above `kratos.preview.summaryThresholdMb` the summary card's
// "Stream surface preview" action posts a complete streamed `lodPreview` from
// the block-wise reader without loading a model.
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const N = Number(process.env.HOST_N ?? 110);
const ws = join(ROOT, "out", "host", "ws-lod-preview");
mkdirSync(ws, { recursive: true });
const fixture = join(ws, "grid.mdpa");
{
  const idx = (i, j, k) => i + j * (N + 1) + k * (N + 1) * (N + 1) + 1;
  const w = createWriteStream(fixture);
  const put = async (s) => {
    if (!w.write(s)) await once(w, "drain");
  };
  await put("Begin Nodes\n");
  for (let k = 0; k <= N; k++) {
    let s = "";
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) s += `${idx(i, j, k)} ${i} ${j} ${k}\n`;
    await put(s);
  }
  await put("End Nodes\nBegin Elements Element3D8N\n");
  let c = 1;
  for (let k = 0; k < N; k++) {
    let s = "";
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const q = [
          idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
          idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
        ];
        s += `${c++} 0 ${q.join(" ")}\n`;
      }
    }
    await put(s);
  }
  await put("End Elements\n");
  w.end();
  await once(w, "finish");
}

const cells = N ** 3;
const nodes = (N + 1) ** 3;
const out = { N, cells, nodes, checks: {} };
const ok = (name, pass, extra = {}) => {
  out.checks[name] = { pass, ...extra };
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const attachRecorder = (page) =>
  page.addInitScript(() => {
    window.__types = [];
    const orig = Window.prototype.addEventListener;
    Window.prototype.addEventListener = function (type, fn, opts) {
      if (type === "message" && typeof fn === "function") {
        const wrapped = function (event) {
          const d = event?.data;
          if (d && typeof d.type === "string") {
            window.__types.push({
              type: d.type,
              t: Math.round(performance.now()),
              streamed: d.type === "lodPreview" ? !!d.streamed : undefined,
              complete: d.type === "lodPreview" ? !!d.complete : undefined,
              bytesRead: d.type === "lodPreview" ? d.bytesRead : undefined,
              totalBytes: d.type === "lodPreview" ? d.totalBytes : undefined,
              partialCells: d.type === "lodPreview" ? d.partialCells : undefined,
              sampledCells: d.type === "lodPreview" ? d.sampledCells : undefined,
              totalCells: d.type === "lodPreview" ? d.totalCells : undefined,
            });
          }
          return fn.call(this, event);
        };
        return orig.call(this, type, wrapped, opts);
      }
      return orig.call(this, type, fn, opts);
    };
  });

let host;
try {
  // ---- 1. Early LOD preview before the full model ------------------------
  host = await startHost({
    workspace: ws,
    port: 8298,
    settings: { "workbench.editorAssociations": { "*.mdpa": "kratos.mdpaPreview" } },
  });
  await attachRecorder(host.page);
  await openFile(host.page, "grid.mdpa");
  const frame = await webviewFrame(host.page, "#stats", 180000);
  await frame.waitForFunction(() => window.__types?.some((m) => m.type === "model"), null, { timeout: 180000 });
  await frame.waitForFunction(() => document.querySelector("#stats")?.innerText.includes("Elements"), null, { timeout: 180000 });
  await host.page.waitForTimeout(500);
  const earlyTypes = await frame.evaluate(() => window.__types ?? []);
  const previewIdx = earlyTypes.findIndex((m) => m.type === "lodPreview" && !m.streamed);
  const modelIdx = earlyTypes.findIndex((m) => m.type === "model");
  const early = previewIdx >= 0 ? earlyTypes[previewIdx] : undefined;
  out.earlyPreview = { order: earlyTypes.map((m) => m.type), preview: early, modelAt: modelIdx >= 0 ? earlyTypes[modelIdx].t : undefined };
  ok(
    "early lodPreview arrives before the full model",
    previewIdx >= 0 && modelIdx > previewIdx && !!early && early.bytesRead > 0 && early.bytesRead < early.totalBytes && early.partialCells > 0,
    out.earlyPreview
  );
  await host.stop();
  host = undefined;

  // ---- 2. Block-wise summary preview above the threshold ----------------
  host = await startHost({
    workspace: ws,
    port: 8298,
    settings: {
      "workbench.editorAssociations": { "*.mdpa": "kratos.mdpaPreview" },
      "kratos.preview.summaryThresholdMb": 5,
    },
  });
  await attachRecorder(host.page);
  await openFile(host.page, "grid.mdpa");
  const summaryFrame = await webviewFrame(host.page, "#summary-preview-surface", 120000);
  await summaryFrame.waitForSelector("#summary-preview-surface", { timeout: 120000 });
  await summaryFrame.click("#summary-preview-surface");
  await summaryFrame.waitForFunction(
    () => document.querySelector("#message")?.textContent?.includes("Streaming surface preview"),
    null,
    { timeout: 120000 }
  );
  await host.page.waitForTimeout(500);
  const summaryState = await summaryFrame.evaluate(() => ({
    types: window.__types ?? [],
    message: document.querySelector("#message")?.textContent ?? "",
    dataset: document.body.dataset.lodPreview ?? null,
  }));
  const streamed = summaryState.types.find((m) => m.type === "lodPreview" && m.streamed);
  out.streamedPreview = {
    order: summaryState.types.map((m) => m.type),
    preview: streamed,
    message: summaryState.message,
    dataset: summaryState.dataset,
  };
  ok(
    "summary Stream surface preview posts a complete streamed lodPreview without a model",
    !!streamed &&
      streamed.complete === true &&
      streamed.totalCells === cells &&
      streamed.sampledCells > 0 &&
      streamed.sampledCells <= 12_000 &&
      summaryState.types.some((m) => m.type === "meshSummary") &&
      !summaryState.types.some((m) => m.type === "model") &&
      summaryState.dataset === "1",
    out.streamedPreview
  );
  writeFileSync(join(ROOT, "out", "host", "lod-preview.json"), JSON.stringify(out, null, 2));
} catch (err) {
  console.error(err);
  await host?.page?.screenshot({ path: join(ROOT, "out", "host", "lod-preview-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await host?.stop?.().catch(() => {});
}
