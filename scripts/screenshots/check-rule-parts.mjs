// Chromium check for roadmap item 66 (rule-defined SubModelParts that survive
// remeshing): the Selection panel's formula seed creates a set, and New
// SubModelPart from that set posts `createSubModelPartFromSelection` carrying
// the SEED (not explicit ids) — the host keeps the seed as the new part's
// rule. The re-derivation math is pinned numerically in ruleParts.test.ts
// (incl. a real MMG remesh); this check pins the viewer half. Explicit picks
// still travel as ids.
//
// The check builds its own harness (playwright is deliberately not a repo
// dependency):
//   npm run compile && npm run build:tests
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-rule-parts.mjs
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
  await page.evaluate(() => {
    window.SENT_MESSAGES = [];
    document.querySelector('#toolbar button[data-action="selection"]')?.click();
  });
  await page.waitForSelector("#selection-panel", { state: "visible", timeout: 5000 });

  // A formula seed ("x <= 1" over the 0..2 mesh) becomes a set.
  await page.evaluate(() => {
    const kind = document.getElementById("sel-seed-kind");
    kind.value = "formula";
    kind.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("sel-seed-expr").value = "x <= 1";
    document.getElementById("sel-seed-expr").dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("sel-seed-name").value = "leftside";
    [...document.querySelectorAll("#selection-panel button")].find((b) => b.textContent.trim() === "Add set")?.click();
  });
  await page.waitForTimeout(500);
  const sets = await page.evaluate(() => [...document.querySelectorAll("#selection-panel .sel-set-name")].map((e) => e.textContent));
  check(sets.some((t) => t.includes("leftside") && t.includes("formula")), `the formula set is added (${sets.join(" | ").slice(0, 120)})`);

  // The new set is the active one (or make it so through its radio).
  await page.evaluate(() => {
    const radios = [...document.querySelectorAll('#selection-panel input[name="sel-active"]')];
    const last = radios.at(-1);
    if (last && !last.checked) {
      last.checked = true;
      last.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  await page.waitForTimeout(300);

  // New SubModelPart posts the SEED, not explicit ids.
  await page.evaluate(() => {
    window.SENT_MESSAGES = [];
    document.getElementById("sel-smp-name").value = "LeftRule";
    [...document.querySelectorAll("#selection-panel button")].find((b) => b.textContent.trim() === "New SubModelPart")?.click();
  });
  await page.waitForTimeout(400);
  const op = (await sent()).find((m) => m.type === "applyOp" && m.op === "createSubModelPartFromSelection");
  check(!!op, "New SubModelPart posts createSubModelPartFromSelection");
  check(
    !!op && op.seed?.kind === "formula" && op.seed?.expr === "x <= 1" && op.name === "LeftRule" &&
      op.elements === undefined && op.conditions === undefined,
    `the part travels as a rule seed (${JSON.stringify(op?.seed)})`
  );

  const bad = (await sent()).filter((m) => /^(menuSave|menuExport)/.test(m.type));
  check(bad.length === 0, `no save or export rides along (${bad.map((m) => m.type).join(", ") || "clean"})`);
  check(problems.length === 0, `no page errors or console errors${problems.length ? ": " + problems.join(" | ") : ""}`);
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
