// Roadmap item 60: element labels on a 1,000,000-element mesh inside the
// packaged VS Code webview. Generates a 100^3 hexahedron MDPA, turns element id
// labels on through the command line, and checks every recorded label pass —
// including the incremental centroid build and the passes triggered at several
// zoom levels — stays within one 60 Hz frame budget (16.67 ms). Chromium alone
// covered the label UI before; this drives the installed extension webview.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/large-labels.mjs
// Override the grid side with HOST_N (default 100 -> 1,000,000 hexahedra).
import { createWriteStream, mkdirSync, rmSync } from "node:fs";
import { once } from "node:events";
import { join } from "node:path";
import { ROOT, startHost, openFile, webviewFrame } from "./host.mjs";

const N = Number(process.env.HOST_N ?? 100);
const NE = N ** 3;
const FRAME_BUDGET_MS = 1000 / 60;
const ws = join(ROOT, "out/host/ws-large-labels");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
{
  const w = createWriteStream(join(ws, "huge.mdpa"));
  const put = async (s) => { if (!w.write(s)) await once(w, "drain"); };
  const idx = (i, j, k) => i + j * (N + 1) + k * (N + 1) * (N + 1) + 1;
  await put("Begin ModelPartData\nEnd ModelPartData\nBegin Properties 0\nEnd Properties\nBegin Nodes\n");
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
        s += `${c++} 0 ${[idx(i,j,k), idx(i+1,j,k), idx(i+1,j+1,k), idx(i,j+1,k), idx(i,j,k+1), idx(i+1,j,k+1), idx(i+1,j+1,k+1), idx(i,j+1,k+1)].join(" ")}\n`;
      }
    }
    await put(s);
  }
  await put("End Elements\n");
  w.end();
  await once(w, "finish");
}

const h = await startHost({ workspace: ws, settings: { "workbench.editorAssociations": { "*.mdpa": "kratos.mdpaPreview" } } });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const stats = async (f) => {
  const text = (await f.locator("#stats").innerText()).replace(/\s+/g, " ");
  const num = (label) => Number((text.match(new RegExp(`${label}\\s*([\\d.,]+)`))?.[1] ?? "0").replace(/\D/g, ""));
  return { text, nodes: num("Nodes"), elements: num("Elements") };
};
const labelsState = (f) => f.evaluate(() => {
  const el = document.getElementById("labels");
  return {
    shown: Number(el?.dataset.shown ?? -1),
    occluded: Number(el?.dataset.occluded ?? -1),
    passes: Number(el?.dataset.passes ?? 0),
    maxPassMs: Number(el?.dataset.maxPassMs ?? -1),
    passMs: Number(el?.dataset.passMs ?? -1),
    building: el?.dataset.building === "1",
    message: document.getElementById("message")?.textContent ?? "",
  };
});
const waitBuilt = async (f, minPasses = 1, timeout = 60000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const s = await labelsState(f);
    if (!s.building && s.passes >= minPasses && s.shown >= 0) return s;
    await h.page.waitForTimeout(100);
  }
  throw new Error(`labels never finished building: ${JSON.stringify(await labelsState(f))}`);
};
try {
  await openFile(h.page, "huge.mdpa");
  const f = await webviewFrame(h.page, "#stats", 300000);
  await f.waitForFunction(() => /Elements/.test(document.querySelector("#stats")?.textContent ?? ""), null, { timeout: 300000 });
  // The 400 ms post-load measures pass computes 1M element volumes; wait for
  // its Volume row so the command line is answered by an idle main thread.
  await f.waitForFunction(() => /Volume/.test(document.querySelector("#stats")?.textContent ?? ""), null, { timeout: 180000 }).catch(() => {});
  await h.page.waitForTimeout(500);
  const s0 = await stats(f);
  ok(`packaged open loaded ${NE.toLocaleString("en-US")} hexahedra`, s0.elements === NE && s0.nodes === (N + 1) ** 3, { nodes: s0.nodes, elements: s0.elements });

  // Turn element id labels on via the real command line.
  await f.fill("#cmd-input", "labels target=element source=id");
  await f.press("#cmd-input", "Enter");
  await f.waitForSelector("#label-bar", { state: "visible", timeout: 60000 });
  let st = await waitBuilt(f, 1);
  const buildPasses = st.passes;
  ok("element labels draw on the million-element mesh", st.shown > 0 && st.shown <= 6000 && !/exceed|limit/i.test(st.message), st);
  ok("the centroid build is spread across frames (no one-frame stall)", buildPasses >= 1 && st.maxPassMs <= FRAME_BUDGET_MS, { buildPasses, maxPassMs: st.maxPassMs });

  // Zoom through several levels; each camera change triggers another full pass.
  for (let level = 1; level <= 5; level++) {
    const before = await labelsState(f);
    for (let k = 0; k < 2; k++) {
      await f.evaluate(() => document.getElementById("nav-zoom-in")?.click());
      await h.page.waitForTimeout(120);
    }
    await h.page.waitForTimeout(600);
    const end = Date.now() + 10000;
    let after = await labelsState(f);
    while (Date.now() < end && after.passes <= before.passes) {
      await h.page.waitForTimeout(100);
      after = await labelsState(f);
    }
    ok(`zoom level ${level}: label pass stays within one frame budget`, after.passes > before.passes && after.maxPassMs <= FRAME_BUDGET_MS, { passDelta: after.passes - before.passes, maxPassMs: after.maxPassMs, lastPassMs: after.passMs, shown: after.shown });
  }
  st = await labelsState(f);
  ok("the label loop never exceeds the one-frame budget across every recorded pass", st.maxPassMs > 0 && st.maxPassMs <= FRAME_BUDGET_MS, { maxPassMs: st.maxPassMs, passes: st.passes });
  ok("no webview page error during the million-element label pass", pageErrors.length === 0, { pageErrors });
  console.log(`SUMMARY ${JSON.stringify({ N, elements: NE, shown: st.shown, passes: st.passes, maxPassMs: st.maxPassMs })}`);
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/large-labels-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
