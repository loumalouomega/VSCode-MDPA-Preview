// Chromium check for roadmap item 90 (undeformed reference): with the Deformed
// mode on, the "Undeformed outline" toggle draws the base edges at the
// original coordinates; turning Deformed off removes it; Inspect on a node
// reports base, deformed (base + scale x displacement) and displacement side
// by side; Measure reports the distance both ways; nothing posts an edit.
//
// Run (after `npm run compile` + `node scripts/screenshots/build-harness.mjs`):
//   NODE_PATH=<dir with playwright-core> CHROMIUM_PATH=... node scripts/screenshots/check-undeformed-outline.mjs
import path from "node:path";
import { createRequire } from "node:module";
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

const { chromium } = resolvePlaywright();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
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
const fail = (m) => check(false, m);

const shot = () => page.screenshot({ clip: { x: 760, y: 110, width: 900, height: 820 } });

try {
  await page.goto(`file://${path.join(ROOT, "out", "screenshot-harness", "index.html")}`);
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForTimeout(4000);

  // A 2x1 plate (two quads) with a displacement field growing in +x, so the
  // warp visibly stretches the shape: deformed x = x + scale * 0.5x.
  await page.evaluate(() => {
    const model = {
      nodeCount: 6,
      nodeIds: new Int32Array([1, 2, 3, 4, 5, 6]),
      coords: new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 1, 1, 0, 2, 1, 0]),
      bounds: { min: [0, 0, 0], max: [2, 1, 0] },
      blocks: [{ kind: "Elements", name: "Quad2D4N", vtkCellType: 9, stride: 4, count: 2, entityIds: new Int32Array([1, 2]), connectivity: new Int32Array([1, 2, 5, 4, 2, 3, 6, 5]), propertyIds: new Int32Array([1, 1]) }],
      subModelParts: [],
      properties: [],
      fields: [
        { kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: new Int32Array([1, 2, 3, 4, 5, 6]), values: new Float64Array([0, 0, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 0, 0.5, 0, 0, 1, 0, 0]) },
      ],
      diagnostics: [],
    };
    window.postMessage({ type: "vtkFrame", model, stepLabel: "Step 1", frameIndex: 0, totalFrames: 1 }, "*");
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.SENT_MESSAGES = []; });

  // Open Inspect (kept open so the canvas geometry cannot drift between shots)
  // and the Field panel, then enable the Deformed mode.
  await page.click('#toolbar button[data-action="inspect"]');
  await page.click('#toolbar button[data-action="field"]');
  await page.waitForSelector("#field-panel", { state: "visible", timeout: 5000 });
  await page.evaluate(() => {
    [...document.querySelectorAll("#field-panel .field-mode-btn")].find((b) => b.textContent.includes("Deformed"))?.click();
  });
  await page.waitForTimeout(800);
  const outlineVisible = await page.evaluate(() => [...document.querySelectorAll("#field-panel .field-check")].some((l) => l.textContent.includes("Undeformed outline")));
  check(outlineVisible, "Undeformed outline toggle appears with the Deformed mode");

  const deformedOnly = await shot();
  await page.evaluate(() => {
    [...document.querySelectorAll("#field-panel .field-check input")].find((i) => i.closest("label").textContent.includes("Undeformed outline")).click();
  });
  await page.waitForTimeout(800);
  const withOutline = await shot();
  check(!withOutline.equals(deformedOnly), "outline changes the deformed picture");

  // Fix the warp scale so the Inspect arithmetic is exact: deformed = base + 100 * disp.
  await page.evaluate(() => {
    const slider = [...document.querySelectorAll("#field-panel .field-slider")].find((s) => s.closest(".field-subform")?.textContent.includes("Warp scale"));
    slider.value = "100";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(500);

  // Click around until a node pick lands, then read the three rows.
  await page.evaluate(() => document.getElementById("nav-fit")?.click());
  await page.waitForTimeout(800);
  const box = await page.$eval("#render-root", (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let panelText = "";
  for (const [fx, fy] of [[0.5, 0.5], [0.7, 0.5], [0.3, 0.5], [0.6, 0.4], [0.4, 0.6], [0.8, 0.5], [0.2, 0.5]]) {
    await page.mouse.click(box.x + box.w * fx, box.y + box.h * fy);
    await page.waitForTimeout(400);
    panelText = await page.$eval("#inspect-panel", (el) => el.textContent ?? "");
    if (/Nearest node/.test(panelText)) break;
  }
  check(/Nearest node/.test(panelText), "clicking the mesh inspects a node");
  const num = (label) => {
    const m = panelText.match(new RegExp(label + "\\s*([-\\d., ]+)"));
    return m ? m[1].trim().split(/[, ]+/).filter(Boolean).map(Number) : null;
  };
  const base = num("Base"), deformed = num("Deformed"), disp = num("Displacement");
  check(!!(base && deformed && disp) && base.length === 3 && deformed.length === 3 && disp.length === 3, `Inspect shows base, deformed and displacement (got ${JSON.stringify({ base, deformed, disp })})`);
  if (base && deformed && disp) {
    const ok = deformed.every((d, i) => Math.abs(d - (base[i] + 100 * disp[i])) < 1e-3);
    check(ok, `deformed = base + 100 x displacement (base ${base}, disp ${disp}, deformed ${deformed})`);
  }

  // Measure two picks: the panel reports the distance both ways, and the warp
  // stretches x so the two numbers differ.
  await page.evaluate(() => {
    [...document.querySelectorAll("#inspect-panel button")].find((b) => b.textContent.includes("Measure"))?.click();
  });
  await page.waitForTimeout(300);
  let measureText = "";
  const spots = [[0.25, 0.5], [0.75, 0.5], [0.3, 0.4], [0.7, 0.6]];
  for (let i = 0; i < spots.length; i++) {
    const [fx, fy] = spots[i];
    await page.mouse.click(box.x + box.w * fx, box.y + box.h * fy);
    await page.waitForTimeout(300);
    measureText = await page.$eval("#inspect-panel", (el) => el.textContent ?? "");
    if (/Distance \(deformed\)/.test(measureText)) break;
  }
  const dist = (label) => {
    const m = measureText.match(new RegExp(label + "\\s*([\\d.]+)"));
    return m ? Number(m[1]) : null;
  };
  const dBase = dist("Distance"), dDef = dist("Distance \\(deformed\\)");
  check(dBase !== null && dDef !== null, `Measure reports both distances (base ${dBase}, deformed ${dDef})`);
  if (dBase !== null && dDef !== null) check(Math.abs(dBase - dDef) > 1e-6, "deformed distance differs from base distance");

  // Deformed off removes the outline: back to the plain picture.
  await page.evaluate(() => {
    [...document.querySelectorAll("#field-panel .field-mode-btn")].find((b) => b.textContent.includes("Deformed"))?.click();
  });
  await page.waitForTimeout(800);
  const plain = await shot();
  check(!plain.equals(withOutline), "turning Deformed off removes the outline with it");

  // Nothing posted an edit, save or export.
  const bad = (await page.evaluate(() => window.SENT_MESSAGES ?? [])).filter((x) => /^(applyOp|applyBatch|menuSave|menuExport)/.test(x.type));
  check(bad.length === 0, bad.length ? `posted edit/save message: ${JSON.stringify(bad)}` : "no edit/save/export messages posted");
  check(problems.length === 0, problems.length ? `page errors: ${problems.join(" | ")}` : "no page errors or console errors");
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
