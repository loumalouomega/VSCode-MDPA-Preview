// Browser check of the ribbon and the folded View / Advanced menus: the short
// bar, a section's list, pins, the full bar, the toolbar stepping aside, menu
// groups that fold, keyboard use, a narrow window, and a colour audit (no
// control may fall back to the browser's own white/grey box).
//
// Run after `npm run compile && npm run build:tests`:
//   HARNESS_RIBBON=1 HARNESS_FOLDED=1 HARNESS_OUT=out/ribbon-harness node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-ribbon.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const harness = path.join(root, "out", "ribbon-harness", "index.html");
assert.ok(fs.existsSync(harness), "build the harness first: HARNESS_RIBBON=1 HARNESS_FOLDED=1 HARNESS_OUT=out/ribbon-harness node scripts/screenshots/build-harness.mjs");

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const context = await browser.newContext({ viewport: { width: 1360, height: 800 } });
const page = await context.newPage();
page.setDefaultTimeout(15000);
let failed = 0;
const check = (name, pass, detail = "") => {
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${pass ? "" : ` ${JSON.stringify(detail)}`}`);
  if (!pass) failed++;
};
page.on("pageerror", (e) => check("no page error", false, e.message));
const open = async () => {
  await page.goto(`file://${harness}`);
  await page.waitForSelector("#ribbon .ribbon-btn", { state: "visible" });
  await page.waitForFunction(() => document.querySelector('#ribbon [data-ribbon-action="edges"].active, #ribbon [data-ribbon-action="edges"][aria-pressed="true"]'));
};
const visible = (sel) => page.locator(sel).first().isVisible();
const bar = () => page.$$eval("#ribbon-body .ribbon-btn", (els) => els.map((e) => e.dataset.ribbonAction));
const section = (id) => `#ribbon .ribbon-section[data-section="${id}"]`;
const listed = (label) => page.locator(".ribbon-section-menu:not(.hidden) .ribbon-section-row", { hasText: label });

await open();
check("the View tab shows twelve commands", (await bar()).length === 12, await bar());
check("the floating toolbar steps aside", !(await visible("#toolbar")));

await page.click(section("view/Display"));
check("a section's name opens the rest of its commands", (await page.locator(".ribbon-section-menu:not(.hidden) .ribbon-section-row").count()) === 9);
await listed("Node IDs").locator(".ribbon-section-item").click();
check("a listed command runs", await page.locator('[data-action="nodeIds"].active').count().then((n) => n > 0));
if (!(await visible(".ribbon-section-menu:not(.hidden)"))) await page.click(section("view/Display"));
await listed("Node IDs").locator(".ribbon-pin").click();
check("a pin puts the command on the bar", (await bar()).includes("nodeIds"), await bar());
await open();
check("the pin survives a reload", (await bar()).includes("nodeIds"), await bar());

await page.click(section("view/Camera"));
check("the view templates sit in the Camera list", await visible(".ribbon-section-menu:not(.hidden) #view-templates"));
await page.keyboard.press("Escape");
check("Escape closes the list", !(await visible(".ribbon-section-menu:not(.hidden)")));

await page.focus(section("view/Symmetry"));
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowDown");
check("the arrow keys move through a list", await page.evaluate(() => !!document.activeElement?.closest(".ribbon-section-menu")));
await page.keyboard.press("Escape");

const heights = new Set();
for (const tab of ["view", "results", "inspect", "mesh", "tools"]) {
  await page.click(`#ribbon-tabs [data-ribbon-tab="${tab}"]`);
  heights.add(await page.$eval("#ribbon", (e) => e.getBoundingClientRect().height));
}
check("every tab is the same height, so the page does not jump", heights.size === 1, [...heights]);

await page.click('[data-ribbon-tool="hidden"]');
check("hiding the ribbon brings the toolbar back", (await visible("#toolbar")) && !(await visible("#ribbon-body")));
await page.click('#toolbar [data-action="viewMenu"]');
check("the view templates go back to the View menu", await page.locator("#view-popup #view-templates").count() === 1);
check("the View menu opens on its first group only", (await visible('#view-popup [data-action="edges"]')) && !(await visible('#view-popup [data-action="mirror"]')));
await page.click('#view-popup .tb-fold[data-fold="symmetry"] > summary');
check("a group's name unfolds it", (await visible('#view-popup [data-action="revolve"]')) && !(await visible('#view-popup [data-action="mirror"]')));
await page.click('#view-popup .tb-fold[data-fold="mirror"] > summary');
check("the mirror planes are a group inside Symmetry", await visible('#view-popup [data-action="mirror"]'));
await page.keyboard.press("Escape");
await page.click('#toolbar [data-action="advanced"]');
check("the Advanced menu is nine group names", (await page.locator("#advanced-popup > .tb-fold > summary:visible").count()) === 9);
const box = await page.locator("#advanced-popup").boundingBox();
check("the Advanced menu fits the window", !!box && box.y + box.height <= 800, box);
await page.keyboard.press("Escape");
await page.click('[data-ribbon-tool="hidden"]');
check("showing the ribbon hides the toolbar again", !(await visible("#toolbar")));

for (const theme of ["vscode-dark", "vscode-light", "vscode-high-contrast"]) {
  const audit = await page.evaluate((cls) => {
    document.body.classList.remove("vscode-dark", "vscode-light", "vscode-high-contrast");
    document.body.classList.add(cls);
    const natural = new Map();
    const browserDefault = (el) => {
      const key = `${el.tagName}:${el.type}:${el.disabled}`;
      if (!natural.has(key)) {
        const probe = document.createElement(el.tagName);
        if (el.tagName === "INPUT") probe.type = el.type;
        probe.disabled = el.disabled;
        probe.style.all = "revert";
        document.body.append(probe);
        natural.set(key, getComputedStyle(probe).backgroundColor);
        probe.remove();
      }
      return natural.get(key);
    };
    const all = [...document.querySelectorAll("button, select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file])")];
    const bad = all.filter((el) => {
      const bg = getComputedStyle(el).backgroundColor;
      return bg !== "rgba(0, 0, 0, 0)" && bg === browserDefault(el);
    });
    return { count: all.length, bad: bad.map((el) => el.id || el.className || el.textContent.trim()).slice(0, 10) };
  }, theme);
  check(`[${theme}] all ${audit.count} controls take their colours from the theme`, audit.count > 300 && audit.bad.length === 0, audit.bad);
}

await page.setViewportSize({ width: 420, height: 800 });
await page.click('#ribbon-tabs [data-ribbon-tab="tools"]');
check("a narrow window still reaches the last tab", (await bar()).includes("commandLine"));

await browser.close();
console.log(failed ? `${failed} check(s) failed` : "ribbon checks passed");
process.exit(failed ? 1 : 0);
