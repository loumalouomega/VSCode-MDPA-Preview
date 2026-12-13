// Chromium check for roadmap item 53 (section cuts with resultants, stress
// linearisation): the Advanced ▸ Section resultant & linearisation… panel
// opens on a tensor-carrying mesh with a stress field pre-selected, Compute
// posts the exact `meshAnalysis` request, a stale reply is dropped, a current
// reply fills the force/moment table, and Export CSV posts
// `menuExportAnalysis` with the section-resultant CSV. The integration math
// is pinned numerically in sectionResultant.test.ts; this check pins the
// viewer half. Nothing edits or saves.
//
// The check builds its own harness scene (a Hessian tensor field, 9
// components, so the panel has a stress candidate):
//   npm run compile && npm run build:tests
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-section-resultant.mjs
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
  env: { ...process.env, HARNESS_SCENE: "op", HARNESS_OP: "fieldHessian" },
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
    document.querySelector('#advanced-popup [data-action="sectionResultant"]')?.click();
  });
  await page.waitForSelector("#section-resultant-panel", { state: "visible", timeout: 5000 });
  const panelText = () => page.evaluate(() => document.getElementById("section-resultant-panel")?.textContent ?? "");
  check(/Section resultant/.test(await panelText()), "the section panel opens");

  // A 9-component Hessian is pre-selected as the stress field.
  const stress = await page.evaluate(() => {
    const sel = document.getElementById("sec-stress-field");
    return sel ? sel.value : null;
  });
  check(/HESSIAN/.test(stress ?? ""), `a stress tensor is pre-selected (${stress})`);

  // Compute posts the exact worker request (defaults: origin 0,0,0, x-normal).
  await page.evaluate(() => {
    [...document.querySelectorAll("#section-resultant-panel .panel-btn")]
      .find((b) => b.textContent === "Compute")
      ?.click();
  });
  await page.waitForTimeout(400);
  const posted = (await sent()).filter((m) => m.type === "meshAnalysis" && m.kind === "sectionResultant").at(-1);
  check(!!posted, "Compute posts a sectionResultant analysis");
  check(
    !!posted && posted.sectionResultant?.stressField === stress &&
      JSON.stringify(posted.sectionResultant?.origin) === "[0,0,0]" &&
      JSON.stringify(posted.sectionResultant?.normal) === "[1,0,0]" &&
      typeof posted.seq === "number",
    `the request carries field, plane and seq (${JSON.stringify(posted?.sectionResultant)})`
  );

  // A stale reply is dropped; the current one fills the table.
  const part = {
    part: "total",
    polygonCount: 12,
    area: 4,
    centroid: [2, 0.5, 0.5],
    force: [8, 0, 0],
    moment: [0, 0, 16],
    normalForce: 8,
    shearForce: 0,
    torsionMoment: 0,
    bendingMoment: 16,
  };
  const report = {
    source: "solidStress",
    variable: stress,
    origin: [0, 0, 0],
    normal: [1, 0, 0],
    referencePoint: [2, 0.5, 0.5],
    total: part,
    byPart: [],
    equilibriumError: 1e-12,
  };
  const reply = (seq, rep) =>
    page.evaluate(
      ({ seq, rep }) =>
        window.dispatchEvent(
          new MessageEvent("message", { data: { type: "meshAnalysisResult", kind: "sectionResultant", seq, report: rep } })
        ),
      { seq, rep }
    );
  await reply(posted.seq - 1, { ...report, total: { ...part, normalForce: -1 } });
  await page.waitForTimeout(300);
  check(!(await panelText()).includes("-1"), "a stale reply is dropped");
  await reply(posted.seq, report);
  await page.waitForTimeout(300);
  const after = await panelText();
  check(/equilibrium spread/.test(after), "the report summary is shown");
  const rows = await page.evaluate(() => [...document.querySelectorAll("#section-resultant-panel table tbody tr")].length);
  check(rows === 1, `one total row in the table (${rows})`);
  check(/8/.test(after) && /16/.test(after), "force 8 and moment 16 reach the table");

  // Export CSV posts the section-resultant CSV.
  const n = (await sent()).length;
  await page.evaluate(() => {
    [...document.querySelectorAll("#section-resultant-panel .panel-btn")]
      .find((b) => b.textContent === "Export CSV")
      ?.click();
  });
  await page.waitForTimeout(200);
  const csv = (await sent()).slice(n).find((m) => m.type === "menuExportAnalysis");
  check(
    csv?.suffix === "section-resultant" && String(csv?.csv ?? "").startsWith("part,polygons,area,"),
    `Export CSV posts the section-resultant CSV (${csv?.suffix})`
  );

  const bad = (await sent()).filter((m) => /^(applyOp|applyBatch|menuSave|menuExportDerived|menuExportMesh)/.test(m.type));
  check(bad.length === 0, `nothing edits or saves (${bad.map((m) => m.type).join(", ") || "clean"})`);
  check(problems.length === 0, `no page errors or console errors${problems.length ? ": " + problems.join(" | ") : ""}`);
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
