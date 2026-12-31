/**
 * Inserts a flat crack into a tetrahedral mesh (former roadmap item 136).
 *
 * Everything is done by splitting edges, one at a time, which keeps the mesh
 * conforming whatever the order: first until the elements around the front have
 * the wanted size, then where edges cross the crack plane, then where edges in
 * that plane cross the front. Nodes close to the plane or the front are moved
 * onto it instead, when that does not change the part's shape, and the nodes
 * around it are smoothed. Last, the nodes of the crack are doubled, except those
 * of the front, and the elements below the plane take the copies.
 *
 * Pure module (no vtk/vscode imports).
 */
import { carryFieldMeta } from "./fieldDimensions";
import { boundsOf } from "./modelBounds";
import { along, cross, dot, sub, unit } from "./roundFace";
import type { EntityBlock, EntityKind, FieldData, MdpaModel, SubModelPart } from "./types";
import { VtkCellType } from "./geometryMap";
import { nodeIndexMap } from "./writers/writerCommon";

type Vec3 = [number, number, number];

export type CrackShape = "ellipse" | "rectangle" | "straight";

export interface CrackParams {
  /** `straight` cracks everything behind a straight front, for an edge crack. */
  shape: CrackShape;
  /** Middle of the ellipse or rectangle; a point on a straight front. */
  center: Vec3;
  /** Normal of the crack plane. */
  normal: Vec3;
  /** In the plane: the axis `a` is measured along, or the way a straight front would grow. */
  direction?: Vec3;
  /** Half lengths along `direction` and across it; `b` defaults to `a`. */
  a?: number;
  b?: number;
  /** Element size at the front; default: a tenth of the smaller half length. */
  size?: number;
  /** Distance from the front kept at that size; default: three elements. */
  radius?: number;
  /** Name of the new SubModelPart. */
  name?: string;
}

export interface CrackResult {
  model: MdpaModel;
  /** Path of the new part; its children are Upper, Lower and Front. */
  part: string;
  /** Area of one face, and the area of the whole shape when it has one. */
  area: number;
  shapeArea?: number;
  frontNodes: number;
  frontLength: number;
  /** The front is a closed loop inside the part, or an open line that ends on its surface. */
  closed: boolean;
  doubled: number;
  newNodes: number;
  newElements: number;
  /** Lowest element quality near the crack (1 is a regular tetrahedron), before and after. */
  quality: { before: number; after: number };
  warnings: string[];
}

/** Longest edge allowed, over the wanted size there. */
const LONGEST = 1.5;
/** Growth of the size per unit of distance away from the front. */
const GROWTH = 0.4;
/** Nodes closer than this part of their shortest edge are moved onto the plane or front. */
const SNAP = 0.3;
const MOST_NEW = 4_000_000;

export function insertCrack(model: MdpaModel, params: CrackParams): CrackResult {
  const crack = frame(params, model.bounds);
  const mesh = new Simplices(model);
  if (mesh.tets === 0) throw new Error("A crack needs a mesh of linear tetrahedra. Convert hexahedra with Simplexify, or quadratic elements with Quadratic → Linear, first.");
  if (!mesh.touches(crack)) throw new Error("The crack does not reach the part. Check its centre, normal and size.");
  const before = mesh.worst(crack);

  refine(mesh, crack);
  cutPlane(mesh, crack);
  tidy(mesh, crack);
  cutFront(mesh, crack);
  tidy(mesh, crack);

  let faces = crackFaces(mesh, crack);
  if (freeCorners(mesh, faces)) faces = crackFaces(mesh, crack);
  const front = frontOf(mesh, faces);
  const after = mesh.worst(crack);
  return open(model, mesh, crack, faces, front, { before, after }, params);
}

// --- the crack's own geometry -------------------------------------------------

interface Crack {
  shape: CrackShape;
  o: Vec3; n: Vec3; u: Vec3; v: Vec3;
  a: number; b: number; size: number; radius: number;
  /** Signed distance from the plane. */
  off(p: Vec3): number;
  /** In the plane: about the distance to the front, negative inside the crack. */
  inside(p: Vec3): number;
  /** Wanted element size at a point. */
  target(p: Vec3): number;
  shapeArea?: number;
}

function frame(q: CrackParams, bounds: MdpaModel["bounds"]): Crack {
  const finite = (v: Vec3 | undefined): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  if (!["ellipse", "rectangle", "straight"].includes(q.shape)) throw new Error("The crack shape is ellipse, rectangle or straight.");
  if (!finite(q.center)) throw new Error("Give the crack's centre as three coordinates.");
  if (!finite(q.normal) || Math.hypot(...q.normal) === 0) throw new Error("Give the normal of the crack plane as three numbers, not all zero.");
  const n = unit(q.normal);
  let u: Vec3;
  if (q.direction !== undefined) {
    if (!finite(q.direction)) throw new Error("Give the crack's direction as three numbers.");
    const flat = along(q.direction, n, -dot(q.direction, n));
    if (Math.hypot(...flat) < 1e-6 * Math.hypot(...q.direction) || Math.hypot(...q.direction) === 0) throw new Error("The crack's direction must lie in its plane, not along its normal.");
    u = unit(flat);
  } else {
    if (q.shape === "straight") throw new Error("A straight front needs a direction: the way the crack would grow.");
    const k = [0, 1, 2].reduce((best, i) => (Math.abs(n[i]) < Math.abs(n[best]) - 1e-9 ? i : best), 0);
    const e: Vec3 = [0, 0, 0]; e[k] = 1;
    u = unit(along(e, n, -dot(e, n)));
  }
  const v = cross(n, u);
  const straight = q.shape === "straight";
  const a = straight ? Infinity : q.a ?? NaN, b = straight ? Infinity : q.b ?? a;
  if (!(a > 0) || !(b > 0)) throw new Error("Give the crack's half length a, and b when it differs, above zero.");
  const { min, max } = bounds;
  const diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const size = q.size ?? (straight ? diagonal / 40 : Math.min(a, b) / 10);
  if (!(size > 0)) throw new Error("The element size at the front must be above zero.");
  if (size > Math.min(a, b) / 2) throw new Error(`Elements of ${short(size)} are too large for a crack this small. Use ${short(Math.min(a, b) / 2)} or less at the front.`);
  const radius = q.radius ?? 3 * size;
  if (!(radius >= 0)) throw new Error("The fine region's radius cannot be negative.");
  const o = q.center;
  const off = (p: Vec3): number => dot(sub(p, o), n);
  const inside = (p: Vec3): number => {
    const d = sub(p, o), s = dot(d, u), t = dot(d, v);
    if (straight) return s;
    if (q.shape === "rectangle") return Math.max(Math.abs(s) - a, Math.abs(t) - b);
    const slope = 2 * Math.hypot(s / (a * a), t / (b * b));
    const value = (s / a) ** 2 + (t / b) ** 2 - 1;
    return slope > 0 ? Math.max(value / slope, -Math.min(a, b)) : -Math.min(a, b);
  };
  const target = (p: Vec3): number => size + GROWTH * Math.max(0, Math.hypot(off(p), inside(p)) - radius);
  const shapeArea = straight ? undefined : q.shape === "ellipse" ? Math.PI * a * b : 4 * a * b;
  return { shape: q.shape, o, n, u, v, a, b, size, radius, off, inside, target, shapeArea };
}

/** Lines that show where the crack would go: its edge, and its normal from the centre. Throws as the operation would. */
export function crackOutline(params: CrackParams, bounds: MdpaModel["bounds"]): Vec3[][] {
  const c = frame(params, bounds);
  const at = (s: number, t: number): Vec3 => along(along(c.o, c.u, s), c.v, t);
  const { min, max } = bounds;
  const diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  if (c.shape === "straight") {
    // Arrows on a front across the whole part point the way it would grow.
    const w = diagonal / 2;
    return [[at(0, -w), at(0, w)], [at(0, 0), at(w / 5, 0)], [c.o, along(c.o, c.n, w / 5)]];
  }
  const edge = c.shape === "rectangle"
    ? [at(c.a, c.b), at(-c.a, c.b), at(-c.a, -c.b), at(c.a, -c.b), at(c.a, c.b)]
    : Array.from({ length: 65 }, (_, k) => at(c.a * Math.cos((k * Math.PI) / 32), c.b * Math.sin((k * Math.PI) / 32)));
  return [edge, [c.o, along(c.o, c.n, Math.min(c.a, c.b))]];
}

// --- the mesh as lists of nodes that can be split --------------------------------

const enum Dim { Line = 2, Face = 3, Solid = 4 }

class Simplices {
  /** Coordinates per local node; the first ones are the model's own. */
  readonly at: Vec3[];
  /** Per split node: the two ends of its edge. */
  readonly parents: { a: number; b: number; surface: boolean }[] = [];
  readonly cells: number[][] = [];
  /** Block and row each cell comes from. */
  readonly block: number[] = [];
  readonly row: number[] = [];
  readonly around: number[][];
  /** Nodes used by cells this module cannot split. */
  private readonly foreign: Uint8Array;
  /** Cells with a different number here belong to different blocks or parts. */
  private readonly group: number[];
  /** The same for nodes, over the parts that only hold nodes. */
  private readonly nodeGroup: number[];
  readonly plane = new Set<number>();
  readonly front = new Set<number>();
  tets = 0;

  constructor(readonly model: MdpaModel) {
    const index = nodeIndexMap(model);
    this.at = Array.from({ length: model.nodeCount }, (_, i) => [model.coords[3 * i], model.coords[3 * i + 1], model.coords[3 * i + 2]]);
    this.around = this.at.map(() => []);
    this.foreign = new Uint8Array(model.nodeCount);
    const { cellGroups, nodeGroups } = groupsOf(model, index);
    this.nodeGroup = nodeGroups;
    this.group = [];
    model.blocks.forEach((b, w) => {
      const simple = b.vtkCellType === VtkCellType.TETRA || b.vtkCellType === VtkCellType.TRIANGLE || b.vtkCellType === VtkCellType.LINE;
      for (let c = 0; c < b.count; c++) {
        const nodes: number[] = [];
        for (let k = 0; k < b.stride; k++) { const i = index.get(b.connectivity[c * b.stride + k]); if (i !== undefined) nodes.push(i); }
        if (!simple) { if (b.stride > 1) for (const i of nodes) this.foreign[i] = 1; continue; }
        if (nodes.length < b.stride) continue;
        if (nodes.length === Dim.Solid) this.tets++;
        this.add(nodes, w, c, cellGroups.get(`${b.kind}:${b.entityIds[c]}`) ?? 0);
      }
    });
  }

  private add(nodes: number[], block: number, row: number, group: number): void {
    const c = this.cells.push(nodes) - 1;
    this.block.push(block); this.row.push(row); this.group.push(group * 4096 + block);
    for (const n of nodes) this.around[n].push(c);
  }

  touches(crack: Crack): boolean {
    for (const cell of this.cells) {
      if (cell.length !== Dim.Solid) continue;
      let low = Infinity, high = -Infinity, near = Infinity, span = 0;
      for (const i of cell) {
        const d = crack.off(this.at[i]);
        low = Math.min(low, d); high = Math.max(high, d); near = Math.min(near, crack.inside(this.at[i]));
        span = Math.max(span, Math.hypot(...sub(this.at[i], this.at[cell[0]])));
      }
      if (low <= 0 && high >= 0 && near <= span) return true;
    }
    return false;
  }

  star(a: number, b: number): number[] { return this.around[a].filter((c) => this.cells[c].includes(b)); }

  length(a: number, b: number): number { const p = this.at[a], q = this.at[b]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }

  /** Puts a node at part `t` of the way from a to b, in every cell that has this edge. */
  split(a: number, b: number, t: number): number {
    if (a < this.foreign.length && b < this.foreign.length && this.foreign[a] && this.foreign[b]) throw new Error("The crack reaches elements that are not linear tetrahedra. Convert them with Simplexify or Quadratic → Linear, or move the crack.");
    const star = this.star(a, b);
    const m = this.at.push(along(this.at[a], sub(this.at[b], this.at[a]), t)) - 1;
    this.parents.push({ a, b, surface: this.onSurface(a, b, star) });
    this.around.push([]);
    this.nodeGroup.push(this.nodeGroup[a] === this.nodeGroup[b] ? this.nodeGroup[a] : 0);
    for (const c of star) {
      const nodes = this.cells[c];
      if (nodes.length === Dim.Solid) this.tets++;
      const other = nodes.map((x) => (x === a ? m : x));
      this.cells[c] = nodes.map((x) => (x === b ? m : x));
      this.around[m].push(c);
      this.around[b].splice(this.around[b].indexOf(c), 1);
      const k = this.cells.push(other) - 1;
      this.block.push(this.block[c]); this.row.push(this.row[c]); this.group.push(this.group[c]);
      for (const x of other) this.around[x].push(k);
    }
    if (this.plane.has(a) && this.plane.has(b)) this.plane.add(m);
    if (this.cells.length > MOST_NEW + this.model.blocks.reduce((s, x) => s + x.count, 0)) throw new Error("This crack needs more than four million new elements. Use a larger size at the front or a smaller radius.");
    return m;
  }

  /** Moves a node made here onto a neighbour, taking away the cells between them. */
  collapse(n: number, onto: number, least: number): boolean {
    if (n < this.model.nodeCount) return false;
    if (this.plane.has(n) && !this.plane.has(onto)) return false;
    if (this.front.has(n) && !this.front.has(onto)) return false;
    const way = sub(this.at[onto], this.at[n]), move = this.allowed(n, way);
    if (!move || Math.hypot(...sub(move, way)) > 1e-6 * Math.hypot(...way)) return false;
    const gone = this.star(n, onto), stay = this.around[n].filter((c) => !gone.includes(c));
    // The neighbours they share must be those of the cells that go, or the mesh would fold onto itself.
    const ring = (x: number): Set<number> => new Set(this.around[x].flatMap((c) => this.cells[c]));
    const link = new Set(gone.flatMap((c) => this.cells[c])), far = ring(onto);
    for (const x of ring(n)) if (far.has(x) && !link.has(x)) return false;
    // Nor may a face or edge of the surface close up without its solid.
    if (!this.onSurface(n, onto, gone) && surfaceNode(this, n)) return false;
    const old = this.at[n], solids = stay.filter((c) => this.cells[c].length === Dim.Solid);
    const was = solids.map((c) => this.quality(this.cells[c]));
    this.at[n] = this.at[onto];
    const fine = solids.every((c, k) => { const q = this.quality(this.cells[c]); return q * was[k] > 0 && Math.abs(q) >= least; });
    this.at[n] = old;
    if (!fine) return false;
    for (const c of gone) {
      if (this.cells[c].length === Dim.Solid) this.tets--;
      for (const x of this.cells[c]) if (x !== n) this.around[x].splice(this.around[x].indexOf(c), 1);
      this.cells[c] = [];
    }
    for (const c of stay) { this.cells[c] = this.cells[c].map((x) => (x === n ? onto : x)); this.around[onto].push(c); }
    this.around[n] = [];
    this.plane.delete(n); this.front.delete(n);
    return true;
  }

  /** Whether an edge is on the outside of the solid: its tetrahedra do not close around it. */
  onSurface(a: number, b: number, star = this.star(a, b)): boolean {
    const seen = new Map<number, number>();
    for (const c of star) if (this.cells[c].length === Dim.Solid) for (const x of this.cells[c]) if (x !== a && x !== b) seen.set(x, (seen.get(x) ?? 0) + 1);
    for (const n of seen.values()) if (n === 1) return true;
    return false;
  }

  /**
   * The part of a move that keeps the solid's shape and the borders between its
   * blocks and parts: all of it inside, along the face or edge on a flat one,
   * none at a corner or on a curved face.
   */
  allowed(n: number, move: Vec3): Vec3 | undefined {
    const held = this.freedom(n);
    return held && within(held, move);
  }

  /** The faces a node must stay on, by their normals; undefined when it cannot move. */
  freedom(n: number): Vec3[] | undefined {
    if (n < this.foreign.length && this.foreign[n]) return undefined;
    const faces = new Map<string, { cell: number; nodes: number[]; twice: boolean; held: boolean }>();
    const lids: number[] = [];
    for (const c of this.around[n]) {
      const nodes = this.cells[c];
      if (nodes.length === Dim.Line) return undefined;
      if (nodes.length === Dim.Face) { lids.push(c); continue; }
      const others = nodes.filter((x) => x !== n);
      for (let k = 0; k < 3; k++) {
        const pair = [others[k], others[(k + 1) % 3]].sort((x, y) => x - y);
        const key = pair.join("_"), known = faces.get(key);
        if (known) { known.twice = true; known.held = this.group[known.cell] !== this.group[c]; }
        else faces.set(key, { cell: c, nodes: pair, twice: false, held: false });
      }
    }
    const lidOf = new Map(lids.map((c) => [this.cells[c].filter((x) => x !== n).sort((x, y) => x - y).join("_"), this.group[c]]));
    const normals: Vec3[] = [];
    let border = -1;
    for (const [key, f] of faces) {
      const lid = lidOf.get(key);
      if (f.twice && !f.held && lid === undefined) continue;
      // Neighbouring faces of different boundary parts share a border that has to stay.
      const here = lid ?? 0;
      if (border === -1) border = here; else if (border !== here) return undefined;
      if (f.nodes.some((x) => this.nodeGroup[x] !== this.nodeGroup[n])) return undefined;
      const [p, q] = f.nodes.map((x) => sub(this.at[x], this.at[n]));
      const m = unit(cross(p, q));
      if (!normals.some((x) => Math.abs(dot(x, m)) > 0.99999)) normals.push(m);
    }
    return normals.length > 2 ? undefined : normals;
  }

  /** 1 for a regular tetrahedron, 0 for a flat one, negative for a turned one (by the sign it had first). */
  quality(cell: number[]): number {
    const p = this.at[cell[0]], q = this.at[cell[1]], r = this.at[cell[2]], s = this.at[cell[3]];
    const ax = q[0] - p[0], ay = q[1] - p[1], az = q[2] - p[2];
    const bx = r[0] - p[0], by = r[1] - p[1], bz = r[2] - p[2];
    const cx = s[0] - p[0], cy = s[1] - p[1], cz = s[2] - p[2];
    const volume = (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    const sq = (x: number, y: number, z: number): number => x * x + y * y + z * z;
    const mean = (sq(ax, ay, az) + sq(bx, by, bz) + sq(cx, cy, cz) + sq(bx - ax, by - ay, bz - az) + sq(cx - bx, cy - by, cz - bz) + sq(ax - cx, ay - cy, az - cz)) / 6;
    return (Math.SQRT2 * 6 * volume) / (mean * Math.sqrt(mean));
  }

  /** Moves a node when every tetrahedron around it stays valid and good enough. */
  tryMove(n: number, to: Vec3, floor: (worst: number) => number): boolean {
    const solids = this.around[n].filter((c) => this.cells[c].length === Dim.Solid);
    const was = solids.map((c) => this.quality(this.cells[c]));
    const old = this.at[n];
    this.at[n] = to;
    const least = floor(Math.min(...was.map(Math.abs)));
    const fine = solids.every((c, k) => { const q = this.quality(this.cells[c]); return q * was[k] > 0 && Math.abs(q) >= least; });
    if (!fine) this.at[n] = old;
    return fine;
  }

  /** Lowest quality among the tetrahedra around the crack. */
  worst(crack: Crack): number {
    let low = 1;
    for (const c of this.cells) {
      if (c.length !== Dim.Solid) continue;
      if (c.some((i) => crack.inside(this.at[i]) < 2 * crack.size && Math.abs(crack.off(this.at[i])) < 2 * crack.size)) low = Math.min(low, Math.abs(this.quality(c)));
    }
    return low;
  }
}

/** The part of a move that stays on faces with these normals. */
function within(normals: Vec3[], move: Vec3): Vec3 {
  if (normals.length === 0) return move;
  if (normals.length === 1) return along(move, normals[0], -dot(move, normals[0]));
  const edge = unit(cross(normals[0], normals[1])), s = dot(move, edge);
  return [edge[0] * s, edge[1] * s, edge[2] * s];
}

/** Numbers that differ where the set of parts does: per cell, and per node over the parts without cells. */
function groupsOf(model: MdpaModel, index: ReturnType<typeof nodeIndexMap>): { cellGroups: Map<string, number>; nodeGroups: number[] } {
  const cellGroups = new Map<string, number>(), nodeGroups = new Array<number>(model.nodeCount).fill(0);
  const numbers = new Map<string, number>();
  const next = (old: number, part: number): number => {
    const key = `${old}|${part}`;
    let v = numbers.get(key);
    if (v === undefined) numbers.set(key, (v = numbers.size + 1));
    return v;
  };
  let k = 0;
  const visit = (p: SubModelPart): void => {
    k++;
    for (const [kind, ids] of cellIds(p)) for (const id of ids) { const key = `${kind}:${id}`; cellGroups.set(key, next(cellGroups.get(key) ?? 0, k)); }
    if (!hasCells(p)) for (const id of p.nodeIds) { const i = index.get(id); if (i !== undefined) nodeGroups[i] = next(nodeGroups[i], k); }
    p.children.forEach(visit);
  };
  model.subModelParts.forEach(visit);
  return { cellGroups, nodeGroups };
}

const cellIds = (p: SubModelPart): [EntityKind, Int32Array][] => [["Elements", p.elementIds], ["Conditions", p.conditionIds], ["Geometries", p.geometryIds]];
const hasCells = (p: SubModelPart): boolean => p.elementIds.length + p.conditionIds.length + p.geometryIds.length > 0;

// --- the steps ----------------------------------------------------------------

/** Longest-edge bisection until the edges are as short as wanted: it keeps the elements' shape. */
function refine(mesh: Simplices, crack: Crack): void {
  const tooLong = (a: number, b: number): boolean => {
    const p = mesh.at[a], q = mesh.at[b];
    // The size wanted anywhere along the edge, so a long one does not jump over the front.
    const l = mesh.length(a, b);
    let want = Infinity;
    const steps = Math.min(64, Math.max(2, Math.ceil(l / crack.size)));
    for (let k = 0; k <= steps; k++) want = Math.min(want, crack.target(along(p, sub(q, p), k / steps)));
    return l > LONGEST * want;
  };
  const longer = (a: number, b: number, c: number, d: number): boolean => {
    const x = mesh.length(a, b), y = mesh.length(c, d);
    if (Math.abs(x - y) > 1e-9 * (x + y)) return x > y;
    const [p, q, r, s] = [Math.min(a, b), Math.max(a, b), Math.min(c, d), Math.max(c, d)];
    return p !== r ? p < r : q < s;
  };
  const bisect = (a: number, b: number): void => {
    const path: [number, number][] = [[a, b]];
    while (path.length > 0) {
      const [p, q] = path[path.length - 1];
      const star = mesh.star(p, q);
      if (star.length === 0) { path.pop(); continue; }
      let best: [number, number] = [p, q];
      for (const c of star) {
        const n = mesh.cells[c];
        for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) if (longer(n[i], n[j], best[0], best[1])) best = [n[i], n[j]];
      }
      if (best[0] === p && best[1] === q) { mesh.split(p, q, 0.5); path.pop(); } else path.push(best);
    }
  };
  let from = 0;
  while (from < mesh.cells.length) {
    const todo: [number, number, number][] = [], end = mesh.cells.length, seen = new Set<string>();
    for (let c = from; c < end; c++) {
      const n = mesh.cells[c];
      if (n.length !== Dim.Solid) continue;
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
        const key = n[i] < n[j] ? `${n[i]}_${n[j]}` : `${n[j]}_${n[i]}`;
        if (!seen.has(key)) { seen.add(key); if (tooLong(n[i], n[j])) todo.push([n[i], n[j], mesh.length(n[i], n[j])]); }
      }
    }
    if (todo.length === 0) break;
    todo.sort((x, y) => y[2] - x[2]);
    for (const [a, b] of todo) bisect(a, b);
    // A split cell keeps its place in the list, so all of them are looked at again.
    from = 0;
  }
}

const mild = (worst: number): number => Math.min(worst, 0.15);

function edges(mesh: Simplices, wanted: (a: number, b: number) => boolean): [number, number][] {
  const out: [number, number][] = [], seen = new Set<string>();
  for (const n of mesh.cells) {
    if (n.length !== Dim.Solid) continue;
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      if (!wanted(n[i], n[j])) continue;
      const [a, b] = n[i] < n[j] ? [n[i], n[j]] : [n[j], n[i]], key = `${a}_${b}`;
      if (!seen.has(key)) { seen.add(key); out.push([a, b]); }
    }
  }
  return out.sort((x, y) => mesh.length(y[0], y[1]) - mesh.length(x[0], x[1]) || x[0] - y[0] || x[1] - y[1]);
}

/** Shortest edge at a node. */
function reach(mesh: Simplices, n: number): number {
  let low = Infinity;
  for (const c of mesh.around[n]) for (const x of mesh.cells[c]) if (x !== n) low = Math.min(low, mesh.length(n, x));
  return low;
}

/** Makes the plane a layer of element faces, a little past the front. */
function cutPlane(mesh: Simplices, crack: Crack): void {
  const margin = 4 * crack.size, tiny = 1e-6 * crack.size;
  const off = mesh.at.map((p) => crack.off(p));
  for (let i = 0; i < mesh.at.length; i++) {
    if (Math.abs(off[i]) <= tiny) { mesh.plane.add(i); continue; }
    if (Math.abs(off[i]) > 2 * crack.target(mesh.at[i]) || crack.inside(mesh.at[i]) > margin) continue;
    if (mesh.around[i].length === 0 || Math.abs(off[i]) > SNAP * reach(mesh, i)) continue;
    // Along the surface the way to the plane is longer than straight down.
    const step = mesh.allowed(i, [crack.n[0], crack.n[1], crack.n[2]]);
    const slope = step ? dot(step, crack.n) : 0;
    if (!step || slope < 0.3) continue;
    if (mesh.tryMove(i, along(mesh.at[i], step, -off[i] / slope), mild)) { mesh.plane.add(i); off[i] = 0; }
  }
  const crossing = edges(mesh, (a, b) => {
    if (off[a] * off[b] >= 0 || mesh.plane.has(a) || mesh.plane.has(b)) return false;
    const p = along(mesh.at[a], sub(mesh.at[b], mesh.at[a]), off[a] / (off[a] - off[b]));
    return crack.inside(p) < margin;
  });
  for (const [a, b] of crossing) mesh.plane.add(mesh.split(a, b, off[a] / (off[a] - off[b])));
}

/** Makes the front a line of element edges. */
function cutFront(mesh: Simplices, crack: Crack): void {
  const tiny = 1e-6 * crack.size;
  const onto = (n: number, to: Vec3): void => {
    const move = mesh.allowed(n, sub(to, mesh.at[n]));
    if (!move) return;
    const p = along(mesh.at[n], move, 1);
    if (Math.hypot(...sub(p, to)) <= tiny && mesh.tryMove(n, to, mild)) mesh.front.add(n);
  };
  const near = [...mesh.plane].filter((n) => mesh.around[n].length > 0);
  if (crack.shape === "rectangle") for (const s of [-1, 1]) for (const t of [-1, 1]) {
    const corner = along(along(crack.o, crack.u, s * crack.a), crack.v, t * crack.b);
    let best = -1, gap = 1.5 * crack.size;
    for (const n of near) { const d = Math.hypot(...sub(mesh.at[n], corner)); if (d < gap) { gap = d; best = n; } }
    if (best >= 0) onto(best, corner);
  }
  for (const n of near) {
    if (mesh.front.has(n)) continue;
    const f = crack.inside(mesh.at[n]);
    if (Math.abs(f) <= tiny) { mesh.front.add(n); continue; }
    if (Math.abs(f) > SNAP * reach(mesh, n)) continue;
    // Straight to the front, or along the surface where the node is on it.
    const eps = 1e-3 * crack.size;
    const slope = ([crack.u, crack.v] as Vec3[]).map((d) => (crack.inside(along(mesh.at[n], d, eps)) - crack.inside(along(mesh.at[n], d, -eps))) / (2 * eps));
    const step = mesh.allowed(n, along(along([0, 0, 0], crack.u, slope[0]), crack.v, slope[1]));
    if (!step || Math.hypot(...step) < 0.3) continue;
    const way = unit(step);
    const place = root((t) => crack.inside(along(mesh.at[n], way, t)), 0, -Math.sign(f) * 4 * Math.abs(f));
    if (place !== undefined && mesh.tryMove(n, along(mesh.at[n], way, place), mild)) mesh.front.add(n);
  }
  const value = new Map(near.map((n) => [n, mesh.front.has(n) ? 0 : crack.inside(mesh.at[n])]));
  for (const [a, b] of edges(mesh, (x, y) => (value.get(x) ?? 0) * (value.get(y) ?? 0) < 0)) {
    const d = sub(mesh.at[b], mesh.at[a]);
    const t = root((s) => crack.inside(along(mesh.at[a], d, s)), 0, 1);
    if (t !== undefined) mesh.front.add(mesh.split(a, b, t));
  }
}

/** Where a function changes sign between two values, by halving. */
function root(f: (t: number) => number, from: number, to: number): number | undefined {
  let [a, b] = [from, to];
  const start = f(a);
  if (start * f(b) > 0) return undefined;
  for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (start * f(m) > 0) a = m; else b = m; }
  return (a + b) / 2;
}

/** Nodes within two elements of the cut. */
function nearby(mesh: Simplices): number[] {
  const close = new Set<number>();
  const grow = (from: Iterable<number>): void => { for (const n of [...from]) for (const c of mesh.around[n]) for (const x of mesh.cells[c]) close.add(x); };
  grow(mesh.plane);
  grow(close);
  return [...close];
}

/** Takes out the short edges the cut left behind, then smooths; twice, since each helps the other. */
function tidy(mesh: Simplices, crack: Crack): void {
  for (let pass = 0; pass < 2; pass++) {
    for (const n of nearby(mesh)) {
      if (n < mesh.model.nodeCount || mesh.around[n].length === 0) continue;
      const limit = 0.5 * crack.target(mesh.at[n]);
      const worst = lowest(mesh, n);
      const near = [...new Set(mesh.around[n].flatMap((c) => mesh.cells[c]))]
        .filter((x) => x !== n && (mesh.length(n, x) < limit || worst < POOR))
        .sort((x, y) => mesh.length(n, x) - mesh.length(n, y));
      // A short edge goes when nothing gets worse than fair; a poor element when anything gets better.
      for (const x of near) if (mesh.collapse(n, x, mesh.length(n, x) < limit ? Math.min(worst, 0.2) : worst * 1.05)) break;
    }
    smooth(mesh, crack);
  }
}

const POOR = 0.12;

function lowest(mesh: Simplices, n: number): number {
  let worst = 1;
  for (const c of mesh.around[n]) if (mesh.cells[c].length === Dim.Solid) worst = Math.min(worst, Math.abs(mesh.quality(mesh.cells[c])));
  return worst;
}

/** Moves the free nodes around the cut when that helps the worst element at each. */
function smooth(mesh: Simplices, crack: Crack): void {
  // Splitting is over while this runs, so what holds a node does not change.
  const free = new Map<number, Vec3[] | undefined>();
  let todo = new Set(nearby(mesh));
  for (let pass = 0; pass < 6 && todo.size > 0; pass++) {
    const again = new Set<number>();
    for (const n of todo) {
      if (mesh.front.has(n) || mesh.around[n].length === 0) continue;
      const solids = mesh.around[n].filter((c) => mesh.cells[c].length === Dim.Solid);
      let worst = 1, bad = solids[0];
      for (const c of solids) { const q = Math.abs(mesh.quality(mesh.cells[c])); if (q < worst) { worst = q; bad = c; } }
      if (worst > 0.4) continue;
      if (!free.has(n)) free.set(n, mesh.freedom(n));
      const held = free.get(n);
      if (!held) continue;
      const flat = mesh.plane.has(n);
      const around = new Set(solids.flatMap((c) => mesh.cells[c]));
      around.delete(n);
      // On the plane, look at the neighbours in it: the others pull it off.
      const peers = flat ? [...around].filter((x) => mesh.plane.has(x)) : [...around];
      const tries: Vec3[] = [];
      if (peers.length > 2) {
        const mid: Vec3 = [0, 0, 0];
        for (const x of peers) for (let k = 0; k < 3; k++) mid[k] += mesh.at[x][k] / peers.length;
        const way = sub(mid, mesh.at[n]);
        for (const part of [1, 0.5, 0.25]) tries.push([way[0] * part, way[1] * part, way[2] * part]);
      }
      // Away from the face opposite it in the worst element, or toward it.
      const [p, q, r] = mesh.cells[bad].filter((x) => x !== n).map((x) => mesh.at[x]);
      const up = unit(cross(sub(q, p), sub(r, p))), side = Math.sign(dot(sub(mesh.at[n], p), up)) || 1;
      const span = Math.hypot(...sub(q, p));
      for (const part of [0.2, 0.1, 0.05, -0.05, -0.1]) tries.push([up[0] * side * part * span, up[1] * side * part * span, up[2] * side * part * span]);
      for (const t of tries) {
        const move = within(held, flat ? along(t, crack.n, -dot(t, crack.n)) : t);
        if (flat && Math.abs(dot(move, crack.n)) > 1e-9 * crack.size) continue;
        if (Math.hypot(...move) < 1e-3 * crack.size) continue;
        if (mesh.tryMove(n, along(mesh.at[n], move, 1), (w) => w * 1.03)) { for (const x of around) if (todo.has(x)) again.add(x); again.add(n); break; }
      }
    }
    todo = again;
  }
}

/** Faces of the crack: between two tetrahedra, in the plane, inside the front. */
function crackFaces(mesh: Simplices, crack: Crack): number[][] {
  const inside = (n: number): boolean => mesh.front.has(n) || crack.inside(mesh.at[n]) <= 0;
  const seen = new Map<string, { nodes: number[]; count: number }>();
  for (const n of mesh.cells) {
    if (n.length !== Dim.Solid) continue;
    const flat = n.filter((x) => mesh.plane.has(x) && inside(x));
    if (flat.length !== 3) continue;
    const key = [...flat].sort((a, b) => a - b).join("_"), known = seen.get(key);
    if (known) known.count++;
    else {
      const [p, q, r] = flat.map((x) => mesh.at[x]);
      seen.set(key, { nodes: dot(cross(sub(q, p), sub(r, p)), crack.n) > 0 ? flat : [flat[0], flat[2], flat[1]], count: 1 });
    }
  }
  const faces = [...seen.values()].filter((f) => f.count === 2).map((f) => f.nodes);
  if (faces.length === 0) throw new Error(seen.size > 0 ? "The crack lies on the part's surface. Move it inside." : "The crack does not reach the part. Check its centre, normal and size.");
  return faces;
}

/**
 * A face with all its nodes on the front, as in a corner, has none to double and
 * would stay shut: split its inner edge. Returns whether there was one.
 */
function freeCorners(mesh: Simplices, faces: number[][]): boolean {
  const count = new Map<string, number>();
  const keyOf = (a: number, b: number): string => (a < b ? `${a}_${b}` : `${b}_${a}`);
  for (const f of faces) f.forEach((a, k) => { const key = keyOf(a, f[(k + 1) % 3]); count.set(key, (count.get(key) ?? 0) + 1); });
  let any = false;
  for (const f of faces) {
    if (!f.every((n) => mesh.front.has(n))) continue;
    const inner = f.map((a, k): [number, number] => [a, f[(k + 1) % 3]])
      .filter(([a, b]) => mesh.star(a, b).length > 0 && (count.get(keyOf(a, b)) === 2 || mesh.onSurface(a, b)))
      .sort((x, y) => mesh.length(y[0], y[1]) - mesh.length(x[0], x[1]))[0];
    if (!inner) continue;
    mesh.split(inner[0], inner[1], 0.5);
    any = true;
  }
  return any;
}

interface Front { nodes: number[]; closed: boolean; length: number }

function frontOf(mesh: Simplices, faces: number[][]): Front {
  const byEdge = new Map<string, { a: number; b: number; faces: number[] }>();
  faces.forEach((f, i) => f.forEach((a, k) => {
    const b = f[(k + 1) % 3], key = a < b ? `${a}_${b}` : `${b}_${a}`, known = byEdge.get(key);
    if (known) known.faces.push(i); else byEdge.set(key, { a, b, faces: [i] });
  }));
  // One piece: walk over shared edges.
  const next: number[][] = faces.map(() => []);
  for (const e of byEdge.values()) if (e.faces.length === 2) { next[e.faces[0]].push(e.faces[1]); next[e.faces[1]].push(e.faces[0]); }
  const seen = new Set([0]), todo = [0];
  while (todo.length > 0) for (const f of next[todo.pop()!]) if (!seen.has(f)) { seen.add(f); todo.push(f); }
  if (seen.size < faces.length) throw new Error("The crack plane meets the part in several separate places. Make the crack smaller so that it stays in one of them.");

  const after = new Map<number, number[]>();
  let length = 0;
  for (const e of byEdge.values()) {
    if (e.faces.length !== 1 || mesh.onSurface(e.a, e.b)) continue;
    if (!mesh.front.has(e.a) || !mesh.front.has(e.b)) throw new Error("The crack reaches elements that are not linear tetrahedra. Convert them with Simplexify or Quadratic → Linear, or move the crack.");
    length += mesh.length(e.a, e.b);
    for (const [p, q] of [[e.a, e.b], [e.b, e.a]]) after.set(p, [...(after.get(p) ?? []), q]);
  }
  if (after.size === 0) throw new Error("The crack goes all the way through, so it would cut the part in two. Make it smaller.");
  const ends = [...after].filter(([, l]) => l.length !== 2).map(([n]) => n);
  const nodes: number[] = [];
  let at: number | undefined = ends[0] ?? after.keys().next().value!, from = -1;
  while (at !== undefined && !(nodes.length > 0 && at === nodes[0])) { nodes.push(at); const to: number | undefined = after.get(at)!.find((x) => x !== from); from = at; at = to; }
  if (ends.length > 2 || nodes.length !== after.size) throw new Error("The crack front leaves the part in more than two places. Make the crack smaller, or use a straight front for a crack right across.");
  return { nodes, closed: ends.length === 0, length };
}

/** Doubles the crack's nodes and writes the mesh back. */
function open(
  model: MdpaModel, mesh: Simplices, crack: Crack, faces: number[][], front: Front,
  quality: CrackResult["quality"], params: CrackParams
): CrackResult {
  const onFront = new Set(front.nodes);
  const doubled = [...new Set(faces.flat())].filter((n) => !onFront.has(n));
  let nextNode = model.nodeCount > 0 ? maxOf(model.nodeIds) : 0;
  // Nodes taken out again have no number.
  const live = (i: number): boolean => i < model.nodeCount || mesh.around[i].length > 0;
  const ids = Array.from({ length: mesh.at.length }, (_, i) => (i < model.nodeCount ? model.nodeIds[i] : live(i) ? ++nextNode : 0));
  const copy = new Map(doubled.map((n) => [n, ++nextNode]));

  const below = (cell: number[]): boolean => {
    let sum = 0, size = 0;
    for (const n of cell) { const d = mesh.plane.has(n) ? 0 : crack.off(mesh.at[n]); sum += d; size += Math.abs(d); }
    return sum < 0 && size > 0;
  };
  // Rows per block, in the order of the original cells and then their pieces.
  const nextId: Record<EntityKind, number> = { Elements: 1, Conditions: 1, Geometries: 1 };
  for (const b of model.blocks) if (b.count > 0) nextId[b.kind] = Math.max(nextId[b.kind], maxOf(b.entityIds) + 1);
  const pieces: Record<EntityKind, Map<number, number[]>> = { Elements: new Map(), Conditions: new Map(), Geometries: new Map() };
  const nodesOf: Record<EntityKind, Map<number, number[]>> = { Elements: new Map(), Conditions: new Map(), Geometries: new Map() };
  const rows: { id: number; row: number; nodes: number[] }[][] = model.blocks.map(() => []);
  const first = new Set<string>();
  // Rows taken apart here, even those whose last piece is gone.
  const seenRows: Set<number>[] = model.blocks.map(() => new Set());
  let newElements = 0;
  mesh.cells.forEach((cell, c) => {
    const w = mesh.block[c], b = model.blocks[w], own = b.entityIds[mesh.row[c]], key = `${w}:${mesh.row[c]}`;
    if (!pieces[b.kind].has(own)) pieces[b.kind].set(own, []);
    seenRows[w].add(mesh.row[c]);
    if (cell.length === 0) return;
    const id = first.has(key) ? nextId[b.kind]++ : own;
    if (cell.length === Dim.Solid && id !== own) newElements++;
    first.add(key);
    const low = cell.some((n) => copy.has(n)) && below(cell);
    const nodes = cell.map((n) => (low ? copy.get(n) : undefined) ?? ids[n]);
    rows[w].push({ id, row: mesh.row[c], nodes });
    pieces[b.kind].get(own)!.push(id);
    nodesOf[b.kind].set(id, nodes);
  });
  const blocks: EntityBlock[] = model.blocks.map((b, w) => {
    if (rows[w].length === 0) return b;
    // Cells with an unknown node were left out above; they stay as they were.
    const known = seenRows[w];
    for (let c = 0; known.size < b.count && c < b.count; c++) if (!known.has(c)) rows[w].push({ id: b.entityIds[c], row: c, nodes: Array.from(b.connectivity.subarray(c * b.stride, (c + 1) * b.stride)) });
    return {
      ...b, count: rows[w].length,
      entityIds: Int32Array.from(rows[w], (r) => r.id),
      ...(b.propertyIds ? { propertyIds: Int32Array.from(rows[w], (r) => b.propertyIds![r.row]) } : {}),
      connectivity: Int32Array.from(rows[w].flatMap((r) => r.nodes)),
    };
  });

  const warnings: string[] = [];
  const solid = model.blocks.find((b) => b.vtkCellType === VtkCellType.TETRA)!;
  const upper = faces.map((f) => f.map((n) => ids[n]));
  const lower = faces.map((f) => f.map((n) => copy.get(n) ?? ids[n]));
  const upperIds = upper.map(() => nextId.Conditions++), lowerIds = lower.map(() => nextId.Conditions++);
  blocks.push({
    ...solid, kind: "Conditions", name: "SurfaceCondition3D3N", vtkCellType: VtkCellType.TRIANGLE, stride: 3, count: faces.length * 2,
    entityIds: Int32Array.from([...upperIds, ...lowerIds]),
    propertyIds: new Int32Array(faces.length * 2).fill(solid.propertyIds?.[0] ?? 0),
    // Both face away from their own material, as a pressure on the crack expects.
    connectivity: Int32Array.from([...upper.map((f) => [f[0], f[2], f[1]]), ...lower].flat()),
  });

  const index = nodeIndexMap(model);
  const copyOf = new Map(doubled.map((n) => [ids[n], copy.get(n)!]));
  const parts = (p: SubModelPart): SubModelPart => {
    const nodes = new Set(p.nodeIds);
    const cells = hasCells(p);
    const used = new Set<number>();
    const grown = cellIds(p).map(([kind, list]) => Int32Array.from([...list].flatMap((id) => pieces[kind].get(id) ?? [id])));
    cellIds(p).forEach(([kind], k) => { for (const id of grown[k]) for (const n of nodesOf[kind].get(id) ?? []) used.add(n); });
    if (cells) {
      // A part on one side of the crack keeps that side's nodes only.
      for (const [n, twin] of copyOf) if (nodes.has(n) && used.has(twin) && !used.has(n)) nodes.delete(n);
      for (const n of used) nodes.add(n);
    } else {
      const solidPart = p.nodeIds.some((id) => { const i = index.get(id); return i !== undefined && !surfaceNode(mesh, i); });
      const held = new Set<number>();
      for (const id of p.nodeIds) { const i = index.get(id); if (i !== undefined) held.add(i); }
      mesh.parents.forEach((e, k) => { if ((e.surface || solidPart) && held.has(e.a) && held.has(e.b)) held.add(model.nodeCount + k); });
      for (const i of held) if (live(i)) nodes.add(ids[i]);
      for (const [n, twin] of copyOf) if (nodes.has(n)) nodes.add(twin);
    }
    return { ...p, nodeIds: Int32Array.from(nodes), elementIds: grown[0], conditionIds: grown[1], geometryIds: grown[2], children: p.children.map(parts) };
  };
  const taken = new Set(model.subModelParts.map((p) => p.name));
  const base = params.name?.trim() || "Crack";
  let name = base;
  for (let k = 2; taken.has(name); k++) name = `${base}_${k}`;
  const none = new Int32Array(0);
  const part = (label: string, nodeIds: Iterable<number>, conditionIds: number[]): SubModelPart => ({
    name: label, path: `${name}/${label}`, nodeIds: Int32Array.from(new Set(nodeIds)), elementIds: none, conditionIds: Int32Array.from(conditionIds), geometryIds: none, constraintIds: none, children: [],
  });
  const kids = [part("Upper", upper.flat(), upperIds), part("Lower", lower.flat(), lowerIds), part("Front", front.nodes.map((n) => ids[n]), [])];
  const whole: SubModelPart = { ...part(name, kids.flatMap((k) => [...k.nodeIds]), [...upperIds, ...lowerIds]), name, path: name, children: kids };

  const kept = mesh.at.map((_, i) => i).filter(live);
  const all = [...kept.map((i) => mesh.at[i]), ...doubled.map((n) => mesh.at[n])];
  const coords = new Float32Array(all.length * 3);
  all.forEach((p, i) => coords.set(p, i * 3));
  const from = model.fields.some((f) => f.kind === "Nodal") ? sources(mesh, live, index) : new Map();
  const fields = model.fields.map((f): FieldData => {
    if (f.kind !== "Nodal") {
      const map = pieces[f.kind === "Elemental" ? "Elements" : "Conditions"];
      const list: number[] = [], values: number[] = [];
      f.ids.forEach((id, i) => { for (const kid of map.get(id) ?? [id]) { list.push(kid); for (let k = 0; k < f.components; k++) values.push(f.values[i * f.components + k]); } });
      return carryFieldMeta(f, { ...f, ids: Int32Array.from(list), values: Float64Array.from(values) });
    }
    return nodal(f, from, ids, model.nodeCount, copyOf, index);
  });
  if (model.constraints?.some((c) => c.rows.length > 0) && doubled.some((n) => n < model.nodeCount)) warnings.push("Constraints on doubled nodes stay with the upper face; check them.");
  let area = 0;
  for (const f of faces) { const [p, q, r] = f.map((n) => mesh.at[n]); area += Math.hypot(...cross(sub(q, p), sub(r, p))) / 2; }
  const nodeCount = all.length;
  const out: MdpaModel = {
    ...model, nodeCount, nodeIds: Int32Array.from([...kept.map((i) => ids[i]), ...doubled.map((n) => copy.get(n)!)]), coords, blocks, fields,
    subModelParts: [...model.subModelParts.map(parts), whole], bounds: boundsOf(coords, nodeCount),
  };
  return {
    model: out, part: name, area, shapeArea: crack.shapeArea, frontNodes: front.nodes.length, frontLength: front.length, closed: front.closed,
    doubled: doubled.length, newNodes: nodeCount - model.nodeCount, newElements, quality, warnings,
  };
}

function surfaceNode(mesh: Simplices, n: number): boolean {
  const seen = new Map<string, number>();
  for (const c of mesh.around[n]) {
    const others = mesh.cells[c].filter((x) => x !== n);
    if (others.length !== 3) continue;
    for (let k = 0; k < 3; k++) { const key = [others[k], others[(k + 1) % 3]].sort((a, b) => a - b).join("_"); seen.set(key, (seen.get(key) ?? 0) + 1); }
  }
  for (const v of seen.values()) if (v === 1) return true;
  return false;
}

/**
 * Per node that is new or was moved: the original element it lies in, as four
 * original nodes and their weights. That is the element its cells come from
 * where it is inside, or the nearest of them.
 */
function sources(mesh: Simplices, live: (i: number) => boolean, index: ReturnType<typeof nodeIndexMap>): Map<number, { nodes: number[]; weights: number[] }> {
  const { coords, blocks, nodeCount } = mesh.model;
  const was = (i: number): Vec3 => [coords[3 * i], coords[3 * i + 1], coords[3 * i + 2]];
  const out = new Map<number, { nodes: number[]; weights: number[] }>();
  for (let i = 0; i < mesh.at.length; i++) {
    if (!live(i) || (i < nodeCount && Math.hypot(...sub(mesh.at[i], was(i))) === 0)) continue;
    const seen = new Set<string>();
    let best = -Infinity;
    for (const c of mesh.around[i]) {
      if (mesh.cells[c].length !== Dim.Solid) continue;
      const key = `${mesh.block[c]}:${mesh.row[c]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const start = mesh.row[c] * 4, conn = blocks[mesh.block[c]].connectivity;
      const nodes = [0, 1, 2, 3].map((k) => index.get(conn[start + k])!);
      const [p, q, r, s] = nodes.map(was);
      const [a, b, d, x] = [sub(q, p), sub(r, p), sub(s, p), sub(mesh.at[i], p)];
      const whole = dot(cross(a, b), d);
      const w = [dot(cross(x, b), d) / whole, dot(cross(a, x), d) / whole, dot(cross(a, b), x) / whole];
      const weights = [1 - w[0] - w[1] - w[2], ...w].map((v) => (Math.abs(v) < 1e-4 ? 0 : v));
      const low = Math.min(...weights);
      if (low > best) { best = low; out.set(i, { nodes, weights }); }
    }
  }
  return out;
}

/** New and moved nodes read the field where they are now; copies take the value of their twin. */
function nodal(f: FieldData, from: ReturnType<typeof sources>, ids: number[], own: number, copyOf: Map<number, number>, index: ReturnType<typeof nodeIndexMap>): FieldData {
  const n = f.components;
  const row = new Map<number, number>();
  f.ids.forEach((id, i) => { const at = index.get(id); if (at !== undefined) row.set(at, i); });
  const list: number[] = Array.from(f.ids), values = Array.from(f.values), fixed = f.fixed ? Array.from(f.fixed) : undefined;
  const push = (id: number, v: number[], hold: number): void => { list.push(id); values.push(...v); fixed?.push(hold); };
  for (const [i, { nodes, weights }] of from) {
    const used = nodes.map((x, k) => ({ row: row.get(x), w: weights[k] })).filter((x) => x.w !== 0);
    // Not every node there carries the field: leave a gap, as the source did.
    if (used.some((x) => x.row === undefined) || (i < own && !row.has(i))) continue;
    const near = used.reduce((a, b) => (b.w > a.w ? b : a));
    const v = Array.from({ length: n }, (_, k) =>
      f.numericType === "integer" ? f.values[near.row! * n + k] : used.reduce((sum, x) => sum + x.w * f.values[x.row! * n + k], 0));
    if (i < own) v.forEach((x, k) => { values[row.get(i)! * n + k] = x; });
    else { row.set(i, list.length); push(ids[i], v, used.every((x) => f.fixed?.[x.row!]) ? 1 : 0); }
  }
  ids.forEach((id, i) => {
    const twin = copyOf.get(id), at = row.get(i);
    if (twin !== undefined && at !== undefined) push(twin, values.slice(at * n, (at + 1) * n), fixed?.[at] ?? 0);
  });
  return carryFieldMeta(f, { ...f, ids: Int32Array.from(list), values: Float64Array.from(values), ...(fixed ? { fixed: Uint8Array.from(fixed) } : {}) });
}

const maxOf = (ids: Int32Array): number => { let m = 0; for (const id of ids) if (id > m) m = id; return m; };
const short = (v: number): string => String(Number(v.toPrecision(3)));

export function describeCrack(r: CrackResult): string {
  const share = r.shapeArea ? r.area / r.shapeArea : undefined;
  return [
    `Inserted a crack of area ${short(r.area)}${share !== undefined && share < 0.97 ? ` (${Math.round(100 * share)}% of the shape is inside the part)` : ""} as "${r.part}", with ${r.closed ? "a closed front inside the part" : "a front that ends on the surface"}: ${r.frontNodes} nodes, length ${short(r.frontLength)}.`,
    `Doubled ${r.doubled} node(s) and added ${r.newElements} element(s).`,
    `Lowest element quality near the crack: ${r.quality.after.toFixed(2)} (${r.quality.before.toFixed(2)} before).`,
    ...r.warnings,
  ].join(" ");
}
