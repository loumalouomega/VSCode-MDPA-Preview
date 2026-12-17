/**
 * Shape history of a boundary over a run (roadmap item 83).
 *
 * Two forms, one plumbing. The part form draws one SubModelPart's outline at
 * several frames in one view: 2D surface/line cells contribute every edge; 3D
 * volume cells contribute boundary + feature edges (item 90's
 * `deformOutlineLines` rule). The isovalue form draws one level of a nodal
 * field the same way: the contour lines in 2D, and boundary + feature edges
 * of the contour triangles in 3D (static edges, not a view silhouette). Both
 * run on deformed coordinates when a displacement field is named — for the
 * isovalue form the warp happens before contouring, so the level is read on
 * the deformed shape. Pure runner, no vscode/worker imports: the series-scan
 * worker and the host fallback run the identical code, and the result is
 * plain typed-array data that structured-clones across.
 */

import type { SeriesStep } from "./fieldSeries";
import { findSubModelPart } from "./subModelPartExtract";
import { prepareNodes, type Cell, type PreparedNodes } from "./render/displayGeometry";
import { deformOutlineLines } from "./render/deformOutline";
import { computeIsoSurfaceTs } from "./isoSurface";
import type { FieldData, MdpaModel } from "./types";

/** The isovalue form: one level of one nodal field, at every chosen frame. */
export interface ShapeHistoryIsoSpec {
  /** Nodal field to contour (a cell field is refused by name). */
  field: string;
  /** Vector component index, or "mag" (default) for the magnitude. */
  component?: number | "mag";
  /** The level drawn at every frame. */
  value: number;
}

export interface ShapeHistorySpec {
  /** SubModelPart path whose outline is drawn at every chosen frame (part form). */
  part?: string;
  /** Isovalue form; exactly one of `part`/`iso` must be set. */
  iso?: ShapeHistoryIsoSpec;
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
  part?: string;
  iso?: ShapeHistoryIsoSpec;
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

/** Reduce a nodal field to the scalar the level is read on (component or magnitude). */
function scalarField(field: FieldData, iso: ShapeHistoryIsoSpec): FieldData {
  const comp = iso.component ?? "mag";
  if (comp !== "mag" && (comp < 0 || comp >= field.components)) {
    throw new Error(`"${iso.field}" has no component ${comp}.`);
  }
  const w = field.components;
  const values = new Float64Array(field.ids.length);
  for (let i = 0; i < field.ids.length; i++) {
    if (comp === "mag") {
      if (w === 1) {
        values[i] = field.values[i];
      } else {
        let s = 0;
        for (let k = 0; k < w; k++) {
          const v = field.values[i * w + k];
          s += v * v;
        }
        values[i] = Math.sqrt(s);
      }
    } else {
      values[i] = field.values[i * w + comp];
    }
  }
  return { kind: "Nodal", variable: field.variable, components: 1, ids: field.ids, values };
}

/**
 * Boundary + feature edges of a contour triangle soup, as segment endpoints:
 * an edge used by one triangle is boundary; an edge shared by two is kept when
 * the angle between the face normals reaches `featureAngleDeg` (item 90's
 * rule over the contour's own triangles); a non-manifold edge is kept. Stops
 * at `maxSegments` and reports `truncated`.
 */
export function isoFeatureEdges(
  points: Float32Array,
  triangles: Uint32Array,
  featureAngleDeg = 30,
  maxSegments: number
): { lines: Float32Array; segments: number; truncated: boolean } {
  const triCount = Math.floor(triangles.length / 3);
  const normals = new Float64Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    const a = triangles[t * 3] * 3;
    const b = triangles[t * 3 + 1] * 3;
    const c = triangles[t * 3 + 2] * 3;
    const ux = points[b] - points[a];
    const uy = points[b + 1] - points[a + 1];
    const uz = points[b + 2] - points[a + 2];
    const vx = points[c] - points[a];
    const vy = points[c + 1] - points[a + 1];
    const vz = points[c + 2] - points[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) {
      normals[t * 3] = nx / len;
      normals[t * 3 + 1] = ny / len;
      normals[t * 3 + 2] = nz / len;
    }
  }
  const edges = new Map<string, { a: number; b: number; tris: number[] }>();
  const addEdge = (p: number, q: number, t: number): void => {
    const a = Math.min(p, q);
    const b = Math.max(p, q);
    const key = `${a}_${b}`;
    const e = edges.get(key);
    if (e) e.tris.push(t);
    else edges.set(key, { a, b, tris: [t] });
  };
  for (let t = 0; t < triCount; t++) {
    addEdge(triangles[t * 3], triangles[t * 3 + 1], t);
    addEdge(triangles[t * 3 + 1], triangles[t * 3 + 2], t);
    addEdge(triangles[t * 3 + 2], triangles[t * 3], t);
  }
  const cosFeature = Math.cos((Math.max(0, Math.min(180, featureAngleDeg)) * Math.PI) / 180);
  const out: number[] = [];
  let truncated = false;
  for (const e of edges.values()) {
    let keep = e.tris.length !== 2;
    if (!keep) {
      const [t0, t1] = e.tris;
      const n0 = t0 * 3;
      const n1 = t1 * 3;
      const has0 = normals[n0] !== 0 || normals[n0 + 1] !== 0 || normals[n0 + 2] !== 0;
      const has1 = normals[n1] !== 0 || normals[n1 + 1] !== 0 || normals[n1 + 2] !== 0;
      const dot = normals[n0] * normals[n1] + normals[n0 + 1] * normals[n1 + 1] + normals[n0 + 2] * normals[n1 + 2];
      keep = !has0 || !has1 || dot <= cosFeature;
    }
    if (!keep) continue;
    if (out.length / 6 >= maxSegments) {
      truncated = true;
      break;
    }
    for (const p of [e.a, e.b]) {
      const o = p * 3;
      out.push(points[o], points[o + 1], points[o + 2]);
    }
  }
  return { lines: Float32Array.from(out), segments: out.length / 6, truncated };
}

/** Segment endpoint coordinates of one frame's isovalue. Throws naming the field/level. */
function isoFrameLines(
  model: MdpaModel,
  spec: ShapeHistorySpec
): { lines: Float32Array; segments: number; truncated: boolean } {
  const iso = spec.iso!;
  const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === iso.field);
  if (!field) {
    const elsewhere = model.fields.find((f) => f.variable === iso.field);
    throw new Error(
      elsewhere
        ? `"${iso.field}" is a ${elsewhere.kind} field, which is piecewise constant and has no level set — move it to the nodes with Average field first.`
        : `no Nodal field "${iso.field}" in this frame`
    );
  }
  const scalar = scalarField(field, iso);
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of scalar.values) {
    if (Number.isFinite(v)) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  if (!(iso.value >= lo && iso.value <= hi)) {
    throw new Error(`"${iso.field}" never reaches ${iso.value} in this frame (range ${lo}..${hi}).`);
  }
  const source = spec.variable ? { ...model, coords: warpedPrep(model, spec.variable, spec.scale ?? 1).coords } : model;
  const maxSegments = spec.maxSegments ?? SHAPE_HISTORY_MAX_SEGMENTS;
  const contour = computeIsoSurfaceTs(source, scalar, iso.value);
  if (contour.points.length === 0) {
    throw new Error(`"${iso.field}" crosses no cell in this frame at ${iso.value}.`);
  }
  if (contour.is2D) {
    const idx = contour.lines;
    const take = Math.min(idx.length, maxSegments * 2);
    const lines = new Float32Array(take * 3);
    for (let i = 0; i < take; i++) {
      const p = idx[i] * 3;
      lines[i * 3] = contour.points[p];
      lines[i * 3 + 1] = contour.points[p + 1];
      lines[i * 3 + 2] = contour.points[p + 2];
    }
    return { lines, segments: take / 2, truncated: idx.length > take };
  }
  return isoFeatureEdges(contour.points, contour.triangles, spec.featureAngleDeg ?? 30, maxSegments);
}

/** Segment endpoint coordinates of one frame's outline. Throws naming the part (or field/level). */
export function shapeHistoryFrameLines(
  model: MdpaModel,
  spec: ShapeHistorySpec
): { lines: Float32Array; segments: number; truncated: boolean } {
  if (spec.iso) return isoFrameLines(model, spec);
  if (!spec.part) throw new Error("shapeHistory needs a SubModelPart path or an isovalue.");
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
  if (spec.part && spec.iso) throw new Error("shapeHistory takes a SubModelPart or an isovalue, not both.");
  if (!spec.part && !spec.iso) throw new Error("shapeHistory needs a SubModelPart path or an isovalue.");
  if (spec.iso) {
    if (!spec.iso.field) throw new Error("shapeHistory isovalue needs a field name.");
    if (!Number.isFinite(spec.iso.value)) throw new Error("shapeHistory isovalue must be a finite number.");
    const c = spec.iso.component;
    if (c !== undefined && c !== "mag" && (!Number.isInteger(c) || c < 0)) {
      throw new Error("shapeHistory component must be \"mag\" or a non-negative integer.");
    }
  }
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
    ...(spec.part ? { part: spec.part } : {}),
    ...(spec.iso ? { iso: { ...spec.iso } } : {}),
    ...(spec.variable ? { variable: spec.variable } : {}),
    scale: spec.scale ?? 1,
    frames,
    skipped,
    cancelled,
    totalSegments,
    truncated,
  };
}
