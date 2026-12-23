/** Shared by the two independent viewers; keep both copies identical.
 *
 * Search, pin and customize the real command groups, and draw each section's
 * list of extra commands. Only presentation is stored (order, hidden groups,
 * pins, short or full bar), never document data or handlers. */

export interface RibbonToolItem {
  label: string;
  title: string;
  /** Not on the short bar: listed behind the section's arrow until pinned. */
  more?: boolean;
  /** Heading inside that list. Also the group's old name where groups were merged. */
  section?: string;
}

export interface RibbonToolGroup<T> {
  name: string;
  items: T[];
  /** Names of the groups this one replaced, so an earlier choice to hide one still counts. */
  from?: readonly string[];
}

export interface RibbonToolTab<T> {
  name: string;
  groups: RibbonToolGroup<T>[];
}

export interface RibbonSplit<T> {
  /** Buttons on the bar. */
  bar: T[];
  /** Rows behind the section's arrow. A pinned command is in both, so it can be unpinned there. */
  more: T[];
}

/** Bumped when stored group names change meaning. */
const LAYOUT_VERSION = "2";

const groupKey = (tab: string, group: string) => tab + "/" + group;

/** What goes on the bar and what goes behind the arrow, for one section. */
export function splitItems<T extends RibbonToolItem>(
  items: readonly T[],
  id: (item: T) => string,
  pins: ReadonlySet<string>,
  full: boolean,
  hiddenPart: (item: T) => boolean = () => false,
): RibbonSplit<T> {
  const bar = items.filter(i => pins.has(id(i)) || (!hiddenPart(i) && (full || !i.more)));
  const shown = new Set(bar);
  return { bar, more: items.filter(i => !shown.has(i) || (!full && i.more) || hiddenPart(i)) };
}

/** Carries a stored order and hidden list over to merged groups. A merged group
 * is hidden only when everything it replaced was; otherwise the hidden part
 * stays off the bar but remains listed. */
export function migrateLayout<T>(
  tabs: readonly RibbonToolTab<T>[],
  order: readonly string[],
  hidden: readonly string[],
): { order: string[]; hidden: string[]; hiddenParts: string[] } {
  const groups = tabs.flatMap(t => t.groups.map(g => ({
    key: groupKey(t.name, g.name),
    from: (g.from ?? [g.name]).map(n => groupKey(t.name, n)),
  })));
  const was = new Set(hidden);
  const outHidden: string[] = [], parts: string[] = [];
  for (const g of groups) {
    const gone = g.from.filter(k => was.has(k));
    if (gone.length === g.from.length) outHidden.push(g.key);
    else parts.push(...gone);
  }
  const rank = (g: { from: string[] }) => {
    const at = g.from.map(k => order.indexOf(k)).filter(i => i >= 0);
    return at.length ? Math.min(...at) : Infinity;
  };
  const known = groups.filter(g => rank(g) !== Infinity).sort((a, b) => rank(a) - rank(b));
  return { order: known.map(g => g.key), hidden: outHidden, hiddenParts: parts };
}

export interface RibbonToolsHost<T> {
  id(item: T): string;
  run(item: T): void;
  state(item: T): { disabled: boolean; pressed?: boolean };
  /** Draws the item's icon into the row. */
  icon(item: T, into: HTMLElement): void;
  /** The viewer's own menu plumbing: one open at a time, Escape, arrow keys. */
  dropdown(trigger: HTMLElement, panel: HTMLElement): { open(): void; close(): void; isOpen(): boolean } | null;
  /** Element the section lists are added to. */
  menus: HTMLElement;
  redraw(): void;
  /**
   * Translates this module's own words and the section names. Items arrive with
   * display text already. A viewer that translates its whole page leaves it out.
   */
  text?(english: string): string;
}

export interface RibbonSection<T> {
  name: string;
  bar: T[];
  more: T[];
  /** The section's name, with an arrow when it has a list. Reused between redraws. */
  title: HTMLElement;
  /** Opens the list under another element, for a section that did not fit on the bar. */
  openFrom: ((anchor: HTMLElement) => void) | null;
}

export interface RibbonTools<T> {
  /** The visible sections of a tab, in the user's order. */
  arrange(tab: string): RibbonSection<T>[];
  /** Re-reads the state of every row in the open lists. */
  refresh(): void;
  /** The setting's value; the choice made in Customize wins over it. */
  setDefaultFull(full: boolean): void;
  /** Shows an existing control (saved views, markup colours, …) at the end of a section's list. */
  adopt(tab: string, group: string, el: HTMLElement): void;
  closeMenus(): void;
}

const SVG = "http://www.w3.org/2000/svg";
const PIN = "M8 3H16L15 10L19 15H5L9 10Z M12 15V22";
const ARROW = "M6 9L12 15L18 9";

function drawing(path: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const line = document.createElementNS(SVG, "path");
  line.setAttribute("d", path);
  svg.append(line);
  return svg;
}

export function ribbonTools<T extends RibbonToolItem>(
  viewer: string,
  tabs: RibbonToolTab<T>[],
  host: RibbonToolsHost<T>,
): RibbonTools<T> {
  const tr = (english: string): string => host.text?.(english) ?? english;
  const key = "viewer.ribbon." + viewer;
  function readText(name: string): string | null {
    try { return localStorage.getItem(key + name); } catch { return null; } // Storage is optional in extension webviews.
  }
  function readList(name: string): string[] {
    try {
      const value = JSON.parse(readText(name) || "[]");
      if (Array.isArray(value)) return value.filter(v => typeof v === "string");
    } catch { /* Damaged value: start clean. */ }
    return [];
  }
  const original = tabs.flatMap(tab => tab.groups.map(group => groupKey(tab.name, group.name)));
  const current = readText(".version") === LAYOUT_VERSION;
  const stored = current
    ? { order: readList(".order"), hidden: readList(".hidden"), hiddenParts: readList(".hiddenParts") }
    : migrateLayout(tabs, readList(".order"), readList(".hidden"));
  // The key keeps its first name: earlier favorites are today's pins.
  const pins = new Set(readList(".favorites"));
  const hidden = new Set(stored.hidden);
  const hiddenParts = new Set(stored.hiddenParts);
  const order = Array.from(new Set([...stored.order.filter(k => original.includes(k)), ...original]));
  const choice = readText(".full");
  let chosenFull: boolean | null = choice === "1" ? true : choice === "0" ? false : null;
  let defaultFull = false;
  const isFull = () => chosenFull ?? defaultFull;
  function save() {
    try {
      localStorage.setItem(key + ".version", LAYOUT_VERSION);
      localStorage.setItem(key + ".favorites", JSON.stringify([...pins]));
      localStorage.setItem(key + ".hidden", JSON.stringify([...hidden]));
      localStorage.setItem(key + ".hiddenParts", JSON.stringify([...hiddenParts]));
      localStorage.setItem(key + ".order", JSON.stringify(order));
      if (chosenFull === null) localStorage.removeItem(key + ".full");
      else localStorage.setItem(key + ".full", chosenFull ? "1" : "0");
    } catch { /* Changes still apply for this session. */ }
  }
  function pinButton(item: T, after: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ribbon-pin";
    const paint = () => {
      const on = pins.has(host.id(item));
      b.setAttribute("aria-pressed", String(on));
      // The caller adds the command's own label with `namePin`, so both parts can be translated.
      b.title = on ? tr("Unpin from the bar") : tr("Pin to the bar");
      b.setAttribute("aria-label", b.title);
    };
    b.append(drawing(PIN));
    b.addEventListener("click", e => {
      e.stopPropagation();
      if (!pins.delete(host.id(item))) pins.add(host.id(item));
      save();
      paint();
      after();
    });
    paint();
    return b;
  }

  /** Announces a pin with its command: "Pin to the bar, Loft". */
  function namePin(pin: HTMLElement, label: HTMLElement): HTMLElement {
    label.id = `ribbon-pin-${++pinNames}`;
    pin.id = label.id + "-pin";
    pin.setAttribute("aria-labelledby", `${pin.id} ${label.id}`);
    return pin;
  }
  let pinNames = 0;

  // ── Section lists ──

  interface Menu {
    title: HTMLButtonElement;
    panel: HTMLElement;
    rows: HTMLElement;
    adopted: HTMLElement;
    items: { item: T; button: HTMLButtonElement }[];
    handle: { open(): void; close(): void; isOpen(): boolean } | null;
    anchor: HTMLElement;
  }
  const menus = new Map<string, Menu>();

  function place(menu: Menu): void {
    const r = menu.anchor.getBoundingClientRect();
    const width = menu.panel.offsetWidth;
    const top = Math.round(r.bottom + 4);
    menu.panel.style.top = top + "px";
    menu.panel.style.left = Math.round(Math.max(4, Math.min(r.left, window.innerWidth - width - 4))) + "px";
    menu.panel.style.maxHeight = Math.max(120, window.innerHeight - top - 8) + "px";
  }

  function menuFor(tab: string, name: string): Menu {
    const k = groupKey(tab, name);
    const known = menus.get(k);
    if (known) return known;
    const title = document.createElement("button");
    title.type = "button";
    title.className = "ribbon-group-title ribbon-section";
    title.setAttribute("aria-haspopup", "true");
    title.setAttribute("aria-expanded", "false");
    title.dataset.section = k;
    const text = document.createElement("span");
    text.textContent = tr(name);
    title.append(text, drawing(ARROW));
    const panel = document.createElement("div");
    panel.className = "ribbon-section-menu hidden";
    panel.setAttribute("role", "menu");
    panel.setAttribute("aria-label", tr(name));
    panel.dataset.section = k;
    const rows = document.createElement("div");
    const adopted = document.createElement("div");
    adopted.className = "ribbon-adopted";
    panel.append(rows, adopted);
    host.menus.append(panel);
    const menu: Menu = { title, panel, rows, adopted, items: [], handle: null, anchor: title };
    // Runs before the menu plumbing's own listener, which toggles the panel.
    title.addEventListener("click", () => { menu.anchor = title; });
    menu.handle = host.dropdown(title, panel);
    title.addEventListener("click", () => {
      if (menu.handle?.isOpen()) { refresh(); place(menu); }
    });
    menus.set(k, menu);
    return menu;
  }

  function fill(menu: Menu, name: string, more: readonly T[]): void {
    menu.title.title = tr("More commands in this section");
    const headed = new Set(more.map(i => i.section ?? "")).size > 1;
    menu.items = [];
    menu.rows.replaceChildren();
    let last: string | undefined;
    for (const item of more) {
      if (headed && item.section !== last) {
        last = item.section;
        const head = document.createElement("div");
        head.className = "ribbon-section-head";
        head.textContent = tr(last ?? name);
        menu.rows.append(head);
      }
      const row = document.createElement("div");
      row.className = "ribbon-section-row";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ribbon-section-item";
      button.setAttribute("role", "menuitem");
      button.dataset.item = host.id(item);
      button.title = item.title;
      const ic = document.createElement("span");
      ic.className = "ribbon-icon";
      ic.setAttribute("aria-hidden", "true");
      host.icon(item, ic);
      const label = document.createElement("span");
      label.className = "ribbon-section-label";
      label.textContent = item.label;
      button.append(ic, label);
      button.addEventListener("click", () => {
        menu.handle?.close();
        host.run(item);
      });
      row.append(button);
      row.append(namePin(pinButton(item, () => redrawKeeping(menu)), label));
      menu.rows.append(row);
      menu.items.push({ item, button });
    }
  }

  /** Pinning redraws the bar; keep the list open and the focus where it was. */
  function redrawKeeping(menu: Menu): void {
    const pinned = document.activeElement?.closest(".ribbon-section-row")?.querySelector<HTMLElement>("[data-item]")?.dataset.item;
    host.redraw();
    menu.handle?.open();
    refresh();
    // A bar button added before the title moves it.
    place(menu);
    for (const { item, button } of menu.items) {
      if (host.id(item) === pinned) button.parentElement?.querySelector<HTMLElement>(".ribbon-pin")?.focus();
    }
  }

  function refresh(): void {
    for (const menu of menus.values()) {
      if (!menu.handle?.isOpen()) continue;
      for (const { item, button } of menu.items) {
        const s = host.state(item);
        button.disabled = s.disabled;
        button.classList.toggle("active", s.pressed === true);
        if (s.pressed === undefined) button.removeAttribute("aria-current");
        else button.setAttribute("aria-current", String(s.pressed));
      }
    }
  }

  function closeMenus(): void {
    for (const menu of menus.values()) menu.handle?.close();
  }

  // ── Search and customize ──

  function show() {
    const dialog = document.createElement("dialog");
    dialog.className = "ribbon-settings";
    dialog.setAttribute("aria-label", tr("Find commands and customize ribbon"));
    const header = document.createElement("div");
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = tr("Find a command…");
    search.setAttribute("aria-label", tr("Find a command"));
    const list = document.createElement("div");
    list.className = "ribbon-results";
    // Let the dialog handle keyboard input, including Escape.
    dialog.addEventListener("keydown", e => e.stopPropagation());
    const addButton = (row: HTMLElement, label: string, title: string, action: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.onclick = action;
      row.append(b);
      return b;
    };
    header.append(search);
    let groups = false;
    const mode = addButton(header, tr("Customize"), tr("Toggle ribbon customization"), () => {
      groups = !groups;
      search.placeholder = groups ? tr("Find a group…") : tr("Find a command…");
      mode.textContent = groups ? tr("Commands") : tr("Customize");
      search.value = "";
      render();
      search.focus();
    });
    addButton(header, "×", tr("Close"), () => dialog.close());
    dialog.append(header, list);
    function renderBarChoice() {
      const row = document.createElement("div");
      row.className = "ribbon-bar-choice";
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", tr("Commands on the bar"));
      const choose = (full: boolean) => () => {
        chosenFull = full === defaultFull ? null : full;
        save(); host.redraw(); render();
      };
      addButton(row, tr("Essential"), tr("Everyday commands on the bar, the rest behind each section's arrow"), choose(false))
        .setAttribute("aria-pressed", String(!isFull()));
      addButton(row, tr("Full"), tr("Every command on the bar"), choose(true)).setAttribute("aria-pressed", String(isFull()));
      list.append(row);
    }
    function render() {
      list.replaceChildren();
      const query = search.value.trim().toLowerCase();
      if (groups && !query) renderBarChoice();
      for (const tab of tabs) {
        const keys = order.filter(k => k.startsWith(tab.name + "/"));
        for (const [pos, k] of keys.entries()) {
          const group = tab.groups.find(g => groupKey(tab.name,g.name) === k)!;
          if (groups) {
            if (!k.toLowerCase().includes(query)) continue;
            const row = document.createElement("div");
            list.append(row);
            const toggle = addButton(row, (hidden.has(k) ? "○ " : "✓ ") + k, tr("Show or hide") + " " + k, () => {
              if (hidden.has(k)) {
                hidden.delete(k);
                // Showing a section again shows all of it.
                for (const n of group.from ?? []) hiddenParts.delete(groupKey(tab.name, n));
              } else hidden.add(k);
              save(); host.redraw(); render();
            });
            toggle.setAttribute("aria-pressed", String(!hidden.has(k)));
            for (const step of [-1, 1]) {
              const next = keys[pos + step];
              const move = addButton(row, step < 0 ? "↑" : "↓", (step < 0 ? tr("Move up") : tr("Move down")) + " " + k, () => {
                const a = order.indexOf(k), b = order.indexOf(next);
                [order[a],order[b]] = [next,k];
                save(); host.redraw(); render();
              });
              move.disabled = !next;
            }
            continue;
          }
          for (const item of group.items) {
            if (!(k + " " + (item.section ?? "") + " " + item.label + " " + item.title).toLowerCase().includes(query)) continue;
            const row = document.createElement("div");
            row.style.order = pins.has(host.id(item)) ? "-1" : "0";
            const command = addButton(row, item.label, item.title, () => { dialog.close(); host.run(item); });
            command.disabled = host.state(item).disabled;
            const hint = document.createElement("small");
            hint.textContent = k;
            row.append(hint, namePin(pinButton(item, () => { host.redraw(); render(); }), command));
            list.append(row);
          }
        }
      }
      if (!list.childElementCount) list.textContent = tr("No matches");
    }
    search.oninput = render;
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    render();
    dialog.showModal();
    search.focus();
  }
  document.addEventListener("find-ribbon-command", show);

  return {
    arrange(tabName) {
      closeMenus();
      const tab = tabs.find(t => t.name === tabName);
      if (!tab) return [];
      const at = (g: RibbonToolGroup<T>) => order.indexOf(groupKey(tabName, g.name));
      return tab.groups.filter(g => !hidden.has(groupKey(tabName, g.name))).sort((a, b) => at(a) - at(b)).map(g => {
        const { bar, more } = splitItems(g.items, host.id, pins, isFull(),
          i => i.section !== undefined && hiddenParts.has(groupKey(tabName, i.section)));
        const menu = menuFor(tabName, g.name);
        fill(menu, g.name, more);
        if (more.length > 0 || menu.adopted.childElementCount > 0) {
          return { name: g.name, bar, more, title: menu.title, openFrom: anchor => {
            menu.anchor = anchor;
            menu.handle?.open();
            refresh();
            place(menu);
            menu.panel.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
          } };
        }
        const title = document.createElement("div");
        title.className = "ribbon-group-title";
        title.textContent = tr(g.name);
        return { name: g.name, bar, more, title, openFrom: null };
      });
    },
    refresh,
    setDefaultFull(full) {
      if (full === defaultFull) return;
      const before = isFull();
      defaultFull = full;
      if (isFull() !== before) host.redraw();
    },
    adopt(tab, group, el) {
      menuFor(tab, group).adopted.append(el);
    },
    closeMenus,
  };
}
