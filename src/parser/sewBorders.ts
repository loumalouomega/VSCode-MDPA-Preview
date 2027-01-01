/**
 * Joins open borders of a surface mesh whose nodes do not match (roadmap item
 * 149). Two shells meshed separately often meet along an edge with different
 * spacing: merging nodes joins only the ones that coincide, and filling the gap
 * would lay slivers between them. Here the nodes of each border are put into
 * the elements across it, so both sides end up with the same edges.
 *
 * `findBorderPairs` lists what would be joined; `sewBorders` does it. A pair is
 * joined completely or not at all.
 *
 * Pure module (no fs, no DOM, no vscode).
 */
import type { EntityBlock, EntityKind, FieldData, MdpaModel, SubModelPart } from "./types";
import type { Vec3 } from "./shapeCut";
import { VtkCellType } from "./geometryMap";
import { along, cross, dot, sub, unit } from "./roundFace";
import { cellCategory, cornerCount, nodeIndexMap } from "./writers/writerCommon";
import { carryFieldMeta } from "./fieldDimensions";
import { applyNodeMergeMap } from "./mergeNodes";
import { renameToNodeCount } from "./simplexify";
import { maxOf } from "./arrayExtent";
import { boundsOf } from "./modelBounds";

export type SewFixed = "first" | "second" | "middle";

export interface SewParams {
  /** The largest gap to close. Unset: a tenth of the mean border edge. */
  tolerance?: number;
  /** Which border of each pair keeps its shape. Default "first". */
  fixed?: SewFixed;
  /** Numbers of the pairs to join, from 1, as `findBorderPairs` lists them. Unset: all. */
  pairs?: number[];
}

export interface BorderPair {
  /** From 1. */
  id: number;
  /** Node ids of each border along the part that would be joined. */
  first: number[];
  second: number[];
  /** Largest distance between the two borders there. */
  gap: number;
  /** The border edges of each side, as node ids, to draw them. */
  firstEdges: [number, number][];
  secondEdges: [number, number][];
  /** Why this pair cannot be joined, when it cannot. */
  problem?: string;
}

export interface BorderSearch {
  pairs: BorderPair[];
  tolerance: number;
  /** Open borders with nothing within the tolerance, and the nearest other border. */
  apart: { nodes: number[]; gap: number }[];
}

export interface SewResult {
  model: MdpaModel;
  joined: number;
  /** Shared edges the joined pairs now have. */
  sharedEdges: number;
  merged: number;
  splitCells: number;
  maxMove: number;
  /** Pairs left alone, with the reason. */
  refused: { id: number; why: string }[];
  search: BorderSearch;
}

/** Nodes closer than this share of the edge length, along the border, become one. */
const SAME_NODE = 0.1;
/** The border turns more than this at a corner, which should meet the other corner. */
const CORNER_COS = Math.cos((30 * Math.PI) / 180);
/** Borders facing the same way are neighbours on one outline, not two sides of a gap. */
const FACING = 0.5;
/** And must run within 60° of each other. */
const ALONG = 0.5;

interface Edge {
  a: number;
  b: number;
  /** Node ids of the face it belongs to. */
  face: number[];
  /** Points away from that face, in its plane. */
  out: Vec3;
  loop: number;
  length: number;
}

interface Hit { edge: number; t: number; at: Vec3; distance: number }

interface Borders {
  edges: Edge[];
  at: Map<number, number[]>;
  point(id: number): Vec3;
  count: number;
}

const size = (v: Vec3): number => Math.hypot(v[0], v[1], v[2]);
const edgeKey = (a: number, b: number): string => (a < b ? `${a}_${b}` : `${b}_${a}`);
const short = (v: number): string => String(Number(v.toPrecision(3)));

/** Why a mesh has no borders to sew, or undefined. */
function unsuitable(model: MdpaModel): string | undefined {
  if (model.blocks.some((b) => cellCategory(b.vtkCellType) === "volume")) {
    return "Sewing works on surface meshes. To join volume meshes whose faces do not match, tie them in the case instead (mesh tying), or remesh both together.";
  }
  if (!model.blocks.some((b) => cellCategory(b.vtkCellType) === "surface")) return "The mesh has no surface cells to sew.";
  return undefined;
}

function bordersOf(model: MdpaModel): Borders {
  const index = nodeIndexMap(model);
  const point = (id: number): Vec3 => { const i = index.get(id)! * 3; return [model.coords[i], model.coords[i + 1], model.coords[i + 2]]; };
  // Conditions laid over the elements would hide their borders.
  const surface = model.blocks.filter((b) => b.vtkCellType !== undefined && cellCategory(b.vtkCellType) === "surface");
  const kind = (["Elements", "Geometries", "Conditions"] as EntityKind[]).find((k) => surface.some((b) => b.kind === k));
  const once = new Map<string, { a: number; b: number; face: number[] } | null>();
  for (const block of surface) {
    if (block.kind !== kind) continue;
    const n = cornerCount(block.vtkCellType);
    for (let c = 0; c < block.count; c++) {
      const face = Array.from(block.connectivity.subarray(c * block.stride, c * block.stride + n));
      if (face.some((id) => !index.has(id))) continue;
      for (let k = 0; k < n; k++) {
        const [a, b] = [face[k], face[(k + 1) % n]];
        const key = edgeKey(a, b);
        once.set(key, once.has(key) ? null : { a, b, face });
      }
    }
  }
  const edges: Edge[] = [];
  const at = new Map<number, number[]>();
  for (const e of once.values()) {
    if (!e || e.a === e.b) continue;
    const p = point(e.a), d = sub(point(e.b), p);
    const length = size(d);
    if (length === 0) continue;
    const middle = e.face.map(point).reduce<Vec3>((s, q) => along(s, q, 1 / e.face.length), [0, 0, 0]);
    const inwards = sub(middle, p);
    const u = unit(d);
    edges.push({ ...e, length, loop: -1, out: unit(sub([0, 0, 0], along(inwards, u, -dot(inwards, u)))) });
    for (const n of [e.a, e.b]) { const l = at.get(n); if (l) l.push(edges.length - 1); else at.set(n, [edges.length - 1]); }
  }
  let count = 0;
  for (let s = 0; s < edges.length; s++) {
    if (edges[s].loop >= 0) continue;
    const queue = [s];
    edges[s].loop = count;
    for (let i = 0; i < queue.length; i++) for (const n of [edges[queue[i]].a, edges[queue[i]].b]) for (const e of at.get(n)!) {
      if (edges[e].loop < 0) { edges[e].loop = count; queue.push(e); }
    }
    count++;
  }
  return { edges, at, point, count };
}

/** A grid of the border edges, for the ones near a point. */
function nearby(b: Borders, reach: number): (p: Vec3) => Iterable<number> {
  const cell = Math.max(2 * reach, b.edges.reduce((s, e) => s + e.length, 0) / b.edges.length);
  const grid = new Map<string, number[]>();
  const slot = (v: number): number => Math.floor(v / cell);
  b.edges.forEach((e, i) => {
    const p = b.point(e.a), d = sub(b.point(e.b), p);
    // Sampled along its length, so a long slanted edge does not fill a box of cells.
    const steps = Math.ceil((2 * e.length) / cell) + 1;
    const seen = new Set<string>();
    for (let s = 0; s <= steps; s++) {
      const q = along(p, d, s / steps);
      const key = q.map(slot).join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      const l = grid.get(key);
      if (l) l.push(i); else grid.set(key, [i]);
    }
  });
  return (p) => {
    const out = new Set<number>();
    const [x, y, z] = p.map(slot);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      for (const e of grid.get(`${x + i},${y + j},${z + k}`) ?? []) out.add(e);
    }
    return out;
  };
}

/** Where border node `n` meets edge `e`, if the two are sides of a gap. */
function meet(b: Borders, n: number, e: number): Hit | undefined {
  const edge = b.edges[e];
  if (edge.face.includes(n)) return undefined;
  // Two sides of a slit in one border face each other squarely; past a corner they only stop agreeing.
  const limit = b.edges[b.at.get(n)![0]].loop === edge.loop ? -FACING : FACING;
  const p = b.point(n), a = b.point(edge.a), d = sub(b.point(edge.b), a);
  // And run along each other: at the corner of a strip, its short side must not stand in for the long one.
  const facing = b.at.get(n)!.some((i) => {
    const o = b.edges[i];
    return dot(o.out, edge.out) < limit && Math.abs(dot(sub(b.point(o.b), b.point(o.a)), d)) >= ALONG * o.length * edge.length;
  });
  if (!facing) return undefined;
  const t = Math.min(1, Math.max(0, dot(sub(p, a), d) / dot(d, d)));
  const at = along(a, d, t);
  return { edge: e, t, at, distance: size(sub(p, at)) };
}

interface Match { pair: BorderPair; loops: [number, number]; hits: Map<number, Hit> }

function search(model: MdpaModel, b: Borders, wanted?: number): { matches: Match[]; search: BorderSearch } {
  const mean = b.edges.length > 0 ? b.edges.reduce((s, e) => s + e.length, 0) / b.edges.length : 0;
  const tolerance = wanted !== undefined && wanted > 0 ? wanted : mean / 10;
  const matches = new Map<string, Match>();
  if (b.edges.length === 0) return { matches: [], search: { pairs: [], tolerance, apart: [] } };
  // Float32 coordinates put a gap of exactly the tolerance a hair beyond it.
  const limit = tolerance * (1 + 1e-5) + 1e-6 * mean;
  const near = nearby(b, limit);
  const closest = new Array<number>(b.count).fill(Infinity);
  for (const n of b.at.keys()) {
    const own = b.edges[b.at.get(n)![0]].loop;
    const best = new Map<number, Hit>();
    for (const e of near(b.point(n))) {
      const hit = meet(b, n, e);
      if (!hit) continue;
      const other = b.edges[e].loop;
      closest[own] = Math.min(closest[own], hit.distance);
      closest[other] = Math.min(closest[other], hit.distance);
      if (hit.distance <= limit && hit.distance < (best.get(other)?.distance ?? Infinity)) best.set(other, hit);
    }
    for (const [other, hit] of best) {
      const loops: [number, number] = own < other ? [own, other] : [other, own];
      const key = loops.join("_");
      let m = matches.get(key);
      if (!m) matches.set(key, (m = { loops, pair: { id: 0, first: [], second: [], gap: 0, firstEdges: [], secondEdges: [] }, hits: new Map() }));
      m.hits.set(n, hit);
    }
  }
  const list: Match[] = [];
  for (const m of matches.values()) {
    // Two borders that touch at one point have nothing to sew.
    const span = new Set<string>();
    for (const [n, h] of m.hits) span.add(b.point(n).map((v) => Math.round(v / Math.max(limit, 1e-30))).join()), span.add(h.at.map((v) => Math.round(v / Math.max(limit, 1e-30))).join());
    if (m.hits.size < 2 || span.size < 2) continue;
    for (const [n, h] of m.hits) {
      (b.edges[b.at.get(n)![0]].loop === m.loops[0] ? m.pair.first : m.pair.second).push(n);
      m.pair.gap = Math.max(m.pair.gap, h.distance);
    }
    const sides = new Set([...m.hits.values()].map((h) => h.edge));
    for (const n of m.hits.keys()) for (const e of b.at.get(n)!) if (m.hits.has(b.edges[e].a) && m.hits.has(b.edges[e].b)) sides.add(e);
    for (const i of sides) { const e = b.edges[i]; (e.loop === m.loops[0] ? m.pair.firstEdges : m.pair.secondEdges).push([e.a, e.b]); }
    m.pair.id = list.length + 1;
    list.push(m);
  }
  const joined = new Set(list.flatMap((m) => m.loops));
  const apart: BorderSearch["apart"] = [];
  for (let loop = 0; loop < b.count; loop++) if (!joined.has(loop)) {
    apart.push({ nodes: [...b.at.keys()].filter((n) => b.edges[b.at.get(n)![0]].loop === loop), gap: closest[loop] });
  }
  return { matches: list, search: { pairs: list.map((m) => m.pair), tolerance, apart } };
}

/** The open borders that would be joined at a tolerance. Throws, in plain words, for a mesh that has none. */
export function findBorderPairs(model: MdpaModel, tolerance?: number): BorderSearch {
  const why = unsuitable(model);
  if (why) throw new Error(why);
  const borders = bordersOf(model);
  const found = search(model, borders, tolerance);
  for (const m of found.matches) {
    const p = plan(borders, m, "first");
    if (typeof p === "string") m.pair.problem = p;
  }
  return found.search;
}

/** What joining one pair does to the mesh. */
interface Plan {
  /** Node that disappears → the one it becomes. */
  merge: Map<number, number>;
  /** Border edge → the nodes put into it, in order from its `a`. */
  insert: Map<number, { node: number; t: number }[]>;
  place: Map<number, Vec3>;
  shared: number;
}

function plan(b: Borders, m: Match, fixed: SewFixed): Plan | string {
  const loopOf = (n: number): number => b.edges[b.at.get(n)![0]].loop;
  const oneBorder = m.loops[0] === m.loops[1];
  const reach = (n: number): number => Math.min(...b.at.get(n)!.map((e) => b.edges[e].length));
  const corner = (n: number): boolean => {
    const l = b.at.get(n)!;
    if (l.length !== 2) return true;
    const away = l.map((e) => unit(sub(b.point(b.edges[e].a === n ? b.edges[e].b : b.edges[e].a), b.point(n))));
    return -dot(away[0], away[1]) < CORNER_COS;
  };
  // Nodes that become one: nearest first, each used once.
  const offers: { n: number; other: number; d: number }[] = [];
  for (const [n, h] of m.hits) for (const other of [b.edges[h.edge].a, b.edges[h.edge].b]) {
    if (!m.hits.has(other) && !corner(other)) continue;
    const slide = size(sub(h.at, b.point(other))), gap = size(sub(b.point(n), b.point(other)));
    const close = slide <= SAME_NODE * Math.min(reach(n), reach(other));
    if (close || (corner(n) && corner(other) && gap <= 2 * m.pair.gap + 1e-12)) offers.push({ n, other, d: gap });
  }
  offers.sort((x, y) => x.d - y.d);
  const twin = new Map<number, number>();
  for (const o of offers) if (!twin.has(o.n) && !twin.has(o.other)) { twin.set(o.n, o.other); twin.set(o.other, o.n); }

  const merge = new Map<number, number>(), place = new Map<number, Vec3>();
  const insert: Plan["insert"] = new Map();
  /** How far a node goes towards the other border: 0 stays, 1 goes all the way. */
  const go = (n: number): number => (oneBorder || fixed === "middle" ? 0.5 : (loopOf(n) === m.loops[0]) === (fixed === "first") ? 0 : 1);
  for (const [n, other] of twin) {
    if (n > other) continue;
    merge.set(other, n);
    const to = along(b.point(n), sub(b.point(other), b.point(n)), go(n));
    place.set(n, to);
    place.set(other, to);
  }
  for (const [n, h] of m.hits) {
    if (twin.has(n)) continue;
    const e = b.edges[h.edge];
    // Beyond the end of the other border: nothing there to join.
    if (h.t <= 0 || h.t >= 1) continue;
    const l = insert.get(h.edge) ?? [];
    l.push({ node: n, t: h.t });
    insert.set(h.edge, l);
    place.set(n, along(b.point(n), sub(h.at, b.point(n)), go(n)));
    if (e.a === n || e.b === n) return "the border touches itself";
  }
  for (const l of insert.values()) l.sort((x, y) => x.t - y.t);

  // Both sides must now have the same edges wherever both ends are joined.
  const known = new Set<number>([...twin.keys(), ...[...insert.values()].flatMap((l) => l.map((i) => i.node))]);
  const final = (n: number): number => merge.get(n) ?? n;
  const times = new Map<string, number>();
  const touched = new Set([...known].flatMap((n) => b.at.get(n)!).concat([...insert.keys()]));
  for (const i of touched) {
    const e = b.edges[i];
    const chain = [e.a, ...(insert.get(i) ?? []).map((x) => x.node), e.b];
    for (let k = 0; k + 1 < chain.length; k++) {
      if (!known.has(chain[k]) || !known.has(chain[k + 1])) continue;
      const key = edgeKey(final(chain[k]), final(chain[k + 1]));
      times.set(key, (times.get(key) ?? 0) + 1);
    }
  }
  const odd = [...times.values()].filter((v) => v !== 2).length;
  const shared = times.size - odd;
  if (shared === 0) return "they touch only at single points; try a larger gap";
  // An edge with both ends joined and no partner leaves a slit.
  if (odd > 0) return `their nodes follow each other in a different order in ${odd} place(s)`;
  return { merge, insert, place, shared };
}

/**
 * Cuts a flat polygon into triangles so that the worst one is as good as it can
 * be. Corners may lie on a straight side, which is why cutting corners off one
 * by one does not do: it can leave nothing but points on a line.
 */
function triangulate(ring: number[], point: (id: number) => Vec3, normal: Vec3): number[][] | undefined {
  const n = ring.length, p = ring.map(point);
  // best[i][j]: the worst triangle of the best cut of corners i..j, and its apex.
  const best = Array.from({ length: n }, () => new Array<{ worst: number; apex: number }>(n));
  for (let i = 0; i + 1 < n; i++) best[i][i + 1] = { worst: Infinity, apex: -1 };
  for (let span = 2; span < n; span++) for (let i = 0; i + span < n; i++) {
    const j = i + span;
    let cell = { worst: -Infinity, apex: -1 };
    for (let k = i + 1; k < j; k++) {
      const worst = Math.min(best[i][k].worst, best[k][j].worst, shape(p[i], p[k], p[j], normal));
      if (worst > cell.worst) cell = { worst, apex: k };
    }
    best[i][j] = cell;
  }
  if (!(best[0][n - 1].worst > 1e-6)) return undefined;
  const out: number[][] = [];
  const cut = (i: number, j: number): void => {
    const k = best[i][j].apex;
    if (k < 0) return;
    out.push([ring[i], ring[k], ring[j]]);
    cut(i, k);
    cut(k, j);
  };
  cut(0, n - 1);
  return out;
}

/** Twice the area over the sum of squared sides, positive when wound like `normal`. */
function shape(p: Vec3, q: Vec3, r: Vec3, normal: Vec3): number {
  const [a, b, c] = [sub(q, p), sub(r, q), sub(p, r)];
  return dot(cross(a, b), normal) / (dot(a, a) + dot(b, b) + dot(c, c) || 1);
}

export function sewBorders(model: MdpaModel, params: SewParams = {}): SewResult {
  const why = unsuitable(model);
  if (why) throw new Error(why);
  const borders = bordersOf(model);
  const found = search(model, borders, params.tolerance);
  const result: SewResult = { model, joined: 0, sharedEdges: 0, merged: 0, splitCells: 0, maxMove: 0, refused: [], search: found.search };
  const chosen = params.pairs ? found.matches.filter((m) => params.pairs!.includes(m.pair.id)) : found.matches;

  const merge = new Map<number, number>(), place = new Map<number, Vec3>(), insert = new Map<string, number[]>();
  for (const m of chosen) {
    const p = plan(borders, m, params.fixed ?? "first");
    if (typeof p === "string") { result.refused.push({ id: m.pair.id, why: p }); continue; }
    // A node can be shared with one other border only; three meeting at a point is another job.
    const clash = [...p.place.keys()].some((n) => place.has(n)) || [...p.insert.keys()].some((i) => insert.has(edgeKey(borders.edges[i].a, borders.edges[i].b)));
    if (clash) { result.refused.push({ id: m.pair.id, why: "it meets a border that was just joined; sew again to join it" }); continue; }
    for (const [k, v] of p.merge) merge.set(k, v);
    for (const [k, v] of p.place) place.set(k, v);
    for (const [i, l] of p.insert) insert.set(edgeKey(borders.edges[i].a, borders.edges[i].b), borders.edges[i].a < borders.edges[i].b ? l.map((x) => x.node) : l.map((x) => x.node).reverse());
    result.joined++;
    result.sharedEdges += p.shared;
  }
  if (result.joined === 0) return result;

  const index = nodeIndexMap(model);
  const coords = Float32Array.from(model.coords);
  for (const [n, p] of place) {
    result.maxMove = Math.max(result.maxMove, size(sub(p, borders.point(n))));
    for (let k = 0; k < 3; k++) coords[index.get(n)! * 3 + k] = p[k];
  }
  const point = (id: number): Vec3 => { const i = index.get(id)! * 3; return [coords[i], coords[i + 1], coords[i + 2]]; };

  // Put the new nodes into the cells: a triangle or quad becomes triangles, a line two or more lines.
  const nextId: Record<EntityKind, number> = { Elements: 1, Conditions: 1, Geometries: 1 };
  for (const b of model.blocks) if (b.count > 0) nextId[b.kind] = Math.max(nextId[b.kind], maxOf(b.entityIds) + 1);
  const children: Record<EntityKind, Map<number, number[]>> = { Elements: new Map(), Conditions: new Map(), Geometries: new Map() };
  const gained: Record<EntityKind, Map<number, number[]>> = { Elements: new Map(), Conditions: new Map(), Geometries: new Map() };
  const blocks: EntityBlock[] = [];
  for (const b of model.blocks) {
    const category = cellCategory(b.vtkCellType);
    if (b.vtkCellType === undefined || (category !== "surface" && category !== "line")) { blocks.push(b); continue; }
    const n = cornerCount(b.vtkCellType);
    const corners = category === "line" ? 2 : n;
    const keep: number[] = [], pieces: { cell: number; nodes: number[]; id: number }[] = [];
    for (let c = 0; c < b.count; c++) {
      const face = Array.from(b.connectivity.subarray(c * b.stride, c * b.stride + corners));
      const ring: number[] = [], added: number[] = [];
      for (let k = 0; k < (category === "line" ? 1 : n); k++) {
        const [p, q] = [face[k], face[(k + 1) % corners]];
        const l = insert.get(edgeKey(p, q)) ?? [];
        ring.push(p, ...(p < q ? l : [...l].reverse()));
        added.push(...l);
      }
      const moved = face.some((id) => place.has(id));
      if (added.length > 0 || moved) {
        if (b.stride !== corners) throw new Error(`"${b.name}" has mid-side nodes on a border to sew. Run Quadratic → Linear first.`);
      }
      if (category === "surface" && moved) {
        const was = areaNormal(face.map(borders.point)), now = areaNormal(face.map(point));
        if (dot(was, now) < 0.2 * dot(was, was)) throw new Error(`Closing the gap would flatten or turn over cell ${b.entityIds[c]}. Use a smaller tolerance, or let both borders meet in the middle.`);
      }
      if (added.length === 0) { keep.push(c); continue; }
      let parts: number[][] | undefined;
      if (category === "line") {
        const chain = [...ring, face[1]];
        parts = chain.slice(1).map((q, k) => [chain[k], q]);
      } else parts = triangulate(ring, point, unit(areaNormal(face.map(point))));
      if (!parts) throw new Error(`Cell ${b.entityIds[c]} is too flat to take the nodes of the other border.`);
      const id = b.entityIds[c];
      const ids = parts.map((_, k) => (k === 0 ? id : nextId[b.kind]++));
      parts.forEach((nodes, k) => pieces.push({ cell: c, nodes, id: ids[k] }));
      children[b.kind].set(id, ids);
      gained[b.kind].set(id, added);
      result.splitCells++;
    }
    if (pieces.length === 0) { blocks.push(b); continue; }
    const target = category === "line" ? 2 : 3;
    const cells = pieces.map((p) => ({ id: p.id, property: b.propertyIds?.[p.cell], nodes: p.nodes }));
    const whole = keep.map((c) => ({ id: b.entityIds[c], property: b.propertyIds?.[c], nodes: Array.from(b.connectivity.subarray(c * b.stride, (c + 1) * b.stride)) }));
    const make = (like: EntityBlock, list: typeof cells, stride: number): EntityBlock => ({
      ...like, count: list.length, stride,
      entityIds: Int32Array.from(list, (x) => x.id),
      ...(b.propertyIds ? { propertyIds: Int32Array.from(list, (x) => x.property!) } : {}),
      connectivity: Int32Array.from(list.flatMap((x) => x.nodes)),
    });
    if (target === b.stride) blocks.push(make(b, [...whole, ...cells], target));
    else {
      if (whole.length > 0) blocks.push(make(b, whole, b.stride));
      blocks.push(make({ ...b, name: renameToNodeCount(b.name, 3), vtkCellType: VtkCellType.TRIANGLE }, cells, target));
    }
  }

  const grow = (ids: Int32Array, kind: EntityKind): Int32Array =>
    children[kind].size === 0 ? ids : Int32Array.from([...ids].flatMap((id) => children[kind].get(id) ?? [id]));
  const parts = (p: SubModelPart): SubModelPart => {
    // The part's split cells use nodes of the other border now.
    const nodes = new Set(p.nodeIds), extra: number[] = [];
    for (const [kind, ids] of [["Elements", p.elementIds], ["Conditions", p.conditionIds], ["Geometries", p.geometryIds]] as [EntityKind, Int32Array][]) {
      for (const id of ids) for (const n of gained[kind].get(id) ?? []) if (!nodes.has(n)) { nodes.add(n); extra.push(n); }
    }
    return {
      ...p,
      nodeIds: extra.length > 0 ? Int32Array.from([...p.nodeIds, ...extra]) : p.nodeIds,
      elementIds: grow(p.elementIds, "Elements"),
      conditionIds: grow(p.conditionIds, "Conditions"),
      geometryIds: grow(p.geometryIds, "Geometries"),
      children: p.children.map(parts),
    };
  };
  const fields: FieldData[] = model.fields.map((f) => {
    const map = f.kind === "Nodal" ? undefined : f.kind === "Elemental" ? children.Elements : children.Conditions;
    if (!map || map.size === 0) return f;
    const ids: number[] = [], values: number[] = [];
    f.ids.forEach((id, i) => { for (const kid of map.get(id) ?? [id]) { ids.push(kid); for (let k = 0; k < f.components; k++) values.push(f.values[i * f.components + k]); } });
    return carryFieldMeta(f, { kind: f.kind, variable: f.variable, components: f.components, ids: Int32Array.from(ids), values: Float64Array.from(values) });
  });
  const split: MdpaModel = { ...model, coords, blocks, fields, subModelParts: model.subModelParts.map(parts), bounds: boundsOf(coords, model.nodeCount) };
  const welded = applyNodeMergeMap(split, (id) => merge.get(id) ?? id);
  result.model = welded.model;
  result.merged = welded.merged;
  return result;
}

function areaNormal(p: Vec3[]): Vec3 {
  let n: Vec3 = [0, 0, 0];
  for (let k = 1; k + 1 < p.length; k++) n = along(n, cross(sub(p[k], p[0]), sub(p[k + 1], p[0])), 0.5);
  return n;
}

/** One line per pair, for the message that lists them. */
export function describePairs(s: BorderSearch): string {
  const parts: string[] = [];
  if (s.pairs.length === 0) parts.push(`No open borders lie within ${short(s.tolerance)} of each other.`);
  else {
    const shown = s.pairs.slice(0, 8).map((p) => `${p.id}: ${p.first.length} and ${p.second.length} nodes from node ${(p.first[0] ?? p.second[0])}, gap ${short(p.gap)}${p.problem ? ` (cannot be joined: ${p.problem})` : ""}`);
    parts.push(`${s.pairs.length} pair(s) within ${short(s.tolerance)}: ${shown.join("; ")}${s.pairs.length > 8 ? `; and ${s.pairs.length - 8} more` : ""}.`);
  }
  if (s.apart.length > 0) {
    const near = Math.min(...s.apart.map((a) => a.gap));
    parts.push(`${s.apart.length} open border(s) left alone${Number.isFinite(near) ? `; the nearest gap is ${short(near)}` : ""}.`);
  }
  return parts.join(" ");
}

export function describeSewing(r: SewResult): string {
  const parts: string[] = [];
  if (r.joined > 0) {
    parts.push(`Joined ${r.joined} pair(s) of borders along ${r.sharedEdges} shared edge(s): merged ${r.merged} node(s) and split ${r.splitCells} cell(s).`);
    if (r.maxMove > 0) parts.push(`Largest move ${short(r.maxMove)}.`);
  } else if (r.refused.length === 0) return describePairs(r.search);
  for (const f of r.refused) parts.push(`Pair ${f.id} was left alone: ${f.why}.`);
  const { apart } = r.search;
  if (apart.length > 0) parts.push(`${apart.length} open border(s) have nothing within ${short(r.search.tolerance)}.`);
  return parts.join(" ");
}
