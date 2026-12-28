/**
 * Slave-to-master links of the multi-point constraints, as plain line geometry
 * for the preview overlay (former roadmap item 23). Pure and bundled by the
 * webview. One segment per (slave, master) pair of every linear constraint, in
 * the VTK legacy `[2, a, b]` line layout over a local point table; a node a
 * constraint names that the mesh lacks drops that segment, never the whole row.
 */
import type { ConstraintBlock, LinearConstraint } from "./constraintsParser";
import type { MdpaModel } from "./types";

export interface ConstraintLinks {
  /** Interleaved xyz of the distinct nodes the links touch. */
  points: Float32Array;
  /** Legacy line cells `[2, i, j, 2, i, j, …]` into `points`. */
  lines: Uint32Array;
  /** Constraint id per segment, so a pick or a table can map back. */
  constraintIds: Int32Array;
  segments: number;
  /** Segments dropped because a node is not in the mesh. */
  missing: number;
}

/** Variables present, for a caller that wants to offer a filter. */
export function constraintVariables(blocks?: readonly ConstraintBlock[]): string[] {
  const out = new Set<string>();
  for (const b of blocks ?? []) for (const v of b.variables) out.add(v);
  return [...out];
}

export function buildConstraintLinks(model: MdpaModel, opts: { variable?: string; limit?: number } = {}): ConstraintLinks {
  const index = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) index.set(model.nodeIds[i], i);
  const limit = opts.limit ?? 500_000;
  const local = new Map<number, number>();
  const pts: number[] = [];
  const lines: number[] = [];
  const ids: number[] = [];
  let missing = 0;
  const at = (node: number): number | undefined => {
    const hit = local.get(node);
    if (hit !== undefined) return hit;
    const i = index.get(node);
    if (i === undefined) return undefined;
    const n = pts.length / 3;
    pts.push(model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]);
    local.set(node, n);
    return n;
  };
  outer: for (const b of model.constraints ?? []) {
    if (opts.variable && !b.variables.includes(opts.variable)) continue;
    for (const r of b.rows) {
      if (r.kind !== "linear") continue;
      for (const s of r.slaveIds) {
        for (const m of r.masterIds) {
          if (ids.length >= limit) break outer;
          const a = at(s);
          const c = at(m);
          if (a === undefined || c === undefined) {
            missing++;
            continue;
          }
          lines.push(2, a, c);
          ids.push(r.id);
        }
      }
    }
  }
  return { points: Float32Array.from(pts), lines: Uint32Array.from(lines), constraintIds: Int32Array.from(ids), segments: ids.length, missing };
}

/** The nearest constraint segment to a screen point, and the constraint it belongs to. */
export interface NearestConstraintHit {
  constraintId: number;
  /** Segment index (the position in `constraintIds`). */
  segment: number;
  distancePx: number;
}

/**
 * Nearest link segment to (x, y) in projected pixel coordinates, within
 * `tolPx` (inclusive). `xs`/`ys` are the projected link points; `inside`, when
 * given, drops segments with an endpoint outside the tile/behind the camera.
 * Ties go to the lowest segment index, so the answer is deterministic.
 * Pure screen-space geometry: the caller projects, this module never touches
 * a camera, and the overlay prop stays unpickable for entity selection.
 */
export function nearestConstraintSegment(
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  lines: ArrayLike<number>,
  constraintIds: ArrayLike<number>,
  x: number,
  y: number,
  tolPx: number,
  inside?: ArrayLike<number>
): NearestConstraintHit | undefined {
  let best: NearestConstraintHit | undefined;
  let bestSq = Infinity;
  const tolSq = tolPx * tolPx;
  for (let s = 0; s < constraintIds.length; s++) {
    const a = lines[s * 3 + 1];
    const b = lines[s * 3 + 2];
    if (a === undefined || b === undefined) continue;
    if (inside && ((inside[a] ?? 0) === 0 || (inside[b] ?? 0) === 0)) continue;
    const ax = xs[a];
    const ay = ys[a];
    const bx = xs[b];
    const by = ys[b];
    if (ax === undefined || ay === undefined || bx === undefined || by === undefined) continue;
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    let t = lenSq > 0 ? ((x - ax) * abx + (y - ay) * aby) / lenSq : 0;
    t = Math.min(1, Math.max(0, t));
    const dx = x - (ax + t * abx);
    const dy = y - (ay + t * aby);
    const dSq = dx * dx + dy * dy;
    if (dSq <= tolSq && dSq < bestSq) {
      bestSq = dSq;
      best = { constraintId: constraintIds[s], segment: s, distancePx: Math.sqrt(dSq) };
    }
  }
  return best;
}

/** The legacy line cells of one constraint over the links' shared point table (highlight geometry). */
export function segmentsOfConstraint(links: ConstraintLinks, constraintId: number): Uint32Array | undefined {
  const out: number[] = [];
  for (let s = 0; s < links.constraintIds.length; s++) {
    if (links.constraintIds[s] !== constraintId) continue;
    out.push(2, links.lines[s * 3 + 1], links.lines[s * 3 + 2]);
  }
  return out.length ? Uint32Array.from(out) : undefined;
}

/**
 * One readable line for a linear row, from the node's point of view when
 * `node` is a participant — the format Inspect's node card has always shown.
 * Without a node (the whole-constraint view) the line names the slave side.
 */
export function constraintEquation(variables: string[], row: LinearConstraint): string {
  const terms = row.masterIds.map((id, i) =>
    `${row.weights[i]} × ${variables[i + 1] ?? variables[0]}(${id})`);
  if (row.constant) terms.push(String(row.constant));
  return `${variables[0]}(${row.slaveIds.join(", ")}) = ${terms.join(" + ").replace(/\+ -/g, "− ")}`;
}

export function linearConstraintLine(variables: string, row: LinearConstraint, node?: number, header?: string[]): string {
  if (header && new Set(header).size > 1) return `#${row.id} ${constraintEquation(header, row)}`;
  if (node !== undefined && !row.slaveIds.includes(node)) {
    return `#${row.id} ${variables}: master of ${row.slaveIds.join(", ")} (weight ${+row.weights[row.masterIds.indexOf(node)].toPrecision(4)})`;
  }
  return `#${row.id} ${variables}: slave of ${row.masterIds.map((m, i) => `${m}×${+row.weights[i].toPrecision(4)}`).join(" + ")}${row.constant ? ` + ${row.constant}` : ""}`;
}

/** One constraint read whole: its variables and one line per linear row. */
export interface DescribedConstraint {
  id: number;
  /** The block's variables, de-duplicated and space-joined (the line prefix). */
  variables: string;
  lines: string[];
}

/** The constraint `id` described for Inspect, or undefined when the model has no linear row with it. */
export function describeConstraint(model: MdpaModel, id: number): DescribedConstraint | undefined {
  for (const b of model.constraints ?? []) {
    const rows = b.rows.filter((r): r is LinearConstraint => r.kind === "linear" && r.id === id);
    if (rows.length === 0) continue;
    const variables = [...new Set(b.variables)].join(" ");
    return { id, variables, lines: rows.map((r) => linearConstraintLine(variables, r, undefined, b.variables)) };
  }
  return undefined;
}
