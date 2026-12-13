// Chromium check for roadmap item 47 (integration-point results shown as
// computed): a GiD .post.msh/.post.res pair with OnGaussPoints blocks offers
// the Gauss display selector (Element mean / GP glyphs / Nodal extrap.), GP
// glyphs draw point glyphs at the integration points, and the panel shows no
// errors. The per-GP Evaluation rows and the MCP surface are Node-pinned in
// gaussPoints.test.ts; this check pins the viewer half.
//
// The check builds its own harness (playwright is deliberately not a repo
// dependency):
//   npm run compile && npm run build:tests
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-gauss-points.mjs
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

// Two quads (Element 1: 100, Element 2: 300) with a 4-point Gauss rule.
execFileSync("node", [path.join(ROOT, "scripts", "screenshots", "build-harness.mjs")], {
  env: {
    ...process.env,
    HARNESS_MESH: path.join(ROOT, "src", "test", "fixtures", "gid", "gauss_quad.post.msh"),
  },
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

  // Open the Field panel on the integration field.
  await page.evaluate(() => document.querySelector('#toolbar button[data-action="field"]')?.click());
  await page.waitForTimeout(800);
  const fieldText = await page.evaluate(() => document.getElementById("field-panel")?.textContent ?? "");
  check(/VON_MISES_STRESS/.test(fieldText), "the integration field is listed in the Field panel");

  // The Gauss selector offers all three display choices; Nodal extrap. is
  // disabled (no nodal counterpart of the variable exists).
  const gauss = await page.evaluate(() =>
    [...document.querySelectorAll("#field-panel .field-gauss-modes .ui-seg")].map((b) => ({
      label: b.textContent,
      active: b.classList.contains("active"),
      disabled: b.disabled,
    }))
  );
  check(gauss.length === 3, `Gauss selector offers three modes (${gauss.map((g) => g.label).join(" / ")})`);
  check(gauss.find((g) => g.label === "Element mean")?.active === true, "Element mean is the default");
  check(gauss.find((g) => g.label === "GP glyphs")?.disabled === false, "GP glyphs are enabled (rule carries coordinates)");
  check(gauss.find((g) => g.label === "Nodal extrap.")?.disabled === true, "Nodal extrap. is disabled (no nodal counterpart)");

  // GP glyphs draw at the integration points: 8 points on two quads.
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
  const meanPixels = await litPixels();
  await page.evaluate(() => {
    [...document.querySelectorAll("#field-panel .field-gauss-modes .ui-seg")]
      .find((b) => b.textContent === "GP glyphs")
      ?.click();
  });
  await page.waitForTimeout(1500);
  const glyphPixels = await litPixels();
  check(glyphPixels !== meanPixels, `GP glyphs draw their own picture (${meanPixels} -> ${glyphPixels})`);

  // Back to Element mean restores the per-element display (the visible jump
  // between the 100 and 300 elements, pinned numerically in gaussPoints.test.ts).
  await page.evaluate(() => {
    [...document.querySelectorAll("#field-panel .field-gauss-modes .ui-seg")]
      .find((b) => b.textContent === "Element mean")
      ?.click();
  });
  await page.waitForTimeout(1500);
  check((await litPixels()) === meanPixels, "Element mean restores the exact per-element picture");

  check(problems.length === 0, `no page errors or console errors${problems.length ? ": " + problems.join(" | ") : ""}`);
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
