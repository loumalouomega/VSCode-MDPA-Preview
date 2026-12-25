/**
 * CaseState (de)serialization for the `<stem>.kratoscase.json` file written
 * next to the mdpa. Tolerant like the ops-recipe reader in parser/operations.ts:
 * malformed pieces degrade to defaults with warnings instead of throwing.
 *
 * Pure module: no vscode / DOM / vtk.js imports so it stays Node-testable.
 */

import * as path from "node:path";

import { meshStem } from "../parser/meshFormats";
import { Assignment, CaseState, CollectionEntry, JsonValue, MaterialAssignment, OutputState } from "./types";
import type { MaterialPresetSnapshot, MaterialReference, MaterialSource } from "./materialCatalog";

const CASE_VERSION = 1;

/** Serializes a case state to the pretty JSON stored on disk. */
export function serializeCase(state: CaseState): string {
  return JSON.stringify({ ...state, version: CASE_VERSION }, null, 2) + "\n";
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function readValues(raw: unknown): Record<string, Record<string, JsonValue>> {
  const out: Record<string, Record<string, JsonValue>> = {};
  if (!isRecord(raw)) return out;
  for (const [section, fields] of Object.entries(raw)) {
    if (isRecord(fields)) out[section] = { ...(fields as Record<string, JsonValue>) };
  }
  return out;
}

function readAssignments(raw: unknown, warnings: string[], what: string): Assignment[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    warnings.push(`"${what}" is not an array — ignored.`);
    return [];
  }
  const out: Assignment[] = [];
  for (const entry of raw) {
    const a = entry as { conditionId?: unknown; smpPath?: unknown; values?: unknown; enabled?: unknown; directionFrom?: unknown };
    if (typeof a?.conditionId === "string" && typeof a?.smpPath === "string") {
      out.push({
        conditionId: a.conditionId,
        smpPath: a.smpPath,
        values: isRecord(a.values) ? ({ ...a.values } as Record<string, JsonValue>) : {},
        ...(a.enabled === false ? { enabled: false as const } : {}),
        ...(isRecord(a.directionFrom) && (a.directionFrom.kind === "normal" || a.directionFrom.kind === "edge") && Array.isArray(a.directionFrom.vector)
          ? { directionFrom: a.directionFrom as unknown as NonNullable<Assignment["directionFrom"]> }
          : {}),
      });
    } else {
      warnings.push(`Skipped a malformed entry in "${what}".`);
    }
  }
  return out;
}

/**
 * The catalog row a material was filled from. Optional in every direction: a
 * case written before the catalog existed, and a material typed by hand, both
 * simply have none.
 */
function readPresetSnapshot(raw: unknown, warnings: string[]): MaterialPresetSnapshot | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    warnings.push("Skipped a malformed material preset snapshot.");
    return undefined;
  }
  if (typeof raw.id !== "string" || typeof raw.name !== "string" || !isRecord(raw.values)) {
    warnings.push("Skipped a material preset snapshot without an id, name and values.");
    return undefined;
  }
  // A snapshot written by hand may carry no source block; it still names
  // itself, so it is kept rather than dropped for a missing citation.
  const source: MaterialSource =
    isRecord(raw.source) && typeof raw.source.name === "string" ? (raw.source as unknown as MaterialSource) : { name: raw.name };
  return {
    id: raw.id,
    name: raw.name,
    laws: Array.isArray(raw.laws) ? raw.laws.filter((l): l is string => typeof l === "string") : [],
    ...(typeof raw.version === "string" ? { version: raw.version } : {}),
    origin: raw.origin === "builtin" ? "builtin" : "user",
    source,
    ...(isRecord(raw.reference) ? { reference: raw.reference as unknown as MaterialReference } : {}),
    values: { ...(raw.values as Record<string, JsonValue>) },
  };
}

function readMaterials(raw: unknown, warnings: string[]): MaterialAssignment[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    warnings.push(`"materials" is not an array — ignored.`);
    return [];
  }
  const out: MaterialAssignment[] = [];
  for (const entry of raw) {
    const m = entry as { smpPath?: unknown; lawId?: unknown; values?: unknown; preset?: unknown };
    if (typeof m?.smpPath === "string" && typeof m?.lawId === "string") {
      const preset = readPresetSnapshot(m.preset, warnings);
      out.push({
        smpPath: m.smpPath,
        lawId: m.lawId,
        values: isRecord(m.values) ? ({ ...m.values } as Record<string, JsonValue>) : {},
        ...(preset ? { preset } : {}),
      });
    } else {
      warnings.push(`Skipped a malformed entry in "materials".`);
    }
  }
  return out;
}

function readOutput(raw: unknown): OutputState {
  const o = isRecord(raw) ? raw : {};
  const interval = Number(o.interval);
  return {
    format: o.format === "binary" ? "binary" : "ascii",
    controlType: o.controlType === "time" ? "time" : "step",
    interval: Number.isFinite(interval) && interval > 0 ? interval : 1,
    nodalVariables: Array.isArray(o.nodalVariables)
      ? o.nodalVariables.filter((v): v is string => typeof v === "string")
      : [],
    ...(Array.isArray(o.gaussInElements) && o.gaussInElements.some((v) => typeof v === "string")
      ? { gaussInElements: o.gaussInElements.filter((v): v is string => typeof v === "string") }
      : {}),
    ...(Array.isArray(o.exportFormats) && o.exportFormats.some((v) => typeof v === "string")
      ? { exportFormats: o.exportFormats.filter((v): v is string => typeof v === "string") }
      : {}),
    ...(typeof o.exportFolder === "string" && o.exportFolder.trim() ? { exportFolder: o.exportFolder.trim() } : {}),
  };
}

/** `restart`: tolerant per part; a malformed part is dropped with a warning. */
function readRestart(raw: unknown, warnings: string[]): import("./types").RestartState | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    warnings.push("Case restart settings were malformed and ignored.");
    return undefined;
  }
  const out: import("./types").RestartState = {};
  if (isRecord(raw.save)) {
    const frequency = Number(raw.save.frequency);
    const keep = Number(raw.save.keep);
    if (Number.isFinite(frequency) && frequency > 0) {
      out.save = {
        frequency,
        controlType: raw.save.controlType === "time" ? "time" : "step",
        ...(Number.isInteger(keep) && keep > 0 ? { keep } : {}),
      };
    } else warnings.push("Restart save frequency must be positive; restart saving was ignored.");
  } else if (raw.save !== undefined) warnings.push("Restart save settings were malformed and ignored.");
  if (isRecord(raw.from)) {
    const label = raw.from.label === undefined ? undefined : Number(raw.from.label);
    if (typeof raw.from.runDirectory === "string" && raw.from.runDirectory && (label === undefined || (Number.isInteger(label) && label >= 0))) {
      out.from = {
        runDirectory: raw.from.runDirectory,
        ...(label !== undefined ? { label } : {}),
        ...(typeof raw.from.inputFilename === "string" && raw.from.inputFilename ? { inputFilename: raw.from.inputFilename } : {}),
      };
    } else warnings.push("Restart source needs a run directory and, when given, a non-negative integer label; it was ignored.");
  } else if (raw.from !== undefined) warnings.push("Restart source was malformed and ignored.");
  return out.save || out.from ? out : undefined;
}

/**
 * `contact`: the structural contact pairs (roadmap item 55). Tolerant per pair;
 * a malformed pair is dropped with a warning, an empty result is not stored,
 * which keeps a case without contact byte-identical on disk.
 */
function readContact(raw: unknown, warnings: string[]): import("./types").ContactState | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw) || !Array.isArray(raw.pairs)) {
    warnings.push("Case contact settings were malformed and ignored.");
    return undefined;
  }
  const FORMULATIONS = ["tie", "frictionless", "frictional", "penalty"];
  const pairs: import("./types").ContactPairState[] = [];
  for (const entry of raw.pairs) {
    const e = entry as {
      slave?: unknown;
      master?: unknown;
      formulation?: unknown;
      frictionCoefficient?: unknown;
      tieVariable?: unknown;
      staticCondensation?: unknown;
      searchFactor?: unknown;
    };
    if (typeof e?.slave !== "string" || typeof e?.master !== "string" || !FORMULATIONS.includes(String(e?.formulation))) {
      warnings.push("Skipped a malformed contact pair (it needs slave, master and a known formulation).");
      continue;
    }
    const coefficient = Number(e.frictionCoefficient);
    const searchFactor = Number(e.searchFactor);
    pairs.push({
      slave: e.slave,
      master: e.master,
      formulation: String(e.formulation) as import("./types").ContactPairState["formulation"],
      ...(FORMULATIONS.slice(2).includes(String(e.formulation)) && Number.isFinite(coefficient) ? { frictionCoefficient: coefficient } : {}),
      ...(typeof e.tieVariable === "string" && e.tieVariable ? { tieVariable: e.tieVariable } : {}),
      ...(e.staticCondensation === true ? { staticCondensation: true } : {}),
      ...(Number.isFinite(searchFactor) && searchFactor > 0 ? { searchFactor } : {}),
    });
  }
  return pairs.length > 0 ? { pairs } : undefined;
}

/**
 * `collections`: collectionId → entries. A malformed entry is dropped with a
 * warning (the rest survive); names and types are NOT checked against a
 * declaration here — the case file is read before one is chosen, and
 * `collectionProblems` reports them by name at Generate time.
 */
function readCollections(raw: unknown, warnings: string[]): Record<string, CollectionEntry[]> | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    warnings.push(`"collections" is not an object — ignored.`);
    return undefined;
  }
  const out: Record<string, CollectionEntry[]> = {};
  for (const [id, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) {
      warnings.push(`Collection "${id}" is not an array — ignored.`);
      continue;
    }
    out[id] = [];
    for (const entry of list) {
      const e = entry as { name?: unknown; type?: unknown; parts?: unknown; values?: unknown };
      if (typeof e?.name !== "string" || typeof e?.type !== "string") {
        warnings.push(`Skipped a malformed entry in collection "${id}".`);
        continue;
      }
      out[id].push({
        name: e.name,
        type: e.type,
        parts: Array.isArray(e.parts) ? e.parts.filter((p): p is string => typeof p === "string") : [],
        values: isRecord(e.values) ? ({ ...e.values } as Record<string, JsonValue>) : {},
      });
    }
  }
  return out;
}

/**
 * `additionalSettings`: document name → raw JSON text (roadmap item 80).
 * Malformed pieces are dropped with a warning; empty/whitespace entries are
 * not stored, which keeps a case without a patch byte-identical on disk.
 */
function readAdditionalSettings(raw: unknown, warnings: string[]): Record<string, string> | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    warnings.push('"additionalSettings" is not an object — ignored.');
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [document, text] of Object.entries(raw)) {
    if (typeof text !== "string") {
      warnings.push(`Additional settings for "${document}" must be text — ignored.`);
      continue;
    }
    if (text.trim().length === 0) continue;
    out[document] = text;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * `stages`: the ordered stages of a multi-stage analysis (roadmap item 57).
 * Tolerant per stage; a malformed stage is dropped with a warning, an empty
 * result is not stored.
 */
function readStages(raw: unknown, warnings: string[]): import("./types").StageState[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    warnings.push('"stages" is not an array — ignored.');
    return undefined;
  }
  const out: import("./types").StageState[] = [];
  for (const entry of raw) {
    const e = entry as {
      label?: unknown;
      solverType?: unknown;
      analysisType?: unknown;
      startTime?: unknown;
      endTime?: unknown;
      activeConditions?: unknown;
      output?: unknown;
    };
    if (!isRecord(e)) {
      warnings.push("Skipped a malformed stage (it must be an object).");
      continue;
    }
    const start = Number(e.startTime);
    const end = Number(e.endTime);
    const interval = e.output !== undefined && isRecord(e.output) ? Number((e.output as { interval?: unknown }).interval) : NaN;
    out.push({
      ...(typeof e.label === "string" && e.label.trim() ? { label: e.label } : {}),
      // Which values are valid depends on the problemtype: the generator refuses a wrong one by name.
      ...(typeof e.solverType === "string" && e.solverType ? { solverType: e.solverType } : {}),
      ...(typeof e.analysisType === "string" && e.analysisType ? { analysisType: e.analysisType } : {}),
      ...(Number.isFinite(start) ? { startTime: start } : {}),
      ...(Number.isFinite(end) ? { endTime: end } : {}),
      ...(Array.isArray(e.activeConditions) && e.activeConditions.length > 0
        ? { activeConditions: e.activeConditions.filter((c): c is string => typeof c === "string") }
        : {}),
      ...(e.output !== undefined && isRecord(e.output) && Number.isFinite(interval) && interval > 0
        ? { output: { controlType: (e.output as { controlType?: unknown }).controlType === "time" ? "time" as const : "step" as const, interval } }
        : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

/** Parses a case file; returns undefined state when nothing usable is inside. */
export function parseCaseJson(text: string): { state?: CaseState; warnings: string[] } {
  const warnings: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { warnings: ["Case file is not valid JSON."] };
  }
  if (!isRecord(raw)) return { warnings: ["Case file is not a JSON object."] };
  if (typeof raw.problemtypeId !== "string" || raw.problemtypeId.length === 0) {
    return { warnings: ["Case file has no problemtypeId."] };
  }
  if (typeof raw.version === "number" && raw.version > CASE_VERSION) {
    warnings.push(`Case file version ${raw.version} is newer than supported (${CASE_VERSION}).`);
  }
  return {
    state: {
      version: CASE_VERSION,
      problemtypeId: raw.problemtypeId,
      values: readValues(raw.values),
      assignments: readAssignments(raw.assignments, warnings, "assignments"),
      materials: readMaterials(raw.materials, warnings),
      output: readOutput(raw.output),
      ...(() => {
        if (!Array.isArray(raw.parameters)) return {};
        const parameters = raw.parameters.filter((p): p is { name: string; expr: string } => isRecord(p) && typeof p.name === "string" && typeof p.expr === "string");
        if (parameters.length < raw.parameters.length) warnings.push("Some case parameters were malformed and ignored.");
        return parameters.length > 0 ? { parameters } : {};
      })(),
      ...(() => {
        const restart = readRestart(raw.restart, warnings);
        return restart ? { restart } : {};
      })(),
      ...(isRecord(raw.parallel) && raw.parallel.type === "mpi"
        ? { parallel: { type: "mpi" as const, ...(raw.parallel.partitionInMemory === true ? { partitionInMemory: true } : {}), ...(raw.parallel.solver === "amesos" || raw.parallel.solver === "multi_level" ? { solver: raw.parallel.solver } : {}) } }
        : {}),
      ...(() => {
        const contact = readContact(raw.contact, warnings);
        return contact ? { contact } : {};
      })(),
      ...(() => {
        const stages = readStages(raw.stages, warnings);
        return stages ? { stages } : {};
      })(),
      ...(raw.stageCheckpoints === true ? { stageCheckpoints: true } : {}),
      ...(isRecord(raw.outputProcesses) ? { outputProcesses: raw.outputProcesses as import("./types").JsonObject } : {}),
      ...(() => {
        const additionalSettings = readAdditionalSettings(raw.additionalSettings, warnings);
        return additionalSettings ? { additionalSettings } : {};
      })(),
      ...(() => {
        const collections = readCollections(raw.collections, warnings);
        return collections ? { collections } : {};
      })(),
    },
    warnings,
  };
}

// ---- sidecar paths ----------------------------------------------------------
//
// Every per-mesh sidecar is `<dir>/<stem>.<something>` next to the mesh. The
// case path used to be spelled out in three places (the MCP tools, the
// controller and the problem archive); these are the one authority, so a
// fourth sidecar cannot quietly disagree about where it lives.
//
// `node:path` is safe here: the webview imports only `problemtype/types`, never
// this module, so this cannot reach the browser bundle the way it would from
// `parser/operations.ts`.

/**
 * `<dir>/<stem>` for a mesh path — the stem every sidecar name is built on.
 *
 * Uses `meshStem`, not `path.basename(p, path.extname(p))`: the latter yields
 * `case.post` for `case.post.msh`, and the next sidecar would be
 * `case.post.kratoscase.json`. Case files attach to any mesh format, so the
 * helper must be right for every extension, not just `.mdpa`.
 */
function sidecarBase(meshFsPath: string): string {
  const resolved = path.resolve(meshFsPath);
  return path.join(path.dirname(resolved), meshStem(resolved));
}

/** The saved problemtype setup: `<stem>.kratoscase.json`. */
export function caseFilePath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratoscase.json`;
}

/**
 * The saved view state: `<stem>.kratosview.json` (roadmap items 3–4).
 * Today it carries the user `layers` list and the additive `outline`
 * presentation key; item 3 will add camera/field/clip/layout keys alongside. One authority with the case/run
 * paths above so a fifth sidecar cannot quietly disagree about where it lives.
 */
export function viewFilePath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratosview.json`;
}

/**
 * The saved post-run monitors: `<stem>.kratosmonitors.json` (roadmap item 8).
 * Keyed by the case's mesh like every other sidecar, so a monitor belongs to
 * its case and switching the active case cannot redirect it.
 */
export function monitorsFilePath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratosmonitors.json`;
}

/** The solver-live monitor stream the generated driver appends beside the case. */
export function liveMonitorsFilePath(meshFsPath: string): string {
  return path.join(path.dirname(path.resolve(meshFsPath)), "kkss-live-monitors-v1.jsonl");
}

/** The latest run's status record: `<stem>.kratosrun.json`. */
export function runFilePath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratosrun.json`;
}

/**
 * The cooperative-stop sentinel: `<stem>.kratosstop`. Its content is the run id
 * it addresses, so a leftover from an earlier run can never stop a new one.
 */
export function stopFilePath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratosstop`;
}

/**
 * The launch context a tracked terminal run's driver reads (roadmap item 70):
 * a fixed name in the case folder because the driver knows neither the mesh
 * stem nor any environment the terminal did not inherit. Written by the
 * launcher before the terminal starts; claimed (read and deleted) by the
 * driver, which then maintains the run sidecar itself. At most one tracked
 * terminal run per folder — the launcher refuses a second — so one file
 * cannot mix two runs up.
 */
export function launchFilePath(caseDir: string): string {
  return path.join(caseDir, ".kratoslaunch.json");
}

/**
 * The rule-defined SubModelParts: `<stem>.kratosrules.json` (roadmap item 66).
 * Each entry keeps the selector beside the part it defines, so a remesh, a
 * refinement or a re-export from CAD can re-derive the membership instead of
 * invalidating it. Same stem rule as every other sidecar.
 */
export function ruleFilePath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratosrules.json`;
}

/** Where a detached run tees its output: `<stem>.kratosrun.log`. */
export function runLogPath(meshFsPath: string): string {
  return `${sidecarBase(meshFsPath)}.kratosrun.log`;
}
