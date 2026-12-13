/**
 * Time-step tables for the structural dynamic solver (roadmap item 103): a
 * "t,dt; …" pairs text validated row by row, written as Kratos'
 * `time_stepping.time_step_table` matrix.
 *
 * Kratos' `MechanicalSolver.ComputeDeltaTime` reads `time_step` first and
 * `time_step_table` (a PiecewiseLinearTable over the solved time) second, so
 * a table REPLACES the fixed step wherever it is set — the generator omits
 * `time_step` then, and never writes both. Pure module (no vscode / DOM) so
 * generation, `case_validate` and tests share one rulebook.
 */

import { parseTableText } from "./caseTables";
import type { JsonValue } from "./types";

/** A parsed, validated step table: strictly increasing times, positive steps. */
export type StepTable = { rows: [number, number][] };

/** Parses the pairs text, or throws naming the offending row. */
export function parseStepTable(text: string): StepTable {
  const lines = text
    .split(/[;\n]/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 1) {
    const pair = lines[0].split(",").map((x) => x.trim());
    const t = Number(pair[0]);
    const dt = Number(pair[1]);
    if (pair.length === 2 && Number.isFinite(t) && Number.isFinite(dt)) {
      throw new Error(
        "a single pair is a constant step — clear the table and use the fixed time step above instead"
      );
    }
  }
  const rows = parseTableText({ table: text });
  rows.forEach(([t, dt], i) => {
    if (!(dt > 0)) {
      throw new Error(`row ${i + 1} (t = ${t}) has a non-positive step ${dt}; every dt must be > 0`);
    }
  });
  return { rows: rows as [number, number][] };
}

/** True when the value carries a step table (the grid's marker or raw pairs text). */
export function isStepTableValue(v: JsonValue | undefined): v is { table: string } | string {
  if (typeof v === "string") return v.trim().length > 0;
  return !!v && typeof v === "object" && !Array.isArray(v) && typeof (v as { table?: unknown }).table === "string";
}

/**
 * Extracts the raw pairs text from a state value, or undefined when no table
 * is set (absent, blank, or a plain number — the fixed step then applies).
 */
export function stepTableText(v: JsonValue | undefined): string | undefined {
  if (typeof v === "string") {
    const text = v.trim();
    return text.length > 0 ? text : undefined;
  }
  if (!!v && typeof v === "object" && !Array.isArray(v) && typeof (v as { table?: unknown }).table === "string") {
    const text = ((v as { table: unknown }).table as string).trim();
    return text.length > 0 ? text : undefined;
  }
  return undefined;
}

/** Solver `time_stepping`: the table matrix when set, else the fixed step. */
export function stepTableTimeStepping(
  raw: JsonValue | undefined,
  fixedStep: number
): { time_step: number } | { time_step_table: number[][] } {
  const text = stepTableText(raw);
  if (text === undefined) return { time_step: fixedStep };
  return { time_step_table: parseStepTable(text).rows };
}

/**
 * Row-named problems for a case value, or [] when there is no table (the
 * fixed step applies) or it parses. Shared by generation (which refuses) and
 * `case_validate`.
 */
export function stepTableProblems(label: string, v: JsonValue | undefined): string[] {
  const text = stepTableText(v);
  if (text === undefined) return [];
  try {
    parseStepTable(text);
    return [];
  } catch (err) {
    return [`${label}: ${err instanceof Error ? err.message : String(err)}`];
  }
}
