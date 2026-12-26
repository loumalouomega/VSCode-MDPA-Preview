/**
 * The "Kratos Runs" view.
 *
 * Deliberately a dumb projection: every label, description, icon and context
 * value comes from a pure function in `problemtype/runCore.ts`. That is not
 * style — this repo has no VS Code integration harness, so nothing in this file
 * can be tested, and the mitigation is to keep the decisions in the layer that
 * can be.
 *
 * It is registered TWICE, under two ids: `kratos.runs` in the Explorer (where it
 * has always lived) and `kratos.runsSidebar` in the Kratos activity-bar
 * container. VS Code view ids are globally unique and one view cannot sit in two
 * containers, so two ids over one provider is the only way to show it in both —
 * the provider is not view-bound, so a single `onDidChangeTreeData` drives both.
 *
 * The cost of that is a manifest one: every `menus` entry for a run command must
 * name BOTH ids (`(view == kratos.runs || view == kratos.runsSidebar) && …`, the
 * parentheses required because `&&` binds tighter than `||`), or the sidebar
 * copy silently loses its title buttons and context menu.
 */

import { exportResultsInteractive } from "./resultExportHost";
import * as path from "node:path";
import * as vscode from "vscode";

import { convergenceIconId, convergenceRowText, convergenceToCsv } from "./problemtype/convergence";
import { lastStageOutputFolder, solverOutputRows, solverRowText, stageOutputRows } from "./problemtype/outputDiscovery";
import { convergencePlotRecipe } from "./problemtype/convergencePlot";
import { readConvergence } from "./problemtype/convergenceFile";
import { monitorPlotRecipe, monitorRowText, monitorsToCsv } from "./problemtype/monitors";
import { monitorPairPlot } from "./problemtype/monitorPair";
import { optimizationIconId, optimizationPlotRecipe, optimizationRowText } from "./problemtype/optimization/summaryLog";
import { readOptimization } from "./problemtype/optimization/summaryLogFile";
import { romIconId, romRowText, romSingularValuesRecipe, romStatus } from "./problemtype/rom/romResults";
import { isRomCase, readRomResults } from "./problemtype/rom/romResultsFile";
import { deliverToPreview } from "./previewSession";
import { compareRuns } from "./problemtype/runCompare";
import { renderRunComparisonMarkdown } from "./problemtype/runComparisonReport";
import { runQuantity } from "./problemtype/runQuantity";
import { renderRunQuantityMarkdown } from "./problemtype/runQuantityReport";
import { numericParameterPaths, runQuantityPlotRecipe } from "./problemtype/runQuantityPlot";
import { runExportOptimizedCad } from "./optimizationCadCommand";
import { viewTypeForMesh } from "./meshExport";
import { evaluateMonitors, readMonitors } from "./problemtype/monitorsFile";
import { openPlotBuilder } from "./plotController";
import {
  RunRecord,
  isLive,
  displayCommand,
  runContextValue,
  runRowDescription,
  runRowIconId,
  runRowLabel,
  stageRowText,
} from "./problemtype/runCore";
import { RunManager } from "./runManager";
import { packSeries } from "./sequenceExport";
import { t } from "./parser/i18n/runtime";
import { preparedNames, preparedValues } from "./problemtype/preparation";
import { loadShareReached } from "./problemtype/loadSteps";

type Node =
  | { kind: "run"; record: RunRecord }
  | { kind: "detail"; label: string; icon: string }
  | { kind: "stage"; record: RunRecord; label: string; folder: string; files: number };

class RunTreeProvider implements vscode.TreeDataProvider<Node> {
  private readonly emitter = new vscode.EventEmitter<Node | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;
  private debounce: ReturnType<typeof setTimeout> | undefined;
  private ticker: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly runs: RunManager) {}

  refresh(): void {
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.emitter.fire(undefined), 250);
    this.syncTicker();
  }

  /** The elapsed column only needs to tick while something is actually live. */
  private syncTicker(): void {
    const live = this.runs.list().some(isLive);
    if (live && !this.ticker) {
      this.ticker = setInterval(() => {
        // A killed terminal writes no terminal record; reconcile the live
        // driver-maintained runs against their pids before repainting.
        this.runs.reconcileLiveTerminals();
        this.emitter.fire(undefined);
      }, 1000);
    } else if (!live && this.ticker) {
      clearInterval(this.ticker);
      this.ticker = undefined;
    }
  }

  getTreeItem(node: Node): vscode.TreeItem {
    if (node.kind === "detail") {
      const item = new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.None);
      item.iconPath = new vscode.ThemeIcon(node.icon);
      return item;
    }
    if (node.kind === "stage") {
      const item = new vscode.TreeItem(stageRowText(node.label, node.files), vscode.TreeItemCollapsibleState.None);
      item.iconPath = new vscode.ThemeIcon("layers");
      item.contextValue = "stageResult";
      item.command = { command: "kratos.runs.openStageResults", title: "Open stage results", arguments: [node] };
      return item;
    }
    const r = node.record;
    const item = new vscode.TreeItem(runRowLabel(r), vscode.TreeItemCollapsibleState.Collapsed);
    item.description = runRowDescription(r, Date.now());
    item.iconPath = new vscode.ThemeIcon(runRowIconId(r));
    item.contextValue = runContextValue(r);
    item.id = r.id;
    const md = new vscode.MarkdownString();
    md.appendMarkdown(`**${r.stem}** — ${r.status}\n\n`);
    md.appendMarkdown(`\`${displayCommand(r.argv, process.platform)}\`\n\n`);
    md.appendMarkdown(`- folder: \`${r.caseDir}\`\n`);
    // An isolated run executes a snapshot; naming the case it belongs to is what
    // makes the row readable next to rows from the case's own folder.
    if (r.sourceMeshFsPath) md.appendMarkdown(`- case mesh: \`${r.sourceMeshFsPath}\` (isolated run)\n`);
    if (r.pid !== undefined) md.appendMarkdown(`- pid: ${r.pid}\n`);
    if (r.exitCode !== undefined && r.exitCode !== null) {
      md.appendMarkdown(`- exit code: ${r.exitCode}\n`);
    }
    if (r.message) md.appendMarkdown(`\n${r.message}\n`);
    // Verbatim, and labelled as output rather than as progress — the format is
    // upstream Kratos logging, which we do not parse.
    if (r.progress?.lastLine) md.appendMarkdown(`\nlast output: \`${r.progress.lastLine}\`\n`);
    item.tooltip = md;
    return item;
  }

  getChildren(node?: Node): Node[] {
    if (!node) return this.runs.list().map((record) => ({ kind: "run" as const, record }));
    if (node.kind !== "run") return [];
    const r = node.record;
    const out: Node[] = [
      { kind: "detail", label: `${r.runDirectory ? "Run workspace" : "Case folder"} — ${path.basename(r.caseDir)}`, icon: "folder" },
    ];
    if (r.progress?.fileCount) {
      const step = r.progress.stepLabel ? ` · latest step ${r.progress.stepLabel}` : "";
      out.push({
        kind: "detail",
        label: `Output — ${r.progress.fileCount} files${step}`,
        icon: "graph",
      });
    }
    // One row per stage of a multi-stage case, each opening that stage's own
    // latest results (roadmap item 57 tail).
    for (const row of stageOutputRows(r.caseDir)) {
      out.push({ kind: "stage", record: r, label: row.label, folder: row.folder, files: row.files });
    }
    // Coupled cases write one stream per solver into the same folder; name the
    // owner and count instead of leaving the user to read filename prefixes.
    for (const row of solverOutputRows(r.caseDir)) {
      out.push({ kind: "detail", label: solverRowText(row.solver, row.files), icon: "layers" });
    }
    if (r.progress?.convergence) {
      out.push({
        kind: "detail",
        label: convergenceRowText(r.progress.convergence),
        icon: convergenceIconId(r.progress.convergence),
      });
      const values = preparedValues(r.caseDir);
      const share = values ? loadShareReached(values, readConvergence(r.caseDir).parsed?.steps ?? []) : undefined;
      if (share !== undefined) {
        out.push({ kind: "detail", label: t("Load reached: {p} %", { p: Math.round(100 * share) }), icon: share < 1 ? "warning" : "check" });
      }
    }
    if (r.progress?.optimization) {
      out.push({
        kind: "detail",
        label: optimizationRowText(r.progress.optimization),
        icon: optimizationIconId(r.progress.optimization),
      });
    }
    if (isRomCase(r.caseDir)) {
      const status = romStatus(readRomResults(r.caseDir));
      out.push({ kind: "detail", label: romRowText(status), icon: romIconId(status) });
    }
    const saved = readMonitors(r.sourceMeshFsPath ?? r.meshFsPath).parsed.monitors.length;
    if (saved > 0) {
      const m = r.progress?.monitors;
      out.push({ kind: "detail", label: monitorRowText(m?.summaries ?? [], saved, { frames: m?.frames, live: m?.live }), icon: "dashboard" });
    }
    out.push({ kind: "detail", label: "Log", icon: "output" });
    if (r.status === "failed" && typeof r.exitCode === "number") {
      out.push({ kind: "detail", label: `Exit code ${r.exitCode}`, icon: "error" });
    }
    return out;
  }

  dispose(): void {
    if (this.debounce) clearTimeout(this.debounce);
    if (this.ticker) clearInterval(this.ticker);
    this.emitter.dispose();
  }
}

/** Evaluates a case's saved monitors behind a cancellable progress notification; undefined when there is nothing to show. */
async function evaluateWithProgress(record: RunRecord) {
  // Monitors are the CASE's definitions; the frames they read belong to the
  // ownership run — for an isolated run its snapshot sits beside its
  // vtk_output/, and the source case keeps the definitions the user edits.
  const sourceMesh = record.sourceMeshFsPath ?? record.meshFsPath;
  const read = readMonitors(sourceMesh);
  for (const w of read.parsed.warnings) void vscode.window.showWarningMessage(w);
  if (read.parsed.monitors.length === 0) {
    void vscode.window.showInformationMessage(t("No monitors are saved for this case. Add them with the case_monitors MCP tool or in the .kratosmonitors.json file beside the mesh."));
    return undefined;
  }
  const evaluation = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "Evaluating monitors…", cancellable: true },
    async (progress, token) => {
      const abort = new AbortController();
      token.onCancellationRequested(() => abort.abort());
      let reported = 0;
      try {
        return await evaluateMonitors(record.meshFsPath, read.parsed.monitors, {
          signal: abort.signal,
          progress: (done, total, label) => {
            const pct = total ? Math.floor((done / total) * 100) : 0;
            progress.report({ message: label, increment: pct - reported });
            reported = pct;
          },
        });
      } catch (err) {
        if (!abort.signal.aborted) void vscode.window.showErrorMessage(t("Monitors could not be evaluated: {err}", { err: err instanceof Error ? err.message : String(err) }));
        return undefined;
      }
    }
  );
  if (evaluation && !evaluation.available) {
    void vscode.window.showInformationMessage(evaluation.reason ?? t("No monitor could be evaluated."));
    return undefined;
  }
  return evaluation;
}

/** Registers the view and its commands; returns one disposable for them all. */
export function registerRunTreeView(runs: RunManager, context: vscode.ExtensionContext): vscode.Disposable {
  const provider = new RunTreeProvider(runs);
  const subs: vscode.Disposable[] = [
    vscode.window.createTreeView("kratos.runs", { treeDataProvider: provider }),
    vscode.window.createTreeView("kratos.runsSidebar", { treeDataProvider: provider }),
    provider,
    runs.onDidChange(() => provider.refresh()),
    vscode.commands.registerCommand("kratos.runs.refresh", () => provider.refresh()),
    vscode.commands.registerCommand("kratos.runs.stop", (node?: Node) => {
      const id = node?.kind === "run" ? node.record.id : undefined;
      if (id) void runs.stop(id);
    }),
    vscode.commands.registerCommand("kratos.runs.stopAll", async () => {
      const live = runs.list().filter(isLive);
      if (live.length === 0) return;
      const stopAll = t("Stop all");
      const choice = await vscode.window.showWarningMessage(
        t("Stop {n} running solve(s)? Results already written are kept.", { n: live.length }),
        { modal: true },
        stopAll
      );
      if (choice !== stopAll) return;
      for (const r of live) await runs.stop(r.id);
    }),
    vscode.commands.registerCommand("kratos.runs.clearFinished", () => runs.clearFinished()),
    vscode.commands.registerCommand("kratos.runs.remove", (node?: Node) => {
      if (node?.kind === "run") runs.remove(node.record.id);
    }),
    vscode.commands.registerCommand("kratos.runs.showLog", (node?: Node) => {
      if (node?.kind === "run") runs.showLog(node.record.id);
    }),
    vscode.commands.registerCommand("kratos.runs.openResults", (node?: Node) => {
      if (node?.kind !== "run") return;
      // A run that did not finish cleanly may have a truncated final step.
      void vscode.commands.executeCommand("kratos.vtk.openLatestResults", node.record.caseDir, {
        excludeNewest: node.record.status !== "finished",
      });
    }),
    vscode.commands.registerCommand("kratos.runs.openStageResults", (node?: Node) => {
      if (node?.kind !== "stage") return;
      void vscode.commands.executeCommand("kratos.vtk.openLatestResults", node.record.caseDir, {
        excludeNewest: node.record.status !== "finished",
        outputFolder: node.folder,
      });
    }),
    vscode.commands.registerCommand("kratos.runs.packResults", (node?: Node) => {
      if (node?.kind !== "run") return;
      void packSeries(path.join(node.record.caseDir, lastStageOutputFolder(node.record.caseDir) ?? "vtk_output"), node.record.stem);
    }),
    vscode.commands.registerCommand("kratos.runs.exportResults", async (node?: Node) => {
      if (node?.kind !== "run") return;
      await exportResultsInteractive(node.record.meshFsPath);
    }),
    vscode.commands.registerCommand("kratos.runs.exportConvergence", async (node?: Node) => {
      if (node?.kind !== "run") return;
      const read = readConvergence(node.record.caseDir);
      if (!read.parsed || read.parsed.steps.length === 0) {
        void vscode.window.showInformationMessage(read.reason ?? t("No convergence records have been written for this run yet."));
        return;
      }
      const target = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file(path.join(node.record.caseDir, `${node.record.stem}.convergence.csv`)),
        filters: { CSV: ["csv"] },
        title: "Export convergence history",
      });
      if (!target) return;
      await vscode.workspace.fs.writeFile(target, Buffer.from(convergenceToCsv(read.parsed.steps), "utf8"));
      void vscode.window.showInformationMessage(t("Wrote {n} convergence record(s) to {file}.", { n: read.parsed.steps.length, file: path.basename(target.fsPath) }));
    }),
    vscode.commands.registerCommand("kratos.runs.plotConvergence", (node?: Node) => {
      if (node?.kind !== "run") return;
      const read = readConvergence(node.record.caseDir);
      if (!read.parsed || read.parsed.steps.length === 0) {
        void vscode.window.showInformationMessage(read.reason ?? t("No convergence records have been written for this run yet."));
        return;
      }
      const title = `Convergence — ${node.record.stem}`;
      const plot = convergencePlotRecipe(read.parsed.steps, title);
      openPlotBuilder(context, undefined, plot.recipe, title);
      for (const note of [...plot.notes, ...read.parsed.warnings]) void vscode.window.showWarningMessage(note);
    }),
    vscode.commands.registerCommand("kratos.runs.plotOptimization", (node?: Node) => {
      if (node?.kind !== "run") return;
      const read = readOptimization(node.record.caseDir);
      if (!read.parsed || !read.info || read.parsed.rows.length === 0) {
        void vscode.window.showInformationMessage(read.reason ?? t("No optimization iterations have been written for this run yet."));
        return;
      }
      const title = `Optimization — ${node.record.stem}`;
      const plot = optimizationPlotRecipe(read.parsed, read.info, title);
      openPlotBuilder(context, undefined, plot.recipe, title);
      for (const note of [...plot.notes, ...read.parsed.warnings]) void vscode.window.showWarningMessage(note);
    }),
    vscode.commands.registerCommand("kratos.runs.openDesignFields", (node?: Node) => {
      if (node?.kind !== "run") return;
      const read = readOptimization(node.record.caseDir);
      if (!read.info?.designFieldsFolder) {
        void vscode.window.showInformationMessage(read.info ? t("This optimization case writes no design fields (VTU output is off).") : (read.reason ?? t("Not an optimization case.")));
        return;
      }
      void vscode.commands.executeCommand("kratos.vtk.openLatestResults", node.record.caseDir, {
        excludeNewest: node.record.status !== "finished",
        outputFolder: read.info.designFieldsFolder,
      });
    }),
    vscode.commands.registerCommand("kratos.runs.exportOptimizedCad", (node?: Node) => {
      if (node?.kind !== "run") return;
      void runExportOptimizedCad(node.record.caseDir, {
        excludeNewest: node.record.status !== "finished",
        stem: `${node.record.stem}_optimized`,
      });
    }),
    vscode.commands.registerCommand("kratos.runs.plotSingularValues", (node?: Node) => {
      if (node?.kind !== "run") return;
      const results = readRomResults(node.record.caseDir);
      if (!results.singularValues || results.singularValues.length === 0) {
        void vscode.window.showInformationMessage(
          isRomCase(node.record.caseDir)
            ? t("No singular values have been written yet (rom_data/SingularValuesVector.npy; the case writes them when \"Write singular values\" is on).")
            : t("Not a ROM case.")
        );
        return;
      }
      const title = t("Singular values — {stem}", { stem: node.record.stem });
      const plot = romSingularValuesRecipe(results.singularValues, results.modes, title);
      openPlotBuilder(context, undefined, plot.recipe, title);
      for (const note of [...plot.notes, ...results.warnings]) void vscode.window.showWarningMessage(note);
    }),
    vscode.commands.registerCommand("kratos.runs.showHromElements", async (node?: Node) => {
      if (node?.kind !== "run") return;
      const results = readRomResults(node.record.caseDir);
      const elements = results.hromElements ?? [];
      const conditions = results.hromConditions ?? [];
      if (elements.length + conditions.length === 0) {
        void vscode.window.showInformationMessage(t("No HROM elements have been selected yet (rom_data/HROM_ElementIds.npy is written by the HROM training)."));
        return;
      }
      // The ids are Kratos entity ids (HRomTrainingUtility maps its numpy
      // indexes back through element.Id), so they select directly on the mesh.
      deliverToPreview(node.record.meshFsPath, {
        type: "selectionSeed",
        name: "HROM",
        kinds: { Elements: elements, Conditions: conditions },
      });
      await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(node.record.meshFsPath), viewTypeForMesh(node.record.meshFsPath));
    }),
    vscode.commands.registerCommand("kratos.runs.exportMonitors", async (node?: Node) => {
      if (node?.kind !== "run") return;
      const evaluation = await evaluateWithProgress(node.record);
      if (!evaluation) return;
      const target = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file(path.join(node.record.caseDir, `${node.record.stem}.monitors.csv`)),
        filters: { CSV: ["csv"] },
        title: "Export monitors",
      });
      if (!target) return;
      await vscode.workspace.fs.writeFile(target, Buffer.from(monitorsToCsv(evaluation.results), "utf8"));
      void vscode.window.showInformationMessage(t("Wrote {n} monitor(s) over {frames} saved frame(s) to {file}.", { n: evaluation.results.length, frames: evaluation.savedFrames, file: path.basename(target.fsPath) }));
      for (const note of evaluation.notes) void vscode.window.showInformationMessage(note);
    }),
    vscode.commands.registerCommand("kratos.runs.plotMonitors", async (node?: Node) => {
      if (node?.kind !== "run") return;
      const evaluation = await evaluateWithProgress(node.record);
      if (!evaluation) return;
      const title = `Monitors — ${node.record.stem}`;
      const plot = monitorPlotRecipe(evaluation.results, title);
      openPlotBuilder(context, undefined, plot.recipe, title);
      for (const note of [...plot.notes, ...evaluation.notes]) void vscode.window.showWarningMessage(note);
    }),
    vscode.commands.registerCommand("kratos.runs.plotMonitorPair", async (node?: Node) => {
      if (node?.kind !== "run") return;
      const evaluation = await evaluateWithProgress(node.record);
      if (!evaluation) return;
      if (evaluation.results.length < 2) {
        void vscode.window.showInformationMessage(t("One monitor against another needs at least two saved monitors. Add a second one with the case_monitors MCP tool or the Inspect panel's Monitor button."));
        return;
      }
      const options = evaluation.results.map((r) => ({ label: r.def.name ?? r.def.id, description: r.def.id, result: r }));
      const pickA = await vscode.window.showQuickPick(options, { placeHolder: `First monitor (x axis) of "${node.record.stem}"` });
      if (!pickA) return;
      const pickB = await vscode.window.showQuickPick(options.filter((o) => o.result !== pickA.result), { placeHolder: `Second monitor (y axis) of "${node.record.stem}"` });
      if (!pickB) return;
      const basis = await vscode.window.showQuickPick(["step", "time"], { placeHolder: "Pair by step (frame index) or by equal physical time?" });
      if (!basis) return;
      let plot;
      try {
        plot = monitorPairPlot(pickA.result, pickB.result, { basis: basis as "step" | "time" });
      } catch (err) {
        void vscode.window.showErrorMessage(err instanceof Error ? err.message : String(err));
        return;
      }
      const title = `${pickB.result.def.name ?? pickB.result.def.id} vs ${pickA.result.def.name ?? pickA.result.def.id}`;
      openPlotBuilder(context, undefined, plot.recipe, title);
      for (const note of [...plot.notes, ...evaluation.notes]) void vscode.window.showWarningMessage(note);
    }),
    vscode.commands.registerCommand("kratos.runs.revealCase", (node?: Node) => {
      if (node?.kind !== "run") return;
      void vscode.commands.executeCommand(
        "revealInExplorer",
        vscode.Uri.file(path.join(node.record.caseDir, preparedNames(node.record.caseDir).primaryDocument))
      );
    }),
    vscode.commands.registerCommand("kratos.runs.compare", async (node?: Node) => {
      if (node?.kind !== "run") return;
      const source = node.record;
      if (!source.runDirectory) {
        void vscode.window.showInformationMessage(
          t("Compare needs an isolated run workspace: this run executed in its case folder and recorded no execution receipt. Turn on kratos.run.isolate (or run with case_run {isolate:true}) and compare those runs.")
        );
        return;
      }
      const candidates = runs.list().filter(
        (r) =>
          r.runDirectory &&
          r.id !== source.id &&
          (r.status === "finished" || r.status === "failed" || r.status === "cancelled")
      );
      if (candidates.length === 0) {
        void vscode.window.showInformationMessage(t("No other finished, failed or cancelled isolated run to compare with."));
        return;
      }
      const pick = await vscode.window.showQuickPick(
        candidates.map((r) => ({ label: runRowLabel(r), description: runRowDescription(r, Date.now()), id: r.id })),
        { placeHolder: t("Compare \"{stem}\" with…", { stem: source.stem }) }
      );
      if (!pick) return;
      const target = candidates.find((r) => r.id === pick.id);
      if (!target?.runDirectory) return;
      // Pure and bounded (runCompare.ts): two small JSON reads, no hashing,
      // so no progress notification is needed. An incomparable pair renders
      // its problems instead of throwing.
      const comparison = compareRuns(source.runDirectory, target.runDirectory);
      const document = await vscode.workspace.openTextDocument({
        language: "markdown",
        content: renderRunComparisonMarkdown(comparison),
      });
      await vscode.window.showTextDocument(document, { preview: true });
    }),
    vscode.commands.registerCommand("kratos.runs.quantityAcrossRuns", async (node?: Node) => {
      if (node?.kind !== "run") return;
      const source = node.record;
      const sourceMesh = source.sourceMeshFsPath ?? source.meshFsPath;
      // The runs of ONE case: same source mesh, isolated (they carry a receipt), terminal.
      const sameCase = runs.list().filter(
        (r) =>
          r.runDirectory &&
          (r.sourceMeshFsPath ?? r.meshFsPath) === sourceMesh &&
          (r.status === "finished" || r.status === "failed" || r.status === "cancelled")
      );
      if (sameCase.length === 0) {
        void vscode.window.showInformationMessage(
          t("This needs isolated run workspaces: turn on kratos.run.isolate (or run with case_run {isolate:true}) and run the case more than once.")
        );
        return;
      }
      const read = readMonitors(sourceMesh);
      for (const w of read.parsed.warnings) void vscode.window.showWarningMessage(w);
      if (read.parsed.monitors.length === 0) {
        void vscode.window.showInformationMessage(t("No monitors are saved for this case. Add one with the case_monitors MCP tool or the Inspect panel's Monitor button."));
        return;
      }
      const pick = await vscode.window.showQuickPick(
        read.parsed.monitors.map((m) => ({ label: m.name ?? m.id, description: m.id, monitor: m })),
        { placeHolder: t("Quantity to read from each of the {n} run(s) of \"{stem}\"", { n: sameCase.length, stem: source.stem }) }
      );
      if (!pick) return;
      const quantity = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: "Evaluating the quantity across runs…", cancellable: true },
        async (_progress, token) => {
          const abort = new AbortController();
          token.onCancellationRequested(() => abort.abort());
          try {
            return await runQuantity(sameCase.map((r) => r.runDirectory as string), pick.monitor, { signal: abort.signal });
          } catch (err) {
            if (!abort.signal.aborted) void vscode.window.showErrorMessage(t("Quantity across runs failed: {err}", { err: err instanceof Error ? err.message : String(err) }));
            return undefined;
          }
        }
      );
      if (!quantity) return;
      const document = await vscode.workspace.openTextDocument({
        language: "markdown",
        content: renderRunQuantityMarkdown(quantity, { caseName: source.stem, unit: pick.monitor.unit }),
      });
      await vscode.window.showTextDocument(document, { preview: true });
      const parameters = numericParameterPaths(quantity);
      if (parameters.length === 0 || quantity.rows.every((r) => r.values === null)) return;
      const plotLabel = t("Plot");
      const action = await vscode.window.showInformationMessage(t("Plot the quantity against a case parameter?"), plotLabel);
      if (action !== plotLabel) return;
      const parameter = parameters.length === 1 ? parameters[0] : await vscode.window.showQuickPick(parameters, { placeHolder: t("Case parameter for the x axis") });
      if (!parameter) return;
      const title = t("{name} against {parameter}", { name: pick.monitor.name ?? pick.monitor.id, parameter });
      const plot = runQuantityPlotRecipe(quantity, parameter, title);
      openPlotBuilder(context, undefined, plot.recipe, title);
      for (const note of plot.notes) void vscode.window.showWarningMessage(note);
    }),
  ];
  return vscode.Disposable.from(...subs);
}
