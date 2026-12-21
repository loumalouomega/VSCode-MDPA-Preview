/** Shared by the two independent webviews. Keep the original panel nodes mounted
 * so selection, in-progress forms and all existing command handlers survive. */
export function setupPanelNavigation(side: HTMLElement, resize: (width: number) => void): void {
  const cad = side.id === "side";
  const sections = Array.from(side.querySelectorAll<HTMLElement>(":scope > .side-section, :scope > .browser-section, :scope > .sb-section"));
  const key = (el: HTMLElement) => el.dataset.section || el.id;
  const title = (el: HTMLElement) => el.querySelector(".panel-title")?.firstChild?.textContent?.trim() || key(el);
  const available = (el: HTMLElement) => !el.hidden && el.style.display !== "none" &&
    (el.id !== "tree-panel" || el.classList.contains("visible"));
  const store = "viewer.panels." + side.id;
  function read(name: string) {
    try { return localStorage.getItem(store + name); } catch { return null; }
  }
  function save(name: string, value: string) {
    try { localStorage.setItem(store + name, value); } catch { /* sandboxed webview */ }
  }

  let enabled = (read(".mode") ?? (/^kkss:$/.test(location.protocol) ? "tabs" : "stack")) === "tabs";
  let current = read(".active") || (cad ? "tree-panel" : "layers");
  let pinned = read(".pin");
  // Oldest first. Keep DOM order stable so forms and keyboard focus survive.
  let opened = [current];
  let focused = false;
  const rail = document.createElement("nav");
  rail.className = "panel-rail";
  rail.setAttribute("aria-label", "Panels");
  const tools = document.createElement("div");
  tools.className = "panel-tools";
  side.prepend(rail, tools);
  function button(parent: HTMLElement, name: string, path: string, run: () => void) {
    const b = document.createElement("button");
    b.type = "button";
    b.title = name;
    b.setAttribute("aria-label", name);
    if (path) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const line = document.createElementNS(svg.namespaceURI, "path");
      svg.setAttribute("viewBox", "0 0 24 24");
      line.setAttribute("d", path);
      svg.append(line);
      b.append(svg);
    }
    b.addEventListener("click", run);
    parent.append(b);
    return b;
  }
  function toggle() {
    focused = false;
    enabled = !enabled;
    save(".mode", enabled ? "tabs" : "stack");
    refresh();
    if (enabled) fit();
    else resize(side.offsetWidth);
    window.dispatchEvent(new Event("resize"));
  }
  const layout = "M3 4H21V20H3Z M9 4V20 M5 8H7 M5 12H7";
  const start = button(side, "Use panel tabs", layout, toggle);
  start.className = "panel-start";
  const label = document.createElement("span");
  label.className = "panel-start-label";
  label.textContent = "Use panel tabs";
  start.append(label);
  // Both webviews have a #menubar; keep the toggle there so the sidebar keeps its height.
  const menubar = document.getElementById("menubar");
  if (menubar) {
    start.classList.add("tb-menu");
    const chip = document.getElementById("doc-chip");
    menubar.insertBefore(start, chip?.parentElement === menubar ? chip : null);
  } else side.prepend(start);
  const picker = document.createElement("select");
  picker.setAttribute("aria-label", "Go to panel");
  picker.onchange = () => openPanel(picker.value);
  tools.append(picker);
  const pin = button(tools, "Pin this panel while switching", "M8 3H16L15 10L19 15H5L9 10Z M12 15V22", () => {
    current = picker.value;
    if (!opened.includes(current)) opened.push(current);
    pinned = pinned === current ? "" : current;
    save(".pin", pinned);
    refresh();
  });
  button(tools, "Fit sidebar width", "M3 4V20 M21 4V20 M6 12H18 M10 8L6 12L10 16 M14 8L18 12L14 16", fit);
  button(tools, "Stack panels", layout, toggle);
  const tabs = sections.map(el => {
    const id = key(el);
    const more = el.id === "advanced-group";
    const tab = button(rail, title(el), more ? "M4 12h2 M11 12h2 M18 12h2" : "", () => openPanel(id, true));
    tab.dataset.panel = id;
    const icon = el.querySelector(".panel-icon svg");
    if (more) tab.className = "panel-more";
    else if (icon) tab.append(icon.cloneNode(true));
    else tab.textContent = title(el)[0];
    const option = new Option(title(el), id);
    picker.add(option);
    return {el, id, tab, option};
  });
  if (cad || document.body.dataset.ribbon === "1") {
    button(rail, "Find commands and customize ribbon", "M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0 M15 15L22 22", () => {
      document.dispatchEvent(new Event("find-ribbon-command"));
    });
  }
  const focus = button(rail, "Toggle focus mode", "M9 4H4V9 M15 4H20V9 M20 15V20H15 M9 20H4V15", () => {
    focused = !focused;
    refresh();
    window.dispatchEvent(new Event("resize"));
  });
  focus.className = "panel-focus";

  // The CAD tree can arrive after the initial render. Don't add a temporary
  // fallback section to the user's selection while the tree is loading.
  function visibleIds() {
    return opened.filter(k => sections.some(el => key(el) === k && available(el)));
  }
  function refresh() {
    const visible = visibleIds();
    const id = visible[visible.length - 1] ?? tabs.find(t => available(t.el))?.id;
    if (!id) return;
    side.classList.toggle("panel-tabs", enabled);
    side.classList.toggle("panel-compact", enabled && focused);
    side.classList.toggle("panel-multiple", enabled && visible.length > 1);
    start.hidden = enabled;
    for (const {el, tab, option} of tabs) {
      const selected = key(el) === id || visible.includes(key(el));
      tab.hidden = option.hidden = !available(el);
      tab.setAttribute("aria-pressed", String(selected));
      tab.classList.toggle("pinned", key(el) === pinned);
      el.classList.toggle("panel-away", enabled && (focused || !selected));
    }
    picker.value = id;
    pin.setAttribute("aria-pressed", String(id === pinned));
    focus.setAttribute("aria-pressed", String(focused));
  }
  // Multiple panels have their natural heights. A lone panel fills the column
  // and owns its scrollbar, even when its contents exceed the entire viewport.
  function trim() {
    if (!enabled || focused || !side.clientHeight) return;
    const visible = visibleIds();
    while (visible.length > 1 && side.scrollHeight > side.clientHeight) {
      const oldest = visible.shift();
      opened = opened.filter(k => k !== oldest);
      refresh();
      if (read(".fit") !== "manual") fit();
    }
  }
  let pending = false;
  function scheduleTrim() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      trim();
    });
  }
  function openPanel(id: string, togglePressed = false) {
    const el = sections.find(s => key(s) === id && available(s));
    if (!el || !enabled) return;
    const wasFocused = focused;
    focused = false;
    opened = visibleIds();
    const closing = togglePressed && !wasFocused && opened.length > 1 &&
      opened.includes(id) && id !== pinned && !el.classList.contains("collapsed");
    opened = opened.filter(k => k !== id);
    if (!closing) {
      // A pinned panel is requested alongside each new choice. It too yields
      // when the pair cannot fit, keeping the latest explicit choice visible.
      if (pinned && pinned !== id) {
        opened = opened.filter(k => k !== pinned);
        opened.push(pinned);
      }
      opened.push(id);
    }
    current = opened[opened.length - 1];
    save(".active", current);
    refresh();
    if (wasFocused) window.dispatchEvent(new Event("resize"));
    if (!closing && el.classList.contains("collapsed")) el.querySelector<HTMLElement>(".panel-header .panel-chevron")?.click();
    if (read(".fit") !== "manual") fit();
    trim();
  }
  function fit() {
    if (!enabled || focused || side.clientWidth === 0) return;
    save(".fit", "auto");
    let width = 316;
    const ctx = document.createElement("canvas").getContext("2d");
    const labels = side.querySelectorAll<HTMLElement>(".outline-label, .tree-label, .part-name");
    labels.forEach(label => {
      if (!label.offsetWidth) return;
      if (!ctx) return;
      ctx.font = getComputedStyle(label).font;
      width = Math.max(width, Math.ceil(ctx.measureText(label.textContent || "").width) + 156);
    });
    resize(Math.max(272, Math.min(width, Math.floor(window.innerWidth * 0.46))));
  }
  const sash = document.getElementById(cad ? "sidebar-resize" : "sidebar-resizer");
  sash?.addEventListener("dblclick", fit);
  sash?.addEventListener("pointerdown", () => save(".fit", "manual"));
  sash?.addEventListener("keydown", event => {
    if (["Home", "End", "ArrowLeft", "ArrowRight"].includes(event.key)) save(".fit", "manual");
  });
  side.addEventListener("show-panel", event => {
    const el = sections.find(s => s.contains(event.target as Node));
    if (el) openPanel(key(el));
  });
  // Commands may activate a button in a currently inactive panel.
  side.addEventListener("click", event => {
    const el = sections.find(s => s.classList.contains("panel-away") && s.contains(event.target as Node));
    if (el && !(event.target as Element).closest(".panel-chevron")) openPanel(key(el));
  }, true);
  if (!cad && sash) {
    const rememberWidth = () => save(".width", String(side.offsetWidth));
    sash.addEventListener("pointerup", rememberWidth);
    sash.addEventListener("keydown", rememberWidth);
    if (read(".fit") === "manual" && Number(read(".width"))) resize(Number(read(".width")));
  }
  const sizing = new ResizeObserver(scheduleTrim);
  sizing.observe(side);
  sizing.observe(tools);
  sections.forEach(el => sizing.observe(el));
  const observer = new MutationObserver(refresh);
  sections.forEach(el => observer.observe(el, { attributes: true, attributeFilter: el.id === "tree-panel" ? ["hidden","class"] : ["hidden"] }));
  const items = side.querySelector(cad ? "#tree-body" : "#outline");
  if (items) new MutationObserver(() => {
    if (read(".fit") !== "manual") requestAnimationFrame(fit);
  }).observe(items, {childList:true});
  // Scrollbars are hidden, so fade the clipped edge: a cue that more content lies beyond.
  let fadeQueued = false;
  function updateFades() {
    fadeQueued = false;
    side.querySelectorAll<HTMLElement>("*").forEach(el => {
      if (el.scrollHeight <= el.clientHeight + 1 || el.clientHeight === 0) {
        if (el.dataset.fade) delete el.dataset.fade;
        return;
      }
      const oy = getComputedStyle(el).overflowY;
      if (oy !== "auto" && oy !== "scroll") return;
      const above = el.scrollTop > 1, below = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      const state = above && below ? "both" : above ? "top" : below ? "bottom" : "";
      if (state) el.dataset.fade = state; else delete el.dataset.fade;
    });
  }
  const queueFades = () => { if (!fadeQueued) { fadeQueued = true; requestAnimationFrame(updateFades); } };
  side.addEventListener("scroll", queueFades, true);
  new ResizeObserver(queueFades).observe(side);
  new MutationObserver(queueFades).observe(side, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "style"] });
  queueFades();
  if (pinned && pinned !== current) opened.unshift(pinned);
  refresh();
  if (read(".fit") !== "manual") requestAnimationFrame(fit);
}
