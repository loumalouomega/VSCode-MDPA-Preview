/**
 * Host-side glue for the Problemtype sidebar section: one instance per mesh
 * preview panel (MDPA or any other mesh format). Owns the problemtype catalog
 * (built-ins + workspace-authored JS/Python definitions), persists the user's
 * case setup to `<stem>.kratoscase.json` next to the mesh, generates the case files
 * (ProjectParameters.json, the materials file, MainKratos.py) and launches the
 * run in an integrated terminal with the configured Kratos environment.
 *
 * The pure generation core lives in src/problemtype/ — this module is the only
 * problemtype file allowed to import vscode.
 */

import * as vscode from "vscode";
import { exportResultsInteractive } from "./resultExportHost";
import * as path from "node:path";
import { estimateTimeStep, describeEstimate, fmtEstimate, validateFluidTimeStepping } from "./problemtype/timeStepEstimate";
import * as fs from "node:fs";
import { MdpaModel } from "./parser/types";
import { meshExtname, meshStem } from "./parser/meshFormats";
import { CaseState, ProblemtypeRuntime, ProblemtypeSource } from "./problemtype/types";
import type { FlowgraphMaterialFile, FlowgraphPreflightReport } from "./flowgraphMessages";
import { BUILTIN_PROBLEMTYPES } from "./problemtype/builtins";
import { generateCase } from "./problemtype/generate";
import { readMonitors } from "./problemtype/monitorsFile";
import { materializeExtraFileRefs, writePreparedCase } from "./problemtype/preparation";
import { checkRestart, listRestartLabels, resolveStateRestart, restartIdentity } from "./problemtype/restartFile";
import type { PreparationHandoff } from "./problemtype/preparation";
import { planRunWorkspace, runWorkspaceFolder, snapshotRunInputs, type RunInputSnapshot } from "./problemtype/runWorkspace";
import { planCaseMesh } from "./problemtype/caseMesh";
import { resolveFieldSources } from "./problemtype/fieldSourceResolve";
import { preflightCase } from "./problemtype/preflight";
import { rulePreflightStates } from "./rulePartsIO";
import { publishRecommendedSize, readHandoff } from "./problemtype/handoffFile";
import { handoffIdentity } from "./problemtype/handoff";
import { suggestHandoffAssignments } from "./problemtype/handoffSuggestions";
import { materialTablesFromCase } from "./problemtype/materialsJsonPlot";
import { writeMdpa } from "./parser/writers/mdpaWriter";
import { caseFilePath, parseCaseJson, serializeCase } from "./problemtype/caseFile";
import {
  BUILTIN_PRESETS,
  MaterialPreset,
  unitOfField,
} from "./problemtype/materialCatalog";
import {
  DEFAULT_MATERIAL_LIBRARY_PATHS,
  discoverMaterialLibrary,
  importPresetFile,
  writePresetFile,
} from "./problemtype/materialLibrary";
import { RunManager } from "./runManager";
import { caseKeyFor, isLive, runRowDescription, runRowLabel, stopDialogCopy } from "./problemtype/runCore";
import { STOP_SENTINEL_MS } from "./problemtype/runProcess";
import { computeKratosEnv, defaultPythonPath, resolveKratosInstall } from "./problemtype/kratosEnv";
import { t } from "./parser/i18n/runtime";

export type PtAction = "generate" | "run" | "stop" | "openResults" | "exportResults";

/** The planned inputs one isolated run executes (see problemtype/runWorkspace.ts). */
interface IsolatedRun extends RunInputSnapshot {
  runId: string;
  runDirectory: string;
}

/** A catalog entry the webview can render (decl only; hooks stay host-side). */
interface CatalogEntry {
  runtime?: ProblemtypeRuntime;
  source: ProblemtypeSource;
  /** Set when a workspace problemtype failed to load (shown disabled). */
  error?: string;
  fileName?: string;
}

export class PtController {
  private readonly fsPath: string;
  private readonly stem: string;
  private catalog: CatalogEntry[] = [];
  private state: CaseState | undefined;
  private saveDebounce: ReturnType<typeof setTimeout> | undefined;
  private preflightDebounce: ReturnType<typeof setTimeout> | undefined;
  /** Numbers each preflight run so a slow, superseded one can never overwrite a newer answer. */
  private preflightSeq = 0;
  private disposed = false;

  private readonly subs: vscode.Disposable[] = [];

  constructor(
    meshFsPath: string,
    private readonly getModel: () => MdpaModel | undefined,
    private readonly post: (msg: unknown) => void,
    private readonly runs: RunManager
  ) {
    this.fsPath = meshFsPath;
    // meshStem, not basename+extname: the latter yields `case.post` for a
    // `case.post.msh` source and the next join would double the suffix.
    this.stem = meshStem(meshFsPath);
    // A run outlives this controller, so the status line is driven by the
    // registry's event rather than by whatever run() happened to start.
    this.subs.push(this.runs.onDidChange(() => this.postRunStatus()));
    this.subs.push(this.runs.onDidRequestCapabilityRefresh(force => { void this.updateRunCapability(force); }));
  }

  /** This case's identity in the registry. */
  private get caseKey(): string {
    return caseKeyFor(path.resolve(this.fsPath), process.platform);
  }

  /**
   * Reflects the registry into the sidebar — but only for THIS mesh. A run
   * started from another mesh in the same folder is real and shares the case
   * files, yet this panel can neither stop it nor speak for it; the run view is
   * where cross-case runs are visible.
   */
  private postRunStatus(): void {
    if (this.disposed) return;
    const record = this.runs.latestFor(this.caseKey);
    if (!record) return;
    const running = isLive(record);
    this.post({
      type: "ptStatus",
      kind: record.status,
      running,
      runId: record.id,
      message: record.message,
      step: record.progress?.stepLabel,
      files: record.progress?.fileCount,
      exitCode: record.exitCode,
    });
  }

  private get caseDir(): string {
    return path.dirname(this.fsPath);
  }

  private get caseFilePath(): string {
    return caseFilePath(this.fsPath);
  }

  /** Loads built-ins + workspace problemtypes and posts catalog + saved case. */
  async refresh(): Promise<void> {
    this.catalog = BUILTIN_PROBLEMTYPES.map((runtime) => ({ runtime, source: runtime.source }));
    this.catalog.push(...(await this.discoverExternal()));
    if (this.disposed) return;
    this.post({
      type: "ptCatalog",
      problemtypes: this.catalog.map((e) => ({
        decl: e.runtime?.decl,
        source: e.source,
        error: e.error,
        fileName: e.fileName,
      })),
    });
    this.sendCase();
    this.postPresets();
    void this.updateRunCapability();
  }

  // --- material presets -------------------------------------------------------

  /** The workspace folders the user library is read from. */
  private workspaceRoots(): string[] {
    return (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
  }

  /** `kratos.materials.extraPaths`, with the shared default. */
  private libraryPaths(): string[] {
    return vscode.workspace
      .getConfiguration("kratos")
      .get<string[]>("materials.extraPaths", DEFAULT_MATERIAL_LIBRARY_PATHS);
  }

  /**
   * Posts the catalog: the shipped rows plus every workspace library file.
   * Built-ins first, so a user file reusing a built-in id is visible as two
   * entries rather than silently shadowing it.
   */
  private postPresets(): void {
    if (this.disposed) return;
    const library = discoverMaterialLibrary(this.workspaceRoots(), this.libraryPaths());
    this.post({
      type: "ptPresets",
      presets: [...BUILTIN_PRESETS, ...library.presets],
      problems: library.problems,
    });
  }

  /**
   * Saves the material row on screen as a library entry. `id` is derived from
   * the name so re-saving an edit updates the row it came from rather than
   * piling up near-duplicates.
   */
  async savePreset(msg: { lawId: string; name: string; values: Record<string, number> }): Promise<void> {
    const state = this.state;
    const law = state
      ? this.catalog
          .find((e) => e.runtime?.decl.id === state.problemtypeId)
          ?.runtime?.decl.materialLaws.find((l) => l.id === msg.lawId)
      : undefined;
    if (!law) {
      vscode.window.showWarningMessage(t("Unknown material law \"{law}\".", { law: msg.lawId }));
      return;
    }
    const bad = Object.entries(msg.values).filter(([, v]) => typeof v !== "number" || !Number.isFinite(v));
    if (bad.length > 0) {
      const badIds = bad.map(([id]) => id).join(", ");
      vscode.window.showWarningMessage(
        bad.length === 1
          ? t("Not saved: {ids} is not a finite number.", { ids: badIds })
          : t("Not saved: {ids} are not finite numbers.", { ids: badIds })
      );
      return;
    }
    const id = msg.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "preset";
    const preset: MaterialPreset = {
      id,
      name: msg.name,
      laws: [law.id],
      values: { ...msg.values },
      // Saved in the law's own units, so a reader of the file can see which
      // system the numbers are in without a conversion table. A variable whose
      // unit cannot be established is left undeclared on purpose: undeclared
      // means "exact match only", which is the safe direction.
      units: Object.fromEntries(
        law.variables
          .filter((f) => msg.values[f.id] !== undefined && unitOfField(f) !== undefined)
          .map((f) => [f.id, unitOfField(f)!])
      ),
      reference: { note: `Saved from a case material (${law.name || law.id}).` },
      source: { name: "User preset", note: "Add the handbook, datasheet or measurement this came from." },
      origin: "user",
    };
    try {
      const dir = path.join(this.workspaceRoots()[0] ?? this.caseDir, this.libraryPaths()[0] ?? ".kratos/materials");
      const file = path.join(dir, `${id}.json`);
      writePresetFile(file, [preset], true);
      this.post({ type: "ptStatus", kind: "idle", message: `Saved material preset "${preset.name}" to ${path.basename(file)}.` });
      this.postPresets();
    } catch (err) {
      vscode.window.showErrorMessage(
        t("Could not save the material preset: {err}", { err: err instanceof Error ? err.message : String(err) })
      );
    }
  }

  /**
   * Restart source picker (roadmap item 29): terminal isolated runs of THIS case
   * that wrote restart files, then the label (default the latest). Replies
   * `ptRestartPicked`; nothing is chosen on a cancel.
   */
  async pickRestartRun(): Promise<void> {
    const candidates = this.runs.list().filter(
      (r) =>
        r.runDirectory &&
        (r.sourceMeshFsPath ?? r.meshFsPath) === this.fsPath &&
        (r.status === "finished" || r.status === "failed" || r.status === "cancelled") &&
        listRestartLabels(r.runDirectory).length > 0
    );
    if (candidates.length === 0) {
      vscode.window.showInformationMessage(
        t("No finished isolated run of this case wrote restart files. Turn on Save restart files, run the case with kratos.run.isolate, then choose it here.")
      );
      return;
    }
    const run = await vscode.window.showQuickPick(
      candidates.map((r) => ({ label: runRowLabel(r), description: runRowDescription(r, Date.now()), record: r })),
      { placeHolder: t("Start from the restart of…") }
    );
    if (!run?.record.runDirectory) return;
    const labels = listRestartLabels(run.record.runDirectory).reverse();
    const label = await vscode.window.showQuickPick(
      labels.map((l, i) => ({ label: String(l), description: i === 0 ? "latest" : "", value: l })),
      { placeHolder: "Restart label" }
    );
    if (!label) return;
    // Relative to the case folder when it is inside it, so the case file stays portable.
    const rel = path.relative(path.dirname(this.fsPath), run.record.runDirectory).split(path.sep).join("/");
    this.post({ type: "ptRestartPicked", runDirectory: rel, label: label.value });
  }

  /**
   * Time-table CSV import (roadmap item 56): the webview's Import CSV… button
   * asks for a file; the host reads it and replies `ptTableImported` with the
   * text, addressed by the key the webview gave (`key`), so the editor that
   * asked fills itself. Two-column `time,value` text, rows on newlines.
   */
  async importTableCsv(key: string): Promise<void> {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      openLabel: "Import time table",
      filters: { "Time table": ["csv", "txt", "dat"], "All files": ["*"] },
    });
    if (!picked || picked.length === 0) return;
    try {
      const stat = await fs.promises.stat(picked[0].fsPath);
      if (stat.size > 4_000_000) {
        this.post({ type: "ptTableImported", key, problem: "The file is larger than 4 MB; a time table is a few hundred rows." });
        return;
      }
      const text = await fs.promises.readFile(picked[0].fsPath, "utf8");
      this.post({ type: "ptTableImported", key, text });
    } catch (err) {
      this.post({ type: "ptTableImported", key, problem: err instanceof Error ? err.message : String(err) });
    }
  }

  /** Copies a preset file chosen by the user into the library. */
  async importPresets(): Promise<void> {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: true,
      openLabel: "Import material presets",
      filters: { "Material presets": ["json", "FCMat"], "All files": ["*"] },
    });
    if (!picked || picked.length === 0) return;
    for (const file of picked) {
      try {
        let imported;
        try {
          imported = importPresetFile(file.fsPath, this.workspaceRoots(), this.libraryPaths());
        } catch (err) {
          if (!(err instanceof Error && /names no source/.test(err.message))) throw err;
          const source = await vscode.window.showInputBox({ prompt: err.message, placeHolder: t("Where these values come from") });
          if (!source?.trim()) throw err;
          imported = importPresetFile(file.fsPath, this.workspaceRoots(), this.libraryPaths(), source.trim());
        }
        this.post({
          type: "ptStatus",
          kind: "idle",
          message: `Imported ${imported.presets.length} material preset(s) into ${path.basename(path.dirname(imported.written))}/.${imported.warnings.length ? ` ${imported.warnings.join(" ")}` : ""}`,
        });
      } catch (err) {
        vscode.window.showErrorMessage(
          t("{file}: {err}", { file: path.basename(file.fsPath), err: err instanceof Error ? err.message : String(err) })
        );
      }
    }
    this.postPresets();
  }

  /** Writes a catalog row out as a shareable preset file. */
  /**
   * Plots the tables of the materials on screen (the Materials form's
   * "Preview tables"): read from the case state, so it works before anything is
   * generated and shows exactly what the grid holds.
   */
  previewMaterialTables(): void {
    const state = this.state;
    const runtime = state ? this.runtimeFor(state) : undefined;
    if (!state || !runtime) {
      void vscode.window.showInformationMessage(t("Pick a problemtype first: the materials come from it."));
      return;
    }
    void vscode.commands.executeCommand("kratos.materials.previewTables", {
      read: materialTablesFromCase(runtime.decl.materialLaws, state.materials),
      label: `${this.stem} (case on screen)`,
    });
  }

  async exportPreset(presetId: string): Promise<void> {
    const library = discoverMaterialLibrary(this.workspaceRoots(), this.libraryPaths());
    const preset = [...BUILTIN_PRESETS, ...library.presets].find((p) => p.id === presetId);
    if (!preset) {
      vscode.window.showWarningMessage(t("No material preset \"{id}\".", { id: presetId }));
      return;
    }
    const target = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(this.caseDir, `${preset.id}.json`)),
      filters: { "Material presets": ["json"] },
    });
    if (!target) return;
    try {
      writePresetFile(target.fsPath, [preset], true);
    } catch (err) {
      vscode.window.showErrorMessage(
        t("Could not export the preset: {err}", { err: err instanceof Error ? err.message : String(err) })
      );
    }
  }

  /** Workspace-authored problemtypes (.kratos/problemtypes/*.{js,py} + extraPaths). */
  private async discoverExternal(): Promise<CatalogEntry[]> {
    const config = vscode.workspace.getConfiguration("kratos");
    const dirs = config.get<string[]>("problemtypes.extraPaths", [".kratos/problemtypes"]);
    const roots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
    const files: string[] = [];
    for (const root of roots) {
      for (const dir of dirs) {
        const abs = path.isAbsolute(dir) ? dir : path.join(root, dir);
        let names: string[];
        try {
          names = fs.readdirSync(abs);
        } catch {
          continue; // directory doesn't exist — nothing to load
        }
        for (const name of names) {
          if (name.endsWith(".js") || name.endsWith(".py")) files.push(path.join(abs, name));
        }
      }
    }
    const entries: CatalogEntry[] = [];
    for (const file of files) {
      const source: ProblemtypeSource = file.endsWith(".py") ? "py" : "js";
      try {
        entries.push(...(await loadExternalFile(file, source)));
      } catch (err) {
        entries.push({
          source,
          error: err instanceof Error ? err.message : String(err),
          fileName: path.basename(file),
        });
      }
    }
    return entries;
  }

  /** Restores the saved case (if any) and posts it to the webview. */
  private sendCase(): void {
    let state: CaseState | undefined;
    try {
      const text = fs.readFileSync(this.caseFilePath, "utf8");
      const parsed = parseCaseJson(text);
      state = parsed.state;
      if (parsed.warnings.length > 0) {
        vscode.window.showWarningMessage(
          t("Case file {file}: {warnings}", { file: path.basename(this.caseFilePath), warnings: parsed.warnings.join(" ") })
        );
      }
    } catch {
      /* no case file yet */
    }
    this.state = state;
    this.post({ type: "ptCase", state });
    this.postEstimate();
    this.requestPreflight();
  }

  /**
   * Re-runs the case preflight shortly after the case or the model changed.
   * Debounced, because a form edit or a timeline scrub can fire many times a
   * second; read-only (nothing is written), and stale answers are dropped.
   */
  requestPreflight(): void {
    if (this.disposed) return;
    if (this.preflightDebounce) clearTimeout(this.preflightDebounce);
    this.preflightDebounce = setTimeout(() => void this.postPreflight(), 400);
  }

  private async postPreflight(): Promise<void> {
    const seq = ++this.preflightSeq;
    const state = this.state;
    const model = this.getModel();
    const runtime = state ? this.runtimeFor(state) : undefined;
    if (!state || !model || !runtime) {
      this.post({ type: "ptPreflight", active: false, counts: { error: 0, warning: 0, info: 0 }, findings: [] });
      return;
    }
    try {
      // The sidebar re-runs this on every edit, so the quality layer is capped
      // lower than MCP's default; the cap is stated in the finding when hit.
      const restartCheck = checkRestart(path.dirname(this.fsPath), this.stem, this.fsPath, state);
      // Rule-defined SubModelParts (roadmap item 66): the sidecar rules
      // evaluated against this model. An empty rule is an error finding (the
      // case refuses to generate); a missing one only warns.
      const ruleStates = rulePreflightStates(model, this.fsPath);
      const report = await preflightCase(runtime, model, restartCheck.state, this.stem, {
        restartProblems: restartCheck.problems,
        isMdpaSource: meshExtname(this.fsPath) === ".mdpa",
        qualityMaxElements: 50_000,
        // An exported CAD mesh carries its handoff receipt beside it; the
        // findings say whether this case's assignments still describe it.
        handoff: readHandoff(this.fsPath),
        ruleParts: ruleStates.states,
      });
      if (this.disposed || seq !== this.preflightSeq) return;
      // Handoff suggestions (roadmap item 72): computed from the same manifest
      // the findings use, with the builtin presets (the webview applies them
      // through the pure applyHandoffSuggestions on click — nothing auto-applies).
      let handoffSuggestions: { suggestions: unknown[]; unusedRoles: unknown[]; summary: string } | undefined;
      try {
        const read = readHandoff(this.fsPath);
        if (read.manifest) {
          const r = suggestHandoffAssignments(read.manifest, runtime.decl, model, state);
          if (r.suggestions.length > 0 || r.unusedRoles.length > 0) {
            handoffSuggestions = r as unknown as { suggestions: unknown[]; unusedRoles: unknown[]; summary: string };
          }
        }
      } catch {
        handoffSuggestions = undefined;
      }
      this.post({ type: "ptPreflight", active: true, counts: report.counts, findings: report.findings, ...(handoffSuggestions ? { handoffSuggestions } : {}) });
    } catch (err) {
      if (this.disposed || seq !== this.preflightSeq) return;
      const message = err instanceof Error ? err.message : String(err);
      this.post({
        type: "ptPreflight",
        active: true,
        counts: { error: 0, warning: 1, info: 0 },
        findings: [{ severity: "warning", code: "preflight-failed", message: `Preflight could not run: ${message}` }],
      });
    }
  }

  /** Time-step guidance for the fluid problemtype; nothing is written or applied. */
  private postEstimate(): void {
    const state = this.state;
    const model = this.getModel();
    if (!state || !model || state.problemtypeId !== "fluid") {
      this.post({ type: "ptEstimate", lines: [] });
      return;
    }
    const v = state.values.problem ?? {};
    const num = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
    const est = estimateTimeStep(model, {
      refVelocity: num(v.refVelocity) ?? 0,
      courant: num(v.courantTarget),
      endTime: num(v.endTime),
      outputInterval: state.output.controlType === "time" ? state.output.interval : undefined,
    });
    const lines = describeEstimate(est, num(v.timeStep));
    for (const issue of validateFluidTimeStepping(v as Record<string, unknown>)) {
      lines.push(`Time stepping: ${issue.message}`);
    }
    const suggestion =
      est.available && est.suggestion !== undefined
        ? { endTime: est.suggestion.endTime, label: fmtEstimate(est.suggestion.endTime) }
        : undefined;
    this.post({ type: "ptEstimate", lines, suggestion });
  }

  /** Handles a webview `ptState` message: keep + persist (debounced). */
  onState(state: CaseState): void {
    this.state = state;
    this.postEstimate();
    this.requestPreflight();
    void this.updateRunCapability();
    if (this.saveDebounce) clearTimeout(this.saveDebounce);
    this.saveDebounce = setTimeout(() => {
      try {
        fs.writeFileSync(this.caseFilePath, serializeCase(state));
      } catch (err) {
        vscode.window.showWarningMessage(
          t("Could not save the case file: {err}", { err: err instanceof Error ? err.message : String(err) })
        );
      }
    }, 500);
  }

  private async updateRunCapability(force = false): Promise<void> {
    this.post({ type: "ptCapability", checking: true });
    const result = await this.runs.checkStart(this.fsPath, this.state?.problemtypeId, force);
    if (this.disposed) return;
    this.post({ type: "ptCapability", checking: false, ...result });
  }

  /** Routes a palette command / webview button to its handler. */
  dispatch(action: PtAction): void {
    if (action === "generate") void this.generate(true);
    else if (action === "run") void this.run();
    else if (action === "stop") void this.stopRun();
    else if (action === "exportResults") void exportResultsInteractive(this.fsPath);
    else void this.openResults();
  }

  private runtimeFor(state: CaseState): ProblemtypeRuntime | undefined {
    return this.catalog.find((e) => e.runtime?.decl.id === state.problemtypeId)?.runtime;
  }

  /**
   * Computes the current case's ProjectParameters.json text WITHOUT touching
   * disk — used to seed the embedded Flowgraph editor (case → flowgraph). Returns
   * undefined when the mesh/case/runtime aren't ready or generation throws.
   */
  async getProjectParametersJson(): Promise<string | undefined> {
    const model = this.getModel();
    const state = this.state;
    if (!model || !state) return undefined;
    const runtime = this.runtimeFor(state);
    if (!runtime) return undefined;
    try {
      const out = await generateCase(runtime, model, state, this.stem);
      return out.projectParameters;
    } catch {
      return undefined;
    }
  }

  /**
   * Writes a ProjectParameters.json (plus optional material JSON files and
   * MainKratos.py) produced by the embedded Flowgraph editor back next to the
   * mdpa (flowgraph → case) and reveals ProjectParameters.json. Every JSON
   * payload is parsed to validate + normalize before writing.
   */
  async applyExternalProjectParameters(
    json: string,
    extras?: { mainKratos?: string; materials?: FlowgraphMaterialFile[] }
  ): Promise<void> {
    try {
      const pretty = JSON.stringify(JSON.parse(json), null, 2);
      const ppPath = path.join(this.caseDir, "ProjectParameters.json");
      fs.writeFileSync(ppPath, pretty);
      const written = ["ProjectParameters.json"];

      if (Array.isArray(extras?.materials)) {
        for (const mat of extras.materials) {
          if (!mat || typeof mat.name !== "string" || typeof mat.json !== "string") continue;
          const base = path.basename(mat.name.trim());
          if (!base || base === "." || base === "..") continue;
          const safeName = base.endsWith(".json") ? base : `${base}.json`;
          const matPretty = JSON.stringify(JSON.parse(mat.json), null, 2);
          fs.writeFileSync(path.join(this.caseDir, safeName), matPretty);
          written.push(safeName);
        }
      }

      if (typeof extras?.mainKratos === "string" && extras.mainKratos.trim().length > 0) {
        fs.writeFileSync(path.join(this.caseDir, "MainKratos.py"), extras.mainKratos);
        written.push("MainKratos.py");
      }

      this.post({ type: "ptStatus", kind: "generated", files: written });
      const doc = await vscode.workspace.openTextDocument(ppPath);
      await vscode.window.showTextDocument(doc, { preview: true, preserveFocus: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.post({ type: "ptStatus", kind: "error", message: `Flowgraph import failed: ${message}` });
    }
  }

  /** Surfaces a Flowgraph 1.1.0 preflight validation summary in the status line. */
  applyFlowgraphPreflight(report?: FlowgraphPreflightReport): void {
    if (!report || typeof report !== "object") return;
    const errors = Array.isArray(report.errors) ? report.errors : [];
    const warnings = Array.isArray(report.warnings) ? report.warnings : [];
    const apps = Array.isArray(report.requiredApps) ? report.requiredApps : [];
    if (!report.ok || errors.length > 0) {
      const first = errors[0] ? `: ${errors[0]}` : "";
      this.post({
        type: "ptStatus",
        kind: "error",
        message: `Flowgraph preflight: ${errors.length} error(s)${warnings.length ? `, ${warnings.length} warning(s)` : ""}${first}`,
      });
      return;
    }
    const parts = ["Flowgraph preflight: OK"];
    if (warnings.length > 0) parts.push(`${warnings.length} warning(s)`);
    if (apps.length > 0) parts.push(`apps: ${apps.join(", ")}`);
    this.post({ type: "ptStatus", kind: "preflight", message: parts.join(" — ") });
  }

  /** Surfaces a notice forwarded from window.alert() inside the Flowgraph iframe. */
  showFlowgraphNotice(message: string): void {
    const text = message.trim();
    if (!text) return;
    this.post({ type: "ptStatus", kind: "error", message: `Flowgraph: ${text}` });
    void vscode.window.showWarningMessage(`Flowgraph: ${text}`);
  }

  /** The CAD export identity of this panel's mesh, when it has a handoff beside it. */
  private handoff(): PreparationHandoff | undefined {
    const read = readHandoff(this.fsPath);
    return read.manifest ? handoffIdentity(read.manifest) : undefined;
  }

  /** Generates + writes the three case files; returns false on failure. */
  private async generate(reveal: boolean, workspace?: IsolatedRun): Promise<boolean> {
    const model = this.getModel();
    const state = this.state;
    if (!model) {
      vscode.window.showWarningMessage(t("The mesh is still loading; try again."));
      return false;
    }
    if (!state) {
      vscode.window.showWarningMessage(t("Configure a problemtype in the sidebar first."));
      return false;
    }
    const runtime = this.runtimeFor(state);
    if (!runtime) {
      vscode.window.showWarningMessage(t("Unknown problemtype \"{id}\".", { id: state.problemtypeId }));
      return false;
    }
    // Rule-defined SubModelParts (roadmap item 66): an empty rule keeps its
    // old ids and refuses generation, the same verdict `case_validate` and
    // the MCP `case_generate` report.
    const ruleStates = rulePreflightStates(model, this.fsPath);
    const ruleEmpty = ruleStates.states.filter((s) => s.status === "empty");
    if (ruleEmpty.length > 0) {
      const message = t("Case generation refused: {parts}.", {
        parts: ruleEmpty.map((s) => t("rule-defined SubModelPart \"{path}\" matched nothing ({reason}) — its previous ids were kept", { path: s.path, reason: s.reason ?? t("no reason given") })).join("; "),
      });
      this.post({ type: "ptStatus", kind: "error", message });
      vscode.window.showErrorMessage(message);
      return false;
    }
    // An isolated run writes into its own workspace and generates from the
    // snapshot copied there; everything else works in the case's own folder.
    const caseDir = workspace?.runDirectory ?? this.caseDir;
    const meshPath = workspace?.meshPath ?? this.fsPath;
    try {
      // The solver reads an .mdpa file: an .mdpa source is referenced directly
      // unless the mesh-name adaptation renames a block, while any other
      // source is always converted — see planCaseMesh.
      const isMdpaSource = meshExtname(meshPath) === ".mdpa";
      const plan = planCaseMesh(runtime, model, state, this.stem, isMdpaSource);
      const fieldResolved = await resolveFieldSources(caseDir, plan.caseModel, state, runtime.decl);
      const caseModel = fieldResolved.model;
      const files: string[] = [];
      if (plan.shouldWriteMesh) {
        let sourceText: string | undefined;
        if (isMdpaSource) {
          try {
            sourceText = fs.readFileSync(meshPath, "utf8"); // Properties survive verbatim
          } catch {
            /* lossy write without the source text */
          }
        }
        fs.writeFileSync(
          path.join(caseDir, `${plan.caseStem}.mdpa`),
          writeMdpa(caseModel, { sourceText })
        );
        files.push(`${plan.caseStem}.mdpa`);
        if (plan.renames.length > 0) {
          const summary = plan.renames.map((r) => `${r.from} → ${r.to}`).join(", ");
          vscode.window.showInformationMessage(
            t("Mesh adapted for {name} ({file}): {summary}", { name: runtime.decl.name, file: `${plan.caseStem}.mdpa`, summary })
          );
        } else {
          vscode.window.showInformationMessage(
            t("Mesh converted for {name} ({file}); the source file stays untouched.", { name: runtime.decl.name, file: `${plan.caseStem}.mdpa` })
          );
        }
      }
      // A coupled problemtype writes one mesh per physics domain instead.
      for (const dm of plan.domainMeshes) {
        fs.writeFileSync(path.join(caseDir, `${dm.stem}.mdpa`), writeMdpa(dm.model));
        files.push(`${dm.stem}.mdpa`);
      }
      if (plan.domainMeshes.length > 0) {
        vscode.window.showInformationMessage(
          t("Meshes written for {name}: {files}; the source file stays untouched.", { name: runtime.decl.name, files: plan.domainMeshes.map((m) => `${m.stem}.mdpa`).join(", ") })
        );
      }
      // A problemtype whose solver reads several named mesh files (DEM,
      // roadmap item 69) writes its split slices the same way.
      const splitStems: string[] = [];
      for (const dm of plan.splitMeshes) {
        const splitPath = path.join(caseDir, `${dm.stem}.mdpa`);
        fs.writeFileSync(splitPath, writeMdpa(dm.model));
        files.push(`${dm.stem}.mdpa`);
        splitStems.push(splitPath);
      }
      if (plan.splitMeshes.length > 0) {
        vscode.window.showInformationMessage(
          t("Meshes written for {name}: {files}; the source file stays untouched.", { name: runtime.decl.name, files: plan.splitMeshes.map((m) => `${m.stem}.mdpa`).join(", ") })
        );
      }
      const solverMesh = path.join(caseDir, `${plan.domainMeshes[0]?.stem ?? plan.splitMeshes[0]?.stem ?? plan.caseStem}.mdpa`);
      const generating = resolveStateRestart(caseDir, state, solverMesh);
      const monitors = readMonitors(meshPath).parsed.monitors;
      const out = await generateCase(runtime, caseModel, generating, plan.caseStem, { monitors });
      // Referenced files (custom .clu, item 69 tails) join the extra files
      // before the preparation record hashes them.
      materializeExtraFileRefs(out, path.dirname(path.resolve(meshPath)));
      const ppPath = path.join(caseDir, out.primaryDocumentName);
      const domainStems = [...plan.domainMeshes.map((m) => path.join(caseDir, `${m.stem}.mdpa`)), ...splitStems];
      const handoff = this.handoff();
      const prepared = writePreparedCase({ directory: caseDir, sourcePath: meshPath, restart: restartIdentity(caseDir, generating),
        solverMeshPath: domainStems[0] ?? path.join(caseDir, `${plan.caseStem}.mdpa`), runtime, state,
        generated: out, warnings: [...plan.warnings, ...fieldResolved.warnings], extraMeshPaths: domainStems.slice(1),
        // The run identity is recorded only for an isolated workspace: an
        // in-folder case file is shared by every run and identifies none.
        ...(workspace ? { run: { runId: workspace.runId } } : {}),
        // The CAD export chain, when this mesh came with one: identity only.
        ...(handoff ? { handoff } : {}),
        ...(fieldResolved.stats.length > 0 ? { fieldSources: fieldResolved.stats.map((s) => ({ file: s.file.split(/[\\/]/).pop() ?? s.file, revision: s.revision, field: s.sourceField, match: s.match, covered: s.covered, total: s.total })) } : {}) });
      files.push(...prepared.written.map(file => path.basename(file)));
      // Publish the physics-based size advice into the CAD handoff beside
      // the mesh (roadmap item 33 remainder); merged, never fabricated.
      if (out.recommendedSize) {
        const published = publishRecommendedSize(meshPath, { value: out.recommendedSize.firstCellHeight, rule: out.recommendedSize.rule });
        if (published.published) files.push(path.basename(meshPath) + ".handoff.json");
      }
      this.post({ type: "ptStatus", kind: "generated", files });
      const allWarnings = [...plan.warnings, ...fieldResolved.warnings, ...out.warnings];
      if (allWarnings.length > 0) {
        vscode.window.showWarningMessage(t("Case generated with warnings: {warnings}", { warnings: allWarnings.join(" ") }));
      }
      if (reveal) {
        const doc = await vscode.workspace.openTextDocument(ppPath);
        await vscode.window.showTextDocument(doc, { preview: true, preserveFocus: true });
      }
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.post({ type: "ptStatus", kind: "error", message });
      vscode.window.showErrorMessage(t("Case generation failed: {err}", { err: message }));
      return false;
    }
  }

  /**
   * Plans and fills a per-run workspace (`kratos.run.isolate`, former roadmap item 6, delivered 2026-10-19):
   * the mesh and case state are COPIED into `<caseDir>/<runsFolder>/<stem>-<id>/`
   * so this run generates and solves in a directory of its own, and the case's
   * own folder is never written underneath a run in flight. The copy is what the
   * run reads, so its preparation record and its receipt both describe the
   * exact bytes used.
   */
  private prepareRunWorkspace(config: vscode.WorkspaceConfiguration): IsolatedRun | undefined {
    const runId = this.runs.allocateRunId();
    const runDirectory = planRunWorkspace({
      caseDir: this.caseDir,
      stem: this.stem,
      runId,
      runsFolder: runWorkspaceFolder(config.get<string>("run.runsFolder", "")),
    });
    try {
      if (fs.existsSync(runDirectory) && fs.readdirSync(runDirectory).length > 0) {
        throw new Error("the planned workspace already exists and is not empty");
      }
      const snapshot = snapshotRunInputs({
        sourceMesh: this.fsPath,
        runDirectory,
        casePath: this.caseFilePath,
      });
      return { runId, runDirectory, ...snapshot };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      const message = t("Could not prepare the run workspace \"{dir}\": {err}.", { dir: path.basename(runDirectory), err: detail });
      this.post({ type: "ptStatus", kind: "error", message });
      vscode.window.showErrorMessage(message);
      return undefined;
    }
  }

  /** Removes a just-filled workspace whose generation failed; the source case is untouched. */
  private discardRunWorkspace(workspace: IsolatedRun): void {
    try {
      fs.rmSync(workspace.runDirectory, { recursive: true, force: true });
    } catch {
      // Generation's own error is the one worth reporting.
    }
  }

  /** Generates the case files, then hands the launch to the run registry. */
  private async run(): Promise<void> {
    const preflight = await this.runs.checkStart(this.fsPath, this.state?.problemtypeId);
    this.post({ type: "ptCapability", checking: false, ...preflight });
    if (!preflight.allowed) {
      const message = preflight.reason ?? t("The configured simulation environment is unavailable.");
      const unavailable = t("Run unavailable: {message}", { message });
      this.post({ type: "ptStatus", kind: "error", message: unavailable });
      vscode.window.showErrorMessage(unavailable);
      return;
    }
    const config = vscode.workspace.getConfiguration("kratos");
    // Per-run workspaces are opt-in: with kratos.run.isolate on, a run never
    // shares ProjectParameters.json, MainKratos.py or vtk_output/ with another
    // run — including a run of a different case in the same folder.
    let workspace: IsolatedRun | undefined;
    if (config.get<boolean>("run.isolate", false)) {
      workspace = this.prepareRunWorkspace(config);
      if (!workspace) return;
    }
    if (!(await this.generate(false, workspace))) {
      // An isolated workspace exists only for the run that just failed, so it
      // is removed rather than left as a case nobody asked for.
      if (workspace) this.discardRunWorkspace(workspace);
      return;
    }
    const python =
      config.get<string>("pythonPath", "") || defaultPythonPath(process.platform);
    // A configured install may be the folder itself or a source checkout whose
    // build lives in bin/<config> — resolve to the dir carrying
    // KratosMultiphysics/. An unrecognizable folder still runs (custom
    // layouts), just with a warning.
    let installPath = config.get<string>("installPath", "");
    if (installPath) {
      const resolution = resolveKratosInstall(installPath, fs.existsSync, process.platform);
      if (resolution.root) {
        installPath = resolution.root;
      } else {
        vscode.window.showWarningMessage(
          t("kratos.installPath: {problem} Running with the folder as-is.", { problem: resolution.problem ?? "" })
        );
      }
    }
    const envDelta = computeKratosEnv({
      platform: process.platform,
      installPath,
      extraEnv: config.get<Record<string, string>>("extraEnv", {}),
      base: process.env,
    });
    const launchMode =
      config.get<string>("run.launchMode", "output") === "terminal" ? "terminal" : "output";
    await this.runs.start({
      // An isolated run executes the snapshot in its workspace; the source mesh
      // stays the case's identity, so the sidebar's status line and Stop still
      // address the case the user is looking at.
      meshFsPath: workspace?.meshPath ?? this.fsPath,
      ...(workspace
        ? { runId: workspace.runId, runDirectory: workspace.runDirectory, sourceMeshFsPath: this.fsPath }
        : {}),
      problemtypeId: this.state?.problemtypeId,
      caseDir: workspace?.runDirectory ?? this.caseDir,
      stem: this.stem,
      python,
      envDelta,
      launchMode,
      // A coupled problemtype may launch its own driver; absent means MainKratos.py.
      scriptName: this.state ? this.runtimeFor(this.state)?.decl.driverScriptName : undefined,
    });
  }

  /** Stops this case's active run, if it has one. */
  private async stopRun(): Promise<void> {
    const record = this.runs.activeFor(this.caseKey);
    if (!record) {
      vscode.window.showInformationMessage(t("No active run for \"{stem}\".", { stem: this.stem }));
      return;
    }
    const copy = stopDialogCopy(record, process.platform, STOP_SENTINEL_MS / 1000);
    const stopLabel = t("Stop");
    const choice = await vscode.window.showWarningMessage(
      copy.message,
      { modal: true, detail: copy.detail },
      stopLabel
    );
    if (choice !== stopLabel) return;
    await this.runs.stop(record.id);
  }

  /** Opens the LATEST vtk_output result in the VTK preview. */
  private async openResults(): Promise<void> {
    // This used to sort file names as strings and open names[0] — so it opened
    // the FIRST step, and "_0_10" sorted before "_0_2". The shared command uses
    // the tested latestResultFile instead.
    const record = this.runs.latestFor(this.caseKey);
    // An isolated run's results live in its own workspace; an in-folder run's
    // sit beside the mesh. `record.caseDir` names whichever it executed in.
    await vscode.commands.executeCommand("kratos.vtk.openLatestResults", record?.caseDir ?? this.caseDir, {
      excludeNewest: record !== undefined && record.status !== "finished",
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.saveDebounce) clearTimeout(this.saveDebounce);
    if (this.preflightDebounce) clearTimeout(this.preflightDebounce);
    for (const sub of this.subs) sub.dispose();
    this.subs.length = 0;
  }
}

/**
 * Loads one workspace problemtype file. JS runs in a node:vm sandbox; Python
 * runs in pyodide. Both are implemented in later phases and imported lazily so
 * a missing runtime never breaks the preview.
 */
async function loadExternalFile(
  file: string,
  source: ProblemtypeSource
): Promise<CatalogEntry[]> {
  if (source === "js") {
    const { loadJsProblemtypes } = await import("./problemtype/jsLoader");
    const code = fs.readFileSync(file, "utf8");
    return loadJsProblemtypes(code, path.basename(file)).map((runtime) => ({
      runtime,
      source,
      fileName: path.basename(file),
    }));
  }
  const { loadPyProblemtypes } = await import("./problemtype/pyRuntime");
  const code = fs.readFileSync(file, "utf8");
  return (await loadPyProblemtypes(code, path.basename(file))).map((runtime) => ({
    runtime,
    source,
    fileName: path.basename(file),
  }));
}
