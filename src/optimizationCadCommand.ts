/**
 * The VS Code side of the optimized-geometry CAD export: the dialogs around
 * the vscode-free core (`problemtype/optimization/cadExport.ts`). Shared by
 * the Kratos Runs command (`kratos.runs.exportOptimizedCad`) and the
 * Optimization progress panel's Export CAD button (via the host dep) — the
 * two only differ in where the case dir comes from.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { t } from "./parser/i18n/runtime";

import { pickStepFit, viewTypeForMesh } from "./meshExport";
import { parseMeshFile } from "./parser/meshFileParser";
import {
  buildOptimizedCad,
  DEFAULT_DENSITY_THRESHOLD,
  guessDensityField,
  type OptimizedCadMode,
  resolveOptimizedFrame,
  scalarFieldsOf,
} from "./problemtype/optimization/cadExport";
import { compareThresholds, thresholdSummary, type ThresholdComparison, writeCutsSideBySide } from "./problemtype/optimization/thresholdCompare";
import { readOptimization } from "./problemtype/optimization/summaryLogFile";

const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

async function pickMode(): Promise<OptimizedCadMode | undefined> {
  const pick = await vscode.window.showQuickPick(
    [
      {
        label: t("Shape — the final mesh as optimized"),
        mode: "shape" as OptimizedCadMode,
        detail: "Vertex morphing moves the nodes, so the latest design-field frame IS the optimized geometry. Writes it as STEP.",
      },
      {
        label: t("Topology — contour a density field"),
        mode: "topology" as OptimizedCadMode,
        detail: "A SIMP run leaves densities, not a surface: the level set at a threshold becomes the solid, then STEP.",
      },
    ],
    { title: t("Export optimized geometry as CAD — what is the solid?"), placeHolder: t("shape or topology") }
  );
  return pick?.mode;
}

async function pickDensityField(variables: string[], preselect?: string): Promise<string | undefined> {
  if (variables.length === 0) {
    void vscode.window.showErrorMessage(t("This frame carries no scalar field to contour as density."));
    return undefined;
  }
  if (variables.length === 1) return variables[0];
  const pick = await vscode.window.showQuickPick(
    variables.map((v) => ({ label: v, description: v === preselect ? t("density-like") : undefined })),
    { title: t("Topology — which field holds the densities?"), placeHolder: t("density field") }
  );
  return pick?.label;
}

/** Offers the usual cuts with what each one keeps; "Other value" asks for a field value. */
async function pickThreshold(caseDir: string, densityField: string, excludeNewest?: boolean): Promise<number | undefined> {
  let comparison;
  try {
    comparison = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: t("Comparing density thresholds") },
      () => compareThresholds(caseDir, { densityField, excludeNewest })
    );
  } catch (err) {
    void vscode.window.showWarningMessage(t("The thresholds could not be compared: {err}", { err: errText(err) }));
    return askThreshold(undefined);
  }
  const pick = await vscode.window.showQuickPick(
    [
      ...comparison.rows.map((row) => ({
        label: t("Cut at {percent}%", { percent: Math.round(row.threshold * 100) }),
        description: thresholdSummary(row),
        detail: row.problems.length ? row.problems.join("; ") : t("One piece, supports and loads kept. Strength is not checked."),
        value: row.value as number | undefined,
      })),
      { label: t("Other value…"), description: "", detail: "", value: undefined },
      { label: t("Show two cuts side by side…"), description: "", detail: t("Look at two shapes with one camera before choosing"), value: Number.NEGATIVE_INFINITY },
    ],
    { title: t("Topology — density threshold"), placeHolder: t("Where to cut the density") }
  );
  if (!pick) return undefined;
  if (pick.value === Number.NEGATIVE_INFINITY) {
    await showSideBySide(caseDir, densityField, comparison, excludeNewest);
    return undefined;
  }
  return pick.value ?? askThreshold(comparison.fullDensity * DEFAULT_DENSITY_THRESHOLD);
}

async function showSideBySide(
  caseDir: string,
  densityField: string,
  comparison: ThresholdComparison,
  excludeNewest?: boolean
): Promise<void> {
  const picked = await vscode.window.showQuickPick(
    comparison.rows.map((row) => ({
      label: t("Cut at {percent}%", { percent: Math.round(row.threshold * 100) }),
      description: thresholdSummary(row),
      threshold: row.threshold,
    })),
    { title: t("Which two cuts?"), placeHolder: t("Choose two"), canPickMany: true }
  );
  if (!picked) return;
  if (picked.length !== 2) {
    void vscode.window.showWarningMessage(t("Choose exactly two cuts."));
    return;
  }
  try {
    const { first } = await writeCutsSideBySide(caseDir, {
      densityField,
      excludeNewest,
      thresholds: [picked[0].threshold, picked[1].threshold],
    });
    await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(first), viewTypeForMesh(first));
    void vscode.window.showInformationMessage(t("To export one of these shapes, run Export CAD again and choose its cut."));
  } catch (err) {
    void vscode.window.showErrorMessage(t("The cuts could not be shown: {err}", { err: errText(err) }));
  }
}

async function askThreshold(suggested: number | undefined): Promise<number | undefined> {
  const raw = await vscode.window.showInputBox({
    title: t("Topology — density threshold"),
    prompt: t("Material where the density field is at or above this value"),
    value: suggested === undefined ? "" : String(suggested),
    validateInput: (v) => {
      const trimmed = v.trim();
      if (trimmed === "") return null;
      return Number.isFinite(Number(trimmed)) ? null : t("Enter a finite number.");
    },
  });
  if (raw === undefined) return undefined;
  return raw.trim() === "" ? (suggested ?? Number.NaN) : Number(raw);
}

/**
 * Runs the whole export for an optimization case folder: dialogs, build,
 * save dialog, write. `stem` names the suggested file. Refusals surface as
 * information messages (same wording as Open Design Fields); build failures
 * as errors.
 */
export async function runExportOptimizedCad(
  caseDir: string,
  opts: { excludeNewest?: boolean; stem?: string } = {}
): Promise<void> {
  const read = readOptimization(caseDir);
  if (!read.info?.designFieldsFolder) {
    void vscode.window.showInformationMessage(
      read.info
        ? "This optimization case writes no design fields (VTU output is off)."
        : (read.reason ?? "Not an optimization case.")
    );
    return;
  }
  const mode = await pickMode();
  if (!mode) return;
  let densityField: string | undefined;
  let threshold: number | undefined;
  if (mode === "topology") {
    let framePath: string;
    try {
      framePath = resolveOptimizedFrame(caseDir, { excludeNewest: opts.excludeNewest }).framePath;
    } catch (err) {
      void vscode.window.showInformationMessage(errText(err));
      return;
    }
    const frameModel = await parseMeshFile(framePath);
    const scalars = scalarFieldsOf(frameModel).map((f) => f.variable);
    densityField = await pickDensityField(scalars, guessDensityField(frameModel));
    if (!densityField) return;
    threshold = await pickThreshold(caseDir, densityField, opts.excludeNewest);
    if (threshold === undefined) return;
    if (!Number.isFinite(threshold)) threshold = undefined; // the export's own default
  }
  const fitCad = await pickStepFit();
  if (fitCad === undefined) return; // cancelled dialog: write nothing
  const stem = opts.stem ?? `${path.basename(caseDir)}_optimized`;
  const dest = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(path.join(caseDir, `${stem}.step`)),
    filters: { [t("STEP CAD")]: ["step"] },
    title: t("Export optimized geometry as STEP"),
  });
  if (!dest) return;
  let out;
  try {
    out = await buildOptimizedCad(caseDir, {
      mode,
      densityField,
      threshold,
      fitCad,
      excludeNewest: opts.excludeNewest,
      stem: path.basename(dest.fsPath, ".step"),
    });
  } catch (err) {
    void vscode.window.showErrorMessage(t("The optimized geometry could not be exported as CAD: {err}", { err: errText(err) }));
    return;
  }
  fs.writeFileSync(dest.fsPath, out.data);
  for (const c of out.companions) {
    const companionPath = path.join(path.dirname(dest.fsPath), c.name);
    fs.mkdirSync(path.dirname(companionPath), { recursive: true });
    fs.writeFileSync(companionPath, c.data);
  }
  const fitted = out.notes.find((n) => n.includes("fitted CAD B-rep via fitCad"));
  const faceted = out.notes.find((n) => n.includes("faceted solid"));
  const how = fitted ? fitted : (faceted ?? t("wrote the solid"));
  void vscode.window.showInformationMessage(
    t("Exported the optimized {mode} (frame {file}) to {dest}: {how}", { mode, file: out.frame.fileName, dest: path.basename(dest.fsPath), how })
  );
}
