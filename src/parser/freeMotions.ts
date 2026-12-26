/**
 * The rigid motions the supports of a mesh still allow (roadmap item 150).
 *
 * Pure. Each connected body has six rigid motions, u(x) = t + w × (x − c).
 * A node held along a direction e allows only motions with e·u(x) = 0, so the
 * free motions are the null space of those rows. This says what the supports
 * allow; nothing is solved, and a mechanism inside a body (a hinge) is not seen.
 */

import { MdpaModel, SubModelPart, FieldData } from "./types";
import type { CaseState, ProblemtypeDeclaration } from "../problemtype/types";
import { findSubModelPart } from "./subModelPartExtract";

export const FREE_MOTION_VARIABLE = "FREE_MOTION";
export const FREE_MOTION_MAX_NODES = 200_000;

export interface Support {
  /** SubModelPart whose nodes (with its sub-parts') are held. */
  part: string;
  /** Held directions; all three when absent. */
  directions?: ("x" | "y" | "z")[];
}

export interface FreeMotion {
  kind: "slide" | "turn" | "screw";
  /** Slide direction, or the turning axis. */
  direction: [number, number, number];
  /** A point on the turning axis; absent for a slide. */
  point?: [number, number, number];
  description: string;
}

export interface Body {
  nodes: number;
  motions: FreeMotion[];
}

export interface FreeMotionsResult {
  bodies: Body[];
  /** Supports naming no SubModelPart, or an empty one: their restraint is not counted. */
  unread: string[];
  /** One nodal displacement field per free motion, scaled for the mode animation. */
  fields: FieldData[];
}

type Vec6 = number[];
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => Array.from(a).reduce((s, v, i) => s + v * b[i], 0);

/** Appends what is left of `v` after removing `basis`, when that is not noise. */
function extend(basis: Vec6[], v: Vec6, tolerance: number): boolean {
  const r = v.slice();
  for (let pass = 0; pass < 2; pass++) {
    for (const b of basis) {
      const k = dot(r, b);
      for (let i = 0; i < 6; i++) r[i] -= k * b[i];
    }
  }
  const norm = Math.sqrt(dot(r, r));
  if (!(norm > tolerance)) return false;
  basis.push(r.map((x) => x / norm));
  return true;
}

function partNodes(part: SubModelPart, out: Set<number>): void {
  for (const id of part.nodeIds) out.add(id);
  for (const child of part.children) partNodes(child, out);
}

const AXES = ["x", "y", "z"] as const;

function describe(kind: FreeMotion["kind"], d: number[], point?: number[]): string {
  const at = AXES.findIndex((_, i) => Math.abs(Math.abs(d[i]) - 1) < 1e-6);
  const along = at >= 0 ? AXES[at] : `(${d.map((v) => Number(v.toPrecision(3))).join(", ")})`;
  const through = point ? ` through (${point.map((v) => Number(v.toPrecision(4)) || 0).join(", ")})` : "";
  return kind === "slide" ? `slides along ${along}` : `${kind === "turn" ? "turns" : "turns and slides"} about ${along}${through}`;
}

export function freeMotions(model: MdpaModel, supports: Support[]): FreeMotionsResult {
  const n = model.nodeCount;
  if (n > FREE_MOTION_MAX_NODES) throw new Error(`Free motions are not checked above ${FREE_MOTION_MAX_NODES} nodes (this mesh has ${n}).`);
  const index = new Map<number, number>();
  for (let i = 0; i < n; i++) index.set(model.nodeIds[i], i);

  // Bodies: nodes joined by an element (by any cell when the mesh has no elements).
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const elements = model.blocks.filter((b) => b.kind === "Elements" && b.count > 0);
  const used = new Uint8Array(n);
  for (const b of elements.length ? elements : model.blocks) {
    for (let c = 0; c < b.count; c++) {
      let first = -1;
      for (let k = 0; k < b.stride; k++) {
        const i = index.get(b.connectivity[c * b.stride + k]);
        if (i === undefined) continue;
        used[i] = 1;
        if (first < 0) first = find(i);
        else parent[find(i)] = first;
      }
    }
  }

  const unread: string[] = [];
  const held = new Map<number, Set<number>>();
  for (const s of supports) {
    const part = findSubModelPart(model, s.part);
    const ids = new Set<number>();
    if (part) partNodes(part, ids);
    if (ids.size === 0) {
      unread.push(s.part);
      continue;
    }
    for (const id of ids) {
      const i = index.get(id);
      if (i === undefined) continue;
      let dirs = held.get(i);
      if (!dirs) held.set(i, (dirs = new Set()));
      for (const d of s.directions ?? AXES) dirs.add(AXES.indexOf(d));
    }
  }

  const members = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    const root = find(i);
    const list = members.get(root);
    if (list) list.push(i);
    else members.set(root, [i]);
  }

  const bodies: Body[] = [];
  const fields: FieldData[] = [];
  const xyz = (i: number) => [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]];
  for (const nodes of members.values()) {
    const centre = [0, 0, 0];
    for (const i of nodes) xyz(i).forEach((v, k) => (centre[k] += v / nodes.length));
    let size = 0;
    for (const i of nodes) size = Math.max(size, Math.hypot(...xyz(i).map((v, k) => v - centre[k])));
    size ||= 1;

    // Unknowns (t, w·size), so slides and turns weigh the same.
    const rows: Vec6[] = [];
    for (const i of nodes) {
      const dirs = held.get(i);
      if (!dirs || rows.length === 6) continue;
      const r = xyz(i).map((v, k) => (v - centre[k]) / size);
      for (const d of dirs) {
        const e = [0, 0, 0];
        e[d] = 1;
        // e · (w × r) = w · (r × e)
        const m = [r[1] * e[2] - r[2] * e[1], r[2] * e[0] - r[0] * e[2], r[0] * e[1] - r[1] * e[0]];
        extend(rows, [...e, ...m], 1e-7);
      }
    }

    // The free space is what the rows leave. Slides first, then turns about axes through the centre.
    const all = rows.slice();
    const free: Vec6[] = [];
    const freeSpace: Vec6[] = [];
    for (let k = 0; k < 6; k++) {
      const unit = [0, 0, 0, 0, 0, 0];
      unit[k] = 1;
      if (extend(all, unit, 1e-7)) freeSpace.push(all[all.length - 1]);
    }
    for (let k = 0; k < 6; k++) {
      const unit = [0, 0, 0, 0, 0, 0];
      unit[k] = 1;
      const projected = [0, 0, 0, 0, 0, 0];
      for (const f of freeSpace) for (let i = 0; i < 6; i++) projected[i] += f[k] * f[i];
      // Take a coordinate motion whole when it is free; mixtures come after.
      if (Math.abs(dot(projected, unit) - 1) < 1e-9) extend(free, unit, 1e-7);
    }
    for (const f of freeSpace) {
      if (free.length === freeSpace.length) break;
      extend(free, f, 1e-7);
    }

    const motions: FreeMotion[] = [];
    for (const q of free) {
      const t = q.slice(0, 3);
      const w = q.slice(3).map((v) => v / size);
      const turn = Math.hypot(...w);
      let motion: FreeMotion;
      if (turn * size < 1e-7) {
        const length = Math.hypot(...t);
        const direction = t.map((v) => v / length) as [number, number, number];
        motion = { kind: "slide", direction, description: describe("slide", direction) };
      } else {
        const direction = w.map((v) => v / turn) as [number, number, number];
        const cross = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]];
        const point = centre.map((c, k) => c + cross[k] / (turn * turn)) as [number, number, number];
        const kind = Math.abs(dot(t, direction)) > 1e-7 ? "screw" : "turn";
        motion = { kind, direction, point, description: describe(kind, direction, point) };
      }
      motions.push(motion);

      // Largest displacement a tenth of the body's size.
      const values = new Float64Array(n * 3);
      let largest = 0;
      for (const i of nodes) {
        const r = xyz(i).map((v, k) => v - centre[k]);
        const u = [t[0] + w[1] * r[2] - w[2] * r[1], t[1] + w[2] * r[0] - w[0] * r[2], t[2] + w[0] * r[1] - w[1] * r[0]];
        values.set(u, i * 3);
        largest = Math.max(largest, Math.hypot(...u));
      }
      if (largest > 0) for (let i = 0; i < values.length; i++) values[i] *= (0.1 * size) / largest;
      fields.push({
        kind: "Nodal",
        variable: `${FREE_MOTION_VARIABLE}_${fields.length + 1}`,
        components: 3,
        ids: Int32Array.from(model.nodeIds),
        values,
      });
    }
    bodies.push({ nodes: nodes.length, motions });
  }
  return { bodies, unread, fields };
}

/**
 * The supports a case puts on the displacement: each enabled displacement
 * constraint, holding the components that have a value (`null` leaves one free).
 */
export function caseSupports(decl: ProblemtypeDeclaration, state: CaseState): Support[] {
  const out: Support[] = [];
  for (const a of state.assignments) {
    const condition = decl.conditions.find((c) => c.id === a.conditionId);
    if (a.enabled === false || condition?.category !== "constraints") continue;
    if ((condition.processTemplate?.Parameters as { variable_name?: unknown } | undefined)?.variable_name !== "DISPLACEMENT") continue;
    const values: Record<string, unknown> = { ...Object.fromEntries(condition.fields.map((f) => [f.id, f.default])), ...a.values };
    if (values.constrained === false) continue;
    const value = Array.isArray(values.value) ? values.value : [0, 0, 0];
    const directions = AXES.filter((_, i) => value[i] !== null);
    if (directions.length > 0) out.push({ part: a.smpPath, directions: [...directions] });
  }
  return out;
}
