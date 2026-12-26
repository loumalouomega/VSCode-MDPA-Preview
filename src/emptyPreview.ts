/**
 * The standalone, file-less preview — the "Open Empty Preview" action in the
 * Kratos sidebar.
 *
 * It is a session shell, not just a launcher: it owns a `PreviewSession`
 * (former roadmap item 14) constructed before any file is known, over the same chrome
 * as the real previews. `File ▸ Open` picks a mesh and binds it **in place**
 * with `session.bindDocument` — the same session both custom-editor providers
 * construct in `resolveCustomEditor` — so the panel keeps its layout and view
 * state and no second tab opens. A cancelled dialog leaves the shell standing.
 *
 * File ownership stays explicit: the session records the bound path for recent
 * meshes, problem cases and the document chip, and the hot-exit, dirty-marker
 * and save hooks live on the session rather than being duplicated per
 * provider. The shared `RunManager` is injected, never owned. `WebviewPanel`
 * tabs have no VS Code dirty dot, so edits show in the document chip and in a
 * `•` title suffix that clears on save/revert, mimicking the custom-editor
 * latch; window reloads revive the panel through the registered serializer,
 * which re-binds the persisted file and replays its ops recipe.
 */

import * as vscode from "vscode";
import { t } from "./parser/i18n/runtime";
import * as path from "node:path";
import * as fs from "node:fs";

import { PreviewSession } from "./previewSession";
import { MeshPreviewDocument } from "./meshDocument";
import { previewWebviewOptions, renderPreviewHtml } from "./previewHtml";
import {
  ExportContext,
  MenuMessage,
  MESH_PICK_TARGETS,
  pickMergeMeshFile,
  runMenu,
  resolveOpenPath,
} from "./meshExport";
import { loadProblem, registerPendingOps, takePendingOps } from "./problemArchive";
import { FlowgraphController } from "./flowgraphController";
import { RunManager } from "./runManager";
import { RecentMeshStore } from "./recentMeshes";
import { parseMdpaFile } from "./parser/mdpaParser";
import { runLodInWorker } from "./analysisWorkerClient";
import {
  createEarlyPreviewRun,
  shouldStreamEarlyLod,
  PREVIEW_SAMPLE_MAX_CELLS,
  type EarlyPreviewRun,
  type PreviewLodRunner,
} from "./earlyPreviewHost";
import { runStreamedMdpaPreview } from "./mdpaPreviewHost";
import {
  parseMeshFile,
  probeInFileSteps,
  readMeshTimeSteps,
} from "./parser/meshFileParser";
import {
  TIMELINE_EXTENSIONS,
  contentWatchGlob,
  timelineKindFor,
  timelineWatchGlob,
} from "./parser/meshFormats";
import {
  findGroupForFile,
  fileFor,
  groupVtkFiles,
} from "./parser/vtkFileGroup";
import { mergeSubparts } from "./parser/seriesSubparts";
import { createSeriesScanController } from "./seriesScanHost";
import type { SeriesScanInput } from "./seriesScanHost";
import { serializeGroup } from "./seriesScanJob";
import {
  meshSourceBytes,
  shouldSummarize,
  summarizeMeshFile,
  SUMMARY_THRESHOLD_MB_DEFAULT,
  sanitizeFieldSelection,
} from "./parser/meshSummary";
import { MdpaModel } from "./parser/types";
import { createFieldStager } from "./parser/modelWire";
import { meshExtname } from "./parser/meshFormats";
import { MeshAnalysisMessage, runMeshAnalysis } from "./meshAnalysis";
import { createAnalysisDispatcher, createStreamlineController } from "./analysisDispatch";
import { createSupersedingRunner } from "./analysisSupersede";
import { replayWithProgress, saveOps, loadOps } from "./opHistory";
import { saveScreenshot } from "./mediaExport";
import { RecordingController } from "./recordingController";
import { createPlotController } from "./plotController";
import { saveMonitorFromViewer } from "./monitorSave";
import { MmgRunOptions } from "./parser/operations";
import {
  dirtyPanelTitle,
  sessionTitleFor,
} from "./parser/previewSessionCore";

export const VIEW_TYPE = "kratos.emptyPreview";

/** Persisted across window reloads so the serializer can re-bind the file. */
const EMPTY_SESSION_KEY = "emptyPreviewSession";

interface PersistedEmptySession {
  fsPath: string;
  ops: ReturnType<PreviewSession["history"]["appliedOps"]>;
}

export interface EmptyPreviewDeps {
  flowgraph: FlowgraphController;
  runs: RunManager;
  recents: RecentMeshStore;
}

/** At most one shell at a time — a second would just be another empty viewport. */
let current: vscode.WebviewPanel | undefined;
let currentSession: PreviewSession | undefined;

function persistSession(
  context: vscode.ExtensionContext,
  session: PreviewSession
): void {
  if (!session.fsPath) {
    void context.globalState.update(EMPTY_SESSION_KEY, undefined);
    return;
  }
  const persisted: PersistedEmptySession = {
    fsPath: session.fsPath,
    ops: session.history.appliedOps(),
  };
  void context.globalState.update(EMPTY_SESSION_KEY, persisted);
}

function readPersisted(context: vscode.ExtensionContext): PersistedEmptySession | undefined {
  const raw = context.globalState.get<PersistedEmptySession>(EMPTY_SESSION_KEY);
  if (!raw || typeof raw.fsPath !== "string" || !Array.isArray(raw.ops)) return undefined;
  return raw;
}

function syncTitle(panel: vscode.WebviewPanel, session: PreviewSession, dirty: boolean): void {
  const base = session.fileName ?? "Kratos Preview";
  panel.title = dirtyPanelTitle(base, dirty);
}

export function openEmptyPreview(
  context: vscode.ExtensionContext,
  deps: EmptyPreviewDeps
): void {
  if (current) {
    current.reveal();
    return;
  }
  const panel = vscode.window.createWebviewPanel(
    VIEW_TYPE,
    "Kratos Preview",
    vscode.ViewColumn.Active,
    {
      ...previewWebviewOptions(context.extensionUri),
      retainContextWhenHidden: true,
    }
  );
  current = panel;
  attachEmptyPanel(panel, context, deps);
  panel.onDidDispose(() => {
    if (current === panel) {
      current = undefined;
      currentSession = undefined;
    }
  });
}

/**
 * Revives the shell after a window reload (hot-exit). Re-binds the persisted
 * file, if it still exists, and replays its ops recipe on the first base —
 * the same consume-once discipline the custom editors use.
 */
export async function restoreEmptyPreview(
  panel: vscode.WebviewPanel,
  context: vscode.ExtensionContext,
  deps: EmptyPreviewDeps
): Promise<void> {
  current = panel;
  const bound = attachEmptyPanel(panel, context, deps);
  const persisted = readPersisted(context);
  if (persisted && fs.existsSync(persisted.fsPath)) {
    await bound.bindPickedFile(persisted.fsPath, "initial");
    if (persisted.ops.length > 0 && bound.session.history.hasBase()) {
      bound.session.history.load(persisted.ops);
      await bound.replayHistory();
      bound.session.markDirty();
      bound.syncTitleDirty();
      persistSession(context, bound.session);
    }
  }
  panel.onDidDispose(() => {
    if (current === panel) {
      current = undefined;
      currentSession = undefined;
    }
  });
}

interface AttachedEmpty {
  session: PreviewSession;
  bindPickedFile: (fsPath: string, reason?: "initial" | "reload") => Promise<void>;
  replayHistory: () => Thenable<void>;
  syncTitleDirty: () => void;
}

function attachEmptyPanel(
  panel: vscode.WebviewPanel,
  context: vscode.ExtensionContext,
  deps: EmptyPreviewDeps
): AttachedEmpty {
  panel.webview.html = renderPreviewHtml({
    webview: panel.webview,
    extensionUri: context.extensionUri,
    title: "Kratos Preview",
    theme: context.globalState.get<string>("sceneTheme", "auto"),
    startEmpty: true,
  });

  const session = new PreviewSession({
    context,
    flowgraph: deps.flowgraph,
    runs: deps.runs,
    recents: deps.recents,
    panel,
    onDirty: () => {
      syncTitleDirty();
      persistSession(context, session);
    },
    tabMarker: false,
  });
  currentSession = session;

  let titleDirty = false;
  const syncTitleDirty = (): void => {
    // The same save-point comparison as the chip: undoing back to the file
    // clears the shell's title dot too.
    titleDirty = session.docInfo ? !session.docInfo.isClean() : session.history.appliedCount() > 0;
    syncTitle(panel, session, titleDirty);
  };
  const markClean = (): void => {
    titleDirty = false;
    syncTitle(panel, session, false);
    persistSession(context, session);
  };

  // ---- Loading -----------------------------------------------------------
  let loadInProgress = false;
  let queuedReload = false;
  let fileWatchers: vscode.Disposable[] = [];
  let captureLocked = false;
  let captureSourceChanged = false;

  const isMdpa = (p: string): boolean => meshExtname(p) === ".mdpa";

  // Geometry-first delivery for large field volumes (`requestField` fetches rows).
  // Timeline frames stay whole: the recorder resolves a frame when it is on screen.
  const stager = createFieldStager();
  const previewLodRunner: PreviewLodRunner = (model, ratio, signal) => runLodInWorker(model, ratio, { signal });
  const earlyPreviewFor = (fileSize: number): EarlyPreviewRun | undefined => {
    if (captureLocked || !shouldStreamEarlyLod(fileSize)) return undefined;
    return createEarlyPreviewRun({
      post: (message) => {
        if (!session.disposed) void panel.webview.postMessage(message);
      },
      lodRunner: previewLodRunner,
    });
  };
  const partialParseOptions = (previewRun: EarlyPreviewRun | undefined) =>
    previewRun
      ? {
          partial: {
            maxCells: PREVIEW_SAMPLE_MAX_CELLS,
            onPartial: (model: MdpaModel, info: { bytesRead: number; totalBytes: number; cells: number }) => {
              previewRun.offer(model, { bytesRead: info.bytesRead, totalBytes: info.totalBytes, cells: info.cells });
            },
          },
        }
      : undefined;

  const postModelMessage = (model: MdpaModel, keepCamera: boolean): void => {
    const name = session.fileName ?? path.basename(session.fsPath ?? "mesh");
    if (session.currentGroup || session.inFileTimeValues) {
      panel.webview.postMessage({
        type: "vtkFrame",
        ...stager.wire(model, false),
        ...session.lastFrame,
        midNodes: [],
      });
    } else if (isMdpa(session.fsPath ?? "")) {
      panel.webview.postMessage({
        type: "model",
        ...stager.wire(model, true),
        fileName: name,
        keepCamera,
      });
    } else {
      panel.webview.postMessage({
        type: "vtkFrame",
        ...stager.wire(model, true),
        frameIndex: 0,
        stepLabel: "",
        totalFrames: 1,
        midNodes: [],
      });
      session.lastFrame = { frameIndex: 0, stepLabel: "", totalFrames: 1 };
    }
    panel.webview.postMessage({ type: "opState", ...session.history.state() });
  };

  const rerenderFromHistory = async (opts?: MmgRunOptions): Promise<void> => {
    if (session.disposed || !session.history.hasBase()) return;
    const cur = await session.history.current(opts);
    if (session.disposed) return;
    const corrected = session.refreshRuleParts(cur.model);
    session.lastModel = corrected;
    postModelMessage(corrected, true);
  };

  const replayHistory = (): Thenable<void> => replayWithProgress(rerenderFromHistory);

  const replayAndPost = (title: string): Thenable<void> =>
    replayWithProgress(async (runOpts) => {
      const r = await session.history.replayOntoBase(runOpts);
      if (session.disposed) return;
      const corrected = session.refreshRuleParts(r.model);
      session.lastModel = corrected;
      postModelMessage(corrected, true);
      if (r.noops > 0) {
        void vscode.window.showWarningMessage(
          t("{n} operation(s) no longer apply to the reloaded file; they are kept in the history, marked.", { n: r.noops })
        );
      }
    }, title);

  const adoptModel = async (
    model: MdpaModel,
    skipAsyncOps: boolean
  ): Promise<MdpaModel> => {
    if (!session.history.hasBase()) {
      session.history.setBase(model);
      return model;
    }
    session.history.rebase(model);
    if (session.history.appliedCount() === 0) return model;
    const r = await session.history.replayOntoBase({ skipAsyncOps });
    if (r.noops > 0) {
      void vscode.window.showWarningMessage(
        t("{n} operation(s) no longer apply here; they are kept in the history, marked.", { n: r.noops })
      );
    }
    return r.model;
  };

  const applyPendingRecipe = async (): Promise<void> => {
    if (!session.fsPath) return;
    const pending = takePendingOps(session.fsPath);
    if (pending && pending.length > 0) {
      session.history.load(pending);
      await replayHistory();
      session.markDirty();
      persistSession(context, session);
    }
  };

  // The meshio++ read behind the frame on its way: a newer frame request or a
  // closed panel aborts it (terminating the read worker). A superseded read
  // resolves `undefined`, so it neither posts a stale frame nor reports
  // "cancelled" as an error.
  const frameReads = createSupersedingRunner();
  /** Abort for MDPA/series discovery reads (loading-overlay Cancel). */
  let loadAbort: AbortController | undefined;
  /** Cancellable block-wise summary preview (the summary card's Stream button). */
  let summaryPreviewAbort: AbortController | undefined;
  let summaryPreviewGeneration = 0;
  const cancelSummaryPreview = (): void => {
    summaryPreviewGeneration++;
    summaryPreviewAbort?.abort();
    summaryPreviewAbort = undefined;
  };

  const postSeriesFrame = async (
    group: NonNullable<PreviewSession["currentGroup"]>,
    frameIndex: number,
    skipAsyncOps: boolean
  ): Promise<void> => {
    if (!session.fsPath || session.disposed) return;
    const dir = path.dirname(session.fsPath);
    const step = group.steps[frameIndex];
    const file = step === undefined ? undefined : fileFor(group, group.rootPrefix, session.currentRank, step);
    if (step === undefined || !file) {
      panel.webview.postMessage({ type: "vtkFrameError", message: "Requested step is unavailable." });
      return;
    }
    try {
      const framePath = path.join(dir, file);
      const parsed = isMdpa(session.fsPath)
        ? await parseMdpaFile(framePath, undefined, loadAbort?.signal)
        : await (async () => {
            const rootModel = await frameReads.run((signal) => parseMeshFile(framePath, undefined, { signal }));
            if (rootModel === undefined) return undefined;
            rootModel.subModelParts = await mergeSubparts(
              rootModel,
              group,
              dir,
              session.currentRank,
              step,
              group.rootPrefix
            );
            return rootModel;
          })();
      if (parsed === undefined) return;
      const adopted = await adoptModel(parsed, skipAsyncOps);
      if (session.disposed) return;
      session.lastModel = adopted;
      session.frameFile = framePath;
      session.lastFrame = { frameIndex, stepLabel: step, totalFrames: group.steps.length };
      panel.webview.postMessage({
        type: "vtkFrame",
        ...stager.wire(adopted, false),
        ...session.lastFrame,
        midNodes: [],
      });
      panel.webview.postMessage({ type: "opState", ...session.history.state() });
      session.ensurePt();
    } catch (err) {
      if (err instanceof Error && err.message === "cancelled") return;
      if (!session.disposed) {
        panel.webview.postMessage({
          type: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };

  const postInFileFrame = async (frameIndex: number, skipAsyncOps: boolean): Promise<void> => {
    if (!session.fsPath || session.disposed) return;
    const times = session.inFileTimeValues;
    if (!times) {
      panel.webview.postMessage({ type: "vtkFrameError", message: "Timeline is unavailable." });
      return;
    }
    const clamped = Math.min(Math.max(frameIndex, 0), times.length - 1);
    try {
      const model = await frameReads.run((signal) =>
        parseMeshFile(session.fsPath!, undefined, { timeStep: clamped, signal })
      );
      if (model === undefined) return;
      const adopted = await adoptModel(model, skipAsyncOps);
      if (session.disposed) return;
      session.lastModel = adopted;
      session.frameFile = session.fsPath;
      session.lastFrame = {
        frameIndex: clamped,
        stepLabel: String(times[clamped] ?? ""),
        stepLabelKind: "time",
        totalFrames: times.length,
      };
      panel.webview.postMessage({
        type: "vtkFrame",
        ...stager.wire(adopted, false),
        ...session.lastFrame,
        midNodes: [],
      });
      panel.webview.postMessage({ type: "opState", ...session.history.state() });
      session.ensurePt();
    } catch (err) {
      if (!session.disposed) {
        panel.webview.postMessage({
          type: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };

  const loadBound = async (reason: "initial" | "reload" = "initial"): Promise<void> => {
    const fsPath = session.fsPath;
    if (!fsPath || session.disposed) return;
    if (loadInProgress) {
      if (reason === "reload") queuedReload = true;
      return;
    }
    loadInProgress = true;
    cancelSummaryPreview();
    loadAbort = new AbortController();
    const loadSignal = loadAbort.signal;
    let previewRun: EarlyPreviewRun | undefined;
    try {
      const thresholdMb = vscode.workspace
        .getConfiguration("kratos")
        .get<number>("preview.summaryThresholdMb", SUMMARY_THRESHOLD_MB_DEFAULT);
      const fileSize = await meshSourceBytes(fsPath);
      if (shouldSummarize({ fileSize, thresholdMb, reason, userForcedFull: session.userForcedFull, summaryShown: session.summaryShown })) {
        const summary = await summarizeMeshFile(fsPath);
        session.summaryShown = true;
        if (!session.disposed) {
          panel.webview.postMessage({
            type: "meshSummary",
            fileName: session.fileName ?? path.basename(fsPath),
            summary,
          });
          session.ensurePt();
          const pending = takePendingOps(fsPath);
          if (pending && pending.length > 0) {
            registerPendingOps(fsPath, pending);
            void vscode.window.showWarningMessage(
              t("{n} edit operation(s) are waiting for this mesh. Choose “Open full mesh anyway” to re-apply them.", { n: pending.length })
            );
          }
        }
        return;
      }
      session.summaryShown = false;
      const fileName = path.basename(fsPath);

      if (isMdpa(fsPath)) {
        const siblings = await fs.promises.readdir(path.dirname(fsPath));
        const found = findGroupForFile(groupVtkFiles(siblings, [".mdpa"]), fileName);
        if (found && found.group.steps.length > 1 && fileFor(found.group, found.group.rootPrefix, found.rank, found.step) === fileName) {
          session.currentGroup = found.group;
          session.currentRank = found.rank;
          session.inFileTimeValues = undefined;
          panel.webview.postMessage({
            type: "vtkGroup",
            fileName,
            group: {
              modelPartName: found.group.modelPartName,
              steps: found.group.steps,
              subParts: [],
              ranks: found.group.ranks,
            },
          });
          const at = reason === "reload" ? Math.min(session.lastFrame.frameIndex, found.group.steps.length - 1) : found.group.steps.indexOf(found.step);
          await postSeriesFrame(found.group, Math.max(at, 0), reason !== "reload");
          return;
        }
        session.currentGroup = undefined;
        session.inFileTimeValues = undefined;
        session.frameFile = fsPath;
        if (!session.disposed) void panel.webview.postMessage({ type: "lodPreviewClear" });
        previewRun = earlyPreviewFor(fileSize);
        const parsed = await parseMdpaFile(fsPath, (phase, bytesRead, totalBytes) => {
          if (!session.disposed) panel.webview.postMessage({ type: "progress", phase, bytesRead, totalBytes });
        }, loadSignal, partialParseOptions(previewRun));
        previewRun?.finish();
        // Rule-defined parts (roadmap item 66) re-derive on every reload from
        // disk, before the history adopts its base.
        const model = session.refreshRuleParts(parsed);
        const hadBase = session.history.hasBase();
        if (hadBase) session.history.rebase(model);
        else session.history.setBase(model);
        if (session.history.appliedCount() > 0) {
          await replayAndPost("Re-applying operations…");
        } else if (!session.disposed) {
          session.lastModel = model;
          panel.webview.postMessage({
            type: "model",
            ...stager.wire(model, !hadBase),
            fileName,
            keepCamera: hadBase,
          });
          panel.webview.postMessage({ type: "opState", ...session.history.state() });
        }
        session.ensurePt();
        await applyPendingRecipe();
        return;
      }

      let kind = timelineKindFor(fileName);
      let probed: number[] = [];
      if (kind === "filename") {
        probed = await probeInFileSteps(fsPath, loadSignal);
        if (loadSignal.aborted) throw new Error("cancelled");
        if (probed.length > 1) kind = "in-file";
      }
      if (kind === "in-file") {
        const times = probed.length > 1 ? probed : await readMeshTimeSteps(fsPath, loadSignal);
        if (times.length > 1) {
          session.inFileTimeValues = times;
          session.currentGroup = undefined;
          panel.webview.postMessage({
            type: "vtkGroup",
            fileName,
            group: { modelPartName: fileName, steps: times.map(String), subParts: [], ranks: [0] },
          });
          await postInFileFrame(session.lastFrame.frameIndex, reason !== "reload");
          return;
        }
        session.inFileTimeValues = undefined;
      }
      if (kind === "filename") {
        const dir = path.dirname(fsPath);
        const allFiles = await fs.promises.readdir(dir);
        const found = findGroupForFile(groupVtkFiles(allFiles, TIMELINE_EXTENSIONS), fileName);
        if (found) {
          session.currentGroup = found.group;
          session.currentRank = found.rank;
          panel.webview.postMessage({
            type: "vtkGroup",
            fileName,
            group: {
              modelPartName: found.group.modelPartName,
              steps: found.group.steps,
              subParts: found.group.subParts,
              ranks: found.group.ranks,
            },
          });
          await postSeriesFrame(found.group, Math.max(found.group.steps.indexOf(found.step), 0), reason !== "reload");
          return;
        }
      }
      session.currentGroup = undefined;
      session.inFileTimeValues = undefined;
      session.frameFile = fsPath;
      const solo = await frameReads.run((signal) =>
        parseMeshFile(
          fsPath,
          (phase, bytesRead, totalBytes) => {
            if (!session.disposed) panel.webview.postMessage({ type: "progress", phase, bytesRead, totalBytes });
          },
          { signal, fields: session.selectedFields }
        )
      );
      if (solo === undefined) return;
      const adopted = await adoptModel(session.refreshRuleParts(solo), reason !== "reload");
      if (session.disposed) return;
      const corrected = session.refreshRuleParts(adopted);
      session.lastModel = corrected;
      session.lastFrame = { frameIndex: 0, stepLabel: "", totalFrames: 1 };
      panel.webview.postMessage({
        type: "vtkFrame",
        ...stager.wire(corrected, true),
        frameIndex: 0,
        stepLabel: "",
        totalFrames: 1,
        midNodes: [],
      });
      panel.webview.postMessage({ type: "opState", ...session.history.state() });
      session.ensurePt();
      await applyPendingRecipe();
    } catch (err) {
      previewRun?.cancel();
      if (loadSignal.aborted || (err instanceof Error && err.message === "cancelled")) {
        if (!session.disposed) {
          panel.webview.postMessage({ type: "error", message: "Loading cancelled." });
        }
      } else if (!session.disposed) {
        panel.webview.postMessage({
          type: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      previewRun?.cancel();
      loadInProgress = false;
      if (loadAbort?.signal === loadSignal) loadAbort = undefined;
      if (queuedReload && !session.disposed) {
        queuedReload = false;
        void loadBound("reload");
      }
    }
  };

  const exportCtx = (): ExportContext | undefined => {
    if (!session.lastModel || !session.fsPath) {
      void vscode.window.showWarningMessage(
        session.summaryShown
          ? t("Only a header summary is loaded for this file. Choose “Open full mesh anyway” first.")
          : t("The mesh is still loading; try again.")
      );
      return undefined;
    }
    let sourceText: string | undefined;
    if (isMdpa(session.fsPath)) {
      try {
        sourceText = fs.readFileSync(session.frameFile ?? session.fsPath, "utf8");
      } catch {
        /* fall back to a lossy write */
      }
    }
    return {
      model: session.lastModel,
      fsPath: session.frameFile ?? session.fsPath,
      sourceText,
      ops: session.history.appliedOps(),
      reportSink: (reports, show) => {
        if (!session.disposed) void panel.webview.postMessage({ type: "exportReport", reports, show });
      },
    };
  };

  const bindPickedFile = async (pickedFsPath: string, reason: "initial" | "reload" = "initial"): Promise<void> => {
    const doc = new MeshPreviewDocument(vscode.Uri.file(pickedFsPath));
    session.bindDocument(doc, {
      rerender: rerenderFromHistory,
      exportCtx,
      revert: async () => {
        await loadBound("reload");
      },
    });
    for (const w of fileWatchers) w.dispose();
    fileWatchers = [];
    const dir = path.dirname(pickedFsPath);
    const base = path.basename(pickedFsPath);
    const globs = new Set<string>();
    if (isMdpa(pickedFsPath)) {
      globs.add(base);
      globs.add("*.mdpa");
    } else {
      const watch = timelineWatchGlob(base);
      if (watch) globs.add(watch);
      const content = contentWatchGlob(base);
      if (content) globs.add(content);
    }
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const schedule = (): void => {
      if (captureLocked) {
        captureSourceChanged = true;
        panel.webview.postMessage({ type: "recordingSourceChanged" });
        return;
      }
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => void loadBound("reload"), 500);
    };
    for (const glob of globs) {
      const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(dir, glob));
      watcher.onDidChange(schedule);
      watcher.onDidCreate(schedule);
      watcher.onDidDelete(schedule);
      fileWatchers.push(watcher);
      session.track(watcher);
    }
    const saveSub = vscode.workspace.onDidSaveTextDocument((saved) => {
      if (saved.uri.fsPath === pickedFsPath) schedule();
    });
    fileWatchers.push(saveSub);
    session.track(saveSub);
    panel.title = session.fileName ?? "Kratos Preview";
    persistSession(context, session);
    await loadBound(reason);
    persistSession(context, session);
  };

  // ---- Analyses over the bound model --------------------------------------
  // Line probe: a worker thread, and the newest request wins (a timeline step
    // re-probes); a superseded, cancelled or disposed run never posts a reply.
    const analyses = createAnalysisDispatcher();
    const runWorkerAnalysis = async (msg: MeshAnalysisMessage): Promise<void> => {
      const reply = await analyses.run(msg, session.lastModel);
      if (reply && !session.disposed) void panel.webview.postMessage(reply);
    };
    const streamlines = createStreamlineController();
    const runStreamlineAnalysis = (msg: MeshAnalysisMessage): Promise<void> =>
      streamlines.run(msg, session.lastModel, (reply) => {
        if (!session.disposed) void panel.webview.postMessage(reply);
      });

  // The scans run in a worker (seriesScanHost.ts); this only snapshots the
  // source synchronously, since the watcher reassigns currentGroup.
  const seriesScans = createSeriesScanController({
    post: (m) => { if (!session.disposed) void panel.webview.postMessage(m); },
    appliedCount: () => session.history.appliedCount(),
  });
  const scanInput = (): SeriesScanInput | undefined => {
    const fsPath = session.fsPath;
    if (!fsPath) return undefined;
    if (session.currentGroup) {
      return {
        source: {
          kind: "group",
          group: serializeGroup(session.currentGroup),
          dir: path.dirname(fsPath),
          rank: session.currentRank,
          mdpa: isMdpa(fsPath),
        },
      };
    }
    if (session.inFileTimeValues) return { source: { kind: "inFile", fsPath, times: session.inFileTimeValues } };
    return undefined;
  };
  const runFieldSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.field(msg, scanInput);
  const runFlowSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.flow(msg, scanInput);
const runAleSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.ale(msg, scanInput);
const runTimeExtrudeSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.timeExtrude(msg, scanInput);
const runShapeHistorySeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.shapeHistory(msg, scanInput);
const runModesSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.modes(msg, scanInput);

  const recording = new RecordingController(context.globalStorageUri.fsPath, "", (message) => panel.webview.postMessage(message));
  let plots: ReturnType<typeof createPlotController> | undefined;

  const msgSub = panel.webview.onDidReceiveMessage(async (msg: { type?: string } & Record<string, unknown>) => {
    if (msg?.type === "setTheme") {
      const valid = ["auto", "dark", "light", "scientific"];
      if (valid.includes(String(msg.theme))) {
        await context.globalState.update("sceneTheme", String(msg.theme));
      }
      return;
    }
    if (msg?.type === "requestField") {
      const reply = session.disposed ? undefined : stager.answer(msg.stageId, msg.key);
      if (reply) void panel.webview.postMessage(reply);
      return;
    }
    if (msg?.type === "ready") {
      session.docInfo?.sync(true);
      session.postEngineStatus();
      if (session.isBound) void loadBound("initial");
      return;
    }
    if (msg?.type === "menuOpen") {
      if (typeof msg.file === "string" && msg.file) {
        const file = resolveOpenPath(msg.file, vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd());
        if (file) await bindPickedFile(file, "initial");
        return;
      }
      const picked = await pickMergeMeshFile(false, "Open Mesh File");
      if (!picked || picked.length === 0) return;
      await bindPickedFile(picked[0], "initial");
      return;
    }
    if (msg?.type === "menuLoadProblem") {
      const opened = await loadProblem({ open: false, file: typeof msg.file === "string" ? msg.file : undefined, into: typeof msg.into === "string" ? msg.into : undefined });
      if (!opened) return;
      await bindPickedFile(opened.fsPath, "initial");
      return;
    }
    if (!session.isBound) {
      if (msg?.type === "meshSummaryOpenFull") {
        cancelSummaryPreview();
        session.userForcedFull = true;
        session.selectedFields = sanitizeFieldSelection(msg.fields);
        await loadBound("initial");
        return;
      }
      void vscode.window.showInformationMessage(t("Open a mesh first — use File ▸ Open… in this window."));
      return;
    }
    if (msg?.type === "meshSummaryPreview") {
      if (!session.summaryShown || !session.fsPath || !isMdpa(session.fsPath)) return;
      cancelSummaryPreview();
      const generation = summaryPreviewGeneration;
      const abort = new AbortController();
      summaryPreviewAbort = abort;
      const signal = abort.signal;
      const post = (message: Record<string, unknown>): void => {
        if (!session.disposed && generation === summaryPreviewGeneration) void panel.webview.postMessage(message);
      };
      void runStreamedMdpaPreview({
        fsPath: session.fsPath,
        fileName: session.fileName ?? path.basename(session.fsPath),
        signal,
        post,
        lodRunner: previewLodRunner,
        onProgress: (bytesRead, totalBytes) => post({ type: "progress", phase: "read", bytesRead, totalBytes }),
      }).finally(() => {
        if (summaryPreviewAbort === abort) summaryPreviewAbort = undefined;
      });
    } else if (msg?.type === "meshSummaryOpenFull") {
      cancelSummaryPreview();
      session.userForcedFull = true;
      session.selectedFields = sanitizeFieldSelection(msg.fields);
      await loadBound("initial");
    } else if (msg?.type === "vtkRequestFrame") {
      const fi = typeof msg.frameIndex === "number" ? msg.frameIndex : 0;
      frameReads.cancel(); // the previous frame's read is stale now
      if (session.currentGroup) await postSeriesFrame(session.currentGroup, fi, true);
      else if (session.inFileTimeValues) await postInFileFrame(fi, true);
      else panel.webview.postMessage({ type: "vtkFrameError", requestId: msg.requestId, message: "Timeline is unavailable." });
    } else if (msg?.type === "vtkCancelFrame") {
      frameReads.cancel();
      loadAbort?.abort();
      const hadSummaryPreview = summaryPreviewAbort !== undefined;
      cancelSummaryPreview();
      if (hadSummaryPreview && !session.disposed) {
        void panel.webview.postMessage({ type: "lodPreviewCancel" });
      }
    } else if (msg?.type === "menuReload") {
      await loadBound("reload");
    } else if (msg?.type === "menuSave") {
      const wrote = await session.document?.hooks?.save();
      if (wrote) {
        markClean();
        persistSession(context, session);
      }
    } else if (
      msg?.type === "menuOpen" ||
      msg?.type === "menuImport" ||
      msg?.type === "menuSaveAs" ||
      msg?.type === "menuExport" ||
      msg?.type === "menuExportPart" ||
      msg?.type === "menuExportSkin" ||
      msg?.type === "menuExportDerived" ||
      msg?.type === "menuExportSelection" ||
      msg?.type === "menuExportPartitions" ||
      msg?.type === "menuSplitMesh" ||
      msg?.type === "menuExportSimplified" ||
      msg?.type === "menuExportTessellated" ||
      msg?.type === "menuExportGrid" ||
      msg?.type === "menuExportOctree" ||
      msg?.type === "menuExportKernelOp" ||
      msg?.type === "menuExportCadSurface" ||
      msg?.type === "menuGenerateMesh" ||
      msg?.type === "menuExportTable" ||
      msg?.type === "menuExportSeries" ||
      msg?.type === "menuExportAnalysis" ||
      msg?.type === "menuSaveProblem" ||
      msg?.type === "menuLoadProblem"
    ) {
      if (msg.type === "menuOpen") {
        const picked = await pickMergeMeshFile(false, "Open Mesh File");
        if (picked && picked.length > 0) await bindPickedFile(picked[0], "initial");
        return;
      }
      if (msg.type === "menuLoadProblem") {
        const opened = await loadProblem({ open: false });
        if (opened) await bindPickedFile(opened.fsPath, "initial");
        return;
      }
      if (msg.type === "menuImport") {
        const paths = await pickMergeMeshFile(true, "Import Mesh Files");
        if (paths && session.opRunner) await session.opRunner.applyOperation({ op: "mergeMesh", paths });
        persistSession(context, session);
        return;
      }
      await runMenu(msg as MenuMessage, exportCtx, context);
      persistSession(context, session);
    } else if (msg?.type === "screenshot") {
      await saveScreenshot(String(msg.data ?? ""), session.frameFile ?? session.fsPath ?? "mesh");
    } else if (msg?.type === "recordCaptureLock") {
      captureLocked = Boolean(msg.active);
      if (!captureLocked && captureSourceChanged) {
        captureSourceChanged = false;
        await loadBound("reload");
      }
    } else if (msg?.type === "recording") {
      recording.receive(msg as unknown as Parameters<RecordingController["receive"]>[0]);
    } else if (msg?.type === "plotOpen") {
      plots ??= createPlotController(context, panel.webview, undefined, () => ({
        path: session.fsPath ?? "",
        model: session.lastModel,
        frameIndex: session.lastFrame.frameIndex,
        hasTimeline: (session.currentGroup?.steps.length ?? session.inFileTimeValues?.length ?? 1) > 1,
        timelineId: JSON.stringify([session.currentGroup?.steps, session.currentRank]),
        stepLabel: session.lastFrame.stepLabel,
        stepLabelKind: (session.lastFrame as { stepLabelKind?: "time" | "step" }).stepLabelKind,
        timeUnit: session.lastModel?.source?.units?.time,
        pick: (origin) => {
          if (!session.disposed) void panel.webview.postMessage({ type: "plotPick", origin });
        },
      }));
      plots.sendContext();
      void panel.webview.postMessage({ type: "plotReveal", preset: msg.preset });
    } else if (plots?.receive(msg)) {
      // Read-only plot requests belong to this panel.
    } else if (msg?.type === "ptState") {
      session.ptController?.onState(msg.state as Parameters<NonNullable<PreviewSession["ptController"]>["onState"]>[0]);
    } else if (msg?.type === "ptPreflightRequest") {
      session.ptController?.requestPreflight();
    } else if (msg?.type === "ptGenerate" || msg?.type === "ptRun" || msg?.type === "ptOpenResults") {
      session.ptController?.dispatch(msg.type === "ptGenerate" ? "generate" : msg.type === "ptRun" ? "run" : "openResults");
    } else if (msg?.type === "ptStop") {
      session.ptController?.dispatch("stop");
    } else if (msg?.type === "ptPresetSave") {
      await session.ptController?.savePreset(msg as { lawId: string; name: string; values: Record<string, number> });
    } else if (msg?.type === "ptPresetImport") {
      await session.ptController?.importPresets();
    } else if (msg?.type === "ptRestartPick") {
      await session.ptController?.pickRestartRun();
    } else if (msg?.type === "ptTableImport") {
      await session.ptController?.importTableCsv(String(msg.key ?? ""));
    } else if (msg?.type === "ptPresetExport") {
      await session.ptController?.exportPreset(String(msg.preset ?? ""));
    } else if (msg?.type === "ptPreviewTables") {
      session.ptController?.previewMaterialTables();
    } else if (msg?.type === "flowgraphStart") {
      await session.startFlowgraph();
    } else if (msg?.type === "flowgraphStop") {
      session.stopFlowgraph();
    } else if (msg?.type === "flowgraphExport") {
      await session.ptController?.applyExternalProjectParameters(String(msg.json ?? ""), {
        mainKratos: typeof msg.mainKratos === "string" ? msg.mainKratos : undefined,
        materials: Array.isArray(msg.materials) ? msg.materials : undefined,
      });
    } else if (msg?.type === "flowgraphPreflight") {
      session.ptController?.applyFlowgraphPreflight(msg.report as Parameters<NonNullable<typeof session.ptController>["applyFlowgraphPreflight"]>[0]);
    } else if (msg?.type === "flowgraphNotice") {
      session.ptController?.showFlowgraphNotice(String(msg.message ?? ""));
    } else if (msg?.type === "pickMeshFile") {
      const target = typeof msg.target === "string" ? msg.target : "mergeMesh";
      const spec = MESH_PICK_TARGETS[target] ?? MESH_PICK_TARGETS.mergeMesh;
      const picked = await pickMergeMeshFile(spec.multi, spec.title);
      if (picked) void panel.webview.postMessage({ type: "mergeMeshPicked", target, paths: picked });
    } else if (msg?.type === "applyOp") {
      await session.opRunner?.applyOperation(msg as Record<string, unknown>);
      syncTitleDirty();
      persistSession(context, session);
    } else if (msg?.type === "applyBatch") {
      await session.opRunner?.applyBatch(msg as { ops?: unknown[] });
      syncTitleDirty();
      persistSession(context, session);
    } else if (msg?.type === "opCancel") {
      session.opRunner?.cancel();
    } else if (msg?.type === "meshAnalysis") {
      if (msg?.kind === "streamlines") await runStreamlineAnalysis(msg as MeshAnalysisMessage);
      else if (analyses.handles(msg?.kind as string | undefined)) await runWorkerAnalysis(msg as MeshAnalysisMessage);
      else {
        const reply = await runMeshAnalysis(msg as MeshAnalysisMessage, session.lastModel);
        if (!session.disposed) void panel.webview.postMessage(reply);
      }
    } else if (msg?.type === "probeCancel") {
      analyses.cancel("probe");
      } else if (msg?.type === "meshAnalysisCancel") {
        analyses.cancel(typeof msg.kind === "string" ? msg.kind : undefined);
    } else if (msg?.type === "streamlineCancel") {
      streamlines.cancel();
    } else if (msg?.type === "saveMonitor") {
      if (session.fsPath) void saveMonitorFromViewer(session.fsPath, msg as Record<string, unknown>);
    } else if (msg?.type === "fieldSeries") {
      await runFieldSeries(msg as Record<string, unknown>);
    } else if (msg?.type === "fieldSeriesCancel") {
      seriesScans.cancelField();
    } else if (msg?.type === "flowSeries") {
      await runFlowSeries(msg as Record<string, unknown>);
    } else if (msg?.type === "aleSeries") {
      void runAleSeries(msg as Record<string, unknown>);
    } else if (msg?.type === "aleSeriesCancel") {
      seriesScans.cancelAle();
    } else if (msg?.type === "timeExtrudeSeries") {
      void runTimeExtrudeSeries(msg as Record<string, unknown>);
    } else if (msg?.type === "timeExtrudeSeriesCancel") {
      seriesScans.cancelTimeExtrude();
    } else if (msg?.type === "shapeHistorySeries") {
      void runShapeHistorySeries(msg as Record<string, unknown>);
    } else if (msg?.type === "shapeHistorySeriesCancel") {
      seriesScans.cancelShapeHistory();
    } else if (msg?.type === "modesSeries") {
      void runModesSeries(msg as Record<string, unknown>);
    } else if (msg?.type === "modesSeriesCancel") {
      seriesScans.cancelModes();
    } else if (session.handleLinkMessage(msg as Record<string, unknown>)) {
      // Linked previews: relayed by the hub (parser/previewLinkHub.ts).
    } else if (session.handleWindTunnelMessage(msg as Record<string, unknown>)) {
      // Virtual wind tunnel wizard (windTunnelHost.ts)
    } else if (session.handleOptimizationMessage(msg as Record<string, unknown>)) {
      // handled by the session (Optimization progress panel)
    } else if (session.handleCompareMessage(msg as Record<string, unknown>)) {
      // In-preview comparison: the peer file is picked and parsed here
      // (pure core in parser/comparePeer.ts); the model lives in the webview.
    } else if (msg?.type === "flowSeriesCancel") {
      seriesScans.cancelFlow();
    } else if (msg?.type === "opUndo") {
      session.doUndo();
      persistSession(context, session);
    } else if (msg?.type === "opRedo") {
      session.doRedo();
      persistSession(context, session);
    } else if (msg?.type === "opReapply") {
      if (session.history.hasBase()) await replayAndPost("Re-applying operations…");
    } else if (msg?.type === "opClear") {
      session.history.clear();
      session.markDirty();
      await rerenderFromHistory();
      persistSession(context, session);
    } else if (msg?.type === "opRevertTo") {
      session.history.revertTo(Number(msg.index));
      session.markDirty();
      await rerenderFromHistory();
      persistSession(context, session);
    } else if (msg?.type === "saveOps") {
      if (session.fsPath) await saveOps(session.history, session.fsPath);
    } else if (msg?.type === "loadOps") {
      if (session.fsPath && (await loadOps(session.history, session.fsPath))) {
        await replayHistory();
        session.markDirty();
        persistSession(context, session);
      }
    }
  });
  session.track(msgSub);
  session.track({ dispose: () => recording.dispose() });
  session.track({ dispose: () => plots?.dispose() });
  session.track({ dispose: () => stager.clear() });
  panel.onDidDispose(() => {
    persistSession(context, session);
    for (const w of fileWatchers) w.dispose();
    streamlines.cancel();
    analyses.cancel();
    seriesScans.dispose();
    frameReads.cancel();
    loadAbort?.abort();
    cancelSummaryPreview();
    session.dispose();
  });

  return { session, bindPickedFile, replayHistory, syncTitleDirty };
}
