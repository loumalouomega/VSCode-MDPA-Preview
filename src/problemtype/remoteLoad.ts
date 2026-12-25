/**
 * Remote force and moment on a face (roadmap item 132).
 *
 * A force F and a moment M acting at a point p are replaced by a surface load
 * that varies linearly over the face, t(x) = F/A + w × (x − c), with the same
 * resultant: c is the face's centroid and w solves J w = M + (p − c) × F, where
 * J = Σ Aᵢ (|rᵢ|² I − rᵢ rᵢᵀ). The sums run over the face's conditions at
 * their centres, which is where Kratos evaluates the load, so the resultant is
 * exact on any mesh. The face stays free to deform.
 *
 * Pure module (no vscode/DOM/fs).
 */
import { findSubModelPart } from "../parser/subModelPartExtract";
import type { MdpaModel } from "../parser/types";
import type { Assignment, JsonObject } from "./types";

/** The condition's id; the coupled problemtypes prefix the structural ones with `s_`. */
export const isRemoteLoad = (conditionId: string): boolean => conditionId === "remoteLoad" || conditionId === "s_remoteLoad";

export interface FaceQuadrature {
  /** One entry per surface condition of the part. */
  centres: [number, number, number][];
  areas: number[];
  /** Unit normal of each condition, and the corner nodes of the part, for fitting a cylinder. */
  normals?: number[][];
  points?: number[][];
}

/** Centre and area of every surface condition the part lists. */
export function faceQuadrature(model: MdpaModel, smpPath: string): FaceQuadrature {
  const out: Required<FaceQuadrature> = { centres: [], areas: [], normals: [], points: [] };
  const used = new Set<number>();
  const part = findSubModelPart(model, smpPath);
  if (!part) return out;
  const wanted = new Set<number>(part.conditionIds);
  const index = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) index.set(model.nodeIds[i], i);
  for (const block of model.blocks) {
    if (block.kind !== "Conditions") continue;
    // Corner nodes of triangles and quadrilaterals, linear or quadratic.
    const corners = block.stride === 3 || block.stride === 6 ? 3 : block.stride === 4 || block.stride === 8 || block.stride === 9 ? 4 : 0;
    if (!corners) continue;
    for (let c = 0; c < block.count; c++) {
      if (!wanted.has(block.entityIds[c])) continue;
      const p: number[][] = [];
      for (let k = 0; k < corners; k++) {
        const i = index.get(block.connectivity[c * block.stride + k]);
        if (i === undefined) continue;
        p.push([model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]]);
        if (!used.has(i)) {
          used.add(i);
          out.points.push(p[p.length - 1]);
        }
      }
      if (p.length !== corners) continue;
      let area = 0;
      const normal = [0, 0, 0];
      for (let k = 1; k + 1 < corners; k++) {
        const n = cross(sub(p[k], p[0]), sub(p[k + 1], p[0]));
        area += 0.5 * Math.hypot(...n);
        for (let d = 0; d < 3; d++) normal[d] += n[d];
      }
      const length = Math.hypot(...normal) || 1;
      out.normals.push(normal.map((v) => v / length));
      out.areas.push(area);
      out.centres.push([0, 1, 2].map((d) => p.reduce((s, q) => s + q[d], 0) / corners) as [number, number, number]);
    }
  }
  return out;
}

const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export interface LinearLoad {
  /** Mean traction F/A. */
  mean: number[];
  /** Rate of change: t(x) = mean + w × (x − centre). */
  w: number[];
  centre: number[];
  area: number;
}

/** The linear traction with the given resultant, or a reason it cannot exist. */
export function linearLoad(face: FaceQuadrature, point: number[], force: number[], moment: number[]): LinearLoad | string {
  const area = face.areas.reduce((s, a) => s + a, 0);
  if (!(area > 0)) return "the part has no surface conditions with an area";
  const centre = [0, 1, 2].map((d) => face.centres.reduce((s, c, i) => s + face.areas[i] * c[d], 0) / area);
  const J = [0, 1, 2].map(() => [0, 0, 0]);
  face.centres.forEach((c, i) => {
    const r = sub(c, centre);
    const r2 = r[0] * r[0] + r[1] * r[1] + r[2] * r[2];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) J[a][b] += face.areas[i] * ((a === b ? r2 : 0) - r[a] * r[b]);
  });
  const mean = force.map((f) => f / area);
  const lever = cross(sub(point, centre), force);
  const target = moment.map((m, d) => m + lever[d]);
  const size = Math.max(Math.hypot(...target), 0);
  let w = [0, 0, 0];
  if (size > 1e-12 * Math.max(1, Math.hypot(...force) * Math.sqrt(area))) {
    const det = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(J);
    const trace = J[0][0] + J[1][1] + J[2][2];
    // A face of one condition, or a strip of them, cannot push back against every moment.
    if (!(Math.abs(D) > 1e-9 * (trace / 3) ** 3)) return "the face is too narrow to carry the moment (it needs conditions spread in two directions)";
    w = [0, 1, 2].map((col) => det(J.map((row, k) => row.map((v, j) => (j === col ? target[k] : v)))) / D);
  }
  return { mean, w, centre, area };
}

/** The three formulas of the load. Lower-case x, y, z: on conditions Kratos reads capital X, Y, Z as 0. */
export function loadFormulas(load: LinearLoad): string[] {
  const num = (v: number) => (v < 0 ? `(${v})` : `${v}`);
  const arm = ["x", "y", "z"].map((axis, d) => `(${axis}-${num(load.centre[d])})`);
  const [wx, wy, wz] = load.w.map(num);
  const [mx, my, mz] = load.mean.map(num);
  return [
    `${mx}+${wy}*${arm[2]}-${wz}*${arm[1]}`,
    `${my}+${wz}*${arm[0]}-${wx}*${arm[2]}`,
    `${mz}+${wx}*${arm[1]}-${wy}*${arm[0]}`,
  ];
}

const vector = (v: unknown): number[] | undefined =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? (v as number[]) : undefined;

/** Fills the process' value with the formulas. Throws, so the generator refuses, when it cannot. */
export function applyRemoteLoad(process: JsonObject, a: Assignment, face: FaceQuadrature | undefined): JsonObject {
  const where = `Remote force on "${a.smpPath}"`;
  const point = vector(a.values.point), force = vector(a.values.force), moment = vector(a.values.moment);
  if (!point || !force || !moment) throw new Error(`${where}: the point, force and moment must each be three numbers.`);
  const load = linearLoad(face ?? { centres: [], areas: [] }, point, force, moment);
  if (typeof load === "string") throw new Error(`${where}: ${load}.`);
  return { ...process, Parameters: { ...(process.Parameters as JsonObject), value: loadFormulas(load) } };
}
