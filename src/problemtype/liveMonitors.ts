/**
 * Solver-live monitors (roadmap item 17). Pure rules plus the JSONL reader.
 *
 * The generated driver writes kkss-live-monitors-v1.jsonl itself, at the
 * intervals declared here, through kkss_live_monitors.py. Nothing is inferred
 * from solver stdout or from the VTK output cadence. Supported live sources
 * are point histories (`history`) and regional boundary/statistics monitors
 * over the solver model part; coordinate interpolation (`point`) and
 * `strainGauge` stay saved-frame sources, named as unsupported by `live`.
 */

import { componentColumnNames } from "../parser/dataTable";
import type { MonitorDefinition } from "./monitors";
import {
  LIVE_MONITORS_CONFIG,
  LIVE_MONITORS_VERSION,
  LIVE_MONITORS_OUTPUT,
  LIVE_MONITORS_MODULE,
} from "./liveMonitorConstants";

export { LIVE_MONITORS_CONFIG, LIVE_MONITORS_VERSION, LIVE_MONITORS_OUTPUT, LIVE_MONITORS_MODULE };

/** One monitor entry the generated solver hook evaluates. */
export interface LiveMonitorSpec {
  id: string;
  type: "history" | "region";
  kind: "Nodal" | "Elemental" | "Conditional";
  variable: string;
  /** Every Nth solver step, independent of the VTK output interval. */
  interval: number;
  entityId?: number;
  operation?: string;
  submodelpart?: string;
  component?: number | "magnitude";
}

export interface LiveMonitorConfig {
  version: typeof LIVE_MONITORS_VERSION;
  monitors: LiveMonitorSpec[];
}

export interface LiveMonitorSupport {
  supported: boolean;
  reason?: string;
  spec?: LiveMonitorSpec;
}

const REGION_LIVE_OPERATIONS = new Set(["boundaryMean", "boundaryIntegral", "mean", "min", "max", "sum"]);

/** Which saved monitor definitions the solver hook can evaluate itself. */
export function liveMonitorSupport(def: MonitorDefinition): LiveMonitorSupport {
  const source = def.source;
  const interval = def.liveInterval ?? 1;
  if (source.type === "history") {
    return {
      supported: true,
      spec: {
        id: def.id,
        type: "history",
        kind: source.kind,
        variable: source.variable,
        entityId: source.entityId,
        interval,
      },
    };
  }
  if (source.type === "region") {
    if (!REGION_LIVE_OPERATIONS.has(source.operation)) {
      return {
        supported: false,
        reason: `The solver-live hook does not evaluate the region operation "${source.operation}"; evaluate it from saved frames.`,
      };
    }
    if (source.operation === "boundaryMean" || source.operation === "boundaryIntegral") {
      if (!source.submodelpart) {
        return {
          supported: false,
          reason: `The solver-live hook needs a boundary SubModelPart for ${source.operation}.`,
        };
      }
      if (source.kind !== "Nodal" && source.kind !== "Conditional") {
        return {
          supported: false,
          reason: "The solver-live boundary hook reads Nodal or Conditional fields; Elemental values must be averaged to the boundary first.",
        };
      }
    }
    const spec: LiveMonitorSpec = {
      id: def.id,
      type: "region",
      kind: source.kind,
      variable: source.variable,
      operation: source.operation,
      interval,
      ...(source.submodelpart ? { submodelpart: source.submodelpart } : {}),
      ...(source.component !== undefined ? { component: source.component } : {}),
    };
    return { supported: true, spec };
  }
  if (source.type === "point") {
    return {
      supported: false,
      reason: "Coordinate-interpolated point monitors are evaluated from saved frames; the solver-live hook writes entity histories.",
    };
  }
  if (source.type === "strainGauge") {
    return {
      supported: false,
      reason: "Strain-gauge monitors are fitted from saved frames; the solver-live hook does not fit a gauge in the solver.",
    };
  }
  return { supported: false, reason: "Unsupported monitor source for the solver-live hook." };
}

/** Builds the generated config and unsupported list from the saved monitors. */
export function buildLiveMonitorConfig(defs: readonly MonitorDefinition[]): {
  config?: LiveMonitorConfig;
  unsupported: { id: string; reason: string }[];
} {
  const specs: LiveMonitorSpec[] = [];
  const unsupported: { id: string; reason: string }[] = [];
  for (const def of defs) {
    const support = liveMonitorSupport(def);
    if (support.supported && support.spec) specs.push(support.spec);
    else unsupported.push({ id: def.id, reason: support.reason ?? "Unsupported monitor source." });
  }
  return specs.length > 0
    ? { config: { version: LIVE_MONITORS_VERSION, monitors: specs }, unsupported }
    : { unsupported };
}

export interface LiveMonitorRow {
  monitor: string;
  step: number;
  time: number;
  values: (number | null)[] | null;
  error?: string;
}

export interface ParsedLiveMonitors {
  rows: LiveMonitorRow[];
  malformed: number;
  warnings: string[];
}

/** Reads the solver-written JSONL stream; a cut last line is warned and skipped. */
export function parseLiveMonitorJsonl(text: string): ParsedLiveMonitors {
  const out: ParsedLiveMonitors = { rows: [], malformed: 0, warnings: [] };
  const lines = text.split(/\r?\n/);
  let lastNonEmpty = -1;
  for (let i = 0; i < lines.length; i++) if (lines[i].trim()) lastNonEmpty = i;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;
    let rec: unknown;
    try {
      rec = JSON.parse(raw);
    } catch {
      if (i === lastNonEmpty) out.warnings.push("The last live-monitor line is incomplete and was ignored.");
      else out.malformed++;
      continue;
    }
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) {
      out.malformed++;
      continue;
    }
    const r = rec as Record<string, unknown>;
    if (
      r.version !== LIVE_MONITORS_VERSION ||
      typeof r.monitor !== "string" ||
      typeof r.step !== "number" ||
      !Number.isInteger(r.step) ||
      typeof r.time !== "number" ||
      !Number.isFinite(r.time)
    ) {
      out.malformed++;
      continue;
    }
    let values: (number | null)[] | null = null;
    if (Array.isArray(r.values)) {
      values = r.values.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null));
    }
    out.rows.push({
      monitor: r.monitor,
      step: r.step,
      time: r.time,
      values,
      ...(typeof r.error === "string" ? { error: r.error } : {}),
    });
  }
  if (out.malformed) out.warnings.push(`${out.malformed} malformed live-monitor record(s) were ignored.`);
  return out;
}

export interface LiveMonitorResult {
  id: string;
  name: string;
  supported: boolean;
  reason?: string;
  interval?: number;
  frames: number;
  gaps: number;
  columns: string[];
  last: { time: number; step: number; values: (number | null)[] } | null;
  rows: { step: number; time: number; values: (number | null)[] }[];
  diagnostics: string[];
}

export interface LiveMonitorsEvaluation {
  available: boolean;
  file: string;
  source: "solver";
  reason?: string;
  rows: number;
  malformed: number;
  warnings: string[];
  monitors: LiveMonitorResult[];
}

const liveColumnLabels = (def: MonitorDefinition, width: number): string[] => {
  if (def.source.type === "region" && width <= 1) return [`${def.source.variable} ${def.source.operation}`];
  return componentColumnNames(def.source.type === "history" || def.source.type === "region" || def.source.type === "point" || def.source.type === "strainGauge" ? def.source.variable : "", width);
};

/**
 * Combines the definitions, the solver JSONL records and the file metadata
 * into the `live` half of case_monitors. A missing row is a gap (null values),
 * never 0; an unsupported definition is named with its reason.
 */
export function evaluateLiveMonitors(
  defs: readonly MonitorDefinition[],
  parsed: ParsedLiveMonitors | undefined,
  meta: { file: string; available: boolean; reason?: string }
): LiveMonitorsEvaluation {
  const byMonitor = new Map<string, LiveMonitorRow[]>();
  for (const row of parsed?.rows ?? []) {
    const list = byMonitor.get(row.monitor) ?? [];
    list.push(row);
    byMonitor.set(row.monitor, list);
  }
  const monitors: LiveMonitorResult[] = defs.map((def) => {
    const support = liveMonitorSupport(def);
    const base: LiveMonitorResult = {
      id: def.id,
      name: def.name,
      supported: support.supported,
      ...(support.supported ? {} : { reason: support.reason }),
      ...(support.spec ? { interval: support.spec.interval } : {}),
      frames: 0,
      gaps: 0,
      columns: [],
      last: null,
      rows: [],
      diagnostics: [],
    };
    if (!support.supported) return base;
    const records = (byMonitor.get(def.id) ?? []).slice().sort((a, b) => a.step - b.step);
    const width = records.reduce((max, r) => Math.max(max, r.values?.length ?? 0), 0);
    const columns = width > 0 ? liveColumnLabels(def, width) : [];
    const rows: LiveMonitorResult["rows"] = [];
    let gaps = 0;
    let last: LiveMonitorResult["last"] = null;
    const diagnostics: string[] = [];
    for (const r of records) {
      const values = r.values && r.values.length > 0 ? r.values : new Array(width || 1).fill(null);
      if (values.every((v) => v === null)) gaps++;
      else last = { time: r.time, step: r.step, values };
      if (r.error && diagnostics.length < 20 && !diagnostics.includes(r.error)) diagnostics.push(r.error);
      rows.push({ step: r.step, time: r.time, values });
    }
    return { ...base, frames: rows.length, gaps, columns, last, rows, diagnostics };
  });
  const available = !!meta.available && !!parsed && parsed.rows.length > 0;
  return {
    available,
    file: meta.file,
    source: "solver",
    ...(!available
      ? {
          reason:
            meta.reason ??
            (parsed && parsed.rows.length === 0
              ? "The solver-live monitor file has no records yet."
              : "No solver-live monitor file has been written for this case."),
        }
      : {}),
    rows: parsed?.rows.length ?? 0,
    malformed: parsed?.malformed ?? 0,
    warnings: parsed?.warnings ?? [],
    monitors,
  };
}
