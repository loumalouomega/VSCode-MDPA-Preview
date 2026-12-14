// Floating panel for the Local axes action: three flat-coloured arrows per
// element (local x red, y green, z blue) — beam frames from Kratos' own rules
// (LOCAL_AXIS_2 element data, else the default rule rotated by ANG_ROT) and
// shell frames from the face geometry. Pure DOM — mirrors beamPanel.ts down
// to reusing the .meshsize-* chrome.
//
// Display-only: the arrows are a render copy; the model is untouched. Anchors
// are decimated on a uniform grid to a stated cap, first per cell.

import { t } from "../src/parser/i18n/runtime";
import { glyph } from "../src/uiGlyphs";
import { fmt, sectionLabel } from "./panelWidgets";

export interface AxesPanelState {
  enabled: boolean;
  /** Arrow length in model units. */
  size: number;
  /** Suggested size (2% of the bounding diagonal). */
  suggested: number;
  /** Draw beam frames. */
  showBeams: boolean;
  /** Draw shell face frames. */
  showShells: boolean;
}

export interface AxesPanelInfo {
  /** Frame anchors available before decimation (beams + shells). */
  anchors: number;
  /** Anchors actually drawn (after the cap). */
  drawn: number;
  /** The decimation cap. */
  cap: number;
  /** Beam cells with no resolvable frame (missing node or zero length). */
  unresolvable: number;
}

export interface AxesPanelHandlers {
  onClose(): void;
  onToggle(): void;
  onSize(v: number): void;
  onShowBeams(): void;
  onShowShells(): void;
  onFrame(): void;
}

export function renderAxesPanel(
  container: HTMLElement,
  info: AxesPanelInfo,
  state: AxesPanelState,
  handlers: AxesPanelHandlers
): void {
  container.textContent = "";

  const header = document.createElement("div");
  header.className = "meshsize-header";
  const title = document.createElement("div");
  title.className = "meshsize-title";
  title.textContent = t("Local axes");
  header.appendChild(title);
  const closeBtn = document.createElement("button");
  closeBtn.className = "meshsize-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);
  container.appendChild(header);

  if (info.anchors === 0) {
    const empty = document.createElement("div");
    empty.className = "meshsize-summary";
    empty.textContent = t("No beam or shell elements to take axes from.");
    container.appendChild(empty);
    return;
  }

  const summary = document.createElement("div");
  summary.className = "meshsize-summary";
  summary.textContent = `X red · Y green · Z blue — ${info.drawn.toLocaleString()} of ${info.anchors.toLocaleString()} anchors (cap ${info.cap.toLocaleString()})`;
  container.appendChild(summary);

  const toggleRow = document.createElement("div");
  toggleRow.className = "meshsize-actions";
  const toggle = document.createElement("button");
  toggle.className = "panel-btn";
  toggle.textContent = t("Show axes");
  toggle.classList.toggle("active", state.enabled);
  toggle.addEventListener("click", () => handlers.onToggle());
  toggleRow.appendChild(toggle);
  const frame = document.createElement("button");
  frame.className = "panel-btn";
  frame.textContent = t("Frame");
  frame.addEventListener("click", () => handlers.onFrame());
  toggleRow.appendChild(frame);
  container.appendChild(toggleRow);

  container.appendChild(sectionLabel("Include"));
  const kindRow = document.createElement("div");
  kindRow.className = "meshsize-actions";
  for (const [label, on, action] of [
    ["Beams", state.showBeams, handlers.onShowBeams],
    ["Shells", state.showShells, handlers.onShowShells],
  ] as const) {
    const btn = document.createElement("button");
    btn.className = "panel-btn";
    btn.textContent = t(label);
    btn.classList.toggle("active", on);
    btn.addEventListener("click", () => action());
    kindRow.appendChild(btn);
  }
  container.appendChild(kindRow);

  container.appendChild(sectionLabel("Size"));
  const row = document.createElement("div");
  row.className = "field-row";
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = t("Arrow length");
  l.title = t("Arrow length in model units.");
  row.appendChild(l);
  const input = document.createElement("input");
  input.type = "number";
  input.className = "field-select";
  input.min = "0";
  input.step = String(Math.max(state.suggested / 10, 1e-12));
  input.value = String(state.size);
  input.title = l.title;
  const commit = (): void => {
    const v = Number(input.value);
    if (Number.isFinite(v) && v > 0) handlers.onSize(v);
    else input.value = String(state.size);
  };
  input.addEventListener("change", commit);
  input.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Enter") commit();
  });
  row.appendChild(input);
  container.appendChild(row);

  const hint = document.createElement("div");
  hint.className = "meshsize-summary";
  hint.textContent = t("Suggested {v} — 2% of the bounding diagonal.", { v: fmt(state.suggested) });
  container.appendChild(hint);

  if (info.unresolvable > 0) {
    const warn = document.createElement("div");
    warn.className = "meshsize-summary";
    warn.textContent = t("{n} beam cells have no resolvable frame (missing node or zero length).", { n: info.unresolvable });
    container.appendChild(warn);
  }
}
