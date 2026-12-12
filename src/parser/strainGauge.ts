/**
 * Virtual strain gauge (roadmap item 101): the uniform strain that best fits
 * the displacements of the nodes in a region, the way a physical gauge or a
 * DIC average sees the strain — not a nodal value. Pure: no vscode/fs/wasm,
 * so it is Node-testable and reusable from the monitor evaluation.
 *
 * The gauge is a point, a direction and a region size: a sphere of radius R
 * around the point, or — for a gauge length L — the sphere of diameter L
 * around it. The direction picks the reported axial component; the region
 * shape is isotropic either way (stated, not inferred).
 *
 * An affine least-squares fit `u(x) = A·x + b` over the region's nodes (one
 * 4×4 normal-equation solve per displacement component, with a tiny ridge so
 * rank-deficient layouts such as a planar mesh yield the minimum-norm answer
 * instead of failing), the infinitesimal strain `ε = (A + Aᵀ)/2`, the axial
 * strain `d̂ᵀ·ε·d̂`, the principal strains `e1 ≥ e2 ≥ e3` (cyclic Jacobi on
 * the symmetric 3×3) with the angle between the `e1` direction and the gauge
 * direction, and a normalised fit error `SS_res/SS_tot` in [0, 1] (0 when the
 * displacements do not vary, as for a rigid translation).
 *
 * Too few usable nodes (fewer than 4), a missing or non-vector displacement
 * field, or a degenerate direction is a named failure, never a zero.
 */

import type { MdpaModel } from "./types";

export interface StrainGaugeSpec {
  /** Nodal displacement field to fit. */
  variable: string;
  /** Gauge centre in mesh coordinates. */
  coordinates: [number, number, number];
  /** Gauge direction (normalised here; must be non-zero). */
  direction: [number, number, number];
  /** Sphere radius around the centre; exactly one of radius/gaugeLength. */
  radius?: number;
  /** Gauge length; the region is the sphere of diameter L around the centre. */
  gaugeLength?: number;
}

export interface StrainGaugeResult {
  /** Strain along the gauge direction. */
  axial: number;
  /** Principal strains, e1 ≥ e2 ≥ e3. */
  e1: number;
  e2: number;
  e3: number;
  /** Angle in degrees between the e1 direction and the gauge direction. */
  angleDeg: number;
  /** Normalised fit error in [0, 1]; near zero for an exactly affine field. */
  fitError: number;
  /** Nodes the fit used. */
  nodeCount: number;
}

export type StrainGaugeOutcome =
  | { gauge: StrainGaugeResult }
  | { problem: string };

/** Nodes within the gauge region, as storage-order indexes. */
export function selectGaugeNodes(
  model: Pick<MdpaModel, "coords" | "nodeCount">,
  center: readonly [number, number, number],
  regionRadius: number
): number[] {
  const out: number[] = [];
  const r2 = regionRadius * regionRadius;
  for (let i = 0; i < model.nodeCount; i++) {
    const dx = model.coords[i * 3] - center[0];
    const dy = model.coords[i * 3 + 1] - center[1];
    const dz = model.coords[i * 3 + 2] - center[2];
    if (dx * dx + dy * dy + dz * dz <= r2 * (1 + 1e-9)) out.push(i);
  }
  return out;
}

function solve4(M: number[][], rhs: number[]): number[] | undefined {
  // Gaussian elimination with partial pivoting on a 4×4 system.
  const a = M.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < 4; col++) {
    let pivot = col;
    for (let r = col + 1; r < 4; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    if (!(Math.abs(a[pivot][col]) > 0)) return undefined;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const d = a[col][col];
    for (let r = 0; r < 4; r++) {
      if (r === col) continue;
      const f = a[r][col] / d;
      for (let c = col; c < 5; c++) a[r][c] -= f * a[col][c];
    }
  }
  return [a[0][4] / a[0][0], a[1][4] / a[1][1], a[2][4] / a[2][2], a[3][4] / a[3][3]];
}

/** Eigenvalues (descending) and unit eigenvectors of a symmetric 3×3. */
function jacobiEigen(m: number[][]): { values: number[]; vectors: number[][] } {
  const a = m.map((r) => [...r]);
  const v = [ [1, 0, 0], [0, 1, 0], [0, 0, 1] ];
  for (let sweep = 0; sweep < 24; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += a[p][q] * a[p][q];
    if (!(off > 1e-30)) break;
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 3; q++) {
        const apq = a[p][q];
        if (Math.abs(apq) < 1e-18) continue;
        const app = a[p][p];
        const aqq = a[q][q];
        const theta = (aqq - app) / (2 * apq);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k++) {
          const akp = a[k][p];
          const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p][k];
          const aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = v[k][p];
          const vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]);
  return {
    values: order.map((i) => a[i][i]),
    vectors: order.map((i) => [v[0][i], v[1][i], v[2][i]]),
  };
}

/**
 * Fits the gauge over one model. The caller names the displacement field;
 * anything mesh-dependent that is missing (the field, a vector width, usable
 * nodes) is a named `{problem}`, never a zero.
 */
export function strainFromDisplacement(model: MdpaModel, spec: StrainGaugeSpec): StrainGaugeOutcome {
  const dirLen = Math.hypot(spec.direction[0], spec.direction[1], spec.direction[2]);
  if (!(dirLen > 0) || !Number.isFinite(dirLen)) return { problem: "the gauge direction must be a non-zero vector." };
  const d: [number, number, number] = [spec.direction[0] / dirLen, spec.direction[1] / dirLen, spec.direction[2] / dirLen];
  const hasRadius = spec.radius !== undefined;
  const hasLength = spec.gaugeLength !== undefined;
  if (hasRadius === hasLength) return { problem: "the gauge needs exactly one of radius or gaugeLength." };
  const regionRadius = hasRadius ? (spec.radius as number) : (spec.gaugeLength as number) / 2;
  if (!(regionRadius > 0) || !Number.isFinite(regionRadius)) {
    return { problem: hasRadius ? "the gauge radius must be a positive number." : "the gauge length must be a positive number." };
  }

  const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === spec.variable);
  if (!field) return { problem: `No Nodal field "${spec.variable}".` };
  if (field.components < 2 || field.components > 3) {
    return { problem: `Field "${spec.variable}" has ${field.components} components; a gauge needs a 2- or 3-component displacement.` };
  }

  const nodes = selectGaugeNodes(model, spec.coordinates, regionRadius);
  if (nodes.length < 4) {
    return { problem: `Only ${nodes.length} node(s) within the gauge region; at least 4 are needed for the affine fit.` };
  }

  const xs: number[][] = [];
  const us: number[][] = [];
  for (const n of nodes) {
    // Storage order: field values ride the mesh's node order row by row.
    const base = n * field.components;
    if (base + field.components > field.values.length) continue;
    const u = Array.from(field.values.subarray(base, base + field.components));
    if (!u.every(Number.isFinite)) continue;
    xs.push([model.coords[n * 3], model.coords[n * 3 + 1], model.coords[n * 3 + 2]]);
    us.push(u);
  }
  if (us.length < 4) {
    return { problem: `Only ${us.length} node(s) in the gauge region carry a finite displacement; at least 4 are needed.` };
  }

  // One affine fit per displacement component: u_j(x) = a_j·x + b_j.
  const n = us.length;
  const cols = 4;
  const M: number[][] = Array.from({ length: cols }, () => new Array<number>(cols).fill(0));
  for (const x of xs) {
    const r = [x[0], x[1], x[2], 1];
    for (let j = 0; j < cols; j++) for (let k = 0; k < cols; k++) M[j][k] += r[j] * r[k];
  }
  let trace = 0;
  for (let j = 0; j < cols; j++) trace += M[j][j];
  const ridge = trace > 0 ? trace * 1e-12 : 1e-12;
  for (let j = 0; j < cols; j++) M[j][j] += ridge;

  const c = us[0].length;
  const A: number[][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const b = [0, 0, 0];
  for (let j = 0; j < c; j++) {
    const rhs = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const r = [xs[i][0], xs[i][1], xs[i][2], 1];
      for (let k = 0; k < cols; k++) rhs[k] += r[k] * us[i][j];
    }
    const sol = solve4(M, rhs);
    if (!sol) return { problem: "the affine fit is singular for this node layout." };
    A[j] = [sol[0], sol[1], sol[2]];
    b[j] = sol[3];
  }

  const eps = [
    [(A[0][0] + A[0][0]) / 2, (A[0][1] + A[1][0]) / 2, (A[0][2] + A[2][0]) / 2],
    [(A[1][0] + A[0][1]) / 2, (A[1][1] + A[1][1]) / 2, (A[1][2] + A[2][1]) / 2],
    [(A[2][0] + A[0][2]) / 2, (A[2][1] + A[1][2]) / 2, (A[2][2] + A[2][2]) / 2],
  ];
  const { values, vectors } = jacobiEigen(eps);
  const axial = d[0] * (eps[0][0] * d[0] + eps[0][1] * d[1] + eps[0][2] * d[2]) +
    d[1] * (eps[1][0] * d[0] + eps[1][1] * d[1] + eps[1][2] * d[2]) +
    d[2] * (eps[2][0] * d[0] + eps[2][1] * d[1] + eps[2][2] * d[2]);
  const e1dir = vectors[0];
  const cosA = Math.min(1, Math.abs(e1dir[0] * d[0] + e1dir[1] * d[1] + e1dir[2] * d[2]));
  const angleDeg = (Math.acos(cosA) * 180) / Math.PI;

  let ssRes = 0;
  let ssTot = 0;
  const mean = [0, 0, 0];
  for (const u of us) for (let j = 0; j < c; j++) mean[j] += u[j] / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < c; j++) {
      const fit = A[j][0] * xs[i][0] + A[j][1] * xs[i][1] + A[j][2] * xs[i][2] + b[j];
      ssRes += (us[i][j] - fit) * (us[i][j] - fit);
      ssTot += (us[i][j] - mean[j]) * (us[i][j] - mean[j]);
    }
  }
  const fitError = ssTot > 1e-300 ? Math.min(1, ssRes / ssTot) : 0;

  return {
    gauge: {
      axial,
      e1: values[0],
      e2: values[1],
      e3: values[2],
      angleDeg,
      fitError,
      nodeCount: n,
    },
  };
}
