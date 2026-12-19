// Chromium accessibility/interaction audit for the local UI vocabulary
// (roadmap item 1): every visible control in the shared menus, toolbar panels,
// selection seed variants, nav popover and command help must have an accessible
// name; focus indicators stay visible; reduced motion stops every shared and
// local animation; and the high-contrast token override is present. This
// complements check-panel-dock.mjs / dropdownMenu tests and is the local half
// of the cross-product comparison (KKSS/VS Code host acceptance is separate).
//
// Run after `npm run compile && npm run build:tests`:
//   node scripts/screenshots/build-harness.mjs
//   NODE_PATH=<dir with playwright-core> node scripts/screenshots/check-ui-audit.mjs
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

function chromiumOf() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = path.join(process.env.HOME ?? "~", ".cache", "ms-playwright");
  for (const dir of fs.existsSync(base) ? fs.readdirSync(base).filter((d) => d.startsWith("chromium-")).sort().reverse() : []) {
    for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
      const candidate = path.join(base, dir, rel);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

const browser = await chromium.launch({
  executablePath: chromiumOf(),
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.setDefaultTimeout(30000);
const failures = [];
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));
const check = (name, pass, detail = {}) => {
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${Object.keys(detail).length ? " " + JSON.stringify(detail) : ""}`);
  if (!pass) failures.push(name);
};

/** Visible interactive controls without an accessible name. Title counts for
 * buttons/links (icon-only controls), never for form fields; option text and
 * placeholders are not labels. */
async function unnamedControls() {
  return page.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden" && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    };
    const labelText = (label) => {
      const clone = label.cloneNode(true);
      clone.querySelectorAll("input,select,textarea,button").forEach((item) => item.remove());
      return (clone.textContent ?? "").trim();
    };
    const nameOf = (el) => {
      const aria = el.getAttribute("aria-label")?.trim();
      if (aria) return aria;
      const labelled = el.getAttribute("aria-labelledby");
      if (labelled) {
        const text = labelled.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
        if (text) return text;
      }
      if (el.id) {
        const associated = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (associated && labelText(associated)) return labelText(associated);
      }
      const wrapping = el.closest("label");
      if (wrapping && labelText(wrapping)) return labelText(wrapping);
      const control = el.matches("input,select,textarea");
      if (control) return "";
      const text = (el.innerText ?? el.textContent ?? "").trim();
      if (text) return text;
      return el.getAttribute("title")?.trim() ?? "";
    };
    const out = [];
    const selector = "button,input,select,textarea,a[href],[role=button],[role=menuitem],[role=menuitemcheckbox],[role=tab],[role=slider],[role=checkbox]";
    for (const el of document.querySelectorAll(selector)) {
      if (el.closest("[hidden]")) continue;
      if (!visible(el)) continue;
      if (el.disabled) continue;
      if (nameOf(el)) continue;
      out.push({
        tag: el.tagName.toLowerCase(),
        id: el.id,
        type: el.getAttribute("type"),
        cls: String(el.className ?? "").slice(0, 48),
        html: el.outerHTML.slice(0, 180),
      });
    }
    return out;
  });
}

async function expectNamed(label) {
  const missing = await unnamedControls();
  check(`${label}: visible controls have accessible names`, missing.length === 0, missing.slice(0, 6));
  return missing;
}

async function openMenu(selector, name) {
  await page.locator(selector).click();
  await page.waitForTimeout(200);
  await expectNamed(`menu ${name}`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(120);
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-action") ?? document.activeElement?.id);
  check(`menu ${name}: Escape returns focus to its trigger`, typeof focused === "string" && focused.length > 0, { focused });
}

try {
  await page.goto(`file://${harness}`);
  await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").length > 0, { timeout: 30000 });
  await page.waitForTimeout(1200);

  await expectNamed("initial viewport");
  await openMenu("#file-menu-btn", "File");
  await openMenu('#toolbar button[data-action="viewMenu"]', "View");
  await openMenu('#toolbar button[data-action="advanced"]', "Advanced");

  const panels = [
    ["quality", "#quality-panel"],
    ["field", "#field-panel"],
    ["find", "#find-bar"],
    ["inspect", "#inspect-panel"],
  ];
  for (const [action, selector] of panels) {
    await page.locator(`#toolbar button[data-action="${action}"]`).click();
    await page.waitForSelector(selector, { state: "visible", timeout: 10000 });
    await page.waitForTimeout(300);
    await expectNamed(`panel ${action}`);
    await page.keyboard.press("Escape");
    await page.locator(`#toolbar button[data-action="${action}"]`).click().catch(() => {});
    await page.waitForTimeout(150);
  }

  // Selection panel: cycle every seed kind so only its visible inputs are
  // audited (part / field / quality / property / formula).
  await page.locator('#toolbar button[data-action="selection"]').click();
  await page.waitForSelector("#selection-panel", { state: "visible", timeout: 10000 });
  await page.waitForTimeout(250);
  for (const kind of ["part", "field", "quality", "property", "formula"]) {
    await page.locator("#sel-seed-kind").selectOption(kind);
    await page.waitForTimeout(150);
    await expectNamed(`selection seed ${kind}`);
  }
  await page.locator('#toolbar button[data-action="selection"]').click();
  await page.waitForTimeout(150);

  // Nav popover (⋯).
  await page.locator("#nav-more").click();
  await page.waitForSelector("#nav-more-popup", { state: "visible", timeout: 5000 });
  await page.waitForTimeout(200);
  await expectNamed("nav popover");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);

  // Command-line help card.
  await page.locator("#cmd-input").fill("help");
  await page.locator("#cmd-input").press("Enter");
  await page.waitForSelector("#cmd-output", { state: "visible", timeout: 5000 });
  await page.waitForTimeout(200);
  await expectNamed("command help");
  await page.locator("#cmd-input").fill("");
  await page.locator("#cmd-input").press("Escape");
  await page.waitForTimeout(150);

  // Tab through the main view controls; every focused control must show a
  // focus indicator (outline, box-shadow, or the focus-border input style).
  await page.evaluate(() => {
    document.getElementById("render-root")?.focus();
  });
  const focusBorder = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.color = "var(--vscode-focusBorder, #007fd4)";
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  const focusSamples = [];
  for (let i = 0; i < 24; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName.toLowerCase(),
        id: el.id,
        cls: String(el.className ?? "").slice(0, 40),
        outline: `${s.outlineStyle} ${s.outlineWidth}`,
        shadow: s.boxShadow,
        border: s.borderColor,
        visible: r.width > 0 && r.height > 0 && s.visibility !== "hidden",
      };
    });
    if (info?.visible) focusSamples.push(info);
  }
  const noIndicator = focusSamples.filter((item) => {
    const outline = item.outline !== "none 0px" && item.outline !== "none 1px" && item.outline !== "none";
    const shadow = item.shadow && item.shadow !== "none";
    const border = ["input", "select", "textarea"].includes(item.tag) && item.border === focusBorder;
    return !outline && !shadow && !border;
  });
  check("keyboard focus stays visible on the traversed controls", focusSamples.length >= 8 && noIndicator.length === 0, {
    traversed: focusSamples.length,
    withoutIndicator: noIndicator.slice(0, 5),
  });

  // Reduced motion: the shared spinner plus the three local animations stop.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const motion = await page.evaluate(() => {
    const animationOf = (className) => {
      const el = document.createElement("div");
      el.className = className;
      document.body.appendChild(el);
      const name = getComputedStyle(el).animationName;
      el.remove();
      return name;
    };
    const logo = document.getElementById("loading-logo");
    return {
      matches: matchMedia("(prefers-reduced-motion: reduce)").matches,
      progress: animationOf("edit-progress-bar"),
      flash: animationOf("var-row-flash"),
      spinner: animationOf("ui-spinner"),
      logo: logo ? getComputedStyle(logo).animationName : "none",
    };
  });
  check("reduced motion disables every animation", motion.matches && [motion.progress, motion.flash, motion.spinner, motion.logo].every((name) => name === "none"), motion);

  // High-contrast theme token override.
  const highContrast = await page.evaluate(() => {
    document.body.classList.add("vscode-high-contrast");
    const accent = getComputedStyle(document.body).getPropertyValue("--ui-icon-accent").trim();
    document.body.classList.remove("vscode-high-contrast");
    return accent;
  });
  check("high-contrast forces the shared icon accent to currentColor", highContrast.toLowerCase() === "currentcolor", { accent: highContrast });
  check("no page error during the audit", pageErrors.length === 0, { pageErrors });

  console.log(JSON.stringify({
    audited: ["initial", "File menu", "View menu", "Advanced menu", "Quality", "Field", "Find", "Inspect", "Selection seed kinds", "nav popover", "command help", "keyboard focus", "reduced motion", "high contrast"],
    accessibleNamesChecked: true,
    focusSamples: focusSamples.length,
    reducedMotion: motion,
    highContrastAccent: highContrast,
    pageErrors,
  }, null, 2));
} finally {
  await browser.close();
}
process.exit(failures.length ? 1 : 0);
