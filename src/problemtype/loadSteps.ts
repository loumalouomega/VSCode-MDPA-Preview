// Load steps for a static non-linear case: every load, and every prescribed
// movement, rises from zero to its full value in equal steps, so a part that
// bends far is solved through the shapes in between.

import type { JsonObject, JsonValue } from "./types";

export function loadStepsRequested(values: Record<string, JsonValue>): number {
  const n = values.loadSteps;
  return values.solverType === "static" && values.analysisType === "non_linear" && typeof n === "number" && Number.isInteger(n) && n > 1 ? n : 0;
}

/** The settings in one record: a saved case groups them by section. */
export const flatLoadValues = (values: Record<string, JsonValue>): Record<string, JsonValue> =>
  Object.assign({}, values, ...Object.values(values).filter((v) => v !== null && typeof v === "object" && !Array.isArray(v)));

/** What a result series of a load-stepped case needs to show the load each step carries. */
export interface LoadStepInfo {
  steps: number;
  controlType: "step" | "time";
  start: number;
  span: number;
}

export function loadStepInfo(values: Record<string, JsonValue>, controlType: "step" | "time"): LoadStepInfo | undefined {
  const flat = flatLoadValues(values);
  const steps = loadStepsRequested(flat);
  const start = typeof flat.startTime === "number" ? flat.startTime : 0;
  const span = (typeof flat.endTime === "number" ? flat.endTime : 1) - start;
  return steps > 0 && span > 0 ? { steps, controlType, start, span } : undefined;
}

/** The share of the load at the result labelled `label` (a step number, or a time). */
export function loadShareOfLabel(info: LoadStepInfo, label: string): number | undefined {
  const n = label.trim() === "" ? Number.NaN : Number(label);
  if (!Number.isFinite(n)) return undefined;
  const share = info.controlType === "step" ? n / info.steps : (n - info.start) / info.span;
  return Math.min(1, Math.max(0, share));
}

/**
 * For a load-stepped case, the share of the load carried by the last step of the
 * unbroken run of good steps: 0 when the first one failed, undefined when the
 * case has no load steps.
 */
export function loadShareReached(values: Record<string, JsonValue>, steps: readonly { time: number; converged: boolean | null; error?: string }[]): number | undefined {
  values = flatLoadValues(values);
  if (loadStepsRequested(values) === 0) return undefined;
  const start = typeof values.startTime === "number" ? values.startTime : 0;
  const span = (typeof values.endTime === "number" ? values.endTime : 1) - start;
  if (!(span > 0)) return undefined;
  let share = 0;
  for (const s of steps) {
    if (s.converged === false || s.error !== undefined) break;
    share = Math.min(1, Math.max(0, (s.time - start) / span));
  }
  // Summed time steps land a rounding error away from the share they stand for.
  return Math.round(share * 1e9) / 1e9;
}

/** The document with its loads ramped; unchanged when no load steps are asked for. */
export function applyLoadSteps(document: JsonObject, values: Record<string, JsonValue>, warnings: string[]): JsonObject {
  const steps = loadStepsRequested(values);
  if (steps === 0) return document;
  const out = JSON.parse(JSON.stringify(document)) as JsonObject;
  const problem = out.problem_data as { start_time?: number; end_time?: number };
  const solver = out.solver_settings as JsonObject;
  const start = problem.start_time ?? 0;
  const span = (problem.end_time ?? 1) - start;
  solver.time_stepping = { time_step: span / steps };
  // Half a step short: adding the steps up can land just under the end, and
  // Kratos would then take one more step, past the full load.
  problem.end_time = start + span * (1 - 0.5 / steps);
  const share = start === 0 && span === 1 ? "t" : `(t-${start})/${span}`;
  const left = new Set<string>();
  const ramp = (v: JsonValue, where: string): JsonValue => {
    if (typeof v === "number") return v === 0 ? v : `${v}*${share}`;
    if (v !== null) left.add(where);
    return v;
  };
  const processes = (out.processes ?? {}) as Record<string, unknown>;
  for (const [list, entries] of Object.entries(processes)) {
    const isLoad = list === "loads_process_list";
    if (!Array.isArray(entries) || !(isLoad || list === "constraints_process_list")) continue;
    for (const entry of entries as { Parameters?: JsonObject; python_module?: string }[]) {
      const p = entry.Parameters ?? {};
      const where = `${String(p.variable_name ?? entry.python_module)} on ${String(p.model_part_name ?? "the model")}`;
      if (p.modulus !== undefined) p.modulus = ramp(p.modulus, where);
      else if (Array.isArray(p.value)) p.value = p.value.map((v) => ramp(v, where));
      else if (p.value !== undefined) p.value = ramp(p.value, where);
      else if (isLoad) left.add(where);
    }
  }
  warnings.push(`Load steps: loads rise in ${steps} equal steps; a result at time t carries the share ${share} of them.`);
  if (left.size > 0) warnings.push(`Not ramped, because they are not plain numbers: ${[...left].join(", ")}.`);
  return out;
}

/**
 * Kratos's composite shell law (checked at 10.4.3) adds the whole deflection
 * again on every step after the first, so a laminate is solved in one step and
 * only as a linear static case.
 */
export function singleStepForLaminate(document: JsonObject, values: Record<string, JsonValue>, warnings: string[]): void {
  if (values.solverType !== "static" || values.analysisType === "non_linear") {
    throw new Error("A laminate material solves only in a linear static analysis: on every further step Kratos adds its deflection again.");
  }
  const problem = document.problem_data as { start_time?: number; end_time?: number };
  const span = (problem.end_time ?? 1) - (problem.start_time ?? 0);
  (document.solver_settings as JsonObject).time_stepping = { time_step: span };
  warnings.push("Laminate material: the case is solved in one step, since further steps would add the deflection again.");
}
