import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_RIBBON,
  DOCK_ONLY_ACTIONS,
  MENU_TRIGGER_ACTIONS,
  RIBBON_ADOPTED,
  RIBBON_GROUPS,
  RIBBON_TABS,
  allRibbonItems,
  parseRibbonCommands,
  parseRibbonSetting,
  sanitizeRibbonTab,
} from "../parser/ribbonSpec";
import { ADVANCED_MENU_HTML, TOOLBAR_HTML, VIEW_MENU_HTML } from "../webviewChrome";
import { TOOLBAR_ICONS } from "../toolbarIcons";

test("ribbon is off by default", () => {
  assert.equal(DEFAULT_RIBBON, false);
  assert.equal(parseRibbonSetting(undefined), false);
  assert.equal(parseRibbonSetting("yes"), false);
  assert.equal(parseRibbonSetting(true), true);
});

test("every ribbon action exists as a toolbar/menu entry (or is a nav-dock action)", () => {
  const markup = TOOLBAR_HTML + VIEW_MENU_HTML + ADVANCED_MENU_HTML;
  for (const item of allRibbonItems()) {
    if (DOCK_ONLY_ACTIONS.includes(item.action)) continue;
    assert.ok(markup.includes(`data-action="${item.action}"`), `no markup for ${item.action}`);
  }
});

test("every toolbar and menu command is in the ribbon, so hiding the toolbar loses nothing", () => {
  const markup = TOOLBAR_HTML + VIEW_MENU_HTML + ADVANCED_MENU_HTML;
  const inRibbon = new Set(allRibbonItems().map((i) => i.action));
  const lost = [...markup.matchAll(/data-action="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((a) => !inRibbon.has(a) && !MENU_TRIGGER_ACTIONS.includes(a));
  assert.deepEqual(lost, []);
  for (const { tab, group, id } of RIBBON_ADOPTED) {
    assert.ok(markup.includes(`id="${id}"`), `no element #${id} to adopt`);
    assert.ok(RIBBON_GROUPS[tab].some((g) => g.label === group), `no section ${tab}/${group}`);
  }
});

test("the bar holds the everyday commands; the rest are behind each section's arrow", () => {
  const bar = Object.fromEntries(RIBBON_TABS.map((t) => [t, RIBBON_GROUPS[t].flatMap((g) => g.items.filter((i) => !i.more).map((i) => i.action))]));
  assert.deepEqual(bar, {
    view: ["reset", "pan", "parallelProjection", "edges", "wireframe", "grid", "layout:1x1", "layout:1x2", "layout:2x2", "mirror", "screenshot", "record"],
    results: ["field", "cut", "plots", "dataTable", "streamlines", "integrals"],
    inspect: ["inspect", "find", "selection", "quality", "meshSize", "propertiesEditor"],
    mesh: ["repairMesh", "generateMesh", "simplify", "exportSkin", "splitMesh", "spheres", "beams"],
    tools: ["commandLine", "compareSplit", "linkPreviews", "windTunnel", "exportReport"],
  });
  for (const t of RIBBON_TABS) for (const g of RIBBON_GROUPS[t]) assert.ok(g.items.some((i) => !i.more), `${t}/${g.label} would show an empty section`);
});

test("the bar setting accepts only its two values", () => {
  assert.equal(parseRibbonCommands("full"), "full");
  for (const v of [undefined, "essential", "all", true, 1]) assert.equal(parseRibbonCommands(v), "essential");
});

test("ribbon ids are unique per tab and icons resolve", () => {
  for (const t of RIBBON_TABS) {
    const seen = new Set<string>();
    for (const g of RIBBON_GROUPS[t]) for (const i of g.items) {
      assert.ok(!seen.has(i.action), `duplicate ${i.action} in ${t}`);
      seen.add(i.action);
      const [kind, id] = i.icon.split(":");
      if (kind === "ic") assert.ok(id in TOOLBAR_ICONS, `unknown icon ${i.icon}`);
    }
  }
});

test("sanitizeRibbonTab falls back to the default tab", () => {
  assert.equal(sanitizeRibbonTab("mesh"), "mesh");
  assert.equal(sanitizeRibbonTab("nope"), "view");
});
