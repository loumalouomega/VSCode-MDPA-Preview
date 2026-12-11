// Chromium check for roadmap item 38 (contours and isosurfaces that follow
// quadratic cells): on a quadratic mesh carrying a quadratic field, the
// Field panel's Isosurface mode draws the iso overlay with one contour level
// label per iso value. The quadratic-following math (level-1 subdivision,
// virtual points, symmetric decomposition) is pinned numerically in
// isoSurface.test.ts; this check pins the viewer half — labels render on
// quadratic input and nothing throws.
//
// The check builds its own harness scene (a quadratic hexGrid carrying x^2,
// exact at the mid-side nodes so a corner-only contour would visibly miss):
//   npm run compile && npm run build:tests
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-quadratic-iso.mjs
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
  env: { ...process.env, HARNESS_SCENE: "op", HARNESS_OP: "quadraticField" },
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

  // Field panel on TEMP, Isosurface mode.
  await page.evaluate(() => document.querySelector('#toolbar button[data-action="field"]')?.click());
  await page.waitForTimeout(800);
  const hasTemp = await page.evaluate(() =>
    [...document.querySelectorAll("#field-panel select option")].some((o) => o.textContent.includes("TEMP"))
  );
  check(hasTemp, "the quadratic TEMP field is listed");
  await page.evaluate(() => {
    const sel = [...document.querySelectorAll("#field-panel select")].find((s) =>
      [...s.options].some((o) => o.textContent.includes("TEMP"))
    );
    const opt = [...sel.options].find((o) => o.textContent.includes("TEMP"));
    sel.value = opt.value;
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    [...document.querySelectorAll("#field-panel .field-mode-btn")]
      .find((b) => b.textContent.trim() === "Isosurface")
      ?.click();
  });
  await page.waitForTimeout(2000);

  // One contour label per iso value, re-projected through the pane camera.
  const labels = await page.evaluate(() => [...document.querySelectorAll("#iso-labels .iso-label")].map((e) => e.textContent));
  check(labels.length >= 1, `contour level labels are drawn on quadratic input (${labels.length}: ${labels.slice(0, 3).join(", ")})`);

  // The overlay itself draws (not just the DOM labels).
  async function litPixels() {
    const shot = await page.screenshot({ clip: { x: 760, y: 110, width: 900, height: 820 } });
    return page.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const bg = [d[0], d[1], d[2]];
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 40) n++;
      }
      return n;
    }, shot.toString("base64"));
  }
  const isoPixels = await litPixels();
  await page.evaluate(() => {
    [...document.querySelectorAll("#field-panel .field-mode-btn")]
      .find((b) => b.textContent.trim() === "Contour")
      ?.click();
  });
  await page.waitForTimeout(2000);
  const contourPixels = await litPixels();
  check(isoPixels !== contourPixels, `iso overlay differs from plain contour (${contourPixels} -> ${isoPixels})`);

  check(problems.length === 0, `no page errors or console errors${problems.length ? ": " + problems.join(" | ") : ""}`);
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
