// Element and condition id labels (roadmap item 60). Pure typed-array code:
// the centroids of every cell of one entity kind in one array, plus the text a
// label shows for a chosen source. The webview feeds the centroids through the
// same projection / occlusion / declutter pass the node labels use.

import type { EntityBlock } from "../types";
import type { MembershipIndex } from "../smpMembership";
import type { PreparedNodes } from "./displayGeometry";

export type LabelTarget = "node" | "element" | "condition";
export type LabelSource = "id" | "propertyId" | "smp" | "field";

export const LABEL_TARGETS: readonly LabelTarget[] = ["node", "element", "condition"];
export const LABEL_SOURCES: readonly LabelSource[] = ["id", "propertyId", "smp", "field"];

export interface CellLabelPoints {
  /** Centroids, 3 per cell; a cell with an unresolved corner is NaN (never projected inside). */
  xyz: Float32Array;
  /** Index into the blocks array the cell belongs to. */
  block: Uint32Array;
  /** Index of the cell inside its block. */
  cell: Uint32Array;
}

/** Centroids of every cell of `kind` in `blocks`, concatenated in block order. */
export function cellLabelPoints(blocks: readonly EntityBlock[], kind: "Elements" | "Conditions", prep: PreparedNodes): CellLabelPoints {
  const builder = createCellLabelPointBuilder(blocks, kind, prep);
  builder.advance(Infinity);
  return builder.pts;
}

export interface CellLabelPointBuilder {
  readonly pts: CellLabelPoints;
  readonly total: number;
  /** Number of cells whose centroid has been written so far. */
  readonly filled: number;
  readonly done: boolean;
  /**
   * Computes more centroids until `budgetMs` has elapsed (or all cells are
   * done), filling the arrays in place. Returns true when complete. The
   * webview spends a few milliseconds per frame building a million-cell mesh
   * rather than blocking one animation frame for the whole pass.
   */
  advance(budgetMs: number, now?: () => number): boolean;
}

/** Incremental centroid builder sharing the projection's arrays without a temporary copy per block. */
export function createCellLabelPointBuilder(
  blocks: readonly EntityBlock[],
  kind: "Elements" | "Conditions",
  prep: PreparedNodes
): CellLabelPointBuilder {
  let total = 0;
  const segments: { block: EntityBlock; blockIndex: number; start: number }[] = [];
  for (let bi = 0; bi < blocks.length; bi++) {
    const block = blocks[bi];
    if (block.kind !== kind) continue;
    segments.push({ block, blockIndex: bi, start: total });
    total += block.count;
  }
  const xyz = new Float32Array(total * 3);
  const block = new Uint32Array(total);
  const cell = new Uint32Array(total);
  const pts: CellLabelPoints = { xyz, block, cell };
  const coords = prep.coords;
  const table = prep.lookup?.table;
  const minId = prep.lookup?.min ?? 0;
  const tableLen = table?.length ?? 0;
  let segIndex = 0;
  let done = 0;
  let doneFlag = total === 0 || segments.length === 0;
  const nowFn = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const advance = (budgetMs: number, now: () => number = nowFn): boolean => {
    if (doneFlag) return true;
    const start = now();
    while (segIndex < segments.length) {
      const seg = segments[segIndex];
      const b = seg.block;
      const stride = b.stride;
      const conn = b.connectivity;
      const end = seg.start + b.count;
      let i = done - seg.start;
      if (i < 0) i = 0;
      for (; i < b.count; i++) {
        let x = 0;
        let y = 0;
        let z = 0;
        let ok = stride > 0;
        const base = i * stride;
        for (let j = 0; j < stride && ok; j++) {
          let idx: number;
          if (table) {
            const id = conn[base + j] - minId;
            const v = id >= 0 && id < tableLen ? table[id] : 0;
            if (v === 0) {
              ok = false;
              break;
            }
            idx = v - 1;
          } else {
            const found = prep.index.get(conn[base + j]);
            if (found === undefined) {
              ok = false;
              break;
            }
            idx = found;
          }
          x += coords[idx * 3];
          y += coords[idx * 3 + 1];
          z += coords[idx * 3 + 2];
        }
        const g = done;
        const o = g * 3;
        if (ok) {
          xyz[o] = x / stride;
          xyz[o + 1] = y / stride;
          xyz[o + 2] = z / stride;
        } else {
          xyz[o] = xyz[o + 1] = xyz[o + 2] = NaN;
        }
        block[g] = seg.blockIndex;
        cell[g] = i;
        done++;
        if ((done & 1023) === 0 && now() - start >= budgetMs) return false;
      }
      segIndex++;
      if (done >= end) continue;
      break;
    }
    doneFlag = done >= total;
    return doneFlag;
  };
  // NOTE: closed-over mutable state above is used only by this object.
  return {
    pts,
    total,
    get filled() {
      return done;
    },
    get done() {
      return doneFlag;
    },
    advance,
  };
}

export interface LabelTextContext {
  blocks: readonly EntityBlock[];
  kind: "Elements" | "Conditions";
  membership?: MembershipIndex;
  /** Text of the active field at an entity id, undefined when it has no value there. */
  fieldText?: (id: number) => string | undefined;
}

/** The text one label shows. An absent value is an empty string, never "0". */
export function cellLabelText(source: LabelSource, pts: CellLabelPoints, i: number, ctx: LabelTextContext): string {
  const b = ctx.blocks[pts.block[i]];
  const c = pts.cell[i];
  const id = b.entityIds[c];
  switch (source) {
    case "id":
      return String(id);
    case "propertyId":
      return b.propertyIds ? String(b.propertyIds[c]) : "";
    case "smp": {
      const map = ctx.kind === "Elements" ? ctx.membership?.elements : ctx.membership?.conditions;
      const paths = map?.get(id);
      return paths && paths.length ? paths[0] : "";
    }
    case "field":
      return ctx.fieldText?.(id) ?? "";
  }
}

export function isLabelTarget(v: unknown): v is LabelTarget {
  return typeof v === "string" && (LABEL_TARGETS as readonly string[]).includes(v);
}
export function isLabelSource(v: unknown): v is LabelSource {
  return typeof v === "string" && (LABEL_SOURCES as readonly string[]).includes(v);
}
