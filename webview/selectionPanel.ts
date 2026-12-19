// Floating panel for the Selection toolbar mode: named selection SETS over
// Entities/Conditions/Geometries (independent id spaces), seeded either by
// explicit picks (Ctrl+click in the viewport, box select) or by a predicate
// that re-resolves against every model change — which is how a selection
// "survives applicable edits through correspondence" (src/parser/selectionCore.ts).
// Also: Isolate/Hide/Restore, and the two selection-driven routes — a new
// SubModelPart (an ordinary, undoable applyOp) and an export. Pure DOM,
// mirrors inspectPanel.ts.

import { t } from "../src/parser/i18n/runtime";
import { glyph } from "../src/uiGlyphs";
import { fmt } from "./panelWidgets";
import { SelectionSet, describeSeed } from "../src/parser/selectionCore";
import { buildExprCompletions } from "../src/parser/formulaComplete";
import type { FieldData } from "../src/parser/types";
import { attachExprCompletion } from "./formulaComplete";

export type SelectionMode = "single" | "box" | "lasso";

export interface SelectionPanelState {
  sets: SelectionSet[];
  /** Which set picks / isolate / hide act on. */
  activeIndex: number;
  mode: SelectionMode;
  /** Box/lasso reach hidden entities too (their centres, projected), not just the visible ones. */
  xray: boolean;
  /** Ctrl+click picks the clicked NODE instead of its entity. */
  pickNodes: boolean;
  isolate: boolean;
  /** Named SubModelPart paths for the "Put in SubModelPart" input dropdown. */
  partPaths: string[];
  /** Nodal/Elemental field variable names for the field seed's name box. */
  fieldNames: string[];
  /** Live fields for formula seed name completion. */
  fields?: readonly FieldData[];
  /** Live global names for formula seed name completion. */
  globals?: readonly string[];
}

export interface SelectionPanelHandlers {
  onClose(): void;
  onSetActive(index: number): void;
  /** Switches the gesture mode in main.ts (the mode drives the pointer
   *  handling and which overlay the next gesture draws). */
  onSetMode(mode: SelectionMode): void;
  /** Toggles through-the-surface selection for box and lasso. */
  onSetXray(): void;
  /** Toggles node picking for Ctrl+click. */
  onSetPickNodes(): void;
  /** Creates a new set seeded by a predicate built in the panel row. */
  onAddSeed(kind: string, params: Record<string, unknown>): boolean;
  /** Left-click "frame the active set's first highlight" (Frame button). */
  onFrame(): void;
  /** Creates a SubModelPart from the ACTIVE set via an ordinary applyOp. */
  onNewSubModelPart(name: string, parentPath: string): void;
  onExportActive(): void;
  onIsolate(): void;
  onHide(): void;
  onRestore(): void;
  /** DELETE the active set's entities via the deleteEntities op. */
  onDeleteActive(): void;
  onClearActive(): void;
  onDelete(index: number): void;
}

function section(title: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "inspect-section";
  el.textContent = title;
  return el;
}

function smallBtn(label: string, title: string, handler: () => void, danger = false): HTMLElement {
  const b = document.createElement("button");
  b.className = "panel-btn" + (danger ? " danger" : "");
  b.textContent = label;
  b.title = title;
  b.addEventListener("click", handler);
  return b;
}

let liveSelectionFields: readonly FieldData[] = [];
let liveSelectionGlobals: readonly string[] = [];

/** Refresh model-derived state without replacing draft inputs or their focus. */
export function updateSelectionPanel(container: HTMLElement, state: SelectionPanelState): void {
  if (state.fields) liveSelectionFields = state.fields;
  if (state.globals) liveSelectionGlobals = state.globals;
  container.querySelectorAll<HTMLElement>(".sel-set-name").forEach((label, i) => {
    const s = state.sets[i];
    if (!s) return;
    label.textContent = `${s.name} — ${describeSeed(s.seed)} — ${s.kinds.Elements.length + s.kinds.Conditions.length + s.kinds.Geometries.length}`;
    label.title = `${s.kinds.Elements.length} elem / ${s.kinds.Conditions.length} cond / ${s.kinds.Geometries.length} geom`;
  });
  const active = state.sets[state.activeIndex];
  const empty = !active || Object.values(active.kinds).every(ids => ids.length === 0);
  container.querySelectorAll<HTMLButtonElement>("[data-selection-required]").forEach(button => {
    button.disabled = empty;
  });
  for (const [id, values] of [
    ["sel-smp-parent", ["", ...state.partPaths]],
    ["sel-seed-part", state.partPaths],
    ["sel-seed-field", state.fieldNames],
  ] as const) {
    const select = container.querySelector<HTMLSelectElement>(`#${id}`);
    if (!select || JSON.stringify(Array.from(select.options, o => o.value)) === JSON.stringify(values)) continue;
    const previous = select.value;
    select.replaceChildren(...values.map(value => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value || "— top level —";
      return option;
    }));
    if (values.includes(previous)) select.value = previous;
  }
}

export function renderSelectionPanel(
  container: HTMLElement,
  state: SelectionPanelState,
  handlers: SelectionPanelHandlers
): void {
  container.textContent = "";

  const header = document.createElement("div");
  header.className = "field-header";
  const title = document.createElement("div");
  title.className = "field-title";
  title.textContent = t("Selection");
  header.appendChild(title);
  const closeBtn = document.createElement("button");
  closeBtn.className = "field-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);
  container.appendChild(header);

  // Gesture mode: the design system's segmented track (1 of N), so the three
  // modes read as one mutually-exclusive choice rather than three toggles.
  const modeRow = document.createElement("div");
  modeRow.className = "ui-segments";
  for (const [m, label, title] of [
    ["single", "Single", "Ctrl+click toggles entities in the active set"],
    ["box", "Box", "Drag a rectangle over the mesh to union the entities inside (Ctrl+click still toggles singles)"],
    ["lasso", "Lasso", "Click points around a region; click the first point or press Enter to close, Escape cancels"],
  ] as const) {
    const seg = document.createElement("button");
    seg.className = "ui-seg";
    seg.classList.toggle("active", state.mode === m);
    seg.textContent = label;
    seg.title = title;
    seg.addEventListener("click", () => handlers.onSetMode(m));
    modeRow.appendChild(seg);
  }
  container.appendChild(modeRow);
  if (state.mode !== "single") {
    container.appendChild(
      smallBtn(
        state.xray ? "X-ray: on" : "X-ray: off",
        "Off: box and lasso pick what is visible, exactly, from the GPU. On: they pick every entity whose centre falls inside the region, including ones hidden behind others (slower on large meshes; ignores Clip)",
        () => handlers.onSetXray()
      )
    );
    const xr = container.lastElementChild as HTMLElement;
    xr.classList.toggle("active", state.xray);
  }

  const nodeBtn = smallBtn(
    state.pickNodes ? "Pick nodes: on" : "Pick nodes: off",
    "On: Ctrl+click picks the nearest NODE of the clicked entity instead of the entity. Picked nodes go into a SubModelPart made from the set; picking an element or condition always brings its nodes along",
    () => handlers.onSetPickNodes()
  );
  nodeBtn.id = "sel-pick-nodes";
  nodeBtn.classList.toggle("active", state.pickNodes);
  container.appendChild(nodeBtn);

  const active = state.sets[state.activeIndex];
  const countLine = (s: SelectionSet): string => {
    const c = s.kinds;
    return `${c.Elements.length} elem / ${c.Conditions.length} cond / ${c.Geometries.length} geom`;
  };

  // --- set list ---
  for (let i = 0; i < state.sets.length; i++) {
    const s = state.sets[i];
    const row = document.createElement("div");
    row.className = "sel-set-row";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "sel-active";
    radio.checked = i === state.activeIndex;
    radio.title = t("Make this the active set (picks, isolate and hide act on it)");
    radio.addEventListener("change", () => handlers.onSetActive(i));
    row.appendChild(radio);
    const label = document.createElement("span");
    label.className = "sel-set-name";
    label.textContent = `${s.name} — ${describeSeed(s.seed)} — ${s.kinds.Elements.length + s.kinds.Conditions.length + s.kinds.Geometries.length}`;
    label.title = countLine(s);
    row.appendChild(label);
    const del = document.createElement("button");
    del.className = "panel-icon-btn";
    del.title = t("Delete this set");
    del.innerHTML = glyph("x");
    del.addEventListener("click", () => handlers.onDelete(i));
    row.appendChild(del);
    container.appendChild(row);
  }

  if (state.sets.length === 0) {
    const hint = document.createElement("div");
    hint.className = "inspect-summary";
    hint.textContent = t("Ctrl+click entities on the mesh to fill a set, or seed one below. A field seed re-resolves against every new frame, so it follows the timeline. Sets are saved with the view and come back when you reopen the mesh.");
    container.appendChild(hint);
  }

  // The seed builder below must exist with no set yet (that is how the first set is seeded).
  if (active) {

    // active-set actions
    const actions = document.createElement("div");
    actions.className = "inspect-actions";
    const frameBtn = document.createElement("button");
    frameBtn.className = "panel-btn";
    frameBtn.innerHTML = `<span class="ui-glyph">${glyph("maximize")}</span> Frame`;
    frameBtn.title = t("Frame the selection");
    frameBtn.addEventListener("click", () => handlers.onFrame());
    actions.appendChild(frameBtn);
    actions.appendChild(smallBtn("New SubModelPart", "Create a SubModelPart holding the selection (an ordinary, undoable operation)", () => {
      const nameInput = document.getElementById("sel-smp-name") as HTMLInputElement | null;
      const parent = document.getElementById("sel-smp-parent") as HTMLSelectElement | null;
      const name = (nameInput?.value ?? "").trim();
      if (!name) {
        nameInput?.focus();
        return;
      }
      handlers.onNewSubModelPart(name, parent?.value ?? "");
    }));
    actions.appendChild(smallBtn("Export", "Export the selection as its own mesh file (original ids preserved)", () => handlers.onExportActive()));
    actions.appendChild(smallBtn("Delete entities", "DELETE the selected entities as one undoable edit — conditions on the surviving region stay, constraints vanish with their nodes, fields and SubModelParts follow, orphan nodes are cleaned up", () => handlers.onDeleteActive(), true));
    actions.appendChild(smallBtn("Clear", "Empty the active set (it keeps its seed)", () => handlers.onClearActive()));
    actions.querySelectorAll("button").forEach(button => button.dataset.selectionRequired = "");
    container.appendChild(actions);

    const subRow = document.createElement("div");
    subRow.className = "inspect-actions";
    const subInput = document.createElement("input");
    subInput.type = "text";
    subInput.id = "sel-smp-name";
    subInput.className = "edit-text";
    subInput.placeholder = t("SubModelPart name");
    subInput.setAttribute("aria-label", t("SubModelPart name"));
    subInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const parent = document.getElementById("sel-smp-parent") as HTMLSelectElement | null;
        const name = subInput.value.trim();
        if (name) handlers.onNewSubModelPart(name, parent?.value ?? "");
      }
    });
    subRow.appendChild(subInput);
    const parentSel = document.createElement("select");
    parentSel.id = "sel-smp-parent";
    parentSel.className = "edit-sel";
    parentSel.title = t("Parent SubModelPart (none = top level)");
    parentSel.setAttribute("aria-label", t("Parent SubModelPart (none = top level)"));
    const optNone = document.createElement("option");
    optNone.value = "";
    optNone.textContent = t("— top level —");
    parentSel.appendChild(optNone);
    for (const p of state.partPaths) {
      const o = document.createElement("option");
      o.value = p;
      o.textContent = p;
      parentSel.appendChild(o);
    }
    subRow.appendChild(parentSel);
    container.appendChild(subRow);

    // visibility actions
    const visActions = document.createElement("div");
    visActions.className = "inspect-actions";
    const isolateBtn = document.createElement("button");
    isolateBtn.className = "panel-btn";
    isolateBtn.classList.toggle("active", state.isolate);
    isolateBtn.textContent = t("Isolate");
    isolateBtn.title = t("Show only the selection: every block layer the selection does not touch is suppressed");
    isolateBtn.addEventListener("click", () => handlers.onIsolate());
    visActions.appendChild(isolateBtn);
    visActions.appendChild(smallBtn("Hide", "Suppress every block layer the selection touches (block granularity)", () => handlers.onHide()));
    visActions.querySelectorAll("button").forEach(button => button.dataset.selectionRequired = "");
    visActions.appendChild(smallBtn("Restore", "Undo every Isolate/Hide suppression", () => handlers.onRestore()));
    container.appendChild(visActions);
  }

  // --- seed builder ---
  container.appendChild(section("Seed a new set from"));
  const seedRow = document.createElement("div");
  seedRow.className = "inspect-actions";
  const kindSel = document.createElement("select");
  kindSel.id = "sel-seed-kind";
  kindSel.className = "edit-sel";
  kindSel.setAttribute("aria-label", t("Seed type"));
  for (const [v, t] of [["part", "SubModelPart"], ["field", "Field range"], ["quality", "Quality metric"], ["property", "Property id"], ["formula", "Formula (e.g. z <= 0)"]] as const) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = t;
    kindSel.appendChild(o);
  }
  seedRow.appendChild(kindSel);
  const partSel = document.createElement("select");
  partSel.id = "sel-seed-part";
  partSel.className = "edit-sel";
  partSel.setAttribute("aria-label", t("SubModelPart"));
  for (const p of state.partPaths) {
    const o = document.createElement("option");
    o.value = p;
    o.textContent = p;
    partSel.appendChild(o);
  }
  seedRow.appendChild(partSel);
  const fieldSel = document.createElement("select");
  fieldSel.id = "sel-seed-field";
  fieldSel.className = "edit-sel";
  fieldSel.setAttribute("aria-label", t("Field"));
  for (const f of state.fieldNames) {
    const o = document.createElement("option");
    o.value = f;
    o.textContent = f;
    fieldSel.appendChild(o);
  }
  seedRow.appendChild(fieldSel);
  const qualitySel = document.createElement("select");
  qualitySel.id = "sel-seed-quality";
  qualitySel.className = "edit-sel";
  qualitySel.title = t("meshQuality's per-element metrics");
  qualitySel.setAttribute("aria-label", t("Quality metric"));
  for (const m of [["edgeRatio", "Aspect / Edge ratio"], ["minAngle", "Min angle"], ["maxAngle", "Max angle"], ["gradation", "Size gradation"]] as const) {
    const o = document.createElement("option");
    o.value = m[0];
    o.textContent = m[1];
    qualitySel.appendChild(o);
  }
  seedRow.appendChild(qualitySel);
  const propInput = document.createElement("input");
  propInput.type = "number";
  propInput.id = "sel-seed-prop";
  propInput.className = "edit-num";
  propInput.placeholder = t("property id");
  propInput.setAttribute("aria-label", t("property id"));
  seedRow.appendChild(propInput);
  const loInput = document.createElement("input");
  loInput.type = "number";
  loInput.id = "sel-seed-lo";
  loInput.className = "edit-num";
  loInput.placeholder = t("min");
  loInput.setAttribute("aria-label", t("min"));
  seedRow.appendChild(loInput);
  const hiInput = document.createElement("input");
  hiInput.type = "number";
  hiInput.id = "sel-seed-hi";
  hiInput.className = "edit-num";
  hiInput.placeholder = t("max");
  hiInput.setAttribute("aria-label", t("max"));
  seedRow.appendChild(hiInput);
  const anyCheck = document.createElement("input");
  anyCheck.type = "checkbox";
  anyCheck.id = "sel-seed-any";
  anyCheck.title = 'Any node in range (default: every node in range)';
  const anyLabel = document.createElement("label");
  anyLabel.appendChild(anyCheck);
  anyLabel.appendChild(document.createTextNode("any"));
  seedRow.appendChild(anyLabel);
  const exprInput = document.createElement("input");
  exprInput.type = "text";
  exprInput.id = "sel-seed-expr";
  exprInput.className = "edit-text";
  exprInput.placeholder = t("z <= 0.0 && x > 1");
  exprInput.setAttribute("aria-label", t("Boolean formula"));
  exprInput.title =
    "Boolean formula over x, y, z, nodal fields and globals: < <= > >= == != && || ! and + - * / ^ functions. " +
    "Example: z <= 0.0 selects the base of the model.";
  liveSelectionFields = state.fields ?? liveSelectionFields;
  liveSelectionGlobals = state.globals ?? liveSelectionGlobals;
  attachExprCompletion(exprInput, () =>
    buildExprCompletions({
      mode: "formulaSelect",
      fields: liveSelectionFields,
      globals: liveSelectionGlobals,
    })
  );
  seedRow.appendChild(exprInput);
  const ruleSel = document.createElement("select");
  ruleSel.id = "sel-seed-rule";
  ruleSel.className = "edit-sel";
  ruleSel.title = t("all: every node of a cell satisfies the formula · any: at least one · centroid: at the cell centroid");
  ruleSel.setAttribute("aria-label", t("Formula rule"));
  for (const [v, t] of [["all", "all nodes"], ["any", "any node"], ["centroid", "centroid"]] as const) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = t;
    ruleSel.appendChild(o);
  }
  seedRow.appendChild(ruleSel);
  container.appendChild(seedRow);

  const confirmRow = document.createElement("div");
  confirmRow.className = "inspect-actions";
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.id = "sel-seed-name";
  nameInput.className = "edit-text";
  nameInput.placeholder = t("set name");
  nameInput.setAttribute("aria-label", t("set name"));
  confirmRow.appendChild(nameInput);
  const go = document.createElement("button");
  go.className = "panel-btn";
  go.textContent = t("Add set");
  go.title = t("Resolve the seed against the CURRENT model and add it");
  /** Builds the seed from the row and adds the set; true when a set was added. */
  const addSeed = (): boolean => {
    const kind = (document.getElementById("sel-seed-kind") as HTMLSelectElement).value;
    if (kind === "part") {
      const path = (document.getElementById("sel-seed-part") as HTMLSelectElement)?.value ?? "";
      return path ? handlers.onAddSeed("part", { kind: "part", path }) : false;
    }
    if (kind === "field") {
      const lo = Number((document.getElementById("sel-seed-lo") as HTMLInputElement)?.value ?? Number.NaN);
      const hi = Number((document.getElementById("sel-seed-hi") as HTMLInputElement)?.value ?? Number.NaN);
      const any = Boolean((document.getElementById("sel-seed-any") as HTMLInputElement)?.checked);
      const variable = (document.getElementById("sel-seed-field") as HTMLSelectElement)?.value ?? "";
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || !variable) return false;
      return handlers.onAddSeed("field", { kind: "field", variable, blockKind: "Nodal", lo, hi, rule: any ? "any" : "all" });
    }
    if (kind === "property") {
      const id = Number((document.getElementById("sel-seed-prop") as HTMLInputElement)?.value ?? Number.NaN);
      if (!Number.isInteger(id) || id <= 0) return false;
      return handlers.onAddSeed("property", { kind: "property", propertyId: id });
    }
    if (kind === "quality") {
      const metric = (document.getElementById("sel-seed-quality") as HTMLSelectElement)?.value ?? "";
      return metric ? handlers.onAddSeed("quality", { kind: "quality", metric }) : false;
    }
    if (kind === "formula") {
      const expr = ((document.getElementById("sel-seed-expr") as HTMLInputElement)?.value ?? "").trim();
      const rule = (document.getElementById("sel-seed-rule") as HTMLSelectElement)?.value ?? "all";
      return expr ? handlers.onAddSeed("formula", { kind: "formula", expr, rule }) : false;
    }
    return false;
  };
  go.addEventListener("click", () => {
    addSeed();
  });
  exprInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addSeed();
    }
  });
  confirmRow.appendChild(go);
  const goPart = document.createElement("button");
  goPart.className = "panel-btn";
  goPart.id = "sel-seed-create-part";
  goPart.textContent = t("Add & create SubModelPart");
  goPart.title = t("Add the set, then turn it into a top-level SubModelPart named like the set (its nodes ride along)");
  goPart.addEventListener("click", () => {
    const name = ((document.getElementById("sel-seed-name") as HTMLInputElement)?.value ?? "").trim();
    if (!name) {
      (document.getElementById("sel-seed-name") as HTMLInputElement | null)?.focus();
      return;
    }
    if (addSeed()) handlers.onNewSubModelPart(name, "");
  });
  confirmRow.appendChild(goPart);
  container.appendChild(confirmRow);

  // The seed row shows only the inputs the chosen kind reads.
  const syncSeedVisibility = (): void => {
    const kind = kindSel.value;
    partSel.style.display = kind === "part" ? "" : "none";
    fieldSel.style.display = kind === "field" ? "" : "none";
    loInput.style.display = kind === "field" ? "" : "none";
    hiInput.style.display = kind === "field" ? "" : "none";
    anyLabel.style.display = kind === "field" ? "" : "none";
    qualitySel.style.display = kind === "quality" ? "" : "none";
    propInput.style.display = kind === "property" ? "" : "none";
    exprInput.style.display = kind === "formula" ? "" : "none";
    ruleSel.style.display = kind === "formula" ? "" : "none";
  };
  kindSel.addEventListener("change", syncSeedVisibility);
  syncSeedVisibility();
  updateSelectionPanel(container, state);
}

/** The set list's one-line count summary (used by main.ts's toasts). */
export function selectionCountsLine(s: SelectionSet): string {
  const t = s.kinds.Elements.length + s.kinds.Conditions.length + s.kinds.Geometries.length;
  return `${t} (${fmt(s.kinds.Elements.length)} elem, ${fmt(s.kinds.Conditions.length)} cond, ${fmt(s.kinds.Geometries.length)} geom)`;
}
