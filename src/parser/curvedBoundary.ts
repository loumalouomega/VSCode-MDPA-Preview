/**
 * Keeps curved surfaces round when a mesh is refined or made quadratic (roadmap
 * items 146 and 147, done). Both operations put new nodes in the middle of straight
 * edges, so a coarse cylinder stays a coarse polygon. This module finds the
 * surface each boundary face belongs to, moves the new boundary nodes onto it,
 * and takes back any move that would fold a cell.
 *
 * A surface is a cylinder or sphere fitted to the mesh, or the skin of another
 * (finer) mesh. An edge shared by two surfaces stays on both, and an edge
 * between a round and a flat face stays in the flat face's plane. Original nodes
 * never move.
 *
 * Pure module (no fs, no DOM, no vscode): the caller reads any file.
 */
import type { MdpaModel } from "./types";
import type { Vec3 } from "./shapeCut";
import { VtkCellType } from "./geometryMap";
import { cellEdges } from "./meshTopology";
import { cellCategory, cornerCount, nodeIndexMap } from "./writers/writerCommon";
import { findSubModelPart } from "./subModelPartExtract";
import { boundsOf } from "./modelBounds";
import type { AfterLevel, LevelBorder } from "./refineMesh";
import {
  SHARP_COS, along, centroid, cross, distanceTo, dot, foot, partFaces, roundFaceOfPart, roundFaces, skinOf, sub, unit,
  type Round, type Skin,
} from "./roundFace";

const C = VtkCellType;

/** One surface to follow: a SubModelPart's own shape, or a file for it (or for the whole skin). */
export interface RoundSource {
  part?: string;
  path?: string;
}

/** `true` finds every cylinder and sphere of the mesh. */
export type RoundOption = true | RoundSource[];

/** The nearest point of a surface and the direction to leave it by. */
interface Nearest { at: Vec3; normal: Vec3 }

interface Surface {
  label: string;
  nearest(p: Vec3, facing: Vec3): Nearest | undefined;
}

interface Patch {
  surface: Surface;
  /** Node indices per boundary face; two for a boundary edge of a flat mesh. */
  faces: number[][];
}

/** The surfaces a mesh follows, carried from one refinement level to the next. */
export interface Rounding {
  patches: Patch[];
  /** What was found, for the outcome message. */
  labels: string[];
}

export interface RoundedMesh {
  model: MdpaModel;
  /** The surfaces with their faces on `model`, for the next level. Costly on a large mesh, so ask only when there is one. */
  next(): Rounding;
  /** New boundary nodes put on a surface. */
  moved: number;
  /** Of those, how many stopped short because a cell would have folded. */
  heldBack: number;
  maxMove: number;
  /** Interior nodes that moved along to keep thin cells open. */
  followed: number;
}

/** A cell must keep this share of its volume (or area) at every corner. */
const MIN_KEEP = 0.2;
/** A file's surface may miss the nodes it should pass through by this share of their extent. */
const FILE_TOLERANCE = 0.01;

const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const short = (v: number): string => String(Number(v.toPrecision(4)));

// --- surfaces ------------------------------------------------------------------

function shapeSurface(shape: Round, hole: boolean): Surface {
  return {
    label: `${hole && shape.kind === "cylinder" ? "hole" : shape.kind} of radius ${short(shape.radius)}`,
    nearest(p) {
      const c = foot(shape, p);
      const out = sub(p, c);
      if (length(out) < 1e-9 * shape.radius) return undefined;
      const normal = unit(out);
      return { at: along(c, normal, shape.radius), normal };
    },
  };
}

function nearestOnTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d00 = dot(ab, ab), d01 = dot(ab, ac), d11 = dot(ac, ac), d20 = dot(ap, ab), d21 = dot(ap, ac);
  const det = d00 * d11 - d01 * d01;
  if (det > 0) {
    const v = (d11 * d20 - d01 * d21) / det, w = (d00 * d21 - d01 * d20) / det;
    if (v >= 0 && w >= 0 && v + w <= 1) return along(along(a, ab, v), ac, w);
  }
  let best = a, near = Infinity;
  for (const [q, r] of [[a, b], [b, c], [c, a]]) {
    const d = sub(r, q);
    const at = along(q, d, Math.min(1, Math.max(0, dot(sub(p, q), d) / (dot(d, d) || 1))));
    const l = length(sub(p, at));
    if (l < near) { near = l; best = at; }
  }
  return best;
}

/** The skin of another mesh, in a tree of boxes so a finer mesh stays quick to query. */
export function meshSurface(target: MdpaModel, label: string): Surface {
  const skin = skinOf(target);
  const tris: Vec3[][] = [], normals: Vec3[] = [];
  skin.faces.forEach((f, id) => {
    for (let k = 1; k + 1 < f.length; k++) {
      tris.push([skin.point(f[0]), skin.point(f[k]), skin.point(f[k + 1])]);
      normals.push(skin.normals[id]);
    }
  });
  if (tris.length === 0) throw new Error(`${label} has no surface to follow.`);
  const middle = tris.map(centroid);
  interface Box { lo: Vec3; hi: Vec3; items?: number[]; kids?: [Box, Box] }
  const build = (items: number[]): Box => {
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const t of items) for (const p of tris[t]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    if (items.length <= 8) return { lo, hi, items };
    const size = sub(hi, lo);
    const axis = size.indexOf(Math.max(...size));
    items.sort((a, b) => middle[a][axis] - middle[b][axis]);
    const half = items.length >> 1;
    return { lo, hi, kids: [build(items.slice(0, half)), build(items.slice(half))] };
  };
  const root = build(tris.map((_, i) => i));
  const gap = (b: Box, p: Vec3): number => Math.hypot(...[0, 1, 2].map((k) => Math.max(b.lo[k] - p[k], 0, p[k] - b.hi[k])));
  return {
    label,
    // Only triangles that face the same way count: at a rim, the flat end of
    // the same file is nearer than the round face the node belongs to.
    nearest(p, facing) {
      let best: Vec3 | undefined, near = Infinity, tri = -1;
      const visit = (b: Box): void => {
        if (gap(b, p) >= near) return;
        if (b.kids) {
          const [l, r] = b.kids;
          if (gap(l, p) <= gap(r, p)) { visit(l); visit(r); } else { visit(r); visit(l); }
          return;
        }
        for (const t of b.items!) {
          if (Math.abs(dot(normals[t], facing)) < SHARP_COS) continue;
          const at = nearestOnTriangle(p, tris[t][0], tris[t][1], tris[t][2]);
          const d = length(sub(p, at));
          if (d < near) { near = d; best = at; tri = t; }
        }
      };
      visit(root);
      return best && { at: best, normal: normals[tri] };
    },
  };
}

// --- finding the surfaces --------------------------------------------------------

/** The normal of a mesh whose faces all lie in one plane, or parallel planes. */
function flatNormal(model: MdpaModel, skin: Skin): Vec3 | undefined {
  if (skin.faces.length === 0 || model.blocks.some((b) => cellCategory(b.vtkCellType) === "volume")) return undefined;
  const n = skin.normals[0];
  return skin.normals.every((m) => Math.abs(dot(m, n)) > 1 - 1e-6) ? n : undefined;
}

const edgeKey = (a: number, b: number): string => (a < b ? `${a}_${b}` : `${b}_${a}`);

/** The outline of a surface mesh: edges with one face. */
function outline(skin: Skin): number[][] {
  const once = new Map<string, number[] | null>();
  for (const f of skin.faces) for (let k = 0; k < f.length; k++) {
    const e = [f[k], f[(k + 1) % f.length]];
    const key = edgeKey(e[0], e[1]);
    once.set(key, once.has(key) ? null : e);
  }
  return [...once.values()].filter((e): e is number[] => e !== null);
}

/** The circular arcs in the outline of a flat mesh, as cylinders along its normal. */
function arcs(skin: Skin, normal: Vec3, edges: number[][]): { shape: Round; faces: number[][]; hole: boolean }[] {
  const at = new Map<number, number[]>();
  edges.forEach((e, i) => { for (const n of e) { const l = at.get(n); if (l) l.push(i); else at.set(n, [i]); } });
  const dir = (from: number, to: number): Vec3 => unit(sub(skin.point(to), skin.point(from)));
  const taken = new Uint8Array(edges.length);
  /** The next edge at `node`, or -1 where the outline ends, branches or was taken. */
  const next = (edge: number, node: number): number => {
    const l = at.get(node)!;
    const n = l.length === 2 ? (l[0] === edge ? l[1] : l[0]) : -1;
    return n >= 0 && !taken[n] ? n : -1;
  };
  const out: { shape: Round; faces: number[][]; hole: boolean }[] = [];
  for (let seed = 0; seed < edges.length; seed++) {
    if (taken[seed]) continue;
    const nodes = [edges[seed][0], edges[seed][1]], used = [seed];
    let turn = 0, sense = 0;
    while (used.length < 3 || turn < Math.PI / 9) {
      const last = nodes[nodes.length - 1];
      const e = next(used[used.length - 1], last);
      if (e < 0 || used.includes(e)) break;
      const to = edges[e][0] === last ? edges[e][1] : edges[e][0];
      const a = dir(nodes[nodes.length - 2], last), b = dir(last, to);
      const s = Math.asin(Math.max(-1, Math.min(1, dot(cross(a, b), normal))));
      if (dot(a, b) < SHARP_COS || Math.abs(s) < 1e-4 || (sense !== 0 && Math.sign(s) !== sense)) break;
      sense = Math.sign(s);
      turn += Math.abs(s);
      nodes.push(to);
      used.push(e);
    }
    if (used.length < 3 || turn < Math.PI / 9) continue;
    const shape = circle(nodes.map(skin.point), normal);
    if (!shape) continue;
    const onCircle = (e: number): boolean => {
      const [p, q] = edges[e].map(skin.point);
      const c = dot(unit(sub(p, foot(shape, p))), unit(sub(q, foot(shape, q))));
      if (c < SHARP_COS) return false;
      const limit = Math.max(1e-5, (1 - Math.sqrt((1 + c) / 2)) / 4) * shape.radius;
      return Math.abs(distanceTo(shape, p)) <= limit && Math.abs(distanceTo(shape, q)) <= limit;
    };
    if (!used.every(onCircle)) continue;
    const members = new Set(used);
    for (const [start, node] of [[used[used.length - 1], nodes[nodes.length - 1]], [seed, nodes[0]]]) {
      let edge = start, end = node;
      for (;;) {
        const e = next(edge, end);
        if (e < 0 || members.has(e) || !onCircle(e)) break;
        members.add(e);
        end = edges[e][0] === end ? edges[e][1] : edges[e][0];
        edge = e;
      }
    }
    for (const e of members) taken[e] = 1;
    out.push({ shape, faces: [...members].map((e) => edges[e]), hole: false });
  }
  return out;
}

/** The circle through points of a plane, as a cylinder along the plane's normal. */
function circle(pts: Vec3[], normal: Vec3): Round | undefined {
  // Through the ends and the middle, so noise on neighbouring nodes counts least.
  const a = pts[0], b = pts[pts.length >> 1], c = pts[pts.length - 1];
  const ab = sub(b, a), ac = sub(c, a), n = cross(ab, ac);
  const n2 = dot(n, n);
  if (n2 < 1e-16 * dot(ab, ab) * dot(ac, ac)) return undefined;
  const t = cross(n, ab), u = cross(ac, n);
  const to: Vec3 = [0, 1, 2].map((k) => (dot(ac, ac) * t[k] + dot(ab, ab) * u[k]) / (2 * n2)) as Vec3;
  return { kind: "cylinder", origin: along(a, to, 1), axis: normal, radius: length(to) };
}

const extent = (pts: Vec3[]): number =>
  Math.hypot(...[0, 1, 2].map((k) => pts.reduce((m, p) => Math.max(m, p[k]), -Infinity) - pts.reduce((m, p) => Math.min(m, p[k]), Infinity)));

/** Faces joined across gentle edges, so each side of a sharp edge follows its own part of a file. */
function smoothRegions(skin: Skin, faces: number[]): number[][] {
  const left = new Set(faces), out: number[][] = [];
  for (const seed of faces) {
    if (!left.delete(seed)) continue;
    const region = [seed];
    for (let i = 0; i < region.length; i++) for (const n of skin.neighbours[region[i]]) {
      if (left.has(n) && Math.abs(dot(skin.normals[region[i]], skin.normals[n])) >= SHARP_COS) { left.delete(n); region.push(n); }
    }
    out.push(region);
  }
  return out;
}

/**
 * Finds the surfaces to follow. Throws, in plain words, when a named part does
 * not lie on its surface. `files` holds the meshes the caller read, by path.
 */
export function findRounding(model: MdpaModel, option: RoundOption, files: ReadonlyMap<string, MdpaModel> = new Map()): Rounding {
  const skin = skinOf(model);
  const flat = flatNormal(model, skin);
  const patches: Patch[] = [];
  const named = (faces: number[]): number[][] => faces.map((f) => skin.faces[f]);
  if (option === true) {
    const found = flat ? arcs(skin, flat, outline(skin)) : roundFaces(model).map((r) => ({ ...r, faces: named(r.faces) }));
    for (const r of found) {
      const surface = shapeSurface(r.shape, r.hole);
      if (flat) surface.label = `arc of radius ${short(r.shape.radius)}`;
      patches.push({ surface, faces: r.faces });
    }
    return { patches, labels: patches.map((p) => p.surface.label) };
  }
  const labels: string[] = [];
  for (const { part, path } of option) {
    if (path !== undefined) {
      const file = files.get(path);
      if (!file) throw new Error(`Could not read "${path}".`);
      if (flat) throw new Error("A flat mesh cannot follow a surface file. Use the arcs of its outline instead.");
      const surface = meshSurface(file, `"${path}"`);
      const faces = part ? partFaces(model, part) : skin.faces.map((_, i) => i);
      const pts = [...new Set(faces.flatMap((f) => skin.faces[f]))].map(skin.point);
      let worst = 0;
      for (const f of faces) for (const n of skin.faces[f]) {
        const p = skin.point(n);
        const near = surface.nearest(p, skin.normals[f]);
        worst = Math.max(worst, near ? length(sub(p, near.at)) : Infinity);
      }
      const what = part ? `SubModelPart "${part}"` : "The boundary";
      if (worst > FILE_TOLERANCE * extent(pts)) {
        throw new Error(Number.isFinite(worst)
          ? `${what} does not lie on "${path}": a node is ${short(worst)} away from it.`
          : `${what} does not lie on "${path}": a face has nothing in the file that faces the same way.`);
      }
      for (const region of smoothRegions(skin, faces)) patches.push({ surface, faces: named(region) });
      labels.push(`"${path}"`);
    } else if (part !== undefined) {
      if (flat) {
        const nodes = partNodes(model, part);
        const found = arcs(skin, flat, outline(skin).filter((e) => e.every((n) => nodes.has(n))));
        if (found.length === 0) throw new Error(`SubModelPart "${part}" holds no circular arc of the mesh outline.`);
        for (const r of found) {
          patches.push({ surface: shapeSurface(r.shape, false), faces: r.faces });
          labels.push(`arc of radius ${short(r.shape.radius)}`);
        }
        continue;
      }
      const r = roundFaceOfPart(model, part);
      const surface = shapeSurface(r.shape, r.hole);
      patches.push({ surface, faces: named(partFaces(model, part)) });
      labels.push(surface.label);
    }
  }
  return { patches, labels };
}

function partNodes(model: MdpaModel, path: string): Set<number> {
  const index = nodeIndexMap(model), out = new Set<number>();
  const part = findSubModelPart(model, path);
  if (!part) throw new Error(`SubModelPart "${path}" not found.`);
  for (const id of part.nodeIds) { const i = index.get(id); if (i !== undefined) out.add(i); }
  return out;
}

// --- moving the nodes ------------------------------------------------------------

/** Moves `p` onto every surface at once by the shortest way (Newton on the distances). */
function settle(p: Vec3, on: ((q: Vec3) => Nearest | undefined)[]): Vec3 | undefined {
  let q = p;
  for (let it = 0; it < 25; it++) {
    const near: Nearest[] = [];
    for (const f of on) {
      const n = f(q);
      if (!n) return undefined;
      // Surfaces that touch without crossing say the same thing twice.
      if (!near.some((m) => Math.abs(dot(m.normal, n.normal)) > 0.995)) near.push(n);
    }
    let step: Vec3 = [0, 0, 0];
    const g = near.map((n) => dot(sub(n.at, q), n.normal));
    if (near.length === 1) step = sub(near[0].at, q);
    else {
      const [a, b] = near;
      const c = dot(a.normal, b.normal), det = 1 - c * c;
      step = along(along(step, a.normal, (g[0] - c * g[1]) / det), b.normal, (g[1] - c * g[0]) / det);
    }
    q = along(q, step, 1);
    if (length(step) <= 1e-9 * (length(sub(q, p)) + 1e-30)) break;
  }
  return q;
}

/**
 * Puts the nodes `after` has in the middle of the surface edges and faces of
 * `before` onto their surfaces. `after` keeps the nodes of `before` first, in
 * the same order. `curved` marks a quadratic mesh: its cells bend instead of
 * splitting, so a fold is avoided by leaving the edge straight. At the border of
 * a partly refined mesh the hanging nodes stay put, and those that stopped
 * hanging count as new.
 */
export function followSurfaces(before: MdpaModel, after: MdpaModel, rounding: Rounding, curved = false, border?: LevelBorder): RoundedMesh {
  const old = before.nodeCount;
  const still: RoundedMesh = { model: after, next: () => rounding, moved: 0, heldBack: 0, maxMove: 0, followed: 0 };
  if (rounding.patches.length === 0 || after.nodeCount === old) return still;
  const skin = skinOf(before);
  const point = (m: MdpaModel, i: number): Vec3 => [m.coords[i * 3], m.coords[i * 3 + 1], m.coords[i * 3 + 2]];

  // New nodes by position: the middle of an edge is computed the same way here
  // and in the kernels, and stored as float32 in both.
  const place = (p: Vec3): string => p.map((v) => Math.fround(v) + 0).join(" ");
  const born = new Map<string, number[]>();
  const pinned = new Set<number>();
  const moved = (i: number): boolean => i >= old || (border !== undefined && border.freed.has(after.nodeIds[i]));
  for (let i = 0; i < after.nodeCount; i++) {
    if (border?.hanging.has(after.nodeIds[i])) pinned.add(i);
    if (!moved(i)) continue;
    const key = place(point(after, i));
    const l = born.get(key);
    if (l) l.push(i); else born.set(key, [i]);
  }
  const middles = (nodes: number[]): number[] => born.get(place(centroidOf(nodes.map(skin.point)))) ?? [];

  // What each boundary edge touches: its surfaces, and the plane of a flat side.
  const planar = rounding.patches.some((p) => p.faces.some((f) => f.length === 2));
  const patchOf = new Map<string, number>();
  const faceKey = (f: number[]): string => [...f].sort((a, b) => a - b).join("_");
  rounding.patches.forEach((p, k) => { for (const f of p.faces) patchOf.set(faceKey(f), k); });
  const limits = new Map<number, ((q: Vec3) => Nearest | undefined)[]>();
  const constrain = (nodes: number[], owners: { patch?: number; normal: Vec3; through: Vec3 }[]): void => {
    if (!owners.some((o) => o.patch !== undefined)) return;
    const on: ((q: Vec3) => Nearest | undefined)[] = [];
    const seen: { patch: number; normal: Vec3 }[] = [];
    for (const o of owners) {
      if (o.patch === undefined) {
        on.push((q) => ({ at: along(q, o.normal, dot(sub(o.through, q), o.normal)), normal: o.normal }));
        continue;
      }
      const { surface } = rounding.patches[o.patch];
      if (seen.some((s) => rounding.patches[s.patch].surface === surface && Math.abs(dot(s.normal, o.normal)) >= SHARP_COS)) continue;
      seen.push({ patch: o.patch, normal: o.normal });
      on.push((q) => surface.nearest(q, o.normal));
    }
    for (const n of middles(nodes)) if (!pinned.has(n)) limits.set(n, on);
  };
  if (planar) {
    for (const p of rounding.patches) for (const f of p.faces) {
      constrain(f, [{ patch: patchOf.get(faceKey(f)), normal: [0, 0, 0], through: skin.point(f[0]) }]);
    }
  } else {
    const edges = new Map<string, { nodes: number[]; owners: { patch?: number; normal: Vec3; through: Vec3 }[] }>();
    skin.faces.forEach((f, id) => {
      const owner = { patch: patchOf.get(faceKey(f)), normal: skin.normals[id], through: skin.point(f[0]) };
      if (f.length === 4) constrain(f, [owner]);
      for (let k = 0; k < f.length; k++) {
        const nodes = [f[k], f[(k + 1) % f.length]];
        const key = edgeKey(nodes[0], nodes[1]);
        const e = edges.get(key);
        if (e) e.owners.push(owner); else edges.set(key, { nodes, owners: [owner] });
      }
    });
    for (const e of edges.values()) constrain(e.nodes, e.owners);
  }

  const move = new Map<number, Vec3>();
  let size = 0;
  for (const [n, on] of limits) {
    const p = point(after, n);
    const q = settle(p, on);
    if (!q || !q.every(Number.isFinite)) continue;
    const d = sub(q, p);
    move.set(n, d);
    size = Math.max(size, length(d));
  }
  if (size === 0) return { ...still, next: () => carry(after, rounding, middles) };
  const boundary = new Set(move.keys());
  // A hanging node stays in the middle of the corners it is tied to, which may move.
  const index = pinned.size > 0 ? nodeIndexMap(after) : undefined;
  const centre = (): void => {
    for (const n of pinned) {
      const masters = border!.hanging.get(after.nodeIds[n])!.map((id) => move.get(index!.get(id)!));
      if (!masters.some(Boolean)) { move.delete(n); continue; }
      move.set(n, masters.reduce<Vec3>((sum, d) => (d ? along(sum, d, 1 / masters.length) : sum), [0, 0, 0]));
    }
  };
  centre();

  let cells = cellsAt(after, move, curved);
  let followed = 0;
  if (!curved && cells.some((c) => folds(after, c, move))) {
    // A layer thinner than the bulge: let the new nodes inside go along.
    followed = drag(after, (n) => moved(n) && !pinned.has(n), move, boundary);
    centre();
    cells = cellsAt(after, move, false);
  }
  const share = new Map<number, number>();
  for (let it = 0; it < 12; it++) {
    const bad = cells.filter((c) => folds(after, c, move));
    if (bad.length === 0) break;
    const cut = new Set<number>();
    for (const c of bad) for (const n of c.nodes) if (move.has(n)) cut.add(n);
    for (const n of cut) {
      const keep = curved || it >= 7 ? 0 : 0.5;
      share.set(n, (share.get(n) ?? 1) * keep);
      move.set(n, move.get(n)!.map((v) => v * keep) as Vec3);
    }
    centre();
  }

  const coords = Float32Array.from(after.coords);
  let maxMove = 0;
  for (const [n, d] of move) {
    for (let k = 0; k < 3; k++) coords[n * 3 + k] = after.coords[n * 3 + k] + d[k];
    if (boundary.has(n)) maxMove = Math.max(maxMove, length(d));
  }
  const model: MdpaModel = { ...after, coords, bounds: boundsOf(coords, after.nodeCount) };
  const tiny = 1e-6 * size;
  let heldBack = 0;
  for (const n of boundary) if ((share.get(n) ?? 1) < 1) heldBack++;
  return {
    model,
    next: () => carry(model, rounding, middles),
    moved: [...boundary].filter((n) => length(move.get(n)!) > tiny).length,
    heldBack,
    maxMove,
    followed,
  };
}

/** The mean as the refinement kernels compute it: summed first, divided once. */
function centroidOf(p: Vec3[]): Vec3 {
  return [0, 1, 2].map((k) => p.reduce((s, q) => s + q[k], 0) / p.length) as Vec3;
}

/** The faces of the refined mesh that came from each patch. */
function carry(after: MdpaModel, rounding: Rounding, middles: (nodes: number[]) => number[]): Rounding {
  const skin = skinOf(after);
  const patches = rounding.patches.map((p) => {
    if (p.faces.some((f) => f.length === 2)) {
      return { ...p, faces: p.faces.flatMap((f) => { const m = middles(f)[0]; return m === undefined ? [f] : [[f[0], m], [m, f[1]]]; }) };
    }
    return p;
  });
  if (patches.some((p) => p.faces.some((f) => f.length === 2))) return { ...rounding, patches };
  const at = new Map<number, number[]>();
  skin.faces.forEach((f, id) => { for (const n of f) { const l = at.get(n); if (l) l.push(id); else at.set(n, [id]); } });
  return {
    ...rounding,
    patches: patches.map((p) => {
      const mine = new Set<number>();
      for (const f of p.faces) {
        const nodes = new Set(f);
        for (let k = 0; k < f.length; k++) for (const m of middles([f[k], f[(k + 1) % f.length]])) nodes.add(m);
        if (f.length === 4) for (const m of middles(f)) nodes.add(m);
        for (const n of nodes) for (const id of at.get(n) ?? []) if (skin.faces[id].every((q) => nodes.has(q))) mine.add(id);
      }
      return { ...p, faces: [...mine].map((id) => skin.faces[id]) };
    }),
  };
}

// --- keeping the cells open --------------------------------------------------------

interface Cell { type: number; corners: number; nodes: number[] }

/** The cells that hold a moved node. */
function cellsAt(model: MdpaModel, move: ReadonlyMap<number, Vec3>, curved: boolean): Cell[] {
  const index = nodeIndexMap(model);
  const out: Cell[] = [];
  for (const b of model.blocks) {
    const category = cellCategory(b.vtkCellType);
    if (b.vtkCellType === undefined || (category !== "volume" && category !== "surface")) continue;
    const corners = cornerCount(b.vtkCellType);
    if (curved && corners === b.stride) continue;
    for (let c = 0; c < b.count; c++) {
      let touched = false;
      const nodes: number[] = [];
      for (let k = 0; k < b.stride; k++) {
        const i = index.get(b.connectivity[c * b.stride + k]) ?? -1;
        nodes.push(i);
        touched ||= move.has(i);
      }
      if (touched && !nodes.includes(-1)) out.push({ type: b.vtkCellType, corners, nodes });
    }
  }
  return out;
}

const star = new Map<number, number[][]>();
/** Each corner with the corners its edges lead to. */
function cornersOf(type: number, corners: number): number[][] {
  let s = star.get(type);
  if (!s) {
    s = Array.from({ length: corners }, () => [] as number[]);
    for (const [a, b] of cellEdges(type) ?? []) { s[a].push(b); s[b].push(a); }
    star.set(type, s);
  }
  return s;
}

function folds(model: MdpaModel, cell: Cell, move: ReadonlyMap<number, Vec3>): boolean {
  const was: Vec3[] = cell.nodes.map((n) => [model.coords[n * 3], model.coords[n * 3 + 1], model.coords[n * 3 + 2]]);
  const now = was.map((p, k) => { const d = move.get(cell.nodes[k]); return d ? along(p, d, 1) : p; });
  if (cell.nodes.length > cell.corners) return curvedFolds(cell, was, now);
  const volume = cellCategory(cell.type) === "volume";
  return cornersOf(cell.type, cell.corners).some((to, c) => {
    const [a0, b0] = [sub(was[to[0]], was[c]), sub(was[to[1]], was[c])];
    const [a1, b1] = [sub(now[to[0]], now[c]), sub(now[to[1]], now[c])];
    const n0 = cross(a0, b0), n1 = cross(a1, b1);
    if (!volume) return dot(n1, n0) < MIN_KEEP * dot(n0, n0);
    const v0 = dot(n0, sub(was[to[2]], was[c])), v1 = dot(n1, sub(now[to[2]], now[c]));
    return v1 * Math.sign(v0) < MIN_KEEP * Math.abs(v0);
  });
}

/** Corner weights at a natural point, and the factor that makes `4·Na·Nb/f` an edge's own weight. */
type Weights = (r: number, s: number, t: number) => { corner: number[]; edge(a: number, b: number): number };
const box = (corners: number[][]): Weights => (...x) => {
  const line = (k: number, at: number): number => (at ? x[k] : 1 - x[k]);
  return {
    corner: corners.map((c) => c.reduce((w, at, k) => w * line(k, at), 1)),
    edge: (a, b) => corners[a].reduce((w, at, k) => w * (at === corners[b][k] ? line(k, at) : 4 * x[k] * (1 - x[k])), 1),
  };
};
const simplex = (dim: number): Weights => (...x) => {
  const corner = [1 - x.slice(0, dim).reduce((s, v) => s + v, 0), ...x.slice(0, dim)];
  return { corner, edge: (a, b) => 4 * corner[a] * corner[b] };
};
const wedge: Weights = (r, s, t) => {
  const tri = [1 - r - s, r, s], lift = [1 - t, t];
  return {
    corner: [0, 1, 2, 3, 4, 5].map((k) => tri[k % 3] * lift[k < 3 ? 0 : 1]),
    edge: (a, b) => (a % 3 === b % 3 ? tri[a % 3] * 4 * t * (1 - t) : 4 * tri[a % 3] * tri[b % 3] * lift[a < 3 ? 0 : 1]),
  };
};
const SQUARE = [[0, 0], [1, 0], [1, 1], [0, 1]];
const CUBE = [...SQUARE.map((c) => [...c, 0]), ...SQUARE.map((c) => [...c, 1])];
const CURVED: Record<number, { weights: Weights; dim: number; corners: number[][] }> = {
  [C.QUADRATIC_TRIANGLE]: { weights: simplex(2), dim: 2, corners: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] },
  [C.QUADRATIC_QUAD]: { weights: box(SQUARE), dim: 2, corners: SQUARE.map((c) => [...c, 0]) },
  [C.QUADRATIC_TETRA]: { weights: simplex(3), dim: 3, corners: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]] },
  [C.QUADRATIC_HEXAHEDRON]: { weights: box(CUBE), dim: 3, corners: CUBE },
  [C.QUADRATIC_WEDGE]: { weights: wedge, dim: 3, corners: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]] },
};

interface Sample { corner: number[][]; edge: number[][] }
const samples = new Map<number, Sample[]>();
/** Weight derivatives at the corners, the middles of the edges and the centre. */
function samplesOf(type: number): Sample[] {
  const known = samples.get(type);
  if (known) return known;
  const { weights, dim, corners } = CURVED[type];
  const edges = cellEdges(type)!;
  const at = [...corners, ...edges.map(([a, b]) => corners[a].map((v, k) => (v + corners[b][k]) / 2)), centroid(corners as Vec3[])];
  const h = 1e-4;
  const list = at.map((p) => {
    const s: Sample = { corner: [], edge: [] };
    for (let k = 0; k < dim; k++) {
      const hi = [...p] as Vec3, lo = [...p] as Vec3;
      hi[k] += h; lo[k] -= h;
      const [w1, w0] = [weights(...hi), weights(...lo)];
      s.corner.push(w1.corner.map((v, i) => (v - w0.corner[i]) / (2 * h)));
      s.edge.push(edges.map(([a, b]) => (w1.edge(a, b) - w0.edge(a, b)) / (2 * h)));
    }
    return s;
  });
  samples.set(type, list);
  return list;
}

/**
 * Whether bending the edges folds a quadratic cell. A cell with straight edges
 * maps like its linear one, so only the bend of each edge adds to the Jacobian.
 */
function curvedFolds(cell: Cell, was: Vec3[], now: Vec3[]): boolean {
  if (!CURVED[cell.type]) return true; // a pyramid's edges stay straight
  return samplesOf(cell.type).some((s) => {
    const frame = (bent: boolean): Vec3[] => s.corner.map((dw, k) => {
      let v: Vec3 = [0, 0, 0];
      for (let c = 0; c < cell.corners; c++) v = along(v, was[c], dw[c]);
      if (bent) for (let e = 0; e < s.edge[k].length; e++) v = along(v, sub(now[cell.corners + e], was[cell.corners + e]), s.edge[k][e]);
      return v;
    });
    const a = frame(false), b = frame(true);
    const n0 = cross(a[0], a[1]), n1 = cross(b[0], b[1]);
    if (a.length === 2) return dot(n1, n0) < MIN_KEEP * dot(n0, n0);
    const v0 = dot(n0, a[2]), v1 = dot(n1, b[2]);
    return v1 * Math.sign(v0) < MIN_KEEP * Math.abs(v0);
  });
}

/**
 * Spreads the boundary's move into the mesh, so layers thinner than the bulge
 * bend with it. Only new nodes move, and one on a flat face slides within it.
 * Near neighbours pull hardest, which is what carries a move through a thin
 * layer and lets it fade in a thick one. Returns the number of nodes moved.
 */
function drag(model: MdpaModel, free: (n: number) => boolean, move: Map<number, Vec3>, boundary: ReadonlySet<number>): number {
  const index = nodeIndexMap(model);
  const near = new Map<number, Map<number, number>>();
  const link = (a: number, b: number): void => {
    if (!free(a) || boundary.has(a)) return;
    let l = near.get(a);
    if (!l) near.set(a, (l = new Map()));
    if (l.has(b)) return;
    const d = Math.hypot(...[0, 1, 2].map((k) => model.coords[a * 3 + k] - model.coords[b * 3 + k]));
    l.set(b, 1 / Math.max(d * d, 1e-300));
  };
  for (const b of model.blocks) for (const e of cellEdges(b.vtkCellType) ?? []) for (let c = 0; c < b.count; c++) {
    const p = index.get(b.connectivity[c * b.stride + e[0]]), q = index.get(b.connectivity[c * b.stride + e[1]]);
    if (p !== undefined && q !== undefined) { link(p, q); link(q, p); }
  }
  // The directions a node on the skin may not leave by.
  const skin = skinOf(model);
  const flat = flatNormal(model, skin);
  const barred = new Map<number, Vec3[]>();
  const bar = (n: number, d: Vec3): void => {
    const l = barred.get(n) ?? [];
    let v = d;
    for (const u of l) v = along(v, u, -dot(v, u));
    if (length(v) < 1e-3) return;
    l.push(unit(v));
    barred.set(n, l);
  };
  if (flat) for (const e of outline(skin)) { const n = cross(flat, unit(sub(skin.point(e[1]), skin.point(e[0])))); bar(e[0], n); bar(e[1], n); }
  else skin.faces.forEach((f, id) => { for (const n of f) bar(n, skin.normals[id]); });

  const inside = [...near.keys()];
  for (let it = 0; it < 40; it++) {
    for (const n of inside) {
      let sum: Vec3 = [0, 0, 0], total = 0;
      for (const [m, w] of near.get(n)!) { total += w; const d = move.get(m); if (d) sum = along(sum, d, w); }
      let d = sum.map((v) => v / total) as Vec3;
      for (const u of barred.get(n) ?? []) d = along(d, u, -dot(d, u));
      move.set(n, d);
    }
  }
  const size = Math.max(...[...boundary].map((n) => length(move.get(n)!)));
  let count = 0;
  for (const n of inside) if (length(move.get(n)!) < 1e-4 * size) move.delete(n); else count++;
  return count;
}

// --- the two operations -------------------------------------------------------------

/** What rounding did over all levels, for the outcome message. */
export interface RoundingReport {
  labels: string[];
  moved: number;
  heldBack: number;
  maxMove: number;
  followed: number;
}

/** The option as it arrives from a form, a command or a recipe; undefined when it is not one. */
export function parseRoundOption(raw: unknown): RoundOption | undefined {
  if (raw === true || raw === "true") return true;
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: RoundSource[] = [];
  for (const e of raw as unknown[]) {
    if (typeof e !== "object" || e === null) return undefined;
    const { part, path } = e as Record<string, unknown>;
    const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    const s: RoundSource = { ...(text(part) ? { part: text(part) } : {}), ...(text(path) ? { path: text(path) } : {}) };
    if (s.part === undefined && s.path === undefined) return undefined;
    out.push(s);
  }
  return out;
}

/** The files the option names, for the caller to read. */
export function roundingFiles(option: RoundOption | undefined): string[] {
  return Array.isArray(option) ? [...new Set(option.flatMap((s) => (s.path !== undefined ? [s.path] : [])))] : [];
}

/** A per-level hook for `refineModel` that keeps the new nodes on their surfaces, and the report it fills. */
export function roundingHook(model: MdpaModel, start: Rounding): { afterLevel: AfterLevel; report: RoundingReport } {
  let next = (): Rounding => start;
  const report: RoundingReport = { labels: start.labels, moved: 0, heldBack: 0, maxMove: 0, followed: 0 };
  // A kernel that fails half-way is run again in TypeScript from the first level.
  const restart = (): void => { next = () => start; Object.assign(report, { moved: 0, heldBack: 0, maxMove: 0, followed: 0 }); };
  return {
    report,
    afterLevel(before, after, border) {
      if (before === model) restart();
      const r = followSurfaces(before, after, next(), false, border);
      next = r.next;
      report.moved += r.moved;
      report.heldBack += r.heldBack;
      report.followed += r.followed;
      report.maxMove = Math.max(report.maxMove, r.maxMove);
      return r.model;
    },
  };
}

/** The clauses of an outcome message. */
export function describeRounding(r: RoundingReport, curved = false): string {
  if (r.labels.length === 0) return "No round surface was found, so every new node stayed on its straight edge.";
  const kinds = new Map<string, number>();
  for (const l of r.labels) kinds.set(l, (kinds.get(l) ?? 0) + 1);
  const names = [...kinds].map(([l, n]) => (n > 1 ? `${l} (${n} times)` : l));
  const list = names.length > 6 ? `${names.slice(0, 6).join(", ")} and ${names.length - 6} more` : names.join(", ");
  const parts = curved
    ? [`Curved ${r.moved} edge(s) to follow: ${list}. Largest move ${short(r.maxMove)}.`]
    : [`Moved ${r.moved} new node(s) onto: ${list}. Largest move ${short(r.maxMove)}.`];
  if (r.followed > 0) parts.push(`${r.followed} node(s) inside moved along to keep thin cells open.`);
  if (r.heldBack > 0) {
    parts.push(curved
      ? `${r.heldBack} edge(s) were kept straight, because a cell would have folded.`
      : `${r.heldBack} node(s) stopped short of the surface, because a cell would have folded.`);
  }
  return parts.join(" ");
}
