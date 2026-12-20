/**
 * Probing a NODAL field along a polyline: distance-versus-value, for the
 * quantitative question "what does this field do along this line" that Clip and
 * the Field panel answer only visually.
 *
 * Pure module (no vscode / DOM; the sampling itself is meshio++'s barycentric
 * `interpolate`, shared with the spatial mesh comparison through
 * `sampleNodalFieldAt`). A sample is COVERED when it lies inside the mesh and
 * every node of the cell it fell in carries a value; everything else is a gap
 * (`null`), never 0 — a line that leaves the domain, or crosses a region where
 * the field was never written, must show as a break rather than a fabricated
 * flat stretch.
 */

import { FieldData, MdpaModel } from "./types";
import { sampleNodalFieldAt, sampleNodalFieldAtTs } from "./meshCompareHost";
import { componentColumnNames } from "./dataTable";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { fieldUnitLabel } from "./fieldDimensions";

export type Vec3 = [number, number, number];

export const PROBE_MAX_SAMPLES = 100_000;
/** Maximum rows sent to the interactive webview chart (prevents 100k-row IPC stalls). */
export const PROBE_DISPLAY_MAX_ROWS = 4_000;

export interface ProbeParams {
  /** The polyline's vertices (at least two, not all equal). */
  points: Vec3[];
  /** Equidistant samples along it, both ends included (2 … 100 000, default 101). */
  samples?: number;
  variable: string;
}

export interface ProbeRow {
  /** Arclength from the first vertex. */
  distance: number;
  position: Vec3;
  /** One entry per component; `null` = uncovered (a gap). */
  values: (number | null)[];
}

export interface ProbeResult {
  variable: string;
  components: number;
  /** Per-row circle angle in degrees (revolved-circle probes only, roadmap item 30 tail). */
  anglesDegrees?: number[];
  /** Column names, exactly the Data table's (`T`, `VEL_X`, `H_0` …). */
  columns: string[];
  /** Unit text when the source field states its dimensions (former roadmap item 12); absent = unknown. */
  unit?: string;
  /** Total length of the polyline. */
  length: number;
  rows: ProbeRow[];
  covered: number;
  uncovered: number;
  /** Original sample count before interactive display downsampling, when downsampled. */
  totalRows?: number;
  downsampled?: boolean;
}

/** Equidistant points along a polyline, with their arclength; both ends included. */
export function samplePolyline(points: Vec3[], samples: number): { positions: Float64Array; distances: number[]; length: number } {
  if (points.length < 2) throw new Error("A path needs at least two points.");
  for (const p of points) {
    if (!Array.isArray(p) || p.length !== 3 || !p.every((v) => Number.isFinite(v))) throw new Error("Every path point must be three finite numbers.");
  }
  if (!Number.isInteger(samples) || samples < 2 || samples > PROBE_MAX_SAMPLES) {
    throw new Error(`samples must be an integer from 2 to ${PROBE_MAX_SAMPLES}.`);
  }
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]));
  }
  const length = cum[cum.length - 1];
  if (!(length > 0)) throw new Error("The path has zero length.");
  const positions = new Float64Array(samples * 3);
  const distances: number[] = [];
  let seg = 0;
  for (let i = 0; i < samples; i++) {
    const s = (i / (samples - 1)) * length;
    while (seg < points.length - 2 && s > cum[seg + 1]) seg++;
    const span = cum[seg + 1] - cum[seg];
    const u = span > 0 ? (s - cum[seg]) / span : 0;
    for (let k = 0; k < 3; k++) positions[i * 3 + k] = points[seg][k] + u * (points[seg + 1][k] - points[seg][k]);
    distances.push(s);
  }
  return { positions, distances, length };
}

function findNodalField(model: MdpaModel, variable: string): FieldData {
  const field: FieldData | undefined = model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
  if (!field) {
    const elsewhere = model.fields.find((f) => f.variable === variable);
    throw new Error(
      elsewhere
        ? `"${variable}" is a ${elsewhere.kind} field; a probe samples a NODAL field — move it to the nodes with Average field first.`
        : `No nodal field named "${variable}".`
    );
  }
  return field;
}

type NodalSampler = (
  model: MdpaModel,
  field: FieldData,
  points: Float64Array
) => Promise<{ values: Float64Array; covered: Uint8Array }>;

async function probeAlongPathWith(model: MdpaModel, params: ProbeParams, sampler: NodalSampler): Promise<ProbeResult> {
  const field = findNodalField(model, params.variable);
  const { positions, distances, length } = samplePolyline(params.points, params.samples ?? 101);
  const { values, covered } = await sampler(model, field, positions);
  const c = Math.max(1, field.components);
  const rows: ProbeRow[] = [];
  let ok = 0;
  for (let i = 0; i < distances.length; i++) {
    const v: (number | null)[] = [];
    for (let k = 0; k < c; k++) v.push(covered[i] ? values[i * c + k] : null);
    if (covered[i]) ok++;
    rows.push({ distance: distances[i], position: [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]], values: v });
  }
  return {
    variable: field.variable,
    components: field.components,
    columns: componentColumnNames(field.variable, field.components),
    ...(fieldUnitLabel(field) ? { unit: fieldUnitLabel(field) } : {}),
    length,
    rows,
    covered: ok,
    uncovered: rows.length - ok,
  };
}

export async function probeAlongPathTs(model: MdpaModel, params: ProbeParams): Promise<ProbeResult> {
  return probeAlongPathWith(model, params, sampleNodalFieldAtTs);
}

export async function probeAlongPath(model: MdpaModel, params: ProbeParams): Promise<ProbeResult> {
  return probeAlongPathWith(model, params, sampleNodalFieldAt);
}

/** The probe as CSV: distance, x, y, z, then one column per component; a gap is an empty cell. */
export function probeToCsv(r: ProbeResult): string {
  const angle = r.anglesDegrees ? ["angle_deg"] : [];
  const lines = [[...angle, "distance", "x", "y", "z", ...r.columns.map((n) => (r.unit ? `${n} [${r.unit}]` : n))].join(",")];
  r.rows.forEach((row, i) => {
    lines.push([...(r.anglesDegrees ? [r.anglesDegrees[i]] : []), row.distance, ...row.position, ...row.values.map((v) => (v === null ? "" : v))].join(","));
  });
  return lines.join("\n") + "\n";
}

/**
 * A circle around an axis, for polar plots (roadmap item 30 tail): the
 * helper the polar family was missing, so theta around a revolved probe
 * circle comes from one named spec instead of a hand-authored polyline.
 */
export interface RevolvedCircle {
  center: Vec3;
  /** Circle axis direction (any non-zero vector; normalised here). */
  axis: Vec3;
  radius: number;
  /** Angle of the first sample about the axis, degrees (default 0). */
  startAngleDegrees?: number;
}

export interface RevolvedCircleParams {
  circle: RevolvedCircle;
  /** Positions around the circle, seam excluded (3 … 100 000, default 360). */
  samples?: number;
  variable: string;
}

const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Equidistant positions on the circle. The in-plane basis is deterministic:
 * `u` is the axis crossed with the coordinate axis least aligned with it,
 * `v = axis × u`, so increasing angle follows the right-hand rule about
 * the axis. The seam (start + 360°) is not repeated as a sample.
 */
export function revolvedCirclePositions(
  circle: RevolvedCircle,
  samples: number
): { positions: Float64Array; anglesDegrees: number[]; length: number } {
  const { center, axis, radius } = circle;
  for (const [name, v] of [["center", center], ["axis", axis]] as const) {
    if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => Number.isFinite(x))) throw new Error(`Circle ${name} must be three finite numbers.`);
  }
  if (!Number.isFinite(radius) || radius <= 0) throw new Error("Circle radius must be a positive finite number.");
  if (!Number.isInteger(samples) || samples < 3 || samples > PROBE_MAX_SAMPLES) {
    throw new Error(`samples must be an integer from 3 to ${PROBE_MAX_SAMPLES}.`);
  }
  const start = circle.startAngleDegrees ?? 0;
  if (!Number.isFinite(start)) throw new Error("Circle startAngleDegrees must be finite.");
  const axisLen = Math.hypot(axis[0], axis[1], axis[2]);
  if (!(axisLen > 0)) throw new Error("Circle axis must not be the zero vector.");
  const a: Vec3 = [axis[0] / axisLen, axis[1] / axisLen, axis[2] / axisLen];
  let eIdx = 0;
  for (let k = 1; k < 3; k++) if (Math.abs(a[k]) < Math.abs(a[eIdx])) eIdx = k;
  const e: Vec3 = eIdx === 0 ? [1, 0, 0] : eIdx === 1 ? [0, 1, 0] : [0, 0, 1];
  const cr = cross3(a, e);
  const crLen = Math.hypot(cr[0], cr[1], cr[2]);
  const u: Vec3 = [cr[0] / crLen, cr[1] / crLen, cr[2] / crLen];
  const v = cross3(a, u);
  const positions = new Float64Array(samples * 3);
  const anglesDegrees: number[] = [];
  for (let i = 0; i < samples; i++) {
    const deg = start + (i * 360) / samples;
    const rad = (deg * Math.PI) / 180;
    const c = Math.cos(rad), s = Math.sin(rad);
    for (let k = 0; k < 3; k++) positions[i * 3 + k] = center[k] + radius * (c * u[k] + s * v[k]);
    anglesDegrees.push(deg);
  }
  return { positions, anglesDegrees, length: 2 * Math.PI * radius };
}

/** A nodal field around a revolved circle: rows carry theta (deg) and arclength. */
async function probeAroundAxisWith(model: MdpaModel, params: RevolvedCircleParams, sampler: NodalSampler): Promise<ProbeResult> {
  const field = findNodalField(model, params.variable);
  const samples = params.samples ?? 360;
  const { positions, anglesDegrees, length } = revolvedCirclePositions(params.circle, samples);
  const { values, covered } = await sampler(model, field, positions);
  const c = Math.max(1, field.components);
  const rows: ProbeRow[] = [];
  let ok = 0;
  for (let i = 0; i < samples; i++) {
    const v: (number | null)[] = [];
    for (let k = 0; k < c; k++) v.push(covered[i] ? values[i * c + k] : null);
    if (covered[i]) ok++;
    rows.push({ distance: (i / samples) * length, position: [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]], values: v });
  }
  return {
    variable: field.variable,
    components: field.components,
    anglesDegrees,
    columns: componentColumnNames(field.variable, field.components),
    ...(fieldUnitLabel(field) ? { unit: fieldUnitLabel(field) } : {}),
    length,
    rows,
    covered: ok,
    uncovered: rows.length - ok,
  };
}

export async function probeAroundAxisTs(model: MdpaModel, params: RevolvedCircleParams): Promise<ProbeResult> {
  return probeAroundAxisWith(model, params, sampleNodalFieldAtTs);
}

export async function probeAroundAxis(model: MdpaModel, params: RevolvedCircleParams): Promise<ProbeResult> {
  return probeAroundAxisWith(model, params, sampleNodalFieldAt);
}

function rowScalar(row: ProbeRow): number | undefined {
  const v0 = row.values[0];
  if (row.values.length <= 1) return v0 !== null && Number.isFinite(v0) ? v0 : undefined;
  let sum = 0;
  for (const v of row.values) {
    if (v === null || !Number.isFinite(v)) return undefined;
    sum += v * v;
  }
  return Math.sqrt(sum);
}

/**
 * Min/max/gap-preserving bucket downsampling for interactive probe delivery
 * (roadmap item 2): bounds `rows.length <= maxRows` so a 100,000-sample probe
 * never stalls the extension host or webview IPC, while preserving endpoints,
 * peaks, troughs, and gap transitions.
 */
export function downsampleProbeResult(probe: ProbeResult, maxRows = PROBE_DISPLAY_MAX_ROWS): ProbeResult {
  const n = probe.rows.length;
  if (n <= maxRows || maxRows < 4) return probe;

  const keep = new Set<number>([0, n - 1]);
  const innerBuckets = Math.max(1, Math.floor((maxRows - 2) / 3));
  const step = (n - 2) / innerBuckets;

  for (let b = 0; b < innerBuckets; b++) {
    const start = 1 + Math.floor(b * step);
    const end = Math.min(n - 1, 1 + Math.floor((b + 1) * step));
    if (start >= end) continue;
    let minIdx = -1, maxIdx = -1, gapIdx = -1;
    let minVal = Infinity, maxVal = -Infinity;
    for (let i = start; i < end; i++) {
      const s = rowScalar(probe.rows[i]);
      if (s === undefined) {
        if (gapIdx < 0) gapIdx = i;
        continue;
      }
      if (s < minVal) { minVal = s; minIdx = i; }
      if (s > maxVal) { maxVal = s; maxIdx = i; }
    }
    if (minIdx >= 0) keep.add(minIdx);
    if (maxIdx >= 0) keep.add(maxIdx);
    if (gapIdx >= 0) keep.add(gapIdx);
  }

  const indices = Array.from(keep).sort((a, b) => a - b);
  return {
    ...probe,
    rows: indices.map((i) => probe.rows[i]),
    totalRows: n,
    downsampled: true,
  };
}

/**
 * Probes an integration-point field along a polyline by taking the nearest
 * Gauss point within the model bounds for each sample (no cross-element
 * averaging). Reports `reduction: "nearestGaussPoint"`.
 */
export function probeIntegrationPointsAlongPath(
  model: MdpaModel,
  params: ProbeParams
): ProbeResult & { reduction: "nearestGaussPoint" } {
  return integrationProbe(model, params, true);
}

export function probeIntegrationPointsAlongPathTs(model: MdpaModel, params: ProbeParams) {
  return integrationProbe(model, params, false);
}

function integrationProbe(model: MdpaModel, params: ProbeParams, accelerate: boolean): ProbeResult & { reduction: "nearestGaussPoint" } {
  const gp = model.integrationFields?.find((f) => f.variable === params.variable);
  if (!gp) {
    throw new Error(`No integration-point field named "${params.variable}".`);
  }
  if (!gp.coords || gp.coords.length === 0) {
    throw new Error(`Integration-point field "${params.variable}" has no world coordinates.`);
  }
  const { positions, distances, length } = samplePolyline(params.points, params.samples ?? 101);
  const coords = gp.coords;
  const nGp = Math.floor(coords.length / 3);
  // Amortize building the index over enough queries.
  const nearest = accelerate && distances.length >= 100 && nGp >= 1024 ? loadMdpaWasm()?.nearestGauss : undefined;
  const indices = nearest ? wasmOrFallback(() => nearest(coords, positions), () => undefined) : undefined;
  const c = Math.max(1, gp.components);
  const b = model.bounds;
  const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  const tol = Math.max(diag * 1e-5, 1e-9);
  const rows: ProbeRow[] = [];
  let ok = 0;

  for (let i = 0; i < distances.length; i++) {
    const px = positions[i * 3];
    const py = positions[i * 3 + 1];
    const pz = positions[i * 3 + 2];
    const inBounds =
      px >= b.min[0] - tol && px <= b.max[0] + tol &&
      py >= b.min[1] - tol && py <= b.max[1] + tol &&
      pz >= b.min[2] - tol && pz <= b.max[2] + tol;
    if (!inBounds) {
      rows.push({
        distance: distances[i],
        position: [px, py, pz],
        values: new Array(c).fill(null),
      });
      continue;
    }
    let bestIdx = indices?.[i] ?? -1;
    let bestDist2 = Infinity;
    if (!indices) for (let g = 0; g < nGp; g++) {
      const dx = gp.coords[g * 3] - px;
      const dy = gp.coords[g * 3 + 1] - py;
      const dz = gp.coords[g * 3 + 2] - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestDist2) {
        bestDist2 = d2;
        bestIdx = g;
      }
    }
    if (bestIdx < 0) {
      rows.push({
        distance: distances[i],
        position: [px, py, pz],
        values: new Array(c).fill(null),
      });
      continue;
    }
    const vals: (number | null)[] = [];
    for (let k = 0; k < c; k++) {
      const v = gp.values[bestIdx * c + k];
      vals.push(Number.isFinite(v) ? v : null);
    }
    ok++;
    rows.push({ distance: distances[i], position: [px, py, pz], values: vals });
  }

  return {
    variable: gp.variable,
    components: gp.components,
    columns: componentColumnNames(gp.variable, gp.components),
    length,
    rows,
    covered: ok,
    uncovered: rows.length - ok,
    reduction: "nearestGaussPoint",
  };
}
