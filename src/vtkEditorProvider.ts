import { preparedLoadSteps } from "./problemtype/preparation";
import { SequenceResampler, ResampleOptions } from "./parser/resampleSequence";
import { t } from "./parser/i18n/runtime";
import { sequenceSource, exportResampled, ResampleSourceOptions } from "./parser/resampleFiles";
import { mergeSubparts } from "./parser/seriesSubparts";
import { MeshAnalysisMessage, runMeshAnalysis } from "./meshAnalysis";
import { createAnalysisDispatcher, createStreamlineController } from "./analysisDispatch";
import { createSupersedingRunner } from "./analysisSupersede";
import { createPlotController } from "./plotController";
import { plotPreviews } from "./plotPreviewNavigation";
import { navigatePlotPreview, type PlotRunTarget } from "./parser/plot/navigation";
import { runPlotWorker } from "./plotWorkerClient";
import * as vscode from "vscode";
import { saveScreenshot } from "./mediaExport";
import { RecordingController } from "./recordingController";
import * as path from "node:path";
import * as fs from "node:fs";
import { parseMeshFile, probeInFileSteps, readMeshTimeSteps, statMeshSource } from "./parser/meshFileParser";
import { FrameCache, frameKey } from "./parser/frameCache";
import {
  contentWatchGlob,
  TIMELINE_EXTENSIONS,
  timelineKindFor,
  timelineWatchGlob,
} from "./parser/meshFormats";
import {
  meshSourceBytes,
  shouldSummarize,
  summarizeMeshFile,
  SUMMARY_THRESHOLD_MB_DEFAULT,
  sanitizeFieldSelection,
} from "./parser/meshSummary";
import { groupVtkFiles, fileFor, findGroupForFile, VtkFileGroup } from "./parser/vtkFileGroup";
import { MdpaModel } from "./parser/types";
import { expandCompactReport, type ProvenanceMode } from "./parser/exportReport";
import { toWireModel, createFieldStager } from "./parser/modelWire";
import { renderPreviewHtml } from "./previewHtml";
import {
  ExportContext,
  announceReports,
  MenuMessage,
  runMenu,
  saveMesh,
  saveMeshToPath,
  pickMergeMeshFile,
  MESH_PICK_TARGETS,
} from "./meshExport";
import {
  MeshPreviewDocument,
  backupOps,
  restoreOpsFromBackup,
  saveDocument,
} from "./meshDocument";
import { OperationHistory, replayWithProgress, saveOps, loadOps, saveQueueOps, loadQueueOps } from "./opHistory";
import { DocumentInfoReporter, EngineStatusMessage } from "./documentInfo";
import { engineState, onEngineChange } from "./engineActivity";
import { MmgRunOptions, OP_LABELS } from "./parser/operations";
import { createOpRunner } from "./opApply";
import { PtController, PtAction } from "./ptController";
import { saveMonitorFromViewer } from "./monitorSave";
import { CaseState } from "./problemtype/types";
import { FlowgraphController } from "./flowgraphController";
import { RunManager } from "./runManager";
import { stepsFromGroup } from "./parser/fieldSeriesScan";
import { createSeriesScanController } from "./seriesScanHost";
import type { SeriesScanInput } from "./seriesScanHost";
import { serializeGroup } from "./seriesScanJob";
import { takePendingOps } from "./problemArchive";
import { RecentMeshStore } from "./recentMeshes";
import { PreviewSession } from "./previewSession";
import { ViewSidecarHost } from "./viewSidecarHost";
import { ViewTemplateHost, isViewTemplateMessage } from "./viewTemplateHost";

// ---- Document ----------------------------------------------------------------

class VtkDocument extends MeshPreviewDocument {}

// ---- Provider ----------------------------------------------------------------

export class VtkEditorProvider implements vscode.CustomEditorProvider<VtkDocument> {
  public static readonly viewType = "kratos.vtkPreview";

  /**
   * Marks the tab dirty. A `CustomDocumentContentChangeEvent`, never a
   * `CustomDocumentEditEvent` — see the matching note in `mdpaEditorProvider.ts`
   * for why VS Code does not get ownership of the undo stack. That note also
   * describes how `PreviewSession.markDirty` reconciles the latch back to the
   * save point without dropping the redo tail.
   *
   * Note what is NOT a fire site here: `adoptFrame` rebases and replays on
   * every timeline step, and scrubbing a solver's output is not an edit. That
   * is what makes marking a result file dirty acceptable at all.
   */
  private readonly _onDidChangeCustomDocument = new vscode.EventEmitter<
    vscode.CustomDocumentContentChangeEvent<VtkDocument>
  >();
  public readonly onDidChangeCustomDocument = this._onDidChangeCustomDocument.event;

  private activePanel: vscode.WebviewPanel | undefined;
  /** Document bound to the active panel, so Save can target its uri. */
  private activeDocument: VtkDocument | undefined;
  /**
   * Open panels by file path, so "open the latest results" can reveal and jump
   * an existing preview instead of stacking a new tab per step.
   */
  private readonly panelsByPath = new Map<
    string,
    { reveal(): void; goToLatest(): Promise<void> }
  >();

  /** Paths of the previews currently open — used to find one already showing a
   *  results series so it can be revealed rather than duplicated. */
  public openPanelPaths(): string[] {
    return [...this.panelsByPath.keys()];
  }

  /** Reveals an open preview and moves it to the last step. */
  public revealLatestFrame(fsPath: string): boolean {
    const panel = this.panelsByPath.get(fsPath);
    if (!panel) return false;
    panel.reveal();
    void panel.goToLatest();
    return true;
  }
  /** File-menu handler bound to the active panel (Command-Palette parity). */
  private activeMenuHandler: ((msg: MenuMessage) => void) | undefined;
  /** Reload handler bound to the active panel (Command-Palette parity). */
  private activeReloadHandler: (() => void) | undefined;
  /** Problemtype controller bound to the active panel (Command-Palette parity). */
  private activePtController: PtController | undefined;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly flowgraph: FlowgraphController,
    private readonly runs: RunManager,
    private readonly recents: RecentMeshStore
  ) {
    context.subscriptions.push(this._onDidChangeCustomDocument);
  }

  /** True while this provider owns the active preview tab. */
  public hasActivePanel(): boolean {
    return this.activePanel !== undefined;
  }

  /** Posts to the active preview; false when this provider has none. */
  public postToActive(message: unknown): boolean {
    if (!this.activePanel) return false;
    void this.activePanel.webview.postMessage(message);
    return true;
  }

  /** Re-reads the file from disk on the active preview; false if none active. */
  public dispatchReload(): boolean {
    if (!this.activeReloadHandler) return false;
    this.activeReloadHandler();
    return true;
  }

  /** Runs a File-menu action on the active mesh preview; false if none active. */
  public dispatchMenu(msg: MenuMessage): boolean {
    if (!this.activeMenuHandler) return false;
    this.activeMenuHandler(msg);
    return true;
  }

  /** Runs a case action (generate/run/open results) on the active preview. */
  public dispatchCase(action: PtAction): boolean {
    if (!this.activePtController) return false;
    this.activePtController.dispatch(action);
    return true;
  }

  /**
   * Saves the active preview through VS Code, so the dirty marker clears.
   * `workspace.save(uri)` names the editor, so it works when the request came
   * from the webview's own File menu and focus is nowhere near the tab.
   */
  public dispatchSave(): boolean {
    if (!this.activeDocument) return false;
    // The latch marks this as a save the user asked for; see saveDocument.
    this.activeDocument.saveRequested = true;
    void vscode.workspace.save(this.activeDocument.uri);
    return true;
  }

  /**
   * The file the active preview is showing, for commands that work on the
   * FILES rather than the parsed model — packing a series into one file is the
   * only one, since every other export path already has an ExportContext.
   */
  public activeFsPath(): string | undefined {
    return this.activeDocument?.uri.fsPath;
  }

  /** Undo/redo on the active preview (the Ctrl+Z / Ctrl+Shift+Z commands). */
  public dispatchHistory(action: "undo" | "redo"): boolean {
    const hooks = this.activeDocument?.hooks;
    if (!hooks) return false;
    if (action === "undo") hooks.undo();
    else hooks.redo();
    return true;
  }

  public async openCustomDocument(
    uri: vscode.Uri,
    openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken
  ): Promise<VtkDocument> {
    // A hot-exit backup is an operation recipe waiting for the first base model
    // this panel parses; `applyPendingOps` consumes it there.
    return new VtkDocument(uri, await restoreOpsFromBackup(openContext.backupId));
  }

  public async saveCustomDocument(
    document: VtkDocument,
    _cancellation: vscode.CancellationToken
  ): Promise<void> {
    await saveDocument(document);
  }

  public async saveCustomDocumentAs(
    document: VtkDocument,
    destination: vscode.Uri,
    _cancellation: vscode.CancellationToken
  ): Promise<void> {
    await saveDocument(document, destination);
  }

  public async revertCustomDocument(
    document: VtkDocument,
    _cancellation: vscode.CancellationToken
  ): Promise<void> {
    await document.hooks?.revert();
  }

  public backupCustomDocument(
    document: VtkDocument,
    context: vscode.CustomDocumentBackupContext,
    _cancellation: vscode.CancellationToken
  ): Thenable<vscode.CustomDocumentBackup> {
    return backupOps(document, context);
  }

  public resolveCustomEditor(
    document: VtkDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): void {
    const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, "media");
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [mediaRoot],
    };
    const savedTheme = this.context.globalState.get<string>("sceneTheme", "auto");
    webviewPanel.webview.html = this.getHtml(webviewPanel.webview, savedTheme);

    this.activePanel = webviewPanel;

    const fsPath = document.uri.fsPath;
    const dir = path.dirname(fsPath);
    const fileName = path.basename(fsPath);

    // One session per panel (former roadmap item 14): it owns the history, the loaded
    // model, the summary flags, the timeline state, the document chip, the
    // problemtype controller, the op runner, the engine relay and the Flowgraph
    // lifecycle. The empty shell constructs the same session before any file is
    // known and binds late, keeping its panel instead of opening a second tab.
    const session = new PreviewSession({
      context: this.context,
      flowgraph: this.flowgraph,
      runs: this.runs,
      recents: this.recents,
      panel: webviewPanel,
      onDirty: (doc) => {
        this._onDidChangeCustomDocument.fire({ document: doc });
      },
      tabMarker: true,
    });

    let loadInProgress = false;
    /** A discover() arrived while one was running; re-run once it finishes. */
    let rediscoverQueued = false;
    let reloadQueued = false;
    let resampler: SequenceResampler | undefined;
    // Catalog + saved case are model-independent; send them once, after the
    // first frame lands (mirrors the MDPA provider's post-parse refresh).
    // The view-layers sidecar rides the same once-per-file gate: it is
    // view-only, so it never touches history, lastModel or the dirty marker.
    const maybeInitPt = (): void => {
      session.ensurePt();
      ensureViewLayers();
    };
    /** View-layers sidecar, posted once per bound file (keyed, so a rebind to a
     * different file re-posts instead of clobbering edits with a stale list). */
    let viewLayersPostedFor: string | undefined;
    const viewSidecar = new ViewSidecarHost(webviewPanel.webview);
    const viewTemplates = new ViewTemplateHost(webviewPanel.webview);
    const ensureViewLayers = (): void => {
      if (viewLayersPostedFor === fsPath || session.disposed) return;
      viewLayersPostedFor = fsPath;
      viewSidecar.post(fsPath);
    };


    // Large field volumes go geometry-first on initial loads and edit re-renders
    // (`requestField` fetches rows); a newer post supersedes the stage.
    const stager = createFieldStager();

    // Re-render the current frame from the history state (camera preserved).
    const rerenderFromHistory = async (opts?: MmgRunOptions): Promise<void> => {
      if (session.disposed || !session.history.hasBase()) return;
      const cur = await session.history.current(opts);
      if (session.disposed) return;
      const corrected = session.refreshRuleParts(cur.model);
      session.lastModel = corrected;
      webviewPanel.webview.postMessage({
        type: "vtkFrame",
        ...stager.wire(corrected, true),
        frameIndex: session.lastFrame.frameIndex,
        stepLabel: session.lastFrame.stepLabel,
        stepLabelKind: session.lastFrame.stepLabelKind,
        totalFrames: session.lastFrame.totalFrames,
        midNodes: cur.highlightNodes ?? [],
      });
      webviewPanel.webview.postMessage({ type: "opState", ...session.history.state() });
    };


    // Full-history replay behind a cancellable notification (loaded recipes and
    // Load-problem pending ops replay from scratch and may re-run MMG).
    const replayHistory = (): Thenable<void> => replayWithProgress(rerenderFromHistory);

    /**
     * Adopts a freshly parsed frame as the new base, keeping the edit stack.
     *
     * Stepping the timeline used to call `setBase`, which silently discarded
     * every edit — so a single arrow-key press threw the user's work away. The
     * stack now survives and is re-applied, but the ASYNC ops are skipped: a
     * remesh re-running on every frame would make the timeline unusable. They
     * stay in the history marked, and the Edit section's Re-apply runs them.
     *
     * "The stack" includes the REDO TAIL — the ops past the cursor. A frame
     * change is not a user edit, so it must not truncate the history the way
     * applying a new op deliberately does.
     */
    const adoptFrame = async (
      model: MdpaModel,
      skipAsyncOps: boolean
    ): Promise<{ model: MdpaModel; highlightNodes?: number[] }> => {
      // A genuinely new document — this panel has never adopted a base — is the
      // only thing `setBase` is for: it resets `ops` as well as the cursor.
      // Branching on the CURSOR instead, as this did, meant a single timeline
      // arrow-key press destroyed a redo tail the sidebar was still offering.
      if (!session.history.hasBase()) {
        session.history.setBase(model);
        return { model };
      }
      session.history.rebase(model);
      // Nothing applied: the tail is kept, but there is nothing to run — and
      // returning here is also what keeps a zero-op replay out of the
      // cancellable notification below.
      if (session.history.appliedCount() === 0) return { model };
      let out: { model: MdpaModel; highlightNodes?: number[] } = { model };
      const run = async (opts?: MmgRunOptions): Promise<void> => {
        const r = await session.history.replayOntoBase({ ...opts, skipAsyncOps });
        out = { model: r.model, highlightNodes: r.highlightNodes };
        if (r.noops > 0) {
          vscode.window.showWarningMessage(
            t("{n} operation(s) no longer apply to this frame; they are kept in the history, marked.", { n: r.noops })
          );
        }
      };
      // Skipping the async ops means only cheap, synchronous ones can run, so a
      // progress notification would just flash on every arrow-key press. The
      // full replay (an explicit Reload) keeps its cancellable notification.
      if (skipAsyncOps) await run();
      else await replayWithProgress(run, "Re-applying operations…");
      return out;
    };

    /** Re-runs the whole stack on the CURRENT frame, async ops included. */
    const reapplyAll = (): Thenable<void> =>
      replayWithProgress(async (opts) => {
        const r = await session.history.replayOntoBase(opts);
        if (session.disposed) return;
        const corrected = session.refreshRuleParts(r.model);
        session.lastModel = corrected;
        webviewPanel.webview.postMessage({
          type: "vtkFrame",
          ...stager.wire(corrected, true),
          frameIndex: session.lastFrame.frameIndex,
          stepLabel: session.lastFrame.stepLabel,
        stepLabelKind: session.lastFrame.stepLabelKind,
          totalFrames: session.lastFrame.totalFrames,
          midNodes: r.highlightNodes ?? [],
        });
        webviewPanel.webview.postMessage({ type: "opState", ...session.history.state() });
      }, "Re-applying operations…");

    /**
     * Replays the edit recipe waiting for this mesh — a hot-exit backup, or a
     * Load-problem extraction — on the first base model this panel loads.
     *
     * Both sources are **consume-once**, and both are consumed here even when
     * only one is used. That discipline is load-bearing rather than tidy: this
     * runs on EVERY frame post, and `OperationHistory.load` resets the cursor
     * to the end of the stack, so a recipe left in place would silently undo
     * the user's undos on every timeline arrow-key press.
     *
     * The backup wins when both are present: it is strictly newer AND already
     * contains the pending recipe (a Load-problem replay goes through the same
     * history the backup was then serialised from), so replaying both would
     * apply every operation twice.
     */
    const applyPendingOps = async (): Promise<void> => {
      const pending = takePendingOps(fsPath);
      const restored = document.takeRestoredOps();
      const recipe = restored ?? pending;
      if (recipe && recipe.length > 0) {
        session.history.load(recipe);
        await replayHistory();
        // The file on disk has none of these edits.
        session.markDirty();
      }
    };

    // ---- Frame loading -------------------------------------------------------

    let frameRequestGeneration = 0;
    let frameQueue: Promise<void> = Promise.resolve();
    // The meshio++ read behind the frame on its way. A newer frame request, a
    // cancel or closing the panel aborts it (terminating the read worker), and
    // a superseded read resolves `undefined` instead of throwing, so it can
    // neither post a stale frame nor surface "cancelled" as an error.
    const frameReads = createSupersedingRunner();
    let captureLocked = false;
    let captureSourceChanged = false;
    const requestCurrent = (generation?: number): boolean => generation === undefined || generation === frameRequestGeneration;

    // Parsed frames, bounded by `kratos.preview.frameCacheMb` (0 = off). Holds
    // the RAW model as the file describes it; the edit history is replayed onto
    // a hit exactly as onto a fresh parse. Cleared whenever the watcher fires.
    const frameCache = new FrameCache(0);
    const refreshFrameCacheBudget = (): void => {
      const mb = vscode.workspace.getConfiguration("kratos").get<number>("preview.frameCacheMb", 256);
      frameCache.setBudget(Number.isFinite(mb) ? mb * 1024 * 1024 : 0);
    };
    refreshFrameCacheBudget();
    const frameCacheConfig = vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("kratos.preview.frameCacheMb")) refreshFrameCacheBudget();
    });
    webviewPanel.onDidDispose(() => { frameCacheConfig.dispose(); frameCache.clear(); });

    /** One filename-series frame as parsed from disk (subparts merged), through the cache. */
    const loadGroupFrame = async (
      group: VtkFileGroup, rootPath: string, rank: number, step: string,
      onProgress?: (phase: string, bytesRead: number, totalBytes: number) => void
    ): Promise<MdpaModel | undefined> => {
      const key = frameKey(rootPath, `${group.rootPrefix}:${rank}:${step}`);
      let stamp: string | undefined;
      if (frameCache.enabled) {
        try { stamp = (await statMeshSource(rootPath)).stamp; } catch { stamp = undefined; }
        const hit = stamp !== undefined ? frameCache.get(key, stamp) : undefined;
        if (hit) return hit;
      }
      const rootModel = await frameReads.run((signal) => parseMeshFile(rootPath, onProgress, { signal }));
      if (rootModel === undefined) return undefined;
      rootModel.subModelParts = await mergeSubparts(rootModel, group, dir, rank, step, group.rootPrefix);
      if (stamp !== undefined) frameCache.set(key, stamp, rootModel);
      return rootModel;
    };

    /** One step of an in-file series as parsed from disk, through the cache. */
    const loadInFileFrame = async (
      timeStep: number,
      onProgress?: (phase: string, bytesRead: number, totalBytes: number) => void
    ): Promise<MdpaModel | undefined> => {
      const key = frameKey(fsPath, `t${timeStep}`);
      let stamp: string | undefined;
      if (frameCache.enabled) {
        try { stamp = (await statMeshSource(fsPath)).stamp; } catch { stamp = undefined; }
        const hit = stamp !== undefined ? frameCache.get(key, stamp) : undefined;
        if (hit) return hit;
      }
      const model = await frameReads.run((signal) => parseMeshFile(fsPath, onProgress, { timeStep, signal }));
      if (model !== undefined && stamp !== undefined) frameCache.set(key, stamp, model);
      return model;
    };

    /** Reads the next step into the cache while the user looks at this one; any newer request cancels it. */
    const prefetchGroupFrame = (group: VtkFileGroup, frameIndex: number, rank: number, generation?: number): void => {
      if (!frameCache.enabled || session.disposed || !requestCurrent(generation)) return;
      const step = group.steps[frameIndex + 1];
      const file = step === undefined ? undefined : fileFor(group, group.rootPrefix, rank, step);
      if (step === undefined || !file) return;
      void loadGroupFrame(group, path.join(dir, file), rank, step).catch(() => undefined);
    };

    const postFrame = async (
      group: VtkFileGroup,
      frameIndex: number,
      rank: number,
      skipAsyncOps = true,
      requestId?: number,
      generation?: number,
      restoring = false
    ): Promise<void> => {
      if (session.disposed || !requestCurrent(generation)) return;
      const step = group.steps[frameIndex];
      if (step === undefined) { webviewPanel.webview.postMessage({ type: "vtkFrameError", requestId, message: "Requested step is unavailable." }); return; }

      const rootFile = fileFor(group, group.rootPrefix, rank, step);
      if (!rootFile) { webviewPanel.webview.postMessage({ type: "vtkFrameError", requestId, message: "Requested source file is missing." }); return; }

      try {
        const rootPath = path.join(dir, rootFile);
        const rootModel = await loadGroupFrame(group, rootPath, rank, step, (phase, bytesRead, totalBytes) => {
          if (!session.disposed) {
            webviewPanel.webview.postMessage({ type: "progress", phase, bytesRead, totalBytes });
          }
        });
        if (rootModel === undefined) return;

        if (!requestCurrent(generation)) return;
        if (captureLocked && captureSourceChanged && !restoring) throw new Error("Source changed during capture.");
        const adopted = await adoptFrame(rootModel, skipAsyncOps);
        if (!requestCurrent(generation)) return;
        session.lastModel = adopted.model;
        session.lastFrame = { frameIndex, stepLabel: step, totalFrames: group.steps.length };
        if (!session.disposed) {
          webviewPanel.webview.postMessage({
            type: "vtkFrame", requestId,
            // Timeline-requested frames stay whole: the recorder resolves a frame
            // when it is on screen, and a late field would capture it uncoloured.
            ...stager.wire(adopted.model, requestId === undefined),
            frameIndex,
            stepLabel: step,
            totalFrames: group.steps.length,
            midNodes: adopted.highlightNodes ?? [],
          });
          webviewPanel.webview.postMessage({ type: "opState", ...session.history.state() });
          maybeInitPt();
          if (requestId === undefined) await applyPendingOps();
          else prefetchGroupFrame(group, frameIndex, rank, generation);
        }
      } catch (err) {
        if (!session.disposed) {
          webviewPanel.webview.postMessage({
            type: requestId === undefined ? "error" : "vtkFrameError", requestId,
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
    };

    const postResampledFrame = async (index: number, requestId?: number, generation?: number): Promise<void> => {
      const sampler = resampler;
      if (!sampler || !requestCurrent(generation)) return;
      const frame = await sampler.frame(index);
      if (sampler !== resampler || !requestCurrent(generation)) return;
      const adopted = await adoptFrame(frame,true);
      if (sampler !== resampler || !requestCurrent(generation)) return;
      session.lastModel=adopted.model;
      session.lastFrame={frameIndex:index,stepLabel:String(sampler.times[index]),totalFrames:sampler.times.length,stepLabelKind:"time"};
      webviewPanel.webview.postMessage({type:"vtkFrame",requestId,model:toWireModel(adopted.model),...session.lastFrame,midNodes:adopted.highlightNodes??[]});
      webviewPanel.webview.postMessage({type:"opState",...session.history.state()});
    };

    // A single Exodus (or other in-file-timeline format) file carries every
    // step itself, so this re-parses the SAME fsPath with a `timeStep`
    // rather than switching files like postFrame does.
    const postInFileFrame = async (
      frameIndex: number,
      skipAsyncOps = true,
      requestId?: number,
      generation?: number,
      restoring = false
    ): Promise<void> => {
      if (session.disposed || !requestCurrent(generation)) return;
      const timeValues = session.inFileTimeValues;
      if (!timeValues) { webviewPanel.webview.postMessage({ type: "vtkFrameError", requestId, message: "Timeline is unavailable." }); return; }
      const clamped = Math.min(Math.max(frameIndex, 0), timeValues.length - 1);
      try {
        const model = await loadInFileFrame(clamped, (phase, bytesRead, totalBytes) => {
          if (!session.disposed) {
            webviewPanel.webview.postMessage({ type: "progress", phase, bytesRead, totalBytes });
          }
        });
        if (model === undefined || !requestCurrent(generation)) return;
        if (captureLocked && captureSourceChanged && !restoring) throw new Error("Source changed during capture.");
        const adopted = await adoptFrame(model, skipAsyncOps);
        if (!requestCurrent(generation)) return;
        session.lastModel = adopted.model;
        session.lastFrame = {
          frameIndex: clamped,
          stepLabel: String(timeValues[clamped] ?? ""),
          stepLabelKind: "time",
          totalFrames: timeValues.length,
        };
        if (!session.disposed) {
          webviewPanel.webview.postMessage({
            type: "vtkFrame", requestId,
            ...stager.wire(adopted.model, requestId === undefined),
            frameIndex: clamped,
            stepLabel: session.lastFrame.stepLabel,
        stepLabelKind: session.lastFrame.stepLabelKind,
            totalFrames: timeValues.length,
            midNodes: adopted.highlightNodes ?? [],
          });
          webviewPanel.webview.postMessage({ type: "opState", ...session.history.state() });
          maybeInitPt();
          if (requestId === undefined) await applyPendingOps();
          else if (frameCache.enabled && clamped + 1 < timeValues.length && requestCurrent(generation)) void loadInFileFrame(clamped + 1).catch(() => undefined);
        }
      } catch (err) {
        if (!session.disposed) {
          webviewPanel.webview.postMessage({
            type: requestId === undefined ? "error" : "vtkFrameError", requestId,
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
    };

    /**
     * Debounced re-discovery for the watchers.
     *
     * Was previously a direct `void discover()` behind a name that promised
     * scheduling — so a solver writing a burst of step files fired one parse per
     * file, and every call landing while a parse was in flight was DROPPED by
     * `loadInProgress` rather than queued (discover now re-runs itself once
     * instead). 500 ms matches the MDPA provider's file watcher.
     */
    let rediscoverDebounce: ReturnType<typeof setTimeout> | undefined;
    const scheduleRediscover = (uri?: vscode.Uri): void => {
      // The extension's own view sidecar lives beside the mesh and `.foam`'s
      // watcher glob ({*,*/*}) includes it. It never changes mesh content, so
      // it must not queue a reload that supersedes an in-flight navigation.
      if (uri?.path.toLowerCase().endsWith(".kratosview.json")) return;
      frameCache.clear(); // the directory changed: no cached frame is trusted
      if (captureLocked) {
        captureSourceChanged = true;
        webviewPanel.webview.postMessage({ type: "recordingSourceChanged" });
        return;
      }
      if (rediscoverDebounce) clearTimeout(rediscoverDebounce);
      rediscoverDebounce = setTimeout(() => void discover("reload"), 500);
    };

    // ---- Initial discovery --------------------------------------------------

    /** Abort for the discovery probe itself (loading-overlay Cancel). Frame reads keep their own superseding runner. */
    let discoverAbort: AbortController | undefined;
    const discover = async (reason: "initial" | "reload" = "initial"): Promise<void> => {
      if (session.disposed) return;
      if (loadInProgress) {
        // Queue instead of DROPPING: a solver writing steps quickly fires the
        // watcher while a parse is in flight, and dropping the call meant the
        // final state could simply never be shown.
        rediscoverQueued = true;
        if (reason === "reload") reloadQueued = true;
        return;
      }
      loadInProgress = true;
      if (resampler) { resampler.clear(); resampler=undefined; ++frameRequestGeneration; }
      discoverAbort = new AbortController();
      const discoverSignal = discoverAbort.signal;
      try {
        // Above the threshold, report the file's shape instead of loading it.
        // This sits ABOVE the timeline dispatch on purpose: an in-file series
        // returns from that branch without ever reaching the static path, and
        // readMeshTimeSteps below does its own full read of the file.
        const thresholdMb = vscode.workspace
          .getConfiguration("kratos")
          .get<number>("preview.summaryThresholdMb", SUMMARY_THRESHOLD_MB_DEFAULT);
        // Not `stat(fsPath).size`: an OpenFOAM marker is 0 bytes while its
        // mesh is constant/polyMesh/, so the opened file is not the source.
        const fileSize = await meshSourceBytes(fsPath);
        if (shouldSummarize({ fileSize, thresholdMb, reason, userForcedFull: session.userForcedFull, summaryShown: session.summaryShown })) {
          const summary = await summarizeMeshFile(fsPath);
          session.summaryShown = true;
          if (!session.disposed) {
            webviewPanel.webview.postMessage({ type: "meshSummary", fileName, summary });
            // A summarized document never becomes dirty, so VS Code would drop
            // a restored backup on close without a word. Make it a choice.
            const waiting = document.restoredOps?.length ?? 0;
            if (waiting > 0) {
              vscode.window.showWarningMessage(
                t("{n} restored edit operation(s) are waiting for this mesh. Choose “Open full mesh anyway” to re-apply them — closing this tab discards them.", { n: waiting })
              );
            }
          }
          // Model-independent, so the case sidebar still works. Everything else
          // the load path does is skipped — `applyPendingOps` most of all, which
          // consumes the pending recipe once and would destroy it here.
          maybeInitPt();
          return;
        }
        session.summaryShown = false;

        // One pure decision, shared with fieldSeriesScan's discoverSeriesSteps.
        // This used to be two `includes` over `path.extname`, which reads
        // ".msh" for a GiD "case.post.msh" — matching neither list, so the
        // file silently lost its timeline and its watcher.
        let kind = timelineKindFor(fileName);
        // .frd/.msh are filename-series formats that may ALSO hold steps in the
        // file itself; probe once, and fall through to the filename grammar
        // when there is nothing inside.
        let probedTimes: number[] = [];
        if (kind === "filename") {
          probedTimes = await probeInFileSteps(fsPath, discoverSignal);
          if (discoverSignal.aborted) throw new Error("cancelled");
          if (probedTimes.length > 1) kind = "in-file";
        }

        if (kind === "in-file") {
          const timeValues = probedTimes.length > 1 ? probedTimes : await readMeshTimeSteps(fsPath, discoverSignal);
          if (timeValues.length > 1) {
            session.inFileTimeValues = timeValues;
            session.currentGroup = undefined; // a probe format can switch shape between discoveries
            if (!session.disposed) {
              webviewPanel.webview.postMessage({
                type: "vtkGroup",
                fileName,
                group: {
                  modelPartName: fileName,
                  steps: timeValues.map((t) => String(t)),
                  subParts: [],
                  ranks: [0],
                },
              });
            }
            // A live-growth watcher re-runs discover(); keep the current
            // frame (clamped) rather than jumping back to the first step.
            await postInFileFrame(session.lastFrame.frameIndex, reason !== "reload");
            return;
          }
          session.inFileTimeValues = undefined; // single/no time step: fall through to the static path below
        }

        let found: ReturnType<typeof findGroupForFile>;
        if (kind === "filename") {
          const allFiles = await fs.promises.readdir(dir);
          const groups = groupVtkFiles(allFiles, TIMELINE_EXTENSIONS);
          found = findGroupForFile(groups, fileName);
        }

        if (!found) {
          // No Kratos-style siblings — parse just the opened file as a static view
          const solo = await frameReads.run((signal) =>
            parseMeshFile(
              fsPath,
              (phase, bytesRead, totalBytes) => {
                if (!session.disposed) {
                  webviewPanel.webview.postMessage({ type: "progress", phase, bytesRead, totalBytes });
                }
              },
              { signal, fields: session.selectedFields }
            )
          );
          if (solo === undefined) return;
          // A watcher re-run reaches here too (the file grew on disk), so the
          // edit stack is kept and re-applied rather than discarded. Rules
          // re-derive before the history adopts the base (roadmap item 66).
          const adopted = await adoptFrame(session.refreshRuleParts(solo), reason !== "reload");
          const corrected = session.refreshRuleParts(adopted.model);
          session.lastModel = corrected;
          session.lastFrame = { frameIndex: 0, stepLabel: "", totalFrames: 1 };
          if (!session.disposed) {
            webviewPanel.webview.postMessage({
              type: "vtkFrame",
              ...stager.wire(corrected, true),
              frameIndex: 0,
              stepLabel: "",
            totalFrames: 1,
            midNodes: adopted.highlightNodes ?? [],
          });
          webviewPanel.webview.postMessage({ type: "opState", ...session.history.state() });
          maybeInitPt();
          await applyPendingOps();
          }
          return;
        }

        session.currentGroup = found.group;
        session.currentRank = found.rank;
        session.inFileTimeValues = undefined;
        const frameIndex = found.group.steps.indexOf(found.step);

        if (!session.disposed) {
          webviewPanel.webview.postMessage({
            type: "vtkGroup",
            fileName,
            group: {
              modelPartName: found.group.modelPartName,
              steps: found.group.steps,
              subParts: found.group.subParts,
              ranks: found.group.ranks,
            },
            loadSteps: preparedLoadSteps(path.dirname(fsPath)),
          });
        }

        await postFrame(found.group, Math.max(frameIndex, 0), found.rank, reason !== "reload");
      } catch (err) {
        if (discoverSignal.aborted || (err instanceof Error && err.message === "cancelled")) {
          if (!session.disposed) {
            webviewPanel.webview.postMessage({ type: "error", message: "Loading cancelled." });
          }
        } else if (!session.disposed) {
          webviewPanel.webview.postMessage({
            type: "error",
            message: err instanceof Error ? err.message : String(err),
          });
        }
      } finally {
        loadInProgress = false;
        if (discoverAbort?.signal === discoverSignal) discoverAbort = undefined;
        if (rediscoverQueued && !session.disposed) {
          rediscoverQueued = false;
          const queuedReason = reloadQueued ? "reload" : "initial";
          reloadQueued = false;
          void discover(queuedReason);
        }
      }
    };

    // ---- Directory / file watcher --------------------------------------------

    // Only time-series-capable formats watch for newly written steps, and the
    // pattern comes from the same pure decision discover() branches on — a
    // directory glob for the filename grammar, the file itself (or, for a GiD
    // ascii pair, both halves) for an in-file series, nothing for a static
    // format. The two used to be computed apart with `path.extname`, and a GiD
    // file consequently got no watcher at all.
    let watcher: vscode.FileSystemWatcher | undefined;
    const watchGlob = timelineWatchGlob(fileName);
    if (watchGlob) {
      watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(dir, watchGlob)
      );
      watcher.onDidCreate(scheduleRediscover);
      watcher.onDidChange(scheduleRediscover);
      watcher.onDidDelete(scheduleRediscover);
      session.track(watcher);
    }

    // A second, different question: can this file's CONTENT change without the
    // file changing? Only an OpenFOAM marker can — it is 0 bytes beside a
    // constant/polyMesh/ that blockMesh rewrites — so without this the preview
    // would sit stale through the whole meshing loop.
    let contentWatcher: vscode.FileSystemWatcher | undefined;
    const contentGlob = contentWatchGlob(fileName);
    if (contentGlob) {
      contentWatcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(dir, contentGlob)
      );
      contentWatcher.onDidCreate(scheduleRediscover);
      contentWatcher.onDidChange(scheduleRediscover);
      contentWatcher.onDidDelete(scheduleRediscover);
      session.track(contentWatcher);
    }

    // ---- View-state tracking ------------------------------------------------

    const exportCtx = (): ExportContext | undefined => {
      if (!session.lastModel) {
        vscode.window.showWarningMessage(
          session.summaryShown
            ? t("Only a header summary is loaded for this file. Choose “Open full mesh anyway” first.")
            : "The mesh is still loading; try again."
        );
        return undefined;
      }
      return { model: session.lastModel, fsPath, ops: session.history.appliedOps(), timeStep: session.lastFrame.frameIndex, reportSink: (reports, show) => { if (!session.disposed) void webviewPanel.webview.postMessage({ type: "exportReport", reports, show }); } };
    };
    /** File ▸ Reload from disk / the kratos.mesh.reload command. */
    const handleReload = (): void => {
      if (captureLocked) { captureSourceChanged = true; webviewPanel.webview.postMessage({ type: "recordingSourceChanged" }); return; }
      void discover("reload");
    };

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

    const handleMenu = (msg: MenuMessage): void => {
      // Save is routed through VS Code rather than straight to `saveMesh`,
      // because only VS Code can clear the dirty marker it set.
      if (msg.type === "menuSave") {
        // The latch marks this as a save the user asked for; see saveDocument.
        document.saveRequested = true;
        void vscode.workspace.save(document.uri);
        return;
      }
      if (msg.type === "menuImport") {
        void importMeshes();
        return;
      }
      void runMenu(msg, exportCtx, this.context);
    };
    // Bind the session to this document (former roadmap item 14): the history, chip,
    // problemtype controller, op runner and save/revert/undo/redo hooks now
    // live on the shared session instead of this closure. Deliberately NOT
    // cleared in `onDidDispose` (see `PreviewSession.makeHooks`).
    session.bindDocument(document, {
      rerender: rerenderFromHistory,
      exportCtx,
      revert: () => discover("reload"),
    });
    this.activeMenuHandler = handleMenu;
    this.activeReloadHandler = handleReload;
    this.activePtController = session.ptController;
    this.activeDocument = document;

    const viewStateSub = webviewPanel.onDidChangeViewState((e) => {
      if (e.webviewPanel.active) {
        this.activePanel = e.webviewPanel;
        this.activeDocument = document;
        this.activeMenuHandler = handleMenu;
        this.activeReloadHandler = handleReload;
        this.activePtController = session.ptController;
      } else if (this.activePanel === e.webviewPanel) {
        this.activePanel = undefined;
        this.activeDocument = undefined;
        this.activeMenuHandler = undefined;
        this.activeReloadHandler = undefined;
        this.activePtController = undefined;
      }
    });

    // ---- Field time series ---------------------------------------------------
    //
    // Read one entity's value for one variable across EVERY step, without
    // going anywhere near postFrame: this must not rebase the edit history,
    // must not overwrite lastModel/lastFrame, and must not repaint the scene.
    // It is the reason route (b) was chosen over walking the timeline.

    // The scan itself (validation, one scan per panel, partial series on cancel,
    // history note) lives in seriesScanHost.ts and runs in a worker thread. This
    // only SNAPSHOTS the source, synchronously: discover() reassigns the group on
    // a 500 ms watcher debounce, so a solver still writing steps could otherwise
    // swap the step list out from under a running scan. A resampled timeline
    // holds closures that cannot cross a thread, so it scans in-process.
    const seriesScans = createSeriesScanController({
      post: (m) => { if (!session.disposed) void webviewPanel.webview.postMessage(m); },
      appliedCount: () => session.history.appliedCount(),
    });
    const scanInput = (): SeriesScanInput | undefined => {
      const group = session.currentGroup;
      const rank = session.currentRank;
      const times = session.inFileTimeValues;
      if (resampler) {
        const sampled = new SequenceResampler(resampler.source, resampler.options);
        return { steps: sampled.times.map((t, i) => ({ label: String(t), frameIndex: i, load: () => sampled.frame(i) })) };
      }
      if (group) return { source: { kind: "group", group: serializeGroup(group), dir, rank } };
      if (times) return { source: { kind: "inFile", fsPath, times } };
      return undefined;
    };
    const runFieldSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.field(msg, scanInput);
    const runFlowSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.flow(msg, scanInput);
const runAleSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.ale(msg, scanInput);
const runTimeExtrudeSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.timeExtrude(msg, scanInput);
const runShapeHistorySeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.shapeHistory(msg, scanInput);
const runModesSeries = (msg: Record<string, unknown>): Promise<void> => seriesScans.modes(msg, scanInput);


    // Steady streamlines (Advanced > Streamlines…): the trace runs in a worker
    // thread so a large seed set never blocks the host, with per-seed progress
    // and real cancellation. A newer request SUPERSEDES the in-flight one (a
    // timeline step re-traces): the previous run resolves its partial result,
    // which the webview drops by sequence tag. An explicit Cancel resolves the
    // partial result under the current tag, so the panel draws what completed.
    // Line probe: a worker thread, and the newest request wins (a timeline step
    // re-probes); a superseded, cancelled or disposed run never posts a reply.
    const analyses = createAnalysisDispatcher();
    const runWorkerAnalysis = async (msg: MeshAnalysisMessage): Promise<void> => {
      const reply = await analyses.run(msg, session.lastModel);
      if (reply && !session.disposed) void webviewPanel.webview.postMessage(reply);
    };
    const streamlines = createStreamlineController();
    const runStreamlineAnalysis = (msg: MeshAnalysisMessage): Promise<void> =>
      streamlines.run({ ...msg, sourcePath: msg.sourcePath ?? fsPath }, session.lastModel, (reply) => {
        if (!session.disposed) void webviewPanel.webview.postMessage(reply);
      });


    // ---- Message handling ---------------------------------------------------

    const recording = new RecordingController(this.context.globalStorageUri.fsPath, fsPath, message => webviewPanel.webview.postMessage(message));
    webviewPanel.onDidDispose(() => recording.dispose());

    let plots: ReturnType<typeof createPlotController> | undefined;
    let plotPreviewReady!: () => void;
    const readyForPlot = new Promise<void>(resolve => { plotPreviewReady = resolve; });
    const unregisterPlot = plotPreviews.register(fsPath, {
      ready: readyForPlot,
      navigate: async (target, current, signal) => {
        // A refused handoff must not cancel a recording or other pending work.
        if(!current() || signal.aborted || session.disposed || captureLocked || loadInProgress || session.summaryShown || resampler || session.opRunner?.busy() || session.history.appliedCount() !== 0 || !session.lastModel)throw new Error("The owning preview is edited, resampled, recording, busy or unavailable; no navigation was applied.");
        const generation = ++frameRequestGeneration, group = session.currentGroup, rank = session.currentRank, times = session.inFileTimeValues, base = session.lastModel;
        const available = () => current() && !signal.aborted && !session.disposed && !captureLocked && !loadInProgress && !session.summaryShown && !resampler && !session.opRunner?.busy() && session.history.appliedCount() === 0 && !!base && session.lastModel === base && generation === frameRequestGeneration && group === session.currentGroup && rank === session.currentRank && times === session.inFileTimeValues;
        await navigatePlotPreview(target, {
          current: available,
          verify: async request => await runPlotWorker({runTarget:request},{signal}) as PlotRunTarget,
          load: async selected => {
            if(selected.timeline === "inFile"){
              if(!times || String(times[selected.frameIndex]) !== selected.label || selected.framePath !== fsPath)throw new Error("The owning preview's in-file timeline does not match the verified frame.");
              return parseMeshFile(fsPath,undefined,{timeStep:selected.frameIndex});
            }
            if(selected.timeline === "single")return parseMeshFile(selected.framePath);
            const step = group && stepsFromGroup(group,dir,rank).find(s => s.frameIndex === selected.frameIndex && s.path === selected.framePath && s.label === selected.label);
            if(!step)throw new Error("The owning preview's timeline/rank does not match the verified frame.");
            return step.load();
          },
          commit: (model, selected) => {
            if(session.history.hasBase())session.history.rebase(model);else session.history.setBase(model);
            session.lastModel=model;
            session.lastFrame={frameIndex:selected.frameIndex,stepLabel:selected.label,stepLabelKind:selected.timeline==="inFile"?"time":"step",totalFrames:times?.length??group?.steps.length??1};
            void webviewPanel.webview.postMessage({type:"vtkFrame",model:toWireModel(model),...session.lastFrame,plotNavigation:selected.request});
            void webviewPanel.webview.postMessage({type:"opState",...session.history.state()});
          },
        });
      },
    });
    webviewPanel.onDidDispose(() => { unregisterPlot(); plotPreviewReady(); });
    webviewPanel.onDidDispose(()=>plots?.dispose());
    const msgSub = webviewPanel.webview.onDidReceiveMessage((msg) => {
      if (msg?.type === "ready") {
        // Forced: a reloaded page has forgotten both, and the dedupe would
        // otherwise swallow the re-post. Before the model so the chip is
        // filled while the mesh is still parsing.
        session.docInfo?.sync(true);
        session.postEngineStatus();
        void discover().finally(plotPreviewReady);
      } else if (msg?.type === "requestField") {
        const reply = session.disposed ? undefined : stager.answer(msg.stageId, msg.key);
        if (reply) void webviewPanel.webview.postMessage(reply);
      } else if (plots?.receive(msg)) {
        // Plot execution and dialogs are shared with the standalone workspace.
      } else if (msg?.type === "plotOpen") {
        plots ??= createPlotController(this.context,webviewPanel.webview,undefined,()=>{
          const timeline=JSON.stringify([session.currentGroup?.steps,session.inFileTimeValues,session.currentRank,resampler?.times,resampler?.options]);
          return {path:fsPath,model:session.lastModel,frameIndex:session.lastFrame.frameIndex,hasTimeline:(resampler?.times.length??session.currentGroup?.steps.length??session.inFileTimeValues?.length??0)>1,timelineId:timeline,stepLabel:session.lastFrame.stepLabel,stepLabelKind:session.lastFrame.stepLabelKind,timeUnit:session.lastModel?.source?.units?.time,pick:origin=>{
            if(timeline!==JSON.stringify([session.currentGroup?.steps,session.inFileTimeValues,session.currentRank,resampler?.times,resampler?.options])){void webviewPanel.webview.postMessage({type:"plotNotice",message:"Timeline changed; refresh the plot before locating samples."});return;}
            if(resampler&&origin.frameIndex!==undefined){void webviewPanel.webview.postMessage({type:"plotNotice",message:"Disk histories cannot navigate a resampled timeline. Restore the original timeline first."});return;}
            if(!session.disposed)void webviewPanel.webview.postMessage({type:"plotPick",origin});
          }};
        });
        plots.sendContext();void webviewPanel.webview.postMessage({type:"plotReveal",preset:msg.preset});
      } else if (msg?.type === "meshSummaryOpenFull") {
        session.userForcedFull = true;
        session.selectedFields = sanitizeFieldSelection(msg.fields);
        // "initial" on purpose: the base, the history and the pending ops were
        // never set up, and it is this run that must pick the recipe up.
        void discover("initial");
      } else if (msg?.type === "recordCaptureLock") {
        const wasChanged = captureSourceChanged;
        captureLocked = Boolean(msg.active);
        if (captureLocked) captureSourceChanged = false;
        else if (wasChanged) void discover("reload");
      } else if (msg?.type === "vtkCancelFrame") {
        frameRequestGeneration++;
        frameReads.cancel();
        discoverAbort?.abort();
      } else if (["resampleConfigure","resampleOriginal","resampleExport"].includes(msg?.type)) {
        if (captureLocked) return;
        const generation=++frameRequestGeneration;
        frameQueue=frameQueue.then(async()=>{
          if (!requestCurrent(generation)) return;
          if (msg.type === "resampleOriginal") { resampler?.clear();resampler=undefined;await discover();return; }
          const options=msg.options as ResampleOptions & ResampleSourceOptions;
          const source=await sequenceSource(fsPath,options);
          if (!requestCurrent(generation)) return;
          if (msg.type === "resampleExport") {
            const dest=await vscode.window.showSaveDialog({filters:{[t("PVD series")]:["pvd"]},title:t("Export resampled series")});
            if (!dest) return;
            await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:t("Resampling sequence…"),cancellable:true},async(_progress,token)=>{
              const abort=new AbortController();const sub=token.onCancellationRequested(()=>abort.abort());
              try { const mode=vscode.workspace.getConfiguration("kratos.export").get<ProvenanceMode>("provenance","auto");const result=await exportResampled(source,options,dest.fsPath,abort.signal,mode);announceReports(result.reports.map(expandCompactReport),t("Exported {n} resampled frames.", { n: result.frames }),exportCtx()?.reportSink); } finally {sub.dispose();}
            });
          } else {
            const next=new SequenceResampler(source,options);
            await next.frame(0);
            if (!requestCurrent(generation)) return;
            resampler?.clear();resampler=next;
            webviewPanel.webview.postMessage({type:"vtkGroup",resampled:true,fileName,group:{modelPartName:fileName,steps:next.times.map(String),subParts:[],ranks:[session.currentRank]}});
            await postResampledFrame(0,undefined,generation);
          }
        }).catch(error=>{ webviewPanel.webview.postMessage({type:"vtkFrameError",message:String(error)});vscode.window.showErrorMessage(String(error)); });
      } else if (msg?.type === "vtkRequestFrame") {
        const fi = typeof msg.frameIndex === "number" ? msg.frameIndex : 0;
        if (captureLocked && typeof msg.requestId !== "number") return;
        const generation = ++frameRequestGeneration;
        // The read for the previous request is stale now; stop it rather than
        // letting the queue wait for it to finish.
        frameReads.cancel();
        frameQueue = frameQueue.then(async () => {
          if (!requestCurrent(generation)) return;
          if (resampler) await postResampledFrame(fi,msg.requestId,generation);
          else if (session.currentGroup) await postFrame(session.currentGroup, fi, session.currentRank, true, msg.requestId, generation, Boolean(msg.restoring));
          else if (session.inFileTimeValues) await postInFileFrame(fi, true, msg.requestId, generation, Boolean(msg.restoring));
          else webviewPanel.webview.postMessage({ type: "vtkFrameError", requestId: msg.requestId, message: "Timeline is unavailable." });
        }).catch(error => webviewPanel.webview.postMessage({ type: "vtkFrameError", requestId: msg.requestId, message: String(error) })).then(() => {});
      } else if (msg?.type === "saveMonitor") {
        void saveMonitorFromViewer(fsPath, msg as Record<string, unknown>);
      } else if (msg?.type === "fieldSeries") {
        void runFieldSeries(msg as Record<string, unknown>);
      } else if (msg?.type === "fieldSeriesCancel") {
        seriesScans.cancelField();
      } else if (msg?.type === "flowSeries") {
        void runFlowSeries(msg as Record<string, unknown>);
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
      } else if (msg?.type === "setTheme") {
        const valid = ["auto", "dark", "light", "scientific"];
        if (valid.includes(msg.theme)) {
          void this.context.globalState.update("sceneTheme", msg.theme);
        }
      } else if (msg?.type === "screenshot") {
        void saveScreenshot(msg.data as string, fsPath);
      } else if (msg?.type === "recording") {
        recording.receive(msg);
      } else if (msg?.type === "menuReload") {
        handleReload();
      } else if (msg?.type === "ptState") {
        session.ptController?.onState(msg.state as CaseState);
      } else if (msg?.type === "ptPreflightRequest") {
        session.ptController?.requestPreflight();
      } else if (isViewTemplateMessage(msg?.type)) {
        // View templates are files beside the recipes, not mesh edits: no dirty marker, no history.
        viewTemplates.handle(msg);
      } else if (msg?.type === "viewLayersLoad") {
        viewLayersPostedFor = fsPath;
        viewSidecar.post(fsPath);
      } else if (msg?.type === "viewLayersSave") {
        viewSidecar.save(fsPath, msg as { layers?: unknown; outline?: unknown; view?: unknown; measures?: unknown });
      } else if (msg?.type === "ptGenerate") {
        session.ptController?.dispatch("generate");
      } else if (msg?.type === "ptStop") {
        session.ptController?.dispatch("stop");
      } else if (msg?.type === "ptRun") {
        session.ptController?.dispatch("run");
      } else if (msg?.type === "ptOpenResults") {
        session.ptController?.dispatch("openResults");
      } else if (msg?.type === "ptPresetSave") {
        void session.ptController?.savePreset(msg as { lawId: string; name: string; values: Record<string, number> });
      } else if (msg?.type === "ptPresetImport") {
        void session.ptController?.importPresets();
      } else if (msg?.type === "ptRestartPick") {
        void session.ptController?.pickRestartRun();
      } else if (msg?.type === "ptTableImport") {
        void session.ptController?.importTableCsv(String(msg.key ?? ""));
      } else if (msg?.type === "ptPresetExport") {
        void session.ptController?.exportPreset(String(msg.preset ?? ""));
      } else if (msg?.type === "ptPreviewTables") {
        session.ptController?.previewMaterialTables();
      } else if (msg?.type === "flowgraphStart") {
        void session.startFlowgraph();
      } else if (msg?.type === "flowgraphStop") {
        session.stopFlowgraph();
      } else if (msg?.type === "flowgraphExport") {
        void session.ptController?.applyExternalProjectParameters(msg.json as string, {
          mainKratos: typeof msg.mainKratos === "string" ? msg.mainKratos : undefined,
          materials: Array.isArray(msg.materials) ? msg.materials : undefined,
        });
      } else if (msg?.type === "flowgraphPreflight") {
        session.ptController?.applyFlowgraphPreflight(msg.report as Parameters<NonNullable<typeof session.ptController>["applyFlowgraphPreflight"]>[0]);
      } else if (msg?.type === "flowgraphNotice") {
        session.ptController?.showFlowgraphNotice(String(msg.message ?? ""));
      } else if (
        msg?.type === "menuOpen" ||
        msg?.type === "menuImport" ||
        msg?.type === "menuSave" ||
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
        handleMenu(msg as MenuMessage);
      } else if (msg?.type === "pickMeshFile") {
        void (async () => {
          // `target` names the requesting sidebar form, and rides back on the
          // reply so a second form's Browse button cannot land its pick in the
          // merge form's field. Absent = mergeMesh, the original caller.
          const target = typeof msg.target === "string" ? msg.target : "mergeMesh";
          const spec = MESH_PICK_TARGETS[target] ?? MESH_PICK_TARGETS.mergeMesh;
          const picked = await pickMergeMeshFile(spec.multi, spec.title);
          if (picked) {
            void webviewPanel.webview.postMessage({
              type: "mergeMeshPicked",
              target,
              paths: picked,
            });
          }
        })();
      } else if (msg?.type === "applyOp") {
        void session.opRunner?.applyOperation(msg as Record<string, unknown>);
      } else if (msg?.type === "applyBatch") {
        void session.opRunner?.applyBatch(msg as { ops?: unknown[] });
      } else if (msg?.type === "opCancel") {
        session.opRunner?.cancel();
      } else if (msg?.type === "meshAnalysis") {
        // Read-only: no history entry, no re-render. The wasm is host-only, so
        // these two panels ask rather than compute — see src/meshAnalysis.ts.
        // Streamlines trace in a worker thread (progress + cancellation above).
        if (msg?.kind === "streamlines") void runStreamlineAnalysis(msg as MeshAnalysisMessage);
        else if (analyses.handles(msg?.kind)) void runWorkerAnalysis(msg as MeshAnalysisMessage);
        else {
          void (async () => {
            const reply = await runMeshAnalysis(msg as MeshAnalysisMessage, session.lastModel);
            if (!session.disposed) void webviewPanel.webview.postMessage(reply);
          })();
        }
      } else if (msg?.type === "probeCancel") {
        analyses.cancel("probe");
      } else if (msg?.type === "meshAnalysisCancel") {
        analyses.cancel(typeof msg.kind === "string" ? msg.kind : undefined);
      } else if (msg?.type === "streamlineCancel") {
        streamlines.cancel();
      } else if (msg?.type === "opUndo") {
        session.doUndo();
      } else if (msg?.type === "opRedo") {
        session.doRedo();
      } else if (msg?.type === "opReapply") {
        // Runs the ops a frame change passed over (see MmgRunOptions.skipAsyncOps).
        if (session.history.hasBase()) void reapplyAll();
      } else if (msg?.type === "opClear") {
        // Clear returns to the base. That is the file only when nothing was
        // saved; after a save the base is the pre-save file, so the save-point
        // comparison in markDirty keeps the tab marked.
        session.history.clear();
        session.markDirty();
        void rerenderFromHistory();
      } else if (msg?.type === "opRevertTo") {
        // Reverts BOTH ways: a row below the cursor redoes up to that step, so
        // this can take a clean history from 0 back to N applied.
        session.history.revertTo(msg.index as number);
        session.markDirty();
        void rerenderFromHistory();
      } else if (msg?.type === "saveOps") {
        void saveOps(session.history, fsPath);
      } else if (msg?.type === "saveQueue") {
        void saveQueueOps(msg.ops as unknown[], fsPath);
      } else if (msg?.type === "loadQueue") {
        void loadQueueOps((m) => void webviewPanel.webview.postMessage(m), fsPath);
      } else if (msg?.type === "loadOps") {
        void (async () => {
          if (await loadOps(session.history, fsPath)) {
            await replayHistory();
            session.markDirty();
          }
        })();
      }
    });

    // ---- Disposal -----------------------------------------------------------

    this.panelsByPath.set(fsPath, {
      reveal: () => webviewPanel.reveal(webviewPanel.viewColumn, true),
      goToLatest: async () => {
        // Re-discover first: the solver has probably written steps since this
        // panel last looked, and discover() is what grows the timeline.
        await discover("reload");
        if (session.disposed) return;
        if (session.inFileTimeValues && session.inFileTimeValues.length > 0) {
          await postInFileFrame(session.inFileTimeValues.length - 1);
          return;
        }
        if (!session.currentGroup) return;
        await postFrame(session.currentGroup, session.currentGroup.steps.length - 1, session.currentRank);
      },
    });

    session.track(viewStateSub);
    session.track(msgSub);
    webviewPanel.onDidDispose(() => {
      this.panelsByPath.delete(fsPath);
      // Closing the preview must stop a scan; otherwise the host keeps parsing
      // hundreds of files for a webview that no longer exists.
      seriesScans.dispose();
      streamlines.cancel();
      analyses.cancel();
      frameReads.cancel();
      discoverAbort?.abort();
      if (rediscoverDebounce) clearTimeout(rediscoverDebounce);
      if (this.activePanel === webviewPanel) {
        this.activePanel = undefined;
      }
      // `document.hooks` is deliberately left in place — see `PreviewSession.makeHooks`.
      if (this.activeDocument === document) {
        this.activeDocument = undefined;
      }
      if (this.activeMenuHandler === handleMenu) {
        this.activeMenuHandler = undefined;
      }
      if (this.activePtController === session.ptController) {
        this.activePtController = undefined;
      }
      session.dispose();
    });
  }

  // ---- HTML (shared with MDPA provider) -------------------------------------

  private getHtml(webview: vscode.Webview, savedTheme: string): string {
    return renderPreviewHtml({
      webview,
      extensionUri: this.context.extensionUri,
      title: "VTK Preview",
      theme: savedTheme,
    });
  }
}

// ---- Subpart merging ---------------------------------------------------------

/**
 * Parses each subpart VTK file at the same step and merges them into the root
 * model's subModelParts list via coordinate-key matching.
 *
 * If a subpart's coordinates cannot be matched to the root (precision mismatch
 * or different mesh), the subpart is silently omitted from the SubModelPart
 * list (the caller can inspect rootModel.diagnostics for warnings).
 */
// ---- Utilities ---------------------------------------------------------------
