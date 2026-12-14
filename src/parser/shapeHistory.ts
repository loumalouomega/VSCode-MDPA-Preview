/**
 * Shape history of a boundary over a run (roadmap item 83).
 *
 * For one SubModelPart (or, in the panel, one isovalue's worth of frames — the
 * part form ships here), draws the part's outline at several frames in one
 * view: 2D surface/line cells contribute every edge; 3D volume cells contribute
 * boundary + feature edges (item 90's `deformOutlineLines` rule), on deformed
 * coordinates when a displacement field is named. Pure runner, no vscode/worker
 * imports: the series-scan worker and the host fallback run the identical code,
 * and the result is plain typed-array data that structured-clones across.
 */

import type { SeriesStep } from "./fieldSeries";
import { findSubModelPart } from "./subModelPartExtract";
import { prepareNodes, type Cell, type PreparedNodes } from "./render/displayGeometry";
import { deformOutlineLines } from "./render/deformOutline";
import type { MdpaModel } from "./types";

export interface ShapeHistorySpec {
  /** SubModelPart path whose outline is drawn at every chosen frame. */
  part: string;
  /** Nodal displacement field; absent = the frames' own coordinates. */
  variable?: string;
  /** Displacement scale (default 1). */
  scale?: number;
  /** Take every Nth frame (default 1). */
  stride?: number;
  /** First frame index inclusive (default 0). */
  from?: number;
  /** Last frame index inclusive (default last). */
  to?: number;
  /** Feature-edge angle in degrees (default item 90's 30). */
  featureAngleDeg?: number;
  /** Total segment budget across frames (default 500,000). */
  maxSegments?: number;
}

export interface ShapeHistoryFrame {
  label: string;
  frameIndex: number;
  /** Physical time parsed from the label, or the frame index when unparsable. */
  time: number;
  /** Segment endpoint coordinates (x,y,z per point, pairs per segment). */
  lines: Float32Array;
  segments: number;
}

export interface ShapeHistorySkipped {
  label: string;
  frameIndex: number;
  reason: string;
}

export interface ShapeHistoryResult {
  part: string;
  variable?: string;
  scale: number;
  frames: ShapeHistoryFrame[];
  skipped: ShapeHistorySkipped[];
  cancelled: boolean;
  totalSegments: number;
  truncated: boolean;
}

export interface ShapeHistoryScanOptions {
  signal?: AbortSignal;
  onProgress?(done: number, total: number, label: string): void;
}

export const SHAPE_HISTORY_MAX_SEGMENTS = 500_000;

/** The part's cells, from its element/condition/geometry id sets. */
function partCells(model: MdpaModel, partPath: string): Cell[] | undefined {
  const part = findSubModelPart(model, partPath);
  if (!part) return undefined;
  const sets = {
    Elements: new Set(part.elementIds),
    Conditions: new Set(part.conditionIds),
    Geometries: new Set(part.geometryIds),
  } as const;
  const cells: Cell[] = [];
  for (const block of model.blocks) {
    const set = sets[block.kind];
    if (!set || set.size === 0) continue;
    for (let i = 0; i < block.count; i++) {
      const id = block.entityIds[i];
      if (!set.has(id)) continue;
      cells.push({
        cellType: block.vtkCellType,
        nodeIds: block.connectivity.subarray(i * block.stride, (i + 1) * block.stride),
        entityId: id,
      });
    }
  }
  return cells;
}

/** Node table warped by `variable` × `scale` (a missing row leaves the node put). */
function warpedPrep(model: MdpaModel, variable: string | undefined, scale: number): PreparedNodes {
  const prep = prepareNodes(model);
  if (!variable) return prep;
  const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
  if (!field) throw new Error(`no Nodal field "${variable}" in this frame`);
  const coords = Float32Array.from(prep.coords);
  const w = field.components;
  for (let i = 0; i < field.ids.length; i++) {
    const at = prep.index.get(field.ids[i]);
    if (at === undefined) continue;
    const dx = field.values[i * w];
    const dy = w > 1 ? field.values[i * w + 1] : 0;
    const dz = w > 2 ? field.values[i * w + 2] : 0;
    coords[at * 3] += scale * dx;
    coords[at * 3 + 1] += scale * dy;
    coords[at * 3 + 2] += scale * dz;
  }
  return { index: prep.index, coords };
}

/** Segment endpoint coordinates of one frame's outline. Throws naming the part. */
export function shapeHistoryFrameLines(
  model: MdpaModel,
  spec: ShapeHistorySpec
): { lines: Float32Array; segments: number; truncated: boolean } {
  const cells = partCells(model, spec.part);
  if (!cells) throw new Error(`SubModelPart "${spec.part}" is not in this frame`);
  if (cells.length === 0) throw new Error(`SubModelPart "${spec.part}" carries no cells in this frame`);
  const prep = warpedPrep(model, spec.variable, spec.scale ?? 1);
  const outlined = deformOutlineLines(cells, prep, {
    ...(spec.featureAngleDeg !== undefined ? { featureAngleDeg: spec.featureAngleDeg } : {}),
    ...(spec.maxSegments !== undefined ? { maxSegments: spec.maxSegments } : {}),
  });
  const g = outlined.geometry;
  const idx = g.lines ?? new Uint32Array(0);
  const lines = new Float32Array(idx.length * 3);
  for (let i = 0; i < idx.length; i++) {
    const p = idx[i] * 3;
    lines[i * 3] = g.points[p];
    lines[i * 3 + 1] = g.points[p + 1];
    lines[i * 3 + 2] = g.points[p + 2];
  }
  return { lines, segments: outlined.segments, truncated: outlined.truncated };
}

function parseTime(label: string, fallback: number): number {
  const v = Number(label);
  return Number.isFinite(v) ? v : fallback;
}

/**
 * Loads the chosen steps and outlines the part in each. A frame missing the
 * part (or the displacement field) is skipped and named; cancel keeps the
 * frames already read. The segment budget stops the scan with `truncated`.
 */
export async function collectShapeHistory(
  steps: SeriesStep[],
  spec: ShapeHistorySpec,
  opts: ShapeHistoryScanOptions = {}
): Promise<ShapeHistoryResult> {
  if (!spec.part) throw new Error("shapeHistory needs a SubModelPart path.");
  const stride = spec.stride ?? 1;
  if (!Number.isInteger(stride) || stride < 1) throw new Error("shapeHistory stride must be an integer >= 1.");
  const from = spec.from ?? 0;
  const to = spec.to ?? steps.length - 1;
  const picked = steps.filter((s) => s.frameIndex >= from && s.frameIndex <= to).filter((_, i) => i % stride === 0);
  if (picked.length === 0) throw new Error("shapeHistory: no frames in the chosen range.");
  const maxSegments = spec.maxSegments ?? SHAPE_HISTORY_MAX_SEGMENTS;
  const frames: ShapeHistoryFrame[] = [];
  const skipped: ShapeHistorySkipped[] = [];
  let totalSegments = 0;
  let truncated = false;
  let cancelled = false;
  for (let i = 0; i < picked.length; i++) {
    if (opts.signal?.aborted) {
      cancelled = true;
      break;
    }
    const st = picked[i];
    opts.onProgress?.(i, picked.length, st.label);
    let model: MdpaModel;
    try {
      model = await st.load(opts.signal);
    } catch (err) {
      if (opts.signal?.aborted) {
        cancelled = true;
        break;
      }
      skipped.push({ label: st.label, frameIndex: st.frameIndex, reason: err instanceof Error ? err.message : String(err) });
      continue;
    }
    try {
      const budget = maxSegments - totalSegments;
      if (budget <= 0) {
        truncated = true;
        break;
      }
      const r = shapeHistoryFrameLines(model, { ...spec, maxSegments: budget });
      frames.push({ label: st.label, frameIndex: st.frameIndex, time: parseTime(st.label, st.frameIndex), lines: r.lines, segments: r.segments });
      totalSegments += r.segments;
      if (r.truncated) truncated = true;
    } catch (err) {
      skipped.push({ label: st.label, frameIndex: st.frameIndex, reason: err instanceof Error ? err.message : String(err) });
    }
  }
  opts.onProgress?.(picked.length, picked.length, "done");
  return {
    part: spec.part,
    ...(spec.variable ? { variable: spec.variable } : {}),
    scale: spec.scale ?? 1,
    frames,
    skipped,
    cancelled,
    totalSegments,
    truncated,
  };
}
