/**
 * Load-case combination & envelope panel (roadmap item 54).
 *
 * Pure DOM in the `.meshsize-*` / `.series-toolbar` / `.ui-segments` chrome shared by the other
 * analysis panels. Definitions are persisted in `.kratosview.json` (`viewState.ts`); evaluated
 * fields are display-only overlays (`recoveredField`-style) that never mutate `hostModel` or
 * mark the document dirty.
 */

import { t } from "../src/parser/i18n/runtime";
import { glyph } from "../src/uiGlyphs";
import type {
  CombinationTerm,
  EnvelopeDef,
  EnvelopeMode,
  EnvelopeSource,
  LoadCombinationDef,
} from "../src/parser/loadCaseCombine";

export type CombinePanelMode = "combine" | "envelope";

export interface CombinePanelState {
  mode: CombinePanelMode;
  combinations: LoadCombinationDef[];
  envelopes: EnvelopeDef[];
  activeIndex: number;
  busy: boolean;
  summary?: string;
  isError?: boolean;
  linearityWarnings: string[];
  hasOverlay: boolean;
  /** Optional [min, max] range for the live factor sliders (default [-2, 2]). */
  sliderRange?: [number, number];
}

export interface CombinePanelHandlers {
  onClose(): void;
  onModeChange(mode: CombinePanelMode): void;
  onSelectIndex(idx: number): void;
  onNew(): void;
  onDelete(): void;
  onBrowseFile(rowIdx: number): void;
  onEvaluate(): void;
  onClear(): void;
  onChanged(): void;
  onSliderRangeChange?(range: [number, number]): void;
  onFactorSlide?(): void;
}

export function renderCombinePanel(
  container: HTMLElement,
  state: CombinePanelState,
  handlers: CombinePanelHandlers
): void {
  container.textContent = "";

  const header = document.createElement("div");
  header.className = "meshsize-header";
  const title = document.createElement("div");
  title.className = "meshsize-title";
  title.textContent = t("Load-case combination & envelope");
  header.appendChild(title);
  const closeBtn = document.createElement("button");
  closeBtn.className = "meshsize-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);
  container.appendChild(header);

  const banner = document.createElement("div");
  banner.className = "meshsize-summary";
  banner.textContent = t("Superposition holds for linear analyses only. Results are display-only.");
  container.appendChild(banner);

  // Mode switcher
  const segs = document.createElement("div");
  segs.className = "ui-segments";
  for (const [m, label] of [
    ["combine", t("Combination")],
    ["envelope", t("Envelope")],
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

  const list = state.mode === "combine" ? state.combinations : state.envelopes;
  const idx = Math.max(0, Math.min(state.activeIndex, list.length - 1));

  // Saved selector + New/Delete
  const selBar = document.createElement("div");
  selBar.className = "series-toolbar";
  const sel = document.createElement("select");
  sel.className = "field-select";
  sel.id = "combine-active-select";
  if (list.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = t("(none)");
    sel.appendChild(opt);
  } else {
    list.forEach((item, i) => {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = item.name;
      if (i === idx) opt.selected = true;
      sel.appendChild(opt);
    });
  }
  sel.addEventListener("change", () => handlers.onSelectIndex(Number(sel.value) || 0));
  selBar.appendChild(sel);

  const newBtn = document.createElement("button");
  newBtn.className = "panel-btn";
  newBtn.id = "combine-new";
  newBtn.textContent = t("New");
  newBtn.addEventListener("click", () => handlers.onNew());
  selBar.appendChild(newBtn);

  const delBtn = document.createElement("button");
  delBtn.className = "panel-btn";
  delBtn.id = "combine-delete";
  delBtn.textContent = t("Delete");
  delBtn.disabled = list.length === 0;
  delBtn.addEventListener("click", () => handlers.onDelete());
  selBar.appendChild(delBtn);
  container.appendChild(selBar);

  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "meshsize-summary";
    empty.textContent = t("Click New to define a load-case combination or envelope.");
    container.appendChild(empty);
    return;
  }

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

  if (state.mode === "combine") {
    const def = state.combinations[idx];
    const nameInp = document.createElement("input");
    nameInp.type = "text";
    nameInp.id = "combine-name";
    nameInp.className = "field-select";
    nameInp.value = def.name;
    nameInp.addEventListener("input", () => {
      def.name = nameInp.value;
      handlers.onChanged();
    });
    row(t("Name"), nameInp);

    const [sMin, sMax] = state.sliderRange ?? [-2, 2];
    const rangeBar = document.createElement("div");
    rangeBar.className = "series-toolbar";
    const rangeLbl = document.createElement("span");
    rangeLbl.className = "field-label";
    rangeLbl.textContent = t("Slider range");
    rangeBar.appendChild(rangeLbl);
    const minInp = document.createElement("input");
    minInp.type = "number";
    minInp.step = "any";
    minInp.className = "field-select";
    minInp.style.width = "56px";
    minInp.style.flex = "0 0 56px";
    minInp.value = String(sMin);
    minInp.title = t("Slider minimum");
    const maxInp = document.createElement("input");
    maxInp.type = "number";
    maxInp.step = "any";
    maxInp.className = "field-select";
    maxInp.style.width = "56px";
    maxInp.style.flex = "0 0 56px";
    maxInp.value = String(sMax);
    maxInp.title = t("Slider maximum");
    const updateRange = () => {
      const a = Number(minInp.value);
      const b = Number(maxInp.value);
      if (Number.isFinite(a) && Number.isFinite(b) && a < b) {
        handlers.onSliderRangeChange?.([a, b]);
        renderCombinePanel(container, { ...state, sliderRange: [a, b] }, handlers);
      }
    };
    minInp.addEventListener("change", updateRange);
    maxInp.addEventListener("change", updateRange);
    rangeBar.appendChild(minInp);
    rangeBar.appendChild(maxInp);
    container.appendChild(rangeBar);

    def.terms.forEach((term: CombinationTerm, rIdx: number) => {
      const termRow = document.createElement("div");
      termRow.className = "series-toolbar";
      const pathInp = document.createElement("input");
      pathInp.type = "text";
      pathInp.className = "field-select";
      pathInp.placeholder = t("Result file path…");
      pathInp.value = term.path;
      pathInp.addEventListener("input", () => {
        term.path = pathInp.value;
        handlers.onChanged();
      });
      termRow.appendChild(pathInp);

      const browseBtn = document.createElement("button");
      browseBtn.type = "button";
      browseBtn.className = "panel-btn";
      browseBtn.textContent = "…";
      browseBtn.title = t("Browse result file");
      browseBtn.addEventListener("click", () => handlers.onBrowseFile(rIdx));
      termRow.appendChild(browseBtn);

      const factorInp = document.createElement("input");
      factorInp.type = "number";
      factorInp.step = "any";
      factorInp.className = "field-select";
      factorInp.style.width = "64px";
      factorInp.style.flex = "0 0 64px";
      factorInp.value = String(term.factor);
      factorInp.title = t("Scale factor");

      const slider = document.createElement("input");
      slider.type = "range";
      slider.className = "combine-factor-slider";
      slider.min = String(sMin);
      slider.max = String(sMax);
      slider.step = String(Math.max(0.01, (sMax - sMin) / 200));
      slider.value = String(Math.min(sMax, Math.max(sMin, term.factor)));
      slider.style.flex = "1 1 80px";
      slider.title = t("Drag to adjust scale factor");
      slider.setAttribute("aria-label", `${t("Scale factor")} ${rIdx + 1}`);
      slider.addEventListener("input", () => {
        const n = Number(slider.value);
        if (Number.isFinite(n)) {
          term.factor = n;
          factorInp.value = String(Number(n.toPrecision(4)));
          handlers.onChanged();
          handlers.onFactorSlide?.();
        }
      });

      factorInp.addEventListener("input", () => {
        const n = Number(factorInp.value);
        if (Number.isFinite(n)) {
          term.factor = n;
          slider.value = String(Math.min(sMax, Math.max(sMin, n)));
          handlers.onChanged();
        }
      });
      termRow.appendChild(factorInp);

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "panel-btn";
      rmBtn.textContent = "×";
      rmBtn.disabled = def.terms.length <= 1;
      rmBtn.addEventListener("click", () => {
        def.terms.splice(rIdx, 1);
        handlers.onChanged();
        renderCombinePanel(container, state, handlers);
      });
      termRow.appendChild(rmBtn);
      container.appendChild(termRow);

      const sliderRow = document.createElement("div");
      sliderRow.className = "series-toolbar";
      sliderRow.appendChild(slider);
      container.appendChild(sliderRow);
    });

    const addTerm = document.createElement("button");
    addTerm.type = "button";
    addTerm.className = "panel-btn";
    addTerm.textContent = t("+ Add term");
    addTerm.addEventListener("click", () => {
      def.terms.push({ path: "", factor: 1 });
      handlers.onChanged();
      renderCombinePanel(container, state, handlers);
    });
    container.appendChild(addTerm);
  } else {
    const def = state.envelopes[idx];
    const nameInp = document.createElement("input");
    nameInp.type = "text";
    nameInp.id = "envelope-name";
    nameInp.className = "field-select";
    nameInp.value = def.name;
    nameInp.addEventListener("input", () => {
      def.name = nameInp.value;
      handlers.onChanged();
    });
    row(t("Name"), nameInp);

    const modeSel = document.createElement("select");
    modeSel.className = "field-select";
    modeSel.id = "envelope-mode";
    for (const [m, txt] of [
      ["max", t("Maximum")],
      ["min", t("Minimum")],
      ["absMax", t("Absolute maximum")],
    ] as const) {
      const opt = document.createElement("option");
      opt.value = m;
      opt.textContent = txt;
      if (def.mode === m) opt.selected = true;
      modeSel.appendChild(opt);
    }
    modeSel.addEventListener("change", () => {
      def.mode = modeSel.value as EnvelopeMode;
      handlers.onChanged();
    });
    row(t("Envelope"), modeSel);

    def.sources.forEach((src: EnvelopeSource, rIdx: number) => {
      const srcRow = document.createElement("div");
      srcRow.className = "series-toolbar";
      const pathInp = document.createElement("input");
      pathInp.type = "text";
      pathInp.className = "field-select";
      pathInp.placeholder = t("Result file path…");
      pathInp.value = src.path ?? src.combination ?? "";
      pathInp.addEventListener("input", () => {
        const val = pathInp.value.trim();
        if (state.combinations.some((c) => c.name === val)) {
          src.combination = val;
          delete src.path;
        } else {
          src.path = val;
          delete src.combination;
        }
        handlers.onChanged();
      });
      srcRow.appendChild(pathInp);

      const browseBtn = document.createElement("button");
      browseBtn.type = "button";
      browseBtn.className = "panel-btn";
      browseBtn.textContent = "…";
      browseBtn.title = t("Browse result file");
      browseBtn.addEventListener("click", () => handlers.onBrowseFile(rIdx));
      srcRow.appendChild(browseBtn);

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "panel-btn";
      rmBtn.textContent = "×";
      rmBtn.disabled = def.sources.length <= 1;
      rmBtn.addEventListener("click", () => {
        def.sources.splice(rIdx, 1);
        handlers.onChanged();
        renderCombinePanel(container, state, handlers);
      });
      srcRow.appendChild(rmBtn);
      container.appendChild(srcRow);
    });

    const addSrc = document.createElement("button");
    addSrc.type = "button";
    addSrc.className = "panel-btn";
    addSrc.textContent = t("+ Add source");
    addSrc.addEventListener("click", () => {
      def.sources.push({ path: "" });
      handlers.onChanged();
      renderCombinePanel(container, state, handlers);
    });
    container.appendChild(addSrc);
  }

  const actions = document.createElement("div");
  actions.className = "meshsize-actions";
  const evalBtn = document.createElement("button");
  evalBtn.className = "panel-btn";
  evalBtn.id = "combine-evaluate";
  evalBtn.textContent = state.busy ? t("Evaluating…") : t("Evaluate");
  evalBtn.disabled = state.busy;
  evalBtn.addEventListener("click", () => handlers.onEvaluate());
  actions.appendChild(evalBtn);

  const clearBtn = document.createElement("button");
  clearBtn.className = "panel-btn";
  clearBtn.id = "combine-clear";
  clearBtn.textContent = t("Clear");
  clearBtn.disabled = !state.hasOverlay;
  clearBtn.addEventListener("click", () => handlers.onClear());
  actions.appendChild(clearBtn);
  container.appendChild(actions);

  for (const w of state.linearityWarnings) {
    const warn = document.createElement("div");
    warn.className = "meshsize-summary wt-warn";
    warn.textContent = w;
    container.appendChild(warn);
  }
  if (state.summary) {
    const msg = document.createElement("div");
    msg.className = "meshsize-summary" + (state.isError ? " flow-error" : "");
    msg.textContent = state.summary;
    container.appendChild(msg);
  }
}
