/**
 * Shape history panel (roadmap item 83): the outline of one SubModelPart at
 * several frames of a run, drawn in one view and coloured by time. The scan
 * runs host-side (`shapeHistorySeries`, the same core as the other series
 * scans); this panel only collects the form and lists what was drawn. Pure
 * DOM in the `.meshsize-*` chrome, mirroring alePanel.ts. Read-only.
 */
import { t } from "../src/parser/i18n/runtime";
import { glyph } from "../src/uiGlyphs";
import type { ShapeHistoryResult } from "../src/parser/shapeHistory";
import { fmtPrecise as fmt } from "./panelWidgets";

export interface ShapeHistoryPanelState {
  /** "part" outlines a SubModelPart; "isovalue" contours one nodal field level. */
  mode: "part" | "isovalue";
  parts: string[];
  part: string;
  /** Nodal fields offered by the isovalue form (name + component count). */
  fields: { name: string; components: number }[];
  isoField: string;
  /** "mag" or a component index as text; only offered for vector fields. */
  isoComponent: string;
  isoValue: string;
  /** Displacement variable; blank = the frames' own coordinates. */
  variable: string;
  scale: string;
  stride: string;
  from: string;
  to: string;
  vectors: string[];
  /** Total frames on the timeline (0 when unknown). */
  frameCount: number;
  series?: ShapeHistoryResult;
  progress?: { done: number; total: number; label: string };
  message?: string;
  historyNote?: string;
}

export interface ShapeHistoryHandlers {
  onClose(): void;
  onRun(): void;
  onCancel(): void;
  onExport(): void;
  /** The form/mode changed in a way that rebuilds the rows (mode, iso field). */
  onFormChange(): void;
}

/** Time ramp: early (blue) to late (red). `t01` is the frame's share of the drawn span. */
export function shapeHistoryColor(t01: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, t01));
  const hue = (210 - 210 * t) * (Math.PI / 180);
  // Simple blue→cyan→green→yellow→red sweep via HSL→RGB (s=0.85, l=0.55).
  const s = 0.85, l = 0.55;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue * 180 / Math.PI) / 60) % 2 - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  const h60 = (hue * 180 / Math.PI) / 60;
  if (h60 < 1) { r = c; g = x; }
  else if (h60 < 2) { r = x; g = c; }
  else if (h60 < 3) { g = c; b = x; }
  else if (h60 < 4) { g = x; b = c; }
  else if (h60 < 5) { r = x; b = c; }
  else { r = c; b = x; }
  return [r + m, g + m, b + m];
}

export function shapeHistoryCssColor(t01: number): string {
  const [r, g, b] = shapeHistoryColor(t01);
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

export function renderShapeHistoryPanel(
  container: HTMLElement,
  state: ShapeHistoryPanelState,
  h: ShapeHistoryHandlers
): void {
  container.textContent = "";
  const header = document.createElement("div");
  header.className = "meshsize-header";
  const title = document.createElement("div");
  title.className = "meshsize-title";
  title.textContent = t("Shape history");
  header.appendChild(title);
  const close = document.createElement("button");
  close.className = "meshsize-close";
  close.title = t("Close");
  close.innerHTML = glyph("x");
  close.addEventListener("click", () => h.onClose());
  header.appendChild(close);
  container.appendChild(header);

  const note = (text: string, error = false): void => {
    const el = document.createElement("div");
    el.className = "meshsize-summary";
    if (error) el.classList.add("flow-error");
    el.textContent = text;
    container.appendChild(el);
  };

  if (state.parts.length === 0 && state.fields.length === 0) {
    note(t("This mesh has no SubModelPart to outline and no nodal field to contour."));
    return;
  }
  const mode: "part" | "isovalue" = state.mode === "isovalue" && state.fields.length > 0 ? "isovalue" : "part";

  const row = (label: string, control: HTMLElement): void => {
    const r = document.createElement("div");
    r.className = "field-row";
    const l = document.createElement("label");
    l.className = "field-label";
    l.textContent = label;
    r.append(l, control);
    container.appendChild(r);
  };

  const segs = document.createElement("div");
  segs.className = "ui-segments";
  for (const [m, label] of [
    ["part", t("Part")],
    ["isovalue", t("Isovalue")],
  ] as const) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ui-seg" + (mode === m ? " active" : "");
    btn.textContent = label;
    btn.disabled = m === "part" ? state.parts.length === 0 : state.fields.length === 0;
    btn.addEventListener("click", () => {
      if (state.mode !== m) {
        state.mode = m;
        h.onFormChange();
      }
    });
    segs.appendChild(btn);
  }
  container.appendChild(segs);

  if (mode === "part") {
    const partSel = document.createElement("select");
    partSel.className = "field-select";
    for (const p of state.parts) {
      const o = document.createElement("option");
      o.value = p;
      o.textContent = p;
      if (p === state.part) o.selected = true;
      partSel.appendChild(o);
    }
    partSel.addEventListener("change", () => (state.part = partSel.value));
    row(t("Part"), partSel);
  } else {
    const fieldSel = document.createElement("select");
    fieldSel.className = "field-select";
    for (const f of state.fields) {
      const o = document.createElement("option");
      o.value = f.name;
      o.textContent = f.name;
      if (f.name === state.isoField) o.selected = true;
      fieldSel.appendChild(o);
    }
    fieldSel.addEventListener("change", () => {
      state.isoField = fieldSel.value;
      state.isoComponent = "mag";
      h.onFormChange();
    });
    row(t("Field"), fieldSel);
    const chosen = state.fields.find((f) => f.name === state.isoField);
    if (chosen && chosen.components > 1) {
      const compSel = document.createElement("select");
      compSel.className = "field-select";
      const compLabel = (c: string): string => (c === "mag" ? t("Magnitude") : c === "0" ? "X" : c === "1" ? "Y" : c === "2" ? "Z" : `-${c}-`);
      for (const c of ["mag", ...Array.from({ length: chosen.components }, (_, i) => String(i))]) {
        const o = document.createElement("option");
        o.value = c;
        o.textContent = compLabel(c);
        if (c === state.isoComponent) o.selected = true;
        compSel.appendChild(o);
      }
      compSel.addEventListener("change", () => (state.isoComponent = compSel.value));
      row(t("Component"), compSel);
    }
    const isoInput = document.createElement("input");
    isoInput.type = "text";
    isoInput.className = "edit-num";
    isoInput.value = state.isoValue;
    isoInput.title = t("The level drawn at every frame");
    isoInput.setAttribute("aria-label", t("Isovalue"));
    isoInput.addEventListener("input", () => (state.isoValue = isoInput.value.trim()));
    row(t("Isovalue"), isoInput);
  }

  const varInput = document.createElement("input");
  varInput.type = "text";
  varInput.className = "field-select";
  varInput.placeholder = t("(undeformed)");
  varInput.value = state.variable;
  varInput.setAttribute("list", "shape-vectors");
  varInput.title = t("Nodal displacement field the outlines deform by; blank = each frame's own coordinates");
  varInput.addEventListener("input", () => (state.variable = varInput.value.trim()));
  row(t("Displacement"), varInput);
  const list = document.createElement("datalist");
  list.id = "shape-vectors";
  for (const v of state.vectors) {
    const o = document.createElement("option");
    o.value = v;
    list.appendChild(o);
  }
  container.appendChild(list);

  const numRow = (label: string, value: string, title: string, set: (v: string) => void): void => {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "edit-num";
    input.value = value;
    input.title = title;
    input.setAttribute("aria-label", label);
    input.addEventListener("input", () => set(input.value.trim()));
    row(label, input);
  };
  numRow(t("Scale"), state.scale, t("Displacement scale"), (v) => (state.scale = v));
  numRow(t("Stride"), state.stride, t("Take every Nth frame"), (v) => (state.stride = v));
  numRow(t("From"), state.from, t("First frame index (blank = all)"), (v) => (state.from = v));
  numRow(t("To"), state.to, t("Last frame index (blank = all)"), (v) => (state.to = v));

  const actions = document.createElement("div");
  actions.className = "meshsize-actions";
  const btn = (text: string, fn: () => void, disabled = false): HTMLButtonElement => {
    const b = document.createElement("button");
    b.className = "panel-btn";
    b.textContent = text;
    b.disabled = disabled;
    b.addEventListener("click", fn);
    actions.appendChild(b);
    return b;
  };
  const scanning = !!state.progress;
  if (scanning) btn(t("Cancel"), () => h.onCancel());
  else btn(t("Draw shape history"), () => h.onRun());
  btn(t("Export CSV"), () => h.onExport(), !state.series || state.series.frames.length === 0);
  container.appendChild(actions);

  if (state.progress) note(`${t("Scanning")} ${state.progress.done}/${state.progress.total} ${state.progress.label}`);
  if (state.message) note(state.message, true);
  if (state.historyNote) note(state.historyNote);
  const s = state.series;
  if (!s) {
    if (!state.progress && !state.message) {
      note(
        mode === "isovalue"
          ? t("One level of a nodal field at several frames, coloured by time, over the current frame. Needs a time series.")
          : t("The part's outline at several frames, coloured by time, over the current frame. Needs a time series.")
      );
    }
    return;
  }
  if (s.cancelled) note(t("Scan cancelled; showing the frames drawn so far."));
  if (s.truncated) note(t("Segment budget reached; later frames were not drawn."));
  if (s.frames.length === 0) {
    note(t("No frame could be outlined."), true);
  } else {
    const subject = s.iso
      ? `${s.iso.field}${s.iso.component === undefined ? "" : s.iso.component === "mag" ? ` (${t("magnitude")})` : `[${s.iso.component}]`} = ${fmt(s.iso.value)}`
      : s.part;
    note(
      `${s.frames.length} ${t("frame(s)")} · ${subject}` +
        (s.variable ? ` · ${s.variable} × ${fmt(s.scale)}` : "") +
        ` · ${fmt(s.totalSegments)} ${t("segments")}`
    );
  }
  if (s.skipped.length > 0) {
    const skipped = document.createElement("div");
    skipped.className = "meshsize-summary";
    skipped.textContent =
      `${s.skipped.length} ${t("frame(s) skipped")}: ` +
      s.skipped.slice(0, 4).map((f) => `${f.label} (${f.reason})`).join("; ") +
      (s.skipped.length > 4 ? " …" : "");
    container.appendChild(skipped);
  }
  if (s.frames.length > 0) container.appendChild(legendTable(s));
}

function legendTable(s: ShapeHistoryResult): HTMLElement {
  const table = document.createElement("table");
  table.className = "meshsize-table";
  const head = document.createElement("tr");
  for (const c of [t(""), t("Frame"), t("Time"), t("Segments")]) {
    const th = document.createElement("th");
    th.textContent = c;
    head.appendChild(th);
  }
  table.appendChild(head);
  const n = Math.max(1, s.frames.length - 1);
  s.frames.forEach((f, i) => {
    const tr = document.createElement("tr");
    const dot = document.createElement("td");
    const chip = document.createElement("span");
    chip.style.display = "inline-block";
    chip.style.width = "10px";
    chip.style.height = "10px";
    chip.style.borderRadius = "2px";
    chip.style.background = shapeHistoryCssColor(i / n);
    dot.appendChild(chip);
    tr.appendChild(dot);
    for (const text of [f.label, fmt(f.time), fmt(f.segments)]) {
      const td = document.createElement("td");
      td.textContent = text;
      tr.appendChild(td);
    }
    table.appendChild(tr);
  });
  return table;
}
