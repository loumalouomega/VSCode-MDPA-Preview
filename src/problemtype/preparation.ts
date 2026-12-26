/** Portable, versioned evidence shared by host and MCP case generation. */
import { loadStepInfo, type LoadStepInfo } from "./loadSteps";
import * as fs from "node:fs";
import * as path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type { CaseState, GeneratedCase, ProblemtypeRuntime } from "./types";
import { APPLICATION_NAME } from "./applications";

export const PREPARATION_FILE = "kkss-preparation-v1.json";
const hash = (value: string | Buffer): string => createHash("sha256").update(value).digest("hex");
export interface PreparationReport {
  version: 1;
  producer: { name: "vscode-mdpa.case-generator"; source: string; scriptRevision: string };
  problemtype: string;
  sourceMesh: { name: string; revision: string };
  solverMesh: { name: string; revision: string };
  settings: CaseState;
  settingsRevision: string;
  effectiveParameters: unknown;
  units: { state: "undeclared"; reason: string };
  findings: { severity: "warning"; message: string }[];
  inputs: { name: string; revision: string }[];
  /**
   * The primary document and driver script this case was written with. Absent in
   * a report from before a problemtype could name its own, which means the
   * single-physics names.
   */
  primaryDocument?: string;
  driverScript?: string;
  /**
   * The Kratos applications the driver checks before running (roadmap item 16).
   * Absent in a report from before the check existed, which means "unknown":
   * the run path then skips its pre-launch probe.
   */
  applications?: string[];
  /**
   * Plain Python modules the case needs beyond Kratos applications (roadmap
   * item 77: TensorFlow for ANN ROM training). Absent when none / older record.
   */
  pythonModules?: string[];
  /**
   * Total-force loads and the undeformed length/area each was divided by
   * (roadmap item 42). Absent when no load used the mode.
   */
  loadMeasures?: import("./totalLoad").LoadMeasure[];
  /**
   * Which run of which study produced this case, when it was prepared inside an
   * isolated run workspace. `runId` is the execution receipt's `requestId` (no
   * second registry); `clonedFrom` names the earlier run whose settings this one
   * started from, as a label — it never makes the earlier run's files an input.
   * Identity only, never a path, so a run directory stays relocatable.
   */
  run?: PreparationRun;
  /**
   * The CAD export this case's mesh came from, when a CAD-Preview handoff
   * (`<mesh>.handoff.json`, former roadmap item 6, delivered 2026-10-19) sat beside the source mesh: the CAD
   * document's name and content revision and the export's replay fingerprint,
   * so the chain CAD bytes → exported mesh → case mesh is recorded once, in the
   * portable identity-only form the rest of this report uses (no paths).
   */
  handoff?: PreparationHandoff;
  /** The restart this case started from, when it did. */
  restart?: PreparationRestart;
  /**
   * Initial-condition fields sampled from source result files (roadmap item 58):
   * one entry per source file, identity-only like the rest of the report (no
   * paths), so a changed source is detectable without pinning a location.
   */
  fieldSources?: PreparationFieldSource[];
}

/** One source result an initial condition was sampled from (roadmap item 58). */
export interface PreparationFieldSource {
  /** Basename of the source file (no directory, so the report stays relocatable). */
  file: string;
  /** SHA-256 of the source file's bytes at generate time. */
  revision: string;
  /** Nodal variable sampled in the source. */
  field: string;
  /** How the values reached the case mesh. */
  match: "same" | "spatial";
  /** Nodes the source covered vs the assigned part's nodes. */
  covered: number;
  total: number;
}

/** The run and restart label this case started from (roadmap item 29); identity only. */
export interface PreparationRestart { requestId: string; label: number }

export interface PreparationRun { runId: string; studyId?: string; clonedFrom?: string }

/** Identity of the CAD export a case was generated from; names only, no paths. */
export interface PreparationHandoff {
  /** Basename of the CAD document the export came from. */
  source: string;
  /** The export's content revision for that document (its SHA-256 in v1). */
  sourceRevision: string;
  /** The export's edit-history fingerprint (`replay.fingerprint`), when it had one. */
  replay?: string;
}

const RUN_IDENTITY = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
export const isRunIdentity = (v: unknown): v is string => typeof v === "string" && RUN_IDENTITY.test(v);

export function parsePreparationReport(text: string): PreparationReport {
  const value = JSON.parse(text);
  const revision = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
  const file = (v: any) => v && typeof v.name === "string" && v.name.length > 0 &&
    !/[\\/]/.test(v.name) && v.name !== "." && v.name !== ".." && revision(v.revision);
  const plainName = (v: unknown) => typeof v === "string" && v.length > 0 && !/[\\/]/.test(v) && v !== "." && v !== "..";
  if (!value || value.version !== 1) throw new Error("Unsupported preparation schema.");
  const primary = value.primaryDocument ?? "ProjectParameters.json";
  const driver = value.driverScript ?? "MainKratos.py";
  if (value.producer?.name !== "vscode-mdpa.case-generator" || !revision(value.producer.scriptRevision) ||
      !["builtin", "js", "py"].includes(value.producer.source) || typeof value.problemtype !== "string" ||
      !file(value.sourceMesh) || !file(value.solverMesh) || !Array.isArray(value.inputs) || !value.inputs.every(file) ||
      new Set(value.inputs.map((v: any) => v.name)).size !== value.inputs.length ||
      !plainName(primary) || !plainName(driver) ||
      (value.applications !== undefined && !(Array.isArray(value.applications) &&
        value.applications.every((a: unknown) => typeof a === "string" && APPLICATION_NAME.test(a)))) ||
      (value.pythonModules !== undefined && !(Array.isArray(value.pythonModules) &&
        value.pythonModules.every((a: unknown) => typeof a === "string" && /^[A-Za-z_][A-Za-z0-9_.]*$/.test(a)))) ||
      !value.inputs.some((v: any) => v.name === driver && v.revision === value.producer.scriptRevision) ||
      !value.inputs.some((v: any) => v.name === primary) ||
      !value.settings || value.settings.problemtypeId !== value.problemtype ||
      value.settingsRevision !== hash(JSON.stringify(value.settings)) ||
      !value.effectiveParameters || typeof value.effectiveParameters !== "object" || Array.isArray(value.effectiveParameters) ||
      value.units?.state !== "undeclared" || typeof value.units.reason !== "string" ||
      !Array.isArray(value.findings) || !value.findings.every((v: any) => v?.severity === "warning" && typeof v.message === "string") ||
      (value.run !== undefined && !(isRunIdentity(value.run?.runId) &&
        (value.run.studyId === undefined || isRunIdentity(value.run.studyId)) &&
        (value.run.clonedFrom === undefined || isRunIdentity(value.run.clonedFrom)))) ||
      (value.restart !== undefined && !(typeof value.restart?.requestId === "string" && Number.isInteger(value.restart?.label) && value.restart.label >= 0)) ||
      (value.handoff !== undefined && !(plainName(value.handoff?.source) && plainName(value.handoff?.sourceRevision) &&
        (value.handoff.replay === undefined || plainName(value.handoff.replay)))) ||
      (value.fieldSources !== undefined && !(Array.isArray(value.fieldSources) && value.fieldSources.every((s: any) =>
        plainName(s?.file) && revision(s?.revision) && typeof s?.field === "string" && s.field.length > 0 &&
        (s?.match === "same" || s?.match === "spatial") &&
        Number.isInteger(s?.covered) && (s.covered as number) >= 0 &&
        Number.isInteger(s?.total) && (s.total as number) > 0 && (s.covered as number) <= (s.total as number))))) {
    throw new Error("Malformed preparation report.");
  }
  return value as PreparationReport;
}

/**
 * The primary document and driver a case was generated with, read from its
 * preparation record. A missing or unreadable record means the single-physics names.
 */
export function preparedNames(directory: string): { primaryDocument: string; driverScript: string } {
  const fallback = { primaryDocument: "ProjectParameters.json", driverScript: "MainKratos.py" };
  try {
    const report = parsePreparationReport(fs.readFileSync(path.join(directory, PREPARATION_FILE), "utf8"));
    return {
      primaryDocument: report.primaryDocument ?? fallback.primaryDocument,
      driverScript: report.driverScript ?? fallback.driverScript,
    };
  } catch {
    return fallback;
  }
}

/**
 * The Kratos applications a prepared case needs, from its preparation record;
 * undefined when the record is missing, unreadable or predates the field.
 */
export function preparedApplications(directory: string): string[] | undefined {
  try {
    return parsePreparationReport(fs.readFileSync(path.join(directory, PREPARATION_FILE), "utf8")).applications;
  } catch {
    return undefined;
  }
}

/** The plain Python modules a prepared case needs (item 77); undefined when none recorded. */
export function preparedPythonModules(directory: string): string[] | undefined {
  try {
    return parsePreparationReport(fs.readFileSync(path.join(directory, PREPARATION_FILE), "utf8")).pythonModules;
  } catch {
    return undefined;
  }
}

/** The restart a prepared case started from, from its preparation record; undefined when none. */
/** The case values the files in `directory` were generated from, when recorded. */
export function preparedValues(directory: string): Record<string, import("./types").JsonValue> | undefined {
  try {
    return parsePreparationReport(fs.readFileSync(path.join(directory, PREPARATION_FILE), "utf8")).settings.values;
  } catch {
    return undefined;
  }
}

/** The load steps of the case whose results are in `resultsDir`, when it has any. */
export function preparedLoadSteps(resultsDir: string): LoadStepInfo | undefined {
  if (path.basename(resultsDir) !== "vtk_output") return undefined;
  try {
    const { settings } = parsePreparationReport(fs.readFileSync(path.join(path.dirname(resultsDir), PREPARATION_FILE), "utf8"));
    return loadStepInfo(settings.values as Record<string, import("./types").JsonValue>, settings.output?.controlType ?? "step");
  } catch {
    return undefined;
  }
}

export function preparedRestart(directory: string): PreparationRestart | undefined {
  try {
    return parsePreparationReport(fs.readFileSync(path.join(directory, PREPARATION_FILE), "utf8")).restart;
  } catch {
    return undefined;
  }
}

/**
 * Copies files a generated case references by path (DEM custom `.clu`
 * files, roadmap item 69 tails) into `generated.extraFiles`, resolving each
 * relative to the mesh folder. Runs before `writePreparedCase` so the copies
 * are hashed into the preparation record like every generated file. Throws
 * naming the unresolved path; callers refuse before writing case files.
 */
export function materializeExtraFileRefs(generated: GeneratedCase, meshDir: string): void {
  for (const ref of generated.extraFileRefs ?? []) {
    if (generated.extraFiles.some((f) => f.name === ref.name)) continue;
    const resolved = path.isAbsolute(ref.sourcePath) ? ref.sourcePath : path.join(meshDir, ref.sourcePath);
    let content: string;
    try {
      content = fs.readFileSync(resolved, "utf8");
    } catch (err) {
      throw new Error(
        `Referenced file "${ref.sourcePath}" (looked for "${resolved}") could not be read, so no case files were written: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    generated.extraFiles.push({ name: ref.name, content });
  }
}

export function writePreparedCase(options: {
  directory: string; sourcePath: string; solverMeshPath: string;
  runtime: ProblemtypeRuntime; state: CaseState; generated: GeneratedCase; warnings: string[];
  /** The other physics domains' mesh files (a coupled case); recorded as inputs. */
  extraMeshPaths?: string[];
  /** Identity of the isolated run this case is prepared for; omitted for an ordinary case. */
  run?: PreparationRun;
  /** The CAD export identity, when the caller found a handoff beside the source mesh. */
  handoff?: PreparationHandoff;
  /** The restart source, from `restartIdentity`. */
  restart?: PreparationRestart;
  /** Initial-condition field sources, from `resolveFieldSources`. */
  fieldSources?: PreparationFieldSource[];
}): { written: string[]; preparation: PreparationReport } {
  const { directory, generated, runtime, state } = options;
  const manifest = path.join(directory, PREPARATION_FILE);
  if (fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, "utf8")).version !== 1) {
    throw new Error("Unsupported preparation schema; existing evidence was not overwritten.");
  }
  const documents: [string, string][] = [
    [generated.primaryDocumentName, generated.projectParameters],
    [generated.materialsFileName, generated.materials], [generated.driverScriptName, generated.mainScript],
    ...(generated.extraFiles ?? []).map((f): [string, string] => [f.name, f.content]),
  ];
  const mesh = (file: string) => ({ name: path.basename(file), revision: hash(fs.readFileSync(file)) });
  const preparation: PreparationReport = {
    version: 1, producer: { name: "vscode-mdpa.case-generator", source: runtime.source, scriptRevision: hash(generated.mainScript) },
    problemtype: runtime.decl.id, sourceMesh: mesh(options.sourcePath), solverMesh: mesh(options.solverMeshPath),
    primaryDocument: generated.primaryDocumentName, driverScript: generated.driverScriptName,
    ...(generated.applications ? { applications: [...generated.applications] } : {}),
    ...(generated.pythonModules ? { pythonModules: [...generated.pythonModules] } : {}),
    ...(generated.loadMeasures ? { loadMeasures: generated.loadMeasures.map((m) => ({ ...m })) } : {}),
    ...(options.run ? { run: { ...options.run } } : {}),
    ...(options.handoff ? { handoff: { ...options.handoff } } : {}),
    ...(options.restart ? { restart: { ...options.restart } } : {}),
    ...(options.fieldSources ? { fieldSources: options.fieldSources.map((s) => ({ ...s })) } : {}),
    settings: structuredClone(state), settingsRevision: hash(JSON.stringify(state)),
    effectiveParameters: JSON.parse(generated.projectParameters),
    units: { state: "undeclared", reason: "This case has no declared unit system. Mesh, material and load values must use consistent units; no conversion was inferred." },
    findings: [...new Set([...options.warnings, ...generated.warnings])].map(message => ({ severity: "warning", message })),
    inputs: [
      ...documents.map(([name, content]) => ({ name, revision: hash(content) })),
      ...(options.extraMeshPaths ?? []).map(mesh),
    ],
  };
  const written = documents.map(([name, content]) => {
    const file = path.join(directory, name);
    fs.writeFileSync(file, content); return file;
  });
  const temporary = `${manifest}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(preparation, null, 2) + "\n", { flag: "wx" });
    fs.renameSync(temporary, manifest);
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  return { written: [...written, manifest], preparation };
}
