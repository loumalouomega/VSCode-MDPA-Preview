// Floating panel for the Shell sections action: extrudes Elements-kind surface
// cells whose Properties declare THICKNESS into solid slabs, offset by
// SHELL_OFFSET. Pure DOM — mirrors spherePanel.ts/beamPanel.ts, down to
// reusing the .meshsize-* chrome.
//
// Display-only: the slab is a render copy (quadratic cells prism over their
// corner nodes); the model, its writers and its ids are untouched. A mesh with
// no THICKNESS shows no control beyond the empty note.

import { t } from "../src/parser/i18n/runtime";
import { glyph } from "../src/uiGlyphs";
import { colormapRow, fmt, legend, sectionLabel } from "./panelWidgets";

export interface ShellPanelState {
  enabled: boolean;
  /** Multiplier on thickness and offset (default 1 — faces measure t apart). */
  exaggeration: number;
}

export interface ShellPanelInfo {
  /** Surface cells extruded (Elements-kind, THICKNESS > 0). */
  cells: number;
  /** Shell cells skipped for a missing node. */
  skipped: number;
  /** Distinct Properties ids carrying the thickness. */
  properties: number[];
  /** Thickness range actually drawn. */
  thicknessMin: number;
  thicknessMax: number;
}

export interface ShellPanelHandlers {
  onClose(): void;
  onToggle(): void;
  onExaggeration(v: number): void;
  onFrame(): void;
}

export function renderShellPanel(
  container: HTMLElement,
  info: ShellPanelInfo,
  state: ShellPanelState,
  handlers: ShellPanelHandlers
): void {
  container.textContent = "";

  const header = document.createElement("div");
  header.className = "meshsize-header";
  const title = document.createElement("div");
  title.className = "meshsize-title";
  title.textContent = t("Shell sections");
  header.appendChild(title);
  const closeBtn = document.createElement("button");
  closeBtn.className = "meshsize-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);
  container.appendChild(header);

  if (info.cells === 0) {
    const empty = document.createElement("div");
    empty.className = "meshsize-summary";
    empty.textContent = t("No shell surface with THICKNESS in this mesh.");
    container.appendChild(empty);
    return;
  }

  const summary = document.createElement("div");
  summary.className = "meshsize-summary";
  summary.textContent =
    `${info.cells.toLocaleString()} shell ${info.cells === 1 ? "face" : "faces"}` +
    ` (thickness ${fmt(info.thicknessMin)} … ${fmt(info.thicknessMax)})`;
  container.appendChild(summary);

  const toggleRow = document.createElement("div");
  toggleRow.className = "meshsize-actions";
  const toggle = document.createElement("button");
  toggle.className = "panel-btn";
  toggle.textContent = t("Show slabs");
  toggle.classList.toggle("active", state.enabled);
  toggle.addEventListener("click", () => handlers.onToggle());
  toggleRow.appendChild(toggle);
  const frame = document.createElement("button");
  frame.className = "panel-btn";
  frame.textContent = t("Frame");
  frame.addEventListener("click", () => handlers.onFrame());
  toggleRow.appendChild(frame);
  container.appendChild(toggleRow);

  container.appendChild(sectionLabel("Size"));

  const row = document.createElement("div");
  row.className = "field-row";
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = t("Exaggeration");
  l.title = t("Multiplier on thickness and offset. At 1 the drawn faces measure exactly THICKNESS apart; the offset follows SHELL_OFFSET.");
  row.appendChild(l);
  const input = document.createElement("input");
  input.type = "number";
  input.className = "field-select";
  input.min = "0";
  input.step = "0.1";
  input.value = String(state.exaggeration);
  input.title = l.title;
  const commit = (): void => {
    const v = Number(input.value);
    if (Number.isFinite(v) && v > 0) handlers.onExaggeration(v);
    else input.value = String(state.exaggeration);
  };
  input.addEventListener("change", commit);
  input.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Enter") commit();
  });
  row.appendChild(input);
  container.appendChild(row);

  const note = document.createElement("div");
  note.className = "meshsize-summary";
  note.textContent =
    "Display only: extrusion follows the cell winding, so a reversed element shows its slab flipped.";
  container.appendChild(note);
}
