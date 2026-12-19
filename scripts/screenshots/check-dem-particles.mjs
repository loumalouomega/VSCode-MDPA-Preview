// Chromium check for roadmap item 69's viewer half: a real Kratos DEM
// `.post.bin` (Sphere elements + Nodal VELOCITY/RADIUS) opens with sphere
// glyphs auto-enabled, colours the particles by the active VELOCITY component
// through the Field panel's Contour mode, and switches to the radius colormap
// through the Spheres panel's By radius toggle.
//
//   npm run compile
//   NODE_PATH=<dir with playwright-core> CHROMIUM_PATH=<chromium> \
//     node scripts/screenshots/check-dem-particles.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { chromium } = require("playwright-core");
const harnessDir = fs.mkdtempSync(path.join(os.tmpdir(), "dem-particles-harness-"));

let browser;
let page;
try {
  execFileSync(process.execPath, ["scripts/screenshots/build-harness.mjs"], {
    cwd: ROOT,
    env: {
      ...process.env,
      HARNESS_MESH: "src/test/fixtures/gid-post/dem_spheres.post.bin",
      HARNESS_OUT: harnessDir,
    },
    stdio: "ignore",
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/home/vicente/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome",
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  await page.goto(`file://${path.join(harnessDir, "index.html")}`);
  await page.waitForSelector("#app", { state: "visible" });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0);
  await page.waitForTimeout(500);

  const clickButtonText = async (selector, text) => {
    const ok = await page.evaluate(
      ({ selector, text }) => {
        const btn = [...document.querySelectorAll(selector)].find((b) => (b.textContent ?? "").includes(text));
        btn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        return !!btn;
      },
      { selector, text }
    );
    assert.equal(ok, true, `missing button ${text} in ${selector}`);
    await page.waitForTimeout(400);
  };

  // --- Spheres panel: auto-enabled because the records/result carry RADIUS ---
  await page.evaluate(() => {
    document
      .querySelector('#advanced-popup button[data-action="spheres"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await page.waitForTimeout(500);
  const spherePanel = await page.evaluate(() => {
    const el = document.getElementById("sphere-panel");
    return { open: !!el && getComputedStyle(el).display !== "none", text: el?.textContent ?? "" };
  });
  assert.equal(spherePanel.open, true, "Spheres panel is open");
  assert.match(spherePanel.text, /RADIUS field — 4 of 4 particles/);
  assert.match(spherePanel.text, /By radius/);

  const litStats = async () => {
    const rect = await page.$eval("#render-root", (e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const shot = await page.screenshot({ clip: rect });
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
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let redDominant = 0;
      let blueDominant = 0;
      let satSum = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) <= 40) continue;
        n++;
        rSum += d[i];
        gSum += d[i + 1];
        bSum += d[i + 2];
        const hi = Math.max(d[i], d[i + 1], d[i + 2]);
        const lo = Math.min(d[i], d[i + 1], d[i + 2]);
        satSum += hi - lo;
        if (d[i] - d[i + 2] > 30) redDominant++;
        if (d[i + 2] - d[i] > 30) blueDominant++;
      }
      return {
        pixels: n,
        mean: n ? [rSum / n, gSum / n, bSum / n] : [0, 0, 0],
        saturation: n ? satSum / n : 0,
        redDominant,
        blueDominant,
        background: bg,
      };
    }, shot.toString("base64"));
  };

  await page.evaluate(() => document.getElementById("nav-fit")?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await page.waitForTimeout(1000);
  const flat = await litStats();
  assert.ok(flat.pixels > 500, `sphere glyphs draw pixels (${flat.pixels})`);
  assert.ok(flat.saturation < 40, `flat particles are near-neutral (${flat.saturation.toFixed(1)})`);

  // --- Field panel: VELOCITY contour colours the particle glyphs ---
  await page.click('#toolbar button[data-action="field"]');
  await page.waitForSelector("#field-panel", { state: "visible" });
  const fieldPanel = page.locator("#field-panel");
  const variableSelect = fieldPanel.locator("select.field-select").first();
  const options = await variableSelect.locator("option").evaluateAll((opts) => opts.map((o) => o.value));
  assert.ok(options.includes("Nodal:VELOCITY"), `VELOCITY listed: ${JSON.stringify(options)}`);
  assert.ok(options.includes("Nodal:RADIUS"), `RADIUS listed: ${JSON.stringify(options)}`);
  await variableSelect.selectOption("Nodal:VELOCITY");
  await page.waitForTimeout(300);
  const contourActive = await page.evaluate(() =>
    [...document.querySelectorAll("#field-panel .field-mode-btn")]
      .filter((b) => b.classList.contains("active"))
      .map((b) => b.textContent.trim())
  );
  if (!contourActive.some((t) => t.includes("Contour"))) await clickButtonText("#field-panel .field-mode-btn", "Contour");
  await page.waitForTimeout(300);
  // Pick the Z component: in the captured run one particle bounced (+0.5097 m/s)
  // while three still fall (-0.4905 m/s), so the glyphs span both colormap ends.
  const componentSet = await page.evaluate(() => {
    const row = [...document.querySelectorAll("#field-panel .field-row")].find(
      (r) => r.querySelector(".field-label")?.textContent.trim() === "Component"
    );
    const sel = row?.querySelector("select");
    if (!sel) return false;
    sel.value = "2";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  });
  assert.equal(componentSet, true, "Component selector appears for the VELOCITY contour");
  await page.waitForTimeout(700);
  const fieldText = await fieldPanel.innerText();
  assert.match(fieldText, /data: -0\.4905\d* … 0\.5097\d*/, "legend ranges over the VELOCITY_Z values");
  const velocity = await litStats();
  assert.ok(velocity.saturation > flat.saturation + 25, `velocity contour saturates the spheres (${flat.saturation.toFixed(1)} -> ${velocity.saturation.toFixed(1)})`);
  assert.ok(velocity.redDominant > 20 && velocity.blueDominant > 20, `both colormap ends appear on the particles (red ${velocity.redDominant}, blue ${velocity.blueDominant})`);
  assert.ok(
    Math.abs(velocity.mean[0] - flat.mean[0]) + Math.abs(velocity.mean[1] - flat.mean[1]) + Math.abs(velocity.mean[2] - flat.mean[2]) > 10,
    "the rendered particle colours change with the VELOCITY contour"
  );

  // --- Spheres panel By radius: radius colormap takes over the glyphs ---
  await clickButtonText("#sphere-panel button", "By radius");
  await page.waitForTimeout(700);
  const radiusPanel = await page.evaluate(() => {
    const el = document.getElementById("sphere-panel");
    return { text: el?.textContent ?? "", legend: [...(el?.querySelectorAll(".field-legend") ?? [])].map((x) => x.textContent ?? "") };
  });
  assert.match(radiusPanel.text, /By radius/);
  const radius = await litStats();
  assert.ok(radius.pixels > 500, "radius-coloured spheres still draw pixels");
  assert.ok(
    Math.abs(radius.mean[0] - velocity.mean[0]) + Math.abs(radius.mean[1] - velocity.mean[1]) + Math.abs(radius.mean[2] - velocity.mean[2]) > 5 ||
      Math.abs(radius.saturation - velocity.saturation) > 5,
    "By radius changes the particle colouring away from the velocity contour"
  );
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("#sphere-panel button")].find((b) => (b.textContent ?? "").includes("By radius"))?.classList.contains("active")), true);

  const bad = await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((x) => /^(applyOp|applyBatch|menuSave)/.test(x.type)));
  assert.deepEqual(bad, [], "viewer colouring posts no edit/save message");
  assert.deepEqual(errors, [], "no page errors or console errors");
  console.log(
    JSON.stringify(
      {
        spherePanel: { autoEnabled: true, radiusCoverage: "4 of 4", byRadiusToggle: true },
        flat,
        velocityContour: { component: "Z", legend: "data: -0.491 … 0.510", stats: velocity },
        radiusColor: radius,
        postedEdits: bad.length,
        pageErrors: errors,
      },
      null,
      2
    )
  );
} catch (error) {
  if (page) {
    console.error("dem-particles failure:", error?.message ?? error);
    console.error("sphere panel:", await page.locator("#sphere-panel").innerText().catch(() => "?"));
    console.error("field panel:", await page.locator("#field-panel").innerText().catch(() => "?"));
  }
  throw error;
} finally {
  await browser?.close();
  fs.rmSync(harnessDir, { recursive: true, force: true });
}
