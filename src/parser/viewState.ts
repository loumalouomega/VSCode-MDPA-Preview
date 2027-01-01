/**
 * Reopenable view state: what the viewer showed, persisted in the `view` key of
 * the `<stem>.kratosview.json` sidecar so closing and reopening a preview does
 * not reset it.
 *
 * Pure (no vscode / DOM / vtk / node:fs), bundled by BOTH runtimes: the host
 * validates the key on load and save, the webview captures and applies it.
 *
 * It is view presentation only. Nothing here enters the operation history, a
 * recipe or MCP, and restoring it never marks a document dirty or touches the
 * mesh bytes. The scope is exactly: camera bookmarks, pane layout, each pane's
 * camera, field/range settings and clip plane, per-layer visibility, opacity
 * and pane scope, the compared-run link, named selection sets, and which
 * analysis/overlay panels were open.
 *
 * **Panel state is open/closed only, never computed results.** A restored
 * panel re-opens through the same show function the toolbar calls, so it
 * recomputes against the mesh that opened rather than trusting numbers saved
 * against another one. Panels that need a picked entity (Inspect, Probe, Plot
 * over time) are deliberately NOT persisted: they are transient two-click
 * flows, not state, and their subjects may not exist on the next open.
 *
 * **The survival rule is "refresh by definition"**, the one selection sets and
 * user layers already follow: a field key or layer id the new model no longer
 * has is dropped and REPORTED (`pruneViewState`), never applied to a mesh it
 * was not saved against. A usable default replaces it.
 *
 * **Reads are tolerant**, like `parseCaseJson`: a malformed entry is dropped
 * with a warning and the rest survives, so a hand-edited or newer-writer file
 * degrades instead of failing an open.
 */

import type { CutShape, Vec3 } from "./shapeCut";
import { DEFAULT_RIBBON_TAB, sanitizeRibbonTab } from "./ribbonSpec";
import { CameraState, isCameraState } from "./cameraState";
import { FieldComponent } from "./fieldScalars";
import { PaneLayoutId, isPaneLayout, paneCount } from "./paneLayout";
import { validatePaneHidden } from "./paneVisibility";
import { SavedLink, validateSavedLink } from "./previewLink";
import { SelectionSet, serializeSelectionSets, validateSelectionSets } from "./selectionCore";
import type { EnvelopeDef, LoadCombinationDef } from "./loadCaseCombine";
import {
  ClipAxis,
  FieldMode,
  PaneClipState,
  PaneFieldState,
  ScalarBarOrientation,
  clonePaneClipState,
  clonePaneFieldState,
  defaultPaneClipState,
  defaultPaneFieldState,
} from "./paneView";
import { ThresholdRule } from "./thresholdCells";

/** A named camera view. Structurally identical to the Camera Bookmarks panel's `CameraBookmark`. */
export interface SavedBookmark {
  name: string;
  state: CameraState;
}

/** `PaneFieldState` with `modes` as a plain array: JSON has no `Set`. */
export type SavedFieldState = Omit<PaneFieldState, "modes"> & { modes: FieldMode[] };

export interface SavedPane {
  field: SavedFieldState;
  clip: PaneClipState;
  /** Omitted when the pane's camera was never captured. */
  camera?: CameraState;
  /**
   * In-preview comparison peer for THIS pane (roadmap item 3): the peer path
   * relative to the mesh folder, forward slashes (the `view.link` convention).
   * The host re-loads it on restore; a peer that no longer resolves is
   * reported and the pane stays single-model.
   */
  comparePeer?: string;
}

export interface ViewState {
  bookmarks: SavedBookmark[];
  /** Omitted: keep the layout the preview opens with. */
  paneLayout?: PaneLayoutId;
  /** One entry per pane of `paneLayout` (at most `MAX_PANES`). */
  panes: SavedPane[];
  /** Curved display of quadratic cells, 1..3 (segments per edge 2^n). Omitted = off. */
  curvedLevel?: number;
  /** Ribbon tab (omitted at the default tab), compact strip, and an explicit show/hide choice (tri-state: absent = follow the setting). */
  ribbonTab?: string;
  ribbonCompact?: true;
  /** While comparing, every pane looks through the camera of the one being turned. */
  sharedCamera?: true;
  ribbonHidden?: boolean;
  /** View-only mirror expansion: axis 0|1|2 (x|y|z) and the plane position (a number, or the bbox side). Omitted = off. */
  mirror?: { axis: 0 | 1 | 2; at: number | "min" | "max" };
  /** View-only revolve of a 2D axisymmetric result. Exclusive with `mirror`. Omitted = off. */
  revolve?: { axis: "x" | "y"; startDeg: number; sweepDeg: number; layers: number };
  /** View-only sector repeat (cyclic symmetry). Exclusive with `mirror` and `revolve`. Omitted = off. */
  sector?: { axis: "x" | "y" | "z"; copies: number; angleDeg?: number };
  /** View-only exploded view by top-level SubModelPart (roadmap item 61). Exclusive with the symmetry views. Omitted = off. */
  explode?: { factor: number; axis?: "x" | "y" | "z" };
  /** View-only space-time extrusion of a planar series (roadmap item 82). Exclusive with the other expansions. Omitted = off. */
  timeExtrude?: { scale: number; stride?: number; from?: number; to?: number };
  /** View-only mode-shape animation state (roadmap item 48). Omitted = off. */
  mode?: { vector: string; frames: number; phase: number };
  /** Element or condition id labels (roadmap item 60). Omitted = node labels / labels off. */
  labels?: { target: "element" | "condition"; source: "id" | "propertyId" | "smp" | "field" };
  /** The Field panel was open (so the saved field overlays are drawn on restore). Omitted = closed. */
  fieldPanel?: boolean;
  /**
   * Analysis/overlay panels that were open, in `PANEL_IDS` order. Restored by
   * re-opening each through its show function (left-dock exclusivity resolves
   * exactly as manual use: the last one opened stays visible). Absent/empty =
   * none open. Open/closed only — computed results are never carried.
   */
  panels: PanelId[];
  /** `layerId -> visible`. Only layers the user's intent is known for. */
  layerVisibility: Record<string, boolean>;
  /** `layerId -> opacity in 0..1`. */
  layerOpacity: Record<string, number>;
  /**
   * `layerId -> pane indices the layer is hidden in` (see `paneVisibility.ts`).
   * An absent layer is shown in every pane, so a sidecar written before this key
   * existed restores exactly as it did. The `layerVisibility` master switch is
   * unaffected: it still means "show this layer", and this is a filter on top.
   */
  layerPaneHidden: Record<string, number[]>;
  /**
   * The compared runs this view was linked with (peer paths relative to this
   * mesh's folder, plus which settings were shared). Identity only: opening it
   * re-links when those previews are open, and never opens or reads a peer.
   */
  link?: SavedLink;
  /**
   * Named selection sets (see `selectionCore.ts`). A predicate set stores its
   * seed and re-resolves on open; an explicit one also stores its id snapshot.
   *
   * Deliberately NOT pruned by `pruneViewState`: `refreshSelection` is the one
   * refresh-by-definition path for selections and the webview runs it as it
   * installs them, so a second prune here would be the same rule in two places.
   */
  selections: SelectionSet[];
  /** Saved load-case combinations (roadmap item 54). */
  combinations?: LoadCombinationDef[];
  /** Saved load-case envelopes (roadmap item 54). */
  envelopes?: EnvelopeDef[];
  /** Cylinder, sphere or box cut on show (roadmap item 134). Omitted = none. */
  shapeCut?: { shape: CutShape; hideMesh: boolean };
  /** Volume view settings (roadmap item 71b): mode + transfer function. Omitted = off. */
  volume?: {
    scalar?: string;
    mode?: "off" | "volume" | "slices" | "contour";
    colormap?: string;
    opacity?: { x: number; a: number }[];
    slice?: [number, number, number];
    sliceOn?: [boolean, boolean, boolean];
    isoValues?: number[];
  };
}

export const MAX_PANES = 4;
export const MAX_BOOKMARKS = 100;
/** A pathological sidecar must not make every open build a million-entry map. */
export const MAX_LAYER_ENTRIES = 5000;

/**
 * Floating analysis/overlay panels whose open state persists. Fixed order, so
 * a save is deterministic and a restore replays opens in a stable sequence.
 * The Field panel is NOT here (it has its own `fieldPanel` key); Inspect,
 * Probe and Plot-over-time are NOT here (they need a picked entity and are
 * transient flows, not state — see the module header).
 */
export const PANEL_IDS = [
  "quality",
  "meshSize",
  "spheres",
  "beams",
  "shells",
  "axes",
  "normals",
  "integrals",
  "flow",
  "streamlines",
  "dataTable",
  "selection",
  "properties",
  "lighting",
  "bookmarks",
  "record",
  "link",
] as const;
export type PanelId = (typeof PANEL_IDS)[number];

const FIELD_MODES: readonly FieldMode[] = ["contour", "quiver", "iso", "deformed", "threshold"];
const MAX_ISO_VALUES = 64;

export function emptyViewState(): ViewState {
  return { bookmarks: [], panes: [], layerVisibility: {}, layerOpacity: {}, layerPaneHidden: {}, selections: [], panels: [] };
}

/** True when the state carries nothing worth writing. */
export function isEmptyViewState(v: ViewState): boolean {
  return (
    v.bookmarks.length === 0 &&
    v.paneLayout === undefined &&
    v.curvedLevel === undefined &&
    v.ribbonTab === undefined &&
    v.ribbonCompact === undefined &&
    v.sharedCamera === undefined &&
    v.ribbonHidden === undefined &&
    v.mirror === undefined &&
    v.revolve === undefined &&
    v.sector === undefined &&
    v.explode === undefined &&
    v.timeExtrude === undefined &&
    v.mode === undefined &&
    v.labels === undefined &&
    v.panes.length === 0 &&
    !v.fieldPanel &&
    v.panels.length === 0 &&
    Object.keys(v.layerVisibility).length === 0 &&
    Object.keys(v.layerOpacity).length === 0 &&
    Object.keys(v.layerPaneHidden).length === 0 &&
    v.selections.length === 0 &&
    v.link === undefined &&
    !(v.combinations && v.combinations.length > 0) &&
    !(v.envelopes && v.envelopes.length > 0) &&
    v.shapeCut === undefined &&
    v.volume === undefined
  );
}

export function fieldToSaved(s: PaneFieldState): SavedFieldState {
  const c = clonePaneFieldState(s);
  return { ...c, modes: [...c.modes] };
}

/** Rebuilds a live field state from a validated saved one (fresh `Set`/arrays). */
export function savedToField(s: SavedFieldState): PaneFieldState {
  return clonePaneFieldState({ ...s, modes: new Set(s.modes) });
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function pair(v: unknown): [number, number] | undefined {
  return Array.isArray(v) && v.length === 2 && isFiniteNumber(v[0]) && isFiniteNumber(v[1])
    ? [v[0], v[1]]
    : undefined;
}

function clampInt(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Math.round(v)));
}

/**
 * Tolerant read of one pane's field state: starts from the defaults and
 * overrides only the keys that parse, warning for each that does not.
 */
function validateFieldState(raw: unknown, colormapFallback: string, label: string, warnings: string[]): SavedFieldState {
  const out = fieldToSaved(defaultPaneFieldState(colormapFallback));
  if (raw === undefined) return out;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    warnings.push(`${label}: field settings are malformed — defaults used.`);
    return out;
  }
  const r = raw as Record<string, unknown>;
  const bad = (key: string): void => {
    warnings.push(`${label}: field.${key} is invalid — default used.`);
  };
  if (r.selectedKey !== undefined) typeof r.selectedKey === "string" ? (out.selectedKey = r.selectedKey) : bad("selectedKey");
  if (r.modes !== undefined) {
    if (Array.isArray(r.modes)) {
      const modes = r.modes.filter((m): m is FieldMode => FIELD_MODES.includes(m as FieldMode));
      if (modes.length !== r.modes.length) bad("modes");
      out.modes = [...new Set(modes)];
    } else bad("modes");
  }
  if (r.colormap !== undefined) typeof r.colormap === "string" && r.colormap ? (out.colormap = r.colormap) : bad("colormap");
  if (r.component !== undefined) {
    const c = r.component;
    if (c === "mag" || (typeof c === "number" && Number.isInteger(c) && c >= 0 && c < 16)) out.component = c as FieldComponent;
    else bad("component");
  }
  if (r.rangeOverride !== undefined) {
    const p = pair(r.rangeOverride);
    p ? (out.rangeOverride = p) : bad("rangeOverride");
  }
  if (r.log !== undefined) typeof r.log === "boolean" ? (out.log = r.log) : bad("log");
  if (r.bands !== undefined) isFiniteNumber(r.bands) ? (out.bands = clampInt(r.bands, 0, 256)) : bad("bands");
  if (r.displayUnit !== undefined) typeof r.displayUnit === "string" ? (out.displayUnit = r.displayUnit) : bad("displayUnit");
  if (r.scalarBar !== undefined) typeof r.scalarBar === "boolean" ? (out.scalarBar = r.scalarBar) : bad("scalarBar");
  if (r.scalarBarOrientation !== undefined) {
    r.scalarBarOrientation === "vertical" || r.scalarBarOrientation === "horizontal"
      ? (out.scalarBarOrientation = r.scalarBarOrientation as ScalarBarOrientation)
      : bad("scalarBarOrientation");
  }
  if (r.isoValues !== undefined) {
    if (Array.isArray(r.isoValues) && r.isoValues.every(isFiniteNumber)) out.isoValues = r.isoValues.slice(0, MAX_ISO_VALUES);
    else bad("isoValues");
  }
  if (r.scale !== undefined) isFiniteNumber(r.scale) && r.scale > 0 ? (out.scale = r.scale) : bad("scale");
  if (r.deformKey !== undefined) typeof r.deformKey === "string" ? (out.deformKey = r.deformKey) : bad("deformKey");
  if (r.deformScale !== undefined) isFiniteNumber(r.deformScale) ? (out.deformScale = r.deformScale) : bad("deformScale");
  // A sidecar written before Auto existed holds a typed factor: keep it manual.
  for (const k of ["symmetric", "symmetricTouched", "showExtremes"] as const) {
    if (r[k] !== undefined) typeof r[k] === "boolean" ? (out[k] = r[k] as boolean) : bad(k);
  }
  if (r.deformAuto === undefined && r.deformScale !== undefined) out.deformAuto = false;
  if (r.deformAuto !== undefined) typeof r.deformAuto === "boolean" ? (out.deformAuto = r.deformAuto) : bad("deformAuto");
  if (r.deformAutoScale !== undefined) isFiniteNumber(r.deformAutoScale) && r.deformAutoScale > 0 ? (out.deformAutoScale = r.deformAutoScale) : bad("deformAutoScale");
  if (r.deformOutline !== undefined) typeof r.deformOutline === "boolean" ? (out.deformOutline = r.deformOutline) : bad("deformOutline");
  if (r.thresholdRange !== undefined) {
    const p = pair(r.thresholdRange);
    p ? (out.thresholdRange = p) : bad("thresholdRange");
  }
  if (r.thresholdRule !== undefined) {
    r.thresholdRule === "all" || r.thresholdRule === "any"
      ? (out.thresholdRule = r.thresholdRule as ThresholdRule)
      : bad("thresholdRule");
  }
  return out;
}

function validateClipState(raw: unknown, label: string, warnings: string[]): PaneClipState {
  const out = defaultPaneClipState();
  if (raw === undefined) return out;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    warnings.push(`${label}: clip settings are malformed — defaults used.`);
    return out;
  }
  const r = raw as Record<string, unknown>;
  const bad = (key: string): void => {
    warnings.push(`${label}: clip.${key} is invalid — default used.`);
  };
  if (r.active !== undefined) typeof r.active === "boolean" ? (out.active = r.active) : bad("active");
  if (r.axis !== undefined) {
    r.axis === 0 || r.axis === 1 || r.axis === 2 || r.axis === "free" ? (out.axis = r.axis as ClipAxis) : bad("axis");
  }
  if (r.flipped !== undefined) typeof r.flipped === "boolean" ? (out.flipped = r.flipped) : bad("flipped");
  if (r.freeNormal !== undefined) {
    const n = r.freeNormal;
    if (Array.isArray(n) && n.length === 3 && n.every(isFiniteNumber) && (n[0] !== 0 || n[1] !== 0 || n[2] !== 0)) {
      out.freeNormal = [n[0], n[1], n[2]];
    } else bad("freeNormal");
  }
  if (r.t !== undefined) isFiniteNumber(r.t) ? (out.t = Math.min(1, Math.max(0, r.t))) : bad("t");
  return out;
}

/**
 * Tolerant read of the sidecar's `view` value. An absent key is the ordinary
 * case (older sidecars) and yields an empty state silently; anything malformed
 * degrades per entry with a warning, never a failed open.
 */
export function validateViewState(raw: unknown, colormapFallback = "Rainbow"): { view: ViewState; warnings: string[] } {
  const warnings: string[] = [];
  const view = emptyViewState();
  if (raw === undefined) return { view, warnings };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { view, warnings: ["View sidecar view state is malformed — ignored."] };
  }
  const r = raw as Record<string, unknown>;

  if (r.bookmarks !== undefined) {
    if (!Array.isArray(r.bookmarks)) warnings.push("View sidecar bookmarks are not an array — ignored.");
    else {
      const seen = new Set<string>();
      r.bookmarks.slice(0, MAX_BOOKMARKS).forEach((b, i) => {
        const e = b as Record<string, unknown> | null;
        if (!e || typeof e !== "object" || typeof e.name !== "string" || !e.name.trim() || !isCameraState(e.state)) {
          warnings.push(`View sidecar bookmark ${i + 1} is malformed — dropped.`);
          return;
        }
        // The panel keys bookmarks by name; a repeat would be unreachable.
        if (seen.has(e.name)) {
          warnings.push(`View sidecar bookmark "${e.name}" is duplicated — later copy dropped.`);
          return;
        }
        seen.add(e.name);
        const s = e.state;
        view.bookmarks.push({
          name: e.name,
          state: {
            position: [...s.position] as CameraState["position"],
            focalPoint: [...s.focalPoint] as CameraState["focalPoint"],
            viewUp: [...s.viewUp] as CameraState["viewUp"],
            parallelScale: s.parallelScale,
          },
        });
      });
      if (r.bookmarks.length > MAX_BOOKMARKS) warnings.push(`View sidecar keeps at most ${MAX_BOOKMARKS} bookmarks — the rest were dropped.`);
    }
  }

  if (r.paneLayout !== undefined) {
    if (isPaneLayout(r.paneLayout)) view.paneLayout = r.paneLayout;
    else warnings.push("View sidecar paneLayout is unknown — layout left as opened.");
  }

  if (typeof r.ribbonTab === "string" && sanitizeRibbonTab(r.ribbonTab) === r.ribbonTab && r.ribbonTab !== DEFAULT_RIBBON_TAB) view.ribbonTab = r.ribbonTab;
  if (r.ribbonCompact === true) view.ribbonCompact = true;
  if (r.sharedCamera === true) view.sharedCamera = true;
  if (typeof r.ribbonHidden === "boolean") view.ribbonHidden = r.ribbonHidden;
  if (r.curvedLevel !== undefined) {
    if (typeof r.curvedLevel === "number" && Number.isFinite(r.curvedLevel)) {
      const lvl = Math.max(0, Math.min(3, Math.floor(r.curvedLevel)));
      if (lvl > 0) view.curvedLevel = lvl;
    } else warnings.push("View sidecar curvedLevel is not a number — ignored.");
  }

  if (r.mirror !== undefined) {
    const m = r.mirror as { axis?: unknown; at?: unknown } | null;
    const axisOk = !!m && (m.axis === 0 || m.axis === 1 || m.axis === 2);
    const atOk = !!m && (m.at === "min" || m.at === "max" || (typeof m.at === "number" && Number.isFinite(m.at)));
    if (axisOk && atOk) view.mirror = { axis: m!.axis as 0 | 1 | 2, at: m!.at as number | "min" | "max" };
    else warnings.push("View sidecar mirror is malformed — ignored.");
  }

  if (r.revolve !== undefined) {
    const m = r.revolve as { axis?: unknown; startDeg?: unknown; sweepDeg?: unknown; layers?: unknown } | null;
    const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
    if (m && (m.axis === "x" || m.axis === "y") && fin(m.startDeg) && fin(m.sweepDeg) && m.sweepDeg !== 0 && Math.abs(m.sweepDeg) <= 360 && fin(m.layers) && m.layers >= 1 && m.layers <= 720) {
      view.revolve = { axis: m.axis, startDeg: m.startDeg, sweepDeg: m.sweepDeg, layers: Math.floor(m.layers) };
      if (view.mirror) {
        delete view.mirror;
        warnings.push("View sidecar holds both mirror and revolve — mirror ignored.");
      }
    } else warnings.push("View sidecar revolve is malformed — ignored.");
  }

  if (r.sector !== undefined) {
    const m = r.sector as { axis?: unknown; copies?: unknown; angleDeg?: unknown } | null;
    const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
    const angleOk = m?.angleDeg === undefined || (fin(m.angleDeg) && m.angleDeg !== 0);
    if (m && (m.axis === "x" || m.axis === "y" || m.axis === "z") && fin(m.copies) && m.copies >= 2 && m.copies <= 360 && angleOk) {
      view.sector = { axis: m.axis, copies: Math.floor(m.copies), ...(fin(m.angleDeg) ? { angleDeg: m.angleDeg } : {}) };
      if (view.mirror || view.revolve) {
        delete view.mirror;
        delete view.revolve;
        warnings.push("View sidecar holds a sector together with another symmetry view — the sector wins.");
      }
    } else warnings.push("View sidecar sector is malformed — ignored.");
  }

  if (r.explode !== undefined) {
    const m = r.explode as { factor?: unknown; axis?: unknown } | null;
    const axisOk = m?.axis === undefined || m.axis === "x" || m.axis === "y" || m.axis === "z";
    if (m && typeof m.factor === "number" && Number.isFinite(m.factor) && m.factor > 0 && m.factor <= 5 && axisOk) {
      view.explode = { factor: m.factor, ...(m.axis ? { axis: m.axis as "x" | "y" | "z" } : {}) };
      if (view.mirror || view.revolve || view.sector) {
        delete view.mirror;
        delete view.revolve;
        delete view.sector;
        warnings.push("View sidecar holds an explode together with another expansion view — the explode wins.");
      }
    } else warnings.push("View sidecar explode is malformed — ignored.");
  }

  if (r.timeExtrude !== undefined) {
    const m = r.timeExtrude as { scale?: unknown; stride?: unknown; from?: unknown; to?: unknown } | null;
    const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
    const strideOk = m?.stride === undefined || (fin(m.stride) && m.stride >= 1 && m.stride <= 1000);
    const fromOk = m?.from === undefined || (fin(m.from) && m.from >= 0);
    const toOk = m?.to === undefined || (fin(m.to) && m.to >= 0);
    if (m && fin(m.scale) && m.scale > 0 && strideOk && fromOk && toOk) {
      view.timeExtrude = {
        scale: m.scale,
        ...(m.stride !== undefined ? { stride: Math.floor(m.stride as number) } : {}),
        ...(m.from !== undefined ? { from: Math.floor(m.from as number) } : {}),
        ...(m.to !== undefined ? { to: Math.floor(m.to as number) } : {}),
      };
      if (view.mirror || view.revolve || view.sector || view.explode) {
        delete view.mirror;
        delete view.revolve;
        delete view.sector;
        delete view.explode;
        warnings.push("View sidecar holds a time extrude together with another expansion view — the time extrude wins.");
      }
    } else warnings.push("View sidecar timeExtrude is malformed — ignored.");
  }

  if (r.mode !== undefined) {
    const m = r.mode as { vector?: unknown; frames?: unknown; phase?: unknown } | null;
    if (
      m &&
      typeof m.vector === "string" &&
      m.vector.length > 0 &&
      typeof m.frames === "number" &&
      Number.isInteger(m.frames) &&
      m.frames >= 4 &&
      m.frames <= 240 &&
      typeof m.phase === "number" &&
      Number.isFinite(m.phase)
    ) {
      view.mode = { vector: m.vector, frames: m.frames, phase: m.phase };
    } else warnings.push("View sidecar mode is malformed — ignored.");
  }

  if (r.labels !== undefined) {
    const m = r.labels as { target?: unknown; source?: unknown } | null;
    if (m && (m.target === "element" || m.target === "condition") && (m.source === "id" || m.source === "propertyId" || m.source === "smp" || m.source === "field")) {
      view.labels = { target: m.target, source: m.source };
    } else warnings.push("View sidecar labels is malformed — ignored.");
  }

  if (r.panes !== undefined) {
    if (!Array.isArray(r.panes)) warnings.push("View sidecar panes are not an array — ignored.");
    else {
      r.panes.slice(0, MAX_PANES).forEach((p, i) => {
        const label = `Pane ${i + 1}`;
        if (!p || typeof p !== "object" || Array.isArray(p)) {
          warnings.push(`${label}: settings are malformed — defaults used.`);
          view.panes.push({ field: fieldToSaved(defaultPaneFieldState(colormapFallback)), clip: defaultPaneClipState() });
          return;
        }
        const e = p as Record<string, unknown>;
        const pane: SavedPane = {
          field: validateFieldState(e.field, colormapFallback, label, warnings),
          clip: validateClipState(e.clip, label, warnings),
        };
        if (e.camera !== undefined) {
          if (isCameraState(e.camera)) {
            const c = e.camera;
            pane.camera = {
              position: [...c.position] as CameraState["position"],
              focalPoint: [...c.focalPoint] as CameraState["focalPoint"],
              viewUp: [...c.viewUp] as CameraState["viewUp"],
              parallelScale: c.parallelScale,
            };
          } else warnings.push(`${label}: camera is invalid — current camera kept.`);
        }
        if (e.comparePeer !== undefined) {
          if (typeof e.comparePeer === "string" && e.comparePeer.length > 0 && e.comparePeer.length < 1024) {
            pane.comparePeer = e.comparePeer;
          } else warnings.push(`${label}: comparePeer is not a usable path — dropped.`);
        }
        view.panes.push(pane);
      });
    }
  }

  if (r.fieldPanel !== undefined) {
    if (typeof r.fieldPanel === "boolean") {
      if (r.fieldPanel) view.fieldPanel = true;
    } else warnings.push("View sidecar fieldPanel is not a boolean — ignored.");
  }

  if (r.panels !== undefined) {
    if (!Array.isArray(r.panels)) warnings.push("View sidecar panels are not an array — ignored.");
    else {
      const seen = new Set<string>();
      for (const p of r.panels) {
        if (typeof p !== "string" || !(PANEL_IDS as readonly string[]).includes(p)) {
          warnings.push(`View sidecar panel "${String(p)}" is unknown — dropped.`);
        } else if (seen.has(p)) {
          warnings.push(`View sidecar panel "${p}" is repeated — opened once.`);
        } else seen.add(p);
      }
      // In PANEL_IDS order, deduplicated: a restore replays opens in a
      // stable sequence and a hand-written repeat opens once, not twice.
      view.panels = PANEL_IDS.filter((id) => seen.has(id));
    }
  }

  if (r.layerVisibility !== undefined) {
    if (typeof r.layerVisibility !== "object" || r.layerVisibility === null || Array.isArray(r.layerVisibility)) {
      warnings.push("View sidecar layerVisibility is malformed — ignored.");
    } else {
      let n = 0;
      for (const [id, v] of Object.entries(r.layerVisibility as Record<string, unknown>)) {
        if (typeof v !== "boolean") {
          warnings.push(`View sidecar layerVisibility["${id}"] is not a boolean — dropped.`);
          continue;
        }
        if (n++ >= MAX_LAYER_ENTRIES) {
          warnings.push(`View sidecar keeps at most ${MAX_LAYER_ENTRIES} visibility entries — the rest were dropped.`);
          break;
        }
        view.layerVisibility[id] = v;
      }
    }
  }

  if (r.layerOpacity !== undefined) {
    if (typeof r.layerOpacity !== "object" || r.layerOpacity === null || Array.isArray(r.layerOpacity)) {
      warnings.push("View sidecar layerOpacity is malformed — ignored.");
    } else {
      let n = 0;
      for (const [id, v] of Object.entries(r.layerOpacity as Record<string, unknown>)) {
        if (!isFiniteNumber(v)) {
          warnings.push(`View sidecar layerOpacity["${id}"] is not a number — dropped.`);
          continue;
        }
        if (n++ >= MAX_LAYER_ENTRIES) {
          warnings.push(`View sidecar keeps at most ${MAX_LAYER_ENTRIES} opacity entries — the rest were dropped.`);
          break;
        }
        view.layerOpacity[id] = Math.min(1, Math.max(0, v));
      }
    }
  }

  if (r.layerPaneHidden !== undefined) {
    if (typeof r.layerPaneHidden !== "object" || r.layerPaneHidden === null || Array.isArray(r.layerPaneHidden)) {
      warnings.push("View sidecar layerPaneHidden is malformed — ignored.");
    } else {
      let n = 0;
      for (const [id, raw] of Object.entries(r.layerPaneHidden as Record<string, unknown>)) {
        const { hidden, dropped } = validatePaneHidden(raw, MAX_PANES);
        if (dropped > 0) warnings.push(`View sidecar layerPaneHidden["${id}"] had ${dropped} invalid pane ${dropped === 1 ? "entry" : "entries"} — dropped.`);
        if (!hidden) continue;
        if (n++ >= MAX_LAYER_ENTRIES) {
          warnings.push(`View sidecar keeps at most ${MAX_LAYER_ENTRIES} pane-scope entries — the rest were dropped.`);
          break;
        }
        view.layerPaneHidden[id] = hidden;
      }
    }
  }

  if (r.link !== undefined) {
    const parsed = validateSavedLink(r.link);
    if (parsed.link) view.link = parsed.link;
    warnings.push(...parsed.warnings);
  }

  if (r.selections !== undefined) {
    const parsed = validateSelectionSets(r.selections);
    view.selections = parsed.sets;
    warnings.push(...parsed.warnings);
  }
  const rawRec = raw as Record<string, unknown>;
  if (Array.isArray(rawRec.combinations)) {
    const combos: LoadCombinationDef[] = [];
    for (const item of rawRec.combinations) {
      if (!item || typeof item !== "object") { warnings.push("Dropped malformed combination."); continue; }
      const c = item as Record<string, unknown>;
      if (typeof c.name !== "string" || !c.name.trim() || !Array.isArray(c.terms)) {
        warnings.push("Dropped invalid combination entry.");
        continue;
      }
      const terms = c.terms
        .filter((t): t is Record<string, unknown> => !!t && typeof t === "object")
        .filter((t) => typeof t.path === "string" && t.path.trim().length > 0 && isFiniteNumber(t.factor))
        .map((t) => ({
          path: String(t.path),
          factor: Number(t.factor),
          ...(typeof t.frame === "number" && Number.isInteger(t.frame) && t.frame >= 0 ? { frame: t.frame } : {}),
          ...(typeof t.label === "string" && t.label.trim() ? { label: t.label.trim() } : {}),
        }));
      if (terms.length === 0) { warnings.push(`Combination "${c.name}" had no valid terms.`); continue; }
      const fields = Array.isArray(c.fields) ? c.fields.filter((f): f is string => typeof f === "string" && f.length > 0) : undefined;
      combos.push({ name: c.name.trim(), terms, ...(fields && fields.length > 0 ? { fields } : {}) });
    }
    if (combos.length > 0) view.combinations = combos;
  }
  if (Array.isArray(rawRec.envelopes)) {
    const envs: EnvelopeDef[] = [];
    for (const item of rawRec.envelopes) {
      if (!item || typeof item !== "object") { warnings.push("Dropped malformed envelope."); continue; }
      const e = item as Record<string, unknown>;
      const mode = e.mode === "max" || e.mode === "min" || e.mode === "absMax" ? e.mode : undefined;
      if (typeof e.name !== "string" || !e.name.trim() || !mode || !Array.isArray(e.sources)) {
        warnings.push("Dropped invalid envelope entry.");
        continue;
      }
      const sources = e.sources
        .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
        .filter((s) => (typeof s.path === "string" && s.path.trim().length > 0) || (typeof s.combination === "string" && s.combination.trim().length > 0))
        .map((s) => ({
          ...(typeof s.path === "string" && s.path.trim() ? { path: s.path.trim() } : {}),
          ...(typeof s.combination === "string" && s.combination.trim() ? { combination: s.combination.trim() } : {}),
          ...(typeof s.frame === "number" && Number.isInteger(s.frame) && s.frame >= 0 ? { frame: s.frame } : {}),
          ...(typeof s.label === "string" && s.label.trim() ? { label: s.label.trim() } : {}),
        }));
      if (sources.length === 0) { warnings.push(`Envelope "${e.name}" had no valid sources.`); continue; }
      const fields = Array.isArray(e.fields) ? e.fields.filter((f): f is string => typeof f === "string" && f.length > 0) : undefined;
      envs.push({ name: e.name.trim(), mode, sources, ...(fields && fields.length > 0 ? { fields } : {}) });
    }
    if (envs.length > 0) view.envelopes = envs;
  }
  if (rawRec.shapeCut !== undefined) {
    const raw = rawRec.shapeCut as { shape?: unknown; hideMesh?: unknown } | null;
    const shape = raw && typeof raw === "object" ? savedCutShape(raw.shape) : undefined;
    if (shape) view.shapeCut = { shape, hideMesh: raw!.hideMesh !== false };
    else warnings.push("View sidecar shapeCut is malformed — ignored.");
  }
  if (rawRec.volume !== undefined) {
    const vv = rawRec.volume as Record<string, unknown>;
    if (vv && typeof vv === "object" && !Array.isArray(vv)) {
      const out: NonNullable<ViewState["volume"]> = {};
      if (typeof vv.scalar === "string" && vv.scalar) out.scalar = vv.scalar;
      if (vv.mode === "off" || vv.mode === "volume" || vv.mode === "slices" || vv.mode === "contour") {
        if (vv.mode !== "off") out.mode = vv.mode as NonNullable<ViewState["volume"]>["mode"];
      } else if (vv.mode !== undefined) warnings.push("View sidecar volume.mode is unknown — ignored.");
      if (typeof vv.colormap === "string" && vv.colormap) out.colormap = vv.colormap;
      if (Array.isArray(vv.opacity)) {
        const pts = (vv.opacity as unknown[]).filter(
          (p): p is { x: number; a: number } =>
            !!p && typeof p === "object" && isFiniteNumber((p as { x?: unknown }).x) && isFiniteNumber((p as { a?: unknown }).a)
        ).map((p) => ({ x: Math.min(1, Math.max(0, p.x)), a: Math.min(1, Math.max(0, p.a)) }));
        if (pts.length >= 2) out.opacity = pts;
      }
      if (
        Array.isArray(vv.slice) && vv.slice.length === 3 && vv.slice.every(isFiniteNumber) &&
        Array.isArray(vv.sliceOn) && vv.sliceOn.length === 3 && vv.sliceOn.every((v) => typeof v === "boolean")
      ) {
        out.slice = [Math.floor(vv.slice[0]), Math.floor(vv.slice[1]), Math.floor(vv.slice[2])];
        out.sliceOn = [vv.sliceOn[0] as boolean, vv.sliceOn[1] as boolean, vv.sliceOn[2] as boolean];
      }
      if (Array.isArray(vv.isoValues) && vv.isoValues.every(isFiniteNumber)) out.isoValues = (vv.isoValues as number[]).slice(0, 4);
      if (Object.keys(out).length > 0) view.volume = out;
    } else warnings.push("View sidecar volume is malformed — ignored.");
  }

  return { view, warnings };
}

function savedCutShape(raw: unknown): CutShape | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Record<string, unknown>;
  const triple = (v: unknown): Vec3 | undefined => (Array.isArray(v) && v.length === 3 && v.every(isFiniteNumber) ? [v[0], v[1], v[2]] as Vec3 : undefined);
  const radius = isFiniteNumber(s.radius) && s.radius > 0 ? s.radius : undefined;
  const center = triple(s.kind === "cylinder" ? s.origin : s.center);
  if (!center) return undefined;
  if (s.kind === "box") {
    const halfExtents = triple(s.halfExtents);
    return halfExtents?.every((h) => h > 0) ? { kind: "box", center, halfExtents } : undefined;
  }
  if (radius === undefined) return undefined;
  if (s.kind === "sphere") return { kind: "sphere", center, radius };
  const axis = triple(s.axis);
  return s.kind === "cylinder" && axis?.some((v) => v !== 0) ? { kind: "cylinder", origin: center, axis, radius } : undefined;
}

/** The plain-JSON form written under the sidecar's `view` key (fresh copies, no shared references). */
export function serializeViewState(v: ViewState): Record<string, unknown> {
  const out: Record<string, unknown> = {
    bookmarks: v.bookmarks.map((b) => ({
      name: b.name,
      state: {
        position: [...b.state.position],
        focalPoint: [...b.state.focalPoint],
        viewUp: [...b.state.viewUp],
        parallelScale: b.state.parallelScale,
      },
    })),
    panes: v.panes.slice(0, MAX_PANES).map((p) => {
      const pane: Record<string, unknown> = {
        field: fieldToSaved(savedToField(p.field)),
        clip: clonePaneClipState(p.clip),
      };
      if (p.camera) {
        pane.camera = {
          position: [...p.camera.position],
          focalPoint: [...p.camera.focalPoint],
          viewUp: [...p.camera.viewUp],
          parallelScale: p.camera.parallelScale,
        };
      }
      if (p.comparePeer) pane.comparePeer = p.comparePeer;
      return pane;
    }),
    layerVisibility: { ...v.layerVisibility },
    layerOpacity: { ...v.layerOpacity },
  };
  // Additive keys: written only when something is scoped, linked, selected or
  // open, so a sidecar nobody used the feature on stays byte-identical to what
  // older versions wrote.
  const scoped = Object.entries(v.layerPaneHidden).filter(([, hidden]) => hidden.length > 0);
  if (scoped.length > 0) out.layerPaneHidden = Object.fromEntries(scoped.map(([id, hidden]) => [id, [...hidden]]));
  if (v.link && v.link.peers.length > 0) out.link = { peers: [...v.link.peers], settings: { ...v.link.settings } };
  if (v.selections.length > 0) out.selections = serializeSelectionSets(v.selections);
  if (v.panels.length > 0) out.panels = [...v.panels];
  if (v.paneLayout) out.paneLayout = v.paneLayout;
  if (v.curvedLevel) out.curvedLevel = v.curvedLevel;
  if (v.ribbonTab && v.ribbonTab !== DEFAULT_RIBBON_TAB) out.ribbonTab = v.ribbonTab;
  if (v.ribbonCompact) out.ribbonCompact = true;
  if (v.sharedCamera) out.sharedCamera = true;
  if (typeof v.ribbonHidden === "boolean") out.ribbonHidden = v.ribbonHidden;
  if (v.mirror) out.mirror = { axis: v.mirror.axis, at: v.mirror.at };
  if (v.revolve) out.revolve = { ...v.revolve };
  if (v.sector) out.sector = { ...v.sector };
  if (v.explode) out.explode = { ...v.explode };
  if (v.timeExtrude) out.timeExtrude = { ...v.timeExtrude };
  if (v.mode) out.mode = { ...v.mode };
  if (v.labels) out.labels = { ...v.labels };
  if (v.fieldPanel) out.fieldPanel = true;
  if (v.combinations && v.combinations.length > 0) {
    out.combinations = v.combinations.map((c) => ({
      name: c.name,
      terms: c.terms.map((t) => ({ ...t })),
      ...(c.fields ? { fields: [...c.fields] } : {}),
    }));
  }
  if (v.envelopes && v.envelopes.length > 0) {
    out.envelopes = v.envelopes.map((e) => ({
      name: e.name,
      mode: e.mode,
      sources: e.sources.map((s) => ({ ...s })),
      ...(e.fields ? { fields: [...e.fields] } : {}),
    }));
  }
  if (v.shapeCut) out.shapeCut = { shape: { ...v.shapeCut.shape }, hideMesh: v.shapeCut.hideMesh };
  if (v.volume && Object.keys(v.volume).length > 0) {
    out.volume = {
      ...(v.volume.scalar ? { scalar: v.volume.scalar } : {}),
      ...(v.volume.mode ? { mode: v.volume.mode } : {}),
      ...(v.volume.colormap ? { colormap: v.volume.colormap } : {}),
      ...(v.volume.opacity ? { opacity: v.volume.opacity.map((p) => ({ ...p })) } : {}),
      ...(v.volume.slice ? { slice: [...v.volume.slice] } : {}),
      ...(v.volume.sliceOn ? { sliceOn: [...v.volume.sliceOn] } : {}),
      ...(v.volume.isoValues ? { isoValues: [...v.volume.isoValues] } : {}),
    };
  }
  return out;
}

/** What the loaded model offers a restored view to refer to. */
export interface ViewStateContext {
  /** `kind:variable` keys of every field in the model (`fieldInventoryKey`). */
  fieldKeys: ReadonlySet<string>;
  /** Layer ids in the built scene. Omit to skip layer pruning (scene not built yet). */
  layerIds?: ReadonlySet<string>;
}

/**
 * Refresh by definition: drops what the model no longer has and returns a
 * human-readable report of every drop. Never mutates its input.
 *
 * **Selection sets are carried through untouched, and that is deliberate.**
 * `refreshSelection` (selectionCore.ts) is the one refresh-by-definition path
 * for selections — the webview already runs it on every new model and as it
 * installs a restored set list — so pruning here as well would be the same
 * rule implemented twice, which is how the two copies drift apart.
 *
 * A pane whose selected field vanished loses the settings that only made
 * sense for that field (range, iso values, threshold window, display unit) but
 * keeps colormap, bands and the like — they are presentation choices, not
 * references.
 */
export function pruneViewState(view: ViewState, ctx: ViewStateContext): { view: ViewState; dropped: string[] } {
  const dropped: string[] = [];
  const panes = view.panes.map((p, i) => {
    const f = { ...p.field, isoValues: [...p.field.isoValues], modes: [...p.field.modes] };
    const label = `Pane ${i + 1}`;
    if (f.selectedKey && !ctx.fieldKeys.has(f.selectedKey)) {
      dropped.push(`${label}: field "${f.selectedKey}" is not in this mesh.`);
      f.selectedKey = "";
      f.rangeOverride = undefined;
      f.thresholdRange = undefined;
      f.displayUnit = undefined;
      f.isoValues = [];
      f.component = "mag";
    }
    if (f.deformKey && !ctx.fieldKeys.has(f.deformKey)) {
      dropped.push(`${label}: deformation field "${f.deformKey}" is not in this mesh.`);
      f.deformKey = "";
    }
    // No deform field, no reference: an outline carried over from a mesh with
    // one would otherwise sit on, restoring as a toggle that draws nothing.
    if (!f.deformKey && f.deformOutline) {
      dropped.push(`${label}: undeformed outline needs a deformation field — turned off.`);
      f.deformOutline = false;
    }
    return { ...p, field: f, clip: clonePaneClipState(p.clip) };
  });
  let layerVisibility = { ...view.layerVisibility };
  let layerOpacity = { ...view.layerOpacity };
  // Pane scopes refer to panes of the saved layout; an index the layout does not have is meaningless.
  const paneLimit = view.paneLayout ? paneCount(view.paneLayout) : MAX_PANES;
  let layerPaneHidden: Record<string, number[]> = {};
  for (const [id, hidden] of Object.entries(view.layerPaneHidden)) {
    const kept = hidden.filter((i) => i < paneLimit);
    if (kept.length > 0) layerPaneHidden[id] = kept;
  }
  if (ctx.layerIds) {
    const ids = ctx.layerIds;
    const missing = new Set<string>();
    const keep = <T>(rec: Record<string, T>): Record<string, T> => {
      const out: Record<string, T> = {};
      for (const [id, v] of Object.entries(rec)) {
        if (ids.has(id)) out[id] = v;
        else missing.add(id);
      }
      return out;
    };
    layerVisibility = keep(layerVisibility);
    layerOpacity = keep(layerOpacity);
    layerPaneHidden = keep(layerPaneHidden);
    if (missing.size > 0) dropped.push(`${missing.size} saved layer setting${missing.size === 1 ? "" : "s"} no longer match a layer in this mesh.`);
  }
  return { view: { ...view, panes, layerVisibility, layerOpacity, layerPaneHidden }, dropped };
}
