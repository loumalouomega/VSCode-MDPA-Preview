/**
 * Shell slabs — a solid prism per shell surface cell, extruded about the
 * mid-surface with the Properties offset and thickness (roadmap item 59).
 *
 * Pure: no vscode / DOM / vtk imports. The layer draws the returned
 * `DisplayGeometry` as one overlay prop; winding follows the cell's own
 * winding, so a reversed element shows its slab flipped exactly like its
 * normal arrow.
 *
 * Convention (Kratos `SHELL_OFFSET` is the reference surface's offset from the
 * midplane, `shell_cross_section.cpp`): with base point p, unit face normal n
 * (from the cell's own winding), thickness t and offset o, the midplane sits
 * at p − n·o, the top face at p + n·(t/2 − o) and the bottom at
 * p − n·(t/2 + o). At o = 0 the slab is symmetric and its faces measure t
 * apart at exaggeration 1.
 */

import type { DisplayGeometry } from "./types";
import { newellNormal } from "./sections";
import type { ShellCell } from "./sections";

/** Node id -> coordinate lookup. */
export type CoordOf = (nodeId: number) => readonly [number, number, number] | undefined;

export interface SlabOptions {
  /** Multiplier on thickness and offset (default 1 — drawn faces measure t apart). */
  exaggeration?: number;
  coordOf?: CoordOf;
}

/**
 * Builds one closed prism per shell cell: the top face reuses the base
 * winding, the bottom reverses it, and each side quad is wound outward.
 * Quadratic cells prism over their corner nodes only (the display
 * approximation; the model is untouched). Cells with a missing node are
 * skipped and counted.
 */
export interface ShellSlabKernel {
  build(
    cells: readonly ShellCell[],
    opts: { exaggeration: number },
    coordOf: CoordOf
  ): { geometry: DisplayGeometry; skipped: number };
}

export function buildShellSlab(
  cells: readonly ShellCell[],
  fallbackCoordOf: CoordOf,
  opts: SlabOptions = {},
  kernel?: ShellSlabKernel
): { geometry: DisplayGeometry; skipped: number } {
  if (!kernel) return buildShellSlabTs(cells, fallbackCoordOf, opts);
  for (const cell of cells) {
    if (cell.corners.length !== 3 && cell.corners.length !== 4) {
      return buildShellSlabTs(cells, fallbackCoordOf, opts);
    }
  }
  const ex =
    opts.exaggeration !== undefined && Number.isFinite(opts.exaggeration) && opts.exaggeration > 0
      ? opts.exaggeration
      : 1;
  const coordOf = opts.coordOf ?? fallbackCoordOf;
  return kernel.build(cells, { exaggeration: ex }, coordOf);
}

/** Pure TypeScript oracle/fallback for `buildShellSlab`. */
export function buildShellSlabTs(
  cells: readonly ShellCell[],
  fallbackCoordOf: CoordOf,
  opts: SlabOptions = {}
): { geometry: DisplayGeometry; skipped: number } {
  const ex = opts.exaggeration !== undefined && Number.isFinite(opts.exaggeration) && opts.exaggeration > 0 ? opts.exaggeration : 1;
  const coordOf = opts.coordOf ?? fallbackCoordOf;
  const points: number[] = [];
  const polys: number[] = [];
  let skipped = 0;
  for (const cell of cells) {
    const base: Array<readonly [number, number, number]> = [];
    let missing = false;
    for (const id of cell.corners) {
      const p = coordOf(id);
      if (!p) {
        missing = true;
        break;
      }
      base.push(p);
    }
    if (missing || base.length < 3) {
      skipped++;
      continue;
    }
    // The normal recomputes from the placed points (not the cell's reference
    // normal), so a deformed shell slab stays valid under the warp.
    const n = newellNormal(base);
    const t = cell.thickness * ex;
    const o = cell.offset * ex;
    const top0 = points.length / 3;
    for (const p of base) {
      points.push(p[0] + n[0] * (t / 2 - o), p[1] + n[1] * (t / 2 - o), p[2] + n[2] * (t / 2 - o));
    }
    const bot0 = points.length / 3;
    for (const p of base) {
      points.push(p[0] - n[0] * (t / 2 + o), p[1] - n[1] * (t / 2 + o), p[2] - n[2] * (t / 2 + o));
    }
    const m = base.length;
    // Top reuses the base winding; bottom reverses it.
    polys.push(m, ...Array.from({ length: m }, (_, k) => top0 + k));
    polys.push(m, ...Array.from({ length: m }, (_, k) => bot0 + (m - 1 - k)));
    // Sides: edge (k -> k+1) of the base, wound outward.
    for (let k = 0; k < m; k++) {
      const k2 = (k + 1) % m;
      polys.push(4, top0 + k, bot0 + k, bot0 + k2, top0 + k2);
    }
  }
  return {
    geometry: { points: Float32Array.from(points), polys: Uint32Array.from(polys) },
    skipped,
  };
}
