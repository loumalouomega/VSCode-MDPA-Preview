/**
 * Which cells a selective refine should split.
 *
 * Pure (no `vscode`/DOM/vtk/fs). Resolves a `RefineSelector` into per-kind sets
 * of entity ids, which is the shape `refineMesh.ts` already uses everywhere
 * (`childrenOf`, `renumberMesh`'s `entityMaps`, `cropMesh`'s keep sets) —
 * Elements, Conditions and Geometries have separate id spaces, so an id alone
 * is never an answer.
 *
 * ## The selector walks BLOCKS, not the field
 *
 * `ERROR_MARKED` is declared `Elemental` while its ids span all three id spaces
 * (`errorEstimate.ts` writes one row per cell of every block), so `Element 7`
 * and `Condition 7` are indistinguishable inside that array. Resolving by
 * walking the field would therefore pick cells at random between the two.
 * Walking blocks of the requested kind instead, and looking each
 * `entityIds[c]` up in the field's map, means an ambiguous id at worst yields a
 * stale VALUE for the right cell — never the wrong cell. The count of field ids
 * that match no cell of that kind is reported rather than swallowed, since on
 * today's `ERROR_MARKED` it is the visible edge of that malformedness.
 *
 * Selecting natively rather than widening `thresholdCells.ts`: that module has
 * no `geometryIds`, its `[lo, hi]` window cannot express `!=` or a one-sided
 * `>`, and it is documented view-only. The duplication is deliberate.
 */

import { EntityBlock, EntityKind, FieldBlockKind, MdpaModel } from "./types";
import { IdIndex } from "./idIndex";
import { cellCategory, cornerCount, nodeIndexMap, volumeFaces } from "./writers/writerCommon";
import { findSubModelPart } from "./subModelPartExtract";

export type RefineCompare = "<" | "<=" | ">" | ">=" | "==" | "!=";

export const REFINE_COMPARES: readonly RefineCompare[] = ["<", "<=", ">", ">=", "==", "!="];

/** The field `estimateError` writes, and the default this selector reads. */
export const DEFAULT_SELECT_VARIABLE = "ERROR_MARKED";

/** The field `refineModel` maintains to record how many times each cell was split. */
export const REFINE_LEVEL_VARIABLE = "REFINE_LEVEL";

/** How `value` picks cells: against the field, or against the field's own spread. */
export type RefineCriterion = "value" | "topPercent" | "rangePercent" | "sigma" | "jump";

export const REFINE_CRITERIA: readonly RefineCriterion[] = ["value", "topPercent", "rangePercent", "sigma", "jump"];

export type RefineSelector =
  /** A SubModelPart and its whole subtree. */
  | { by: "part"; path: string }
  /** A per-cell field compared against a value. Defaults to ERROR_MARKED > 0.5. */
  | {
      by: "field";
      variable?: string;
      compare?: RefineCompare;
      value?: number;
      location?: FieldBlockKind;
      /** Default "value". topPercent/rangePercent read `value` as a percentage, sigma as a
       * number of standard deviations above the mean, jump as the difference across a
       * shared face or edge. */
      criterion?: RefineCriterion;
      /** Let a statistic ignore cells with no value, which it otherwise refuses. */
      skipGaps?: boolean;
      /** Leave alone any cell whose longest edge is below this. */
      minSize?: number;
      /** Leave alone any cell already split this many times (tracked in REFINE_LEVEL). */
      maxLevel?: number;
    }
  /** Explicit entity ids of one kind — the escape hatch, and what a future click-selection posts. */
  | { by: "ids"; kind: EntityKind; ids: number[] };

export interface Selection {
  cells: Record<EntityKind, Set<number>>;
  count: number;
  /** Field ids naming no cell of the requested kind (see the note above). */
  unresolved: number;
  /**
   * Why nothing could be selected. A REASON, not an error: a selective refine
   * whose field is absent must be a noop with a message, because
   * `estimateError` is async and a `skipAsyncOps` timeline replay skips it —
   * throwing there would break a mesh that opens perfectly well.
   */
  problem?: string;
}

const emptyCells = (): Record<EntityKind, Set<number>> => ({
  Elements: new Set(),
  Conditions: new Set(),
  Geometries: new Set(),
});

/** Which block kind a per-cell field location addresses. */
function kindFor(location: FieldBlockKind): EntityKind | undefined {
  if (location === "Elemental") return "Elements";
  if (location === "Conditional") return "Conditions";
  return undefined; // Nodal — refused by name below
}

function compare(op: RefineCompare, a: number, b: number): boolean {
  switch (op) {
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    case ">":
      return a > b;
    case ">=":
      return a >= b;
    case "==":
      return a === b;
    case "!=":
      return a !== b;
  }
}

export function resolveSelection(model: MdpaModel, sel: RefineSelector): Selection {
  const cells = emptyCells();
  let unresolved = 0;

  if (sel.by === "ids") {
    for (const id of sel.ids) cells[sel.kind].add(id);
    const count = cells[sel.kind].size;
    return count === 0
      ? { cells, count: 0, unresolved: 0, problem: "No entity ids were given." }
      : { cells, count, unresolved: 0 };
  }

  if (sel.by === "part") {
    const part = findSubModelPart(model, sel.path);
    if (!part) {
      return { cells, count: 0, unresolved: 0, problem: `No SubModelPart "${sel.path}".` };
    }
    const walk = (p: typeof part): void => {
      for (const id of p.elementIds) cells.Elements.add(id);
      for (const id of p.conditionIds) cells.Conditions.add(id);
      for (const id of p.geometryIds) cells.Geometries.add(id);
      for (const c of p.children) walk(c);
    };
    walk(part);
    const count = cells.Elements.size + cells.Conditions.size + cells.Geometries.size;
    return count === 0
      ? {
          cells,
          count: 0,
          unresolved: 0,
          problem: `SubModelPart "${sel.path}" lists no elements, conditions or geometries.`,
        }
      : { cells, count, unresolved: 0 };
  }

  // by: "field"
  const location = sel.location ?? "Elemental";
  const kind = kindFor(location);
  if (!kind) {
    return {
      cells,
      count: 0,
      unresolved: 0,
      // A nodal field has no per-cell value, and the extension already owns the
      // conversion — the same refusal gradientField.ts makes in reverse.
      problem:
        "A Nodal field cannot select cells directly; convert it with Average field first.",
    };
  }
  const variable = sel.variable?.trim() || DEFAULT_SELECT_VARIABLE;
  const op = sel.compare ?? ">";
  const value = sel.value ?? 0.5;

  const field = model.fields.find((f) => f.kind === location && f.variable === variable);
  if (!field) {
    return {
      cells,
      count: 0,
      unresolved: 0,
      problem:
        `No ${location} field "${variable}". Run Error estimate with a marking ` +
        `policy first (it is skipped during timeline playback).`,
    };
  }

  // Only the FIRST component: a selector is a per-cell yes/no, and a vector
  // field's later components would silently pick a different set per component.
  const byId = new Map<number, number>();
  for (let i = 0; i < field.ids.length; i++) byId.set(field.ids[i], field.values[i * field.components]);

  const criterion = sel.criterion ?? "value";
  const fail = (problem: string): Selection => ({ cells, count: 0, unresolved, problem });
  const seen = new Set<number>();
  const found: { id: number; v: number; block: EntityBlock; c: number }[] = [];
  let gaps = 0;
  for (const block of model.blocks) {
    if (block.kind !== kind) continue;
    for (let c = 0; c < block.count; c++) {
      const id = block.entityIds[c];
      seen.add(id);
      const v = byId.get(id);
      if (v === undefined || !Number.isFinite(v)) gaps++; // NaN never selects
      else found.push({ id, v, block, c });
    }
  }
  for (const id of byId.keys()) if (!seen.has(id)) unresolved++;

  const statistic = criterion === "topPercent" || criterion === "rangePercent" || criterion === "sigma";
  if (statistic && gaps > 0 && !sel.skipGaps) {
    return fail(`${gaps} ${kind} cell(s) have no ${variable} value, so its statistics would cover only part of the mesh. Skip them explicitly to use what there is.`);
  }
  if ((criterion === "topPercent" || criterion === "rangePercent") && !(value > 0 && value <= 100)) {
    return fail("The share must be above 0 and at most 100 %.");
  }
  let picked = found;
  let asked = `${variable} ${op} ${value}`;
  if (criterion === "value") {
    picked = found.filter((f) => compare(op, f.v, value));
  } else if (criterion === "topPercent" && found.length > 0) {
    // Cells equal to the last one inside the share come with it, whatever their order.
    const sorted = found.map((f) => f.v).sort((a, b) => b - a);
    const cut = sorted[Math.ceil((sorted.length * value) / 100 - 1e-9) - 1];
    picked = found.filter((f) => f.v >= cut);
    asked = `a value in the top ${value} %`;
  } else if (criterion === "rangePercent") {
    let lo = Infinity, hi = -Infinity;
    for (const f of found) { lo = Math.min(lo, f.v); hi = Math.max(hi, f.v); }
    picked = hi > lo ? found.filter((f) => f.v >= hi - ((hi - lo) * value) / 100) : [];
    asked = `a value in the top ${value} % of the range of ${variable}`;
  } else if (criterion === "sigma") {
    const mean = found.reduce((s, f) => s + f.v, 0) / (found.length || 1);
    const sd = Math.sqrt(found.reduce((s, f) => s + (f.v - mean) ** 2, 0) / (found.length || 1));
    // Rounding alone must not select cells of a constant field.
    const cut = mean + value * sd + 1e-12 * Math.max(Math.abs(mean), 1);
    picked = found.filter((f) => f.v > cut);
    asked = `${variable} above the mean plus ${value} standard deviations`;
  } else if (criterion === "jump") {
    picked = jumping(found, value);
    asked = `a jump in ${variable} above ${value} across a face or edge`;
  }
  const minSize = sel.minSize ?? 0;
  if (minSize > 0 && picked.length > 0) {
    const index = nodeIndexMap(model);
    picked = picked.filter((f) => longestEdge(model, index, f.block, f.c) >= minSize);
    asked += ` and an edge of at least ${minSize}`;
  }
  const maxLevel = sel.maxLevel;
  if (maxLevel !== undefined && Number.isFinite(maxLevel) && picked.length > 0) {
    const levelOf = readRefineLevels(model, location);
    picked = picked.filter((f) => (levelOf.get(f.id) ?? 0) < maxLevel);
    asked += ` and level below ${maxLevel}`;
  }
  for (const f of picked) cells[kind].add(f.id);

  const count = cells[kind].size;
  return count === 0 ? fail(`No ${kind} cell has ${asked}.`) : { cells, count, unresolved };
}

/** Read current REFINE_LEVEL values for one entity location (missing ids are level 0). */
export function readRefineLevels(model: MdpaModel, location: FieldBlockKind): Map<number, number> {
  const out = new Map<number, number>();
  const f = model.fields.find((x) => x.kind === location && x.variable === REFINE_LEVEL_VARIABLE);
  if (!f) return out;
  for (let i = 0; i < f.ids.length; i++) {
    const v = f.values[i * f.components];
    if (Number.isFinite(v) && v > 0) out.set(f.ids[i], v);
  }
  return out;
}

/** Cells that differ by more than `limit` from a neighbour across a face (or, for surface cells, an edge). */
function jumping<T extends { v: number; block: EntityBlock; c: number }>(found: T[], limit: number): T[] {
  const sides = new Map<string, T[]>();
  for (const f of found) {
    const start = f.c * f.block.stride;
    const corners = f.block.connectivity.subarray(start, start + cornerCount(f.block.vtkCellType));
    const faces = volumeFaces(f.block.vtkCellType)?.map((face) => face.map((k) => corners[k]))
      ?? (cellCategory(f.block.vtkCellType) === "surface"
        ? Array.from(corners, (id, k) => [id, corners[(k + 1) % corners.length]])
        : Array.from(corners, (id) => [id]));
    for (const face of faces) {
      const key = [...face].sort((a, b) => a - b).join(",");
      const at = sides.get(key);
      if (at) at.push(f);
      else sides.set(key, [f]);
    }
  }
  const out = new Set<T>();
  for (const shared of sides.values()) {
    if (shared.length < 2) continue;
    let lo = Infinity, hi = -Infinity;
    for (const f of shared) { lo = Math.min(lo, f.v); hi = Math.max(hi, f.v); }
    if (hi - lo <= limit) continue;
    for (const f of shared) if (f.v - lo > limit || hi - f.v > limit) out.add(f);
  }
  return found.filter((f) => out.has(f));
}

function longestEdge(model: MdpaModel, index: IdIndex, block: EntityBlock, c: number): number {
  const start = c * block.stride;
  const points = Array.from(block.connectivity.subarray(start, start + cornerCount(block.vtkCellType)), (id) => index.get(id))
    .filter((i): i is number => i !== undefined);
  let longest = 0;
  for (let a = 0; a < points.length; a++) {
    for (let b = a + 1; b < points.length; b++) {
      longest = Math.max(longest, Math.hypot(...[0, 1, 2].map((d) => model.coords[points[a] * 3 + d] - model.coords[points[b] * 3 + d])));
    }
  }
  return longest;
}
