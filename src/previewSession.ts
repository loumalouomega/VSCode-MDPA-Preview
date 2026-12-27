import { portalCase, type Portal } from "./problemtype/sections/portal";
import { defaultCaseState } from "./problemtype/api";
import { structural } from "./problemtype/builtins/structural";
/**
 * The per-panel preview session (former roadmap item 14).
 *
 * Each preview panel — an MDPA custom editor, a VTK custom editor, or the
 * standalone empty shell — owns exactly one `PreviewSession`. It holds what
 * `resolveCustomEditor` used to close over per panel: the `OperationHistory`,
 * the loaded model, the header-summary flags, the document chip reporter, the
 * problemtype controller, the op runner, the engine relay and the Flowgraph
 * lifecycle. It can be constructed *before* a file is known (the empty shell),
 * then bound late with `bindDocument`, keeping the same `WebviewPanel` and its
 * layout and view state instead of opening a second tab.
 *
 * File decisions (what survives a re-bind) live in the pure
 * `parser/previewSessionCore.ts` so they are Node-testable; this module is the
 * vscode glue and follows the same core/glue split as `opHistoryCore.ts` /
 * `opHistory.ts`. The shared `RunManager` is injected, never owned — run views
 * keep projecting the single registry no matter how many sessions exist.
 */

import * as vscode from "vscode";
import { randomUUID } from "node:crypto";
import { basename, resolve as resolvePath } from "node:path";

import { MdpaModel } from "./parser/types";
import { OperationHistory } from "./opHistory";
import { DocumentInfoReporter, EngineStatusMessage } from "./documentInfo";
import { engineState, onEngineChange } from "./engineActivity";
import { PtController } from "./ptController";
import { createOpRunner, OpRunner } from "./opApply";
import { describeRuleChange } from "./parser/ruleParts";
import { refreshRuleParts as refreshRulePartsForFile } from "./rulePartsIO";
import { FlowgraphController } from "./flowgraphController";
import { RunManager } from "./runManager";
import { RecentMeshStore } from "./recentMeshes";
import { MeshPreviewDocument, MeshEditorHooks } from "./meshDocument";
import { LinkMember, previewLinks } from "./parser/previewLinkHub";
import { t } from "./parser/i18n/runtime";
import { comparePeerRel, loadCompareModel, resolveComparePeer } from "./parser/comparePeer";
import { ExportContext, pickMergeMeshFile, saveMesh, saveMeshToPath, viewTypeForMesh } from "./meshExport";
import { MmgRunOptions, OP_LABELS } from "./parser/operations";
import { createOptimizationProgressHost, OptimizationHost } from "./optimizationProgressHost";
import { createWindTunnelHost, WindTunnelHost } from "./windTunnelHost";
import { runExportOptimizedCad } from "./optimizationCadCommand";
import { openPlotBuilder } from "./plotController";
import { VtkFileGroup } from "./parser/vtkFileGroup";
import {
  bindSessionFileState,
  flagsForBind,
  sessionFileName,
  tabMarkerAction,
} from "./parser/previewSessionCore";
import {
  EMBEDDER_PROTOCOL_VERSION,
  buildCommandCatalogue,
  buildHistoryState,
  resolveEmbedderCommandInvocation,
} from "./parser/embedderContract";
import { MENU_ACTION_COMMANDS } from "./webviewChrome";

/**
 * Messages addressed to the preview of a given mesh file, delivered once that
 * preview's webview is ready (now, if it already is). Used by actions outside a
 * panel — the Kratos Runs "Show HROM elements" command — that may first have to
 * open the preview they speak to: a message posted to a webview that has not
 * loaded its script yet would be lost.
 */
const liveSessions = new Set<PreviewSession>();
const pendingByPath = new Map<string, Record<string, unknown>[]>();
const pathKey = (fsPath: string): string => {
  const p = resolvePath(fsPath);
  return process.platform === "win32" ? p.toLowerCase() : p;
};

export function deliverToPreview(fsPath: string, message: Record<string, unknown>): void {
  const key = pathKey(fsPath);
  for (const s of liveSessions) {
    if (s.isReadyFor(key)) {
      s.postRaw(message);
      return;
    }
  }
  pendingByPath.set(key, [...(pendingByPath.get(key) ?? []), message]);
}

/** What a session needs that it must not own. */
export interface PreviewSessionDeps {
  context: vscode.ExtensionContext;
  flowgraph: FlowgraphController;
  runs: RunManager;
  recents: RecentMeshStore;
  panel: vscode.WebviewPanel;
  /** Fires the provider's dirty event; a no-op for the empty shell. */
  onDirty: (document: MeshPreviewDocument) => void;
  /**
   * True for the two custom-editor providers, which own a VS Code tab dot.
   * False for the empty shell: its title dot is drawn by `dirtyPanelTitle`
   * and the session must never run the revert command on its behalf.
   */
  tabMarker: boolean;
}

/** Format-specific closures a session drives but never implements. */
export interface SessionOps {
  /** Re-renders from the session history (owns `lastModel` + the webview post). */
  rerender: (opts?: MmgRunOptions) => Promise<void>;
  /** Builds the File-menu export context, or warns and returns undefined. */
  exportCtx: () => ExportContext | undefined;
  /** Re-reads the bound file from disk (provider discovery / postModel). */
  revert: () => Promise<void>;
}

export class PreviewSession {
  public history: OperationHistory = new OperationHistory();
  public lastModel: MdpaModel | undefined;
  public fsPath: string | undefined;
  public fileName: string | undefined;
  public userForcedFull = false;
  /** Arrays chosen on the summary card (selective read); undefined = all. */
  public selectedFields: string[] | undefined;
  public summaryShown = false;
  public docInfo: DocumentInfoReporter | undefined;
  public ptController: PtController | undefined;
  public opRunner: OpRunner | undefined;
  public document: MeshPreviewDocument | undefined;
  public ptInitialized = false;
  public disposed = false;
  public flowgraphAcquired = false;
  // Timeline state both providers closed over per panel (filename series,
  // in-file steps, and the frame on screen). Owned here so the empty shell
  // binds the same timeline in place instead of reimplementing it.
  public currentGroup: VtkFileGroup | undefined;
  public currentRank = 0;
  public frameFile: string | undefined;
  public lastFrame: { frameIndex: number; stepLabel: string; totalFrames: number; stepLabelKind?: "time" | "step" } = { frameIndex: 0, stepLabel: "", totalFrames: 1 };
  public inFileTimeValues: number[] | undefined;

  private rerenderFn: SessionOps["rerender"] | undefined;
  private exportCtxFn: SessionOps["exportCtx"] | undefined;
  private revertFn: SessionOps["revert"] | undefined;
  /**
   * The tab dot is believed set. VS Code has no getter for it, so this mirrors
   * the content-change events this session has fired (and the save/revert
   * points that clear it externally).
   */
  private markerSet = false;
  /**
   * Revisions of clean-up reverts in flight. The command clears VS Code's dot
   * immediately but invokes `revertCustomDocument` over a later RPC, so a
   * second return-to-clean can start before the first hook runs. Each pending
   * revision makes exactly one hook call a no-op; a set rather than a boolean
   * keeps the two from cancelling each other's protection.
   */
  private readonly pendingMarkerClears = new Set<number>();
  private markerClearRevision = 0;
  private readonly markerClearTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private markerClearInFlight = false;
  /** A clean-up arrived while one was in flight; run it once that settles. */
  private markerClearQueued = false;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly engineOff: () => void;
  /** This panel as a member of the preview link hub (see parser/previewLinkHub.ts). */
  private readonly linkMember: LinkMember;
  private readonly linkOff: () => void;
  /** The Optimization progress panel's host half (see optimizationProgressHost.ts). */
  private readonly optimization: OptimizationHost;
  /** The virtual wind tunnel wizard's host half (see windTunnelHost.ts). */
  private readonly windTunnel: WindTunnelHost;

  /** The webview posted `ready` (its script runs and its message handler is installed). */
  private webviewReady = false;

  public isReadyFor(key: string): boolean {
    return !this.disposed && this.webviewReady && this.fsPath !== undefined && pathKey(this.fsPath) === key;
  }

  public postRaw(message: Record<string, unknown>): void {
    if (!this.disposed) void this.deps.panel.webview.postMessage(message);
  }

  /** Posts whatever `deliverToPreview` queued for this session's file. */
  private flushPending(): void {
    if (!this.webviewReady || !this.fsPath) return;
    const key = pathKey(this.fsPath);
    const queued = pendingByPath.get(key);
    if (!queued) return;
    pendingByPath.delete(key);
    for (const m of queued) this.postRaw(m);
  }

  constructor(private readonly deps: PreviewSessionDeps) {
    liveSessions.add(this);
    this.disposables.push(deps.panel.webview.onDidReceiveMessage((m: { type?: unknown } & Record<string, unknown>) => {
      if (m?.type === "ready") {
        this.webviewReady = true;
        this.flushPending();
        this.postHistoryState();
      } else {
        this.handleEmbedderMessage(m);
      }
    }));
    this.engineOff = onEngineChange(() => this.postEngineStatus());
    this.optimization = createOptimizationProgressHost({
      fsPath: () => this.fsPath,
      post: (m) => { if (!this.disposed) void deps.panel.webview.postMessage(m); },
      runStatus: (caseDir) => deps.runs.list().find((r) => r.caseDir === caseDir)?.status,
      openPlot: (recipe, title) => { openPlotBuilder(deps.context, undefined, recipe, title); },
      openDesignFields: (caseDir, folder, excludeNewest) => {
        void vscode.commands.executeCommand("kratos.vtk.openLatestResults", caseDir, { excludeNewest, outputFolder: folder });
      },
      exportCad: (caseDir, excludeNewest) => {
        void runExportOptimizedCad(caseDir, { excludeNewest });
      },
      info: (message) => { void vscode.window.showInformationMessage(message); },
    });
    this.windTunnel = createWindTunnelHost({
      fsPath: () => this.fsPath,
      post: (m) => { if (!this.disposed) void deps.panel.webview.postMessage(m); },
      pickBody: async () => {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          title: "Choose the body surface",
          filters: { "Surface meshes": ["stl", "obj", "ply", "vtp", "off"], "All files": ["*"] },
        });
        return picked?.[0]?.fsPath;
      },
      pickFolder: async (defaultFolder) => {
        const picked = await vscode.window.showOpenDialog({
          canSelectFiles: false,
          canSelectFolders: true,
          canSelectMany: false,
          title: "Folder for the tunnel mesh and case",
          defaultUri: defaultFolder ? vscode.Uri.file(defaultFolder) : undefined,
          openLabel: "Use this folder",
        });
        return picked?.[0]?.fsPath;
      },
      open: (meshPath) => {
        void vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(meshPath), viewTypeForMesh(meshPath));
      },
    });
    // A run's progress refresh is also when its summary grew: follow it.
    this.disposables.push(deps.runs.onDidChange(() => this.optimization.refreshIfWatched()));
    const session = this;
    this.linkMember = {
      id: randomUUID(),
      get fsPath() { return session.fsPath; },
      get fileName() { return session.fileName; },
      // Only an in-file series carries physical times; a filename series' steps are plain step numbers.
      times: () => (session.inFileTimeValues && session.inFileTimeValues.length > 0 ? session.inFileTimeValues : undefined),
      post: (m) => { if (!session.disposed) void deps.panel.webview.postMessage(m); },
    };
    this.linkOff = previewLinks.register(this.linkMember);
  }

  /** Routes one `optimization*` webview message (the Optimization progress panel); false for any other. */
  public handleOptimizationMessage(msg: Record<string, unknown>): boolean {
    return this.optimization.handle(msg);
  }

  /** Route the wind tunnel and industrial portal project generators. */
  public handleGeneratorMessage(msg: Record<string, unknown>): boolean {
    if (msg.type === "portalCreate") {
      void this.createPortal(msg.params as Portal).catch(e => vscode.window.showErrorMessage(String(e)));
      return true;
    }
    return this.windTunnel.handle(msg);
  }

  private async createPortal(params: Portal) {
    const picked = await vscode.window.showOpenDialog({
      canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
      title: "Choose a parent folder for a new industrial portal project",
    });
    if (!picked?.length) return;
    const { mesh, state } = portalCase(params, defaultCaseState(structural.decl));
    const files = await import("node:fs/promises");
    const folder = await files.mkdtemp(resolvePath(picked[0].fsPath, "industrial-portal-"));
    const stem = resolvePath(folder, "mesh");
    await files.writeFile(stem + ".kratosportal.json", JSON.stringify(params, null, 2) + "\n");
    await files.writeFile(stem + ".kratoscase.json", JSON.stringify(state, null, 2) + "\n");
    const meshPath = stem + ".mdpa";
    await files.writeFile(meshPath, mesh);
    await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(meshPath), viewTypeForMesh(meshPath));
  }

  /** Routes one `link*` webview message to the hub; false for any other message. */
  public handleLinkMessage(msg: Record<string, unknown>): boolean {
    if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("link")) return false;
    void previewLinks.handle(this.linkMember, msg);
    return true;
  }

  /**
   * Routes one `compare*` webview message; false for any other message.
   *
   * The peer model lives in the webview (per-pane assignment is view state),
   * so this only picks and parses files (pure core: `parser/comparePeer.ts`).
   * Clearing is webview-local — there is deliberately no `compareClear` here.
   */
  public handleCompareMessage(msg: Record<string, unknown>): boolean {
    if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("compare")) return false;
    void this.runCompareMessage(msg);
    return true;
  }

  private async runCompareMessage(msg: Record<string, unknown>): Promise<void> {
    const post = (m: Record<string, unknown>): void => {
      if (!this.disposed) void this.deps.panel.webview.postMessage(m);
    };
    const paneIndex = typeof msg.paneIndex === "number" && Number.isInteger(msg.paneIndex) && msg.paneIndex >= 0 ? msg.paneIndex : 0;
    if (!this.fsPath) {
      post({ type: "compareNote", message: "Open a mesh first, then compare another one with it." });
      return;
    }
    if (msg.type === "comparePick") {
      const picked = await pickMergeMeshFile(false, "Compare With Mesh File").catch(() => undefined);
      if (this.disposed || !picked || picked.length === 0) return;
      await this.postCompareModel(picked[0], paneIndex, post);
      return;
    }
    if (msg.type === "compareRestore") {
      const rel = typeof msg.peer === "string" ? msg.peer : "";
      if (!rel) return;
      await this.postCompareModel(resolveComparePeer(this.fsPath, rel), paneIndex, post);
    }
  }

  private async postCompareModel(peerAbsPath: string, paneIndex: number, post: (m: Record<string, unknown>) => void): Promise<void> {
    if (!this.fsPath || this.disposed) return;
    const loaded = await loadCompareModel(peerAbsPath, this.fsPath);
    if (this.disposed) return;
    if (!loaded.ok) {
      post({ type: "compareNote", message: loaded.refusal });
      return;
    }
    post({
      type: "compareModel",
      paneIndex,
      model: loaded.model,
      fileName: basename(peerAbsPath),
      peer: comparePeerRel(this.fsPath, peerAbsPath),
      warnings: loaded.warnings.slice(0, 5),
    });
  }

  /** The panel this session drives (stable for the panel's lifetime). */
  public get panel(): vscode.WebviewPanel {
    return this.deps.panel;
  }

  /** True once a file is bound; false for a fresh empty shell. */
  public get isBound(): boolean {
    return this.fsPath !== undefined;
  }

  /**
   * Re-derives rule-defined SubModelParts (roadmap item 66) against `model`.
   * The providers call this on every model they post (render funnels) and on
   * every base they adopt from disk, so a topology-changing operation or a
   * reload shows the rule's membership. An empty rule keeps its old ids and
   * warns; a missing part is silent here (the outline owns it, and preflight
   * reports it). Never throws: a broken sidecar only warns through the
   * callers that persist (creation, `mesh_transform`), never through a render.
   */
  public refreshRuleParts(model: MdpaModel): MdpaModel {
    if (!this.fsPath || this.disposed) return model;
    let refreshed;
    try {
      refreshed = refreshRulePartsForFile(model, this.fsPath);
    } catch {
      return model;
    }
    for (const c of refreshed.changes) {
      if (c.missing) continue;
      if (c.empty) void vscode.window.showWarningMessage(describeRuleChange(c));
      else void vscode.window.showInformationMessage(describeRuleChange(c));
    }
    return refreshed.model;
  }

  /**
   * Bind (or re-bind) a document, (re-)creating the file-scoped controllers.
   *
   * The history resets only when the file actually changes (`flagsForBind`):
   * a re-bind of the same file — e.g. the empty shell re-resolving — keeps the
   * edit stack, while a different file starts clean so the new file's first
   * parse can `setBase` rather than rebasing unrelated ops onto it.
   */
  public bindDocument(document: MeshPreviewDocument, ops: SessionOps): void {
    const nextFsPath = document.uri.fsPath;
    const sameFile = this.fsPath === nextFsPath;
    const { flags, historyReset } = flagsForBind(
      this.fsPath,
      nextFsPath,
      { userForcedFull: this.userForcedFull, summaryShown: this.summaryShown }
    );
    this.userForcedFull = flags.userForcedFull;
    if (!flags.userForcedFull) this.selectedFields = undefined;
    this.summaryShown = flags.summaryShown;
    if (historyReset) {
      this.history = new OperationHistory();
      this.lastModel = undefined;
      this.currentGroup = undefined;
      this.currentRank = 0;
      this.frameFile = nextFsPath;
      this.lastFrame = { frameIndex: 0, stepLabel: "", totalFrames: 1 };
      this.inFileTimeValues = undefined;
      // A different document gets its own tab dot, starting clean. Pending
      // clear-ups are left to expire: an old command's hook may still arrive
      // and must not clear the new document's history.
      this.markerSet = false;
    } else if (this.frameFile === undefined) {
      this.frameFile = nextFsPath;
    }
    this.ptController?.dispose();
    this.document = document;
    this.fsPath = nextFsPath;
    this.fileName = sessionFileName(nextFsPath);
    // A late-bound shell (the empty preview) is already ready: deliver what waited for this file.
    queueMicrotask(() => this.flushPending());
    void bindSessionFileState(nextFsPath);
    this.rerenderFn = ops.rerender;
    this.exportCtxFn = ops.exportCtx;
    this.revertFn = ops.revert;
    this.deps.recents.record(nextFsPath);
    // A same-file re-bind keeps the save point: the history object is the same
    // one the reporter compares against, so recreating it would claim every
    // applied op was unsaved.
    if (!sameFile || !this.docInfo) {
      this.docInfo = new DocumentInfoReporter(nextFsPath, this.history, (m) => {
        if (!this.disposed) void this.deps.panel.webview.postMessage(m);
      });
    }
    this.ptController = new PtController(
      nextFsPath,
      () => this.lastModel,
      (m) => {
        if (!this.disposed) void this.deps.panel.webview.postMessage(m);
      },
      this.deps.runs
    );
    this.opRunner = createOpRunner({
      history: this.history,
      webviewPanel: this.deps.panel,
      getLastModel: () => this.lastModel,
      isDisposed: () => this.disposed,
      rerender: (o) => this.rerenderFn?.(o) ?? Promise.resolve(),
      onHistoryChanged: () => this.markDirty(),
      meshFsPath: nextFsPath,
    });
    document.hooks = this.makeHooks();
    this.ptInitialized = false;
    previewLinks.rebind(this.linkMember);
  }

  /** Own an extra disposable (watchers, subscriptions) for the panel's lifetime. */
  public track(disposable: vscode.Disposable): void {
    this.disposables.push(disposable);
  }

  /**
   * Reconciles the tab's unsaved marker and the document chip with the save
   * point.
   *
   * The chip recomputes from the applied prefix on every call. VS Code's tab
   * dot is a content-change latch with no public API to clear it, so when the
   * history returns exactly to the save point this asks the revert command to
   * clear it; `makeHooks().revert` turns that one call into a no-op, so the
   * redo tail survives and the file is not re-read. A manual File ▸ Revert
   * File never carries that token and keeps the full reset.
   */
  public markDirty(): void {
    const clean = this.docInfo ? this.docInfo.isClean() : this.history.appliedCount() === 0;
    if (this.document && this.deps.tabMarker) {
      switch (tabMarkerAction(clean, this.markerSet)) {
        case "set":
          this.markerSet = true;
          this.deps.onDirty(this.document);
          break;
        case "clear":
          void this.clearTabMarker();
          break;
      }
    } else if (this.document) {
      // The empty shell draws its own title dot from the same save point;
      // always hand it the current state so an undo back to clean clears it.
      this.deps.onDirty(this.document);
    }
    this.docInfo?.sync();
    this.postHistoryState();
  }

  /** Emits the additive `historyState` embedder event (roadmap item 73b). */
  public postHistoryState(): void {
    if (this.disposed) return;
    const st = this.history.state();
    this.postRaw(
      buildHistoryState({
        canUndo: st.canUndo,
        canRedo: st.canRedo,
        undoLabel: st.canUndo ? st.ops[st.cursor - 1]?.label : undefined,
        redoLabel: st.canRedo ? st.ops[st.cursor]?.label : undefined,
        appliedCount: st.cursor,
        undoneCount: st.ops.length - st.cursor,
      }) as unknown as Record<string, unknown>
    );
  }

  /**
   * Handles additive embedder-contract messages (`getCommandCatalogue`,
   * `getHistoryState`, `invokeCommand`); returns true when handled.
   */
  public handleEmbedderMessage(msg: Record<string, unknown>): boolean {
    if (!msg || typeof msg.type !== "string") return false;
    if (msg.type === "getCommandCatalogue") {
      const st = this.history.state();
      const commands = buildCommandCatalogue(
        {
          hasModel: Boolean(this.lastModel),
          canUndo: st.canUndo,
          canRedo: st.canRedo,
          hasHistory: st.ops.length > 0,
          isBusy: this.opRunner?.busy() ?? false,
        },
        MENU_ACTION_COMMANDS
      );
      this.postRaw({
        type: "commandCatalogue",
        version: EMBEDDER_PROTOCOL_VERSION,
        requestId: msg.requestId,
        commands,
      });
      return true;
    }
    if (msg.type === "getHistoryState") {
      this.postHistoryState();
      return true;
    }
    if (msg.type === "invokeCommand") {
      const id = typeof msg.id === "string" ? msg.id : "";
      const args =
        msg.args && (typeof msg.args === "object" || typeof msg.args === "string")
          ? (msg.args as Record<string, unknown> | string)
          : undefined;
      const resolved = resolveEmbedderCommandInvocation(id, args, MENU_ACTION_COMMANDS);
      if (!resolved.ok) {
        this.postRaw({
          type: "commandResult",
          cmdId: msg.requestId,
          ok: false,
          message: resolved.error,
        });
        return true;
      }
      if ("menuAction" in resolved) {
        void vscode.commands.executeCommand(resolved.commandId);
        return true;
      }
      const action = resolved.action;
      if (action.kind === "op") {
        if (this.opRunner) void this.opRunner.applyOperation(action.message);
        else this.postRaw({ type: "embedderInvoke", action });
      } else if (action.kind === "post" && action.message.type === "opUndo") {
        this.doUndo();
      } else if (action.kind === "post" && action.message.type === "opRedo") {
        this.doRedo();
      } else {
        this.postRaw({ type: "embedderInvoke", action });
      }
      return true;
    }
    return false;
  }

  /**
   * Ask VS Code to clear its content-change dot by running its own revert
   * command. The command addresses the active group's active editor (and an
   * Open Editors multi-selection when that list has focus), so the panel is
   * brought forward first and the command is skipped unless it is the active
   * editor: reverting somebody else's editor is worse than a stale dot.
   */
  private async clearTabMarker(): Promise<void> {
    if (this.markerClearInFlight) {
      // A redo marked the tab again before the first command settled; its dot
      // has to be cleared too, once the first revert round-trip is done.
      this.markerClearQueued = true;
      return;
    }
    if (this.disposed || !this.document) return;
    this.markerClearInFlight = true;
    this.markerClearQueued = false;
    let sent = false;
    try {
      this.deps.panel.reveal(this.deps.panel.viewColumn, false);
      if (!(await this.panelBecameActive())) return;
      // The command clears the dot and only then asks this document to
      // revert (over a later RPC), so the token must exist before it runs.
      this.beginMarkerClear();
      sent = true;
      await vscode.commands.executeCommand("workbench.action.files.revert");
    } catch {
      // The command is a workbench internal. If a host lacks it, keep the dot
      // and retry on the next history move rather than pretending it is clean.
    } finally {
      this.markerClearInFlight = false;
      const queued = this.markerClearQueued;
      this.markerClearQueued = false;
      if (sent && !this.disposed && this.document && this.docInfo && !this.docInfo.isClean()) {
        // An edit that landed while the command was in flight must keep its dot.
        this.markerSet = true;
        this.deps.onDirty(this.document);
      } else if (queued && !this.disposed && this.document && this.markerSet) {
        void this.clearTabMarker();
      }
    }
  }

  /** Wait briefly for a reveal to reach the workbench; false = not ours. */
  private async panelBecameActive(): Promise<boolean> {
    if (this.deps.panel.active) return true;
    for (let i = 0; i < 20; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 10));
      if (this.disposed) return false;
      if (this.deps.panel.active) return true;
    }
    return this.deps.panel.active;
  }

  private beginMarkerClear(): void {
    const revision = ++this.markerClearRevision;
    this.pendingMarkerClears.add(revision);
    const timer = setTimeout(() => {
      this.pendingMarkerClears.delete(revision);
      this.markerClearTimers.delete(revision);
    }, 1500);
    this.markerClearTimers.set(revision, timer);
  }

  /**
   * Consume one pending clean-up revision. The provider's revert hook calls
   * this; only a call made while a command is in flight is the no-op variant.
   * The expiry timer covers a command that never reached this document.
   */
  private takeMarkerCleanup(): boolean {
    if (this.pendingMarkerClears.size === 0) return false;
    const [revision] = this.pendingMarkerClears;
    this.pendingMarkerClears.delete(revision);
    const timer = this.markerClearTimers.get(revision);
    if (timer) clearTimeout(timer);
    this.markerClearTimers.delete(revision);
    return true;
  }

  /** Relays the process-wide engine activity to this panel only. */
  public postEngineStatus(): void {
    if (this.disposed) return;
    const m: EngineStatusMessage = { type: "engineStatus", state: engineState() };
    void this.deps.panel.webview.postMessage(m);
  }

  /** Sends the problemtype catalog + saved case once per bound file. */
  public ensurePt(): void {
    if (this.ptInitialized) return;
    this.ptInitialized = true;
    void this.ptController?.refresh();
  }

  /** Acquires the shared Flowgraph server and seeds it from the current case. */
  public async startFlowgraph(): Promise<void> {
    try {
      const endpoint = await this.deps.flowgraph.acquire();
      this.flowgraphAcquired = true;
      if (this.disposed) {
        this.deps.flowgraph.release();
        this.flowgraphAcquired = false;
        return;
      }
      void this.deps.panel.webview.postMessage({
        type: "flowgraphReady",
        url: endpoint.url,
        origin: endpoint.origin,
      });
      const json = await this.ptController?.getProjectParametersJson();
      if (json && !this.disposed) {
        void this.deps.panel.webview.postMessage({ type: "flowgraphLoadParams", json });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!this.disposed) {
        void this.deps.panel.webview.postMessage({ type: "flowgraphError", message });
      }
    }
  }

  /** Releases the shared Flowgraph server when held. */
  public stopFlowgraph(): void {
    if (this.flowgraphAcquired) {
      this.deps.flowgraph.release();
      this.flowgraphAcquired = false;
    }
  }

  /** Undo one op and re-render; a clamped cursor is a no-op. */
  public doUndo(): void {
    this.history.undo();
    this.markDirty();
    void this.rerenderFn?.();
  }

  /**
   * Redo one op and re-render, recording when the crossed op quietly became a
   * noop against a base that changed under it (a watcher tick, a timeline
   * step) instead of leaving the row looking applied.
   */
  public doRedo(): void {
    const before = this.history.appliedCount();
    this.history.redo();
    if (this.history.appliedCount() === before) return;
    this.markDirty();
    const crossed = this.history.appliedCount() - 1;
    void this.rerenderFn?.({
      onOutcome: (index, rec, out) => {
        if (index !== crossed) return;
        this.history.noteStatus(index, out.noop ? "noop" : "applied", out.message);
        if (out.noop) {
          void vscode.window.showWarningMessage(
            out.message ?? t("\"{label}\" no longer applies here; nothing changed.", { label: OP_LABELS[rec.op] })
          );
        }
      },
    });
  }

  /**
   * What the custom-editor lifecycle and the undo/redo commands see. Kept on
   * the session — not duplicated per provider — and deliberately left in place
   * on dispose: closing a dirty tab calls `saveCustomDocument` during teardown,
   * and nothing here needs a live webview.
   */
  public makeHooks(): MeshEditorHooks {
    return {
      ops: () => this.history.appliedOps(),
      save: async () => {
        const ctx = this.exportCtxFn?.();
        const wrote = ctx ? await saveMesh(ctx, this.deps.context) : false;
        if (wrote) {
          this.docInfo?.markSaved();
          this.markerSet = false;
        }
        return wrote;
      },
      saveAs: async (destination) => {
        const ctx = this.exportCtxFn?.();
        return ctx ? saveMeshToPath(ctx, destination.fsPath) : false;
      },
      revert: async () => {
        if (this.takeMarkerCleanup()) {
          // VS Code's own revert command, run only to clear its content-change
          // latch: the document is already at the save point, so keep the
          // history (and any redo tail) and do not re-read the file.
          this.markerSet = this.docInfo ? !this.docInfo.isClean() : false;
          return;
        }
        this.history.clear();
        this.docInfo?.markReverted();
        this.markerSet = false;
        await this.revertFn?.();
      },
      undo: () => this.doUndo(),
      redo: () => this.doRedo(),
    };
  }

  /** Tears down the file-scoped controllers and every tracked disposable. */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    liveSessions.delete(this);
    for (const timer of this.markerClearTimers.values()) clearTimeout(timer);
    this.markerClearTimers.clear();
    this.pendingMarkerClears.clear();
    this.stopFlowgraph();
    this.ptController?.dispose();
    this.engineOff();
    this.linkOff();
    this.windTunnel.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
