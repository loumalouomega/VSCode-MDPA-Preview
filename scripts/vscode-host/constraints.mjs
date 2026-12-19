// Roadmap item 23: packaged VS Code-hosted behaviour of the multi-point
// constraints views on the hanging-node fixture: View > Constraint links
// (hanging-node overlay), picking a drawn link into Inspect, Inspect's
// constraint lines on a picked node, and the Data table Constraints kind.
// The same flow is covered in Chromium by check-constraint-view.mjs; this
// check drives the real installed extension and webview.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/constraints.mjs
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-constraints");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
copyFileSync(join(ROOT, "src/test/fixtures/mdpa/hanging_two_level.mdpa"), join(ws, "hanging_two_level.mdpa"));

const h = await startHost({ workspace: ws });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
try {
  await openFile(h.page, "hanging_two_level.mdpa");
  await palette(h.page, "Open MDPA Preview");
  const f = await webviewFrame(h.page, "#render-root", 60000);
  await f.waitForFunction(() => (document.querySelector("#stats")?.textContent ?? "").includes("Nodes"), null, { timeout: 60000 });
  await h.page.waitForTimeout(2000);

  // 1. View > Constraint links: the overlay is on, reports its segments and
  // publishes the first segment midpoint anchor.
  await f.click('#toolbar button[data-action="viewMenu"]');
  await f.click('#view-popup button[data-action="constraintLinks"]');
  await h.page.waitForTimeout(500);
  const msg = await f.locator("#message").innerText();
  ok("Constraint links overlay reports slave->master segments", /Constraint links: \d+ slave→master segment/.test(msg), { msg });
  ok("Constraint links view item is checked", await f.locator('[data-action="constraintLinks"]').evaluate((el) => el.classList.contains("active")));
  await h.page.waitForTimeout(500);
  const anchor = await f.locator("#render-root").evaluate((el) => el.dataset.constraintAnchor ?? "");
  const [anchorId, ax, ay] = anchor.split(",").map(Number);
  ok("constraint link anchor is published", !!anchor && Number.isFinite(anchorId) && Number.isFinite(ax) && Number.isFinite(ay), { anchor });

  // 2. Inspect mode click on the drawn link inspects that constraint whole.
  if (anchor) {
    const box = await f.locator("#render-root").boundingBox();
    await f.click('#toolbar button[data-action="inspect"]');
    await h.page.mouse.click(box.x + ax, box.y + ay);
    await h.page.waitForTimeout(500);
    const panel = await f.locator("#inspect-panel").evaluate((el) => el.textContent ?? "");
    ok("packaged link click inspects the constraint", new RegExp(`Constraint #${anchorId}(?!\\d)`).test(panel) && /slave of/.test(panel), { excerpt: panel.replace(/\s+/g, " ").slice(0, 220) });
  }

  // 3. Data table Constraints kind: one row per linear constraint, row selects.
  await f.click('#toolbar button[data-action="advanced"]');
  await f.click('#advanced-popup button[data-action="dataTable"]');
  await f.waitForSelector("#data-table-panel", { state: "visible", timeout: 10000 });
  const kinds = await f.locator("#data-table-panel .ui-segments button, #data-table-panel .meshsize-modes button").allInnerTexts();
  const constraintKind = kinds.find((label) => /constraint/i.test(label));
  ok("Data table offers the Constraints kind", !!constraintKind, { kinds });
  if (constraintKind) {
    await f.locator("#data-table-panel .ui-segments button, #data-table-panel .meshsize-modes button").filter({ hasText: constraintKind }).click();
    await h.page.waitForTimeout(600);
    const rows = await f.locator("#data-table-panel .dt-window .dt-row").count();
    ok("Constraints table lists every linear constraint row", rows === 15, { rows });
    await f.locator("#data-table-panel .dt-window .dt-row").first().click();
    await h.page.waitForTimeout(300);
    ok("constraint table row selects", (await f.locator("#data-table-panel .dt-row.selected").count()) === 1);
  }

  // 4. Inspect constraint lines on a constrained node: focus Node 11 (a slave
  // in the fixture), then a canvas click that lands on it shows its lines.
  await f.fill("#cmd-input", "find Node 11");
  await f.press("#cmd-input", "Enter");
  await h.page.waitForTimeout(1200);
  const inspectOn = await f.locator('#toolbar button[data-action="inspect"]').evaluate((el) => el.classList.contains("active"));
  if (!inspectOn) await f.click('#toolbar button[data-action="inspect"]');
  const box = await f.locator("#render-root").boundingBox();
  let foundLines = false;
  const points = [[0.5, 0.5], [0.45, 0.5], [0.55, 0.5], [0.5, 0.45], [0.5, 0.55], [0.4, 0.4], [0.6, 0.6], [0.45, 0.4], [0.55, 0.6], [0.4, 0.55], [0.6, 0.45]];
  // A focused Node 11 may sit at the exact centre; then sweep a small grid as
  // a fallback if the camera or occlusion shifts the click.
  for (let i = 0; i < 40 && !foundLines; i++) {
    const [fx, fy] = i < points.length ? points[i] : [0.25 + ((i - points.length) % 8) * 0.07, 0.3 + Math.floor((i - points.length) / 8) * 0.08];
    await h.page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await h.page.waitForTimeout(160);
    foundLines = await f.evaluate(() => /slave of|master of/.test(document.getElementById("inspect-panel")?.textContent ?? ""));
  }
  ok("Inspect shows constraint lines for a picked constrained node", foundLines);
  ok("no webview page error during the constraints checks", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/constraints-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}
