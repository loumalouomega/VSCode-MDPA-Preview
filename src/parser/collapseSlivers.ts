/**
 * Collapse degenerate simplices — tetrahedra and triangles whose volume or
 * area is below a stated fraction of the median — by collapsing their shortest
 * edge (roadmap item 93).
 *
 * A candidate is processed smallest-measure first; the collapse merges the
 * edge's higher-id endpoint into the lower-id one (the mergeNodes
 * representative convention). A collapse is refused — and counted, never
 * silent — when any previously-valid neighbour would flip orientation or go
 * degenerate, when it touches a higher-order cell, or when a corner node is
 * missing. SubModelParts, constraints and fields follow the merged nodes
 * through the same `applyNodeMergeMap` tail `mergeNodes` uses, so there is one
 * rule for what a merge carries; collapsed cells themselves are dropped like a
 * `deleteEntities` removal (Elemental/Conditional fields sliced to survivors).
 *
 * Pure module (no vscode / DOM / wasm).
 */

import { EntityKind, MdpaModel } from "./types";
import { VtkCellType } from "./geometryMap";
import { decompositionFor } from "./cellDecomposition";
import { applyNodeMergeMap } from "./mergeNodes";
import { sliceBlock, sliceField } from "./subModelPartExtract";

export interface CollapseSliversOptions {
  /** Collapse cells below this fraction of the per-kind median (default 0.05). */
  fraction?: number;
}

export interface CollapsedRefusal {
  kind: EntityKind;
  id: number;
  reason: string;
}

export interface CollapseSliversResult {
  model: MdpaModel;
  /** Sliver cells removed. */
  collapsed: number;
  collapsedIds: { kind: EntityKind; id: number }[];
  /** Candidates left in place, with reasons. */
  refused: number;
  refusedIds: CollapsedRefusal[];
  medianVolume: number;
  medianArea: number;
}

type V3 = [number, number, number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

function tetVolume(a: V3, b: V3, c: V3, d: V3): number {
  return dot(cross(sub(b, a), sub(c, a)), sub(d, a)) / 6;
}

function triArea(a: V3, b: V3, c: V3): number {
  return norm(cross(sub(b, a), sub(c, a))) / 2;
}

/** Linear cell types a collapse may touch; anything higher-order is refused. */
const LINEAR_TYPES = new Set<number>([
  VtkCellType.VERTEX,
  VtkCellType.LINE,
  VtkCellType.TRIANGLE,
  VtkCellType.QUAD,
  VtkCellType.TETRA,
  VtkCellType.HEXAHEDRON,
  VtkCellType.WEDGE,
  VtkCellType.PYRAMID,
]);

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

interface CellRef {
  block: number;
  index: number;
}

interface Candidate extends CellRef {
  kind: EntityKind;
  id: number;
  measure: number;
}

const keyOf = (ref: CellRef): string => `${ref.block}:${ref.index}`;

/**
 * Signed orientation of one cell's decomposition: tetrahedron volumes for
 * volume cells, triangle normals for surface cells. Line/point cells carry no
 * orientation. Returns undefined when the type has no decomposition.
 */
function orientedMeasures(
  vtkCellType: number | undefined,
  corners: V3[]
): { volumes: number[]; normals: V3[] } | undefined {
  const dec = decompositionFor(vtkCellType);
  if (dec.corners <= 0 || corners.length < dec.corners) return undefined;
  const pts = corners.slice(0, dec.corners);
  if (dec.tets) {
    return {
      volumes: dec.tets.map((t) => tetVolume(pts[t[0]], pts[t[1]], pts[t[2]], pts[t[3]])),
      normals: [],
    };
  }
  if (dec.tris) {
    return {
      volumes: [],
      normals: dec.tris.map((t) => cross(sub(pts[t[1]], pts[t[0]]), sub(pts[t[2]], pts[t[0]]))),
    };
  }
  return { volumes: [], normals: [] };
}

export interface CollapseSliversKernel {
  collapseSlivers(
    model: MdpaModel,
    opts: CollapseSliversOptions
  ): CollapseSliversResult | { problem: string };
}

export function collapseSlivers(
  model: MdpaModel,
  opts: CollapseSliversOptions = {},
  kernel?: CollapseSliversKernel
): CollapseSliversResult | { problem: string } {
  if (!kernel) return collapseSliversTs(model, opts);
  return kernel.collapseSlivers(model, opts);
}

export function collapseSliversTs(
  model: MdpaModel,
  opts: CollapseSliversOptions = {}
): CollapseSliversResult | { problem: string } {
  const fraction = opts.fraction ?? 0.05;
  if (!Number.isFinite(fraction) || fraction <= 0) {
    return { problem: "collapseSlivers needs a positive fraction." };
  }

  const index = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) index.set(model.nodeIds[i], i);
  const coordOf = (id: number): V3 | undefined => {
    const i = index.get(id);
    return i === undefined ? undefined : [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]];
  };

  // Candidate simplices plus the per-kind medians over every linear cell.
  const candidates: Candidate[] = [];
  const volumes: number[] = [];
  const areas: number[] = [];
  model.blocks.forEach((b, bi) => {
    const t = b.vtkCellType;
    if (t !== VtkCellType.TETRA && t !== VtkCellType.TRIANGLE) return;
    const corners = t === VtkCellType.TETRA ? 4 : 3;
    for (let c = 0; c < b.count; c++) {
      const base = c * b.stride;
      const pts: V3[] = [];
      for (let k = 0; k < corners; k++) {
        const p = coordOf(b.connectivity[base + k]);
        if (!p) { pts.length = 0; break; }
        pts.push(p);
      }
      if (pts.length !== corners) continue;
      const m = t === VtkCellType.TETRA
        ? Math.abs(tetVolume(pts[0], pts[1], pts[2], pts[3]))
        : triArea(pts[0], pts[1], pts[2]);
      (t === VtkCellType.TETRA ? volumes : areas).push(m);
      candidates.push({ block: bi, index: c, kind: b.kind, id: b.entityIds[c], measure: m });
    }
  });

  const medianVolume = median(volumes);
  const medianArea = median(areas);
  const slivers = candidates
    .filter((c) => {
      const t = model.blocks[c.block].vtkCellType;
      const threshold = t === VtkCellType.TETRA ? fraction * medianVolume : fraction * medianArea;
      return threshold > 0 && c.measure < threshold;
    })
    .sort((a, b) => a.measure - b.measure || a.id - b.id);

  // Working state: per-block connectivity copies plus the merge map.
  const working = model.blocks.map((b) => Int32Array.from(b.connectivity));
  const rep = new Map<number, number>();
  for (const id of model.nodeIds) rep.set(id, id);
  const resolve = (id: number): number => {
    let r = rep.get(id) ?? id;
    while ((rep.get(r) ?? r) !== r) r = rep.get(r) ?? r;
    rep.set(id, r);
    return r;
  };
  // Representative node -> cells sharing it.
  const adjacency = new Map<number, Set<CellRef>>();
  const link = (node: number, ref: CellRef): void => {
    let s = adjacency.get(node);
    if (!s) adjacency.set(node, (s = new Set()));
    s.add(ref);
  };
  model.blocks.forEach((b, bi) => {
    for (let c = 0; c < b.count; c++) {
      const ref = { block: bi, index: c };
      for (let k = 0; k < b.stride; k++) link(b.connectivity[c * b.stride + k], ref);
    }
  });

  const consumed = new Set<string>();
  const collapsedIds: { kind: EntityKind; id: number }[] = [];
  const refusedIds: CollapsedRefusal[] = [];

  for (const cand of slivers) {
    if (consumed.has(keyOf(cand))) continue;
    const block = model.blocks[cand.block];
    const corners = (block.vtkCellType === VtkCellType.TETRA ? 4 : 3);
    const base = cand.index * block.stride;
    const ids = [0, 1, 2, 3].slice(0, corners).map((k) => resolve(working[cand.block][base + k]));
    if (ids.some((id) => coordOf(id) === undefined)) {
      refusedIds.push({ kind: cand.kind, id: cand.id, reason: "a corner node is missing" });
      continue;
    }
    // Shortest edge; the survivor is the lower id (the mergeNodes convention).
    let p = ids[0];
    let q = ids[1] ?? ids[0];
    let best = Infinity;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = coordOf(ids[i]) as V3;
        const b = coordOf(ids[j]) as V3;
        const d = norm(sub(a, b));
        if (d < best) { best = d; p = ids[i]; q = ids[j]; }
      }
    }
    const survivor = Math.min(p, q);
    const loser = Math.max(p, q);

    // Every cell sharing either endpoint, through current representatives.
    const sharers = new Set<CellRef>();
    for (const n of [resolve(survivor), resolve(loser)]) {
      for (const r of adjacency.get(n) ?? []) {
        if (!consumed.has(keyOf(r))) sharers.add(r);
      }
    }
    const proposed = (id: number): number => {
      const r = resolve(id);
      return r === loser ? survivor : r;
    };
    const cornerIds = (ref: CellRef): number[] => {
      const b = model.blocks[ref.block];
      const dec = decompositionFor(b.vtkCellType);
      const n = dec.corners > 0 ? Math.min(dec.corners, b.stride) : b.stride;
      const out: number[] = [];
      for (let k = 0; k < n; k++) out.push(working[ref.block][ref.index * b.stride + k]);
      return out;
    };

    let refusal: string | undefined;
    for (const ref of sharers) {
      if (keyOf(ref) === keyOf(cand)) continue;
      const b = model.blocks[ref.block];
      if (!LINEAR_TYPES.has(b.vtkCellType ?? -1)) {
        refusal = `touches a non-linear ${b.name || b.kind} cell`;
        break;
      }
      const before = cornerIds(ref).map(resolve);
      const after = before.map(proposed);
      if (new Set(after).size < after.length && new Set(before).size === before.length) {
        refusal = `would degenerate neighbour ${b.kind} ${b.entityIds[ref.index]}`;
        break;
      }
      const beforePts = before.map((id) => coordOf(id) as V3);
      const afterPts = after.map((id) => coordOf(id) as V3);
      const omBefore = orientedMeasures(b.vtkCellType, beforePts);
      const omAfter = orientedMeasures(b.vtkCellType, afterPts);
      if (!omBefore || !omAfter) continue;
      const beforeMags = [...omBefore.volumes.map(Math.abs), ...omBefore.normals.map(norm)];
      const L = Math.max(
        ...beforePts.flatMap((a, i) => beforePts.slice(i + 1).map((c) => norm(sub(a, c)))),
        0
      );
      const eps = 1e-12 * Math.pow(Math.max(L, 1e-300), omBefore.volumes.length > 0 ? 3 : 2);
      if (beforeMags.length === 0 || !beforeMags.every((m) => m > eps)) continue;
      if (omBefore.volumes.length > 0) {
        const bad = omAfter.volumes.some((v, i) => Math.abs(v) <= eps || v * omBefore.volumes[i] < 0);
        if (bad) {
          refusal = `would invert neighbour ${b.kind} ${b.entityIds[ref.index]}`;
          break;
        }
      } else {
        const bad = omAfter.normals.some((n, i) => {
          const nb = omBefore.normals[i];
          return norm(n) <= eps || dot(n, nb) < 0;
        });
        if (bad) {
          refusal = `would fold neighbour ${b.kind} ${b.entityIds[ref.index]}`;
          break;
        }
      }
    }
    if (refusal) {
      refusedIds.push({ kind: cand.kind, id: cand.id, reason: refusal });
      continue;
    }

    // Accept: remap the loser everywhere it is shared and retire the candidate.
    for (const ref of sharers) {
      const b = model.blocks[ref.block];
      for (let k = 0; k < b.stride; k++) {
        const o = ref.index * b.stride + k;
        if (resolve(working[ref.block][o]) === loser) working[ref.block][o] = survivor;
      }
    }
    rep.set(loser, survivor);
    const loserSet = adjacency.get(loser);
    if (loserSet) {
      let winnerSet = adjacency.get(survivor);
      if (!winnerSet) adjacency.set(survivor, (winnerSet = new Set()));
      for (const r of loserSet) winnerSet.add(r);
      adjacency.delete(loser);
    }
    consumed.add(keyOf(cand));
    collapsedIds.push({ kind: cand.kind, id: cand.id });
  }

  // Drop the collapsed cells, slicing Elemental/Conditional fields (per kind —
  // Element and Condition id spaces are independent) to the survivors.
  const dropByKind = new Map<EntityKind, Set<number>>();
  for (const c of collapsedIds) {
    let s = dropByKind.get(c.kind);
    if (!s) dropByKind.set(c.kind, (s = new Set()));
    s.add(c.id);
  }
  const fieldDropFor = (kind: "Elemental" | "Conditional"): Set<number> =>
    dropByKind.get(kind === "Elemental" ? "Elements" : "Conditions") ?? new Set();
  const keptBlocks = model.blocks.flatMap((b, bi) => {
    const withWorking = { ...b, connectivity: working[bi] };
    const drop = dropByKind.get(b.kind);
    if (!drop) return [withWorking];
    const keep = new Set<number>();
    for (let c = 0; c < b.count; c++) {
      if (consumed.has(`${bi}:${c}`) && drop.has(b.entityIds[c])) continue;
      keep.add(b.entityIds[c]);
    }
    const sliced = sliceBlock(withWorking, keep);
    return sliced ? [sliced] : [];
  });
  const fields = model.fields
    .map((f) => {
      if (f.kind !== "Elemental" && f.kind !== "Conditional") return f;
      return sliceField(f, (() => {
        const drop = fieldDropFor(f.kind);
        const keep = new Set<number>();
        for (const id of f.ids) if (!drop.has(id)) keep.add(id);
        return keep;
      })());
    })
    .filter((f): f is NonNullable<typeof f> => f !== undefined);
  const { model: merged } = applyNodeMergeMap({ ...model, blocks: keptBlocks, fields }, resolve);

  return {
    model: merged,
    collapsed: collapsedIds.length,
    collapsedIds,
    refused: refusedIds.length,
    refusedIds,
    medianVolume,
    medianArea,
  };
}
