// Chromium check for roadmap item 106 (apply a displacement field to the
// coordinates): the sidebar form offers the Nodal vector fields, Apply posts
// the exact `applyOp`, and the form is inert with a clear reason when the mesh
// has no vector field. The move math, refusals and recipe round-trip are
// pinned numerically in applyDisplacement.test.ts; this check pins the
// viewer half. Nothing is applied in the harness (the host owns applyOp).
//
// The check builds its own harnesses (playwright is deliberately not a repo
// dependency):
//   npm run compile && npm run build:tests
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-apply-displacement.mjs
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

function buildHarness(env = {}) {
  execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], {
    env: { ...process.env, ...env },
    stdio: "pipe",
  });
}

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
const gotoHarness = async () => {
  await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForTimeout(3500);
};
try {
  // A mesh with no fields: the form names the lack and stays inert.
  buildHarness();
  await gotoHarness();
  const emptyLabel = await page.evaluate(() => document.getElementById("disp-field")?.textContent ?? "");
  check(/no nodal (vector )?fields?/i.test(emptyLabel), `empty mesh names the lack (${emptyLabel.trim().slice(0, 40)})`);
  check(
    (await page.evaluate(() => document.getElementById("disp-field")?.disabled)) === true,
    "field select is disabled without vector fields"
  );

  // A mesh with vector fields: the form offers them, Apply posts the op.
  buildHarness({ HARNESS_MESH: path.join(ROOT, "example", "VTK", "Main_0_4.vtk") });
  await gotoHarness();
  const offered = await page.evaluate(() =>
    [...document.querySelectorAll("#disp-field option")].map((o) => o.value).filter(Boolean)
  );
  check(offered.includes("DISPLACEMENT") && offered.includes("VELOCITY"), `vector fields are offered (${offered.join(", ")})`);
  const posted = await page.evaluate(() => {
    const before = (window.SENT_MESSAGES ||= []).length;
    const sel = document.getElementById("disp-field");
    sel.value = "DISPLACEMENT";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("disp-scale").value = "2";
    document.querySelector('[data-op="applyDisplacement"]')?.click();
    return window.SENT_MESSAGES.slice(before);
  });
  check(
    posted.length === 1 && posted[0].type === "applyOp" && posted[0].op === "applyDisplacement" &&
      posted[0].variable === "DISPLACEMENT" && posted[0].scale === 2,
    `Apply posts the exact op (${JSON.stringify(posted[0])})`
  );
  // No field chosen posts nothing.
  const silent = await page.evaluate(() => {
    const before = window.SENT_MESSAGES.length;
    const sel = document.getElementById("disp-field");
    sel.value = "";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector('[data-op="applyDisplacement"]')?.click();
    return window.SENT_MESSAGES.slice(before);
  });
  check(silent.length === 0, "Apply with no field posts nothing");

  check(problems.length === 0, `no page errors or console errors${problems.length ? ": " + problems.join(" | ") : ""}`);
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
