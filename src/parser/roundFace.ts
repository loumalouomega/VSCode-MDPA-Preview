/**
 * Finds the cylinder or sphere a mesh face belongs to (roadmap item 134), so a
 * hole or a shaft can be cut by clicking it instead of typing its axis.
 *
 * Works on the boundary faces alone, which is all a Kratos mesh keeps of its
 * geometry. A pick grows ring by ring until the faces turn enough to show their
 * curvature, fits both shapes to the nodes, then takes in every connected face
 * that lies on the fit. The regrowth by fit, not by angle, is what stops a
 * fillet from spreading into the flat faces it runs into smoothly.
 *
 * Pure module (no fs, no DOM, no vscode).
 */
import type { MdpaModel } from "./types";
import { cellCategory, cornerCount, nodeIndexMap, volumeFaces } from "./writers/writerCommon";
import { findSubModelPart } from "./subModelPartExtract";
import type { CutShape, Vec3 } from "./shapeCut";

export interface RoundFace {
  shape: Extract<CutShape, { kind: "cylinder" | "sphere" }>;
  /** Boundary faces on the shape. */
  faces: number;
  /** Largest distance of a face node from the shape. */
  deviation: number;
  /** True for a hole or cavity: the material lies outside the shape. */
  hole: boolean;
  /** Mean edge length of the faces, a sensible step into the material. */
  edge: number;
}

/** A clicked face that is not round; the viewer words `reason` in its own language. */
export class RoundFaceError extends Error {
  constructor(readonly reason: "flat" | "neither") {
    super(reason === "flat"
      ? "This face is flat, or curves too little to tell its radius."
      : "This face is neither a cylinder nor a sphere. Near a fillet's edge, pick closer to its middle.");
  }
}

/** Nodes may be off the shape by this share of its radius, and by this share of how far the patch bulges. */
const FIT_TOLERANCE = 5e-3;
const BULGE_TOLERANCE = 0.02;
/** Faces must turn at least this far before a shape can be told from a flat face. */
const MIN_TURN_COS = Math.cos((20 * Math.PI) / 180);
/** Neighbouring faces that turn more than this meet at an edge of the part. */
export const SHARP_COS = Math.cos((50 * Math.PI) / 180);
/** A face may lean this far from the direction the shape has there; coarse triangles lean by a sixth of their turn. */
const MAX_ASKEW = (20 * Math.PI) / 180;
const MAX_SEED_FACES = 4000;

/** The boundary faces of a mesh; exported for the code that moves nodes onto round faces. */
export interface Skin {
  /** Corner node indices per face, wound outwards. */
  faces: number[][];
  normals: Vec3[];
  neighbours: number[][];
  point(i: number): Vec3;
}

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const along = (p: Vec3, d: Vec3, t: number): Vec3 => [p[0] + t * d[0], p[1] + t * d[1], p[2] + t * d[2]];

const skins = new WeakMap<MdpaModel, Skin>();

/** Boundary faces of the volume elements, or the surface elements of a mesh without any. */
export function skinOf(model: MdpaModel): Skin {
  const known = skins.get(model);
  if (known) return known;
  const index = nodeIndexMap(model);
  const point = (i: number): Vec3 => [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]];
  const seen = new Map<string, number[] | null>();
  const surface: number[][] = [];
  for (const block of model.blocks) {
    if (block.vtkCellType === undefined) continue;
    const category = cellCategory(block.vtkCellType);
    if (category !== "volume" && category !== "surface") continue;
    const corners = cornerCount(block.vtkCellType);
    const local = category === "volume" ? volumeFaces(block.vtkCellType) : undefined;
    if (category === "volume" && !local) continue;
    for (let c = 0; c < block.count; c++) {
      const ids: number[] = [];
      for (let k = 0; k < corners; k++) {
        const i = index.get(block.connectivity[c * block.stride + k]);
        if (i !== undefined) ids.push(i);
      }
      if (ids.length < corners) continue;
      if (!local) { surface.push(ids); continue; }
      const middle = centroid(ids.map(point));
      for (const f of local) {
        const face = f.map((k) => ids[k]);
        const key = [...face].sort((a, b) => a - b).join("_");
        if (seen.has(key)) { seen.set(key, null); continue; }
        const outward = dot(faceNormal(face.map(point)), sub(centroid(face.map(point)), middle)) >= 0;
        seen.set(key, outward ? face : face.reverse());
      }
    }
  }
  const faces = seen.size > 0 ? [...seen.values()].filter((f): f is number[] => f !== null) : surface;
  const byEdge = new Map<string, number[]>();
  faces.forEach((f, id) => {
    for (let k = 0; k < f.length; k++) {
      const a = f[k], b = f[(k + 1) % f.length];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const list = byEdge.get(key);
      if (list) list.push(id);
      else byEdge.set(key, [id]);
    }
  });
  const neighbours: number[][] = faces.map(() => []);
  for (const list of byEdge.values()) if (list.length === 2) { neighbours[list[0]].push(list[1]); neighbours[list[1]].push(list[0]); }
  const skin = { faces, normals: faces.map((f) => faceNormal(f.map(point))), neighbours, point };
  skins.set(model, skin);
  return skin;
}

export function centroid(p: Vec3[]): Vec3 {
  const c: Vec3 = [0, 0, 0];
  for (const q of p) for (let k = 0; k < 3; k++) c[k] += q[k] / p.length;
  return c;
}

function faceNormal(p: Vec3[]): Vec3 {
  return unit(p.length === 4 ? cross(sub(p[2], p[0]), sub(p[3], p[1])) : cross(sub(p[1], p[0]), sub(p[2], p[0])));
}

/** Solve a small dense system by elimination with pivoting; undefined when it has no single answer. */
function solve(a: number[][], b: number[]): number[] | undefined {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  const scale = Math.max(...a.flat().map(Math.abs), 1e-300);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-12 * scale) return undefined;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k]; }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** Least squares for rows·x = rhs through the normal equations. */
function leastSquares(rows: number[][], rhs: number[]): number[] | undefined {
  const n = rows[0].length;
  const a = Array.from({ length: n }, () => new Array<number>(n).fill(0)), b = new Array<number>(n).fill(0);
  rows.forEach((r, i) => { for (let j = 0; j < n; j++) { b[j] += r[j] * rhs[i]; for (let k = 0; k < n; k++) a[j][k] += r[j] * r[k]; } });
  return solve(a, b);
}

function perpendicular(axis: Vec3): [Vec3, Vec3] {
  const ref: Vec3 = Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = unit(cross(axis, ref));
  return [u, cross(axis, u)];
}

/** Circle (or sphere) through points, from |p|² = 2c·p + k. */
function round(points: number[][]): { center: number[]; radius: number } | undefined {
  const x = leastSquares(points.map((p) => [...p.map((v) => 2 * v), 1]), points.map((p) => p.reduce((s, v) => s + v * v, 0)));
  if (!x) return undefined;
  const center = x.slice(0, -1);
  const r2 = x[x.length - 1] + center.reduce((s, v) => s + v * v, 0);
  return r2 > 0 ? { center, radius: Math.sqrt(r2) } : undefined;
}

export type Round = RoundFace["shape"];

/** The centre of a sphere, or the point of a cylinder's axis level with `p`. */
export function foot(s: Round, p: Vec3): Vec3 {
  return s.kind === "sphere" ? s.center : along(s.origin, s.axis, dot(sub(p, s.origin), s.axis));
}

export function distanceTo(s: Round, p: Vec3): number {
  return Math.hypot(...sub(p, foot(s, p))) - s.radius;
}

function fitSphere(pts: Vec3[], mid: Vec3): Round | undefined {
  const r = round(pts.map((p) => sub(p, mid)));
  return r && { kind: "sphere", center: along(mid, r.center as Vec3, 1), radius: r.radius };
}

/** The direction the normals have least of. Undefined when they all agree (a flat face). */
function axisFromNormals(normals: Vec3[]): Vec3 | undefined {
  // Two well-separated normals give a first axis; Gauss-Newton on the points does the rest.
  let best: Vec3 | undefined, size = 0;
  const step = Math.max(1, Math.floor(normals.length / 60));
  for (let i = 0; i < normals.length; i += step) for (let j = i + step; j < normals.length; j += step) {
    const c = cross(normals[i], normals[j]);
    const l = Math.hypot(...c);
    if (l > size) { size = l; best = c; }
  }
  return best && size > 0.05 ? unit(best) : undefined;
}

function fitCylinder(pts: Vec3[], normals: Vec3[], mid: Vec3): Round | undefined {
  let axis = axisFromNormals(normals);
  if (!axis) return undefined;
  let [u, v] = perpendicular(axis);
  const flat = round(pts.map((p) => [dot(sub(p, mid), u), dot(sub(p, mid), v)]));
  if (!flat) return undefined;
  let origin = along(along(mid, u, flat.center[0]), v, flat.center[1]);
  let radius = flat.radius;
  // Tilt the axis, move it sideways and change the radius together until the
  // nodes sit on the surface: triangle normals alone leave the axis askew.
  for (let it = 0; it < 30; it++) {
    [u, v] = perpendicular(axis);
    const rows: number[][] = [], rhs: number[] = [];
    for (const p of pts) {
      const d = sub(p, origin);
      const [x, y, z] = [dot(d, u), dot(d, v), dot(d, axis)];
      const rho = Math.hypot(x, y) || 1e-300;
      rows.push([-x / rho, -y / rho, (-x / rho) * (z / radius), (-y / rho) * (z / radius), -1]);
      rhs.push(radius - rho);
    }
    const s = leastSquares(rows, rhs);
    if (!s || s.some((k) => !Number.isFinite(k)) || Math.hypot(s[2], s[3]) > radius) return undefined;
    origin = along(along(origin, u, s[0]), v, s[1]);
    axis = unit(along(along(axis, u, s[2] / radius), v, s[3] / radius));
    radius += s[4];
    if (radius <= 0) return undefined;
    if (Math.hypot(...s) < 1e-10 * radius) break;
  }
  // Clean up an axis that is a coordinate axis but for rounding, and point it along +.
  const main = [0, 1, 2].find((k) => Math.abs(axis![k]) > 1 - 1e-10);
  if (main !== undefined) axis = [0, 1, 2].map((k) => (k === main ? 1 : 0)) as Vec3;
  else if ((axis.find((k) => Math.abs(k) > 1e-6) ?? 1) < 0) axis = [-axis[0], -axis[1], -axis[2]];
  // The point of the axis level with the middle of the face, so lengths count from there.
  origin = along(origin, axis, dot(sub(mid, origin), axis));
  return { kind: "cylinder", origin, axis, radius };
}

function fit(skin: Skin, faces: Iterable<number>): { shape: Round; deviation: number } | undefined {
  const list = [...faces];
  const pts = [...new Set(list.flatMap((f) => skin.faces[f]))].map(skin.point);
  if (pts.length < 6) return undefined;
  const mid = centroid(pts);
  // A shallow patch is close to many large cylinders, so its limit is tighter:
  // a flat run with a little fillet at its end must not pass for one.
  let turn = 1;
  for (const f of list) turn = Math.min(turn, dot(skin.normals[list[0]], skin.normals[f]));
  const askew = Math.cos(Math.min(MAX_ASKEW, 0.3 * Math.acos(Math.max(-1, turn))));
  const facing = (shape: Round): boolean => list.every((f) => {
    const c = centroid(skin.faces[f].map(skin.point));
    return Math.abs(dot(skin.normals[f], unit(sub(c, foot(shape, c))))) >= askew;
  });
  const limit = Math.min(FIT_TOLERANCE, BULGE_TOLERANCE * (1 - turn));
  let best: { shape: Round; deviation: number } | undefined;
  for (const shape of [fitCylinder(pts, list.map((f) => skin.normals[f]), mid), fitSphere(pts, mid)]) {
    if (!shape) continue;
    const deviation = pts.reduce((m, p) => Math.max(m, Math.abs(distanceTo(shape, p))), 0);
    // Two equal rings of nodes lie on a cylinder and on a sphere alike; a single
    // row of faces is a cylinder, so the sphere must fit clearly better.
    if (best && (best.deviation <= 1e-5 * best.shape.radius || deviation >= best.deviation)) continue;
    if (deviation <= limit * shape.radius && facing(shape)) best = { shape, deviation };
  }
  return best;
}

function describe(skin: Skin, faces: number[], r: { shape: Round; deviation: number }): RoundFace {
  let outward = 0, edge = 0, edges = 0;
  for (const f of faces) {
    const p = skin.faces[f].map(skin.point);
    const c = centroid(p);
    outward += Math.sign(dot(skin.normals[f], sub(c, foot(r.shape, c))));
    for (let k = 0; k < p.length; k++) { edge += Math.hypot(...sub(p[k], p[(k + 1) % p.length])); edges++; }
  }
  return { shape: r.shape, faces: faces.length, deviation: r.deviation, hole: outward < 0, edge: edge / Math.max(1, edges) };
}

function distanceToTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const [ab, ac, ap] = [sub(b, a), sub(c, a), sub(p, a)];
  const [d00, d01, d11, d20, d21] = [dot(ab, ab), dot(ab, ac), dot(ac, ac), dot(ap, ab), dot(ap, ac)];
  const det = d00 * d11 - d01 * d01;
  if (det > 0) {
    const v = (d11 * d20 - d01 * d21) / det, w = (d00 * d21 - d01 * d20) / det;
    if (v >= 0 && w >= 0 && v + w <= 1) return Math.abs(dot(ap, unit(cross(ab, ac))));
  }
  const side = (q: Vec3, r: Vec3): number => {
    const d = sub(r, q);
    return Math.hypot(...sub(p, along(q, d, Math.min(1, Math.max(0, dot(sub(p, q), d) / (dot(d, d) || 1))))));
  };
  return Math.min(side(a, b), side(b, c), side(c, a));
}

/** The cylinder or sphere of the boundary face nearest `at`. Throws, in plain words, when that face is not round. */
export function roundFaceAt(model: MdpaModel, at: Vec3): RoundFace {
  const skin = skinOf(model);
  let seed = -1, near = Infinity;
  skin.faces.forEach((f, id) => {
    for (let k = 1; k + 1 < f.length; k++) {
      const d = distanceToTriangle(at, skin.point(f[0]), skin.point(f[k]), skin.point(f[k + 1]));
      if (d < near) { near = d; seed = id; }
    }
  });
  if (seed < 0) throw new Error("The mesh has no faces to pick.");

  const grown = growRound(skin, seed, MAX_SEED_FACES, (shape, f) => skin.faces[f].every((n) => Math.abs(distanceTo(shape, skin.point(n))) <= FIT_TOLERANCE * shape.radius));
  if ("reason" in grown) throw new RoundFaceError(grown.reason);
  return describe(skin, grown.faces, grown.found);
}

type Fitted = NonNullable<ReturnType<typeof fit>>;

/** Grows a patch from one face until it shows a shape, then takes in every connected face `onShape` accepts. */
function growRound(
  skin: Skin,
  seed: number,
  maxFaces: number,
  onShape: (shape: Round, face: number) => boolean
): { faces: number[]; found: Fitted } | { reason: "flat" | "neither"; tried: Set<number> } {
  const smooth = (from: number, to: number): boolean => Math.abs(dot(skin.normals[from], skin.normals[to])) >= SHARP_COS;
  const patch = new Set([seed]);
  let ring = [seed], found: ReturnType<typeof fit>, turned = false;
  while (ring.length > 0 && patch.size < maxFaces) {
    const next: number[] = [];
    for (const f of ring) for (const n of skin.neighbours[f]) if (!patch.has(n) && smooth(f, n)) { patch.add(n); next.push(n); }
    ring = next;
    turned ||= next.some((f) => dot(skin.normals[seed], skin.normals[f]) < MIN_TURN_COS);
    if (turned && (found = fit(skin, patch))) break;
  }
  if (!found) return { reason: turned ? "neither" : "flat", tried: patch };
  let faces = [...patch];
  for (let pass = 0; pass < 4; pass++) {
    const shape = found.shape;
    const grown = new Set([seed]);
    const queue = [seed];
    for (let i = 0; i < queue.length; i++) for (const n of skin.neighbours[queue[i]]) {
      if (!grown.has(n) && smooth(queue[i], n) && onShape(shape, n)) { grown.add(n); queue.push(n); }
    }
    const better = fit(skin, grown);
    if (!better) break;
    const settled = grown.size === faces.length;
    found = better;
    faces = queue;
    if (settled) break;
  }
  return { faces, found };
}

/** How far a face spans around a shape, as the largest angle between two of its nodes. */
function faceSpan(skin: Skin, shape: Round, face: number): number {
  const out = skin.faces[face].map((n) => { const p = skin.point(n); return unit(sub(p, foot(shape, p))); });
  let least = 1;
  for (let i = 0; i < out.length; i++) for (let j = 0; j < i; j++) least = Math.min(least, dot(out[i], out[j]));
  return Math.acos(Math.max(-1, least));
}

/** Search limits, so a scan full of freeform faces cannot take minutes. */
const SEARCH_FACES = 600;
const SEARCH_MISSES = 300;

/**
 * Every cylinder and sphere of the skin, with its faces. Stricter than a pick,
 * because nobody confirms the answer: a node must lie on the shape to within a
 * quarter of the bulge its face hides, a face may not span more than 50°, and
 * the faces must point at least three ways (two flats that meet always fit some
 * cylinder).
 */
export function roundFaces(model: MdpaModel): { shape: Round; faces: number[]; hole: boolean }[] {
  const skin = skinOf(model);
  const taken = new Uint8Array(skin.faces.length);
  const out: { shape: Round; faces: number[]; hole: boolean }[] = [];
  const onShape = (shape: Round, f: number): boolean => {
    if (taken[f] === 1) return false;
    const span = faceSpan(skin, shape, f);
    if (Math.cos(span) < SHARP_COS) return false;
    const limit = Math.max(1e-5, (1 - Math.cos(span / 2)) / 4) * shape.radius;
    return skin.faces[f].every((n) => Math.abs(distanceTo(shape, skin.point(n))) <= limit);
  };
  let misses = 0;
  for (let seed = 0; seed < skin.faces.length && misses < SEARCH_MISSES; seed++) {
    if (taken[seed]) continue;
    // A round face bends towards a neighbour, but gently.
    const bends = skin.neighbours[seed].some((n) => {
      const c = Math.abs(dot(skin.normals[seed], skin.normals[n]));
      return c < 1 - 1e-5 && c >= SHARP_COS;
    });
    if (!bends) continue;
    const grown = growRound(skin, seed, SEARCH_FACES, onShape);
    const ok = "found" in grown && grown.faces.every((f) => onShape(grown.found.shape, f)) && directions(skin, grown.faces) >= 3;
    if (!ok) {
      // The faces around a failed seed would fail the same way.
      misses++;
      taken[seed] = 2;
      if ("reason" in grown && grown.reason === "neither") for (const n of skin.neighbours[seed]) if (!taken[n]) taken[n] = 2;
      continue;
    }
    for (const f of grown.faces) taken[f] = 1;
    out.push({ shape: grown.found.shape, faces: grown.faces, hole: describe(skin, grown.faces, grown.found).hole });
  }
  return out;
}

function directions(skin: Skin, faces: number[]): number {
  const seen: Vec3[] = [];
  for (const f of faces) {
    if (!seen.some((n) => dot(n, skin.normals[f]) > 1 - 1e-5)) seen.push(skin.normals[f]);
    if (seen.length >= 3) break;
  }
  return seen.length;
}

/** The boundary faces whose nodes all belong to a SubModelPart. */
export function partFaces(model: MdpaModel, partPath: string): number[] {
  const part = findSubModelPart(model, partPath);
  if (!part) throw new Error(`SubModelPart "${partPath}" not found.`);
  const skin = skinOf(model);
  const index = nodeIndexMap(model);
  const nodes = new Set<number>();
  for (const id of part.nodeIds) { const i = index.get(id); if (i !== undefined) nodes.add(i); }
  let faces = skin.faces.map((_, i) => i).filter((i) => skin.faces[i].every((n) => nodes.has(n)));
  // The part's own surface cells say more than its nodes: on a coarse cylinder
  // a triangle of the flat end can have all three nodes on the round side.
  const own = new Set<string>();
  const ids = { Elements: new Set(part.elementIds), Conditions: new Set(part.conditionIds), Geometries: new Set(part.geometryIds) };
  const key = (f: number[]): string => [...f].sort((a, b) => a - b).join("_");
  for (const block of model.blocks) {
    if (block.vtkCellType === undefined || cellCategory(block.vtkCellType) !== "surface") continue;
    const corners = cornerCount(block.vtkCellType);
    for (let c = 0; c < block.count; c++) {
      if (!ids[block.kind].has(block.entityIds[c])) continue;
      own.add(key(Array.from({ length: corners }, (_, k) => index.get(block.connectivity[c * block.stride + k]) ?? -1)));
    }
  }
  const listed = faces.filter((i) => own.has(key(skin.faces[i])));
  if (listed.length > 0) faces = listed;
  if (faces.length === 0) throw new Error(`SubModelPart "${partPath}" covers no boundary face.`);
  return faces;
}

/** The cylinder or sphere a SubModelPart lies on. */
export function roundFaceOfPart(model: MdpaModel, partPath: string): RoundFace {
  const faces = partFaces(model, partPath);
  const skin = skinOf(model);
  const found = fit(skin, faces);
  if (!found) throw new Error(`SubModelPart "${partPath}" is neither a cylinder nor a sphere.${nearMiss(skin, faces)}`);
  return describe(skin, faces, found);
}

/** How far the nodes are from the closest shape that could be fitted, for a refusal. */
function nearMiss(skin: Skin, faces: number[]): string {
  const pts = [...new Set(faces.flatMap((f) => skin.faces[f]))].map(skin.point);
  if (pts.length < 6) return "";
  const mid = centroid(pts);
  let worst = Infinity, name = "";
  for (const shape of [fitCylinder(pts, faces.map((f) => skin.normals[f]), mid), fitSphere(pts, mid)]) {
    if (!shape) continue;
    const d = pts.reduce((m, p) => Math.max(m, Math.abs(distanceTo(shape, p))), 0);
    if (d < worst) { worst = d; name = shape.kind; }
  }
  return Number.isFinite(worst) ? ` The closest ${name} misses a node by ${Number(worst.toPrecision(3))}.` : "";
}
