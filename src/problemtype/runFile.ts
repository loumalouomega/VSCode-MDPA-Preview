/**
 * The run sidecar: `<stem>.kratosrun.json`, holding the LATEST run for a case.
 *
 * Pure (no vscode), and tolerant in exactly the way `caseFile.ts` is: it never
 * throws, it returns `{ record?, warnings }`, and it stamps a version so a file
 * written by a newer build is reported rather than misread.
 *
 * This file — not any in-memory registry — is the shared truth between the
 * extension and the MCP server, the same way `<stem>.kratoscase.json` already
 * mediates between the sidebar and `case_write_state`. The MCP server cannot
 * own a running process (its stdout IS its JSON-RPC transport and it dies with
 * its client), so filesystem mediation is the only parity available.
 *
 * It is therefore deliberately **process-identifying, not handle-identifying**:
 * a `pid` survives a window reload where an object reference cannot.
 */

import { LaunchMode, RunRecord, RunStatus, StopRung } from "./runCore";
import { GuardId, GuardSettings, parseGuards } from "./runGuards";

const RUN_VERSION = 1;

const STOP_RUNGS: StopRung[] = ["sentinel", "sigint", "sigterm", "sigkill", "terminate"];

const GUARD_IDS: GuardId[] = ["wallClock", "divergence", "plateau"];

const STATUSES: RunStatus[] = [
  "starting",
  "running",
  "finished",
  "failed",
  "cancelled",
  "detached",
  "orphaned",
];

/** What actually goes on disk — a subset of RunRecord plus provenance. */
export interface RunSidecar {
  version: number;
  runId: string;
  stem: string;
  meshFile: string;
  status: RunStatus;
  launchMode: LaunchMode;
  argv: string[];
  startedAt: number;
  pid?: number;
  endedAt?: number;
  exitCode?: number | null;
  signal?: string | null;
  message?: string;
  /** Which side started it, so a reader knows who to expect updates from. */
  launchedBy: "extension" | "mcp" | "manual";
  /**
   * Set when the run's own driver maintains this record (a tracked terminal
   * run): the driver writes the start record with its own pid and updates it
   * on exit, and no other process owns the handle. `launchedBy` says who
   * started the terminal; this says who keeps the record true.
   */
  selfReported?: boolean;
  /**
   * The process start time the driver observed (Linux `/proc/<pid>/stat`
   * field 22), so a live pid can be checked against pid reuse: only a match
   * reads as running.
   */
  pidStartTicks?: number;
  /** Durable MCP request identity, present only for queue-managed isolated runs. */
  requestId?: string;
  /** The study or other caller that owns a queue-managed run. */
  ownerId?: string;
  /** Absolute, machine-local directory for this isolated run, whoever started it. */
  runDirectory?: string;
  /**
   * The source mesh an isolated run was snapshotted from. Identity for every
   * reader that must find the CASE (monitors, export settings, its own panel)
   * while the run's results stay inside `runDirectory`.
   */
  sourceMesh?: string;
  /**
   * Latched on disk the moment a stop is requested, BEFORE the signal is sent.
   *
   * `RunRecord.stopRequested` cannot cross a process boundary, and the process
   * that owns the handle is the one that writes the terminal record — which is
   * usually NOT the process asking for the stop. Without this, an MCP-issued
   * stop of an extension-owned run ends up classified `failed`, which is
   * exactly the lie the in-memory latch was invented to prevent.
   */
  stopRequested?: boolean;
  /**
   * The sentinel file this run's script watches. Present only when the script
   * on disk honours it, which is how a process that did NOT start the run
   * (`case_stop`, an adopted run after a reload) knows the cooperative rung can
   * work. A run without it is stopped from the signal rung, as before.
   */
  stopSentinel?: string;
  /** Which rung of the stop ladder ended the run, once a stop was requested. */
  stopRung?: StopRung;
  /** Which automatic guard ended the run (roadmap item 104), once one fired. */
  stopGuard?: GuardId;
  /** The guards armed for this run; absent means none. */
  guards?: GuardSettings;
  /** Present only for a detached run, whose output is tee'd to a file. */
  logFile?: string;
  /** The last result conversion (`case_export_results` / auto-convert), additive. */
  resultExport?: ResultExportSummary;
}

/** What the last conversion of a run's output wrote and skipped. */
export interface ResultExportSummary {
  at: number;
  folder: string;
  frames: number;
  written: { format: string; files: number; packed: boolean }[];
  skipped: { format: string; reason: string }[];
}

function readResultExport(raw: unknown): ResultExportSummary | undefined {
  if (!isRecordObject(raw) || typeof raw.at !== "number" || typeof raw.folder !== "string") return undefined;
  const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecordObject) : []);
  return {
    at: raw.at,
    folder: raw.folder,
    frames: typeof raw.frames === "number" ? raw.frames : 0,
    written: list(raw.written).flatMap((w) =>
      typeof w.format === "string" ? [{ format: w.format, files: Number(w.files) || 0, packed: w.packed === true }] : []
    ),
    skipped: list(raw.skipped).flatMap((s) =>
      typeof s.format === "string" ? [{ format: s.format, reason: String(s.reason ?? "") }] : []
    ),
  };
}

export function serializeRun(sidecar: Omit<RunSidecar, "version">): string {
  return JSON.stringify({ ...sidecar, version: RUN_VERSION }, null, 2) + "\n";
}

/** Builds the on-disk shape from a live record. */
export function sidecarFromRecord(
  record: RunRecord,
  launchedBy: "extension" | "mcp" | "manual",
  logFile?: string
): Omit<RunSidecar, "version"> {
  return {
    runId: record.id,
    stem: record.stem,
    meshFile: record.meshFsPath,
    status: record.status,
    launchMode: record.launchMode,
    argv: [...record.argv],
    startedAt: record.startedAt,
    ...(record.pid !== undefined ? { pid: record.pid } : {}),
    ...(record.endedAt !== undefined ? { endedAt: record.endedAt } : {}),
    ...(record.exitCode !== undefined ? { exitCode: record.exitCode } : {}),
    ...(record.signal !== undefined ? { signal: record.signal } : {}),
    ...(record.message !== undefined ? { message: record.message } : {}),
    launchedBy,
    ...(record.requestId !== undefined ? { requestId: record.requestId } : {}),
    ...(record.ownerId !== undefined ? { ownerId: record.ownerId } : {}),
    ...(record.runDirectory ? { runDirectory: record.runDirectory } : {}),
    ...(record.sourceMeshFsPath ? { sourceMesh: record.sourceMeshFsPath } : {}),
    ...(record.stopRequested ? { stopRequested: true } : {}),
    ...(record.stopSentinel ? { stopSentinel: record.stopSentinel } : {}),
    ...(record.stopRung ? { stopRung: record.stopRung } : {}),
    ...(record.stopGuard ? { stopGuard: record.stopGuard } : {}),
    ...(record.guards ? { guards: record.guards } : {}),
    ...(logFile ? { logFile } : {}),
  };
}

function isRecordObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function readStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/**
 * Parses a run sidecar. Returns `{ warnings }` with no record when nothing
 * usable is inside — a missing or corrupt file must never break the reader.
 */
export function parseRunJson(text: string): { sidecar?: RunSidecar; warnings: string[] } {
  const warnings: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { warnings: ["Run file is not valid JSON."] };
  }
  if (!isRecordObject(raw)) return { warnings: ["Run file is not a JSON object."] };
  if (typeof raw.runId !== "string" || raw.runId.length === 0) {
    return { warnings: ["Run file has no runId."] };
  }
  if (typeof raw.version === "number" && raw.version > RUN_VERSION) {
    warnings.push(`Run file version ${raw.version} is newer than supported (${RUN_VERSION}).`);
  }
  let status: RunStatus = "orphaned";
  if (typeof raw.status === "string" && (STATUSES as string[]).includes(raw.status)) {
    status = raw.status as RunStatus;
  } else {
    // An unreadable status must not read as "running" — that would claim a
    // liveness the file does not support.
    warnings.push(`Unknown run status ${JSON.stringify(raw.status)}; treated as orphaned.`);
  }
  const launchMode: LaunchMode = raw.launchMode === "terminal" ? "terminal" : "output";
  const parsedGuards = parseGuards(raw.guards);
  warnings.push(...parsedGuards.warnings);
  return {
    sidecar: {
      version: RUN_VERSION,
      runId: raw.runId,
      stem: typeof raw.stem === "string" ? raw.stem : "",
      meshFile: typeof raw.meshFile === "string" ? raw.meshFile : "",
      status,
      launchMode,
      argv: readStringArray(raw.argv),
      startedAt: typeof raw.startedAt === "number" ? raw.startedAt : 0,
      ...(typeof raw.pid === "number" ? { pid: raw.pid } : {}),
      ...(typeof raw.endedAt === "number" ? { endedAt: raw.endedAt } : {}),
      ...(typeof raw.exitCode === "number" || raw.exitCode === null
        ? { exitCode: raw.exitCode as number | null }
        : {}),
      ...(typeof raw.signal === "string" || raw.signal === null
        ? { signal: raw.signal as string | null }
        : {}),
      ...(typeof raw.message === "string" ? { message: raw.message } : {}),
      launchedBy: raw.launchedBy === "mcp" ? "mcp" : raw.launchedBy === "manual" ? "manual" : "extension",
      ...(typeof raw.requestId === "string" ? { requestId: raw.requestId } : {}),
      ...(typeof raw.ownerId === "string" ? { ownerId: raw.ownerId } : {}),
      ...(typeof raw.runDirectory === "string" ? { runDirectory: raw.runDirectory } : {}),
      ...(typeof raw.sourceMesh === "string" && raw.sourceMesh ? { sourceMesh: raw.sourceMesh } : {}),
      // Strictly `=== true`: a garbage value must never claim a stop that was
      // never requested.
      ...(raw.stopRequested === true ? { stopRequested: true as const } : {}),
      ...(typeof raw.stopSentinel === "string" && raw.stopSentinel ? { stopSentinel: raw.stopSentinel } : {}),
      ...(typeof raw.stopRung === "string" && (STOP_RUNGS as string[]).includes(raw.stopRung)
        ? { stopRung: raw.stopRung as StopRung }
        : {}),
      ...(typeof raw.stopGuard === "string" && (GUARD_IDS as string[]).includes(raw.stopGuard)
        ? { stopGuard: raw.stopGuard as GuardId }
        : {}),
      ...(parsedGuards.guards ? { guards: parsedGuards.guards } : {}),
      ...(raw.selfReported === true ? { selfReported: true as const } : {}),
      ...(typeof raw.pidStartTicks === "number" && Number.isFinite(raw.pidStartTicks)
        ? { pidStartTicks: raw.pidStartTicks }
        : {}),
      ...(typeof raw.logFile === "string" ? { logFile: raw.logFile } : {}),
      ...(readResultExport(raw.resultExport) ? { resultExport: readResultExport(raw.resultExport) } : {}),
    },
    warnings,
  };
}

/**
 * Reconciles a sidecar against the OS.
 *
 * A record still marked running is only a claim: the window may have gone away
 * without updating it. `alive` comes from a `process.kill(pid, 0)` probe by the
 * caller — which cannot be trusted on its own, because pids are reused, so a
 * live probe downgrades to `detached` ("may still be running") rather than
 * being promoted back to `running`.
 */
export function reconcileStatus(
  sidecar: RunSidecar,
  alive: boolean | undefined,
  /** The OS-observed start time of `pid` (Linux `/proc/<pid>/stat` field 22);
   * compared with the driver's own `pidStartTicks` when both are known. */
  startTicks?: number
): { status: RunStatus; message?: string } {
  if (sidecar.status !== "running" && sidecar.status !== "starting") {
    return { status: sidecar.status, message: sidecar.message };
  }
  if (sidecar.pid === undefined) {
    return {
      status: "orphaned",
      message: "No pid was recorded, so this run cannot be checked.",
    };
  }
  if (sidecar.selfReported === true && alive === true) {
    // A tracked terminal run's driver maintains this record itself, so a live
    // pid is trusted — but only together with its start time, since pids are
    // reused. A mismatch means the pid now belongs to someone else.
    if (
      startTicks !== undefined &&
      sidecar.pidStartTicks !== undefined
    ) {
      if (startTicks === sidecar.pidStartTicks) {
        return {
          status: "running",
          message: "Running in a terminal; progress and convergence come from the files it writes.",
        };
      }
      return {
        status: "orphaned",
        message:
          `PID ${sidecar.pid} is alive but started at a different time than the recorded run, ` +
          `so it belongs to another process.`,
      };
    }
  }
  if (alive === true) {
    return {
      status: "detached",
      message:
        `PID ${sidecar.pid} may still be running — this window is not attached to it, ` +
        `and pids are reused, so this is a maybe rather than a yes.`,
    };
  }
  return {
    status: "orphaned",
    message: "The process is gone and no exit code was recorded.",
  };
}
