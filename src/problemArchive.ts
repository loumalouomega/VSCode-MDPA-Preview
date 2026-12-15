/**
 * Host-side handlers for File ▸ Save problem… / Load problem…: bundle the whole
 * problem setup — the mesh file, the edit-history recipe, the saved case state
 * and the generated problemtype files — into one zip, and restore it again.
 * The pure archive format lives in src/parser/problemZip.ts; this module owns
 * the dialogs, disk I/O and the pending-ops hand-off to the preview panel that
 * opens the extracted mesh.
 */

import { resolveDestination } from "./meshExport";
import { resolveCommandPath } from "./parser/commandPath";
import * as vscode from "vscode";
import * as path from "node:path";
import * as fs from "node:fs";
import { OpRecord, serializeOps, parseOpsJson } from "./parser/operations";
import {
  PROBLEM_MANIFEST_NAME,
  buildProblemZip,
  parseProblemZip,
  isSafeEntryName,
} from "./parser/problemZip";
import { collectProblemFiles } from "./problemFiles";
import { meshioPackageVersion } from "./parser/meshio";
import { t } from "./parser/i18n/runtime";

const MDPA_VIEW_TYPE = "kratos.mdpaPreview";
const VTK_VIEW_TYPE = "kratos.vtkPreview";

// ---- Pending ops hand-off -----------------------------------------------------

/**
 * Ops recipes waiting for the preview panel of a just-extracted mesh: Load
 * problem registers here, the provider consumes after its first parse
 * (`takePendingOps` right after `history.setBase`).
 */
const pendingOps = new Map<string, OpRecord[]>();

export function registerPendingOps(meshFsPath: string, ops: OpRecord[]): void {
  pendingOps.set(path.resolve(meshFsPath), ops);
}

/** Removes and returns the pending recipe for this mesh, if any (one-shot). */
export function takePendingOps(meshFsPath: string): OpRecord[] | undefined {
  const key = path.resolve(meshFsPath);
  const ops = pendingOps.get(key);
  if (ops) pendingOps.delete(key);
  return ops;
}

// ---- Save problem ---------------------------------------------------------------

/** What the provider hands over: its mesh file and the applied edit ops. */
export interface ProblemContext {
  fsPath: string;
  ops: OpRecord[];
}

/**
 * Save problem… — zips the mesh file (pristine bytes from disk; the edits ride
 * along as the ops recipe), `<stem>.kratoscase.json` and whichever generated
 * case files exist next to the mesh (ProjectParameters.json, the materials
 * file(s) it references, MainKratos.py, `<stem>_case.mdpa`).
 */
export async function saveProblem(ctx: ProblemContext, to?: string, overwrite?: boolean): Promise<void> {
  const dir = path.dirname(ctx.fsPath);
  const meshName = path.basename(ctx.fsPath);
  const stem = path.basename(ctx.fsPath, path.extname(ctx.fsPath));

  let files, manifest;
  try {
    const opsJson = ctx.ops.length > 0 ? serializeOps(ctx.ops, meshName, { kernel: meshioPackageVersion(), tool: "Kratos MDPA Preview" }) : undefined;
    ({ files, manifest } = await collectProblemFiles(ctx.fsPath, opsJson, vscode.workspace.getConfiguration("kratos.export").get<import("./parser/exportReport").ProvenanceMode>("provenance", "auto")));
  } catch (err) {
    vscode.window.showErrorMessage(
      t("Cannot read {file}: {err}", { file: meshName, err: err instanceof Error ? err.message : String(err) })
    );
    return;
  }

  let dest: { fsPath: string } | undefined;
  if (to) {
    const file = resolveDestination(to, dir, ".zip", overwrite);
    if (!file) return;
    dest = { fsPath: file };
  } else {
    dest = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(dir, `${stem}.kratosproblem.zip`)),
      filters: { [t("Problem archive")]: ["zip"] },
      title: t("Save Problem"),
    });
  }
  if (!dest) return;
  try {
    await fs.promises.writeFile(dest.fsPath, buildProblemZip(manifest, files));
  } catch (err) {
    vscode.window.showErrorMessage(
      t("Could not write the archive: {err}", { err: err instanceof Error ? err.message : String(err) })
    );
    return;
  }
  vscode.window.showInformationMessage(
    t("Saved problem ({n} file(s)) to {file}.", { n: files.length, file: path.basename(dest.fsPath) })
  );
}

// ---- Load problem ---------------------------------------------------------------

/**
 * Load problem… — picks a zip, extracts it into a chosen folder (overwrite is
 * confirmed; unsafe entry names are skipped) and opens the contained mesh in
 * the matching preview. The ops recipe is registered as pending so the new
 * panel replays the edits, and the case state is restored by the panel's own
 * `<stem>.kratoscase.json` loading.
 */
/**
 * Load problem… — extract an archive and open its mesh. Returns the opened uri
 * (undefined if cancelled or refused) so the standalone empty panel can close
 * itself once the real preview is up.
 *
 * The empty shell binds in place (former roadmap item 14) instead of handing off, so
 * it passes `{open: false}`: the archive is still extracted and the ops recipe
 * still registered as pending, but no second tab opens — the caller binds the
 * returned uri itself and consumes the pending recipe on its first parse.
 */
export async function loadProblem(opts?: { open?: boolean; file?: string; into?: string }): Promise<vscode.Uri | undefined> {
  const base = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
  let zipPath: string;
  if (opts?.file) {
    const r = resolveCommandPath(opts.file, base, { ext: ".zip" });
    if (!r.ok) { vscode.window.showWarningMessage(r.reason); return; }
    if (!fs.existsSync(r.path)) { vscode.window.showWarningMessage(t("{path} does not exist.", { path: r.path })); return; }
    zipPath = r.path;
  } else {
    const picks = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { [t("Problem archive")]: ["zip"], [t("All files")]: ["*"] },
      title: t("Load Problem"),
    });
    if (!picks || picks.length === 0) return;
    zipPath = picks[0].fsPath;
  }

  let parsed;
  try {
    parsed = parseProblemZip(await fs.promises.readFile(zipPath));
  } catch (err) {
    vscode.window.showErrorMessage(
      t("Could not read the archive: {err}", { err: err instanceof Error ? err.message : String(err) })
    );
    return;
  }
  for (const w of parsed.warnings) vscode.window.showWarningMessage(w);
  if (!parsed.mesh) {
    vscode.window.showErrorMessage(t("The archive contains no mesh file to open."));
    return;
  }

  let destDir: string;
  if (opts?.into) {
    const r = resolveCommandPath(opts.into.replace(/[\\/]+$/, "") || ".", path.dirname(zipPath));
    if (!r.ok) { vscode.window.showWarningMessage(r.reason); return; }
    destDir = r.path;
  } else {
    const destPick = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: false,
      canSelectFolders: true,
      defaultUri: vscode.Uri.file(path.dirname(zipPath)),
      openLabel: t("Extract Here"),
      title: t("Choose the Folder to Extract the Problem Into"),
    });
    if (!destPick || destPick.length === 0) return;
    destDir = destPick[0].fsPath;
  }

  // The manifest is archive metadata, not a problem file — don't extract it.
  const toWrite = parsed.entries.filter(
    (e) => e.name !== PROBLEM_MANIFEST_NAME && !e.name.endsWith("/")
  );
  const unsafe = toWrite.filter((e) => !isSafeEntryName(e.name));
  if (unsafe.length > 0) {
    const unsafeNames = unsafe.map((e) => e.name).slice(0, 3).join(", ");
    vscode.window.showWarningMessage(
      unsafe.length === 1
        ? t("Skipping {n} entry with unsafe path(s): {list}", { n: unsafe.length, list: unsafeNames })
        : t("Skipping {n} entries with unsafe path(s): {list}", { n: unsafe.length, list: unsafeNames })
    );
  }
  const safe = toWrite.filter((e) => isSafeEntryName(e.name));
  if (safe.length === 0) {
    vscode.window.showErrorMessage(t("The archive contains no extractable files."));
    return;
  }

  const existing = safe.filter((e) => fs.existsSync(path.join(destDir, e.name)));
  if (existing.length > 0) {
    const overwriteLabel = t("Overwrite");
    const choice = await vscode.window.showWarningMessage(
      t("{n} file(s) already exist in {dir} (e.g. {name}). Overwrite them?", { n: existing.length, dir: path.basename(destDir) || destDir, name: existing[0].name }),
      { modal: true },
      overwriteLabel
    );
    if (choice !== overwriteLabel) return;
  }

  try {
    for (const entry of safe) {
      const target = path.join(destDir, entry.name);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.writeFile(target, entry.data);
    }
  } catch (err) {
    vscode.window.showErrorMessage(
      t("Extraction failed: {err}", { err: err instanceof Error ? err.message : String(err) })
    );
    return;
  }

  const meshFsPath = path.join(destDir, parsed.mesh);
  if (parsed.ops) {
    const opsEntry = safe.find((e) => e.name === parsed.ops);
    if (opsEntry) {
      const { operations, warnings } = parseOpsJson(Buffer.from(opsEntry.data).toString("utf8"));
      for (const w of warnings) vscode.window.showWarningMessage(w);
      if (operations.length > 0) registerPendingOps(meshFsPath, operations);
    }
  }

  const ext = path.extname(parsed.mesh).toLowerCase();
  const viewType = ext === ".mdpa" ? MDPA_VIEW_TYPE : VTK_VIEW_TYPE;
  const meshUri = vscode.Uri.file(meshFsPath);
  if (opts?.open === false) {
    vscode.window.showInformationMessage(
      t("Loaded problem: extracted {n} file(s) to {dir}.", { n: safe.length, dir: destDir })
    );
    return meshUri;
  }
  await vscode.commands.executeCommand("vscode.openWith", meshUri, viewType);
  vscode.window.showInformationMessage(
    t("Loaded problem: extracted {n} file(s) to {dir}.", { n: safe.length, dir: destDir })
  );
  return meshUri;
}
