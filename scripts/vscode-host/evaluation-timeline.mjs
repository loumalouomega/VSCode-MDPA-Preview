// Roadmap item 25 (second half): the Inspect Evaluation table's timeline-scrub
// behaviour under a packaged VS Code host. Picks on a filename VTK series keep
// their original frame labels across a timeline scrub, and a pick after
// scrubbing records the new frame label.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/evaluation-timeline.mjs
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-evaluation-timeline");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
copyFileSync(join(ROOT, "example", "VTK", "Main_0_2.vtk"), join(ws, "Main_0_2.vtk"));
copyFileSync(join(ROOT, "example", "VTK", "Main_0_4.vtk"), join(ws, "Main_0_4.vtk"));

const h = await startHost({ workspace: ws });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const rows = (frame) =>
  frame.evaluate(() => {
    const table = document.querySelector("#inspect-panel .inspect-eval-table");
    if (!table) return [];
    return [...table.querySelectorAll("tr")].map((tr) => [...tr.children].map((td) => (td.textContent ?? "").trim()));
  });
try {
  await openFile(h.page, "Main_0_2.vtk");
  await palette(h.page, "Open VTK Preview");
  const f = await webviewFrame(h.page, "#render-root", 60000);
  await f.waitForFunction(() => (document.querySelector("#stats")?.textContent ?? "").includes("Nodes"), null, { timeout: 60000 });
  await f.waitForSelector("#timeline-bar", { state: "visible", timeout: 20000 });
  await f.waitForFunction(() => document.querySelector("#tl-scrub")?.max === "1", null, { timeout: 20000 });
  await h.page.waitForTimeout(1000);
  const box = await f.locator("#render-root").boundingBox();
  await f.click('#toolbar button[data-action="inspect"]');
  const points = [[0.5, 0.5], [0.45, 0.4], [0.55, 0.6], [0.4, 0.55], [0.6, 0.45], [0.5, 0.4], [0.5, 0.6]];
  for (const [fx, fy] of points) {
    await h.page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await h.page.waitForTimeout(250);
    if ((await rows(f).then((r) => r.length)) >= 2) break;
  }
  const before = await rows(f);
  const header = before[0] ?? [];
  const frameCol = header.findIndex((h) => /^frame$/i.test(h));
  const beforeRows = before.slice(1);
  ok("picks populate the Evaluation table under VS Code", header.length > 0 && beforeRows.length >= 1 && frameCol >= 0, { header, beforeRows });
  ok("picks before scrubbing label frame 2", beforeRows.every((r) => r[frameCol] === "2"), { frames: beforeRows.map((r) => r[frameCol]) });

  await f.click("#tl-next");
  await f.waitForFunction(() => /Step 4/.test(document.querySelector("#tl-label")?.textContent ?? ""), null, { timeout: 20000 });
  await h.page.waitForTimeout(1000);
  const afterScrub = await rows(f);
  const preservedRows = afterScrub.slice(1);
  ok("existing Evaluation rows survive the timeline scrub with frame 2", preservedRows.length >= beforeRows.length && preservedRows.slice(0, beforeRows.length).every((r) => r[frameCol] === "2"), { preserved: preservedRows.map((r) => r[frameCol]) });

  // A fresh pick after the scrub records frame 4 while keeping the old rows.
  let grew = false;
  for (const [fx, fy] of points) {
    await h.page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await h.page.waitForTimeout(300);
    const now = (await rows(f)).slice(1);
    if (now.length > preservedRows.length) {
      grew = true;
      break;
    }
  }
  const finalRows = (await rows(f)).slice(1);
  ok("a post-scrub pick appends a row labelled frame 4", grew && finalRows.length > preservedRows.length && finalRows.some((r) => r[frameCol] === "4"), { frames: finalRows.map((r) => r[frameCol]) });
  ok("the earlier frame-2 rows are still present", finalRows.filter((r) => r[frameCol] === "2").length === preservedRows.length, { frames: finalRows.map((r) => r[frameCol]) });
  ok("no webview page error during the timeline-scrub check", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/evaluation-timeline-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
