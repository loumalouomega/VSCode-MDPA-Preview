/**
 * The Mode animation panel (roadmap item 48, viewer half): sweeps a vector field as a mode shape
 * (`scale · sin φ · mode`) and offers amplitude / phase / real / imaginary / value-at-phase views of
 * real+imaginary field pairs.
 *
 * Pure DOM in the `.meshsize-*` chrome the other analysis panels share. It computes nothing: the
 * maths is `src/parser/render/modeAnimation.ts` and `main.ts` owns the state. Display only — nothing
 * here enters the operation history, the saved mesh or an export.
 */

import { t } from "../src/parser/i18n/runtime";
import { glyph } from "../src/uiGlyphs";
import { COMPLEX_NAME_RULES, type ComplexPair, type ComplexView } from "../src/parser/render/modeAnimation";

export interface ModePanelState {
  /** Deformable vector fields (Nodal, 2+ components). */
  vectors: string[];
  vector: string;
  on: boolean;
  playing: boolean;
  /** Frames per period (also the recorder's frame count). */
  frames: number;
  /** Radians, 0..2π. */
  phase: number;
  /** Frequency / eigenvalue text from the frame label, when it states one. */
  frequency?: string;
  /** Complex pairs found by the listed name rules; empty = no complex control. */
  pairs: ComplexPair[];
  pair: string;
  view: ComplexView | "";
  message?: string;
}

export interface ModePanelHandlers {
  onClose(): void;
  onToggle(on: boolean): void;
  onVector(name: string): void;
  onPlay(playing: boolean): void;
  onFrames(n: number): void;
  onPhase(phase: number): void;
  onPair(base: string, view: ComplexView | ""): void;
}

const VIEW_LABELS: [ComplexView, string][] = [
  ["amplitude", "Amplitude"],
  ["phase", "Phase"],
  ["real", "Real"],
  ["imaginary", "Imaginary"],
  ["atPhase", "Value at phase φ"],
];

/** Cheap refresh used on every animation tick; never rebuilds the panel (a focused control keeps focus). */
export function updateModePhase(container: HTMLElement, phase: number): void {
  const slider = container.querySelector<HTMLInputElement>("#mode-phase");
  if (slider) slider.value = String(Math.round((phase * 180) / Math.PI));
  const readout = container.querySelector<HTMLElement>("#mode-phase-readout");
  if (readout) readout.textContent = `${Math.round((phase * 180) / Math.PI)}°`;
}

export function renderModeAnimationPanel(container: HTMLElement, state: ModePanelState, handlers: ModePanelHandlers): void {
  container.textContent = "";

  const header = document.createElement("div");
  header.className = "meshsize-header";
  const title = document.createElement("div");
  title.className = "meshsize-title";
  title.textContent = t("Mode animation");
  header.appendChild(title);
  const closeBtn = document.createElement("button");
  closeBtn.className = "meshsize-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);
  container.appendChild(header);

  const note = (text: string): HTMLElement => {
    const el = document.createElement("div");
    el.className = "meshsize-summary";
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

  if (state.vectors.length === 0 && state.pairs.length === 0) {
    container.appendChild(note(t("This mesh has no Nodal vector field to animate and no real/imaginary pair.")));
    return;
  }

  if (state.vectors.length > 0) {
    const sel = document.createElement("select");
    sel.className = "field-select";
    sel.id = "mode-vector";
    for (const v of state.vectors) {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      if (v === state.vector) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.addEventListener("change", () => handlers.onVector(sel.value));
    row(t("Mode shape"), sel);

    const on = document.createElement("input");
    on.type = "checkbox";
    on.id = "mode-on";
    on.checked = state.on;
    on.addEventListener("change", () => handlers.onToggle(on.checked));
    row(t("Show as mode shape"), on);

    const frames = document.createElement("input");
    frames.type = "number";
    frames.id = "mode-frames";
    frames.className = "field-select";
    frames.min = "4";
    frames.max = "240";
    frames.step = "1";
    frames.value = String(state.frames);
    frames.addEventListener("change", () => handlers.onFrames(Number(frames.value)));
    row(t("Frames per period"), frames);

    const phase = document.createElement("input");
    phase.type = "range";
    phase.id = "mode-phase";
    phase.min = "0";
    phase.max = "360";
    phase.step = "1";
    phase.value = String(Math.round((state.phase * 180) / Math.PI));
    phase.disabled = !state.on;
    phase.addEventListener("input", () => handlers.onPhase((Number(phase.value) * Math.PI) / 180));
    const readout = document.createElement("span");
    readout.id = "mode-phase-readout";
    readout.textContent = `${phase.value}°`;
    const wrap = document.createElement("span");
    wrap.append(phase, readout);
    row(t("Phase φ"), wrap);

    const actions = document.createElement("div");
    actions.className = "meshsize-actions";
    const play = document.createElement("button");
    play.className = "panel-btn";
    play.id = "mode-play";
    play.textContent = state.playing ? t("Pause") : t("Play");
    play.disabled = !state.on;
    play.addEventListener("click", () => handlers.onPlay(!state.playing));
    actions.appendChild(play);
    container.appendChild(actions);

    container.appendChild(note(state.frequency ? t("Frequency: {value}", { value: state.frequency }) : t("Frequency: not stated by this result's label.")));
  }

  // A real-only result shows no complex control at all.
  if (state.pairs.length > 0) {
    const pair = document.createElement("select");
    pair.className = "field-select";
    pair.id = "mode-pair";
    for (const p of state.pairs) {
      const opt = document.createElement("option");
      opt.value = p.base;
      opt.textContent = `${p.base} (${p.real} + i·${p.imag})`;
      if (p.base === state.pair) opt.selected = true;
      pair.appendChild(opt);
    }
    const view = document.createElement("select");
    view.className = "field-select";
    view.id = "mode-view";
    const none = document.createElement("option");
    none.value = "";
    none.textContent = t("None");
    view.appendChild(none);
    for (const [v, label] of VIEW_LABELS) {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = t(label);
      if (v === state.view) opt.selected = true;
      view.appendChild(opt);
    }
    const apply = (): void => handlers.onPair(pair.value, view.value as ComplexView | "");
    pair.addEventListener("change", apply);
    view.addEventListener("change", apply);
    row(t("Complex pair"), pair);
    row(t("Derived view"), view);
    container.appendChild(
      note(t("Pairs follow these name rules only: {rules}.", { rules: COMPLEX_NAME_RULES.map(([re, im]) => `${re}/${im}`).join(", ") }))
    );
  }

  if (state.message) container.appendChild(note(state.message));
}
