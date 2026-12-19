/**
 * convergenceFile.ts — the `node:fs` half of the convergence reader, kept apart
 * from `convergence.ts` so the pure rules stay importable from anywhere (the
 * `runFile.ts` / `runCore.ts` arrangement).
 */

import * as fs from "node:fs";
import * as path from "node:path";

import {
  CONVERGENCE_FILE,
  ConvergenceSummary,
  ParsedConvergence,
  parseConvergenceJsonl,
  summarizeConvergence,
} from "./convergence";

/** A run that logs every step for days must not be slurped whole into memory. */
export const CONVERGENCE_MAX_BYTES = 8 * 1024 * 1024;

export interface ConvergenceRead {
  /** False when there is no file (or it cannot be read); `reason` says which. */
  available: boolean;
  file: string;
  reason?: string;
  parsed?: ParsedConvergence;
  /** True when only the tail of an over-large file was read. */
  tailOnly?: boolean;
}

export function convergenceFilePath(caseDir: string): string {
  return path.join(caseDir, CONVERGENCE_FILE);
}

export function readConvergence(caseDir: string, opts: { maxBytes?: number } = {}): ConvergenceRead {
  const file = convergenceFilePath(caseDir);
  const maxBytes = opts.maxBytes ?? CONVERGENCE_MAX_BYTES;
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, "r");
    const size = fs.fstatSync(fd).size;
    const length = Math.min(size, maxBytes);
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, size - length);
    let text = buf.toString("utf8");
    const tailOnly = size > maxBytes;
    // The tail starts mid-record: drop the partial first line.
    if (tailOnly) text = text.slice(text.indexOf("\n") + 1);
    const parsed = parseConvergenceJsonl(text);
    if (tailOnly) parsed.warnings.push(`Only the last ${length} bytes of ${size} were read; earlier steps are not shown.`);
    return { available: true, file, parsed, ...(tailOnly ? { tailOnly } : {}) };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return {
      available: false,
      file,
      reason: code === "ENOENT"
        ? "No convergence file has been written (the case may predate the monitor, use a problemtype without an adapter, or not have started)."
        : `The convergence file could not be read: ${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** Convenience for callers that only want the summary. */
export function readConvergenceSummary(caseDir: string, runStatus?: string): ConvergenceSummary | undefined {
  const read = readConvergence(caseDir);
  return read.parsed ? summarizeConvergence(read.parsed, runStatus) : undefined;
}

export interface ConvergenceSupport {
  /** True when the generated driver (or the case) has a convergence adapter. */
  supported: boolean;
  adapter?: string;
  driver?: string;
  problemtype?: string;
  /** Always a reason, for a missing file or an unsupported adapter. */
  reason: string;
}

function caseProblemtype(caseDir: string): string | undefined {
  try {
    const prep = JSON.parse(fs.readFileSync(path.join(caseDir, "kkss-preparation-v1.json"), "utf8")) as { problemtype?: unknown };
    if (typeof prep.problemtype === "string" && prep.problemtype) return prep.problemtype;
  } catch {
    /* no preparation record */
  }
  try {
    const names = fs.readdirSync(caseDir).filter((n) => n.endsWith(".kratoscase.json"));
    if (names.length === 1) {
      const state = JSON.parse(fs.readFileSync(path.join(caseDir, names[0]), "utf8")) as { problemtypeId?: unknown };
      if (typeof state.problemtypeId === "string" && state.problemtypeId) return state.problemtypeId;
    }
  } catch {
    /* no case state */
  }
  return undefined;
}

function driverName(caseDir: string): string {
  try {
    const prep = JSON.parse(fs.readFileSync(path.join(caseDir, "kkss-preparation-v1.json"), "utf8")) as { driverScript?: unknown };
    if (typeof prep.driverScript === "string" && prep.driverScript) return prep.driverScript;
  } catch {
    /* fall back to the default name */
  }
  return "MainKratos.py";
}

/**
 * Says whether the case's generated driver can write convergence records and,
 * when it cannot, why — so an unsupported adapter reads unavailable with a
 * reason instead of a fabricated verdict.
 */
export function convergenceSupportForCase(caseDir: string): ConvergenceSupport {
  const driver = driverName(caseDir);
  const problemtype = caseProblemtype(caseDir);
  const scriptPath = path.join(caseDir, driver);
  let script = "";
  try {
    script = fs.readFileSync(scriptPath, "utf8");
  } catch {
    return {
      supported: false,
      driver,
      ...(problemtype ? { problemtype } : {}),
      reason: "No convergence file has been written (the case may predate the monitor, use a problemtype without an adapter, or not have started).",
    };
  }
  const match = /kkss\.[a-z-]+-convergence/.exec(script);
  if (match) {
    return {
      supported: true,
      adapter: match[0],
      driver,
      ...(problemtype ? { problemtype } : {}),
      reason: `No convergence records have been written yet; ${driver} writes ${CONVERGENCE_FILE} when the solver runs.`,
    };
  }
  const detail =
    problemtype === "optimization"
      ? "Structural Optimization writes optimization_parameters.json/summary.csv (read it with case_optimization) and has no convergence adapter."
      : problemtype === "rom" || (problemtype ?? "").startsWith("rom")
        ? "ROM cases write kkss-rom-progress.jsonl and rom_data/ (read them with case_rom) and have no convergence adapter."
        : `The generated driver ${driver} has no convergence adapter and writes no ${CONVERGENCE_FILE} records.`;
  return {
    supported: false,
    driver,
    ...(problemtype ? { problemtype } : {}),
    reason: `No convergence file: unsupported convergence adapter — ${detail}`,
  };
}
