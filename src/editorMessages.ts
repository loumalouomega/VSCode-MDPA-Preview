/**
 * The webview messages the MDPA and VTK custom editors answer the same way:
 * the File menu, operations and their history, the analysis panels and the
 * series scans. Each provider keeps what really differs (how a frame loads,
 * what a reload does, where a series comes from) and passes it in here.
 */
import * as vscode from "vscode";
import { createAnalysisDispatcher, createStreamlineController } from "./analysisDispatch";
import { MeshAnalysisMessage, runMeshAnalysis } from "./meshAnalysis";
import type { MeshPreviewDocument } from "./meshDocument";
import { ExportContext, MenuMessage, MESH_PICK_TARGETS, pickMergeMeshFile, runMenu } from "./meshExport";
import { loadOps, loadQueueOps, saveOps, saveQueueOps } from "./opHistory";
import { t } from "./parser/i18n/runtime";
import type { PreviewSession } from "./previewSession";
import { createSeriesScanController, SeriesScanController, SeriesScanInput } from "./seriesScanHost";
import type { ViewSidecarHost } from "./viewSidecarHost";
import { isViewTemplateMessage, ViewTemplateHost } from "./viewTemplateHost";

/** Every File-menu message; the record type makes a missing one a compile error. */
const MENU_MESSAGES: Record<MenuMessage["type"], true> = {
  menuOpen: true,
  menuImport: true,
  menuSave: true,
  menuSaveAs: true,
  menuExport: true,
  menuExportPart: true,
  menuExportSkin: true,
  menuExportDerived: true,
  menuExportSelection: true,
  menuExportPartitions: true,
  menuSplitMesh: true,
  menuExportSimplified: true,
  menuExportTessellated: true,
  menuExportGrid: true,
  menuExportOctree: true,
  menuExportKernelOp: true,
  menuExportCadSurface: true,
  menuGenerateMesh: true,
  menuExportTable: true,
  menuExportSeries: true,
  menuExportAnalysis: true,
  menuSaveProblem: true,
  menuLoadProblem: true,
};
const MENU_TYPES: ReadonlySet<string> = new Set(Object.keys(MENU_MESSAGES));

const THEMES = ["auto", "dark", "light", "scientific"];

export interface EditorMessageHost {
  context: vscode.ExtensionContext;
  webview: vscode.Webview;
  session: PreviewSession;
  fsPath: string;
  handleMenu(msg: MenuMessage): void;
  viewSidecar: ViewSidecarHost;
  viewTemplates: ViewTemplateHost;
  /** Snapshots the timeline a series scan reads; called before any await. */
  scanInput(): SeriesScanInput | undefined;
  /** The file a streamline trace may re-read, when the editor has one. */
  streamlineSource?: string;
  rerenderFromHistory(): Promise<void>;
  replayHistory(): Thenable<void>;
  /** Runs the whole stack again, with the ops a frame change passed over. */
  reapply(): Thenable<void>;
}

export interface EditorMessages {
  /** Answers one webview message; false when it is not a shared one. */
  handle(msg: { type?: string } & Record<string, unknown>): boolean;
  seriesScans: SeriesScanController;
  /** Stops every scan, trace and analysis of a closing panel. */
  dispose(): void;
}

/** The File-menu handler of a custom editor, also used by the Command Palette. */
export function createMenuHandler(
  context: vscode.ExtensionContext,
  session: PreviewSession,
  document: MeshPreviewDocument,
  exportCtx: () => ExportContext | undefined
): (msg: MenuMessage) => void {
  /** Adds one or more picked meshes through the normal undoable merge op. */
  const importMeshes = async (): Promise<void> => {
    if (!session.history.hasBase() || !session.lastModel) {
      vscode.window.showWarningMessage(t("The mesh is still loading; try again."));
      return;
    }
    const paths = await pickMergeMeshFile(true, t("Import Mesh Files"));
    if (!paths || session.disposed) return;
    await session.opRunner?.applyOperation({ op: "mergeMesh", paths });
  };
  return (msg) => {
    // Save is routed through VS Code rather than straight to `saveMesh`,
    // because only VS Code can clear the dirty marker it set — a direct call
    // would write the file and leave the tab looking unsaved forever.
    if (msg.type === "menuSave") {
      // The latch marks this as a save the user asked for; see saveDocument.
      document.saveRequested = true;
      void vscode.workspace.save(document.uri);
    } else if (msg.type === "menuImport") {
      void importMeshes();
    } else {
      void runMenu(msg, exportCtx, context);
    }
  };
}

export function createEditorMessages(host: EditorMessageHost): EditorMessages {
  const { session, fsPath } = host;
  const post = (message: Record<string, unknown>): void => {
    if (!session.disposed) void host.webview.postMessage(message);
  };

  // Worker threads, newest request wins per kind (a timeline step re-probes); a
  // superseded, cancelled or disposed run never posts a reply.
  const analyses = createAnalysisDispatcher();
  // A newer streamline request supersedes the running one, whose partial result
  // the webview drops by sequence tag. An explicit cancel resolves the partial
  // result under the current tag, so the panel draws what completed.
  const streamlines = createStreamlineController();
  // Read-only scans: one model at a time, never a frame change or a rebase.
  const seriesScans = createSeriesScanController({ post, appliedCount: () => session.history.appliedCount() });

  const analyse = async (msg: MeshAnalysisMessage): Promise<void> => {
    if (msg.kind === "streamlines") {
      const sourcePath = msg.sourcePath ?? host.streamlineSource;
      return streamlines.run(sourcePath === undefined ? msg : { ...msg, sourcePath }, session.lastModel, post);
    }
    // The wasm is host-only, so the panels ask rather than compute (meshAnalysis.ts).
    const reply = analyses.handles(msg.kind) ? await analyses.run(msg, session.lastModel) : await runMeshAnalysis(msg, session.lastModel);
    if (reply) post(reply);
  };

  const pickMeshFile = async (requested: unknown): Promise<void> => {
    // `target` names the requesting sidebar form, and rides back on the reply so
    // a second form's Browse button cannot land its pick in the merge form's
    // field. Absent = mergeMesh, the original caller.
    const target = typeof requested === "string" ? requested : "mergeMesh";
    const spec = MESH_PICK_TARGETS[target] ?? MESH_PICK_TARGETS.mergeMesh;
    const paths = await pickMergeMeshFile(spec.multi, spec.title);
    if (paths) void host.webview.postMessage({ type: "mergeMeshPicked", target, paths });
  };

  const handle: EditorMessages["handle"] = (msg) => {
    const type = msg?.type;
    if (type === undefined) return false;
    if (MENU_TYPES.has(type)) {
      host.handleMenu(msg as unknown as MenuMessage);
      return true;
    }
    if (isViewTemplateMessage(type)) {
      // View templates are files beside the recipes, not mesh edits: no dirty marker, no history.
      host.viewTemplates.handle(msg as Parameters<ViewTemplateHost["handle"]>[0]);
      return true;
    }
    switch (type) {
      case "setTheme":
        if (THEMES.includes(msg.theme as string)) void host.context.globalState.update("sceneTheme", msg.theme);
        return true;
      case "viewLayersSave":
        // A sidecar write is not a mesh edit: no dirty marker, no history.
        host.viewSidecar.save(fsPath, msg as { layers?: unknown; outline?: unknown; view?: unknown; measures?: unknown });
        return true;
      case "pickMeshFile":
        void pickMeshFile(msg.target);
        return true;

      case "meshAnalysis":
        void analyse(msg as MeshAnalysisMessage);
        return true;
      case "probeCancel":
        analyses.cancel("probe");
        return true;
      case "meshAnalysisCancel":
        analyses.cancel(typeof msg.kind === "string" ? msg.kind : undefined);
        return true;
      case "streamlineCancel":
        streamlines.cancel();
        return true;
      case "flowSeries":
        void seriesScans.flow(msg, host.scanInput);
        return true;
      case "flowSeriesCancel":
        seriesScans.cancelFlow();
        return true;
      case "aleSeries":
        void seriesScans.ale(msg, host.scanInput);
        return true;
      case "aleSeriesCancel":
        seriesScans.cancelAle();
        return true;
      case "timeExtrudeSeries":
        void seriesScans.timeExtrude(msg, host.scanInput);
        return true;
      case "timeExtrudeSeriesCancel":
        seriesScans.cancelTimeExtrude();
        return true;
      case "shapeHistorySeries":
        void seriesScans.shapeHistory(msg, host.scanInput);
        return true;
      case "shapeHistorySeriesCancel":
        seriesScans.cancelShapeHistory();
        return true;
      case "modesSeries":
        void seriesScans.modes(msg, host.scanInput);
        return true;
      case "modesSeriesCancel":
        seriesScans.cancelModes();
        return true;

      case "applyOp":
        void session.opRunner?.applyOperation(msg);
        return true;
      case "applyBatch":
        void session.opRunner?.applyBatch(msg as { ops?: unknown[] });
        return true;
      case "opCancel":
        session.opRunner?.cancel();
        return true;
      case "opUndo":
        session.doUndo();
        return true;
      case "opRedo":
        session.doRedo();
        return true;
      case "opReapply":
        // Runs the ops a frame change passed over (see MmgRunOptions.skipAsyncOps).
        if (session.history.hasBase()) void host.reapply();
        return true;
      case "opClear":
        // Clear returns to the base. That is the file only when nothing was
        // saved; after a save the base is the pre-save file, so the save-point
        // comparison in markDirty keeps the tab marked.
        session.history.clear();
        session.markDirty();
        void host.rerenderFromHistory();
        return true;
      case "opRevertTo":
        // Reverts BOTH ways: a row below the cursor redoes up to that step, so
        // this can take a clean history from 0 back to N applied.
        session.history.revertTo(msg.index as number);
        session.markDirty();
        void host.rerenderFromHistory();
        return true;
      case "saveOps":
        void saveOps(session.history, fsPath);
        return true;
      case "loadOps":
        void (async () => {
          if (await loadOps(session.history, fsPath)) {
            await host.replayHistory();
            session.markDirty();
          }
        })();
        return true;
      case "saveQueue":
        void saveQueueOps(msg.ops as unknown[], fsPath);
        return true;
      case "loadQueue":
        void loadQueueOps((m) => void host.webview.postMessage(m), fsPath);
        return true;
    }
    // Linked previews are relayed by the hub (parser/previewLinkHub.ts). A
    // comparison's peer file is picked and parsed here (parser/comparePeer.ts);
    // its model lives in the webview.
    return session.handleLinkMessage(msg) || session.handleCompareMessage(msg);
  };

  return {
    handle,
    seriesScans,
    dispose() {
      // Otherwise the host keeps parsing hundreds of files for a webview that
      // no longer exists.
      seriesScans.dispose();
      streamlines.cancel();
      analyses.cancel();
    },
  };
}
