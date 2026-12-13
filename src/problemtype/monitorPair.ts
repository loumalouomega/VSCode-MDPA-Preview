/**
 * One saved monitor plotted against another (roadmap item 102): a
 * force–displacement curve is two saved monitors paired by step — or by time,
 * with the same joining rule linked previews use.
 *
 * Pure module (no vscode / DOM / wasm): it turns two evaluated
 * `MonitorResult`s into an inline-source plot recipe, so the plot library's
 * own rules apply unchanged (gaps stay gaps, units ride the columns).
 *
 * A step present in only one monitor is a gap, never a zero. Time pairing
 * matches equal physical times; a series whose time axis is step labels
 * cannot be time-paired and is refused by name (use the step basis).
 */

import { valueColumnIndexes, type MonitorResult } from "./monitors";
import { emptyPlotRecipe, validatePlotRecipe } from "../parser/plot/recipe";
import type { PlotRecipe } from "../parser/plot/types";

export type MonitorPairBasis = "step" | "time";

export interface MonitorPairOptions {
  /** Pair by frame index ("step") or by equal physical time ("time"). Default "step". */
  basis?: MonitorPairBasis;
  /** Chart title. Default "<B> vs <A>" (y against x). */
  title?: string;
}

export interface MonitorPairPlot {
  recipe: PlotRecipe;
  notes: string[];
}

/** First value column of a monitor result, or the reason it has none. */
function firstValueColumn(result: MonitorResult): { index: number; label: string; unit?: string } | { problem: string } {
  const cols = valueColumnIndexes(result.table);
  if (cols.length === 0) return { problem: `Monitor "${result.def.name}" evaluated to no value column.` };
  const c = cols[0];
  const col = result.table.columns[c];
  return { index: c, label: col.label, unit: col.unit ?? result.def.unit };
}

/**
 * Builds the paired XY recipe: x is monitor A, y is monitor B, one row per
 * shared step (or shared time), with `null` where a side has no row.
 * Throws naming the monitor when pairing is impossible.
 */
export function monitorPairPlot(a: MonitorResult, b: MonitorResult, opts: MonitorPairOptions = {}): MonitorPairPlot {
  const basis = opts.basis ?? "step";
  const notes: string[] = [];
  const ca = firstValueColumn(a);
  if ("problem" in ca) throw new Error(ca.problem);
  const cb = firstValueColumn(b);
  if ("problem" in cb) throw new Error(cb.problem);
  if (valueColumnIndexes(a.table).length > 1) {
    notes.push(`Monitor "${a.def.name}" has several value columns; pairing its first ("${ca.label}").`);
  }
  if (valueColumnIndexes(b.table).length > 1) {
    notes.push(`Monitor "${b.def.name}" has several value columns; pairing its first ("${cb.label}").`);
  }
  // Table layout (see monitorsFile.ts): column 0 is the time (a number for
  // in-file results, a step label otherwise), column 1 the frame index.
  const keyOf = (row: (number | string | null)[], defName: string): number => {
    if (basis === "step") {
      const f = row[1];
      if (typeof f !== "number" || !Number.isFinite(f)) throw new Error(`Monitor "${defName}" has a non-numeric frame index.`);
      return f;
    }
    const t = row[0];
    if (typeof t !== "number" || !Number.isFinite(t)) {
      throw new Error(
        `Monitor "${defName}" has no physical times (its axis is step labels); pair by step instead of by time.`
      );
    }
    return t;
  };
  const valOf = (row: (number | string | null)[], col: number, defName: string): number | null => {
    const v = row[col];
    if (v === null || v === undefined) return null;
    if (typeof v !== "number" || !Number.isFinite(v)) {
      throw new Error(`Monitor "${defName}" has a non-numeric value where a number belongs.`);
    }
    return v;
  };
  const byKey = new Map<number, { x: number | null; y: number | null }>();
  const take = (result: MonitorResult, col: number, put: (slot: { x: number | null; y: number | null }, v: number | null) => void): void => {
    for (const row of result.table.rows) {
      const key = keyOf(row, result.def.name);
      let slot = byKey.get(key);
      if (!slot) {
        slot = { x: null, y: null };
        byKey.set(key, slot);
      }
      put(slot, valOf(row, col, result.def.name));
    }
  };
  take(a, ca.index, (slot, v) => {
    slot.x = v;
  });
  take(b, cb.index, (slot, v) => {
    slot.y = v;
  });
  const keys = [...byKey.keys()].sort((m, n) => m - n);
  if (keys.length === 0 || !keys.some((k) => byKey.get(k)!.x !== null && byKey.get(k)!.y !== null)) {
    throw new Error(`Monitors "${a.def.name}" and "${b.def.name}" share no ${basis === "step" ? "steps" : "times"}.`);
  }
  const xUnit = ca.unit ? ` [${ca.unit}]` : "";
  const yUnit = cb.unit ? ` [${cb.unit}]` : "";
  const recipe = emptyPlotRecipe();
  recipe.sources.push({
    id: "pair",
    type: "inline",
    table: {
      columns: [
        { id: basis, label: basis === "step" ? "Frame index" : "Time", type: "number", domain: basis === "step" ? "frameIndex" : "physicalTime" },
        { id: "x", label: `${ca.label}${xUnit}`, type: "number", ...(ca.unit ? { unit: ca.unit } : {}) },
        { id: "y", label: `${cb.label}${yUnit}`, type: "number", ...(cb.unit ? { unit: cb.unit } : {}) },
      ],
      rows: keys.map((k) => {
        const slot = byKey.get(k)!;
        return [k, slot.x, slot.y];
      }),
      diagnostics: [],
    },
  });
  recipe.series.push({
    id: "pair",
    source: "pair",
    name: `${b.def.name} vs ${a.def.name}`,
    x: "x",
    y: "y",
  });
  recipe.presentation.family = "line";
  recipe.presentation.title = opts.title ?? `${b.def.name} vs ${a.def.name}`;
  recipe.presentation.xLabel = `${a.def.name}${xUnit}`;
  recipe.presentation.yLabel = `${b.def.name}${yUnit}`;
  recipe.presentation.lineMode = "lines+markers";
  const gaps = keys.filter((k) => byKey.get(k)!.x === null || byKey.get(k)!.y === null).length;
  if (gaps > 0) notes.push(`${gaps} ${basis === "step" ? "step(s)" : "time(s)"} present in only one monitor ${gaps === 1 ? "is" : "are"} gaps, never zeros.`);
  return { recipe: validatePlotRecipe(recipe), notes };
}
