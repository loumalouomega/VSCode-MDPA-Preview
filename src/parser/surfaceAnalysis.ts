/**
 * Geodesic paths, finite-volume face quality and field critical points (roadmap
 * item 113). Read-only reports; the ops that write fields or parts live in
 * `meshio181.ts` and reuse these.
 *
 * meshio++ 21.0.0's `criticalPoints` only finds points where the gradient
 * vanishes INSIDE a cell, which a linear cell never has (measured: none on any
 * linear mesh), so the extrema and saddles here are the piecewise-linear ones at
 * the nodes, classified natively.
 */
import { int32Buffer } from "./growBuffer";
import { decompositionFor } from "./cellDecomposition";
import { loadMeshio } from "./meshio";
import { meshioBlockOrder, modelToMeshio } from "./meshioConvert";
import { triangleSurfaceOf } from "./gridSample";
import { defaultTensorLayout, invariantOf, isSymmetricTensorField, tensorFromTuple } from "./tensorInvariants";
import { cellCategory, nodeIndexMap } from "./writers/writerCommon";
import type { EntityBlock, FieldData, MdpaModel } from "./types";

// --- geodesic paths -------------------------------------------------------

export interface GeodesicPathParams {
  from: number;
  to: number;
  /** `dijkstra` (along mesh edges, default) or `heat_trace` (across faces). */
  method?: "dijkstra" | "heat_trace";
  /** A Nodal field sampled at the path's nodes (dijkstra only). */
  variable?: string;
}

export interface GeodesicPathReport {
  method: "dijkstra" | "heat_trace";
  length: number;
  /** Straight-line distance between the two nodes. */
  euclidean: number;
  points: number[][];
  /** Arc length from `from` at each point. */
  distance: number[];
  /** Mesh node ids along the path (dijkstra only). */
  nodeIds?: number[];
  variable?: string;
  /** The field's value (see `nodalValues`) at each path node; null where it has none. */
  values?: (number | null)[];
  note: string;
}

const scalarOf = (f: FieldData, row: number, component?: number): number => {
  const o = row * f.components;
  if (f.components === 1) return f.values[o];
  if (component !== undefined) return f.values[o + component];
  return Math.hypot(...Array.from({ length: f.components }, (_, k) => f.values[o + k]));
};

/** One number per node: the component, or the magnitude of a vector, or the von Mises value of a stress or strain. */
export function nodalValues(model: MdpaModel, variable: string, component?: number): Map<number, number> {
  const f = model.fields.find((x) => x.kind === "Nodal" && x.variable === variable);
  if (!f) throw new Error(`No Nodal field named "${variable}".`);
  if (component !== undefined && !(Number.isInteger(component) && component >= 0 && component < f.components)) {
    throw new Error(`${variable} has ${f.components} component(s); component ${component} does not exist.`);
  }
  const out = new Map<number, number>();
  const layout = component === undefined && isSymmetricTensorField(f) ? defaultTensorLayout(f.components) : undefined;
  const vonMises = (r: number): number => {
    const t = tensorFromTuple(f.values.subarray(r * f.components, (r + 1) * f.components), layout!);
    return t ? invariantOf(t, "vonMises") : NaN;
  };
  for (let r = 0; r < f.ids.length; r++) {
    const v = layout ? vonMises(r) : scalarOf(f, r, component);
    if (Number.isFinite(v)) out.set(f.ids[r], v);
  }
  return out;
}

export async function geodesicPath(model: MdpaModel, params: GeodesicPathParams): Promise<GeodesicPathReport> {
  const method = params.method ?? "dijkstra";
  if (params.from === params.to) throw new Error("Choose two different nodes.");
  const { surface, note } = triangleSurfaceOf(model);
  const at = new Map<number, number>(Array.from(surface.nodeIds, (id, i) => [id, i]));
  const source = at.get(params.from);
  const target = at.get(params.to);
  if (source === undefined || target === undefined) {
    throw new Error(`Node ${source === undefined ? params.from : params.to} is not on the surface.`);
  }
  const m = await loadMeshio();
  const r = m.shortestPath(modelToMeshio({ ...surface, is3D: true }, []), { source, target, method });
  if (!r.reached) throw new Error("No path: the two nodes are on disconnected parts of the surface.");
  const raw = r.mesh.points;
  const points: number[][] = [];
  for (let i = 0; i < raw.length / 3; i++) points.push([raw[3 * i], raw[3 * i + 1], raw[3 * i + 2]]);
  const distance = Array.from((r.mesh.point_data?.["path:distance"] ?? []) as ArrayLike<number>, Number);
  // The kernel lists the path from the target back to the source on some methods.
  if (distance.length > 1 && distance[0] > distance[distance.length - 1]) {
    points.reverse();
    distance.reverse();
  }
  const xyz = (i: number): number[] => [surface.coords[3 * i], surface.coords[3 * i + 1], surface.coords[3 * i + 2]];
  const a = xyz(source);
  const b = xyz(target);
  const report: GeodesicPathReport = {
    method,
    length: r.totalLength,
    euclidean: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    points,
    distance,
    note,
  };
  if (method === "dijkstra") {
    const byPoint = new Map<string, number>();
    for (let i = 0; i < surface.nodeCount; i++) byPoint.set(xyz(i).join(), surface.nodeIds[i]);
    report.nodeIds = points.map((p) => byPoint.get(p.join())!).filter((id) => id !== undefined);
    if (params.variable) {
      const values = nodalValues(model, params.variable);
      report.variable = params.variable;
      report.values = report.nodeIds.map((id) => values.get(id) ?? null);
    }
  } else if (params.variable) {
    throw new Error("A field is sampled along dijkstra paths only (heat_trace points lie inside faces).");
  }
  return report;
}

export function describeGeodesicPath(r: GeodesicPathReport): string {
  const n = (x: number) => String(+x.toPrecision(5));
  return `Surface path ${n(r.length)} (straight line ${n(r.euclidean)}), ${r.points.length} point(s), ${r.method}.`;
}

// --- critical points ------------------------------------------------------

export interface CriticalPointsParams {
  variable: string;
  /** One component of a vector field (default its magnitude). */
  component?: number;
}

export interface CriticalPoint {
  type: "minimum" | "maximum" | "saddle";
  nodeId: number;
  value: number;
  position: number[];
  boundary: boolean;
}

export interface CriticalPointsReport {
  variable: string;
  numMinima: number;
  numMaxima: number;
  numSaddles: number;
  points: CriticalPoint[];
}

export function criticalPoints(model: MdpaModel, params: CriticalPointsParams): CriticalPointsReport {
  const values = nodalValues(model, params.variable, params.component);
  const volume = model.blocks.filter((b) => b.count > 0 && cellCategory(b.vtkCellType) === "volume");
  const blocks = volume.length ? volume : model.blocks.filter((b) => b.count > 0 && cellCategory(b.vtkCellType) === "surface");
  if (!blocks.length) throw new Error("There are no surface or volume cells to define neighbouring nodes.");
  const dim = volume.length ? 3 : 2;

  // Every simplex by its nodes, and the simplices around each node: a node's link,
  // and whether it is on the boundary, follow from those alone.
  const corners = dim + 1;
  const flat = int32Buffer();
  for (const b of blocks) {
    const d = decompositionFor(b.vtkCellType) as { tris?: readonly (readonly number[])[]; tets?: readonly (readonly number[])[] };
    const simplices = dim === 3 ? d.tets : d.tris;
    if (!simplices) throw new Error(`Cells of block "${b.name}" cannot be split into simplices.`);
    for (let c = 0; c < b.count; c++) {
      for (const local of simplices) for (const k of local) flat.push(b.connectivity[c * b.stride + k]);
    }
  }
  const simplexIds = flat.view();
  // Rows: the model's nodes, then any id only the cells mention.
  const at = nodeIndexMap(model);
  const extra = new Map<number, number>();
  const ids = Array.from(model.nodeIds.subarray(0, model.nodeCount));
  const rows = Int32Array.from(simplexIds, (id) => {
    const row = at.get(id) ?? extra.get(id);
    if (row !== undefined) return row;
    extra.set(id, ids.length);
    return ids.push(id) - 1;
  });
  const starts = new Int32Array(ids.length + 1);
  for (const r of rows) starts[r + 1]++;
  for (let v = 0; v < ids.length; v++) starts[v + 1] += starts[v];
  const next = starts.slice(0, ids.length);
  const incident = new Int32Array(rows.length);
  for (let i = 0; i < rows.length; i++) incident[next[rows[i]]++] = Math.floor(i / corners);
  const valueAt = Float64Array.from(ids, (id) => values.get(id) ?? NaN); // stored values are finite

  /** A facet with `v` that only one simplex around `v` has: `v` is on the boundary. */
  const onBoundary = (v: number): boolean => {
    // A facet with `v` is named by its other nodes, one (2D) or two (3D) of them.
    const facets: number[] = [];
    for (let q = starts[v]; q < starts[v + 1]; q++) {
      if (q > starts[v] && incident[q] === incident[q - 1]) continue; // degenerate: `v` twice
      const base = incident[q] * corners;
      for (let skip = 0; skip < corners; skip++) {
        let own = false;
        let lo = -1;
        let hi = -1;
        for (let k = 0; k < corners; k++) {
          if (k === skip) continue;
          const n = rows[base + k];
          if (n === v && !own) own = true;
          else if (lo < 0) lo = n;
          else hi = n;
        }
        if (!own) continue;
        facets.push(hi < 0 ? lo : Math.min(lo, hi) * ids.length + Math.max(lo, hi));
      }
    }
    facets.sort((x, y) => x - y);
    return facets.some((f, i) => f !== facets[i - 1] && f !== facets[i + 1]);
  };

  // Union-find over the current node's link, in local numbers.
  const localOf = new Int32Array(ids.length).fill(-1);
  const link: number[] = [];
  const parent: number[] = [];
  const isLower: boolean[] = [];
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };

  const points: CriticalPoint[] = [];
  for (let v = 0; v < ids.length; v++) {
    const value = valueAt[v];
    if (starts[v] === starts[v + 1] || value !== value) continue;
    link.length = parent.length = isLower.length = 0;
    let known = true;
    for (let q = starts[v]; q < starts[v + 1]; q++) {
      for (let k = 0; k < corners; k++) {
        const n = rows[incident[q] * corners + k];
        if (n === v || localOf[n] >= 0) continue;
        const w = valueAt[n];
        if (w !== w) known = false;
        localOf[n] = link.length;
        parent.push(link.length);
        link.push(n);
        // Ties break on the node id, so a plateau yields one extremum and not one per node.
        isLower.push(w < value || (w === value && ids[n] < ids[v]));
      }
    }
    let lower = 0;
    let upper = 0;
    if (known && link.length > 0) {
      // Neighbours on the same side that share a simplex with `v` are connected.
      for (let q = starts[v]; q < starts[v + 1]; q++) {
        const base = incident[q] * corners;
        for (let i = 0; i < corners; i++) {
          const a = localOf[rows[base + i]];
          if (a < 0) continue;
          for (let j = i + 1; j < corners; j++) {
            const b = localOf[rows[base + j]];
            if (b >= 0 && isLower[a] === isLower[b]) parent[root(a)] = root(b);
          }
        }
      }
      for (let i = 0; i < link.length; i++) {
        if (parent[i] !== i) continue;
        if (isLower[i]) lower++;
        else upper++;
      }
    }
    for (const n of link) localOf[n] = -1;
    if (!known || link.length === 0) continue;

    let type: CriticalPoint["type"] | undefined;
    if (!lower) type = "minimum";
    else if (!upper) type = "maximum";
    else if (lower > 1 || upper > 1) type = "saddle";
    if (!type) continue;
    const boundary = onBoundary(v);
    if (type === "saddle" && boundary) continue;
    points.push({
      type,
      nodeId: ids[v],
      value,
      position: [model.coords[3 * v], model.coords[3 * v + 1], model.coords[3 * v + 2]],
      boundary,
    });
  }
  points.sort((a, b) => a.type.localeCompare(b.type) || a.value - b.value || a.nodeId - b.nodeId);
  const count = (t: CriticalPoint["type"]) => points.filter((p) => p.type === t).length;
  return { variable: params.variable, numMinima: count("minimum"), numMaxima: count("maximum"), numSaddles: count("saddle"), points };
}

export function describeCriticalPoints(r: CriticalPointsReport): string {
  return `${r.variable}: ${r.numMinima} minimum(s), ${r.numMaxima} maximum(s), ${r.numSaddles} saddle(s) at the nodes.`;
}

// --- finite-volume face quality -------------------------------------------

export const FVM_METRICS = [
  { key: "nonOrthogonality", array: "fvm:non_orthogonality", field: "FVM_NON_ORTHOGONALITY", label: "non-orthogonality (deg)" },
  { key: "skewness", array: "fvm:face_skewness", field: "FVM_SKEWNESS", label: "face skewness" },
  { key: "volumeRatio", array: "fvm:volume_ratio", field: "FVM_VOLUME_RATIO", label: "volume ratio" },
] as const;

export interface FvmMetricStats {
  max: number;
  mean: number;
  /** The worst cells, largest value first. */
  worst: { id: number; value: number }[];
}

export interface FvmQuality {
  numCells: number;
  numInteriorFaces: number;
  numNegativePyramids: number;
  /** Per volume cell, in the order of `ids`. */
  ids: Int32Array;
  values: Record<(typeof FVM_METRICS)[number]["key"], Float64Array>;
}

export async function fvmQuality(model: MdpaModel): Promise<FvmQuality> {
  const only: MdpaModel = {
    ...model,
    blocks: model.blocks.filter((b) => b.count > 0 && b.kind === "Elements" && cellCategory(b.vtkCellType) === "volume"),
    fields: [],
    subModelParts: [],
    is3D: true,
  };
  if (!only.blocks.length) throw new Error("Finite-volume face quality needs volume Elements.");
  const m = await loadMeshio();
  const r = m.attachFvmQuality(modelToMeshio(only, []));
  const order: EntityBlock[] = meshioBlockOrder(only);
  const total = order.reduce((n, b) => n + b.count, 0);
  const ids = new Int32Array(total);
  let o = 0;
  for (const b of order) for (let c = 0; c < b.count; c++) ids[o++] = b.entityIds[c];
  const values = {} as FvmQuality["values"];
  for (const metric of FVM_METRICS) {
    const flat = new Float64Array(total);
    let i = 0;
    for (const block of (r.mesh.cell_data?.[metric.array] ?? []) as ArrayLike<number>[]) {
      for (let c = 0; c < block.length; c++) flat[i++] = Number(block[c]);
    }
    if (i !== total) throw new Error(`fvm quality: ${metric.array} has ${i} values for ${total} cells.`);
    values[metric.key] = flat;
  }
  return { numCells: total, numInteriorFaces: Number(r.numInteriorFaces), numNegativePyramids: Number(r.numNegativePyramids), ids, values };
}

export function fvmStats(q: FvmQuality, limit = 20): Record<string, FvmMetricStats> {
  const out: Record<string, FvmMetricStats> = {};
  for (const metric of FVM_METRICS) {
    const v = q.values[metric.key];
    const rows: { id: number; value: number }[] = [];
    let sum = 0;
    for (let i = 0; i < v.length; i++) {
      if (!Number.isFinite(v[i])) continue;
      rows.push({ id: q.ids[i], value: v[i] });
      sum += v[i];
    }
    rows.sort((a, b) => b.value - a.value || a.id - b.id);
    out[metric.key] = { max: rows[0]?.value ?? NaN, mean: rows.length ? sum / rows.length : NaN, worst: rows.slice(0, limit) };
  }
  return out;
}
