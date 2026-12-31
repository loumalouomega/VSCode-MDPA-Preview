// Floating panel for field visualization: a variable selector, a set of
// independently-toggleable mode buttons (contour, quiver, isosurface, deformed
// shape, threshold — combinable), a colormap dropdown with a live legend, and
// the mode-specific controls (isosurface values, quiver scale, deformation
// field + scale, color-range / component / log / bands, threshold window).
// Pure DOM — mirrors qualityPanel.ts. Scalar semantics (component selection,
// range, log/banded stops) are pure helpers from src/parser/fieldScalars.ts;
// threshold cell selection is src/parser/thresholdCells.ts.

import { displayAlternatives, displayScaleFor, labelWithUnit } from "../src/parser/fieldDimensions";
import { FieldInfo, isDeformable, rangeForComponent } from "./fieldData";
import { COLORMAPS, getColormap } from "./colormaps";
import { colormapSelectControl, legendFromStops } from "./panelWidgets";
import { TOOLBAR_ICONS } from "../src/toolbarIcons";
import { glyph } from "../src/uiGlyphs";
import { t } from "../src/parser/i18n/runtime";
import {
  FieldComponent,
  canLogScale,
  componentLabel,
  clampComponent,
  fieldComponents,
  effectiveRange,
  resolveColorRange,
  isConstantRange,
  legendTicks,
  transformStops,
} from "../src/parser/fieldScalars";
import { rangeValue, shortNumber } from "../src/parser/rangeText";
import { ThresholdRule } from "../src/parser/thresholdCells";
import { outsideCounts } from "../src/parser/fieldHistogram";
import { computeFieldHistogramW as computeFieldHistogram } from "./wasmCore";
import { setupChartCanvas } from "./panelWidgets";
import { FieldMode, GaussDisplayMode, ScalarBarOrientation } from "../src/parser/paneView";
import {
  CONCRETE_FIELD_LABELS,
  CONCRETE_TENSOR_FIELDS,
  ConcreteTensorField,
  TENSOR_INVARIANT_LABELS,
  TensorConcreteParams,
  VIEWER_TENSOR_INVARIANTS,
  ViewerTensorChoice,
} from "../src/parser/tensorInvariants";

// Defined in the pure src/parser/paneView.ts (which holds the per-pane field
// state and cannot import a DOM module) and re-exported here unchanged, so no
// import site moved — the src/parser/opLabels.ts arrangement.
export type { FieldMode, GaussDisplayMode, ScalarBarOrientation };

export interface FrameTransformForm {
  type: "off" | "cartesian" | "cylindrical";
  origin: string;
  xAxis: string;
  yAxis: string;
  axis: string;
  layout: string;
}

export interface FieldPanelState {
  infos: FieldInfo[];
  selectedKey: string;
  /** The set of currently-active modes (combinable). */
  modes: Set<FieldMode>;
  colormap: string;
  /** Which scalar of a vector field drives contour/iso/threshold. */
  component: FieldComponent;
  /** User-entered [min,max] override; undefined = use the field's data range. */
  rangeOverride?: [number, number];
  log: boolean;
  /** Discrete color bands; 0 = continuous. */
  bands: number;
  scalarBar: boolean;
  /** Layout of the in-scene scalar bar, when shown. */
  scalarBarOrientation: ScalarBarOrientation;
  /** One or more iso values (evenly spaced by default; user-editable). */
  isoValues: number[];
  scale: number; // quiver arrow scale
  /** The vector field driving the deformation (own selector, may differ from the coloring field). */
  deformKey: string;
  deformScale: number;
  /** Auto deformation scale is driving `deformScale` (vector displacement only). */
  deformAuto: boolean;
  /** Draw the base layers' edges at the original coordinates while deformed (roadmap item 90). */
  deformOutline: boolean;
  symmetric?: boolean;
  showExtremes?: boolean;
  extremes?: { min: { value: number; id: number }; max: { value: number; id: number } };
  hasVolume: boolean; // mesh has volume cells (isosurface produces surfaces, else iso-lines)
  /** [lo,hi] window of cells to show; undefined = the full effective range (everything passes). */
  thresholdRange?: [number, number];
  /** Nodal fields only: does a cell need every node in range, or just one? */
  thresholdRule: ThresholdRule;
  /** Derived tensor invariant for symmetric tensor fields ("raw" uses raw components). */
  tensorInvariant?: ViewerTensorChoice | "raw";
  /** Optional cylindrical coordinate transform axis for tensor fields. */
  tensorCylindrical?: "none" | "x" | "y" | "z";
  /** Parameters for reinforcement demand and Mohr-Coulomb stress (roadmap item 126). */
  tensorConcrete?: TensorConcreteParams;
  /**
   * "Pane 2 of 4" while the split view is showing more than one viewport —
   * the panel edits the FOCUSED pane, so it has to say which one that is.
   * Undefined in a single-pane layout, where the question does not arise.
   */
  paneLabel?: string;
  /** Display unit label for coloring/legends/inputs; undefined = the field's own unit. View-only. */
  displayUnit?: string;
  /** Display mode when viewing an integration-point field (roadmap item 47). */
  gaussDisplayMode?: GaussDisplayMode;
  /** Minimized to just the header — everything below it is skipped. */
  collapsed: boolean;
  /** User coordinate frame form (roadmap item 97, display-only). */
  frameForm: FrameTransformForm;
  frameError?: string;
  frameActiveKey?: string;
}

export interface FieldPanelHandlers {
  onClose(): void;
  /** Toggle between minimized (header only) and the full panel. */
  onToggleCollapse(): void;
  onSelectVariable(key: string): void;
  onToggleMode(mode: FieldMode): void;
  onSelectColormap(name: string): void;
  onSelectComponent(c: FieldComponent): void;
  onSelectTensorInvariant(inv: ViewerTensorChoice | "raw"): void;
  onSelectTensorCylindrical(axis: "none" | "x" | "y" | "z"): void;
  onTensorConcreteChange?(params: TensorConcreteParams): void;
  onSelectDisplayUnit(unit: string | undefined): void;
  onSelectGaussDisplayMode?(mode: GaussDisplayMode): void;
  onRangeOverride(range: [number, number] | undefined): void;
  onLog(v: boolean): void;
  onBands(n: number): void;
  onScalarBar(v: boolean): void;
  onScalarBarOrientation(orientation: ScalarBarOrientation): void;
  onIsoValues(values: number[]): void;
  onIsoCount(count: number): void;
  onScale(v: number): void;
  onSelectDeformField(key: string): void;
  onDeformScale(v: number): void;
  onDeformAuto(on: boolean): void;
  onDeformOutline(on: boolean): void;
  onSymmetric(on: boolean): void;
  onShowExtremes(on: boolean): void;
  onGoToExtreme(which: "min" | "max"): void;
  onThresholdRange(range: [number, number] | undefined): void;
  onThresholdRule(rule: ThresholdRule): void;
  onFrameType(type: FrameTransformForm["type"]): void;
  onFrameInput(field: "origin" | "xAxis" | "yAxis" | "axis" | "layout", value: string): void;
  onApplyFrameTransform(): void;
  onClearFrameTransform(): void;
  /** Push this pane's whole field setup onto every other pane. */
  onCopyToAllPanes(): void;
  /** Scroll the Variables sidebar section to the selected field's row. */
  onRevealVariable(key: string): void;
  /** Open the Plots pane on a histogram of the selected field and component. */
  onPlotField(): void;
  /**
   * Export what the panel is showing as a mesh FILE: the isosurface(s) at the
   * current values, the threshold region with original ids, or that region's
   * boundary surface. The host derives it (see src/parser/deriveMesh.ts).
   */
  onExportDerived(what: "isosurface" | "threshold" | "thresholdSkin"): void;
}

function fmt(v: number): string {
  if (!Number.isFinite(v)) return "–";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1000 || a < 0.01) return v.toExponential(2);
  return v.toFixed(3);
}

function selectedInfo(state: FieldPanelState): FieldInfo | undefined {
  return state.infos.find((i) => i.key === state.selectedKey);
}

function vectorInfos(state: FieldPanelState): FieldInfo[] {
  return state.infos.filter((i) => i.isVector);
}

const exactLimits = new WeakMap<HTMLInputElement, number>();
function showLimit(input: HTMLInputElement, value: number): void {
  exactLimits.set(input, value);
  input.value = shortNumber(value);
  input.title = String(value);
}
function readLimit(input: HTMLInputElement): number {
  return rangeValue(input.value, exactLimits.get(input));
}

// The component selector only applies to contour/iso (quiver always colors by
// magnitude); when neither of those modes is active, the legend/range must
// describe what's actually drawn — magnitude — even if a component was picked
// during an earlier contour session. Takes just the two fields it needs so
// main.ts can call it against its own `fieldState` without building a full
// FieldPanelState.
export function activeComponent(state: Pick<FieldPanelState, "modes" | "component">): FieldComponent {
  return state.modes.has("contour") || state.modes.has("iso") || state.modes.has("threshold")
    ? state.component
    : "mag";
}

/** The effective [min,max] the active coloring is stretched over, in display units. */
export function effectiveFieldRange(state: FieldPanelState, info: FieldInfo): [number, number] {
  const dataRange = rangeForComponent(info, info.isVector ? activeComponent(state) : "mag");
  const { range: [lo, hi] } = resolveColorRange(dataRange, state.rangeOverride, !!state.symmetric);
  const scale = displayScaleFor(info.field, state.displayUnit);
  return [lo / scale, hi / scale];
}

/** The field's TRUE [min,max] in display units (never the mapping range). */
function trueRange(state: FieldPanelState, info: FieldInfo): [number, number] {
  const r = rangeForComponent(info, info.isVector ? activeComponent(state) : "mag");
  const scale = displayScaleFor(info.field, state.displayUnit);
  return [r[0] / scale, r[1] / scale];
}

export function renderFieldPanel(
  container: HTMLElement,
  state: FieldPanelState,
  handlers: FieldPanelHandlers
): void {
  container.textContent = "";

  // --- header ---
  const header = document.createElement("div");
  header.className = "field-header";
  const title = document.createElement("div");
  title.className = "field-title";
  title.textContent = t("Field");
  header.appendChild(title);
  const headerBtns = document.createElement("div");
  headerBtns.className = "field-header-btns";
  const collapseBtn = document.createElement("button");
  collapseBtn.className = "field-collapse";
  collapseBtn.classList.toggle("collapsed", state.collapsed);
  collapseBtn.title = state.collapsed ? "Show" : "Hide";
  collapseBtn.innerHTML = glyph("chevronUp");
  collapseBtn.addEventListener("click", () => handlers.onToggleCollapse());
  headerBtns.appendChild(collapseBtn);
  const closeBtn = document.createElement("button");
  closeBtn.className = "field-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  headerBtns.appendChild(closeBtn);
  header.appendChild(headerBtns);
  container.appendChild(header);

  if (state.collapsed) return;

  // Split view: the panel edits the pane you last touched (the highlighted
  // one), so it has to name it — and offer the one bulk action that is
  // actually wanted, "make the others look like this one".
  if (state.paneLabel) {
    const row = document.createElement("div");
    row.className = "field-pane-row";
    const which = document.createElement("span");
    which.className = "field-pane-label";
    which.textContent = state.paneLabel;
    row.appendChild(which);
    if (state.infos.length > 0) {
      const copy = document.createElement("button");
      copy.className = "field-range-reset";
      copy.textContent = t("Copy to all panes");
      copy.title = t("Give every other pane this pane's field settings");
      copy.addEventListener("click", () => handlers.onCopyToAllPanes());
      row.appendChild(copy);
    }
    container.appendChild(row);
  }

  if (state.infos.length === 0) {
    const empty = document.createElement("div");
    empty.className = "field-summary";
    empty.textContent =
      "No NodalData / ElementalData / ConditionalData blocks in this file.";
    container.appendChild(empty);
    return;
  }

  const info = selectedInfo(state);

  // --- variable dropdown (+ reveal in Variables when the field has a row) ---
  container.appendChild(labeledRow("Variable", buildVariableSelect(state, handlers)));
  if (info?.recovered) {
    const rn = document.createElement("div");
    rn.className = "field-summary";
    rn.textContent = info.derivedNote ? t(info.derivedNote) : t("Recovered from nodal reactions: a derived field, never saved or exported.");
    container.appendChild(rn);
  }
  if (info?.hasVariableRow) {
    const reveal = document.createElement("button");
    reveal.className = "field-range-reset";
    reveal.textContent = t("Reveal in Variables");
    reveal.title = t("Scroll the Variables sidebar section to this field's row");
    reveal.addEventListener("click", () => handlers.onRevealVariable(state.selectedKey));
    const row = document.createElement("div");
    row.className = "field-row";
    row.appendChild(reveal);
    container.appendChild(row);
  }

  if (info) {
    const plot = document.createElement("button");
    plot.className = "field-range-reset field-plot-field";
    plot.textContent = t("Plot distribution");
    plot.title = t("Open the Plots pane on a histogram of this field (and component) over the mesh");
    plot.addEventListener("click", () => handlers.onPlotField());
    const row = document.createElement("div");
    row.className = "field-row";
    row.appendChild(plot);
    container.appendChild(row);
  }

  // --- integration-point display choice (roadmap item 47) ---
  // Shown only when the selected field carries integration-point data or is an
  // Elemental field with a matching Nodal extrapolation.
  if (info) {
    const hasGp = !!info.integrationField;
    const hasNodalCounterpart = state.infos.some(
      (other) => other.field.kind === "Nodal" && other.field.variable === info.field.variable
    );
    const showGaussChoice = hasGp || (info.field.kind === "Elemental" && hasNodalCounterpart);
    if (showGaussChoice) {
      const segs = document.createElement("div");
      segs.className = "ui-segments field-gauss-modes";
      const activeMode: GaussDisplayMode = state.gaussDisplayMode ?? "elementMean";
      const opts: { mode: GaussDisplayMode; label: string; title: string; enabled: boolean }[] = [
        {
          mode: "elementMean",
          label: t("Element mean"),
          title: t("Per-element constant mean of integration points (unsmoothed across elements)"),
          enabled: true,
        },
        {
          mode: "glyphs",
          label: t("GP glyphs"),
          title: t("Point glyphs at each integration point"),
          enabled: !!info.integrationField?.coords,
        },
        {
          mode: "nodalExtrapolated",
          label: t("Nodal extrap."),
          title: t("Solver's own nodal extrapolation when present"),
          enabled: hasNodalCounterpart,
        },
      ];
      for (const opt of opts) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ui-seg" + (activeMode === opt.mode ? " active" : "");
        b.textContent = opt.label;
        b.title = opt.title;
        b.disabled = !opt.enabled;
        b.addEventListener("click", () => handlers.onSelectGaussDisplayMode?.(opt.mode));
        segs.appendChild(b);
      }
      container.appendChild(labeledRow("Gauss", segs));
    }
  }

  // --- mode selector (multi-toggle) ---
  container.appendChild(labeledRow("Modes", buildModeSelect(state, info, handlers)));
  const hint = document.createElement("div");
  hint.className = "field-summary field-modes-hint";
  hint.textContent = t("Toggle any combination.");
  container.appendChild(hint);

  const wantsColor = info && (state.modes.has("contour") || state.modes.has("quiver"));
  const tensorDerived = !!(info?.isTensor && (state.tensorInvariant ?? "vonMises") !== "raw");

  // --- tensor invariant & cylindrical frame controls ---
  if (info?.isTensor) {
    container.appendChild(buildTensorInvariantSelect(state, handlers));
    const curInv = state.tensorInvariant;
    if (curInv && (CONCRETE_TENSOR_FIELDS as readonly string[]).includes(curInv)) {
      container.appendChild(buildTensorConcreteInputs(curInv as ConcreteTensorField, state, handlers));
    }
    container.appendChild(buildTensorCylindricalSelect(state, handlers));
  }

  // --- user coordinate frame (roadmap item 97, display-only) ---
  if (info && (info.isVector || info.isTensor)) {
    container.appendChild(buildFrameTransform(state, info, handlers));
  }

  // --- vector component select (contour/iso/threshold — quiver stays magnitude) ---
  if (info?.isVector && !tensorDerived && (state.modes.has("contour") || state.modes.has("iso") || state.modes.has("threshold"))) {
    container.appendChild(buildComponentSelect(state, handlers, info.field.components));
  }

  // --- colormap dropdown + range/log/bands + legend (used by contour / quiver) ---
  if (wantsColor && info) {
    container.appendChild(labeledRow("Colormap", buildColormapSelect(state, handlers)));
    const unitSel = buildUnitSelect(state, info, handlers);
    if (unitSel) container.appendChild(unitSel);
    container.appendChild(buildRangeControls(state, info, handlers));
    container.appendChild(buildLegend(state, info));
  }

  // --- iso controls ---
  if (info && (!info.isVector || tensorDerived) && state.modes.has("iso")) {
    if (!state.hasVolume) {
      const note = document.createElement("div");
      note.className = "field-summary";
      note.textContent = t("2D / surface mesh: showing iso-lines.");
      container.appendChild(note);
    }
    container.appendChild(buildIsoControls(state, info, handlers));
  }

  // --- quiver / principal-direction controls ---
  if (info && (info.isVector || info.isTensor) && state.modes.has("quiver")) {
    container.appendChild(buildScaleSlider(state, handlers));
  }

  // --- deformed-shape controls ---
  if (state.modes.has("deformed")) {
    container.appendChild(buildDeformControls(state, handlers));
  }

  // --- threshold controls ---
  if (info && state.modes.has("threshold")) {
    container.appendChild(buildThresholdControls(state, info, handlers));
  }
}

function labeledRow(label: string, control: HTMLElement): HTMLElement {
  const row = document.createElement("div");
  row.className = "field-row";
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = label;
  row.appendChild(l);
  row.appendChild(control);
  return row;
}

function buildVariableSelect(state: FieldPanelState, handlers: FieldPanelHandlers): HTMLElement {
  const sel = document.createElement("select");
  sel.className = "field-select";
  for (const info of state.infos) {
    const opt = document.createElement("option");
    opt.value = info.key;
    const tag = info.isVector ? "vec" : "scalar";
    // A ● marks fields claimed by a Variables row — the two panels share one
    // inventory (see webview/fieldRegistry.ts), so the lists cannot disagree.
    opt.textContent =
      `${labelWithUnit(info.field)} (${info.field.kind}, ${tag}${info.recovered ? (info.derivedNote ? ", derived" : ", recovered") : ""})` + (info.hasVariableRow ? " ●" : "");
    if (info.key === state.selectedKey) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.addEventListener("change", () => handlers.onSelectVariable(sel.value));
  return sel;
}

const MODE_ICON: Record<FieldMode, string> = {
  contour: TOOLBAR_ICONS.fieldContour,
  quiver: TOOLBAR_ICONS.fieldQuiver,
  iso: TOOLBAR_ICONS.fieldIso,
  deformed: TOOLBAR_ICONS.fieldDeformed,
  threshold: TOOLBAR_ICONS.fieldThreshold,
};

function buildModeSelect(
  state: FieldPanelState,
  info: FieldInfo | undefined,
  handlers: FieldPanelHandlers
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "ui-segments ui-segments-bordered ui-segments-grid";
  const hasVector = state.infos.some(isDeformable);
  const tensorDerived = !!(info?.isTensor && (state.tensorInvariant ?? "vonMises") !== "raw");
  const modes: { mode: FieldMode; label: string; enabled: boolean; title: string }[] = [
    { mode: "contour", label: t("Contour"), enabled: !!info, title: t("Color map on the mesh") },
    {
      mode: "quiver",
      label: info?.isTensor ? t("Principal") : t("Quiver"),
      enabled: !!(info?.isVector || info?.isTensor),
      title: info?.isTensor
        ? t("Principal-direction line glyphs (tension / compression)")
        : info?.isVector
        ? t("Vector arrows")
        : t("Requires a vector or tensor field"),
    },
    {
      mode: "iso",
      label: t("Isosurface"),
      enabled: !!info && (!info.isVector || tensorDerived),
      title: info && (!info.isVector || tensorDerived) ? t("Scalar isosurface") : t("Requires a scalar field"),
    },
    {
      mode: "deformed",
      label: t("Deformed"),
      enabled: hasVector,
      title: hasVector ? t("Warp the geometry by a vector field, or lift it by a nodal scalar (relief along Z)") : t("Requires a vector or nodal scalar field"),
    },
    {
      mode: "threshold",
      label: t("Threshold"),
      enabled: !!info,
      title: t("Show only cells within a value window"),
    },
  ];
  for (const m of modes) {
    const btn = document.createElement("button");
    btn.className = "field-mode-btn";
    btn.innerHTML = `<span class="toolbar-icon">${MODE_ICON[m.mode]}</span> ${m.label}`;
    btn.title = m.title;
    btn.disabled = !m.enabled;
    btn.classList.toggle("active", state.modes.has(m.mode) && m.enabled);
    btn.addEventListener("click", () => {
      if (m.enabled) handlers.onToggleMode(m.mode);
    });
    wrap.appendChild(btn);
  }
  return wrap;
}

function buildComponentSelect(state: FieldPanelState, handlers: FieldPanelHandlers, width: number): HTMLElement {
  const sel = document.createElement("select");
  sel.className = "field-select";
  const selected = clampComponent(state.component, width);
  for (const c of fieldComponents(width)) {
    const opt = document.createElement("option");
    opt.value = String(c);
    opt.textContent = componentLabel(c, width);
    if (c === selected) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.addEventListener("change", () => {
    const v = sel.value;
    handlers.onSelectComponent(v === "mag" ? "mag" : (Number(v) as FieldComponent));
  });
  return labeledRow("Component", sel);
}

function buildTensorInvariantSelect(state: FieldPanelState, handlers: FieldPanelHandlers): HTMLElement {
  const sel = document.createElement("select");
  sel.className = "field-select";
  const current = state.tensorInvariant ?? "vonMises";
  for (const inv of VIEWER_TENSOR_INVARIANTS) {
    const opt = document.createElement("option");
    opt.value = inv;
    opt.textContent = `${TENSOR_INVARIANT_LABELS[inv]} (derived)`;
    if (inv === current) opt.selected = true;
    sel.appendChild(opt);
  }
  const group = document.createElement("optgroup");
  group.label = t("Concrete / Soil");
  for (const cf of CONCRETE_TENSOR_FIELDS) {
    const opt = document.createElement("option");
    opt.value = cf;
    opt.textContent = `${CONCRETE_FIELD_LABELS[cf]} (derived)`;
    if (cf === current) opt.selected = true;
    group.appendChild(opt);
  }
  sel.appendChild(group);
  const raw = document.createElement("option");
  raw.value = "raw";
  raw.textContent = t("Raw components");
  if (current === "raw") raw.selected = true;
  sel.appendChild(raw);
  sel.addEventListener("change", () => {
    handlers.onSelectTensorInvariant(sel.value as ViewerTensorChoice | "raw");
  });
  return labeledRow("Invariant", sel);
}

function buildTensorConcreteInputs(
  choice: ConcreteTensorField,
  state: FieldPanelState,
  handlers: FieldPanelHandlers
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "field-concrete-params";
  const cur = state.tensorConcrete ?? {};
  const makeNum = (label: string, key: keyof TensorConcreteParams, value: number | undefined, fallback: number, titleText: string) => {
    const input = document.createElement("input");
    input.type = "number";
    input.className = "field-input";
    input.step = "any";
    input.value = String(value ?? fallback);
    input.title = titleText;
    input.addEventListener("change", () => {
      const n = Number(input.value);
      if (!Number.isFinite(n)) return;
      handlers.onTensorConcreteChange?.({ ...cur, [key]: n });
    });
    return labeledRow(label, input);
  };
  if (choice === "mohrCoulomb") {
    wrap.appendChild(makeNum("Cohesion c", "cohesion", cur.cohesion, 0, "Shear cohesion (>= 0) in stress units"));
    wrap.appendChild(makeNum("Friction φ [°]", "frictionAngle", cur.frictionAngle, 30, "Friction angle in degrees (0–90)"));
  } else {
    wrap.appendChild(makeNum("Yield fy", "yieldStrength", cur.yieldStrength, 500e6, "Steel yield strength (> 0) in stress units"));
  }
  const note = document.createElement("div");
  note.className = "field-hint";
  note.textContent = t("Derived indicator only — not a design-code check.");
  wrap.appendChild(note);
  return wrap;
}

function buildTensorCylindricalSelect(state: FieldPanelState, handlers: FieldPanelHandlers): HTMLElement {
  const sel = document.createElement("select");
  sel.className = "field-select";
  const current = state.tensorCylindrical ?? "none";
  const opts: { value: "none" | "x" | "y" | "z"; label: string }[] = [
    { value: "none", label: t("Cartesian (off)") },
    { value: "x", label: t("Cylindrical about X") },
    { value: "y", label: t("Cylindrical about Y") },
    { value: "z", label: t("Cylindrical about Z") },
  ];
  for (const o of opts) {
    const opt = document.createElement("option");
    opt.value = o.value;
    opt.textContent = o.label;
    if (o.value === current) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.addEventListener("change", () => {
    handlers.onSelectTensorCylindrical(sel.value as "none" | "x" | "y" | "z");
  });
  return labeledRow("Frame", sel);
}

function buildFrameTransform(state: FieldPanelState, info: FieldInfo, handlers: FieldPanelHandlers): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "field-subform";
  const form = state.frameForm ?? { type: "off", origin: "0,0,0", xAxis: "1,0,0", yAxis: "0,1,0", axis: "0,0,1", layout: "" };

  const typeRow = document.createElement("div");
  typeRow.className = "field-row";
  const typeLabel = document.createElement("label");
  typeLabel.className = "field-label";
  typeLabel.textContent = t("Coord frame");
  typeRow.appendChild(typeLabel);
  const sel = document.createElement("select");
  sel.className = "field-select";
  const opts: { value: FrameTransformForm["type"]; label: string }[] = [
    { value: "off", label: t("Global (off)") },
    { value: "cartesian", label: t("Cartesian frame") },
    { value: "cylindrical", label: t("Cylindrical frame") },
  ];
  for (const o of opts) {
    const opt = document.createElement("option");
    opt.value = o.value;
    opt.textContent = o.label;
    if (o.value === form.type) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.addEventListener("change", () => handlers.onFrameType(sel.value as FrameTransformForm["type"]));
  typeRow.appendChild(sel);
  wrap.appendChild(typeRow);

  if (form.type !== "off") {
    const textRow = (label: string, value: string, title: string, on: (v: string) => void): void => {
      const row = document.createElement("div");
      row.className = "field-row";
      const l = document.createElement("label");
      l.className = "field-label";
      l.textContent = label;
      l.title = title;
      row.appendChild(l);
      const input = document.createElement("input");
      input.type = "text";
      input.className = "field-range-input";
      input.value = value;
      input.title = title;
      input.addEventListener("change", () => on(input.value));
      row.appendChild(input);
      wrap.appendChild(row);
    };
    textRow("Origin", form.origin, t("Frame origin as x,y,z (cylindrical only; cartesian ignores it unless set)"), (v) => handlers.onFrameInput("origin", v));
    if (form.type === "cartesian") {
      textRow("X axis", form.xAxis, t("Cartesian X axis as x,y,z"), (v) => handlers.onFrameInput("xAxis", v));
      textRow("Y axis", form.yAxis, t("Cartesian Y axis as x,y,z (must not be collinear with X)"), (v) => handlers.onFrameInput("yAxis", v));
    } else {
      textRow("Axis", form.axis, t("Cylinder axis as x,y,z (default 0,0,1)"), (v) => handlers.onFrameInput("axis", v));
    }
    if (info.isTensor) {
      textRow("Layout", form.layout, t('Tensor layout JSON, e.g. {"xx":0,"yy":1,"zz":2,"xy":3,"yz":4,"xz":5} or full3x3'), (v) => handlers.onFrameInput("layout", v));
    }
    const btnRow = document.createElement("div");
    btnRow.className = "field-row";
    const apply = document.createElement("button");
    apply.className = "panel-btn";
    apply.textContent = t("Apply frame");
    apply.title = t("Re-express this field in the frame above (display-only, never saved)");
    apply.addEventListener("click", () => handlers.onApplyFrameTransform());
    btnRow.appendChild(apply);
    if (state.frameActiveKey) {
      const clear = document.createElement("button");
      clear.className = "field-range-reset";
      clear.textContent = t("Clear");
      clear.title = t("Remove the transformed field");
      clear.addEventListener("click", () => handlers.onClearFrameTransform());
      btnRow.appendChild(clear);
    }
    wrap.appendChild(btnRow);
  }
  if (state.frameError) {
    const err = document.createElement("div");
    err.className = "field-summary";
    err.textContent = state.frameError;
    wrap.appendChild(err);
  } else if (state.frameActiveKey) {
    const note = document.createElement("div");
    note.className = "field-summary";
    note.textContent = t("Transformed field shown as derived (display-only, never saved or exported).");
    wrap.appendChild(note);
  }
  return wrap;
}

function buildUnitSelect(state: FieldPanelState, info: FieldInfo, handlers: FieldPanelHandlers): HTMLElement | undefined {
  const alts = displayAlternatives(info.field);
  if (alts.length <= 1) return undefined;
  const sel = document.createElement("select");
  sel.className = "field-select";
  const current = state.displayUnit ?? alts[0].unit;
  for (const a of alts) {
    const opt = document.createElement("option");
    opt.value = a.unit;
    opt.textContent = a.unit;
    if (a.unit === current) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.title = t("Display unit (view-only; samples are unchanged)");
  sel.addEventListener("change", () => {
    handlers.onSelectDisplayUnit(sel.value === alts[0].unit ? undefined : sel.value);
  });
  return labeledRow("Unit", sel);
}

function buildColormapSelect(state: FieldPanelState, handlers: FieldPanelHandlers): HTMLElement {
  return colormapSelectControl(state.colormap, (name) => handlers.onSelectColormap(name));
}

// Editable min/max range (with a lock/reset toggle), log-scale checkbox
// (disabled when the effective range can't support it), band-count select,
// and an in-scene-scalar-bar checkbox. All numbers are in DISPLAY units;
// the host converts back to field units (see main.ts onRangeOverride).
function buildRangeControls(
  state: FieldPanelState,
  info: FieldInfo,
  handlers: FieldPanelHandlers
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "field-subform";

  const scale = displayScaleFor(info.field, state.displayUnit);
  const dataRange = rangeForComponent(info, info.isVector ? state.component : "mag");
  const displayData: [number, number] = [dataRange[0] / scale, dataRange[1] / scale];
  const [effMin, effMax] = effectiveFieldRange(state, info);

  const row = document.createElement("div");
  row.className = "field-row field-range-row";
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = t("Range");
  row.appendChild(l);

  const minInput = document.createElement("input");
  minInput.type = "number";
  minInput.className = "field-range-input";
  showLimit(minInput, effMin);
  const maxInput = document.createElement("input");
  maxInput.type = "number";
  maxInput.className = "field-range-input";
  showLimit(maxInput, effMax);

  const commit = (): void => {
    const lo = readLimit(minInput);
    const hi = readLimit(maxInput);
    if (Number.isFinite(lo) && Number.isFinite(hi)) handlers.onRangeOverride([lo, hi]);
  };
  minInput.addEventListener("change", commit);
  maxInput.addEventListener("change", commit);
  row.appendChild(minInput);
  row.appendChild(maxInput);

  const resetBtn = document.createElement("button");
  resetBtn.className = "field-range-reset";
  resetBtn.title = t("Reset to data range");
  resetBtn.textContent = "⟲";
  resetBtn.disabled = !state.rangeOverride;
  resetBtn.addEventListener("click", () => {
    showLimit(minInput, displayData[0]);
    showLimit(maxInput, displayData[1]);
    handlers.onRangeOverride(undefined);
  });
  row.appendChild(resetBtn);
  wrap.appendChild(row);
  wrap.appendChild(buildHistogram(state, info, handlers, scale, minInput, maxInput));

  // --- log scale + bands ---
  const optsRow = document.createElement("div");
  optsRow.className = "field-row field-scale-opts";

  const logLabel = document.createElement("label");
  logLabel.className = "edit-check";
  const logCk = document.createElement("input");
  logCk.type = "checkbox";
  logCk.checked = state.log;
  logCk.disabled = !canLogScale(effMin, effMax);
  logCk.addEventListener("change", () => handlers.onLog(logCk.checked));
  logLabel.appendChild(logCk);
  logLabel.appendChild(document.createTextNode("Log scale"));
  if (logCk.disabled) logLabel.title = t("Requires a strictly positive range");
  optsRow.appendChild(logLabel);

  const bandsLabel = document.createElement("label");
  bandsLabel.className = "field-bands-label";
  bandsLabel.appendChild(document.createTextNode("Bands"));
  const bandsSel = document.createElement("select");
  bandsSel.className = "field-select field-bands-select";
  for (const n of [0, 5, 10, 20]) {
    const opt = document.createElement("option");
    opt.value = String(n);
    opt.textContent = n === 0 ? "Continuous" : String(n);
    if (n === state.bands) opt.selected = true;
    bandsSel.appendChild(opt);
  }
  bandsSel.addEventListener("change", () => handlers.onBands(Number(bandsSel.value)));
  bandsLabel.appendChild(bandsSel);
  optsRow.appendChild(bandsLabel);
  const symLabel = document.createElement("label");
  symLabel.className = "edit-check";
  const symCk = document.createElement("input");
  symCk.type = "checkbox";
  symCk.checked = !!state.symmetric;
  symCk.disabled = state.log;
  symCk.addEventListener("change", () => handlers.onSymmetric(symCk.checked));
  symLabel.appendChild(symCk);
  symLabel.appendChild(document.createTextNode(t("Symmetric range")));
  symLabel.title = t("Map −max|value| … +max|value| so zero sits at the colormap centre");
  optsRow.appendChild(symLabel);
  wrap.appendChild(optsRow);

  const extLabel = document.createElement("label");
  extLabel.className = "edit-check";
  const extCk = document.createElement("input");
  extCk.type = "checkbox";
  extCk.checked = !!state.showExtremes;
  extCk.addEventListener("change", () => handlers.onShowExtremes(extCk.checked));
  extLabel.appendChild(extCk);
  extLabel.appendChild(document.createTextNode(t("Show extremes")));
  wrap.appendChild(extLabel);
  if (state.showExtremes && state.extremes) {
    for (const which of ["min", "max"] as const) {
      const e = state.extremes[which];
      const row = document.createElement("div");
      row.className = "field-row field-extreme-row";
      const txt = document.createElement("span");
      txt.className = "field-extreme-text";
      txt.textContent = `${which === "min" ? t("Min") : t("Max")} ${e.value} (id ${e.id})`;
      txt.title = t("Node/cell value, not interpolated");
      const go = document.createElement("button");
      go.className = "panel-btn field-extreme-go";
      go.textContent = t("Go to");
      go.addEventListener("click", () => handlers.onGoToExtreme(which));
      row.appendChild(txt);
      row.appendChild(go);
      wrap.appendChild(row);
    }
  }

  // --- in-scene scalar bar ---
  const barLabel = document.createElement("label");
  barLabel.className = "edit-check";
  const barCk = document.createElement("input");
  barCk.type = "checkbox";
  barCk.checked = state.scalarBar;
  barCk.addEventListener("change", () => handlers.onScalarBar(barCk.checked));
  barLabel.appendChild(barCk);
  barLabel.appendChild(document.createTextNode("Show scalar bar in scene"));
  wrap.appendChild(barLabel);

  // --- scalar bar orientation (only meaningful while it's shown) ---
  const orientRow = document.createElement("div");
  orientRow.className = "field-scalarbar-orientation";
  const orientOptions: [ScalarBarOrientation, string][] = [
    ["vertical", "Vertical"],
    ["horizontal", "Horizontal (Cornejo's mode)"],
  ];
  for (const [value, label] of orientOptions) {
    const optLabel = document.createElement("label");
    optLabel.className = "edit-check";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "field-scalarbar-orientation";
    radio.value = value;
    radio.checked = state.scalarBarOrientation === value;
    radio.disabled = !state.scalarBar;
    radio.addEventListener("change", () => {
      if (radio.checked) handlers.onScalarBarOrientation(value);
    });
    optLabel.appendChild(radio);
    optLabel.appendChild(document.createTextNode(label));
    orientRow.appendChild(optLabel);
  }
  wrap.appendChild(orientRow);

  return wrap;
}

// --- histogram range picker (roadmap item 94) --------------------------------
// A small canvas histogram of the selected field and component (the same
// binning the Plots histogram uses over the mesh's own entities: one value
// per node/entity, gaps excluded). Dragging sets the range override the
// legend, scalar bar and screenshot burn-in already follow; double-clicking
// resets to the data range. Counts outside the window read at each end.
function buildHistogram(
  state: FieldPanelState,
  info: FieldInfo,
  handlers: FieldPanelHandlers,
  scale: number,
  minInput: HTMLInputElement,
  maxInput: HTMLInputElement
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "field-hist-wrap";
  const comp = info.isVector ? activeComponent(state) : "mag";
  const hist = computeFieldHistogram(info.field, comp, 40);
  const dMin = hist.min / scale;
  const dMax = hist.max / scale;
  const span = dMax - dMin;

  const canvas = document.createElement("canvas");
  canvas.className = "field-histogram";
  canvas.style.width = "100%";
  canvas.setAttribute("role", "img");
  wrap.appendChild(canvas);

  const ends = document.createElement("div");
  ends.className = "field-hist-ends";
  const belowEl = document.createElement("span");
  const aboveEl = document.createElement("span");
  ends.append(belowEl, aboveEl);
  wrap.appendChild(ends);

  let [winLo, winHi] = effectiveFieldRange(state, info);
  const drawn = setupChartCanvas(canvas, 52);
  const W = drawn?.w ?? 220;
  const H = 52;
  const PAD = 2;
  const maxCount = Math.max(1, ...hist.counts);
  const xOf = (v: number): number => (span > 0 ? PAD + ((v - dMin) / span) * (W - PAD * 2) : W / 2);
  const vOf = (x: number): number => (span > 0 ? dMin + ((x - PAD) / (W - PAD * 2)) * span : dMin);

  function paint(): void {
    if (!drawn) return;
    const { ctx } = drawn;
    ctx.clearRect(0, 0, W, H);
    const bw = (W - PAD * 2) / hist.counts.length;
    ctx.fillStyle = "#8b949e";
    for (let i = 0; i < hist.counts.length; i++) {
      const h = (hist.counts[i] / maxCount) * (H - 14);
      ctx.fillRect(PAD + i * bw + 0.5, H - 10 - h, Math.max(1, bw - 1), h);
    }
    // Dim the bins outside the window; the window itself stays bright.
    const loX = xOf(winLo);
    const hiX = xOf(winHi);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(PAD, 4, Math.max(0, loX - PAD), H - 14);
    ctx.fillRect(hiX, 4, Math.max(0, W - PAD - hiX), H - 14);
    ctx.fillStyle = "#f0f3f6";
    ctx.fillRect(loX - 1, 4, 2, H - 14);
    ctx.fillRect(hiX - 1, 4, 2, H - 14);
    const { below, above } = outsideCounts(info.field, comp, winLo * scale, winHi * scale);
    belowEl.textContent = t("{n} below", { n: below });
    aboveEl.textContent = t("{n} above", { n: above });
  }

  function preview(lo: number, hi: number): void {
    winLo = Math.min(lo, hi);
    winHi = Math.max(lo, hi);
    showLimit(minInput, winLo);
    showLimit(maxInput, winHi);
    paint();
  }

  let drag: { mode: "lo" | "hi" | "move"; grab: number; lo: number; hi: number; moved: boolean } | undefined;
  canvas.addEventListener("pointerdown", (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    canvas.setPointerCapture(e.pointerId);
    const loX = xOf(winLo);
    const hiX = xOf(winHi);
    if (Math.abs(x - loX) <= 8 && Math.abs(x - hiX) <= 8) {
      drag = { mode: Math.abs(x - loX) <= Math.abs(x - hiX) ? "lo" : "hi", grab: xOf(winLo), lo: winLo, hi: winHi, moved: false };
    } else if (Math.abs(x - loX) <= 8) drag = { mode: "lo", grab: x, lo: winLo, hi: winHi, moved: false };
    else if (Math.abs(x - hiX) <= 8) drag = { mode: "hi", grab: x, lo: winLo, hi: winHi, moved: false };
    else if (x > loX && x < hiX) drag = { mode: "move", grab: x, lo: winLo, hi: winHi, moved: false };
    else drag = { mode: x < loX ? "lo" : "hi", grab: x, lo: winLo, hi: winHi, moved: false };
    e.preventDefault();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    drag.moved = true;
    const r = canvas.getBoundingClientRect();
    const v = vOf(e.clientX - r.left);
    if (drag.mode === "lo") preview(Math.min(v, drag.hi), drag.hi);
    else if (drag.mode === "hi") preview(drag.lo, Math.max(v, drag.lo));
    else {
      const w = drag.hi - drag.lo;
      const dv = v - vOf(drag.grab);
      let lo = drag.lo + dv;
      if (span > 0) lo = Math.min(Math.max(lo, dMin), dMax - w);
      preview(lo, lo + w);
    }
  });
  canvas.addEventListener("pointerup", () => {
    // A press without movement is the first half of a double-click, not a
    // drag: committing here would rebuild the panel under the gesture and the
    // double-click would never land.
    if (!drag?.moved) {
      drag = undefined;
      return;
    }
    drag = undefined;
    // A full-span window is the data range: clear the override instead of
    // storing an identical window.
    if (span > 0 && winLo <= dMin && winHi >= dMax) handlers.onRangeOverride(undefined);
    else if (span > 0) handlers.onRangeOverride([winLo, winHi]);
  });
  canvas.addEventListener("dblclick", () => handlers.onRangeOverride(undefined));
  canvas.title = t("Drag to set the colour range; double-click resets to the data range");

  paint();
  return wrap;
}

function buildLegend(state: FieldPanelState, info: FieldInfo): HTMLElement {
  const [min, max] = effectiveFieldRange(state, info);
  const useLog = state.log && canLogScale(min, max);
  const stops = transformStops(getColormap(state.colormap).stops, {
    log: state.log,
    bands: state.bands,
    min,
    max,
  });
  const legend = legendFromStops(stops, legendTicks(min, max, useLog));
  const [tlo, thi] = trueRange(state, info);
  const note = document.createElement("div");
  note.className = "field-legend-note";
  note.textContent = isConstantRange(tlo, thi)
    ? t("constant: {v}", { v: String(tlo) })
    : t("data: {lo} … {hi} (node/cell values)", { lo: String(tlo), hi: String(thi) });
  const box = document.createElement("div");
  box.appendChild(legend);
  box.appendChild(note);
  return box;
}

function buildIsoControls(
  state: FieldPanelState,
  info: FieldInfo,
  handlers: FieldPanelHandlers
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "field-subform";

  const [min, max] = effectiveFieldRange(state, info);

  const countRow = document.createElement("div");
  countRow.className = "field-row";
  const cl = document.createElement("label");
  cl.className = "field-label";
  cl.textContent = t("Count");
  countRow.appendChild(cl);
  const countInput = document.createElement("input");
  countInput.type = "number";
  countInput.className = "field-range-input";
  countInput.min = "1";
  countInput.max = "20";
  countInput.value = String(state.isoValues.length || 1);
  countInput.addEventListener("change", () => {
    const n = Math.max(1, Math.min(20, Math.round(Number(countInput.value)) || 1));
    handlers.onIsoCount(n);
  });
  countRow.appendChild(countInput);
  wrap.appendChild(countRow);

  const list = document.createElement("div");
  list.className = "field-iso-list";
  // Stored iso values are in FIELD units; sliders show display units.
  const scale = displayScaleFor(info.field, state.displayUnit);
  const shown = state.isoValues.length ? state.isoValues.map((v) => v / scale) : [(min + max) / 2];
  shown.forEach((v, idx) => {
    const row = document.createElement("div");
    row.className = "field-row";
    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "field-slider";
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String((max - min) / 200 || 1);
    slider.value = String(v);
    const valEl = document.createElement("span");
    valEl.className = "field-slider-value";
    valEl.textContent = fmt(v);
    slider.addEventListener("input", () => {
      valEl.textContent = fmt(Number(slider.value));
      const next = shown.slice();
      next[idx] = Number(slider.value);
      handlers.onIsoValues(next);
    });
    row.appendChild(slider);
    row.appendChild(valEl);
    list.appendChild(row);
  });
  wrap.appendChild(list);
  wrap.appendChild(
    exportButtons([
      {
        label: t("Export isosurface…"),
        title: t("Write the isosurface at these values as a mesh file (with the interpolated nodal fields, ISO_VALUE and the source cell of every face)"),
        run: () => handlers.onExportDerived("isosurface"),
      },
    ])
  );
  return wrap;
}

/** A row of secondary buttons; the shared `.panel-btn` recipe in style.css styles them. */
function exportButtons(buttons: { label: string; title: string; run(): void }[]): HTMLElement {
  const row = document.createElement("div");
  row.className = "field-row";
  for (const b of buttons) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "panel-btn";
    btn.textContent = b.label;
    btn.title = b.title;
    btn.addEventListener("click", b.run);
    row.appendChild(btn);
  }
  return row;
}

function buildScaleSlider(state: FieldPanelState, handlers: FieldPanelHandlers): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "field-row";
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = t("Arrow scale");
  wrap.appendChild(l);

  const slider = document.createElement("input");
  slider.type = "range";
  slider.className = "field-slider";
  // Logarithmic-ish multiplier 0.1 .. 10 mapped linearly on the slider.
  slider.min = "0.1";
  slider.max = "10";
  slider.step = "0.1";
  slider.value = String(state.scale);
  const valEl = document.createElement("span");
  valEl.className = "field-slider-value";
  valEl.textContent = `${state.scale.toFixed(1)}×`;
  slider.addEventListener("input", () => {
    valEl.textContent = `${Number(slider.value).toFixed(1)}×`;
    handlers.onScale(Number(slider.value));
  });
  wrap.appendChild(slider);
  wrap.appendChild(valEl);
  return wrap;
}

// Deformation: a vector-field selector (its own, independent of the coloring
// field) plus a warp-scale slider.
function buildDeformControls(state: FieldPanelState, handlers: FieldPanelHandlers): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "field-subform";

  const vecs = state.infos.filter(isDeformable);
  if (vecs.length === 0) {
    const note = document.createElement("div");
    note.className = "field-summary";
    note.textContent = t("No vector or nodal scalar field to deform by.");
    wrap.appendChild(note);
    return wrap;
  }

  const sel = document.createElement("select");
  sel.className = "field-select";
  for (const info of vecs) {
    const opt = document.createElement("option");
    opt.value = info.key;
    opt.textContent = `${labelWithUnit(info.field)} (${info.field.kind}${info.isVector ? "" : ", height along Z"})`;
    if (info.key === state.deformKey) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.addEventListener("change", () => handlers.onSelectDeformField(sel.value));
  wrap.appendChild(labeledRow("Deform by", sel));

  const row = document.createElement("div");
  row.className = "field-row";
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = t("Warp scale");
  row.appendChild(l);
  const slider = document.createElement("input");
  slider.type = "range";
  slider.className = "field-slider";
  slider.min = "0";
  // Solver displacements are often many orders smaller than the mesh (e.g. a
  // loaded steel part). Keep the real field unchanged while allowing the
  // viewer-only geometry warp to be exaggerated enough to inspect.
  slider.max = "1000";
  slider.step = "0.1";
  slider.title = t("Display-only multiplier for the displacement field (0–1000×)");
  slider.value = String(Math.min(1000, state.deformScale));
  const valEl = document.createElement("span");
  valEl.className = "field-slider-value";
  const fmt = (v: number): string => (v >= 100 ? v.toFixed(0) : v.toFixed(1));
  valEl.textContent = state.deformAuto ? t("Auto (×{n})", { n: fmt(state.deformScale) }) : `${fmt(state.deformScale)}×`;
  slider.addEventListener("input", () => {
    valEl.textContent = `${fmt(Number(slider.value))}×`;
    auto.checked = false;
    handlers.onDeformScale(Number(slider.value));
  });
  row.appendChild(slider);
  row.appendChild(valEl);
  wrap.appendChild(row);

  const autoRow = document.createElement("label");
  autoRow.className = "field-check";
  const auto = document.createElement("input");
  auto.type = "checkbox";
  auto.checked = state.deformAuto;
  auto.title = t("Draw the largest displacement at about 10 % of the model size");
  auto.addEventListener("change", () => handlers.onDeformAuto(auto.checked));
  autoRow.appendChild(auto);
  autoRow.appendChild(document.createTextNode(" " + t("Auto scale")));
  wrap.appendChild(autoRow);

  // Undeformed reference (roadmap item 90): the base layers' edges at the
  // original coordinates, drawn while the warped surface shows the shape.
  const outlineRow = document.createElement("label");
  outlineRow.className = "field-check";
  const outline = document.createElement("input");
  outline.type = "checkbox";
  outline.checked = state.deformOutline;
  outline.title = t("Draw the undeformed outline at the original coordinates");
  outline.addEventListener("change", () => handlers.onDeformOutline(outline.checked));
  outlineRow.appendChild(outline);
  outlineRow.appendChild(document.createTextNode(" " + t("Undeformed outline")));
  wrap.appendChild(outlineRow);
  return wrap;
}

// Show-only value window: min/max inputs (defaulting to the field's full data
// range — nothing is hidden until the user narrows it) + reset, and, for
// Nodal fields only, the all-nodes-in-range vs. any-node-in-range rule
// (Elemental/Conditional fields have one value per cell, so the rule is moot).
// Numbers are in DISPLAY units; the host converts back to field units.
function buildThresholdControls(
  state: FieldPanelState,
  info: FieldInfo,
  handlers: FieldPanelHandlers
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "field-subform";

  const scale = displayScaleFor(info.field, state.displayUnit);
  const dataRange = rangeForComponent(info, info.isVector ? activeComponent(state) : "mag");
  const displayData: [number, number] = [dataRange[0] / scale, dataRange[1] / scale];
  const [lo, hi] = state.thresholdRange ? [state.thresholdRange[0] / scale, state.thresholdRange[1] / scale] : displayData;

  const row = document.createElement("div");
  row.className = "field-row field-range-row";
  const l = document.createElement("label");
  l.className = "field-label";
  l.textContent = t("Show only");
  row.appendChild(l);

  const minInput = document.createElement("input");
  minInput.type = "number";
  minInput.className = "field-range-input";
  showLimit(minInput, lo);
  const maxInput = document.createElement("input");
  maxInput.type = "number";
  maxInput.className = "field-range-input";
  showLimit(maxInput, hi);

  const commit = (): void => {
    const a = readLimit(minInput);
    const b = readLimit(maxInput);
    if (Number.isFinite(a) && Number.isFinite(b)) handlers.onThresholdRange([a, b]);
  };
  minInput.addEventListener("change", commit);
  maxInput.addEventListener("change", commit);
  row.appendChild(minInput);
  row.appendChild(maxInput);

  const resetBtn = document.createElement("button");
  resetBtn.className = "field-range-reset";
  resetBtn.title = t("Reset to the full range");
  resetBtn.textContent = "⟲";
  resetBtn.disabled = !state.thresholdRange;
  resetBtn.addEventListener("click", () => {
    showLimit(minInput, displayData[0]);
    showLimit(maxInput, displayData[1]);
    handlers.onThresholdRange(undefined);
  });
  row.appendChild(resetBtn);
  wrap.appendChild(row);

  if (info.field.kind === "Nodal") {
    const ruleOptions: [ThresholdRule, string][] = [
      ["all", "All nodes in range"],
      ["any", "Any node in range"],
    ];
    const sel = document.createElement("select");
    sel.className = "field-select";
    for (const [value, label] of ruleOptions) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      if (value === state.thresholdRule) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.addEventListener("change", () => handlers.onThresholdRule(sel.value as ThresholdRule));
    wrap.appendChild(labeledRow("Rule", sel));
  }

  wrap.appendChild(
    exportButtons([
      {
        label: t("Export region…"),
        title: t("Write the cells inside this window as a mesh file, keeping their original ids, groups, fields and the conditions still on them"),
        run: () => handlers.onExportDerived("threshold"),
      },
      {
        label: t("Export boundary…"),
        title: t("Write the boundary surface of that region as a mesh file"),
        run: () => handlers.onExportDerived("thresholdSkin"),
      },
    ])
  );
  return wrap;
}
