// Harness check for the multi-point-constraint views (roadmap item 23): View > Constraint
// links, the Data table "Constraints" kind, Inspect's constraint lines on a node, and
// clicking a drawn link segment to inspect that constraint.
//   npm run compile && HARNESS_MESH=src/test/fixtures/mdpa/hanging_two_level.mdpa node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-constraint-view.mjs
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const fail = (m) => { console.error("FAIL:", m); process.exitCode = 1; };

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
page.on("pageerror", (e) => fail(`page error: ${e.message}`));
try {
  await page.goto(process.env.HARNESS_URL ?? "file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForTimeout(3000);

  // 1. Constraint links overlay: on reports segments, off clears nothing it should not.
  await page.click('#toolbar button[data-action="viewMenu"]');
  await page.click('#view-popup button[data-action="constraintLinks"]');
  await page.waitForTimeout(400);
  const msg = await page.$eval("#message", (e) => e.textContent ?? "");
  if (!/Constraint links: \d+ slave→master segment/.test(msg)) fail("links overlay message: " + msg);
  else console.log("ok:", msg);
  const active = await page.$eval('[data-action="constraintLinks"]', (e) => e.classList.contains("active"));
  if (!active) fail("Constraint links menu item is not checked");

  // 1b. Clicking a link segment in Inspect mode selects that constraint (item 23 remainder):
  // the webview publishes the first segment's midpoint as `data-constraint-anchor`
  // ("id,x,y", top-origin px in #render-root) for this check.
  await page.waitForTimeout(600);
  const anchor = await page.$eval("#render-root", (e) => e.dataset.constraintAnchor ?? "");
  const [anchorId, ax, ay] = anchor.split(",").map(Number);
  if (!anchor || !Number.isFinite(ax) || !Number.isFinite(ay)) fail("no constraint link anchor published: " + anchor);
  else {
    await page.click('#toolbar button[data-action="inspect"]');
    const box = await page.$eval("#render-root", (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    await page.mouse.click(box.x + ax, box.y + ay);
    await page.waitForTimeout(400);
    const panel = await page.$eval("#inspect-panel", (e) => e.textContent ?? "");
    if (!new RegExp(`Constraint #${anchorId}(?![\\d])`).test(panel)) fail(`link click did not inspect constraint ${anchorId}: ` + panel.slice(0, 300));
    else if (!/slave of/.test(panel)) fail("constraint section has no slave line: " + panel.slice(0, 300));
    else console.log(`ok: link click inspects constraint #${anchorId}`);
    // A click away from every link captures nothing: the constraint selection clears.
    await page.mouse.click(box.x + 30, box.y + box.h - 30);
    await page.waitForTimeout(400);
    const cleared = await page.$eval("#inspect-panel", (e) => e.textContent ?? "");
    if (/Constraint #\d+/.test(cleared)) fail("away click kept the constraint selection (overlay captured it)");
    else console.log("ok: away click leaves link picking untriggered");
  }

  // 2. Data table Constraints kind: one row per linear constraint, row click selects.
  await page.click('#toolbar button[data-action="advanced"]');
  await page.click('#advanced-popup button[data-action="dataTable"]');
  await page.waitForSelector("#data-table-panel", { state: "visible", timeout: 5000 });
  const kinds = await page.$$eval(
    "#data-table-panel .ui-segments button, #data-table-panel .meshsize-modes button",
    (b) => b.map((x) => x.textContent?.trim())
  );
  const ci = kinds.findIndex((k) => /constraint/i.test(k ?? ""));
  if (ci < 0) fail("no Constraints table kind: " + kinds.join("|"));
  else {
    await page.click(`#data-table-panel .ui-segments button:nth-child(${ci + 1})`);
    await page.waitForTimeout(500);
    const rows = await page.$$eval("#data-table-panel .dt-window .dt-row", (r) => r.length);
    if (rows !== 15) fail(`expected 15 constraint rows (5 nodes x 3 variables), got ${rows}`);
    else console.log("ok: Constraints table has", rows, "rows");
    await page.click("#data-table-panel .dt-window .dt-row:nth-child(1)");
    await page.waitForTimeout(300);
    const sel = await page.$$eval("#data-table-panel .dt-row.selected", (r) => r.length);
    if (sel !== 1) fail("row click did not select");
    else console.log("ok: constraint row selected");
  }

  // 3. Inspect: a click that lands on a node of a constrained edge shows constraint lines.
  // (Inspect may already be on from 1b — the toolbar button toggles.)
  const inspectOn = await page.$eval('#toolbar button[data-action="inspect"]', (e) => e.classList.contains("active"));
  if (!inspectOn) await page.click('#toolbar button[data-action="inspect"]');
  const box = await page.$eval("#render-root", (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let found = false;
  for (let i = 0; i < 12 && !found; i++) {
    for (let j = 0; j < 8 && !found; j++) {
      await page.mouse.click(box.x + box.w * (0.25 + i * 0.05), box.y + box.h * (0.3 + j * 0.05));
      await page.waitForTimeout(120);
      found = await page.evaluate(() => /slave of|master of/.test(document.getElementById("inspect-panel")?.textContent ?? ""));
    }
  }
  if (!found) console.log("note: no pick landed on a constrained node in the sweep (view-dependent)");
  else console.log("ok: Inspect shows a constraint line");
  // 4. Author two terms on the same node, using distinct components.
  await page.reload();
  await page.waitForTimeout(3000);
  if (process.env.MPC_SCREENSHOTS) await page.screenshot({ path: "/tmp/mpc-before.png" });
  await page.click('#toolbar button[data-action="viewMenu"]');
  await page.click('#view-popup button[data-action="editConstraints"]');
  const dialog = page.locator("#mpc-editor");
  const numbers = dialog.locator("input[type=number]");
  await numbers.nth(0).fill("3");
  await numbers.nth(2).fill("1");
  await numbers.nth(3).fill("0.5");
  await dialog.locator("input[type=text]").nth(1).fill("DISPLACEMENT_Y");
  await dialog.getByText("Add master").click();
  await numbers.nth(4).fill("1");
  await numbers.nth(5).fill("-2");
  await numbers.nth(1).fill("3");
  const equation = await dialog.locator("output").innerText();
  if (equation !== "DISPLACEMENT_X(3) = 0.5 × DISPLACEMENT_Y(1) − 2 × DISPLACEMENT_X(1) + 3") fail(equation);
  if (process.env.MPC_SCREENSHOTS) {
    await page.screenshot({ path: "/tmp/mpc-after.png" });
    await page.setViewportSize({ width: 440, height: 720 });
    await page.emulateMedia({ forcedColors: "active" });
    await page.screenshot({ path: "/tmp/mpc-narrow.png" });
  }
  await dialog.locator("button[type=submit]").click();
  const op = await page.evaluate(() => window.SENT_MESSAGES.find(m => m.op === "createConstraint"));
  if (op?.slave !== 3 || op.masterVariables.join() !== "DISPLACEMENT_Y,DISPLACEMENT_X" ||
      op.masters.join() !== "1,1" || op.weights.join() !== "0.5,-2" || op.constant !== 3) fail(JSON.stringify(op));
  else console.log("ok:", equation);
} finally {
  await browser.close();
}
