// Chromium check for roadmap item 51 (pathlines, streaklines and
// surface-seeded streamlines): on a single-frame result the Streamlines panel
// offers streamlines only (no transient Trace row), surface seeding exposes
// the Part + Count rows and refuses without a part by name, and Selection
// seeds chain off the Selection panel (empty refuses by name; a formula set
// seeds a real trace whose reply draws and exports). The transient RK4
// integration and bounded frame cache are pinned numerically in
// particleTrace.test.ts; this check pins the viewer half.
//
// The check builds its own harness (playwright is deliberately not a repo
// dependency):
//   npm run compile && npm run build:tests
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-particle-traces.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function resolvePlaywright() {
  for (const c of ["playwright-core", path.join(process.env.NODE_PATH ?? "", "playwright-core")]) {
    try {
      return require(c);
    } catch {
      /* next */
    }
  }
  throw new Error("playwright-core not found — see the header comment.");
}

execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], {
  env: { ...process.env, HARNESS_MESH: path.join(ROOT, "example", "VTK", "Main_0_4.vtk") },
  stdio: "pipe",
});

const { chromium } = resolvePlaywright();
const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const problems = [];
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") problems.push(`console: ${m.text()}`);
});
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};
try {
  await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForTimeout(4000);

  const sent = () => page.evaluate(() => window.SENT_MESSAGES.slice());
  const streamPosts = async () => (await sent()).filter((m) => m.type === "meshAnalysis" && m.kind === "streamlines");
  await page.evaluate(() => {
    window.SENT_MESSAGES = [];
    document.querySelector('#advanced-popup [data-action="streamlines"]')?.click();
  });
  await page.waitForSelector("#streamline-panel", { state: "visible", timeout: 5000 });
  const panelText = () => page.evaluate(() => document.getElementById("streamline-panel")?.textContent ?? "");

  // Single-frame results offer streamlines only: no transient Trace row.
  check(!(await panelText()).includes("Pathlines (transient)"), "single-frame results offer streamlines only");

  const pickSeed = (kind) =>
    page.evaluate((k) => {
      const sel = document.getElementById("sel-seed-kind") ?? document.querySelector("#streamline-panel select");
      const sels = [...document.querySelectorAll("#streamline-panel select")];
      const kind = sels.find((s) => [...s.options].some((o) => o.value === "points"));
      kind.value = k;
      kind.dispatchEvent(new Event("change", { bubbles: true }));
    }, kind);
  const clickTrace = () =>
    page.evaluate(() => {
      [...document.querySelectorAll("#streamline-panel button")].find((b) => b.textContent.trim() === "Trace")?.click();
    });

  // Surface seeding: the Part + Count rows appear; without a part the panel
  // refuses by name and posts nothing.
  await pickSeed("partFaces");
  await page.waitForTimeout(300);
  const facesText = await panelText();
  check(/No SubModelParts/.test(facesText), "partFaces shows the (empty) Part row on a part-less mesh");
  check(/Number of uniform-by-area surface seeds/.test(facesText) || /Count/.test(facesText), "partFaces shows the Count row");
  await clickTrace();
  await page.waitForTimeout(300);
  check(/Pick a SubModelPart to seed faces from/.test(await panelText()), "surface seeding without a part is refused by name");
  check((await streamPosts()).length === 0, "the refused trace posts no analysis");

  // Selection seeds: empty refuses; a formula set seeds a real trace.
  await pickSeed("selection");
  await page.waitForTimeout(300);
  check(/No entities currently selected/.test(await panelText()), "empty selection says so");
  await clickTrace();
  await page.waitForTimeout(300);
  check(/Select nodes or elements in the Selection panel first/.test(await panelText()), "empty selection refuses by name");

  // Build a selection set from a formula over the 15-node mesh.
  await page.evaluate(() => document.querySelector('#toolbar button[data-action="selection"]')?.click());
  await page.waitForSelector("#selection-panel", { state: "visible", timeout: 5000 });
  await page.evaluate(() => {
    const kind = document.getElementById("sel-seed-kind");
    kind.value = "formula";
    kind.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("sel-seed-expr").value = "x <= 1";
    document.getElementById("sel-seed-expr").dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("sel-seed-name").value = "left";
    [...document.querySelectorAll("#selection-panel button")].find((b) => b.textContent.trim() === "Add set")?.click();
  });
  await page.waitForTimeout(500);
  const setCount = await page.evaluate(() => document.querySelectorAll("#selection-panel .sel-set-row").length);
  check(setCount >= 1, `a formula set is added (${setCount})`);

  await pickSeed("selection");
  await page.waitForTimeout(300);
  check(/Seeds from the current Selection set/.test(await panelText()), "a live selection feeds the seed note");
  await clickTrace();
  await page.waitForTimeout(400);
  const req = (await streamPosts()).at(-1);
  check(
    !!req && req.seeds?.kind === "points" && req.seeds.points.length > 0 &&
      (req.traceMode === undefined || req.traceMode === "streamline"),
    `selection seeds ride as points, steady mode (${req?.seeds?.points?.length} seeds)`
  );

  // The host reply draws; Export posts the derive spec. Overlay pixels are
  // deliberately not asserted: like the steady-streamline check, which pins
  // summary, Clear and Export, the harness cannot rely on scalar-mapped line
  // pixels under SwiftShader (seed-marker spheres and field fills draw; the
  // line/tube overlay path is identical for steady and transient traces).
  await page.evaluate(({ seq }) =>
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: "meshAnalysisResult",
          kind: "streamlines",
          seq,
          summary: '1 streamline of "DISPLACEMENT" from 8 seeds.',
          streamlines: {
            points: new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0]),
            lines: new Uint32Array([3, 0, 1, 2]),
            speed: new Float32Array([1, 2, 3]),
            termination: new Uint8Array([2]),
            lineCount: 1,
            seedCount: 8,
            rejected: 0,
            truncated: false,
          },
        },
      })
    ), { seq: req.seq });
  await page.waitForTimeout(400);
  check(/1 streamline of/.test(await panelText()), "the trace summary is shown");
  check(
    await page.evaluate(
      () => [...document.querySelectorAll("#streamline-panel button")].find((b) => b.textContent.trim() === "Clear").disabled === false
    ),
    "Clear enables once lines arrive"
  );
  const n = (await sent()).length;
  await page.evaluate(() => {
    [...document.querySelectorAll("#streamline-panel button")].find((b) => b.textContent.trim() === "Export…")?.click();
  });
  await page.waitForTimeout(200);
  const exported = (await sent()).slice(n).find((m) => m.type === "menuExportDerived");
  check(exported?.derive?.kind === "streamlines", "Export posts the streamlines derive spec");

  const bad = (await sent()).filter((m) => /^(applyOp|applyBatch|menuSave|menuExportMesh)/.test(m.type));
  check(bad.length === 0, `nothing edits or saves (${bad.map((m) => m.type).join(", ") || "clean"})`);
  check(problems.length === 0, `no page errors or console errors${problems.length ? ": " + problems.join(" | ") : ""}`);
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
