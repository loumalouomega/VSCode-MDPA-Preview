// Renders the ModelPart / SubModelPart outline as a tree of toggleable layers.
// Pure DOM, no framework. Each node with a `layerId` gets a visibility checkbox
// (the requested activate/deactivate of a layer) and a clickable label that
// frames that layer in the 3D view. SubModelPart rows additionally carry an
// export button (`exportPath`) that deploys a per-part format dropdown.

import { t } from "../src/parser/i18n/runtime";
import { SmpEntityKind, SMP_ENTITY_KINDS } from "../src/parser/subModelPartTree";
import { describePaneScope, isPartlyHidden, paneDraws } from "../src/parser/paneVisibility";

import { shapes, type OutlineKind } from "./outlineKinds";

export interface OutlineNode {
  kind?: OutlineKind;
  summary?: OutlineCounts;
  label: string;
  count?: number;
  /** Present when this row maps to a renderable layer/actor. */
  layerId?: string;
  visible?: boolean;
  /** RGB in 0..1 for the layer swatch. */
  color?: [number, number, number];
  /** Current opacity 0..1 (default 1) — prefills the opacity popover slider. */
  opacity?: number;
  /**
   * Split view only: the pane indices this layer is hidden in, and how many
   * panes there are. The checkbox stays the master switch; this is a filter on
   * top of it (see src/parser/paneVisibility.ts).
   */
  paneHidden?: number[];
  paneCount?: number;
  /** True for non-toggleable section headers (e.g. "Mesh", "SubModelParts"). */
  section?: boolean;
  /** SubModelPart path — when set, the row gets an "export this part" button. */
  exportPath?: string;
  /** Recursive entity counts — when set, the row gets an info dropdown button. */
  counts?: OutlineCounts;
  children?: OutlineNode[];
}

/** Recursive (subtree) entity counts shown in a SubModelPart's info dropdown. */
export interface OutlineCounts {
  nodes: number;
  conditions: number;
  elements: number;
  geometries: number;
  subModelParts: number;
  /** Subtree length/area/volume, already formatted (set once the measure is computed). */
  measureLabel?: string;
  measureText?: string;
}

export interface OutlineHandlers {
  onAnalyze?(path:string):void;
  onIsolate?(layerId: string): void;
  onToggle(layerId: string, visible: boolean): void;
  onFocus(layerId: string): void;
  /** Export the SubModelPart at `path` to `ext` (e.g. ".mdpa"). */
  onExport?(path: string, ext: string): void;
  /** Delete the SubModelPart at `path` (its X button in the tree). */
  onDelete?(path: string): void;
  /** Rename the SubModelPart at `path` to `newName` (its pen button). */
  onRename?(path: string, newName: string): void;
  /** Set the layer's opacity (0..1), live as the popover slider is dragged. */
  onOpacity?(layerId: string, opacity: number): void;
  /** Show or hide the layer in ONE pane (split view); the master checkbox is untouched. */
  onPaneVisible?(layerId: string, paneIndex: number, visible: boolean): void;
  /** Create an empty child SubModelPart under `parentPath` ("" = top level). */
  onCreateChild?(parentPath: string, name: string): void;
  /** Reparent the SubModelPart at `path` under `newParentPath` ("" = top level). */
  onMove?(path: string, newParentPath: string): void;
  /** Merge the part at `sourcePath` INTO the one at `targetPath`. */
  onMerge?(sourcePath: string, targetPath: string): void;
  onCombine?(operation: "union" | "intersection" | "difference", source: string, target: string): void;
  /** Add `ids` of `kind` to the SubModelPart at `path` (propagates to ancestors). */
  onAddEntities?(path: string, kind: SmpEntityKind, ids: number[]): void;
  /** Remove `ids` of `kind` from the SubModelPart at `path` (cascades to descendants). */
  onRemoveEntities?(path: string, kind: SmpEntityKind, ids: number[]): void;
}

/** Chrome for the per-part export/info/rename/delete/opacity buttons (inline SVG icons). */
export interface OutlineExportUI {
  icon: string;
  /** X icon for the per-part delete button. */
  deleteIcon?: string;
  /** Info icon for the per-part counts dropdown. */
  infoIcon?: string;
  /** Pen icon for the per-part rename button. */
  renameIcon?: string;
  /** Opacity icon for the per-layer opacity popover — any row with a layerId. */
  opacityIcon?: string;
  /** Icon for the per-layer "panes" popover, shown only when the layout has several panes. */
  paneIcon?: string;
  /** Tree icon for the per-part organize menu (new child / move / merge). */
  organizeIcon?: string;
  /**
   * Every SubModelPart path in the model, so the organize menu can offer move
   * and merge destinations without the outline having to walk the tree itself.
   */
  allPaths?: string[];
  /** `group` heads a labelled section in the dropdown (see EXPORT_MENU_GROUPS). */
  formats: { ext: string; label: string; group?: string }[];
}

/**
 * Parses a comma-separated list of ids and inclusive ranges ("1, 2, 5-10")
 * into a deduplicated, ascending array. Malformed tokens (not a positive
 * integer, not `a-b` with `a<=b`) are silently skipped rather than failing
 * the whole input — an empty result is the menu's client-side no-op signal.
 */
export function parseIdRangeList(text: string): number[] {
  const out = new Set<number>();
  for (const token of text.split(",")) {
    const t = token.trim();
    if (t.length === 0) continue;
    const range = t.match(/^(\d+)-(\d+)$/);
    if (range) {
      const lo = Number(range[1]);
      const hi = Number(range[2]);
      if (lo <= hi) for (let i = lo; i <= hi; i++) out.add(i);
      continue;
    }
    if (/^\d+$/.test(t)) out.add(Number(t));
  }
  return Array.from(out).sort((a, b) => a - b);
}

function rgbToCss(c: [number, number, number]): string {
  const to255 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${to255(c[0])}, ${to255(c[1])}, ${to255(c[2])})`;
}

/**
 * The layer whose label was last clicked (framed in the view). Purely a
 * highlight: it survives a re-render of the outline (the tree is rebuilt on
 * every model change) but is never sent anywhere.
 */
let selectedLayerId: string | undefined;

/** Moves the `.selected` highlight to `row` (a quiet lift plus a 2px left rail). */
function selectOutlineRow(row: HTMLElement, layerId: string): void {
  selectedLayerId = layerId;
  const root = row.closest("#outline") ?? document;
  root.querySelectorAll(".outline-row.selected").forEach((el) => el.classList.remove("selected"));
  row.classList.add("selected");
}

// At most one export dropdown is open at a time.
let activeMenu: { el: HTMLElement; anchor: HTMLElement; cleanup: () => void } | null =
  null;

function closeExportMenu(): void {
  if (!activeMenu) return;
  activeMenu.cleanup();
  activeMenu.el.remove();
  activeMenu = null;
}

function openExportMenu(
  anchor: HTMLElement,
  exportPath: string,
  ui: OutlineExportUI,
  handlers: OutlineHandlers
): void {
  const menu = document.createElement("div");
  menu.className = "outline-export-menu";
  menu.setAttribute("role", "menu");
  let group: string | undefined;
  for (const fmt of ui.formats) {
    const { ext, label } = fmt;
    // ~30 formats: head each section so the list stays scannable.
    if (fmt.group && fmt.group !== group) {
      group = fmt.group;
      const head = document.createElement("div");
      head.className = "outline-export-group";
      head.textContent = group;
      menu.appendChild(head);
    }
    const item = document.createElement("button");
    item.type = "button";
    item.className = "outline-export-item";
    item.textContent = `${label} (${ext})`;
    item.addEventListener("click", (e) => {
      e.stopPropagation();
      closeExportMenu();
      handlers.onExport?.(exportPath, ext);
    });
    menu.appendChild(item);
  }
  showMenu(anchor, menu);
}

/** Opens a read-only counts popup for a SubModelPart under `anchor`. */
function openInfoMenu(anchor: HTMLElement, counts: OutlineCounts): void {
  const menu = document.createElement("div");
  menu.className = "outline-export-menu outline-info-menu";
  menu.setAttribute("role", "menu");
  const rows: [string, string | number][] = [
    ["Nodes", counts.nodes],
    ["Conditions", counts.conditions],
    ["Elements", counts.elements],
    ["Geometries", counts.geometries],
    ["SubModelParts", counts.subModelParts],
  ];
  if (counts.measureLabel && counts.measureText) rows.push([counts.measureLabel, counts.measureText]);
  for (const [label, value] of rows) {
    const item = document.createElement("div");
    item.className = "outline-info-item";
    const name = document.createElement("span");
    name.className = "outline-info-name";
    name.textContent = label;
    const num = document.createElement("span");
    num.className = "outline-info-value";
    num.textContent = String(value);
    item.append(name, num);
    menu.appendChild(item);
  }
  showMenu(anchor, menu);
}

/** Opens a live opacity slider for a layer under `anchor`. */
function openOpacityMenu(
  anchor: HTMLElement,
  layerId: string,
  current: number,
  onOpacity: (layerId: string, opacity: number) => void
): void {
  const menu = document.createElement("div");
  menu.className = "outline-export-menu outline-opacity-menu";
  menu.setAttribute("role", "menu");
  const row = document.createElement("div");
  row.className = "outline-opacity-row";
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.value = String(Math.round(current * 100));
  const valEl = document.createElement("span");
  valEl.className = "outline-opacity-value";
  valEl.textContent = `${Math.round(current * 100)}%`;
  slider.addEventListener("input", () => {
    const v = Number(slider.value) / 100;
    valEl.textContent = `${Math.round(v * 100)}%`;
    onOpacity(layerId, v);
  });
  slider.addEventListener("click", (e) => e.stopPropagation());
  row.append(slider, valEl);
  menu.appendChild(row);
  showMenu(anchor, menu);
}

/** Compact "panes it IS drawn in" label for the at-rest badge, e.g. "1·3". */
function paneBadge(hidden: number[] | undefined, count: number): string {
  const shown: number[] = [];
  for (let i = 0; i < count; i++) if (paneDraws(hidden, i)) shown.push(i + 1);
  return shown.length === 0 ? "—" : shown.join("·");
}

/** Opens one checkbox per pane for a layer: where, in the split view, is it drawn? */
function openPaneMenu(
  anchor: HTMLElement,
  layerId: string,
  hidden: number[] | undefined,
  count: number,
  onPaneVisible: (layerId: string, paneIndex: number, visible: boolean) => void,
  onChanged: (hidden: number[] | undefined) => void
): void {
  const menu = document.createElement("div");
  menu.className = "outline-export-menu outline-pane-menu";
  menu.setAttribute("role", "menu");
  const head = document.createElement("div");
  head.className = "outline-export-group";
  head.textContent = t("Show in panes");
  menu.appendChild(head);
  let current = hidden;
  for (let i = 0; i < count; i++) {
    const row = document.createElement("label");
    row.className = "outline-pane-row";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = paneDraws(current, i);
    box.addEventListener("change", () => {
      onPaneVisible(layerId, i, box.checked);
      const next = new Set(current ?? []);
      if (box.checked) next.delete(i);
      else next.add(i);
      current = next.size > 0 ? [...next].sort((a, b) => a - b) : undefined;
      onChanged(current);
    });
    box.addEventListener("click", (e) => e.stopPropagation());
    row.append(box, document.createTextNode(` Pane ${i + 1}`));
    menu.appendChild(row);
  }
  showMenu(anchor, menu);
}

/**
 * Opens the per-part tree menu: create a child, move the part, merge it away.
 *
 * One dropdown rather than three more buttons on an already-crowded row — the
 * same reasoning that put ~30 export formats behind a single icon.
 */
function openOrganizeMenu(
  anchor: HTMLElement,
  path: string,
  ui: OutlineExportUI,
  handlers: OutlineHandlers
): void {
  const menu = document.createElement("div");
  menu.className = "outline-export-menu outline-organize-menu";
  menu.setAttribute("role", "menu");

  const group = (label: string): void => {
    const head = document.createElement("div");
    head.className = "outline-export-group";
    head.textContent = label;
    menu.appendChild(head);
  };
  const item = (label: string, onPick: () => void): void => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "outline-export-item";
    b.textContent = label;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      closeExportMenu();
      onPick();
    });
    menu.appendChild(b);
  };

  if (handlers.onCreateChild) {
    group("New child");
    const row = document.createElement("div");
    row.className = "outline-organize-row";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "outline-label-input";
    input.placeholder = t("name…");
    // The same no-native-prompts convention as the inline rename input.
    const commit = (): void => {
      const name = input.value.trim();
      if (!name) return;
      closeExportMenu();
      handlers.onCreateChild?.(path, name);
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") commit();
      else if (e.key === "Escape") closeExportMenu();
      e.stopPropagation();
    });
    input.addEventListener("click", (e) => e.stopPropagation());
    row.appendChild(input);
    menu.appendChild(row);
    setTimeout(() => input.focus(), 0);
  }

  // A part cannot move into (or merge with) itself or its own subtree — the
  // core refuses both, but offering them would just invite a warning toast.
  const others = (ui.allPaths ?? []).filter(
    (p) => p !== path && !p.startsWith(`${path}/`)
  );

  if (handlers.onMove) {
    group("Move under");
    // "" is the top level; only offered when the part is not already there.
    if (path.includes("/")) item("(top level)", () => handlers.onMove?.(path, ""));
    for (const dest of others) {
      if (dest === parentPathOf(path)) continue; // already there
      item(dest, () => handlers.onMove?.(path, dest));
    }
  }

  if (handlers.onCombine) for (const operation of ["union", "intersection", "difference"] as const) {
    group(`${operation} with (new part)`);
    for (const dest of others) item(dest, () => handlers.onCombine?.(operation,path,dest));
  }

  if (handlers.onMerge && others.length > 0) {
    group("Merge into");
    for (const dest of others) item(dest, () => handlers.onMerge?.(path, dest));
  }

  if (handlers.onAddEntities || handlers.onRemoveEntities) {
    group("Edit membership");
    const row = document.createElement("div");
    row.className = "outline-organize-row outline-membership-row";

    const kindSelect = document.createElement("select");
    kindSelect.className = "outline-membership-kind";
    for (const k of SMP_ENTITY_KINDS) {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = k;
      kindSelect.appendChild(opt);
    }
    kindSelect.addEventListener("click", (e) => e.stopPropagation());

    const idsInput = document.createElement("input");
    idsInput.type = "text";
    idsInput.className = "outline-label-input";
    idsInput.placeholder = t("ids, e.g. 1,2,5-10");
    idsInput.addEventListener("click", (e) => e.stopPropagation());
    idsInput.addEventListener("keydown", (e) => e.stopPropagation());

    const buttons = document.createElement("div");
    buttons.className = "outline-membership-buttons";
    const runWith = (handler?: (path: string, kind: SmpEntityKind, ids: number[]) => void): void => {
      const ids = parseIdRangeList(idsInput.value);
      if (ids.length === 0 || !handler) return; // empty/unparseable is a client-side no-op
      closeExportMenu();
      handler(path, kindSelect.value as SmpEntityKind, ids);
    };
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "outline-export-item outline-membership-btn";
    addBtn.textContent = t("Add");
    addBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      runWith(handlers.onAddEntities);
    });
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "outline-export-item outline-membership-btn";
    removeBtn.textContent = t("Remove");
    removeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      runWith(handlers.onRemoveEntities);
    });
    if (handlers.onAddEntities) buttons.appendChild(addBtn);
    if (handlers.onRemoveEntities) buttons.appendChild(removeBtn);

    row.append(kindSelect, idsInput, buttons);
    menu.appendChild(row);
  }

  showMenu(anchor, menu);
}

/** The path of `path`'s parent, or "" when it is top level. */
function parentPathOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

/** Positions `menu` under `anchor`, wires dismissal, and records it as active. */
function showMenu(anchor: HTMLElement, menu: HTMLElement): void {
  closeExportMenu();
  document.body.appendChild(menu);

  // Position under the button; nudge left if it would overflow the viewport.
  const rect = anchor.getBoundingClientRect();
  menu.style.position = "fixed";
  menu.style.top = `${rect.bottom + 2}px`;
  const width = menu.offsetWidth;
  const left = Math.min(rect.left, window.innerWidth - width - 8);
  menu.style.left = `${Math.max(8, left)}px`;

  const onDocClick = (e: MouseEvent): void => {
    if (!menu.contains(e.target as Node) && e.target !== anchor) closeExportMenu();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") closeExportMenu();
  };
  // Any scroll/resize invalidates the fixed position — just dismiss.
  const onScroll = (): void => closeExportMenu();
  // Defer so the click that opened the menu doesn't immediately close it.
  setTimeout(() => document.addEventListener("click", onDocClick), 0);
  document.addEventListener("keydown", onKey);
  window.addEventListener("resize", onScroll);
  window.addEventListener("scroll", onScroll, true);

  activeMenu = {
    el: menu,
    anchor,
    cleanup: () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("scroll", onScroll, true);
    },
  };
}

export function renderOutline(
  container: HTMLElement,
  roots: OutlineNode[],
  handlers: OutlineHandlers,
  exportUI?: OutlineExportUI
): void {
  closeExportMenu();
  container.textContent = "";
  for (const node of roots) {
    container.appendChild(buildNode(node, 0, handlers, exportUI));
  }
}

function buildNode(
  node: OutlineNode,
  depth: number,
  handlers: OutlineHandlers,
  exportUI?: OutlineExportUI
): HTMLElement {
  const wrapper = document.createElement("div");

  const row = document.createElement("div");
  row.className = node.section ? "outline-row outline-section" : "outline-row";
  // The base inset is the section body's own 8px gutter, so a depth-0 row's
  // checkbox lines up with the header's chevron column.
  row.style.paddingLeft = `${8 + depth * 14}px`;
  if (node.layerId && node.layerId === selectedLayerId) row.classList.add("selected");

  if (node.layerId) {
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = node.visible ?? true;
    checkbox.title = t("Show / hide layer");
    checkbox.setAttribute("aria-label", `${t("Show / hide layer")}: ${node.label}`);
    checkbox.addEventListener("change", () =>
      handlers.onToggle(node.layerId!, checkbox.checked)
    );
    row.appendChild(checkbox);

  }

  if (node.color || node.kind) {
    const isolate = node.kind && node.layerId && handlers.onIsolate;
    const swatch = document.createElement(isolate ? "button" : "span");
    swatch.className = "outline-swatch";
    if (node.layerId) swatch.dataset.layerId = node.layerId;
    if (node.kind) {
      swatch.classList.add("entity-shape");
      swatch.setAttribute("role", "img");
      swatch.setAttribute("aria-label", node.kind);
      const c = node.summary;
      swatch.title = c ? [node.exportPath || node.label, node.kind, c.nodes + " nodes",
        c.elements + " elements", c.conditions + " conditions", c.geometries + " geometries"].join(" · ") : node.kind;
      if (node.color) swatch.style.color = rgbToCss(node.color);
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      const path = document.createElementNS(svg.namespaceURI, "path");
      path.setAttribute("d", shapes[node.kind]);
      svg.append(path);
      if (isolate && swatch instanceof HTMLButtonElement) {
        swatch.type = "button";
        swatch.removeAttribute("role");
        swatch.title += " · Click to isolate. Click again to restore.";
        swatch.setAttribute("aria-label", "Isolate " + node.label + " (" + node.kind + ")");
        swatch.onclick = e => { e.stopPropagation(); isolate(node.layerId!); };
      }
      swatch.append(svg);
    } else if (node.color) swatch.style.background = rgbToCss(node.color);
    row.appendChild(swatch);
  }

  const label = document.createElement("span");
  label.className = "outline-label";
  label.textContent = node.label;
  if (node.layerId) {
    label.title = t("{label} — click to frame in view", { label: node.label });
    label.addEventListener("click", () => {
      selectOutlineRow(row, node.layerId!);
      handlers.onFocus(node.layerId!);
    });
  }
  row.appendChild(label);

  if (node.count !== undefined) {
    const count = document.createElement("span");
    count.className = "outline-count ui-num";
    count.textContent = String(node.count);
    row.appendChild(count);
  }

  // Row actions live in one wrapper that is revealed on hover / keyboard focus,
  // so six buttons never cost the label its width at rest (see `.outline-actions`
  // in style.css). It is clipped, not display:none, while hidden, which is what
  // keeps every action reachable from the keyboard.
  const actions = document.createElement("span");
  actions.className = "outline-actions";

  if (node.layerId && exportUI?.opacityIcon && handlers.onOpacity) {
    const layerId = node.layerId;
    const onOpacity = handlers.onOpacity;
    const op = document.createElement("button");
    op.type = "button";
    op.className = "outline-opacity-btn";
    op.title = t("Layer opacity…");
    op.setAttribute("aria-haspopup", "true");
    op.innerHTML = `<span class="toolbar-icon">${exportUI.opacityIcon}</span>`;
    op.addEventListener("click", (e) => {
      e.stopPropagation();
      const wasThis = activeMenu?.anchor === op;
      closeExportMenu();
      if (!wasThis) openOpacityMenu(op, layerId, node.opacity ?? 1, onOpacity);
    });
    actions.appendChild(op);
  }

  if (node.layerId && exportUI?.paneIcon && handlers.onPaneVisible && (node.paneCount ?? 1) > 1) {
    const layerId = node.layerId;
    const count = node.paneCount!;
    const onPaneVisible = handlers.onPaneVisible;
    const pb = document.createElement("button");
    pb.type = "button";
    pb.className = "outline-pane-btn";
    pb.setAttribute("aria-haspopup", "true");
    pb.innerHTML = `<span class="toolbar-icon">${exportUI.paneIcon}</span>`;
    const refresh = (hidden: number[] | undefined): void => {
      const partly = isPartlyHidden(hidden, count);
      pb.title = `${describePaneScope(hidden, count)} — choose panes…`;
      pb.setAttribute("aria-label", `Panes for ${node.label}: ${describePaneScope(hidden, count)}`);
      pb.classList.toggle("scoped", partly);
      const badge = row.querySelector<HTMLElement>(".outline-pane-scope");
      if (badge) {
        badge.hidden = !partly;
        badge.textContent = paneBadge(hidden, count);
        badge.title = describePaneScope(hidden, count);
      }
    };
    pb.addEventListener("click", (e) => {
      e.stopPropagation();
      const wasThis = activeMenu?.anchor === pb;
      closeExportMenu();
      if (!wasThis) openPaneMenu(pb, layerId, node.paneHidden, count, onPaneVisible, (h) => { node.paneHidden = h; refresh(h); });
    });
    // A scoped layer says so at rest, because the buttons above are revealed on hover only.
    const badge = document.createElement("span");
    badge.className = "outline-pane-scope";
    badge.setAttribute("aria-hidden", "true");
    row.appendChild(badge);
    actions.appendChild(pb);
    refresh(node.paneHidden);
  }

  if(node.exportPath&&handlers.onAnalyze){const btn=document.createElement("button");btn.type="button";btn.className="outline-export-btn";btn.textContent="∿";btn.title=t("Analyze / plot this SubModelPart");btn.setAttribute("aria-label",`Analyze ${node.exportPath}`);btn.addEventListener("click",e=>{e.stopPropagation();handlers.onAnalyze?.(node.exportPath!);});actions.appendChild(btn);}
  if (node.exportPath && exportUI && handlers.onExport) {
    const path = node.exportPath;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "outline-export-btn";
    btn.title = t("Export this SubModelPart…");
    btn.setAttribute("aria-haspopup", "true");
    btn.innerHTML = `<span class="toolbar-icon">${exportUI.icon}</span>`;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      // Clicking the button whose menu is open toggles it shut; otherwise
      // (re)open for this button.
      const wasThis = activeMenu?.anchor === btn;
      closeExportMenu();
      if (!wasThis) openExportMenu(btn, path, exportUI, handlers);
    });
    actions.appendChild(btn);
  }

  if (node.exportPath && exportUI?.renameIcon && handlers.onRename) {
    const path = node.exportPath;
    const onRename = handlers.onRename;
    // In the flat view the label is the full path; rename edits the part's own name.
    const leafName = path.split("/").pop() || node.label;

    // Turns the label into an inline text field; Enter commits, Escape cancels.
    const beginRename = (): void => {
      if (row.querySelector(".outline-label-input")) return;
      const input = document.createElement("input");
      input.type = "text";
      input.className = "outline-label-input";
      input.value = leafName;
      label.style.display = "none";
      row.insertBefore(input, label);
      input.focus();
      input.select();

      let done = false;
      const finish = (commit: boolean): void => {
        if (done) return;
        done = true;
        const val = input.value.trim();
        input.remove();
        label.style.display = "";
        if (commit && val && val !== leafName) onRename(path, val);
      };
      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          finish(true);
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          finish(false);
        }
      });
      input.addEventListener("blur", () => finish(true));
      input.addEventListener("click", (ev) => ev.stopPropagation());
    };

    const pen = document.createElement("button");
    pen.type = "button";
    pen.className = "outline-rename-btn";
    pen.title = t("Rename this SubModelPart");
    pen.innerHTML = `<span class="toolbar-icon">${exportUI.renameIcon}</span>`;
    pen.addEventListener("click", (e) => {
      e.stopPropagation();
      closeExportMenu();
      beginRename();
    });
    actions.appendChild(pen);
  }

  if (node.counts && exportUI?.infoIcon) {
    const counts = node.counts;
    const info = document.createElement("button");
    info.type = "button";
    info.className = "outline-info-btn";
    info.title = t("SubModelPart counts…");
    info.setAttribute("aria-haspopup", "true");
    info.innerHTML = `<span class="toolbar-icon">${exportUI.infoIcon}</span>`;
    info.addEventListener("click", (e) => {
      e.stopPropagation();
      const wasThis = activeMenu?.anchor === info;
      closeExportMenu();
      if (!wasThis) openInfoMenu(info, counts);
    });
    actions.appendChild(info);
  }

  if (
    node.exportPath &&
    exportUI?.organizeIcon &&
    (handlers.onCreateChild || handlers.onMove || handlers.onMerge)
  ) {
    const path = node.exportPath;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "outline-organize-btn";
    btn.title = t("Create a child, move or merge this SubModelPart");
    btn.innerHTML = `<span class="toolbar-icon">${exportUI.organizeIcon}</span>`;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const wasThis = activeMenu?.anchor === btn;
      closeExportMenu();
      if (!wasThis) openOrganizeMenu(btn, path, exportUI, handlers);
    });
    actions.appendChild(btn);
  }

  if (node.exportPath && exportUI?.deleteIcon && handlers.onDelete) {
    const path = node.exportPath;
    const del = document.createElement("button");
    del.type = "button";
    del.className = "outline-delete-btn";
    del.title = t("Delete this SubModelPart");
    del.innerHTML = `<span class="toolbar-icon">${exportUI.deleteIcon}</span>`;
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      closeExportMenu();
      handlers.onDelete?.(path);
    });
    actions.appendChild(del);
  }

  if (actions.childElementCount > 0) row.appendChild(actions);

  wrapper.appendChild(row);

  if (node.children) {
    for (const child of node.children) {
      wrapper.appendChild(buildNode(child, depth + 1, handlers, exportUI));
    }
  }

  return wrapper;
}
