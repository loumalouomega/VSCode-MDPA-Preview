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
  /** Factor sliders move the colours: the term results are in memory and unchanged. */
  live?: boolean;
  sliderMin: number;
  sliderMax: number;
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
  onSlideStart(): void;
  onSlide(): void;
  onSlideEnd(): void;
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
      slider.className = "combine-slider";
      slider.min = String(state.sliderMin);
      slider.max = String(state.sliderMax);
      slider.step = String((state.sliderMax - state.sliderMin) / 200);
      slider.value = String(term.factor);
      slider.disabled = !state.live;
      slider.title = state.live ? t("Drag to change the factor") : t("Press Evaluate to use the slider");
      slider.setAttribute("aria-label", t("Factor of result {n}", { n: rIdx + 1 }));
      slider.addEventListener("input", () => {
        handlers.onSlideStart();
        term.factor = Math.round(Number(slider.value) * 1000) / 1000;
        factorInp.value = String(term.factor);
        handlers.onSlide();
      });
      slider.addEventListener("change", () => handlers.onSlideEnd());
      factorInp.addEventListener("input", () => {
        const n = Number(factorInp.value);
        if (Number.isFinite(n)) {
          term.factor = n;
          slider.value = String(n);
          handlers.onChanged();
          handlers.onSlide();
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
      container.appendChild(slider);
    });

    const rangeBar = document.createElement("div");
    rangeBar.className = "series-toolbar";
    const rangeLabel = document.createElement("label");
    rangeLabel.className = "field-label";
    rangeLabel.textContent = t("Slider range");
    rangeBar.appendChild(rangeLabel);
    for (const [key, name] of [["sliderMin", t("Lowest factor")], ["sliderMax", t("Highest factor")]] as const) {
      const inp = document.createElement("input");
      inp.type = "number";
      inp.step = "any";
      inp.className = "field-select";
      inp.value = String(state[key]);
      inp.setAttribute("aria-label", name);
      inp.title = name;
      inp.addEventListener("change", () => {
        const n = Number(inp.value);
        const min = key === "sliderMin" ? n : state.sliderMin;
        const max = key === "sliderMax" ? n : state.sliderMax;
        if (Number.isFinite(n) && min < max) state[key] = n;
        renderCombinePanel(container, state, handlers);
      });
      rangeBar.appendChild(inp);
    }
    container.appendChild(rangeBar);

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
