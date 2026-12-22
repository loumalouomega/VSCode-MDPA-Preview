// Reachability audit of the open → inspect → clip → edit → export workflow
// (roadmap item 1, this extension's half): at three viewport sizes and in the
// dark, light and high-contrast body classes, every enabled control on screen
// at each step must be hit by a pointer at its centre, after scrolling its own
// containers. Run after `npm run compile && npm run build:tests &&
// node scripts/screenshots/build-harness.mjs`:
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-ui-workflow.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright-core");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const harness = path.join(root, "out", "screenshot-harness", "index.html");
assert.ok(fs.existsSync(harness), "build the screenshot harness first: node scripts/screenshots/build-harness.mjs");

const SIZES = [[1400, 900], [900, 600], [640, 480]];
const THEMES = ["vscode-dark", "vscode-light", "vscode-high-contrast"];
const shots = process.env.SHOTS_DIR;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const failures = new Map();

// An open menu or popover covers the page by design, so those steps check only
// their own panel.
async function unreachable(page, scope) {
  return page.evaluate((scope) => {
    const out = [];
    const scrolls = new Map();
    const selector = "button,input,select,textarea,a[href],[role=menuitem],[role=menuitemcheckbox],[role=slider]";
    const roots = scope ? [...document.querySelectorAll(scope)] : [document];
    for (const el of roots.flatMap((r) => [...r.querySelectorAll(selector)])) {
      if (el.disabled || el.closest("[hidden]") || el.type === "hidden") continue;
      // A visually hidden radio or checkbox is operated through its label.
      let target = el;
      const style = getComputedStyle(el);
      if (el.matches("input") && (style.opacity === "0" || el.offsetWidth <= 1)) target = el.closest("label") ?? el.labels?.[0] ?? el;
      const s = getComputedStyle(target);
      if (s.visibility === "hidden" || s.display === "none" || s.pointerEvents === "none") continue;
      // checkVisibility also rules out the contents of a closed <details>.
      if (target.getClientRects().length === 0 || !target.checkVisibility()) continue;
      for (let p = target.parentElement; p; p = p.parentElement) if (!scrolls.has(p)) scrolls.set(p, [p.scrollTop, p.scrollLeft]);
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
      const r = target.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const hit = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : null;
      if (hit && (target === hit || target.contains(hit) || hit.closest("label")?.control === el)) continue;
      const name = el.id || el.getAttribute("data-action") || el.getAttribute("aria-label") || el.textContent.trim().slice(0, 30);
      out.push(`${el.tagName.toLowerCase()}[${name}] ${hit ? "covered by " + (hit.id || String(hit.className).slice(0, 30) || hit.tagName) : "off screen"}`);
      // Put scroll positions back so one control's scroll does not hide the next.
    }
    for (const [el, [top, left]] of scrolls) { el.scrollTop = top; el.scrollLeft = left; }
    return out;
  }, scope);
}

try {
  for (const [width, height] of SIZES) {
    for (const theme of THEMES) {
      const page = await browser.newPage({ viewport: { width, height } });
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`file://${harness}`);
      await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
      await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, null, { timeout: 30000 });
      await page.evaluate((t) => { document.body.classList.remove("vscode-dark"); document.body.classList.add(t); }, theme);
      await page.waitForTimeout(800);

      const step = async (label, open, close, scope) => {
        const key = (problem) => `${width}x${height} ${label}: ${problem}`;
        try {
          if (open) await open();
          await page.waitForTimeout(300);
          for (const problem of await unreachable(page, scope)) failures.set(key(problem), theme);
          if (shots && theme === "vscode-dark") await page.screenshot({ path: path.join(shots, `${width}-${label}.png`) });
          if (close) await close();
        } catch (error) {
          failures.set(key(`step failed: ${error.message.split("\n").slice(0, 3).join(" ")}`), theme);
          await page.keyboard.press("Escape").catch(() => {});
        }
        await page.waitForTimeout(150);
      };
      const escape = () => page.keyboard.press("Escape");
      const tool = (action) => () => page.locator(`#toolbar button[data-action="${action}"]`).click();

      await step("open");
      await step("file-menu", () => page.locator("#file-menu-btn").click(), escape, "#file-menu-popup");
      await step("view-menu", tool("viewMenu"), escape, "#view-popup");
      await step("advanced-menu", tool("advanced"), escape, "#advanced-popup");
      await step("inspect", tool("inspect"), tool("inspect"));
      await step("clip", () => page.locator("#cut-toggle").click());
      await step("clip-popover", () => page.locator("#nav-more").click(), escape, "#nav-more-popup");
      await step("edit", () => page.locator('.edit-form:has([data-op="scale"]) .edit-form-title, .edit-form:has([data-op="scale"]) button').first().click());
      await step("field", tool("field"), tool("field"));
      await step("quality", tool("quality"), tool("quality"));
      await step("find", tool("find"), tool("find"));
      await step("selection", tool("selection"), tool("selection"));
      await step("export-menu", async () => {
        await page.locator("#file-menu-btn").click();
        await page.locator("#file-menu-popup").getByText("Export", { exact: false }).first().click();
      }, escape, "#file-menu-popup, #file-menu");
      for (const error of errors) failures.set(`${width}x${height} page error: ${error}`, theme);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
for (const [problem, theme] of failures) console.log(`FAIL ${problem} (${theme})`);
console.log(failures.size ? `${failures.size} problem(s)` : `PASS ${SIZES.length * THEMES.length} size/theme combinations, every visible control reachable`);
process.exit(failures.size ? 1 : 0);
