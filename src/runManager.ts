import { convertRunResults, savedExportSettings } from "./resultExportHost";
import { describeResultExport, shouldAutoExport } from "./problemtype/resultExport";
import { discoverOutputs } from './problemtype/outputDiscovery';
import { solverArgv } from './problemtype/threadControl';
import { readConvergenceSummary } from './problemtype/convergenceFile';
import { MonitorRefreshThrottle } from './problemtype/monitorRefresh';
import { evaluateMonitors, readMonitors } from './problemtype/monitorsFile';
import { readOptimizationSummary } from './problemtype/optimization/summaryLogFile';
/**
 * The run registry: the one place that knows which Kratos solves are in flight.
 *
 * It lives here rather than in `PtController` for a structural reason — a run
 * outlives the panel that started it, while a `PtController` is created per
 * panel and disposed with it. Ownership therefore mirrors `FlowgraphController`
 * exactly: constructed in `extension.ts`, pushed onto `context.subscriptions`,
 * and injected into the provider.
 *
 * Everything decision-shaped lives below the vscode line in
 * `problemtype/runCore.ts` / `runFile.ts` / `runProcess.ts`, which are
 * unit-tested. This file is deliberately plumbing: registry bookkeeping, Output
 * channels, a `vtk_output/` watcher and one change event.
 */

import * as fs from "node:fs";
import { t } from "./parser/i18n/runtime";
import * as path from "node:path";
import * as vscode from "vscode";

import {
  LaunchMode,
  RunRecord,
  caseKeyFor,
  displayCommand,
  isLive,
  latestResultFile,
  stopMessage,
  windowCloseAction,
} from "./problemtype/runCore";
import { runFilePath, runLogPath, launchFilePath } from "./problemtype/caseFile";
import { parseRunJson, reconcileStatus, serializeRun, sidecarFromRecord } from "./problemtype/runFile";
import {
  collectExecutionArtifacts,
  executionReceiptForRun,
  readExecution,
  writeExecution,
  type OwnedRun,
} from "./problemtype/runReceiptWriter";
import { RunHandle, isPidAlive, processStartTicks, spawnRun, stopPid, stopRungFromOutcome } from "./problemtype/runProcess";
import {
  GUARD_TICK_MS,
  GuardSettings,
  evaluateGuards,
  guardStopSentence,
  plateauSeriesFromMonitorResults,
  readResidualSeries,
} from "./problemtype/runGuards";
import { PreparedStopSentinel, prepareStopSentinel, removeStopFile, writeStopFile } from "./problemtype/stopSentinel";
import { RUN_SIDECAR_INDEX_KEY } from "./problemtype/runReceipt";
import { parseRecentList } from "./recentMeshesCore";
import { preparedApplications, preparedPythonModules } from "./problemtype/preparation";
import { probeKratosApplications } from "./problemtype/kratosAppProbe";
import { describeMissingApplications } from "./problemtype/applications";

/** Keep a bounded tail of output in memory for the row tooltip. */
const TAIL_LINES = 500;

/** The owner a run started by this window records in its execution receipt. */
const RECEIPT_OWNER = "extension";

export interface RunRequest {
  threads?: number;
  meshFsPath: string;
  problemtypeId?: string;
  caseDir: string;
  stem: string;
  python: string;
  /** computeKratosEnv's DELTA — runProcess spreads process.env over it. */
  envDelta: Record<string, string>;
  launchMode: LaunchMode;
  scriptName?: string;
  /**
   * The id to register this run under. An isolated run must KNOW its id before
   * `start()` — its workspace is planned and snapshotted first — so the caller
   * allocates it with `allocateRunId()`. Absent: the manager allocates one.
   */
  runId?: string;
  /** The per-run workspace this run executes in (problemtype/runWorkspace.ts). */
  runDirectory?: string;
  /**
   * The source mesh an isolated run was snapshotted from. It is the CASE's
   * identity: `activeFor`/`latestFor` and the sidebar's status line stay keyed
   * to it, while `meshFsPath`/`caseDir` are the executed snapshot.
   */
  sourceMeshFsPath?: string;
  /**
   * Automatic stops for this run (roadmap item 104): a wall-clock limit, a
   * divergence watchdog and a plateau stop. Absent means no guard is armed;
   * when absent the settings below are consulted instead.
   */
  guards?: GuardSettings;
}

export interface RunPreflight {
  allowed: boolean;
  reason?: string;
  threads?: number;
}

interface LiveRun {
  handle?: RunHandle;
  terminal?: vscode.Terminal;
  tail: string[];
}

export class RunManager implements vscode.Disposable {
  private readonly records: RunRecord[] = [];
  private readonly live = new Map<string, LiveRun>();
  /** Where a detached run tees its output, by run id — see startSpawned. */
  private readonly logFiles = new Map<string, string>();
  /** Cooperative-stop wiring for runs whose script honours it. */
  private readonly sentinels = new Map<string, PreparedStopSentinel>();
  private readonly channels = new Map<string, vscode.OutputChannel>();
  private readonly watchers = new Map<string, vscode.FileSystemWatcher>();
  private readonly emitter = new vscode.EventEmitter<void>();
  private readonly capabilityEmitter = new vscode.EventEmitter<boolean>();
  private counter = 0;
  private startGuard?: (meshFsPath: string, problemtypeId?: string, force?: boolean) => Promise<RunPreflight>;

  readonly onDidChange = this.emitter.event;
  readonly onDidRequestCapabilityRefresh = this.capabilityEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  /** KKSS can attach a read-only capability check; standalone extension use remains unchanged. */
  setStartGuard(guard?: (meshFsPath: string, problemtypeId?: string, force?: boolean) => Promise<RunPreflight>): void {
    this.startGuard = guard;
  }

  async checkStart(meshFsPath: string, problemtypeId?: string, force = false): Promise<RunPreflight> {
    if (!this.startGuard) return { allowed: true };
    try {
      return await this.startGuard(path.resolve(meshFsPath), problemtypeId, force);
    } catch (error) {
      return { allowed: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  requestCapabilityRefresh(force = false): void {
    this.capabilityEmitter.fire(force);
  }

  list(): RunRecord[] {
    return [...this.records].reverse(); // newest first
  }

  /**
   * Allocates the next registry id. Public because an isolated run must plan
   * its workspace — and snapshot its inputs — BEFORE `start()`, so it needs
   * the id up front; the format stays the manager's business.
   */
  allocateRunId(): string {
    return `${Date.now().toString(36)}-${++this.counter}`;
  }

  get(id: string): RunRecord | undefined {
    return this.records.find((r) => r.id === id);
  }

  /** The live run for a case, if any — what a panel's status line reflects. */
  activeFor(caseKey: string): RunRecord | undefined {
    return [...this.records].reverse().find((r) => r.caseKey === caseKey && isLive(r));
  }

  /** The most recent run for a case, live or not. */
  latestFor(caseKey: string): RunRecord | undefined {
    return [...this.records].reverse().find((r) => r.caseKey === caseKey);
  }

  /** Live runs sharing a directory — they share ProjectParameters.json. */
  liveInDir(caseDir: string): RunRecord[] {
    return this.records.filter((r) => r.caseDir === caseDir && isLive(r));
  }

  // ---- lifecycle ----------------------------------------------------------

  async start(req: RunRequest): Promise<RunRecord | undefined> {
    const meshFsPath = path.resolve(req.meshFsPath);
    const sourceMeshFsPath = req.sourceMeshFsPath ? path.resolve(req.sourceMeshFsPath) : undefined;
    // The capability check is about the CASE, not the snapshot it runs in.
    const preflight = await this.checkStart(sourceMeshFsPath ?? meshFsPath, req.problemtypeId, true);
    if (!preflight.allowed) {
      const reason = preflight.reason ?? t("The configured simulation environment is unavailable.");
      vscode.window.showErrorMessage(t("Run unavailable: {reason}", { reason }));
      return undefined;
    }
    // The applications the case needs, recorded at generation; a probe that
    // cannot answer lets the launch proceed to the driver's own check.
    const applications = preparedApplications(req.caseDir);
    const pythonModules = preparedPythonModules(req.caseDir);
    if (applications || pythonModules) {
      const probe = await probeKratosApplications({
        python: req.python,
        envDelta: req.envDelta,
        applications: applications ?? [],
        modules: pythonModules ?? [],
        cwd: req.caseDir,
      });
      if (probe.missing.length > 0) {
        vscode.window.showErrorMessage(t("Run unavailable: {reason}", { reason: describeMissingApplications(probe.missing) }));
        return undefined;
      }
    }
    const caseKey = caseKeyFor(sourceMeshFsPath ?? meshFsPath, process.platform);
    const script = req.scriptName ?? "MainKratos.py";

    // Same case already running IN THIS FOLDER: generating has just overwritten
    // the files it is reading, so offer to replace it rather than race. An
    // isolated run has its own workspace and touches nothing the earlier run
    // reads, so two of them may overlap by design.
    const mine = this.activeFor(caseKey);
    if (mine && mine.caseDir === req.caseDir) {
      const restartLabel = t("Stop and restart");
      const choice = await vscode.window.showWarningMessage(
        t("A run for \"{stem}\" is already active. Its case files have just been regenerated underneath it.", { stem: req.stem }),
        { modal: true },
        restartLabel
      );
      if (choice !== restartLabel) return undefined;
      await this.stop(mine.id);
    }
    // A run this session did not start — the MCP server's `case_run`. It is not
    // in the registry, so without this check we would overwrite its sidecar and
    // destroy the only record of its pid, leaving it running, invisible and
    // unstoppable. An isolated workspace is fresh, so this only ever finds a
    // sidecar where the run actually executes.
    const foreign = this.foreignLiveRun(meshFsPath);
    if (foreign) {
      const who = foreign.launchedBy === "mcp" ? t("an MCP client") : t("another window");
      const runAnyway = t("Run anyway");
      const choice = await vscode.window.showWarningMessage(
        t("A run for \"{stem}\" started by {who} may still be active{pid}. Starting another will replace its status record.", {
          stem: req.stem, who,
          pid: foreign.pid !== undefined ? t(" (pid {pid})", { pid: foreign.pid }) : "",
        }),
        { modal: true },
        runAnyway
      );
      if (choice !== runAnyway) return undefined;
    }
    // A DIFFERENT case in the same folder: they share ProjectParameters.json,
    // MainKratos.py and vtk_output/. Name it rather than silently interleave.
    const neighbours = this.liveInDir(req.caseDir).filter((r) => r.caseKey !== caseKey);
    if (neighbours.length > 0) {
      const names = neighbours.map((r) => r.stem).join(", ");
      const choice = await vscode.window.showWarningMessage(
        t("{names} is already running in this folder. Both cases share ProjectParameters.json, MainKratos.py and vtk_output/.", { names }),
        t("Run anyway"),
        t("Cancel")
      );
      if (choice !== t("Run anyway")) return undefined;
    }

    const argv = solverArgv(req.python, script, req.threads ?? preflight.threads);
    const id = req.runId ?? this.allocateRunId();
    const record: RunRecord = {
      id,
      caseKey,
      meshFsPath,
      ...(sourceMeshFsPath ? { sourceMeshFsPath } : {}),
      ...(req.runDirectory
        ? {
            runDirectory: path.resolve(req.runDirectory),
            // The receipt's owning request. A run this window starts owns its
            // request under the run id; `case_run` lets its caller name one, and
            // the sidecar carries whichever was used so a later reader of the
            // receipt can echo it (see parser/plot/runs.ts).
            requestId: id,
            ownerId: RECEIPT_OWNER,
          }
        : {}),
      caseDir: req.caseDir,
      stem: req.stem,
      argv,
      launchMode: req.launchMode,
      startedAt: Date.now(),
      status: "starting",
    };
    // The cooperative stop is for runs we spawn: a terminal gives us no handle
    // to wait on, so it keeps its disposal semantics.
    if (req.launchMode !== "terminal") {
      const prepared = prepareStopSentinel({
        meshFsPath,
        caseDir: req.caseDir,
        scriptName: script,
        runId: record.id,
      });
      if (prepared) {
        record.stopSentinel = prepared.file;
        this.sentinels.set(record.id, prepared);
      }
    }
    this.records.push(record);
    // An isolated run's receipt exists before the child does, so a crash here
    // reads as a dispatch in progress rather than as output nobody owns.
    this.openReceipt(record);
    this.rememberSidecar(meshFsPath);

    if (req.launchMode === "terminal") this.startInTerminal(record, req);
    else this.startSpawned(record, req);

    this.watchOutput(record);
    // Guards are explicit per run, or fall back to the workspace settings so a
    // user can arm them once for every run they start here.
    const guards = req.guards ?? this.guardDefaults();
    if (guards) {
      record.guards = guards;
      this.writeSidecar(record);
      this.startGuardTimer(record.id);
    }
    this.changed();
    return record;
  }

  private startSpawned(record: RunRecord, req: RunRequest): void {
    const channel = this.channelFor(record);
    channel.appendLine(`\n=== ${new Date(record.startedAt).toLocaleString()} — ${displayCommand(record.argv, process.platform)}`);
    channel.appendLine(`    cwd: ${record.caseDir}`);
    const state: LiveRun = { tail: [] };
    this.live.set(record.id, state);

    const append = (chunk: string): void => {
      channel.append(chunk);
      for (const line of chunk.split(/\r?\n/)) {
        if (!line.trim()) continue;
        state.tail.push(line);
        if (state.tail.length > TAIL_LINES) state.tail.shift();
        record.progress = { ...record.progress, lastLine: line };
      }
    };

    // Opt-out: a detached child survives the window, so it must not be killed.
    const detached = !this.stopOnWindowClose();
    // A detached run cannot keep streaming into the Output channel: those are
    // pipes owned by this host, and the first print after the window closes
    // would kill the solver with EPIPE. Tee to a file instead — the same shape
    // the MCP server uses for the runs it deliberately does not own.
    const logFile = detached ? runLogPath(record.meshFsPath) : undefined;
    if (logFile) {
      this.logFiles.set(record.id, logFile);
      append(
        `kratos.run.stopOnWindowClose is off, so this run is detached and its ` +
          `output is appended to ${logFile} rather than streamed here.\n`
      );
    }
    const prepared = this.sentinels.get(record.id);
    const handle = spawnRun({
      argv: record.argv,
      cwd: record.caseDir,
      envDelta: { ...req.envDelta, ...(prepared?.env ?? {}) },
      ...(prepared ? { stopSentinel: prepared.sentinel } : {}),
      detached,
      ...(logFile ? { logFile, unref: true } : { onStdout: append, onStderr: append }),
    });
    state.handle = handle;
    record.pid = handle.pid;
    record.status = "running";
    this.writeSidecar(record);
    void this.settleReceipt(record);
    this.changed();

    void handle.exited.then((exit) => {
      record.endedAt = Date.now();
      record.exitCode = exit.exitCode;
      record.signal = exit.signal;
      if (exit.reason === "spawn-error") {
        record.status = "failed";
        // The most common real failure is a wrong kratos.pythonPath; keeping
        // the OS message is what makes it diagnosable from the row.
        record.message = `Could not start ${record.argv[0]}: ${exit.message ?? "unknown error"}`;
        channel.appendLine(`\n[failed to start] ${record.message}`);
      } else if (record.stopRequested || this.sidecarStop(record).requested) {
        // The latch, not the exit code: a run the user stopped must never wear
        // a failure badge.
        record.status = "cancelled";
        // Our own ladder knows its rung; a stop issued from outside (the MCP
        // `case_stop`) left its rung on disk.
        record.stopRung = handle.stopRung ?? this.sidecarStop(record).rung;
        // The guard may likewise have been latched by another process, so the
        // disk wins over memory when memory has none.
        record.stopGuard = record.stopGuard ?? this.sidecarGuard(record);
        record.message = record.stopGuard
          ? `${stopMessage(record.stopRung)} ${guardStopSentence(record.stopGuard)}`
          : stopMessage(record.stopRung);
        channel.appendLine(`\n[stopped${record.stopRung ? ` via ${record.stopRung}` : ""}]`);
      } else if (exit.exitCode === 0) {
        record.status = "finished";
        channel.appendLine(`\n[finished] exit 0`);
      } else {
        record.status = "failed";
        record.message = exit.signal
          ? `Ended on signal ${exit.signal}.`
          : `Exited with code ${exit.exitCode}.`;
        channel.appendLine(`\n[failed] ${record.message}`);
      }
      this.live.delete(record.id);
      this.sentinels.get(record.id)?.remove();
      this.sentinels.delete(record.id);
      this.stopGuardTimer(record.id);
      this.writeSidecar(record);
      this.stopMonitors(record.id, record);
      this.refreshProgress(record);
      // Terminal: the receipt freezes its artifact revisions, exactly as the
      // MCP server freezes the ones it observed.
      void this.settleReceipt(record);
      this.changed();
      this.autoConvertResults(record, channel);
    });
  }

  /**
   * A finished run is converted to the formats the case asked for (`output.exportFormats`).
   * Fire-and-forget: a conversion problem is reported in the run's Output channel and never
   * touches the run's status.
   */
  private autoConvertResults(record: RunRecord, channel: vscode.OutputChannel): void {
    const saved = savedExportSettings(record.meshFsPath);
    if (!shouldAutoExport(record.status, saved.formats)) return;
    channel.appendLine(`[convert] ${saved.formats.join(", ")}…`);
    void convertRunResults(record.meshFsPath, saved.formats, saved.folder).then(({ outcome, error }) => {
      channel.appendLine(outcome ? `[convert] ${describeResultExport(outcome)}` : `[convert failed] ${error}`);
      for (const w of outcome?.warnings ?? []) channel.appendLine(`[convert] warning: ${w}`);
    });
  }

  /**
   * Terminal mode: the run is tracked, not owned. The launcher writes a
   * `.kratoslaunch.json` claim beside the case (the only channel a terminal
   * reliably inherits), and the generated driver adopts it on start: a start
   * record with its own pid goes into `<stem>.kratosrun.json`, whose watcher
   * then reports running state, progress and the convergence row. The
   * cooperative stop rung below works off the same file the driver watches.
   */
  private startInTerminal(record: RunRecord, req: RunRequest): void {
    const name = `Kratos: ${record.stem}`;
    const terminal = vscode.window.createTerminal({
      name,
      cwd: record.caseDir,
      env: req.envDelta,
    });
    terminal.show();
    // The sentinel file, when the script honours it, is how a stop issued
    // from the runs view reaches a terminal run; the launch file carries it
    // to the driver because a terminal does not inherit our environment.
    // (argv may wrap the script in a -c bootstrap, so the script is the .py entry.)
    const scriptName = path.basename(record.argv.find((a) => a.endsWith(".py")) ?? "MainKratos.py");
    const prepared = prepareStopSentinel({
      meshFsPath: record.meshFsPath,
      caseDir: record.caseDir,
      scriptName,
      runId: record.id,
    });
    if (prepared) {
      record.stopSentinel = prepared.file;
      this.sentinels.set(record.id, prepared);
      try {
        fs.writeFileSync(
          launchFilePath(record.caseDir),
          JSON.stringify(
            {
              version: 1,
              runId: record.id,
              sidecar: runFilePath(record.meshFsPath),
              stopFile: prepared.file,
              stem: record.stem,
              meshFile: record.meshFsPath,
              argv: record.argv,
              launchedBy: "extension",
            },
            null,
            2
          ) + "\n"
        );
      } catch {
        // A read-only case folder keeps today's detached behaviour.
      }
    }
    terminal.sendText(displayCommand(record.argv, process.platform));
    // The handle is KEPT this time — the old code looked terminals up by name
    // globally, which collided across directories.
    this.live.set(record.id, { terminal, tail: [] });
    record.status = "detached";
    record.message = prepared
      ? `Running in terminal "${name}" — its driver reports back here shortly.`
      : `Running in terminal "${name}" — status is not tracked in this mode.`;
    this.writeSidecar(record);
    void this.settleReceipt(record);
  }

  async stop(id: string): Promise<void> {
    const record = this.get(id);
    if (!record || !isLive(record)) return;
    // Latch BEFORE signalling so the exit handler can tell a deliberate stop
    // from a crash.
    record.stopRequested = true;
    const state = this.live.get(id);
    if (state?.handle) {
      // Persist the latch before signalling, not just in memory: another
      // process (the MCP server's case_status) may read this file while the
      // stop is in flight, and it is the only record of intent that survives a
      // window reload.
      this.writeSidecar(record);
      state.handle.stop();
      return;
    }
    if (state?.terminal) {
      // A driver-maintained terminal run stops through its own stop file —
      // disposing the terminal would orphan the solver one line above the
      // record that still says it is running. Only an untracked terminal
      // keeps the old dispose semantics.
      let tracked = false;
      try {
        tracked =
          parseRunJson(fs.readFileSync(runFilePath(record.meshFsPath), "utf8")).sidecar?.selfReported === true;
      } catch {
        tracked = false;
      }
      if (!tracked) {
        state.terminal.dispose();
        this.live.delete(id);
        this.stopGuardTimer(id);
        record.status = "cancelled";
        record.endedAt = Date.now();
        record.message = "The terminal was disposed; the process may have survived it.";
        this.writeSidecar(record);
        void this.settleReceipt(record);
        this.changed();
        return;
      }
    }
    // A driver-maintained terminal run (roadmap item 70): this window owns no
    // handle and must not signal a pid it did not start — pids get reused.
    // Only the cooperative rung is offered, and only when the script honours
    // it; anything else is refused with the reason, never a bare signal.
    // Reached both for adopted runs and for tracked terminals launched here
    // (whose terminal handle stays open so the finalization stays visible).
    {
      let fresh: ReturnType<typeof parseRunJson>["sidecar"] | undefined;
      try {
        fresh = parseRunJson(fs.readFileSync(runFilePath(record.meshFsPath), "utf8")).sidecar;
      } catch {
        fresh = undefined;
      }
      if (fresh?.selfReported === true) {
        this.writeSidecar(record);
        const stopFile = fresh.stopSentinel ?? record.stopSentinel;
        if (stopFile) {
          try {
            writeStopFile(stopFile, fresh.runId);
          } catch {
            record.message = "The stop file could not be written, so nothing was asked to stop.";
            this.changed();
            return;
          }
          // A guard tick already wrote the reason; a manual stop states the rung.
          if (!record.stopGuard) record.message = "Stop requested — the solver finalizes at the next step.";
          this.changed();
          return;
        }
        record.message =
          "This terminal run's script does not honour the cooperative stop file, so it cannot be stopped from here. Stop it in its own terminal.";
        this.changed();
        return;
      }
    }
    // Adopted from a sidecar without driver maintenance: we have a pid but no
    // handle. Use the same ladder RunHandle.stop uses — this used to SIGKILL
    // immediately, which threw away the SIGINT rung that lets python close its
    // last result file cleanly. The cooperative rung is offered only when the
    // run was launched with a script that honours it (the sidecar says so).
    // Driver-maintained terminal runs return above and never reach a signal.
    this.writeSidecar(record);
    if (record.pid !== undefined) {
      const file = record.stopSentinel;
      const runId = record.id.replace(/^restored-/, "");
      const outcome = await stopPid(record.pid, {
        ...(file ? { sentinel: { write: () => writeStopFile(file, runId) } } : {}),
      });
      record.stopRung = stopRungFromOutcome(outcome);
      // Same as caseStop: the ladder is over, so the request file is no longer needed.
      if (file) removeStopFile(file);
    }
    record.status = "cancelled";
    record.message = record.stopGuard
      ? `${stopMessage(record.stopRung)} ${guardStopSentence(record.stopGuard)}`
      : stopMessage(record.stopRung);
    record.endedAt = Date.now();
    this.writeSidecar(record);
    this.stopGuardTimer(record.id);
    this.stopMonitors(record.id, record);
    void this.settleReceipt(record);
    this.changed();
  }

  /** Synchronous, for dispose() — which cannot await, so there is no ladder. */
  private stopAll(): void {
    // The decision is windowCloseAction's, not this loop's: it used to be
    // spelled here, unconditionally, so `kratos.run.stopOnWindowClose: false`
    // did nothing but change how the corpse was labelled.
    const action = windowCloseAction(this.stopOnWindowClose());
    for (const record of this.records) {
      if (!isLive(record)) continue;
      const state = this.live.get(record.id);
      if (!state?.handle) continue;
      if (!action.kill) {
        // Let it run. Deliberately writes NO sidecar — leaving the record
        // `running` with its pid is what lets reconcileStatus report the truth
        // from the OS next window instead of us guessing now.
        state.handle.release();
        continue;
      }
      record.status = action.status;
      record.message = action.message;
      record.endedAt = Date.now();
      this.writeSidecar(record);
      void this.settleReceipt(record);
      state.handle.kill();
    }
  }

  remove(id: string): void {
    const i = this.records.findIndex((r) => r.id === id);
    if (i < 0) return;
    const [record] = this.records.splice(i, 1);
    this.disposeWatcher(record.id);
    this.changed();
  }

  clearFinished(): void {
    for (const record of [...this.records]) {
      if (!isLive(record)) this.remove(record.id);
    }
  }

  showLog(id: string): void {
    const record = this.get(id);
    if (!record) return;
    const channel = this.channels.get(record.caseKey);
    if (channel) {
      channel.show(true);
      return;
    }
    // A detached/adopted run tees to a file rather than a channel.
    const log = runLogPath(record.meshFsPath);
    if (fs.existsSync(log)) {
      void vscode.window.showTextDocument(vscode.Uri.file(log), { preview: true });
      return;
    }
    vscode.window.showInformationMessage(t("No captured output for \"{stem}\".", { stem: record.stem }));
  }

  // ---- progress -----------------------------------------------------------

  /**
   * Progress comes from `vtk_output/`, never from parsing solver stdout: the
   * generated MainKratos.py prints nothing of its own, every line is upstream
   * Kratos Logger in a format we do not control, and its flush is time-based
   * (10 s) so a parsed bar would stall then jump. The directory listing works
   * identically for a spawned run, a terminal run and an adopted orphan.
   */
  private watchOutput(record: RunRecord): void {
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(record.caseDir, "**/*")
    );
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const schedule = (): void => {
      if (debounce) clearTimeout(debounce);
      // 500 ms, matching the VTK preview's own watcher: a solver writing a
      // burst of step files must not trigger a readdir per file.
      debounce = setTimeout(() => {
        this.refreshProgress(record);
        this.changed();
        this.monitorThrottle(record)?.request();
      }, 500);
    };
    watcher.onDidCreate(schedule);
    watcher.onDidChange(schedule);
    this.watchers.set(record.id, watcher);
    this.refreshProgress(record);
  }

  private refreshProgress(record: RunRecord): void {
    const outputs = discoverOutputs(record.caseDir);
    const latest = latestResultFile(outputs.results);
    // Convergence comes from the script's own versioned records, never from
    // stdout; a case with no monitor file simply has no summary.
    const convergence = readConvergenceSummary(record.caseDir, record.status);
    // An optimization case reports its iterations through the summary file
    // its optimization_parameters.json names; any other case has none.
    const optimization = readOptimizationSummary(record.caseDir, record.status);
    const { convergence: _stale, optimization: _staleOptimization, ...rest } = record.progress ?? {};
    record.progress = {
      ...rest,
      fileCount: outputs.results.length,
      stepLabel: latest?.step,
      ...(convergence ? { convergence } : {}),
      ...(optimization ? { optimization } : {}),
    };
  }

  private disposeWatcher(id: string): void {
    this.watchers.get(id)?.dispose();
    this.watchers.delete(id);
    this.stopGuardTimer(id);
    this.stopMonitors(id);
  }

  // ---- live monitors (roadmap item 26) --------------------------------------

  private readonly monitorThrottles = new Map<string, { throttle: MonitorRefreshThrottle; abort: AbortController }>();

  /** The throttle for a run with saved monitors, created on first use; undefined when there is nothing to refresh. */
  private monitorThrottle(record: RunRecord): MonitorRefreshThrottle | undefined {
    const existing = this.monitorThrottles.get(record.id);
    if (existing) return existing.throttle;
    if (!isLive(record)) return undefined;
    const defs = readMonitors(record.sourceMeshFsPath ?? record.meshFsPath).parsed.monitors;
    if (defs.length === 0) return undefined;
    const abort = new AbortController();
    const throttle = new MonitorRefreshThrottle({
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      run: () => this.evaluateLiveMonitors(record, abort.signal),
    });
    this.monitorThrottles.set(record.id, { throttle, abort });
    return throttle;
  }

  private async evaluateLiveMonitors(record: RunRecord, signal: AbortSignal): Promise<void> {
    const defs = readMonitors(record.sourceMeshFsPath ?? record.meshFsPath).parsed.monitors;
    if (defs.length === 0 || signal.aborted) return;
    // The newest frame is left out by evaluateMonitors itself while the
    // latest run is not `finished`, so a file still being written never adds a row.
    const live = isLive(record);
    const evaluation = await evaluateMonitors(record.meshFsPath, defs, { signal });
    if (signal.aborted || !evaluation.available) return;
    record.progress = {
      ...(record.progress ?? {}),
      monitors: { saved: defs.length, frames: evaluation.savedFrames, live, summaries: evaluation.summaries },
    };
    this.changed();
  }

  /** Stops refreshing; a terminal run gets one last full evaluation when `final` is set. */
  private stopMonitors(id: string, final?: RunRecord): void {
    const entry = this.monitorThrottles.get(id);
    if (entry) {
      entry.throttle.stop();
      entry.abort.abort();
      this.monitorThrottles.delete(id);
    }
    if (final) {
      const finalAbort = new AbortController();
      void this.evaluateLiveMonitors(final, finalAbort.signal).catch(() => undefined);
    }
  }

  // ---- sidecar ------------------------------------------------------------

  private stopOnWindowClose(): boolean {
    return vscode.workspace.getConfiguration("kratos").get<boolean>("run.stopOnWindowClose", true);
  }

  /**
   * The workspace-level guard defaults (roadmap item 104): all off unless the
   * user arms them. A per-run `RunRequest.guards` overrides these entirely.
   */
  private guardDefaults(): GuardSettings | undefined {
    const config = vscode.workspace.getConfiguration("kratos");
    const wallClockLimitSeconds = config.get<number>("run.guardWallClockSeconds", 0);
    const divergenceFactor = config.get<number>("run.guardDivergenceFactor", 0);
    const windowFrames = config.get<number>("run.guardPlateauWindowFrames", 0);
    const tolerance = config.get<number>("run.guardPlateauTolerance", 0);
    const out: GuardSettings = {};
    if (typeof wallClockLimitSeconds === "number" && wallClockLimitSeconds > 0) {
      out.wallClockLimitSeconds = wallClockLimitSeconds;
    }
    if (typeof divergenceFactor === "number" && divergenceFactor > 1) out.divergenceFactor = divergenceFactor;
    if (
      Number.isInteger(windowFrames) &&
      windowFrames >= 2 &&
      typeof tolerance === "number" &&
      tolerance >= 0
    ) {
      out.plateau = { windowFrames, tolerance };
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }

  private readonly guardTimers = new Map<string, ReturnType<typeof setInterval>>();

  /** Arms the periodic guard check for a live guarded run; at most one timer per run. */
  private startGuardTimer(id: string): void {
    if (this.guardTimers.has(id)) return;
    this.guardTimers.set(
      id,
      setInterval(() => {
        void this.guardTick(id).catch(() => undefined);
      }, GUARD_TICK_MS)
    );
  }

  private stopGuardTimer(id: string): void {
    const timer = this.guardTimers.get(id);
    if (timer !== undefined) {
      clearInterval(timer);
      this.guardTimers.delete(id);
    }
  }

  /**
   * One guard tick: gathers the convergence tail and, when the plateau guard
   * is armed, the saved monitors' latest values, then stops through the
   * existing ladder when a guard fires. A run already asked to stop is left
   * alone — guards fire once.
   */
  private async guardTick(id: string): Promise<void> {
    const record = this.get(id);
    if (!record || !record.guards || !isLive(record) || record.stopRequested) {
      if (!record || !isLive(record)) this.stopGuardTimer(id);
      return;
    }
    let monitorSeries: (number | null)[][] = [];
    const plateau = record.guards.plateau;
    if (plateau) {
      try {
        const defs = readMonitors(record.sourceMeshFsPath ?? record.meshFsPath).parsed.monitors;
        if (defs.length === 0) return;
        const evaluation = await evaluateMonitors(record.meshFsPath, defs);
        if (!evaluation.available) return;
        monitorSeries = plateauSeriesFromMonitorResults(evaluation.results, plateau.windowFrames);
      } catch {
        return;
      }
    }
    const { fired, message } = evaluateGuards(record.guards, {
      nowMs: Date.now(),
      startedAtMs: record.startedAt,
      residuals: readResidualSeries(record.caseDir),
      monitorSeries,
    });
    if (!fired) return;
    // Latch BEFORE the ladder so the exit handler can tell a guard stop from
    // a crash — the same latch a manual stop uses.
    record.stopRequested = true;
    record.stopGuard = fired;
    record.message = message;
    this.writeSidecar(record);
    this.stopGuardTimer(id);
    await this.stop(id);
  }

  /** The receipt's owning request of an isolated run, or undefined for an in-folder one. */
  private receiptOwner(record: RunRecord): OwnedRun | undefined {
    if (!record.runDirectory || !record.requestId || !record.ownerId) return undefined;
    return { requestId: record.requestId, ownerId: record.ownerId, runDirectory: record.runDirectory };
  }

  private openReceipt(record: RunRecord): void {
    const owned = this.receiptOwner(record);
    if (!owned) return;
    try {
      writeExecution({
        version: 1,
        requestId: owned.requestId,
        ownerId: owned.ownerId,
        state: "dispatching",
        runDirectory: owned.runDirectory,
        meshPath: record.meshFsPath,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        artifacts: [],
      });
    } catch {
      // A read-only workspace must not break the run; a reader then reports the
      // sidecar without an owning receipt, which is the honest reading.
    }
  }

  /**
   * Writes this run's observed status into its execution receipt, freezing the
   * artifact revisions once it ended — the same contract the MCP server keeps,
   * through the same writer. Fire-and-forget: hashing the outputs must never
   * delay the row, and a failure leaves the receipt as it was, which makes a
   * reader report it unresolved rather than invent ownership.
   */
  private async settleReceipt(record: RunRecord): Promise<void> {
    const owned = this.receiptOwner(record);
    if (!owned) return;
    try {
      const current = readExecution(owned.runDirectory);
      if (!current) return;
      executionReceiptForRun(owned, record.meshFsPath, record.status, record.id, await collectExecutionArtifacts(current));
    } catch {
      /* The receipt keeps its last honest state. */
    }
  }

  private rememberSidecar(meshFsPath: string): void {
    const seen = this.context.workspaceState.get<string[]>(RUN_SIDECAR_INDEX_KEY, []);
    if (seen.includes(meshFsPath)) return;
    void this.context.workspaceState.update(RUN_SIDECAR_INDEX_KEY, [...seen, meshFsPath]);
  }

  /**
   * Did somebody else ask this run to stop?
   *
   * Read at exit, because a stop issued from OUTSIDE this process (the MCP
   * `case_stop` tool) can only leave its intent on disk. Without this the exit
   * handler would classify a deliberate stop as `failed`.
   */
  private sidecarStop(record: RunRecord): { requested: boolean; rung?: RunRecord["stopRung"] } {
    try {
      const { sidecar } = parseRunJson(fs.readFileSync(runFilePath(record.meshFsPath), "utf8"));
      if (sidecar?.runId !== record.id) return { requested: false };
      return { requested: sidecar.stopRequested === true, ...(sidecar.stopRung ? { rung: sidecar.stopRung } : {}) };
    } catch {
      return { requested: false };
    }
  }

  /** Which guard another process latched on disk, if any. */
  private sidecarGuard(record: RunRecord): RunRecord["stopGuard"] {
    try {
      const { sidecar } = parseRunJson(fs.readFileSync(runFilePath(record.meshFsPath), "utf8"));
      if (sidecar?.runId !== record.id) return undefined;
      return sidecar?.stopGuard;
    } catch {
      return undefined;
    }
  }

  /**
   * A live run recorded on disk that this session knows nothing about — i.e.
   * one the MCP server started.
   *
   * `activeFor`/`liveInDir` only consult the in-memory registry, so without
   * this an editor-side run would silently overwrite an MCP run's sidecar and
   * destroy the only record of its pid, leaving it invisible and unstoppable.
   */
  private foreignLiveRun(meshFsPath: string): { pid?: number; launchedBy: string } | undefined {
    try {
      const { sidecar } = parseRunJson(fs.readFileSync(runFilePath(meshFsPath), "utf8"));
      if (!sidecar) return undefined;
      if (this.records.some((r) => r.id === sidecar.runId)) return undefined;
      const alive = sidecar.pid !== undefined ? isPidAlive(sidecar.pid) : undefined;
      const startTicks = alive && sidecar.pid !== undefined ? processStartTicks(sidecar.pid) : undefined;
      const { status } = reconcileStatus(sidecar, alive, startTicks);
      // A live foreign run blocks a new one in the same folder — including a
      // driver-tracked terminal run verified as running, not just a maybe.
      if (status !== "detached" && status !== "running") return undefined;
      return { ...(sidecar.pid !== undefined ? { pid: sidecar.pid } : {}), launchedBy: sidecar.launchedBy };
    } catch {
      return undefined;
    }
  }

  private writeSidecar(record: RunRecord, launchedBy?: "extension" | "mcp" | "manual"): void {
    try {
      // Adopted runs keep the launcher their file names: a blind "extension"
      // here would relabel a driver-adopted manual run on the first stop latch.
      // Only a fresh sidecar (or an explicit caller) may set it. The same
      // applies to the driver-maintained fields: the in-memory record never
      // carries them, so a latch that rewrote the file from the record alone
      // would drop the trust marker and the pid-reuse check with it.
      let who = launchedBy;
      let prev: ReturnType<typeof parseRunJson>["sidecar"];
      try {
        prev = parseRunJson(fs.readFileSync(runFilePath(record.meshFsPath), "utf8")).sidecar;
      } catch {
        prev = undefined;
      }
      if (!who) who = prev?.launchedBy ?? "extension";
      const built = sidecarFromRecord(record, who, this.logFiles.get(record.id));
      fs.writeFileSync(
        runFilePath(record.meshFsPath),
        serializeRun({
          ...built,
          ...(prev?.selfReported === true ? { selfReported: true as const } : {}),
          ...(typeof prev?.pidStartTicks === "number" ? { pidStartTicks: prev.pidStartTicks } : {}),
        })
      );
    } catch {
      // A read-only folder must not break the run itself.
    }
  }

  /**
   * Re-read what this window launched before it was reloaded, plus anything a
   * tracked terminal run or a manual `python MainKratos.py` wrote since.
   *
   * A driver-maintained sidecar whose pid still belongs to its run IS adopted
   * as `running`: `reconcileStatus` trusts a live pid only together with the
   * start time the driver recorded, so a reused pid reads as `orphaned`,
   * never as a live run that is not ours.
   */
  restore(): void {
    const seen = this.context.workspaceState.get<string[]>(RUN_SIDECAR_INDEX_KEY, []);
    for (const meshFsPath of seen) {
      try {
        this.adoptSidecar(runFilePath(meshFsPath));
      } catch {
        continue;
      }
    }
    this.watchSidecarDirs();
    if (this.records.length > 0) this.changed();
  }

  /**
   * Re-reads the driver-maintained terminal runs' sidecars while their view is
   * live. The driver writes a final record on a normal exit or sentinel stop,
   * but a terminal killed from outside writes nothing; without this tick the
   * row would stay `running` until a reload even though the recorded pid is
   * gone. Reconciling through adoptSidecar turns that claim into `orphaned`.
   */
  reconcileLiveTerminals(): void {
    for (const record of [...this.records]) {
      if (!isLive(record) || record.launchMode !== "terminal") continue;
      try {
        this.adoptSidecar(runFilePath(record.meshFsPath));
      } catch {
        /* a half-written sidecar reads as absent on the next tick */
      }
    }
  }

  /** Folders a tracked terminal run could write a sidecar into. */
  private sidecarDirs(): string[] {
    const dirs = new Set<string>();
    for (const folder of vscode.workspace.workspaceFolders ?? []) dirs.add(folder.uri.fsPath);
    try {
      const recent = this.context.globalState.get<unknown>("recentMeshes");
      for (const r of parseRecentList(recent)) dirs.add(path.dirname(r.path));
    } catch {
      /* no recent meshes readable */
    }
    const seen = this.context.workspaceState.get<string[]>(RUN_SIDECAR_INDEX_KEY, []);
    for (const meshFsPath of seen) dirs.add(path.dirname(meshFsPath));
    for (const r of this.records) if (r.caseDir) dirs.add(r.caseDir);
    return [...dirs];
  }

  private readonly sidecarWatchDirs = new Set<string>();
  private readonly sidecarWatchers: vscode.Disposable[] = [];

  /** Watches every known case folder for driver-written sidecars (roadmap item 70). */
  private watchSidecarDirs(): void {
    for (const dir of this.sidecarDirs()) {
      if (this.sidecarWatchDirs.has(dir)) continue;
      this.sidecarWatchDirs.add(dir);
      try {
        const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(dir, "*.kratosrun.json"));
        const schedule = (uri: vscode.Uri): void => {
          try {
            this.adoptSidecar(uri.fsPath);
          } catch {
            /* a half-written sidecar reads as absent on the next tick */
          }
        };
        watcher.onDidCreate(schedule);
        watcher.onDidChange(schedule);
        this.sidecarWatchers.push(watcher);
      } catch {
        this.sidecarWatchDirs.delete(dir);
      }
    }
  }

  /**
   * Adopts (or refreshes) the record for one sidecar file: a tracked terminal
   * run's driver writes it on start and at exit, and a manually started
   * `python MainKratos.py` adopts its folder's sidecar the same way.
   * Live-handled runs are left alone except live terminals, which need the
   * driver's progress where the terminal stream cannot go.
   */
  private adoptSidecar(absPath: string): void {
    let text: string;
    try {
      text = fs.readFileSync(absPath, "utf8");
    } catch {
      return;
    }
    const { sidecar } = parseRunJson(text);
    if (!sidecar || !sidecar.meshFile) return;
    const meshFsPath = sidecar.meshFile;
    const id = sidecar.runId;
    const live = this.records.find((r) => r.id === id);
    if (live && this.live.has(live.id) && live.launchMode !== "terminal") {
      // An owned process writes its own record; the file only echoes it.
      return;
    }
    const caseDir = sidecar.runDirectory ?? path.dirname(meshFsPath);
    const alive = sidecar.pid !== undefined ? isPidAlive(sidecar.pid) : undefined;
    const startTicks = alive && sidecar.pid !== undefined ? processStartTicks(sidecar.pid) : undefined;
    const { status, message } = reconcileStatus(sidecar, alive, startTicks);
    let record = this.records.find((r) => r.id === id || r.id === `restored-${id}`);
    if (!record) {
      record = {
        id: `restored-${id}`,
        // The run belongs to the case its snapshot came from; treating the
        // snapshot as its own case would re-attach it to whatever file name
        // happens to be there, which is exactly what isolation exists to avoid.
        caseKey: caseKeyFor(path.resolve(sidecar.sourceMesh ?? meshFsPath), process.platform),
        meshFsPath,
        ...(sidecar.sourceMesh ? { sourceMeshFsPath: sidecar.sourceMesh } : {}),
        ...(sidecar.runDirectory ? { runDirectory: sidecar.runDirectory } : {}),
        ...(sidecar.requestId ? { requestId: sidecar.requestId } : {}),
        ...(sidecar.ownerId ? { ownerId: sidecar.ownerId } : {}),
        caseDir,
        stem: sidecar.stem || path.basename(meshFsPath),
        argv: sidecar.argv,
        launchMode: sidecar.launchMode,
        startedAt: sidecar.startedAt,
        status,
        message,
        ...(sidecar.pid !== undefined ? { pid: sidecar.pid } : {}),
        ...(sidecar.endedAt !== undefined ? { endedAt: sidecar.endedAt } : {}),
        ...(sidecar.exitCode !== undefined ? { exitCode: sidecar.exitCode } : {}),
        ...(sidecar.stopSentinel ? { stopSentinel: sidecar.stopSentinel } : {}),
        ...(sidecar.stopRung ? { stopRung: sidecar.stopRung } : {}),
        ...(sidecar.stopGuard ? { stopGuard: sidecar.stopGuard } : {}),
        ...(sidecar.guards ? { guards: sidecar.guards } : {}),
      };
      this.records.push(record);
    } else {
      // Re-adopt a replaced run id rather than merging two runs' records.
      if (record.status === "finished" || record.status === "failed" || record.status === "cancelled") {
        if (status === "running" || status === "starting" || status === "detached") {
          this.remove(record.id);
          return this.adoptSidecar(absPath);
        }
      }
      record.status = status;
      record.message = message;
      if (sidecar.pid !== undefined) record.pid = sidecar.pid;
      if (sidecar.endedAt !== undefined) record.endedAt = sidecar.endedAt;
      if (sidecar.exitCode !== undefined) record.exitCode = sidecar.exitCode;
      if (sidecar.stopSentinel) record.stopSentinel = sidecar.stopSentinel;
      if (sidecar.stopRung) record.stopRung = sidecar.stopRung;
      if (sidecar.stopGuard) record.stopGuard = sidecar.stopGuard;
      if (sidecar.guards) record.guards = sidecar.guards;
    }
    if (status === "running" || status === "starting") {
      if (!this.watchers.has(record.id)) this.watchOutput(record);
      if (record.guards) this.startGuardTimer(record.id);
    } else {
      this.refreshProgress(record);
    }
    this.watchSidecarDirs();
    this.changed();
  }

  // ---- plumbing -----------------------------------------------------------

  /** One channel per CASE, reused across runs: VS Code lists every channel in
   *  the Output dropdown forever, so one per run would accumulate. */
  private channelFor(record: RunRecord): vscode.OutputChannel {
    let channel = this.channels.get(record.caseKey);
    if (!channel) {
      channel = vscode.window.createOutputChannel(`Kratos Run: ${record.stem}`);
      this.channels.set(record.caseKey, channel);
    }
    return channel;
  }

  private changed(): void {
    void vscode.commands.executeCommand(
      "setContext",
      "kratos.hasRuns",
      this.records.length > 0
    );
    this.emitter.fire();
  }

  dispose(): void {
    this.stopAll();
    this.capabilityEmitter.dispose();
    for (const w of this.watchers.values()) w.dispose();
    this.watchers.clear();
    for (const id of [...this.guardTimers.keys()]) this.stopGuardTimer(id);
    for (const w of this.sidecarWatchers) w.dispose();
    this.sidecarWatchers.length = 0;
    this.sidecarWatchDirs.clear();
    for (const id of [...this.monitorThrottles.keys()]) this.stopMonitors(id);
    for (const c of this.channels.values()) c.dispose();
    this.channels.clear();
    this.emitter.dispose();
  }
}
