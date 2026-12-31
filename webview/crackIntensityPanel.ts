/**
 * The Stress intensity panel: K along the front of an inserted crack, from two
 * independent estimates, over the length of the front. The host computes it
 * (`src/parser/crackIntensity.ts`, also MCP `mesh_crack_intensity`); this is
 * the form, the plot and the read-out. Pointing at the plot marks the place in
 * the 3D view through `onPoint`.
 */

import { t } from "../src/parser/i18n/runtime";
import type { FrontPoint, IntensityResult } from "../src/parser/crackIntensity";
import { glyph } from "../src/uiGlyphs";
import { CHART_FONT, CHART_INK, setupChartCanvas } from "./panelWidgets";

export interface CrackIntensityForm {
  /** The crack's SubModelPart. */
  crack: string;
  /** The case's mesh, when the results carry no parts. */
  meshPath: string;
  young: string;
  poisson: string;
  pressure: string;
  toughness: string;
}

export interface CrackIntensityPanelState {
  /** Cracks found in this model; none for a results file. */
  cracks: string[];
  form: CrackIntensityForm;
  busy: boolean;
  message?: string;
  report?: IntensityResult;
  /** The toughness the report was asked for, drawn as a line. */
  toughness?: number;
}

export interface CrackIntensityHandlers {
  onClose(): void;
  onCompute(): void;
  onBrowse(): void;
  onExport(): void;
  /** Marks a front point in the scene; none returns to the highest. */
  onPoint(p: FrontPoint | undefined): void;
}

/** Four figures: more than either estimate is good for. */
const fmt = (v: number): string => String(Number(v.toPrecision(4)));

function div(className: string, text?: string): HTMLDivElement {
  const el = document.createElement("div");
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function row(label: string, ...controls: HTMLElement[]): HTMLElement {
  const el = div("field-row");
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = label;
  if (controls[0].id) l.htmlFor = controls[0].id;
  el.append(l, ...controls);
  return el;
}

function button(id: string, label: string, title: string, run: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = "panel-btn";
  b.id = id;
  b.textContent = label;
  b.title = title;
  b.addEventListener("click", run);
  return b;
}

export function renderCrackIntensityPanel(container: HTMLElement, state: CrackIntensityPanelState, h: CrackIntensityHandlers): void {
  container.textContent = "";
  const { form } = state;
  const header = div("meshsize-header");
  const close = document.createElement("button");
  close.className = "meshsize-close";
  close.title = t("Close");
  close.innerHTML = glyph("x");
  close.addEventListener("click", () => h.onClose());
  header.append(div("meshsize-title", t("Stress intensity")), close);
  container.appendChild(header);

  const text = (key: keyof CrackIntensityForm, id: string, title: string, placeholder = ""): HTMLInputElement => {
    const el = document.createElement("input");
    el.type = "text";
    el.id = id;
    el.className = "field-range-input";
    el.value = form[key];
    el.title = title;
    el.placeholder = placeholder;
    el.addEventListener("input", () => { form[key] = el.value; });
    return el;
  };

  if (state.cracks.length > 0) {
    const el = document.createElement("select");
    el.className = "field-select";
    el.id = "ki-crack";
    for (const c of state.cracks) el.add(new Option(c, c, false, c === form.crack));
    el.addEventListener("change", () => { form.crack = el.value; });
    container.appendChild(row(t("Crack"), el));
  } else {
    container.appendChild(div("meshsize-summary", t("These results do not say where the crack is. Choose the mesh the case was solved on.")));
    const file = text("meshPath", "ki-mesh", t("Mesh of the case, with the SubModelParts of Insert crack"), t("Choose…"));
    file.readOnly = true;
    container.append(
      row(t("Mesh"), file, button("ki-browse", t("Browse…"), t("Choose the mesh the case was solved on"), () => h.onBrowse())),
      row(t("Crack"), text("crack", "ki-crack", t("Name of the crack's SubModelPart")))
    );
  }
  container.append(
    row(t("Young's modulus"), text("young", "ki-young", t("Of the material around the crack, in the units of the mesh"))),
    row(t("Poisson's ratio"), text("poisson", "ki-poisson", t("Of the material around the crack"))),
    row(t("Pressure on faces"), text("pressure", "ki-pressure", t("Pressure pushing the crack open, if the crack faces are loaded"), "0")),
    row(t("Toughness"), text("toughness", "ki-toughness", t("Critical stress intensity of the material. Leave empty for no verdict."), t("optional")))
  );

  const actions = div("meshsize-actions");
  const compute = button("ki-compute", state.busy ? t("Computing…") : t("Compute"), t("Read the stress intensity along the crack front"), () => h.onCompute());
  compute.disabled = state.busy;
  actions.appendChild(compute);
  if (state.report) actions.appendChild(button("ki-export", t("Export CSV…"), t("Save every node of the front"), () => h.onExport()));
  container.appendChild(actions);

  if (state.message) {
    const el = div("meshsize-summary streamline-error", state.message);
    el.setAttribute("role", "alert");
    container.appendChild(el);
  }
  if (state.report) renderReport(container, state.report, state.toughness, h);
}

function renderReport(container: HTMLElement, r: IntensityResult, toughness: number | undefined, h: CrackIntensityHandlers): void {
  if (r.verdict) container.appendChild(div(`ki-verdict ${r.verdict}`, r.verdict === "below"
    ? t("Below the toughness: the crack does not grow under this load.")
    : t("Toughness reached: the crack would grow under this load.")));
  const legend = div("ki-legend");
  const key = (cls: string, label: string): void => {
    const item = document.createElement("span");
    item.append(Object.assign(document.createElement("i"), { className: cls }), label);
    legend.appendChild(item);
  };
  key("energy", t("From the energy"));
  if (r.points.some((p) => p.kOpening !== undefined)) key("opening", t("From the opening"));
  if (toughness !== undefined) key("toughness", t("Toughness"));
  if (r.points.some((p) => p.nearSurface)) key("near", t("Too near the surface"));
  container.appendChild(legend);

  const canvas = document.createElement("canvas");
  canvas.className = "ki-plot";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", t("Stress intensity along the crack front. Arrow keys move along it."));
  container.appendChild(canvas);
  const readout = div("meshsize-summary ki-readout");
  container.appendChild(readout);

  let at = r.points.indexOf(r.highest);
  let plot: ((at: number) => void) | undefined;
  const show = (i: number, marked?: FrontPoint): void => {
    at = i;
    const p = r.points[i];
    readout.textContent = "";
    readout.append(
      div("ki-value", `${p === r.highest ? t("Highest") : t("Node {id}", { id: p.node })}: ${fmt(p.kEnergy)}`),
      div("", p.nearSurface
        ? t("Too near the surface: neither estimate holds here.")
        : p.k1 === undefined ? "" : t("Opening {k1}, sliding {k2}, tearing {k3}", { k1: fmt(p.k1), k2: fmt(p.k2!), k3: fmt(p.k3!) })),
      div("", t("At ({x}, {y}, {z})", { x: fmt(p.at[0]), y: fmt(p.at[1]), z: fmt(p.at[2]) }))
    );
    plot?.(i);
    h.onPoint(marked);
  };
  let x = (_s: number): number => 0;
  requestAnimationFrame(() => {
    const drawn = drawPlot(canvas, r, toughness);
    if (!drawn) return;
    ({ x, draw: plot } = drawn);
    plot(at);
  });
  show(at);

  canvas.addEventListener("pointermove", (e) => {
    const px = e.clientX - canvas.getBoundingClientRect().left;
    let best = 0;
    r.points.forEach((p, i) => { if (Math.abs(x(p.s) - px) < Math.abs(x(r.points[best].s) - px)) best = i; });
    if (best !== at) show(best, r.points[best]);
  });
  canvas.addEventListener("pointerleave", () => show(r.points.indexOf(r.highest)));
  canvas.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const i = Math.min(r.points.length - 1, Math.max(0, at + step));
    show(i, r.points[i]);
  });

  for (const w of r.warnings) container.appendChild(div("meshsize-summary ki-warning", w));
}

const PLOT_H = 170;
const PAD = { left: 44, right: 10, top: 8, bottom: 28 };

function drawPlot(canvas: HTMLCanvasElement, r: IntensityResult, toughness: number | undefined): { x: (s: number) => number; draw: (at: number) => void } | undefined {
  const c = setupChartCanvas(canvas, PLOT_H, 280);
  if (!c) return undefined;
  const { ctx, w } = c;
  const css = getComputedStyle(canvas);
  const colour = { energy: css.getPropertyValue("--ki-energy").trim(), opening: css.getPropertyValue("--ki-opening").trim(), ground: css.getPropertyValue("--ds-widget-bg").trim() };
  const last = r.points[r.points.length - 1];
  const length = r.closed ? r.frontLength : last.s || 1;
  const trusted = r.points.filter((p) => !p.nearSurface);
  const all = (trusted.length ? trusted : r.points).flatMap((p) => [p.kEnergy, ...(p.kOpening === undefined ? [] : [p.kOpening])]);
  // From zero: a front that is even reads as even, and the gap to the toughness is to scale.
  const top = niceTop(Math.max(...all, toughness ?? 0));
  const x = (s: number): number => PAD.left + (s / length) * (w - PAD.left - PAD.right);
  const y = (k: number): number => PLOT_H - PAD.bottom - (Math.min(k, top) / top) * (PLOT_H - PAD.top - PAD.bottom);

  const series = (value: (p: FrontPoint) => number | undefined, stroke: string): void => {
    ctx.strokeStyle = ctx.fillStyle = stroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let pen = false;
    // A closed front ends where it began.
    const path = r.closed ? [...r.points.map((p) => ({ p, s: p.s })), { p: r.points[0], s: length }] : r.points.map((p) => ({ p, s: p.s }));
    for (const { p, s } of path) {
      const v = value(p);
      if (v === undefined || p.nearSurface) { pen = false; continue; }
      if (pen) ctx.lineTo(x(s), y(v)); else ctx.moveTo(x(s), y(v));
      pen = true;
    }
    ctx.stroke();
    ctx.lineWidth = 1;
    for (const p of r.points) {
      const v = value(p);
      if (v === undefined || !p.nearSurface) continue;
      ctx.beginPath();
      ctx.arc(x(p.s), y(v), 2.5, 0, 2 * Math.PI);
      ctx.stroke();
    }
  };

  const draw = (at: number): void => {
    ctx.clearRect(0, 0, w, PLOT_H);
    ctx.font = CHART_FONT;
    ctx.strokeStyle = ctx.fillStyle = CHART_INK;
    ctx.lineWidth = 1;
    ctx.textAlign = "right";
    for (const f of [0, 0.5, 1]) {
      ctx.globalAlpha = f === 0 ? 1 : 0.35;
      ctx.beginPath();
      ctx.moveTo(PAD.left, y(f * top));
      ctx.lineTo(w - PAD.right, y(f * top));
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillText(fmt(f * top), PAD.left - 4, y(f * top) + 3);
    }
    ctx.textAlign = "left";
    ctx.fillText("0", PAD.left, PLOT_H - 16);
    ctx.textAlign = "right";
    ctx.fillText(fmt(length), w - PAD.right, PLOT_H - 16);
    ctx.textAlign = "center";
    ctx.fillText(t("Distance along the front"), (PAD.left + w - PAD.right) / 2, PLOT_H - 4);
    if (toughness !== undefined) {
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(PAD.left, y(toughness));
      ctx.lineTo(w - PAD.right, y(toughness));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    series((p) => p.kOpening, colour.opening);
    series((p) => p.kEnergy, colour.energy);
    const p = r.points[at];
    ctx.strokeStyle = CHART_INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x(p.s), PAD.top);
    ctx.lineTo(x(p.s), y(0));
    ctx.stroke();
    for (const [v, fill] of [[p.kOpening, colour.opening], [p.kEnergy, colour.energy]] as const) {
      if (v === undefined) continue;
      ctx.beginPath();
      ctx.arc(x(p.s), y(v), 4, 0, 2 * Math.PI);
      ctx.fillStyle = fill;
      ctx.strokeStyle = colour.ground;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    }
  };
  return { x, draw };
}

/** The next round number above `v`, with a little air. */
function niceTop(v: number): number {
  if (!(v > 0)) return 1;
  const unit = 10 ** Math.floor(Math.log10(v * 1.05));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((k) => k * unit >= v * 1.05)! * unit;
}
