/**
 * "Open OpenFOAM Lagrangian Cloud…": pick a case, pick one of its clouds, and
 * open it through the 0-byte `<case>/<cloud>.foamcloud` marker (created here when
 * missing, the same convention as the `.foam` marker users create themselves).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";

import { listOpenFoamClouds } from "./parser/openfoamCloud";

export async function openFoamCloud(): Promise<void> {
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: "Select OpenFOAM case",
    title: "OpenFOAM case (folder or .foam file)",
  });
  if (!picked?.length) return;
  const fsPath = picked[0].fsPath;
  const caseDir = fs.statSync(fsPath).isDirectory() ? fsPath : path.dirname(fsPath);
  const clouds = listOpenFoamClouds(caseDir);
  if (!clouds.length) {
    void vscode.window.showWarningMessage(`No Lagrangian cloud was found in ${caseDir} (no <time>/lagrangian/<cloud>/positions).`);
    return;
  }
  const choice = await vscode.window.showQuickPick(
    clouds.map((c) => ({ label: c.name, description: `${c.times.length} time step(s)` })),
    { title: "Lagrangian cloud" }
  );
  if (!choice) return;
  const marker = path.join(caseDir, `${choice.label}.foamcloud`);
  try {
    fs.writeFileSync(marker, "", { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") {
      void vscode.window.showErrorMessage(`Could not create ${marker}: ${(err as Error).message}`);
      return;
    }
  }
  await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(marker), "kratos.vtkPreview");
}
