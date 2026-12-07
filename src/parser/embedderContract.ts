/**
 * Additive embedder contracts (roadmap item 73): versioned message payloads,
 * command catalogue export/invocation, history state, selection summary,
 * focused-panel registry, camera sync, and navigation presets.
 *
 * Pure module (no vscode / DOM / fs imports) so both the extension host, the
 * webview bundle, and Node tests share the exact same types and builders.
 */

import {
  COMMANDS,
  CommandAction,
  CommandCategory,
  CommandSpec,
  ParamSpec,
} from "./commandSpec";
import { parseCommandLine } from "./commandParse";
import { OP_LABELS } from "./opLabels";
import type { CameraState } from "./cameraState";

function findCommandSpec(name: string): CommandSpec | undefined {
  const key = name.trim().toLowerCase();
  return COMMANDS.find(
    (c) => c.name.toLowerCase() === key || c.aliases?.some((a) => a.toLowerCase() === key)
  );
}

export const EMBEDDER_PROTOCOL_VERSION = 1 as const;

// ---------------------------------------------------------------------------
// (a) Command catalogue
// ---------------------------------------------------------------------------

export interface EmbedderAvailabilityContext {
  hasModel?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  hasHistory?: boolean;
  isBusy?: boolean;
  hasProblemtype?: boolean;
}

export interface EmbedderCommandEntry {
  id: string;
  title: string;
  category: CommandCategory | "menu";
  summary: string;
  params: readonly ParamSpec[];
  aliases?: readonly string[];
  /** VS Code / palette command id when one exists (e.g. `kratos.mdpa.*`). */
  commandId?: string;
  available: boolean;
  unavailableReason?: string;
  source: "command" | "menu";
}

function commandAvailability(
  spec: CommandSpec,
  ctx: EmbedderAvailabilityContext
): { available: boolean; unavailableReason?: string } {
  const hasModel = ctx.hasModel ?? true;
  const canUndo = ctx.canUndo ?? false;
  const canRedo = ctx.canRedo ?? false;
  const hasHistory = ctx.hasHistory ?? (canUndo || canRedo);
  const isBusy = ctx.isBusy ?? false;

  if (spec.name === "cancel") {
    return isBusy
      ? { available: true }
      : { available: false, unavailableReason: "No operation is currently running." };
  }
  if (spec.category === "operation") {
    if (!hasModel) return { available: false, unavailableReason: "No mesh is loaded." };
    if (isBusy) return { available: false, unavailableReason: "An operation is already running." };
    return { available: true };
  }
  if (spec.name === "undo") {
    return canUndo
      ? { available: true }
      : { available: false, unavailableReason: "Nothing to undo." };
  }
  if (spec.name === "redo") {
    return canRedo
      ? { available: true }
      : { available: false, unavailableReason: "Nothing to redo." };
  }
  if (spec.name === "clear" || spec.name === "revert" || spec.name === "saveOps") {
    return hasHistory
      ? { available: true }
      : { available: false, unavailableReason: "Operation history is empty." };
  }
  if (
    spec.category === "file" &&
    spec.name !== "open" &&
    spec.name !== "loadProblem"
  ) {
    return hasModel
      ? { available: true }
      : { available: false, unavailableReason: "No mesh is loaded." };
  }
  if (spec.category === "case" && ctx.hasProblemtype === false) {
    return { available: false, unavailableReason: "Problemtype panel is not open." };
  }
  return { available: true };
}

function titleForCommand(spec: CommandSpec): string {
  if (spec.category === "operation" && spec.name in OP_LABELS) {
    return OP_LABELS[spec.name as keyof typeof OP_LABELS];
  }
  return spec.name;
}

/**
 * Builds the complete embedder command catalogue from `COMMANDS` and optional
 * `MENU_ACTION_COMMANDS` (`action -> kratos.mdpa.*` command id).
 */
export function buildCommandCatalogue(
  ctx: EmbedderAvailabilityContext = {},
  menuCommands: Readonly<Record<string, string>> = {}
): EmbedderCommandEntry[] {
  const entries: EmbedderCommandEntry[] = [];
  const seenActions = new Set<string>();

  for (const spec of COMMANDS) {
    const avail = commandAvailability(spec, ctx);
    let commandId: string | undefined;
    if (spec.exec.kind === "ui") {
      seenActions.add(spec.exec.action);
      commandId = menuCommands[spec.exec.action];
    } else if (spec.name in menuCommands) {
      seenActions.add(spec.name);
      commandId = menuCommands[spec.name];
    }
    entries.push({
      id: spec.name,
      title: titleForCommand(spec),
      category: spec.category,
      summary: spec.summary,
      params: spec.params,
      ...(spec.aliases ? { aliases: spec.aliases } : {}),
      ...(commandId ? { commandId } : {}),
      ...avail,
      source: "command",
    });
  }

  for (const [action, commandId] of Object.entries(menuCommands)) {
    if (seenActions.has(action)) continue;
    entries.push({
      id: commandId,
      title: action,
      category: "menu",
      summary: `Invoke menu/toolbar action "${action}"`,
      params: [],
      commandId,
      available: true,
      source: "menu",
    });
  }

  return entries;
}

function formatArgValue(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") {
    return /[\s=;"']/.test(v) ? JSON.stringify(v) : v;
  }
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}

/**
 * Resolves an embedder command invocation by `id` (command name, alias, or
 * `kratos.mdpa.*` menu command id) and optional argument map/command-line string.
 */
export function resolveEmbedderCommandInvocation(
  id: string,
  args?: Record<string, unknown> | string,
  menuCommands: Readonly<Record<string, string>> = {}
):
  | { ok: true; action: CommandAction }
  | { ok: true; menuAction: string; commandId: string }
  | { ok: false; error: string } {
  const trimmed = id.trim();
  if (!trimmed) return { ok: false, error: "Empty command id." };

  let spec = findCommandSpec(trimmed);
  if (!spec) {
    // Match by VS Code command id -> menu action -> ui CommandSpec
    const matchedAction = Object.entries(menuCommands).find(
      ([action, cmdId]) => cmdId === trimmed || action === trimmed
    );
    if (matchedAction) {
      const [action, commandId] = matchedAction;
      const uiSpec = COMMANDS.find(
        (c) => (c.exec.kind === "ui" && c.exec.action === action) || c.name === action
      );
      if (uiSpec) spec = uiSpec;
      else return { ok: true, menuAction: action, commandId };
    }
  }

  if (!spec) {
    return { ok: false, error: `Unknown command "${id}".` };
  }

  let line = spec.name;
  if (typeof args === "string" && args.trim()) {
    line = `${spec.name} ${args.trim()}`;
  } else if (args && typeof args === "object") {
    const parts: string[] = [spec.name];
    for (const [k, v] of Object.entries(args)) {
      if (v === undefined) continue;
      parts.push(`${k}=${formatArgValue(v)}`);
    }
    line = parts.join(" ");
  }

  const parsed = parseCommandLine(line);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (parsed.steps.length === 0) return { ok: false, error: "No action produced." };
  return { ok: true, action: parsed.steps[0] };
}

// ---------------------------------------------------------------------------
// (b) Undo routing / historyState
// ---------------------------------------------------------------------------

export interface HistoryStatePayload {
  type: "historyState";
  version: typeof EMBEDDER_PROTOCOL_VERSION;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  appliedCount: number;
  undoneCount: number;
}

export function buildHistoryState(opts: {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  appliedCount?: number;
  undoneCount?: number;
}): HistoryStatePayload {
  return {
    type: "historyState",
    version: EMBEDDER_PROTOCOL_VERSION,
    canUndo: opts.canUndo,
    canRedo: opts.canRedo,
    ...(opts.undoLabel ? { undoLabel: opts.undoLabel } : {}),
    ...(opts.redoLabel ? { redoLabel: opts.redoLabel } : {}),
    appliedCount: opts.appliedCount ?? 0,
    undoneCount: opts.undoneCount ?? 0,
  };
}

// ---------------------------------------------------------------------------
// (c) Selection event
// ---------------------------------------------------------------------------

export const SELECTION_SAMPLE_LIMIT = 50;

export type SelectionSampleKind = "node" | "element" | "condition" | "geometry";

export interface SelectionChangedPayload {
  type: "selectionChanged";
  version: typeof EMBEDDER_PROTOCOL_VERSION;
  kinds: {
    nodes: number;
    elements: number;
    conditions: number;
    geometries: number;
  };
  totalCount: number;
  subModelParts: string[];
  sampleIds: { kind: SelectionSampleKind; id: number }[];
  truncated: boolean;
}

export function buildSelectionChangedPayload(input: {
  nodeIds?: Iterable<number>;
  elementIds?: Iterable<number>;
  conditionIds?: Iterable<number>;
  geometryIds?: Iterable<number>;
  subModelParts?: Iterable<string>;
  sampleLimit?: number;
}): SelectionChangedPayload {
  const limit = Math.max(0, input.sampleLimit ?? SELECTION_SAMPLE_LIMIT);
  const nodes = input.nodeIds ? [...input.nodeIds] : [];
  const elements = input.elementIds ? [...input.elementIds] : [];
  const conditions = input.conditionIds ? [...input.conditionIds] : [];
  const geometries = input.geometryIds ? [...input.geometryIds] : [];
  const totalCount = nodes.length + elements.length + conditions.length + geometries.length;

  const sampleIds: { kind: SelectionSampleKind; id: number }[] = [];
  const push = (kind: SelectionSampleKind, ids: number[]): void => {
    for (const id of ids) {
      if (sampleIds.length >= limit) return;
      sampleIds.push({ kind, id });
    }
  };
  push("node", nodes);
  push("element", elements);
  push("condition", conditions);
  push("geometry", geometries);

  const subModelParts = [...new Set(input.subModelParts ?? [])].sort();
  return {
    type: "selectionChanged",
    version: EMBEDDER_PROTOCOL_VERSION,
    kinds: {
      nodes: nodes.length,
      elements: elements.length,
      conditions: conditions.length,
      geometries: geometries.length,
    },
    totalCount,
    subModelParts,
    sampleIds,
    truncated: totalCount > sampleIds.length,
  };
}

// ---------------------------------------------------------------------------
// (d) Focused panel
// ---------------------------------------------------------------------------

export interface EmbedderPanelInfo {
  id: string;
  title: string;
  guidePage: string;
}

/** Stable published panel ids mapped to their title and documentation page. */
export const EMBEDDER_PANELS: Readonly<Record<string, EmbedderPanelInfo>> = {
  viewport: { id: "viewport", title: "3D Viewport", guidePage: "doc/guide/viewer.md" },
  inspect: { id: "inspect", title: "Inspect", guidePage: "doc/guide/viewer.md" },
  field: { id: "field", title: "Fields", guidePage: "doc/guide/fields.md" },
  clip: { id: "clip", title: "Clip Plane", guidePage: "doc/guide/viewer.md" },
  selection: { id: "selection", title: "Selection", guidePage: "doc/guide/selection.md" },
  outline: { id: "outline", title: "Model Outline", guidePage: "doc/guide/viewer.md" },
  problemtype: { id: "problemtype", title: "Kratos Case / Problemtype", guidePage: "doc/guide/problemtypes.md" },
  meshEdit: { id: "meshEdit", title: "Mesh Modification", guidePage: "doc/guide/operations.md" },
  remesh: { id: "remesh", title: "Remesh (MMG)", guidePage: "doc/guide/remeshing.md" },
  analysis: { id: "analysis", title: "Mesh Analysis", guidePage: "doc/guide/analysis.md" },
  probe: { id: "probe", title: "Line Probe", guidePage: "doc/guide/analysis.md" },
  series: { id: "series", title: "Plot Over Time", guidePage: "doc/guide/scientific-plots.md" },
  aleQuality: { id: "aleQuality", title: "ALE Mesh Quality", guidePage: "doc/guide/ale-quality.md" },
  modeAnimation: { id: "modeAnimation", title: "Mode Animation", guidePage: "doc/guide/mode-animation.md" },
  recoverFlux: { id: "recoverFlux", title: "Recovered Boundary Flux", guidePage: "doc/guide/recovered-flux.md" },
  sectionResultant: { id: "sectionResultant", title: "Section Resultant & Linearisation", guidePage: "doc/guide/analysis.md" },
  loadCombine: { id: "loadCombine", title: "Load-Case Combination & Envelope", guidePage: "doc/guide/load-combinations.md" },
  screenshot: { id: "screenshot", title: "Screenshot", guidePage: "doc/guide/viewer.md" },
  recorder: { id: "recorder", title: "Recorder", guidePage: "doc/guide/viewer.md" },
  bookmarks: { id: "bookmarks", title: "Camera Bookmarks", guidePage: "doc/guide/viewer.md" },
  linkPreviews: { id: "linkPreviews", title: "Link Previews", guidePage: "doc/guide/viewer.md" },
  quality: { id: "quality", title: "Mesh Quality", guidePage: "doc/guide/analysis.md" },
  meshSize: { id: "meshSize", title: "Mesh Size", guidePage: "doc/guide/remeshing.md" },
  integrals: { id: "integrals", title: "Region Integrals", guidePage: "doc/guide/analysis.md" },
  streamlines: { id: "streamlines", title: "Streamlines", guidePage: "doc/guide/fields.md" },
  flowBalance: { id: "flowBalance", title: "Flow Balance", guidePage: "doc/guide/analysis.md" },
  spheres: { id: "spheres", title: "DEM Spheres", guidePage: "doc/guide/viewer.md" },
  volume: { id: "volume", title: "Volume Rendering", guidePage: "doc/guide/fields.md" },
  beams: { id: "beams", title: "Beams", guidePage: "doc/guide/viewer.md" },
  exportReport: { id: "exportReport", title: "Export Fidelity Report", guidePage: "doc/guide/export.md" },
  optimizationProgress: { id: "optimizationProgress", title: "Optimization Progress", guidePage: "doc/guide/optimization.md" },
  windTunnel: { id: "windTunnel", title: "Virtual Wind Tunnel", guidePage: "doc/guide/wind-tunnel.md" },
  commandLine: { id: "commandLine", title: "Command Line", guidePage: "doc/guide/command-line.md" },
  flowgraph: { id: "flowgraph", title: "Flowgraph", guidePage: "doc/guide/flowgraph.md" },
};

export interface PanelFocusedPayload {
  type: "panelFocused";
  version: typeof EMBEDDER_PROTOCOL_VERSION;
  panelId: string;
  title: string;
  guidePage: string;
}

export function buildPanelFocusedPayload(panelId: string): PanelFocusedPayload {
  const info = EMBEDDER_PANELS[panelId] ?? {
    id: panelId,
    title: panelId,
    guidePage: "doc/guide/viewer.md",
  };
  return {
    type: "panelFocused",
    version: EMBEDDER_PROTOCOL_VERSION,
    panelId: info.id,
    title: info.title,
    guidePage: info.guidePage,
  };
}

// ---------------------------------------------------------------------------
// (e) Camera & Navigation presets
// ---------------------------------------------------------------------------

export const NAV_PRESETS = ["default", "fusion", "touchpad"] as const;
export type NavPreset = (typeof NAV_PRESETS)[number];

export function isNavPreset(v: unknown): v is NavPreset {
  return typeof v === "string" && (NAV_PRESETS as readonly string[]).includes(v);
}

export interface CameraChangedPayload {
  type: "cameraChanged";
  version: typeof EMBEDDER_PROTOCOL_VERSION;
  camera: CameraState;
}

export function buildCameraChangedPayload(camera: CameraState): CameraChangedPayload {
  return {
    type: "cameraChanged",
    version: EMBEDDER_PROTOCOL_VERSION,
    camera: {
      position: [...camera.position] as CameraState["position"],
      focalPoint: [...camera.focalPoint] as CameraState["focalPoint"],
      viewUp: [...camera.viewUp] as CameraState["viewUp"],
      parallelScale: camera.parallelScale,
    },
  };
}
