// Chromium check for roadmap item 54 (load-case combination and envelopes
// across results): the Advanced ▸ Load combinations & envelopes… panel opens
// with the superposition banner, an empty term refuses with a named reason,
// two terms over the same file post the exact `meshAnalysis` request, a
// current reply applies the derived overlay (summary names the combination,
// the Field panel offers it, Clear enables), a stale reply is dropped, and
// nothing edits or saves. The combination math is pinned numerically in
// loadCaseCombine.test.ts; this check pins the viewer half.
//
// The check builds its own harness (playwright is deliberately not a repo
// dependency); both terms reuse the harness file so the geometry hashes match:
//   npm run compile && npm run build:tests
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-load-combine.mjs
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

const MESH = path.join(ROOT, "example", "VTK", "Main_0_4.vtk");
execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], {
  env: { ...process.env, HARNESS_MESH: MESH },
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
  await page.evaluate(() => {
    window.SENT_MESSAGES = [];
    document.querySelector('#advanced-popup [data-action="loadCombine"]')?.click();
  });
  await page.waitForSelector("#combine-panel", { state: "visible", timeout: 5000 });
  const panelText = () => page.evaluate(() => document.getElementById("combine-panel")?.textContent ?? "");
  check(/Superposition holds/.test(await panelText()), "the panel opens with the linear-superposition banner");

  // A term without a path refuses by name and posts nothing.
  await page.evaluate(() => {
    [...document.querySelectorAll("#combine-panel .panel-btn")].find((b) => b.textContent === "New")?.click();
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById("combine-evaluate")?.click());
  await page.waitForTimeout(300);
  check(/Provide a result file path/.test(await panelText()), "an empty term is refused by name");
  check(
    !(await sent()).some((m) => m.type === "meshAnalysis" && m.kind === "loadCombine"),
    "the refused definition posts no analysis"
  );

  // Two terms over the same file (factors 2 and 3) post one request.
  // Term rows share .series-toolbar with the Name row: address the path
  // inputs by placeholder, in term order.
  const setTerm = (idx, factor) =>
    page.evaluate(
      ({ idx, factor, mesh }) => {
        const pathInps = [...document.querySelectorAll("#combine-panel input")].filter(
          (i) => i.placeholder === "Result file path…"
        );
        const pathInp = pathInps[idx];
        pathInp.value = mesh;
        pathInp.dispatchEvent(new Event("input", { bubbles: true }));
        const factorInp = pathInp.parentElement.querySelector('input[type="number"]');
        factorInp.value = String(factor);
        factorInp.dispatchEvent(new Event("input", { bubbles: true }));
      },
      { idx, factor, mesh: MESH }
    );
  await page.evaluate(() => {
    [...document.querySelectorAll("#combine-panel .panel-btn")].find((b) => b.textContent === "+ Add term")?.click();
  });
  await page.waitForTimeout(300);
  await setTerm(0, 2);
  await setTerm(1, 3);
  await page.evaluate(() => document.getElementById("combine-evaluate")?.click());
  await page.waitForTimeout(400);
  const posted = (await sent()).filter((m) => m.type === "meshAnalysis" && m.kind === "loadCombine").at(-1);
  check(!!posted && posted.loadCombine?.mode === "combine", "Evaluate posts a combine request");
  check(
    !!posted && posted.loadCombine?.def?.terms?.length === 2 &&
      posted.loadCombine.def.terms[0].factor === 2 && posted.loadCombine.def.terms[1].factor === 3 &&
      typeof posted.seq === "number",
    `two terms ride with factors 2 and 3 (${JSON.stringify(posted?.loadCombine?.def?.terms)})`
  );

  // A stale reply is dropped; the current one names the combination and
  // offers the derived field.
  const field = {
    variable: "COMBINED",
    kind: "Nodal",
    components: 1,
    ids: Array.from({ length: 15 }, (_, i) => i + 1),
    values: Array.from({ length: 15 }, (_, i) => (i + 1) * 5),
  };
  const result = {
    name: "combo",
    fields: [field],
    baseHash: "deadbeef",
    sources: [{ label: "a", path: MESH, hash: "deadbeef" }],
    linearityWarnings: [],
    gaps: 0,
    summary: "combo: a*2 + a*3 (1 field(s))",
  };
  const reply = (seq, rep) =>
    page.evaluate(
      ({ seq, rep }) =>
        window.dispatchEvent(
          new MessageEvent("message", { data: { type: "meshAnalysisResult", kind: "loadCombine", seq, loadCombineResult: rep } })
        ),
      { seq, rep }
    );
  await reply(posted.seq - 1, { ...result, summary: "STALE" });
  await page.waitForTimeout(300);
  check(!(await panelText()).includes("STALE"), "a stale reply is dropped");
  const beforePixels = await page.screenshot({ clip: { x: 760, y: 110, width: 900, height: 820 } });
  await reply(posted.seq, result);
  await page.waitForTimeout(600);
  const afterText = await panelText();
  check(/combo: a\*2 \+ a\*3/.test(afterText) && /deadbeef/.test(afterText), "the summary names the combination and its hash");
  const fieldOffers = await page.evaluate(() =>
    [...document.querySelectorAll("#field-panel select option")].map((o) => o.textContent)
  );
  check(fieldOffers.some((t) => t.includes("COMBINED")), "the Field panel offers the derived field");
  const clearEnabled = await page.evaluate(() => document.getElementById("combine-clear")?.disabled === false);
  check(clearEnabled, "Clear enables once the overlay applies");
  const afterPixels = await page.screenshot({ clip: { x: 760, y: 110, width: 900, height: 820 } });
  check(!beforePixels.equals(afterPixels), "the derived overlay changes the picture");

  const bad = (await sent()).filter((m) => /^(applyOp|applyBatch|menuSave|menuExportDerived|menuExportMesh)/.test(m.type));
  check(bad.length === 0, `nothing edits or saves (${bad.map((m) => m.type).join(", ") || "clean"})`);
  check(problems.length === 0, `no page errors or console errors${problems.length ? ": " + problems.join(" | ") : ""}`);
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
