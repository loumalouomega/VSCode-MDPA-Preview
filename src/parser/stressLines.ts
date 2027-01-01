/**
 * Lines along the principal stress (roadmap item 153).
 *
 * A principal direction has no front or back, so averaging or integrating the
 * eigenvectors of neighbouring nodes can cancel them. The stress TENSOR is
 * interpolated instead, its principal directions are taken at each point, and
 * the sign that continues the line is kept. Where the followed principal value
 * equals its neighbour the direction is undefined and the line ends there with
 * that reason, as it does when the stress becomes negligible or the line closes
 * on itself.
 *
 * Tension lines follow the largest principal value where it is positive,
 * compression lines the smallest where it is negative. On triangles and quads
 * the directions are those in the plane of the cell: the stress normal to a
 * plate or a plane-strain section never becomes a line. Every seed is followed
 * both ways, so a family gives up to two lines per seed.
 *
 * Pure module: no vscode / DOM / vtk.js / wasm imports.
 */

import { buildCellLocator, cross, dot, sub, type LocateHit, type Vec3 } from "./cellLocator";
import { averageFieldTs } from "./fieldCalc";
import {
  initialStreamlineResult,
  prepareTraceLimits,
  runStreamlineLoop,
  STREAM_TERMINATION,
  type StreamlineOptions,
  type StreamlineParams,
  type StreamlineResult,
  type StreamTermination,
} from "./streamlines";
import { defaultTensorLayout, isSymmetricTensorField, principalDirections, tensorFromTuple } from "./tensorInvariants";
import type { FieldData, MdpaModel } from "./types";

/** Two principal stresses closer than this share of the larger one have no direction of their own. */
export const EQUAL_PRINCIPALS = 0.01;
/** A stress below this share of the largest in the mesh does not guide a line. */
export const SMALL_STRESS = 0.01;
/** The step is halved until the direction turns less than this (60 degrees) within it. */
const MAX_TURN = 0.5;
const MAX_HALVINGS = 6;

/** Tensor fields stress lines can follow, nodes first (the UI's picker). Strains are left out: their shear is stored doubled. */
export function stressFieldNames(model: MdpaModel): string[] {
  const usable = model.fields.filter((f) => f.kind !== "Conditional" && isSymmetricTensorField(f) && !/strain/i.test(f.variable) && defaultTensorLayout(f.components) !== undefined);
  return [...new Set([...usable.filter((f) => f.kind === "Nodal"), ...usable].map((f) => f.variable))];
}

/** The nodal tensor of `variable`; an Elemental one is averaged to the nodes. */
function requireStressField(model: MdpaModel, variable: string): { field: FieldData; averaged: boolean } {
  const usable = stressFieldNames(model);
  const candidates = model.fields.filter((f) => f.variable === variable && f.kind !== "Conditional");
  if (!usable.includes(variable)) {
    const why = candidates.length === 0 ? `No field "${variable}" on the nodes or elements.` : `"${variable}" is not a stress tensor.`;
    throw new Error(why + (usable.length ? ` Tensor fields: ${usable.join(", ")}.` : " The mesh has no tensor field; ask the solver for one, for example CAUCHY_STRESS_TENSOR."));
  }
  const nodal = candidates.find((f) => f.kind === "Nodal");
  if (nodal) return { field: nodal, averaged: false };
  const moved = averageFieldTs(model, { variable, direction: "elementalToNodal" }).model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
  if (!moved) throw new Error(`"${variable}" has no value on an element of this mesh.`);
  return { field: moved, averaged: true };
}

type Principal = { value: number; vector: Vec3; gap: number; scale: number };

/** Largest and smallest principal stress, in the plane of a triangle or in space. */
function principals(t: number[], hit: LocateHit): { max: Principal; min: Principal } {
  if (hit.simplex.ids.length === 4) {
    const { values, vectors } = principalDirections(t);
    const scale = Math.max(Math.abs(values[0]), Math.abs(values[2]));
    return {
      max: { value: values[0], vector: vectors[0], gap: values[0] - values[1], scale },
      min: { value: values[2], vector: vectors[2], gap: values[1] - values[2], scale },
    };
  }
  const p = hit.simplex.p;
  const u = sub([p[3], p[4], p[5]], [p[0], p[1], p[2]]);
  const n = cross(u, sub([p[6], p[7], p[8]], [p[0], p[1], p[2]]));
  const w = cross(n, u);
  const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const [e, f] = [unit(u), unit(w)];
  const times = (a: Vec3, b: Vec3): number => a.reduce((sum, x, i) => sum + x * (t[i * 3] * b[0] + t[i * 3 + 1] * b[1] + t[i * 3 + 2] * b[2]), 0);
  const [a, b, c] = [times(e, e), times(f, f), times(e, f)];
  const mean = (a + b) / 2;
  const radius = Math.hypot((a - b) / 2, c);
  const angle = 0.5 * Math.atan2(2 * c, a - b);
  const along = (x: number, y: number): Vec3 => [x * e[0] + y * f[0], x * e[1] + y * f[1], x * e[2] + y * f[2]];
  const scale = Math.abs(mean) + radius;
  return {
    max: { value: mean + radius, vector: along(Math.cos(angle), Math.sin(angle)), gap: 2 * radius, scale },
    min: { value: mean - radius, vector: along(-Math.sin(angle), Math.cos(angle)), gap: 2 * radius, scale },
  };
}

/** Traces the principal stress lines of `params.variable`; `params.stress` picks the family. */
export async function traceStressLines(model: MdpaModel, params: StreamlineParams, opts: StreamlineOptions = {}): Promise<StreamlineResult> {
  const family = params.stress ?? "both";
  const { field, averaged } = requireStressField(model, params.variable);
  const { minSpeed: _speed, ...limits } = prepareTraceLimits(model, params);
  const locator = buildCellLocator(model);
  if (!locator) throw new Error("The mesh has no cell with an interior (triangle, quad or volume cell) to interpolate in.");

  const layout = defaultTensorLayout(field.components)!;
  const c = field.components;
  const rows = new Map<number, number[]>();
  let largest = 0;
  for (let r = 0; r < field.ids.length; r++) {
    const t = tensorFromTuple(field.values.subarray(r * c, (r + 1) * c), layout);
    if (!t) continue;
    rows.set(field.ids[r], t);
    const { values } = principalDirections(t);
    largest = Math.max(largest, Math.abs(values[0]), Math.abs(values[2]));
  }
  const small = SMALL_STRESS * largest;
  const result = initialStreamlineResult(params, { field, ...limits, speedTolerance: small, direction: "both" });
  const counts = { tension: 0, compression: 0 };
  result.stress = { family, averaged, ...counts, skipped: 0 };

  let cellSize = 0;
  /** The followed principal stress at `p`, or why there is none. */
  const at = (p: Vec3, sign: 1 | -1): Principal | StreamTermination => {
    const hit = locator.locate(p);
    if (!hit) return STREAM_TERMINATION.leftDomain;
    cellSize = locator.sizeOf(hit.simplex);
    const t = new Array<number>(9).fill(0);
    for (let k = 0; k < hit.weights.length; k++) {
      const row = rows.get(hit.simplex.ids[k]);
      if (!row) return STREAM_TERMINATION.missingData;
      for (let i = 0; i < 9; i++) t[i] += hit.weights[k] * row[i];
    }
    const both = principals(t, hit);
    const found = sign > 0 ? both.max : both.min;
    if (!(sign * found.value > small)) return STREAM_TERMINATION.smallStress;
    if (!(found.gap > EQUAL_PRINCIPALS * found.scale)) return STREAM_TERMINATION.equalPrincipals;
    return found;
  };
  const step = (p: Vec3, d: Vec3, h: number): Vec3 => [p[0] + h * d[0], p[1] + h * d[1], p[2] + h * d[2]];

  // Seeds spread over the mesh often lie on a line already drawn. Boxes half a
  // seed spacing wide remember where each family has been, so it is drawn once.
  const spread = params.seeds.kind === "mesh";
  let spacing = Infinity;
  if (spread) {
    const near = limits.seeds.map((s, i) => Math.min(...limits.seeds.map((q, j) => (i === j ? Infinity : Math.hypot(...sub(s, q)))))).sort((a, b) => a - b);
    spacing = near[near.length >> 1] / 2;
  }
  const visited = new Set<string>();
  const boxOf = (x: number, y: number, z: number, sign: number): string => `${sign} ${Math.floor(x / spacing)} ${Math.floor(y / spacing)} ${Math.floor(z / spacing)}`;
  const drawn = (points: number[], sign: number): void => {
    if (!spread) return;
    for (let i = 0; i < points.length; i += 3) visited.add(boxOf(points[i], points[i + 1], points[i + 2], sign));
  };
  let skipped = 0;

  /** One line from the seed. `sense` is the way along the axis; `sign` the family. Returns whether it closed. */
  const follow = (seedIndex: number, seed: Vec3, start: Principal, sense: 1 | -1, sign: 1 | -1): boolean => {
    const points = [...seed];
    const values = [start.value];
    const first = start.vector.map((x) => sense * x) as Vec3;
    const axes = [...first];
    const arc = [0];
    let p = seed;
    let heading = first;
    let length = 0;
    let end: StreamTermination = STREAM_TERMINATION.maxSteps;
    for (let steps = 0; steps < limits.maxSteps; steps++) {
      if (length >= limits.maxLength * (1 - 1e-12)) { end = STREAM_TERMINATION.maxLength; break; }
      at(p, sign); // refreshes cellSize
      let next: { p: Vec3; found: Principal; heading: Vec3; h: number } | undefined;
      let h = Math.min(limits.stepFraction * cellSize, limits.maxLength - length);
      for (let attempt = 0; attempt <= MAX_HALVINGS && !next; attempt++, h /= 2) {
        // The direction at a point, turned to continue the line; or why it cannot.
        const direction = (q: Vec3): { found: Principal; d: Vec3 } | StreamTermination => {
          const found = at(q, sign);
          if (typeof found === "number") return found;
          const cos = dot(found.vector, heading);
          if (Math.abs(cos) < MAX_TURN) return STREAM_TERMINATION.equalPrincipals;
          return { found, d: cos < 0 ? [-found.vector[0], -found.vector[1], -found.vector[2]] : found.vector };
        };
        const k2 = direction(step(p, heading, h / 2));
        if (typeof k2 === "number") { end = k2; continue; }
        const k3 = direction(step(p, k2.d, h / 2));
        if (typeof k3 === "number") { end = k3; continue; }
        const k4 = direction(step(p, k3.d, h));
        if (typeof k4 === "number") { end = k4; continue; }
        const q = [0, 1, 2].map((i) => p[i] + (h / 6) * (heading[i] + 2 * k2.d[i] + 2 * k3.d[i] + k4.d[i])) as Vec3;
        const last = direction(q);
        if (typeof last === "number") { end = last; continue; }
        next = { p: q, found: last.found, heading: last.d, h };
      }
      if (!next) break;
      length += next.h;
      p = next.p;
      heading = next.heading;
      points.push(...p);
      values.push(next.found.value);
      axes.push(...heading);
      arc.push(length);
      end = STREAM_TERMINATION.maxSteps;
      if (length > 4 * next.h && Math.hypot(...sub(p, seed)) < next.h && dot(heading, first) > 0.9) {
        points.push(...seed);
        values.push(start.value);
        axes.push(...first);
        arc.push(length + Math.hypot(...sub(p, seed)));
        end = STREAM_TERMINATION.closed;
        break;
      }
    }
    if (values.length < 2) {
      result.rejected.push({ seedIndex, direction: sense, point: seed, termination: end });
      return false;
    }
    result.lines.push({
      seedIndex, direction: sense, termination: end,
      points: Float64Array.from(points), speed: Float64Array.from(values), velocity: Float64Array.from(axes), arclength: Float64Array.from(arc),
    });
    result.terminationCounts[end] = (result.terminationCounts[end] ?? 0) + 1;
    counts[sign > 0 ? "tension" : "compression"]++;
    drawn(points, sign);
    return end === STREAM_TERMINATION.closed;
  };

  const signs = family === "both" ? [1, -1] as const : family === "tension" ? [1] as const : [-1] as const;
  await runStreamlineLoop(result, { direction: "forward" }, (seedIndex, seed) => {
    const starts = signs.map((sign) => ({ sign, found: at(seed, sign) }));
    const usable = starts.filter((s): s is { sign: 1 | -1; found: Principal } => typeof s.found !== "number");
    if (usable.length === 0) {
      // Of two families the one that nearly had a line says why.
      const reasons = starts.map((s) => s.found as StreamTermination);
      const equal = reasons.find((r) => r === STREAM_TERMINATION.equalPrincipals);
      const why = equal ?? reasons[0];
      result.rejected.push({ seedIndex, direction: 1, point: seed, termination: why === STREAM_TERMINATION.leftDomain ? STREAM_TERMINATION.seedOutside : why });
      return;
    }
    const fresh = usable.filter(({ sign }) => !visited.has(boxOf(...seed, sign)));
    if (fresh.length === 0) skipped++;
    for (const { sign, found } of fresh) if (!follow(seedIndex, seed, found, 1, sign)) follow(seedIndex, seed, found, -1, sign);
  }, opts);
  Object.assign(result.stress, counts, { skipped });
  return result;
}
