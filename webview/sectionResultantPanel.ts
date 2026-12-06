/**
 * Section resultants & ASME-style stress linearisation panel (roadmap item 53, viewer half).
 *
 * Pure DOM in the `.meshsize-*` / `.series-toolbar` / `.ui-segments` chrome shared by the other
 * analysis panels. Computation runs on the host (`meshAnalysis` kinds `sectionResultant` and
 * `linearizeStress`) and `main.ts` feeds the report back.
 */

import { t } from "../src/parser/i18n/runtime";
import { glyph } from "../src/uiGlyphs";
import type { SectionResultantReport, StressLinearizationReport } from "../src/parser/sectionResultantTypes";
import { fmtPrecise as fmt } from "./panelWidgets";

export type SectionPanelMode = "resultant" | "linearize";
export type SectionSourceMode = "solidStress" | "sectionForces";

export interface SectionResultantPanelState {
  mode: SectionPanelMode;
  /** Tensor fields (4/6/9 components) available for section traction or stress linearisation. */
  tensorFields: string[];
  /** Vector/scalar fields available for beam/shell section forces & moments. */
  vectorFields: string[];
  /** Section resultant inputs */
  sourceMode: SectionSourceMode;
  stressField: string;
  sectionForceField: string;
  sectionMomentField: string;
  origin: [string, string, string];
  normal: [string, string, string];
  referencePoint: [string, string, string];
  /** Stress linearisation inputs */
  linField: string;
  p0: [string, string, string];
  p1: [string, string, string];
  samples: string;
  busy: boolean;
  summary?: string;
  isError?: boolean;
  resultantReport?: SectionResultantReport;
  linearizeReport?: StressLinearizationReport;
}

export interface SectionResultantPanelHandlers {
  onClose(): void;
  onModeChange(mode: SectionPanelMode): void;
  onUseClipPlane(): void;
  onCompute(): void;
  onExportCsv(): void;
}

export function renderSectionResultantPanel(
  container: HTMLElement,
  state: SectionResultantPanelState,
  handlers: SectionResultantPanelHandlers
): void {
  container.textContent = "";

  const header = document.createElement("div");
  header.className = "meshsize-header";
  const title = document.createElement("div");
  title.className = "meshsize-title";
  title.textContent = t("Section resultant & linearisation");
  header.appendChild(title);
  const closeBtn = document.createElement("button");
  closeBtn.className = "meshsize-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);
  container.appendChild(header);

  // Mode switcher
  const segs = document.createElement("div");
  segs.className = "ui-segments";
  for (const [m, label] of [
    ["resultant", t("Section resultant")],
    ["linearize", t("Stress linearisation")],
  ] as const) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ui-seg" + (state.mode === m ? " active" : "");
    btn.textContent = label;
    btn.addEventListener("click", () => {
      if (state.mode !== m) handlers.onModeChange(m);
    });
    segs.appendChild(btn);
  }
  container.appendChild(segs);

  const note = (text: string, error = false): HTMLElement => {
    const el = document.createElement("div");
    el.className = "meshsize-summary";
    if (error) el.classList.add("flow-error");
    el.textContent = text;
    return el;
  };

  const row = (labelText: string, control: HTMLElement): void => {
    const bar = document.createElement("div");
    bar.className = "series-toolbar";
    const label = document.createElement("label");
    label.className = "field-label";
    label.textContent = labelText;
    bar.appendChild(label);
    bar.appendChild(control);
    container.appendChild(bar);
  };

  const select = (
    options: string[],
    value: string,
    blank: string,
    onChange: (v: string) => void,
    id: string
  ): HTMLSelectElement => {
    const el = document.createElement("select");
    el.className = "field-select";
    el.id = id;
    for (const o of ["", ...options]) {
      const opt = document.createElement("option");
      opt.value = o;
      opt.textContent = o === "" ? blank : o;
      if (o === value) opt.selected = true;
      el.appendChild(opt);
    }
    el.addEventListener("change", () => onChange(el.value));
    return el;
  };

  const vec3Row = (labelText: string, vec: [string, string, string], idPrefix: string, placeholders = ["0", "0", "0"]): void => {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.gap = "4px";
    wrap.style.flex = "1";
    for (let i = 0; i < 3; i++) {
      const inp = document.createElement("input");
      inp.type = "text";
      inp.id = `${idPrefix}-${i}`;
      inp.className = "field-select";
      inp.style.width = "0";
      inp.style.flex = "1";
      inp.value = vec[i];
      inp.placeholder = placeholders[i];
      inp.addEventListener("input", () => {
        vec[i] = inp.value;
      });
      wrap.appendChild(inp);
    }
    row(labelText, wrap);
  };

  if (state.mode === "resultant") {
    const srcSel = document.createElement("select");
    srcSel.className = "field-select";
    srcSel.id = "sec-source-mode";
    for (const [val, txt] of [
      ["solidStress", t("Solid stress tensor")],
      ["sectionForces", t("Beam / shell section forces")],
    ] as const) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = txt;
      if (state.sourceMode === val) opt.selected = true;
      srcSel.appendChild(opt);
    }
    srcSel.addEventListener("change", () => {
      state.sourceMode = srcSel.value as SectionSourceMode;
      renderSectionResultantPanel(container, state, handlers);
    });
    row(t("Source"), srcSel);

    if (state.sourceMode === "solidStress") {
      row(
        t("Stress field"),
        select(state.tensorFields, state.stressField, t("Choose…"), (v) => { state.stressField = v; }, "sec-stress-field")
      );
    } else {
      row(
        t("Section force"),
        select(state.vectorFields, state.sectionForceField, t("Choose…"), (v) => { state.sectionForceField = v; }, "sec-force-field")
      );
      row(
        t("Section moment"),
        select(state.vectorFields, state.sectionMomentField, t("(optional)"), (v) => { state.sectionMomentField = v; }, "sec-moment-field")
      );
    }

    vec3Row(t("Origin"), state.origin, "sec-origin");
    vec3Row(t("Normal"), state.normal, "sec-normal", ["1", "0", "0"]);
    vec3Row(t("Ref. point"), state.referencePoint, "sec-ref", ["auto", "auto", "auto"]);

    const actions = document.createElement("div");
    actions.className = "meshsize-actions";
    const clipBtn = document.createElement("button");
    clipBtn.className = "panel-btn";
    clipBtn.id = "sec-use-clip";
    clipBtn.textContent = t("Use clip plane");
    clipBtn.addEventListener("click", () => handlers.onUseClipPlane());
    actions.appendChild(clipBtn);

    const computeBtn = document.createElement("button");
    computeBtn.className = "panel-btn";
    computeBtn.id = "sec-compute";
    computeBtn.textContent = state.busy ? t("Computing…") : t("Compute");
    computeBtn.disabled = state.busy;
    computeBtn.addEventListener("click", () => handlers.onCompute());
    actions.appendChild(computeBtn);

    const csvBtn = document.createElement("button");
    csvBtn.className = "panel-btn";
    csvBtn.id = "sec-export-csv";
    csvBtn.textContent = t("Export CSV");
    csvBtn.disabled = !state.resultantReport;
    csvBtn.addEventListener("click", () => handlers.onExportCsv());
    actions.appendChild(csvBtn);
    container.appendChild(actions);

    if (state.summary && !state.resultantReport) {
      container.appendChild(note(state.summary, state.isError));
    }

    const r = state.resultantReport;
    if (r) {
      container.appendChild(
        note(
          `${r.variable} (${r.source}) — ${t("Ref")}: (${r.referencePoint.map((x) => fmt(x)).join(", ")}); ` +
          `${t("equilibrium spread")}: ${r.equilibriumError.toExponential(2)}`
        )
      );
      const table = document.createElement("table");
      table.className = "flow-table";
      table.innerHTML =
        `<thead><tr><th>${t("Part")}</th><th>${t("Area")}</th><th>${t("N")}</th><th>${t("V")}</th><th>${t("T")}</th><th>${t("M")}</th></tr></thead>`;
      const tbody = document.createElement("tbody");
      for (const p of [r.total, ...r.byPart]) {
        const tr = document.createElement("tr");
        tr.innerHTML =
          `<td>${escapeHtml(p.part)}</td>` +
          `<td>${fmt(p.area)}</td>` +
          `<td>${fmt(p.normalForce)}</td>` +
          `<td>${fmt(p.shearForce)}</td>` +
          `<td>${fmt(p.torsionMoment)}</td>` +
          `<td>${fmt(p.bendingMoment)}</td>`;
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      container.appendChild(table);
    }
  } else {
    row(
      t("Stress field"),
      select(state.tensorFields, state.linField, t("Choose…"), (v) => { state.linField = v; }, "lin-stress-field")
    );
    vec3Row(t("Start A"), state.p0, "lin-p0");
    vec3Row(t("End B"), state.p1, "lin-p1", ["1", "0", "0"]);

    const sampInp = document.createElement("input");
    sampInp.type = "number";
    sampInp.id = "lin-samples";
    sampInp.className = "field-select";
    sampInp.min = "3";
    sampInp.max = "2001";
    sampInp.value = state.samples;
    sampInp.addEventListener("input", () => { state.samples = sampInp.value; });
    row(t("Samples"), sampInp);

    const actions = document.createElement("div");
    actions.className = "meshsize-actions";
    const computeBtn = document.createElement("button");
    computeBtn.className = "panel-btn";
    computeBtn.id = "lin-compute";
    computeBtn.textContent = state.busy ? t("Computing…") : t("Compute");
    computeBtn.disabled = state.busy;
    computeBtn.addEventListener("click", () => handlers.onCompute());
    actions.appendChild(computeBtn);

    const csvBtn = document.createElement("button");
    csvBtn.className = "panel-btn";
    csvBtn.id = "lin-export-csv";
    csvBtn.textContent = t("Export CSV");
    csvBtn.disabled = !state.linearizeReport;
    csvBtn.addEventListener("click", () => handlers.onExportCsv());
    actions.appendChild(csvBtn);
    container.appendChild(actions);

    if (state.summary && !state.linearizeReport) {
      container.appendChild(note(state.summary, state.isError));
    }

    const r = state.linearizeReport;
    if (r) {
      container.appendChild(
        note(
          `${r.variable}: L = ${fmt(r.length)}, ${r.covered}/${r.sampleCount} ${t("covered")}, ` +
          `${t("total max VM")} = ${fmt(r.totalMaxVonMises)}`
        )
      );
      const table = document.createElement("table");
      table.className = "flow-table";
      table.innerHTML =
        `<thead><tr><th>${t("Component")}</th><th>${t("von Mises")}</th><th>σxx</th><th>σyy</th><th>σzz</th></tr></thead>`;
      const tbody = document.createElement("tbody");
      const rows: Array<[string, number, readonly number[] | undefined]> = [
        [t("Membrane (M)"), r.membrane.vonMises, r.membrane.components],
        [t("Bending (B)"), r.bendingAtStart.vonMises, r.bendingAtStart.components],
        [t("M + B (A)"), r.membranePlusBendingStart.vonMises, r.membranePlusBendingStart.components],
        [t("M + B (B)"), r.membranePlusBendingEnd.vonMises, r.membranePlusBendingEnd.components],
        [t("Peak max (F)"), r.peakMaxVonMises, undefined],
      ];
      for (const [name, vm, comp] of rows) {
        const tr = document.createElement("tr");
        tr.innerHTML =
          `<td>${escapeHtml(name)}</td>` +
          `<td>${fmt(vm)}</td>` +
          `<td>${comp ? fmt(comp[0]) : "—"}</td>` +
          `<td>${comp ? fmt(comp[1]) : "—"}</td>` +
          `<td>${comp ? fmt(comp[2]) : "—"}</td>`;
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      container.appendChild(table);
    }
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => (
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;"
  ));
}
