// DOM half of the optional ribbon (data in src/parser/ribbonSpec.ts). Renders
// tabs + groups into the static #ribbon container (each group's everyday
// buttons, with the rest listed by its name: ribbonTools.ts), forwards clicks to the same
// `dispatchToolbarAction` the toolbar and menus use, and mirrors each toggle's
// pressed state. State changes made by the user call `onChange` (view-sidecar
// save); `setState` is silent so restoring a document never echoes a write.

import { TOOLBAR_ICONS } from "../src/toolbarIcons";
import { t } from "../src/parser/i18n/runtime";
import { closeAllDropdowns, setupDropdown } from "./dropdownMenu";
import { ribbonTools } from "kkss-common/ribbonTools";
import { UI_GLYPHS, glyph, type UiGlyphId } from "../src/uiGlyphs";
import {
  DEFAULT_RIBBON_TAB,
  RIBBON_ADOPTED,
  RIBBON_GROUPS,
  RIBBON_TABS,
  RIBBON_TAB_LABELS,
  sanitizeRibbonTab,
  type RibbonItem,
  type RibbonTabId,
} from "../src/parser/ribbonSpec";

export interface RibbonState {
  tab: RibbonTabId;
  /** Icon-only buttons. */
  compact: boolean;
  /** Body collapsed; the tab strip stays so it can be reopened. */
  hidden: boolean;
}

export const DEFAULT_RIBBON_STATE: RibbonState = { tab: DEFAULT_RIBBON_TAB, compact: false, hidden: false };

export interface RibbonHost {
  root: HTMLElement;
  /** Runs the toolbar action of the same id. */
  dispatch(action: string): void;
  /** Pressed state of a toggle action; undefined = unknown. */
  isPressed(action: string): boolean | undefined;
  /** Every command on the bar (`kratos.preview.ribbonCommands`), unless Customize says otherwise. */
  full: boolean;
  /** The toolbar was hidden or shown. */
  onLayout(): void;
  /** User changed the state (tab / compact / hidden). */
  onChange(state: RibbonState): void;
}

export interface RibbonHandle {
  getState(): RibbonState;
  setState(s: Partial<RibbonState>): void;
  /** Re-read pressed states (call after any toggle changes). */
  refresh(): void;
}

function iconHtml(spec: string): string {
  const [kind, id] = spec.split(":");
  if (kind === "ic") return `<span class="toolbar-icon">${(TOOLBAR_ICONS as Record<string, string>)[id] ?? ""}</span>`;
  return id in UI_GLYPHS ? glyph(id as UiGlyphId) : "";
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function itemHtml(i: RibbonItem): string {
  return `<button type="button" class="ribbon-btn" data-ribbon-action="${esc(i.action)}"${i.toggle ? ' aria-pressed="false"' : ""} title="${esc(i.title)}" aria-label="${esc(i.title)}">${iconHtml(i.icon)}<span class="ribbon-btn-label">${esc(i.label)}</span></button>`;
}

export function setupRibbon(host: RibbonHost): RibbonHandle {
  const tabsEl = host.root.querySelector<HTMLElement>("#ribbon-tabs")!;
  const bodyEl = host.root.querySelector<HTMLElement>("#ribbon-body")!;
  const menusEl = host.root.querySelector<HTMLElement>("#ribbon-menus")!;
  let state: RibbonState = { ...DEFAULT_RIBBON_STATE };

  tabsEl.innerHTML =
    RIBBON_TABS.map(
      (tab) => `<button type="button" role="tab" class="ribbon-tab" data-ribbon-tab="${tab}" aria-selected="false">${t(RIBBON_TAB_LABELS[tab])}</button>`,
    ).join("") +
    `<span class="ribbon-tabs-spacer"></span>` +
    `<button type="button" class="ribbon-tool" data-ribbon-tool="compact" aria-pressed="false" title="${esc(t("Icons only"))}">${glyph("grid3")}</button>` +
    `<button type="button" class="ribbon-tool" data-ribbon-tool="hidden" aria-pressed="false" title="${esc(t("Show or hide the ribbon"))}">${glyph("chevronDown")}</button>`;

  /** The button's own tooltip where the toolbar or a menu has one: it is longer, and already translated. */
  const titleOf = (i: RibbonItem): string =>
    document.querySelector<HTMLElement>(`[data-action="${CSS.escape(i.action)}"]`)?.title || t(i.title);
  const display = (i: RibbonItem): RibbonItem => ({ ...i, label: t(i.label), title: titleOf(i) });

  const tools = ribbonTools<RibbonItem>(
    "mesh",
    RIBBON_TABS.map((tab) => ({
      name: tab,
      groups: RIBBON_GROUPS[tab].map((g) => ({ name: g.label, items: g.items.map(display) })),
    })),
    {
      id: (item) => item.action,
      run(item) {
        host.dispatch(item.action);
        refresh();
        requestAnimationFrame(refresh);
      },
      state: (item) => ({ disabled: false, ...(item.toggle ? { pressed: host.isPressed(item.action) === true } : {}) }),
      icon: (item, into) => { into.innerHTML = iconHtml(item.icon); },
      dropdown: (trigger, panel) => setupDropdown(trigger, panel),
      menus: menusEl,
      redraw: renderBody,
      text: t,
    },
  );
  tools.setDefaultFull(host.full);

  function renderBody(): void {
    bodyEl.textContent = "";
    for (const section of tools.arrange(state.tab)) {
      const group = document.createElement("div");
      group.className = "ribbon-group";
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", t(section.name));
      const items = document.createElement("div");
      items.className = "ribbon-group-items";
      items.innerHTML = section.bar.map(itemHtml).join("");
      group.append(items, section.title);
      bodyEl.append(group);
    }
    refresh();
  }

  /** Where each control the ribbon took over came from; empty while it is collapsed. */
  const moved: { el: HTMLElement; mark: Comment }[] = [];

  /** The open ribbon stands in for the floating toolbar and its two menus. */
  function replaceToolbar(on: boolean): void {
    if (on === moved.length > 0) return;
    closeAllDropdowns();
    document.body.classList.toggle("ribbon-replaces-toolbar", on);
    if (!on) {
      for (const { el, mark } of moved.splice(0)) mark.replaceWith(el);
      return;
    }
    for (const { tab, group, id } of RIBBON_ADOPTED) {
      const el = document.getElementById(id);
      if (!el) continue;
      const mark = document.createComment(id);
      el.before(mark);
      tools.adopt(tab, group, el);
      moved.push({ el, mark });
    }
  }

  function refresh(): void {
    bodyEl.querySelectorAll<HTMLElement>("button[data-ribbon-action]").forEach((b) => {
      if (!b.hasAttribute("aria-pressed")) return;
      const on = host.isPressed(b.dataset.ribbonAction!) === true;
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("active", on);
    });
    tools.refresh();
  }

  function applyState(): void {
    document.body.classList.toggle("ribbon-compact", state.compact);
    document.body.classList.toggle("ribbon-collapsed", state.hidden);
    tabsEl.querySelectorAll<HTMLElement>("button[data-ribbon-tab]").forEach((b) => {
      const on = b.dataset.ribbonTab === state.tab;
      b.setAttribute("aria-selected", String(on));
      b.classList.toggle("active", on);
    });
    tabsEl.querySelector('[data-ribbon-tool="compact"]')?.setAttribute("aria-pressed", String(state.compact));
    tabsEl.querySelector('[data-ribbon-tool="hidden"]')?.setAttribute("aria-pressed", String(!state.hidden));
    replaceToolbar(!state.hidden);
    renderBody();
    host.onLayout();
  }

  // What a list took over from the menus still runs by its `data-action`.
  menusEl.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".ribbon-adopted [data-action]");
    if (!b) return;
    tools.closeMenus();
    host.dispatch(b.dataset.action!);
  });

  tabsEl.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.ribbonTab) {
      state = { ...state, tab: sanitizeRibbonTab(b.dataset.ribbonTab), hidden: false };
    } else if (b.dataset.ribbonTool === "compact") state = { ...state, compact: !state.compact };
    else if (b.dataset.ribbonTool === "hidden") state = { ...state, hidden: !state.hidden };
    else return;
    applyState();
    host.onChange({ ...state });
  });

  bodyEl.addEventListener("click", (e) => {
    // The saved templates are read when their list opens, as the View menu does.
    if ((e.target as HTMLElement).closest('[data-section="view/Camera"]')) host.dispatch("viewTemplateList");
    const b = (e.target as HTMLElement).closest<HTMLElement>("button[data-ribbon-action]");
    if (!b) return;
    host.dispatch(b.dataset.ribbonAction!);
    // The action may toggle asynchronously; refresh now and on the next frame.
    refresh();
    requestAnimationFrame(refresh);
  });

  host.root.hidden = false;
  applyState();
  return {
    getState: () => ({ ...state }),
    setState(s) {
      state = { ...state, ...s, tab: sanitizeRibbonTab(s.tab ?? state.tab) };
      applyState();
    },
    refresh,
  };
}
