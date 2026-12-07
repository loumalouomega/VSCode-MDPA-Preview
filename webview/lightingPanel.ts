// Floating panel for Advanced ▸ Lighting…: global specular/ambient/diffuse
// balance + backface culling, applied to every current and future actor.
// Pure DOM, mirrors qualityPanel.ts.

import { t } from "../src/parser/i18n/runtime";
import { glyph } from "../src/uiGlyphs";
import { DEFAULT_LIGHT_SPEC, type LightMode, type LightSpec } from "../src/parser/render/lightMode";

export interface LightingState {
  specular: number; // 0..1
  ambient: number; // 0..1
  diffuse: number; // 0..1
  cullBackFace: boolean;
  /** Smooth shading from averaged point normals (display only). */
  smoothShading: boolean;
  /** Feature angle (degrees) for smooth shading; 180 averages every cell at a point. */
  smoothAngle: number;
  /** Where the light sits (headlight = follows the camera). */
  light: LightSpec;
}

export const DEFAULT_LIGHTING_STATE: LightingState = {
  specular: 0,
  ambient: 0.3,
  diffuse: 0.7,
  cullBackFace: false,
  smoothShading: false,
  smoothAngle: 30,
  light: { ...DEFAULT_LIGHT_SPEC },
};

export interface LightingPanelOptions {
  /** The backend honours smoothShading (caps.displayFilters). */
  displayFilters: boolean;
  /** The backend honours light modes (caps.lightModes). */
  lightModes?: boolean;
  /** Curved quadratic-cell detail 0 (off) to 3, with its handler; omitted hides the row. */
  curvedLevel?: number;
  onCurvedLevel?(level: number): void;
}

export interface LightingPanelHandlers {
  onClose(): void;
  onChange(state: LightingState): void;
  onReset(): void;
  /** A light-angle slider moved: apply live without re-rendering the panel (keeps the drag). */
  onLightAngle?(light: LightSpec): void;
}

function slider(
  label: string,
  value: number,
  onInput: (v: number) => void
): HTMLElement {
  const row = document.createElement("div");
  row.className = "field-row";
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = label;
  row.appendChild(l);
  const input = document.createElement("input");
  input.type = "range";
  input.className = "field-slider";
  input.min = "0";
  input.max = "1";
  input.step = "0.05";
  input.value = String(value);
  const valEl = document.createElement("span");
  valEl.className = "field-slider-value";
  valEl.textContent = value.toFixed(2);
  input.addEventListener("input", () => {
    const v = Number(input.value);
    valEl.textContent = v.toFixed(2);
    onInput(v);
  });
  row.appendChild(input);
  row.appendChild(valEl);
  return row;
}

export function renderLightingPanel(
  container: HTMLElement,
  state: LightingState,
  handlers: LightingPanelHandlers,
  options: LightingPanelOptions = { displayFilters: false }
): void {
  container.textContent = "";

  const header = document.createElement("div");
  header.className = "field-header";
  const title = document.createElement("div");
  title.className = "field-title";
  title.textContent = t("Lighting");
  header.appendChild(title);
  const closeBtn = document.createElement("button");
  closeBtn.className = "field-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);
  container.appendChild(header);

  container.appendChild(
    slider("Specular", state.specular, (v) => handlers.onChange({ ...state, specular: v }))
  );
  container.appendChild(
    slider("Ambient", state.ambient, (v) => handlers.onChange({ ...state, ambient: v }))
  );
  container.appendChild(
    slider("Diffuse", state.diffuse, (v) => handlers.onChange({ ...state, diffuse: v }))
  );

  const cullLabel = document.createElement("label");
  cullLabel.className = "edit-check";
  const cullCk = document.createElement("input");
  cullCk.type = "checkbox";
  cullCk.checked = state.cullBackFace;
  cullCk.addEventListener("change", () =>
    handlers.onChange({ ...state, cullBackFace: cullCk.checked })
  );
  cullLabel.appendChild(cullCk);
  cullLabel.appendChild(document.createTextNode("Cull back faces"));
  cullLabel.title = t("Hide the inside surface of a shell — helps spot an inverted (flipped) element");
  container.appendChild(cullLabel);

  if (options.displayFilters) {
    const smoothLabel = document.createElement("label");
    smoothLabel.className = "edit-check";
    const smoothCk = document.createElement("input");
    smoothCk.type = "checkbox";
    smoothCk.checked = state.smoothShading;
    smoothCk.addEventListener("change", () => handlers.onChange({ ...state, smoothShading: smoothCk.checked }));
    smoothLabel.appendChild(smoothCk);
    smoothLabel.appendChild(document.createTextNode("Smooth shading"));
    smoothLabel.title =
      "Shade with point normals averaged across faces that meet at less than the feature angle, so hard edges of a mechanical part stay crisp while curved surfaces look smooth";
    container.appendChild(smoothLabel);
    if (state.smoothShading) {
      const arow = document.createElement("div");
      arow.className = "field-row";
      const al = document.createElement("label");
      al.className = "field-label";
      al.textContent = t("Feature angle");
      arow.appendChild(al);
      const range = document.createElement("input");
      range.type = "range";
      range.min = "5";
      range.max = "180";
      range.step = "5";
      range.value = String(state.smoothAngle);
      const readout = document.createElement("span");
      readout.textContent = `${state.smoothAngle}°`;
      range.title = t("Faces meeting at a sharper angle keep a crisp edge. 180° averages every face at a point (the old behaviour)");
      range.addEventListener("input", () => { readout.textContent = `${range.value}°`; });
      range.addEventListener("change", () => handlers.onChange({ ...state, smoothAngle: Number(range.value) }));
      arow.appendChild(range);
      arow.appendChild(readout);
      container.appendChild(arow);
    }
  }

  if (options.onCurvedLevel) {
    const crow = document.createElement("div");
    crow.className = "field-row";
    const cl = document.createElement("label");
    cl.className = "field-label";
    cl.textContent = t("Curved cells");
    crow.appendChild(cl);
    const csel = document.createElement("select");
    csel.title = t("Draw quadratic cells with their mid-side nodes. Display only: the stored cells and every export are unchanged");
    [["0", "Off"], ["1", "2 segments"], ["2", "4 segments"], ["3", "8 segments"]].forEach(([v, text]) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = t(text);
      csel.appendChild(o);
    });
    csel.value = String(options.curvedLevel ?? 0);
    csel.addEventListener("change", () => options.onCurvedLevel!(Number(csel.value)));
    crow.appendChild(csel);
    container.appendChild(crow);
  }

  if (options.lightModes) {
    const row = document.createElement("div");
    row.className = "field-row";
    const l = document.createElement("label");
    l.className = "field-label";
    l.textContent = t("Light source");
    row.appendChild(l);
    const sel = document.createElement("select");
    sel.className = "field-select";
    const modes: [LightMode, string][] = [
      ["headlight", "Headlight (follows camera)"],
      ["scene", "Fixed in the scene"],
      ["positional", "Point light"],
    ];
    for (const [value, text] of modes) {
      const o = document.createElement("option");
      o.value = value;
      o.textContent = text;
      o.selected = state.light.mode === value;
      sel.appendChild(o);
    }
    sel.addEventListener("change", () =>
      handlers.onChange({ ...state, light: { ...state.light, mode: sel.value as LightMode } })
    );
    row.appendChild(sel);
    container.appendChild(row);
    if (state.light.mode !== "headlight") {
      const angle = (label: string, value: number, min: number, max: number, set: (v: number) => LightSpec) => {
        const r = document.createElement("div");
        r.className = "field-row";
        const al = document.createElement("label");
        al.className = "field-label";
        al.textContent = label;
        r.appendChild(al);
        const input = document.createElement("input");
        input.type = "range";
        input.className = "field-slider";
        input.min = String(min);
        input.max = String(max);
        input.step = "5";
        input.value = String(value);
        const ve = document.createElement("span");
        ve.className = "field-slider-value";
        ve.textContent = `${value}°`;
        input.addEventListener("input", () => {
          ve.textContent = `${input.value}°`;
          handlers.onLightAngle?.(set(Number(input.value)));
        });
        r.appendChild(input);
        r.appendChild(ve);
        container.appendChild(r);
      };
      angle("Azimuth", Math.round(state.light.azimuth), 0, 360, (v) => ({ ...state.light, azimuth: v }));
      angle("Elevation", Math.round(state.light.elevation), -90, 90, (v) => ({ ...state.light, elevation: v }));
    }
  }

  const resetBtn = document.createElement("button");
  resetBtn.className = "inspect-frame-btn";
  resetBtn.textContent = t("Reset to defaults");
  resetBtn.addEventListener("click", () => handlers.onReset());
  container.appendChild(resetBtn);
}
