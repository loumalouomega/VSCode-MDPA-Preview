/**
 * Round and box cut panel (roadmap item 134): the form of a cylinder, sphere or
 * box, what the cut found, and a cylinder's cut laid out flat. Pure DOM in the
 * `.meshsize-*` chrome; `webview/main.ts` cuts and draws. Display only.
 */
import { t } from "../src/parser/i18n/runtime";
import type { CutShape, UnrolledCut, Vec3 } from "../src/parser/shapeCut";
import { glyph } from "../src/uiGlyphs";
import { CHART_FONT, CHART_INK, fmt, fmtPrecise, setupChartCanvas } from "./panelWidgets";

export type ShapeCutKind = CutShape["kind"];
export type ShapeCutExport = "surface" | "inside" | "outside";

export interface ShapeCutForm {
  kind: ShapeCutKind;
  center: Vec3;
  axis: Vec3;
  radius: number;
  half: Vec3;
}

/** One colour per triangle corner (nodal field) or per triangle (element field). */
export interface UnrolledPlot extends UnrolledCut {
  /** Three per triangle, in the unit the scene shows. NaN = no value there. */
  values: Float32Array;
  color(value: number): string;
  label: string;
}

export interface ShapeCutPanelState {
  form: ShapeCutForm;
  hideMesh: boolean;
  picking: boolean;
  exportAs: ShapeCutExport;
  /** The largest radius the slider offers. */
  reach: number;
  summary: string;
  isError: boolean;
  pickNote?: string;
  plot?: UnrolledPlot;
  /** A contour colours the cut. */
  coloured: boolean;
}

export interface ShapeCutHandlers {
  onClose(): void;
  onForm(form: ShapeCutForm, final: boolean): void;
  onHideMesh(on: boolean): void;
  onTogglePick(): void;
  onExportAs(what: ShapeCutExport): void;
  onExport(): void;
}

export function shapeOf(form: ShapeCutForm): CutShape {
  if (form.kind === "sphere") return { kind: "sphere", center: form.center, radius: form.radius };
  if (form.kind === "box") return { kind: "box", center: form.center, halfExtents: form.half };
  return { kind: "cylinder", origin: form.center, axis: form.axis, radius: form.radius };
}

function div(className: string, text?: string): HTMLDivElement {
  const el = document.createElement("div");
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function row(label: string, ...controls: HTMLElement[]): HTMLDivElement {
  const el = div("field-row");
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = label;
  el.append(l, ...controls);
  return el;
}

function numberInput(value: number, name: string, onChange: (v: number) => void): HTMLInputElement {
  const el = document.createElement("input");
  el.type = "number";
  el.step = "any";
  el.className = "field-range-input";
  el.setAttribute("aria-label", name);
  el.value = String(Number(value.toPrecision(7)));
  el.addEventListener("change", () => {
    const v = Number(el.value);
    if (el.value.trim() !== "" && Number.isFinite(v)) onChange(v);
  });
  return el;
}

function select<T extends string>(value: T, name: string, options: [T, string][], onChange: (v: T) => void): HTMLSelectElement {
  const el = document.createElement("select");
  el.className = "field-select";
  el.setAttribute("aria-label", name);
  for (const [id, label] of options) {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = label;
    o.selected = id === value;
    el.appendChild(o);
  }
  el.addEventListener("change", () => onChange(el.value as T));
  return el;
}

function button(label: string, title: string, run: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = "panel-btn";
  b.textContent = label;
  b.title = title;
  b.addEventListener("click", run);
  return b;
}

export function renderShapeCutPanel(container: HTMLElement, state: ShapeCutPanelState, handlers: ShapeCutHandlers): void {
  container.textContent = "";
  const { form } = state;
  const header = div("meshsize-header");
  header.appendChild(div("meshsize-title", t("Round or box cut")));
  const close = document.createElement("button");
  close.className = "meshsize-close";
  close.title = t("Close");
  close.innerHTML = glyph("x");
  close.addEventListener("click", () => handlers.onClose());
  header.appendChild(close);
  container.appendChild(header);

  container.appendChild(row(t("Shape"), select(form.kind, t("Shape"), [
    ["cylinder", t("Cylinder")],
    ["sphere", t("Sphere")],
    ["box", t("Box")],
  ], (kind) => handlers.onForm({ ...form, kind }, true))));

  const actions = div("meshsize-actions");
  const pick = button(
    state.picking ? t("Click a round face…") : t("Pick a round face"),
    t("Click a hole, shaft or ball in the 3D view to take its centre, axis and radius"),
    () => handlers.onTogglePick()
  );
  pick.classList.toggle("active", state.picking);
  actions.appendChild(pick);
  container.appendChild(actions);
  if (state.pickNote) container.appendChild(div("meshsize-summary", state.pickNote));

  const triple = (label: string, value: Vec3, set: (v: Vec3) => ShapeCutForm): void => {
    container.appendChild(row(label, ...["X", "Y", "Z"].map((name, k) => numberInput(value[k], `${label} ${name}`, (v) => {
      const next = [...value] as Vec3;
      next[k] = v;
      handlers.onForm(set(next), true);
    }))));
  };
  triple(form.kind === "cylinder" ? t("Point on axis") : t("Centre"), form.center, (center) => ({ ...form, center }));
  if (form.kind === "cylinder") triple(t("Axis"), form.axis, (axis) => ({ ...form, axis }));
  if (form.kind === "box") triple(t("Half sizes"), form.half, (half) => ({ ...form, half }));
  else {
    const input = numberInput(form.radius, t("Radius"), (radius) => handlers.onForm({ ...form, radius }, true));
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0.001";
    slider.max = "1";
    slider.step = "0.001";
    slider.value = String(form.radius / state.reach);
    slider.title = t("Move the cut in or out");
    slider.setAttribute("aria-label", t("Move the cut in or out"));
    slider.className = "field-slider";
    const radius = (): number => Number(slider.value) * state.reach;
    slider.addEventListener("input", () => {
      input.value = String(Number(radius().toPrecision(5)));
      handlers.onForm({ ...form, radius: radius() }, false);
    });
    slider.addEventListener("change", () => handlers.onForm({ ...form, radius: radius() }, true));
    container.append(row(t("Radius"), input, slider));
  }

  const hide = document.createElement("label");
  hide.className = "field-check";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = state.hideMesh;
  box.addEventListener("change", () => handlers.onHideMesh(box.checked));
  hide.append(box, document.createTextNode(t("Hide the mesh around the cut")));
  container.appendChild(hide);

  const summary = div("meshsize-summary shape-cut-summary", state.summary);
  summary.classList.toggle("streamline-error", state.isError);
  container.appendChild(summary);

  if (state.plot) renderPlot(container, state.plot);
  else if (!state.isError && !state.coloured) container.appendChild(div("meshsize-summary", t("Turn on Contour in the Field panel to colour the cut.")));

  const out = div("meshsize-actions");
  out.append(
    select(state.exportAs, t("What to export"), [
      ["surface", t("Cut surface")],
      ["inside", t("Cells inside")],
      ["outside", t("Cells outside")],
    ], (v) => handlers.onExportAs(v)),
    button(t("Export…"), t("Write the cut, or the cells on one side of it, as a mesh file"), () => handlers.onExport())
  );
  container.appendChild(out);
}

const PLOT_H = 170;
const PAD = { left: 44, right: 8, top: 6, bottom: 28 };

/** Angle across, position along the axis up, coloured like the cut in the scene. */
function renderPlot(container: HTMLElement, plot: UnrolledPlot): void {
  container.appendChild(div("meshsize-section", t("Unrolled: {field}", { field: plot.label })));
  const canvas = document.createElement("canvas");
  canvas.className = "shape-cut-plot";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", t("Unrolled: {field}", { field: plot.label }));
  container.appendChild(canvas);
  const readout = div("meshsize-summary shape-cut-readout", t("Point at the plot to read a value."));
  container.appendChild(readout);

  const [lo, hi] = plot.lengthRange;
  const span = hi - lo || 1;
  let width = 0;
  const x = (deg: number): number => PAD.left + (deg / 360) * (width - PAD.left - PAD.right);
  const y = (len: number): number => PLOT_H - PAD.bottom - ((len - lo) / span) * (PLOT_H - PAD.top - PAD.bottom);

  requestAnimationFrame(() => {
    const c = setupChartCanvas(canvas, PLOT_H, 280);
    if (!c) return;
    const { ctx } = c;
    width = c.w;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x(0), PAD.top, x(360) - x(0), y(lo) - PAD.top);
    ctx.clip();
    const fill = (a: number[], l: number[], v: number): void => {
      if (!Number.isFinite(v)) return;
      ctx.fillStyle = ctx.strokeStyle = plot.color(v);
      ctx.beginPath();
      for (let k = 0; k < 3; k++) ctx.lineTo(x(a[k]), y(l[k]));
      ctx.closePath();
      ctx.fill();
      ctx.stroke(); // closes the hairline gaps antialiasing leaves between triangles
    };
    /** Split until a triangle is a few pixels wide, so a nodal field shades smoothly. */
    const shade = (a: number[], l: number[], v: number[], depth: number): void => {
      const size = Math.max(...a) - Math.min(...a), tall = Math.max(...l) - Math.min(...l);
      if (depth === 0 || (v[0] === v[1] && v[1] === v[2]) || Math.max(x(size) - x(0), (tall / span) * PLOT_H) < 5) {
        fill(a, l, (v[0] + v[1] + v[2]) / 3);
        return;
      }
      const m = (q: number[], i: number, j: number): number => (q[i] + q[j]) / 2;
      const [ma, ml, mv] = [a, l, v].map((q) => [m(q, 0, 1), m(q, 1, 2), m(q, 2, 0)]);
      const part = (q: number[], mid: number[]): number[][] => [[q[0], mid[0], mid[2]], [mid[0], q[1], mid[1]], [mid[2], mid[1], q[2]], mid];
      const [pa, pl, pv] = [part(a, ma), part(l, ml), part(v, mv)];
      for (let i = 0; i < 4; i++) shade(pa[i], pl[i], pv[i], depth - 1);
    };
    const depth = plot.values.length < 6000 ? 4 : plot.values.length < 60000 ? 2 : 0;
    for (let i = 0; i < plot.angles.length; i += 3) {
      const a = Array.from(plot.angles.subarray(i, i + 3)), l = Array.from(plot.lengths.subarray(i, i + 3)), v = Array.from(plot.values.subarray(i, i + 3));
      shade(a, l, v, depth);
      if (Math.max(...a) > 360) shade(a.map((d) => d - 360), l, v, depth);
      if (Math.min(...a) < 0) shade(a.map((d) => d + 360), l, v, depth);
    }
    ctx.restore();
    ctx.strokeStyle = ctx.fillStyle = CHART_INK;
    ctx.font = CHART_FONT;
    ctx.strokeRect(x(0), PAD.top, x(360) - x(0), y(lo) - PAD.top);
    ctx.textAlign = "center";
    for (let d = 0; d <= 360; d += 90) {
      ctx.textAlign = d === 0 ? "left" : d === 360 ? "right" : "center";
      ctx.fillText(`${d}°`, x(d), PLOT_H - 16);
    }
    ctx.textAlign = "center";
    ctx.fillText(t("Angle around the axis"), (x(0) + x(360)) / 2, PLOT_H - 4);
    ctx.textAlign = "right";
    ctx.fillText(fmt(hi), PAD.left - 4, PAD.top + 8);
    ctx.fillText(fmt(lo), PAD.left - 4, y(lo));
    ctx.save();
    ctx.translate(10, (PAD.top + y(lo)) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText(t("Along the axis"), 0, 0);
    ctx.restore();
  });

  canvas.addEventListener("pointermove", (e) => {
    const box = canvas.getBoundingClientRect();
    const deg = ((e.clientX - box.left - PAD.left) / (width - PAD.left - PAD.right)) * 360;
    const len = lo + ((PLOT_H - PAD.bottom - (e.clientY - box.top)) / (PLOT_H - PAD.top - PAD.bottom)) * span;
    const value = valueAt(plot, deg, len);
    readout.textContent = value === undefined
      ? t("Point at the plot to read a value.")
      : `${deg.toFixed(0)}°, ${fmtPrecise(len)}: ${fmtPrecise(value)}`;
  });
  canvas.addEventListener("pointerleave", () => { readout.textContent = t("Point at the plot to read a value."); });
}

/** The value under a point of the plot, interpolated in the triangle that holds it. */
export function valueAt(plot: UnrolledPlot, deg: number, len: number): number | undefined {
  if (deg < 0 || deg > 360) return undefined;
  const { angles: a, lengths: l, values: v } = plot;
  for (const d of [deg, deg - 360, deg + 360]) {
    for (let i = 0; i < a.length; i += 3) {
      const det = (a[i + 1] - a[i]) * (l[i + 2] - l[i]) - (a[i + 2] - a[i]) * (l[i + 1] - l[i]);
      if (det === 0) continue;
      const p = ((d - a[i]) * (l[i + 2] - l[i]) - (a[i + 2] - a[i]) * (len - l[i])) / det;
      const q = ((a[i + 1] - a[i]) * (len - l[i]) - (d - a[i]) * (l[i + 1] - l[i])) / det;
      if (p < -1e-6 || q < -1e-6 || p + q > 1 + 1e-6) continue;
      const value = v[i] + p * (v[i + 1] - v[i]) + q * (v[i + 2] - v[i]);
      return Number.isFinite(value) ? value : undefined;
    }
  }
  return undefined;
}
