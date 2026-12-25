// Separate places where a nodal field peaks, ranked. Peaks are joined when the
// dip between them is shallow (topological persistence) or when they are close.
// A finer mesh tells a settling peak from one that keeps rising.

import { nodalValues } from "./surfaceAnalysis";
import { nodeIndexMap } from "./writers/writerCommon";
import type { MdpaModel } from "./types";

export interface HotSpotParams {
  variable: string;
  component?: number;
  /** Peaks closer than this are one hot spot (model length units, default 0). */
  distance?: number;
  /** Peaks with less than this share of the field's range between them are one (default 0.05). */
  drop?: number;
  limit?: number;
}

export interface HotSpot {
  rank: number;
  value: number;
  nodeId: number;
  position: number[];
  subModelParts: string[];
  /** Value on each finer mesh, matched by place; null where no hot spot is near. */
  refined?: (number | null)[];
  /** Relative change from the coarsest to the finest matched value. */
  change?: number;
  stillGrowing?: boolean;
}

export interface HotSpotReport {
  variable: string;
  hotSpots: HotSpot[];
  /** Hot spots found beyond `limit`. */
  omitted: number;
}

function partsOf(model: MdpaModel, nodeId: number): string[] {
  const names: string[] = [];
  const visit = (list: MdpaModel["subModelParts"], prefix: string) => {
    for (const p of list) {
      if (p.nodeIds.includes(nodeId)) names.push(prefix + p.name);
      visit(p.children, `${prefix}${p.name}.`);
    }
  };
  visit(model.subModelParts, "");
  return names;
}

export function hotSpots(model: MdpaModel, params: HotSpotParams): HotSpotReport {
  const { variable, distance = 0, drop = 0.05, limit = 10 } = params;
  if (!(distance >= 0 && drop >= 0 && drop <= 1)) throw new Error("distance must be 0 or more, and drop between 0 and 1.");
  const values = nodalValues(model, variable, params.component);
  const at = nodeIndexMap(model);
  const near: number[][] = Array.from({ length: model.nodeCount }, () => []);
  for (const b of model.blocks) {
    for (let c = 0; c < b.count; c++) {
      const rows: number[] = [];
      for (let k = 0; k < b.stride; k++) {
        const row = at.get(b.connectivity[c * b.stride + k]);
        if (row !== undefined) rows.push(row);
      }
      for (const a of rows) for (const n of rows) if (a !== n) near[a].push(n);
    }
  }
  const value = new Float64Array(model.nodeCount).fill(NaN);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < model.nodeCount; i++) {
    const v = values.get(model.nodeIds[i]);
    if (v === undefined || !near[i].length) continue;
    value[i] = v;
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  const order: number[] = [];
  for (let i = 0; i < model.nodeCount; i++) if (!Number.isNaN(value[i])) order.push(i);
  if (!order.length) throw new Error(`"${variable}" has no value on any node of a cell.`);
  order.sort((a, b) => value[b] - value[a] || a - b);

  // Flood from the top: a region is born at a peak and dies where it meets a
  // higher one. It stays separate if it fell far enough before meeting.
  const parent = new Int32Array(model.nodeCount).fill(-1);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const peaks: number[] = [];
  const least = drop * (max - min);
  for (const v of order) {
    parent[v] = v;
    for (const n of near[v]) {
      if (parent[n] < 0) continue;
      let a = root(v), b = root(n);
      if (a === b) continue;
      if (value[b] > value[a] || (value[b] === value[a] && b < a)) [a, b] = [b, a];
      // The root of a region is its peak; `b` is the lower one.
      if (b !== v && value[b] - value[v] >= least && value[b] > value[v]) peaks.push(b);
      parent[b] = a;
    }
  }
  // Every region that never met a higher one (one per connected piece).
  for (const v of order) if (root(v) === v) peaks.push(v);
  peaks.sort((a, b) => value[b] - value[a] || a - b);
  const pos = (i: number) => [model.coords[3 * i], model.coords[3 * i + 1], model.coords[3 * i + 2]];
  const kept: number[] = [];
  for (const p of peaks) {
    const here = pos(p);
    if (distance > 0 && kept.some((k) => Math.hypot(...pos(k).map((x, i) => x - here[i])) < distance)) continue;
    kept.push(p);
  }
  return {
    variable,
    omitted: Math.max(0, kept.length - limit),
    hotSpots: kept.slice(0, limit).map((p, i) => ({
      rank: i + 1,
      value: value[p],
      nodeId: model.nodeIds[p],
      position: pos(p),
      subModelParts: partsOf(model, model.nodeIds[p]),
    })),
  };
}

export interface RefinementOptions {
  /** How far apart matching peaks may lie (default 5% of the model's diagonal). */
  matchDistance?: number;
  /** Relative rise that still counts as settled (default 0.05). */
  tolerance?: number;
}

/** `finer` meshes coarsest first. A peak is marked only if it rose on every one of them. */
export function hotSpotsAcross(
  model: MdpaModel,
  finer: MdpaModel[],
  params: HotSpotParams,
  options: RefinementOptions = {}
): HotSpotReport {
  const report = hotSpots(model, params);
  if (!finer.length) return report;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < model.nodeCount * 3; i++) {
    lo[i % 3] = Math.min(lo[i % 3], model.coords[i]);
    hi[i % 3] = Math.max(hi[i % 3], model.coords[i]);
  }
  const reach = options.matchDistance ?? 0.05 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const tolerance = options.tolerance ?? 0.05;
  // Every peak of the finer meshes is a candidate, not only the first few.
  const all = finer.map((m) => hotSpots(m, { ...params, limit: Infinity }).hotSpots);
  for (const spot of report.hotSpots) {
    const gap = (s: HotSpot) => Math.hypot(...s.position.map((x, i) => x - spot.position[i]));
    spot.refined = all.map((list) => {
      const close = list.filter((s) => gap(s) <= reach).sort((a, b) => gap(a) - gap(b))[0];
      return close ? close.value : null;
    });
    const last = spot.refined[spot.refined.length - 1];
    if (last === null || spot.value === 0) continue;
    spot.change = (last - spot.value) / Math.abs(spot.value);
    const series = [spot.value, ...spot.refined];
    const rose = series.every((v, i) => i === 0 || (v !== null && v > (series[i - 1] as number)));
    const previous = series[series.length - 2];
    spot.stillGrowing = rose && previous !== null && (last - previous) / Math.abs(previous) > tolerance;
  }
  return report;
}

export function describeHotSpots(r: HotSpotReport): string {
  const growing = r.hotSpots.filter((s) => s.stillGrowing).length;
  return `${r.variable}: ${r.hotSpots.length + r.omitted} hot spot(s)${growing ? `, ${growing} still growing with refinement (possibly a sharp corner)` : ""}.`;
}
