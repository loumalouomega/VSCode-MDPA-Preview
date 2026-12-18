// Chromium check for roadmap item 71a: Shift+drag on the read-only clip plane
// moves the plane along its own normal through the same clip state writer as
// the slider, without starting a camera orbit or a widget drag.
//
// Uses the default screenshot harness. Run after `npm run compile`:
//   node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core>/node_modules CHROMIUM_PATH=<chromium> \
//     node scripts/screenshots/check-clip-shift-drag.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");

function chromiumOf() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  for (const base of [path.join(process.env.HOME ?? "~", ".cache", "ms-playwright"), "/opt/pw-browsers"]) {
    if (!fs.existsSync(base)) continue;
    for (const dir of fs.readdirSync(base)) {
      for (const rel of ["chrome-linux/chrome", "chrome-linux/headless_shell", "chrome-linux64/chrome", "chrome-headless-shell-linux64/chrome-headless-shell"]) {
        const file = path.join(base, dir, rel);
        if (fs.existsSync(file)) return file;
      }
    }
  }
  return undefined;
}

const browser = await chromium.launch({
  executablePath: chromiumOf(),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
page.setDefaultTimeout(20000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#app", { state: "visible" });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0);
  await page.waitForTimeout(600);

  const probe = () => page.evaluate(() => window.__clipHandleProbe?.());
  assertEqual((await probe())?.active, false, "clip starts off");
  await page.evaluate(() => document.getElementById("cut-toggle")?.click());
  await page.waitForFunction(() => window.__clipHandleProbe?.()?.active === true);
  // Start mid-range so a vertical drag has room to move the plane in either direction.
  await page.evaluate(() => {
    const slider = document.getElementById("cut-slider");
    slider.value = "50";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(300);
  const before = await probe();
  assertEqual(Math.abs(before.t - 0.5) < 0.02, true, `clip starts near mid-range (${before.t})`);

  const canvas = await page.locator("#render-root").boundingBox();
  const x = canvas.x + canvas.width * 0.5, y = canvas.y + canvas.height * 0.5;
  const interactions = () => page.evaluate(() => window.__widgetInteractions ?? 0);
  const widgetBefore = await interactions();
  const cameraBefore = await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((message) => message.type === "cameraChanged").length);
  await page.mouse.move(x, y);
  await page.keyboard.down("Shift");
  await page.mouse.down();
  await page.mouse.move(x, y - 100, { steps: 10 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await page.waitForTimeout(300);

  const after = await probe();
  assertEqual(after.active, true, "clip stays on after Shift+drag");
  assertEqual(after.t > before.t + 0.2, true, `Shift+dragging up increased clip.t (${before.t} -> ${after.t})`);
  assertEqual(Math.abs(after.t - (before.t + 0.3)) < 0.03, true, `normal movement follows the vertical drag (${before.t} -> ${after.t})`);
  const slider = await page.evaluate(() => Number(document.getElementById("cut-slider")?.value));
  assertEqual(Math.abs(slider / 100 - after.t) < 0.01, true, `slider follows the Shift+drag (${slider} vs ${after.t})`);
  assertEqual((await interactions()) === widgetBefore, true, "Shift+drag does not start the 3D widget drag");
  const cameraAfter = await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((message) => message.type === "cameraChanged").length);
  assertEqual(cameraAfter === cameraBefore, true, "Shift+drag does not emit a camera change");

  // Dragging downward reverses the movement; a plain drag without Shift does not use this path.
  await page.keyboard.down("Shift");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await page.waitForTimeout(200);
  const down = await probe();
  assertEqual(down.t < after.t - 0.12, true, `Shift+dragging down decreased clip.t (${after.t} -> ${down.t})`);

  await page.evaluate(() => {
    const sliderEl = document.getElementById("cut-slider");
    sliderEl.value = "50";
    sliderEl.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(200);
  const plainBefore = await probe();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const plainAfter = await probe();
  assertEqual(Math.abs(plainAfter.t - plainBefore.t) < 0.01, true, "a plain drag leaves the clip position alone");

  assertEqual(errors.length, 0, `no page errors (${errors.join(" | ")})`);
  console.log("PASS: Shift+drag clip-plane movement moves clip.t and the slider without a widget/camera drag");
} finally {
  await browser.close();
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message}: expected ${expected}, got ${actual}`);
}
