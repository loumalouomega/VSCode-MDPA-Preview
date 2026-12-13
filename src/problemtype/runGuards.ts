/**
 * Run guards (roadmap item 104): optional automatic stops for tracked runs.
 *
 * A run that diverges, hangs or keeps iterating after the answer stopped
 * changing is otherwise stopped by hand. Three optional guards share one
 * shape and one outcome:
 *
 * - `wallClock` — a wall-clock limit in seconds from `startedAt`;
 * - `divergence` — a watchdog over the convergence stream: the latest
 *   residual is at least `divergenceFactor` times the best seen so far, or a
 *   step published no usable residual (NaN) after the stream had published;
 * - `plateau` — every saved monitor changed by at most `tolerance` (absolute,
 *   in the monitor's own unit) over the last `windowFrames` evaluated frames.
 *
 * Each stops through the existing ladder, cooperative sentinel first, so the
 * last frame is finalized, and the run records which guard fired (`stopGuard`)
 * — a guard stop never reads as converged, only as `cancelled` with the
 * reason named.
 *
 * The evaluator is pure: evidence is gathered by the callers (`RunManager`,
 * MCP `case_run`) and passed in, so the rules are unit-tested without a
 * solver, a case folder or a timer. The only `node:fs` in this file is
 * `readResidualSeries`, the bounded tail read both callers share.
 */

import * as fs from "node:fs";
import * as path from "node:path";

import { CONVERGENCE_FILE, CONVERGENCE_VERSION } from "./convergence";
import type { MonitorResult } from "./monitors";

/** Which guard ended a run. Recorded on the sidecar as `stopGuard`. */
export type GuardId = "wallClock" | "divergence" | "plateau";

export interface GuardPlateau {
  /** Frames in the settling window; at least 2, or one frame proves nothing. */
  windowFrames: number;
  /** Absolute tolerance in each monitor's own unit; 0 means exactly settled. */
  tolerance: number;
}

export interface GuardSettings {
  /** Wall-clock limit in seconds from the run's start; absent disables. */
  wallClockLimitSeconds?: number;
  /** Fire when the latest residual reaches this multiple of the best so far; absent disables. */
  divergenceFactor?: number;
  /** Absent disables the plateau stop. */
  plateau?: GuardPlateau;
}

/** How often a live run is checked while a guard is armed. */
export const GUARD_TICK_MS = 2000;

/** Steps before the divergence watchdog may fire; the first iterations' large residuals are not divergence. */
export const DIVERGENCE_WARMUP_STEPS = 10;

/** How much of the convergence file one guard tick reads: a tail, never the whole days-long stream. */
export const RESIDUAL_TAIL_BYTES = 128 * 1024;

/** The newest residuals a guard tick keeps, in step order. */
export const RESIDUAL_MAX_STEPS = 200;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function finiteNumber(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/**
 * Tolerant parse for values read off disk (the sidecar): malformed pieces are
 * dropped with a warning, never thrown, and an empty object means no guards.
 */
export function parseGuards(raw: unknown): { guards?: GuardSettings; warnings: string[] } {
  const warnings: string[] = [];
  if (raw === undefined) return { warnings };
  if (!isObject(raw)) return { warnings: ["Run guards are not an object; ignoring them."] };
  const out: GuardSettings = {};
  if (raw.wallClockLimitSeconds !== undefined) {
    const v = finiteNumber(raw.wallClockLimitSeconds);
    if (v === undefined || v <= 0) warnings.push("Guard wallClockLimitSeconds must be a positive number of seconds; ignoring it.");
    else out.wallClockLimitSeconds = v;
  }
  if (raw.divergenceFactor !== undefined) {
    const v = finiteNumber(raw.divergenceFactor);
    if (v === undefined || v <= 1) warnings.push("Guard divergenceFactor must be a number above 1; ignoring it.");
    else out.divergenceFactor = v;
  }
  if (raw.plateau !== undefined) {
    if (!isObject(raw.plateau)) {
      warnings.push("Guard plateau is not an object; ignoring it.");
    } else {
      const windowFrames = raw.plateau.windowFrames;
      const tolerance = finiteNumber(raw.plateau.tolerance);
      if (!Number.isInteger(windowFrames) || (windowFrames as number) < 2) {
        warnings.push("Guard plateau.windowFrames must be an integer of at least 2; ignoring the plateau guard.");
      } else if (tolerance === undefined || tolerance < 0) {
        warnings.push("Guard plateau.tolerance must be a number of at least 0; ignoring the plateau guard.");
      } else {
        out.plateau = { windowFrames: windowFrames as number, tolerance };
      }
    }
  }
  if (Object.keys(out).length === 0) return { warnings };
  return { guards: out, warnings };
}

/**
 * Strict validation for fresh input (MCP `case_run`): anything malformed is
 * refused by name instead of silently armed. `undefined` means no guards.
 */
export function validateGuardInput(raw: unknown): GuardSettings | undefined {
  if (raw === undefined) return undefined;
  const { guards, warnings } = parseGuards(raw);
  if (!isObject(raw) || warnings.length > 0) {
    throw new Error(`guards: ${warnings[0] ?? "must be an object with optional wallClockLimitSeconds, divergenceFactor and plateau { windowFrames, tolerance }."}`);
  }
  return guards;
}

export interface GuardEvidence {
  nowMs: number;
  startedAtMs: number;
  /**
   * Residuals in step order, newest last; `null` where a step published no
   * usable residual. From `readResidualSeries`, capped at `RESIDUAL_MAX_STEPS`.
   */
  residuals: readonly (number | null)[];
  /**
   * One first-value series per saved monitor, oldest to newest, already cut to
   * the plateau window; `null` is a gap. Empty when the plateau guard is off
   * or no monitor is saved.
   */
  monitorSeries: readonly (readonly (number | null)[])[];
}

export function evaluateGuards(
  guards: GuardSettings,
  evidence: GuardEvidence
): { fired?: GuardId; message?: string } {
  if (guards.wallClockLimitSeconds !== undefined) {
    const elapsedMs = evidence.nowMs - evidence.startedAtMs;
    if (elapsedMs >= guards.wallClockLimitSeconds * 1000) {
      const elapsedS = Math.round(elapsedMs / 1000);
      return {
        fired: "wallClock",
        message:
          `Wall-clock guard fired: the run used ${elapsedS}s of a ${guards.wallClockLimitSeconds}s limit. ` +
          `Stopped through the cooperative ladder so the last frame is finalized.`,
      };
    }
  }
  if (guards.divergenceFactor !== undefined) {
    const hit = checkDivergence(evidence.residuals, guards.divergenceFactor);
    if (hit) return { fired: "divergence", message: hit };
  }
  if (guards.plateau !== undefined) {
    const hit = checkPlateau(evidence.monitorSeries, guards.plateau);
    if (hit) return { fired: "plateau", message: hit };
  }
  return {};
}

function checkDivergence(residuals: readonly (number | null)[], factor: number): string | undefined {
  const finite = residuals.filter((r): r is number => typeof r === "number" && Number.isFinite(r));
  // The first iterations' large residuals are the solver finding its feet,
  // not divergence — and a stream that never published cannot diverge.
  if (finite.length <= DIVERGENCE_WARMUP_STEPS) return undefined;
  const latest = residuals[residuals.length - 1];
  if (latest === undefined) return undefined;
  if (latest === null || !Number.isFinite(latest)) {
    return (
      `Divergence guard fired: the latest step published no usable residual (NaN) ` +
      `after ${finite.length} published steps. ` +
      `Stopped through the cooperative ladder so the last frame is finalized.`
    );
  }
  const best = Math.min(...finite.slice(0, -1));
  // A best of zero or less means the solver already reached nothing-left, not
  // growth: no multiple of it is a meaningful threshold.
  if (!(best > 0)) return undefined;
  if (latest >= factor * best) {
    return (
      `Divergence guard fired: residual ${latest} reached ${factor}× the best seen so far (${best}). ` +
      `Stopped through the cooperative ladder so the last frame is finalized.`
    );
  }
  return undefined;
}

function checkPlateau(
  series: readonly (readonly (number | null)[])[],
  plateau: GuardPlateau
): string | undefined {
  if (series.length === 0) return undefined;
  for (const values of series) {
    if (values.length < plateau.windowFrames) return undefined;
    const window = values.slice(-plateau.windowFrames);
    let lo = Infinity, hi = -Infinity;
    for (const v of window) {
      if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (hi - lo > plateau.tolerance) return undefined;
  }
  return (
    `Plateau guard fired: every saved monitor (${series.length}) changed by at most ` +
    `${plateau.tolerance} over the last ${plateau.windowFrames} evaluated frames. ` +
    `Stopped through the cooperative ladder so the last frame is finalized.`
  );
}

/**
 * The newest residuals in a case folder, in step order: a bounded tail of
 * `kkss-convergence-v2.jsonl`, `null` where a step published no usable
 * residual. Never throws — an unreadable or foreign file is no evidence.
 */
export function readResidualSeries(caseDir: string, maxSteps: number = RESIDUAL_MAX_STEPS): (number | null)[] {
  try {
    const file = path.join(caseDir, CONVERGENCE_FILE);
    const fd = fs.openSync(file, "r");
    try {
      const size = fs.fstatSync(fd).size;
      const length = Math.min(size, RESIDUAL_TAIL_BYTES);
      if (length <= 0) return [];
      const buf = Buffer.alloc(length);
      fs.readSync(fd, buf, 0, length, size - length);
      let text = buf.toString("utf8");
      const firstNl = text.indexOf("\n");
      if (size > length && firstNl >= 0) text = text.slice(firstNl + 1);
      const out: (number | null)[] = [];
      for (const line of text.split(/\r?\n/)) {
        const raw = line.trim();
        if (!raw) continue;
        let rec: unknown;
        try {
          rec = JSON.parse(raw);
        } catch {
          continue;
        }
        if (!isObject(rec) || rec.version !== CONVERGENCE_VERSION || rec.event !== "step") continue;
        const residual = finiteNumber(rec.residual);
        out.push(residual ?? null);
      }
      return out.slice(-maxSteps);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
}

/**
 * The plateau evidence for evaluated monitors: each monitor's first value
 * column over the last `windowFrames` evaluated rows, oldest to newest. A
 * non-numeric cell is a gap (`null`), which vetoes the guard — a missing
 * value is never read as settled.
 */
export function plateauSeriesFromMonitorResults(
  results: readonly MonitorResult[],
  windowFrames: number
): (number | null)[][] {
  return results.map(({ table }) => {
    const rows = table.rows.slice(-windowFrames);
    return rows.map((row) => {
      const v = row[2];
      return typeof v === "number" && Number.isFinite(v) ? v : null;
    });
  });
}

/** The sentence a guard stop appends to the ladder's verdict. */
export function guardStopSentence(fired: GuardId): string {
  switch (fired) {
    case "wallClock":
      return "The wall-clock guard fired.";
    case "divergence":
      return "The divergence watchdog fired.";
    case "plateau":
      return "The plateau guard fired: the answer had stopped changing.";
  }
}
