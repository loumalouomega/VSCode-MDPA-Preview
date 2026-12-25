/**
 * Bearing, gear and belt loads on a cylinder (roadmap item 121).
 *
 * The cylinder's axis and radius are fitted from the part's conditions. A
 * bearing load is a pressure with a cosine distribution over the loaded half,
 * scaled on the mesh's own integral so its resultant is exactly the force. A
 * gear or belt load is turned into the force and torque it puts on the shaft,
 * applied as a remote load about a point on the axis.
 *
 * Pure module (no vscode/DOM/fs).
 */
import { linearLoad, loadFormulas, type FaceQuadrature } from "./remoteLoad";
import type { Assignment, JsonObject } from "./types";

export type CylinderLoadKind = "bearingLoad" | "gearLoad" | "beltLoad";

/** The kind of a condition id (the coupled problemtypes prefix `s_`), or undefined. */
export function cylinderLoadKind(conditionId: string): CylinderLoadKind | undefined {
  const id = conditionId.replace(/^s_/, "");
  return id === "bearingLoad" || id === "gearLoad" || id === "beltLoad" ? id : undefined;
}

export interface Cylinder {
  /** Unit axis, pointing along the positive sense of its largest global component. */
  axis: number[];
  /** The point of the axis level with the face's centroid. */
  centre: number[];
  radius: number;
}

const add = (a: number[], b: number[]) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: number[], s: number) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: number[]) => scale(a, 1 / (Math.hypot(...a) || 1));

/** Eigenvalues (ascending) and eigenvectors of a symmetric 3×3 matrix, by Jacobi rotations. */
function eigen(m: number[][]): { value: number; vector: number[] }[] {
  const a = m.map((row) => row.slice());
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
      const c = Math.cos(theta), s = Math.sin(theta);
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p], akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k], aqk = a[q][k];
        a[p][k] = c * apk - s * aqk;
        a[q][k] = s * apk + c * aqk;
        const vkp = v[k][p], vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  return [0, 1, 2].map((i) => ({ value: a[i][i], vector: [v[0][i], v[1][i], v[2][i]] })).sort((x, y) => x.value - y.value);
}

/** The cylinder the part lies on, or why it is not one. */
export function fitCylinder(face: FaceQuadrature): Cylinder | string {
  const { areas, centres, normals, points } = face;
  const total = areas.reduce((s, a) => s + a, 0);
  if (!(total > 0) || !normals || !points || points.length < 4) return "the part has no surface conditions to fit a cylinder to";
  // A cylinder's normals are all perpendicular to its axis.
  const N = [0, 1, 2].map(() => [0, 0, 0]);
  normals.forEach((n, i) => {
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) N[a][b] += (areas[i] / total) * n[a] * n[b];
  });
  const [low, mid] = eigen(N);
  if (mid.value < 0.01) return "the part is flat, not a cylinder";
  let axis = unit(low.vector);
  const main = axis.reduce((best, x, d) => (Math.abs(x) > Math.abs(axis[best]) ? d : best), 0);
  if (axis[main] < 0) axis = scale(axis, -1);
  const e1 = unit(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const e2 = cross(axis, e1);
  // Circle through the nodes seen along the axis: u² + v² = 2 a u + 2 b v + c, by least squares.
  const origin = points[0];
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const rhs = [0, 0, 0];
  for (const p of points) {
    const u = dot(sub(p, origin), e1), v = dot(sub(p, origin), e2);
    const row = [2 * u, 2 * v, 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) M[i][j] += row[i] * row[j];
      rhs[i] += row[i] * (u * u + v * v);
    }
  }
  const det = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(M);
  if (!D) return "no circle passes through the part's nodes";
  const [a, b, c] = [0, 1, 2].map((col) => det(M.map((row, k) => row.map((x, j) => (j === col ? rhs[k] : x)))) / D);
  const radius = Math.sqrt(c + a * a + b * b);
  const centroid = [0, 1, 2].map((d) => centres.reduce((s, q, i) => s + areas[i] * q[d], 0) / total);
  const onAxis = add(add(origin, scale(e1, a)), scale(e2, b));
  const centre = add(onAxis, scale(axis, dot(sub(centroid, onAxis), axis)));
  let off = 0;
  for (const p of points) {
    const q = sub(p, centre);
    off = Math.max(off, Math.abs(Math.hypot(...sub(q, scale(axis, dot(q, axis)))) - radius));
  }
  const axial = Math.sqrt(Math.max(0, low.value));
  if (!(radius > 0) || off > 0.02 * radius || axial > 0.1) {
    return `the part is not a cylinder (a node lies ${(100 * off / (radius || 1)).toFixed(1)}% of the radius off the fitted one, and its faces tilt ${(Math.asin(Math.min(1, axial)) * 180 / Math.PI).toFixed(1)}° against the axis)`;
  }
  return { axis, centre, radius };
}

const num = (v: number) => (v < 0 ? `(${v})` : `${v}`);

/** Formulas of a cosine pressure over the loaded half with exactly the given radial force. */
export function bearingFormulas(face: FaceQuadrature, cylinder: Cylinder, force: number[], seat: "hole" | "shaft"): string[] | string {
  const { axis, centre } = cylinder;
  const axial = dot(force, axis);
  const size = Math.hypot(...force);
  if (!(size > 0)) return "the force is zero";
  if (Math.abs(axial) > 1e-3 * size) return "the force has a part along the axis, which a bearing cannot carry";
  const radial = sub(force, scale(axis, axial));
  const d = unit(radial);
  const sign = seat === "hole" ? 1 : -1;
  const e1 = d, e2 = cross(axis, d);
  // M k = F in the plane across the axis, with M = Σ A w n nᵀ on the loaded half.
  let m11 = 0, m12 = 0, m22 = 0, loaded = 0;
  face.centres.forEach((c, i) => {
    const q = sub(c, centre);
    const n = scale(unit(sub(q, scale(axis, dot(q, axis)))), sign);
    const w = Math.max(0, dot(n, d)) * face.areas[i];
    if (w > 0) loaded++;
    const a = dot(n, e1), b = dot(n, e2);
    m11 += w * a * a;
    m12 += w * a * b;
    m22 += w * b * b;
  });
  const D = m11 * m22 - m12 * m12;
  if (!(loaded > 1 && D > 1e-9 * m11 * m11)) return "too few conditions face the load to carry it";
  const k = scale(add(scale(e1, m22), scale(e2, -m12)), Math.hypot(...radial) / D);
  // Lower-case x, y, z: on conditions Kratos reads capital X, Y, Z as 0.
  const q = ["x", "y", "z"].map((name, j) => `(${name}-${num(centre[j])})`);
  const along = `(${q.map((e, j) => `${e}*${num(axis[j])}`).join("+")})`;
  const across = q.map((e, j) => `(${e}-${along}*${num(axis[j])})`);
  const rho = `sqrt(${across.map((e) => `${e}*${e}`).join("+")})`;
  const n = across.map((e) => `(${num(sign)}*${e}/${rho})`);
  const facing = `(${n.map((e, j) => `${e}*${num(d[j])}`).join("+")})`;
  const weight = `((${facing}+abs(${facing}))/2)`;
  const size2 = `(${n.map((e, j) => `${e}*${num(k[j])}`).join("+")})`;
  return n.map((e) => `${weight}*${size2}*${e}`);
}

/** Force and torque (about the axis) a gear or a belt drive puts on the shaft. */
export function driveResultant(kind: "gearLoad" | "beltLoad", cylinder: Cylinder, values: Record<string, unknown>): { force: number[]; torque: number } | string {
  const n = (id: string) => (typeof values[id] === "number" && Number.isFinite(values[id]) ? (values[id] as number) : NaN);
  const direction = (id: string): number[] | undefined => {
    const v = values[id];
    if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => typeof x === "number" && Number.isFinite(x))) return undefined;
    const across = sub(v as number[], scale(cylinder.axis, dot(v as number[], cylinder.axis)));
    return Math.hypot(...across) > 1e-6 * Math.hypot(...(v as number[])) ? unit(across) : undefined;
  };
  const { axis } = cylinder;
  if (kind === "gearLoad") {
    const radius = n("diameter") / 2, torque = n("torque"), angle = (n("pressureAngle") * Math.PI) / 180;
    const u = direction("meshDirection");
    if (!(radius > 0) || !Number.isFinite(torque) || !(angle >= 0 && angle < Math.PI / 2)) return "give the pitch diameter, the torque and a pressure angle from 0 to 90 degrees";
    if (!u) return "the direction to the mesh point must lead away from the axis";
    const tangential = scale(cross(axis, u), torque / radius);
    const force = add(tangential, scale(u, -(Math.abs(torque) / radius) * Math.tan(angle)));
    return { force, torque };
  }
  const radius = n("diameter") / 2, other = n("otherDiameter") / 2, distance = n("centreDistance");
  const tight = n("tightTension"), slack = n("slackTension");
  const u = direction("towards");
  if (!(radius > 0 && other > 0 && distance > Math.abs(other - radius))) return "give both diameters and a centre distance larger than half their difference";
  if (!(tight >= 0 && slack >= 0 && tight >= slack)) return "the tight side's tension must be at least the slack side's, and neither negative";
  if (!u) return "the direction to the other pulley must lead away from the axis";
  const sin = (other - radius) / distance, cos = Math.sqrt(1 - sin * sin);
  const v = cross(axis, u);
  // The strand on the +v side turns the shaft against the axis, the other with it.
  const positive = values.torqueSense !== "negative";
  const plus = positive ? slack : tight, minus = positive ? tight : slack;
  return { force: add(scale(u, (plus + minus) * cos), scale(v, (plus - minus) * sin)), torque: (minus - plus) * radius };
}

/** Fills the process' value with the formulas, and names the fitted cylinder. Throws when it cannot. */
export function applyCylinderLoad(kind: CylinderLoadKind, process: JsonObject, a: Assignment, face: FaceQuadrature | undefined, warnings: string[]): JsonObject {
  const where = `${kind === "bearingLoad" ? "Bearing" : kind === "gearLoad" ? "Gear" : "Belt"} load on "${a.smpPath}"`;
  const data = face ?? { centres: [], areas: [] };
  const cylinder = fitCylinder(data);
  if (typeof cylinder === "string") throw new Error(`${where}: ${cylinder}.`);
  let formulas: string[] | string;
  let resultant = "";
  if (kind === "bearingLoad") {
    const force = a.values.force;
    if (!Array.isArray(force) || force.length !== 3 || !force.every((x) => typeof x === "number" && Number.isFinite(x))) throw new Error(`${where}: the force must be three numbers.`);
    formulas = bearingFormulas(data, cylinder, force as number[], a.values.seat === "shaft" ? "shaft" : "hole");
  } else {
    const drive = driveResultant(kind, cylinder, a.values);
    if (typeof drive === "string") throw new Error(`${where}: ${drive}.`);
    const load = linearLoad(data, cylinder.centre, drive.force, scale(cylinder.axis, drive.torque));
    formulas = typeof load === "string" ? load : loadFormulas(load);
    resultant = `, force (${drive.force.map(short).join(", ")}) N and torque ${short(drive.torque)} N·m`;
  }
  if (typeof formulas === "string") throw new Error(`${where}: ${formulas}.`);
  warnings.push(`${where}: fitted cylinder radius ${short(cylinder.radius)}, axis (${cylinder.axis.map(short).join(", ")}) through (${cylinder.centre.map(short).join(", ")})${resultant}.`);
  return { ...process, Parameters: { ...(process.Parameters as JsonObject), value: formulas } };
}

const short = (v: number) => String(Number(v.toPrecision(5)) || 0);
