// Chromium check for roadmap item 61 (exploded view by SubModelPart): the
// `explode` command moves each top-level part away from the model centre in
// the render copy only — factor 0 restores the exact picture, and Measure is
// refused with a reason while exploded. The expansion math is pinned
// numerically in explodeDisplay.test.ts; this check pins the viewer half.
//
// The check builds its own harness over a multi-part mesh (playwright is
// deliberately not a repo dependency):
//   npm run compile && npm run build:tests
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-explode.mjs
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
  // Plate + Frame as sibling top-level parts with different centroids, so
  // factor 1 visibly separates them (nested_parts.mdpa has a single
  // cell-bearing top-level part and correctly does not move).
  env: { ...process.env, HARNESS_MESH: path.join(ROOT, "src", "test", "fixtures", "mdpa", "sections_shell_beam.mdpa") },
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
const shot = () => page.screenshot({ clip: { x: 760, y: 110, width: 900, height: 820 } });
try {
  await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForTimeout(4000);
  await page.evaluate(() => document.getElementById("nav-fit")?.click());
  await page.waitForTimeout(1500);

  // Trusted key events: the command row reads real keypresses, and a
  // synthetic KeyboardEvent does not reliably drive it.
  const runCmd = (text) => page.fill("#cmd-input", text).then(() => page.press("#cmd-input", "Enter"));
  // The Inspect panel stays open for every shot below so the canvas geometry
  // cannot drift between them.
  await page.evaluate(() => document.querySelector('#toolbar button[data-action="inspect"]')?.click());
  await page.waitForTimeout(500);
  const base = await shot();
  await runCmd("explode factor=1");
  await page.waitForTimeout(1500);
  const exploded = await shot();
  check(!base.equals(exploded), `factor 1 separates the parts (${base.length} -> ${exploded.length} bytes)`);

  // Measure is refused with a reason while exploded (distances are not real).
  await page.evaluate(() => {
    [...document.querySelectorAll("#inspect-panel button")].find((b) => b.textContent.includes("Measure"))?.click();
  });
  await page.waitForTimeout(300);
  check(
    /Measure is off while the view is exploded/.test(
      await page.evaluate(() => document.getElementById("message")?.textContent ?? "")
    ),
    "Measure is refused with the reason while exploded"
  );

  // Factor 0 restores the exact picture (same open panels throughout).
  await runCmd("explode factor=0");
  await page.waitForTimeout(1500);
  check((await shot()).equals(base), "factor 0 is pixel-identical to the unexploded view");

  check(problems.length === 0, `no page errors or console errors${problems.length ? ": " + problems.join(" | ") : ""}`);
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
