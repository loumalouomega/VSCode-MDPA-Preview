/**
 * Whether a model's surface cells enclose its volume cells.
 *
 * The viewer opens a solid on its skin and hides the volume behind it. That is
 * only right when the surface blocks are that skin: a mesh often carries surface
 * conditions on the one face that is loaded, and the body must stay in view then.
 *
 * Pure module (no vscode/DOM/fs).
 */
import type { EntityBlock, MdpaModel } from "./types";
import { cornerCount } from "./writers/writerCommon";

const VOLUME_TYPES = new Set([10, 12, 13, 14, 24, 25, 26, 27, 29]);
/** Triangles and quadrilaterals, linear and quadratic. */
const SURFACE_TYPES = new Set([5, 9, 22, 23, 28]);

export const isVolumeBlock = (block: EntityBlock): boolean => block.vtkCellType !== undefined && VOLUME_TYPES.has(block.vtkCellType);

/** MMG level-set interfaces cut through the volume, so they do not cover it. */
const isSkinBlock = (block: EntityBlock): boolean =>
  block.vtkCellType !== undefined && SURFACE_TYPES.has(block.vtkCellType) && !block.name.startsWith("MMG_Interface");

function bounds(blocks: EntityBlock[], at: (node: number) => number | undefined, coords: ArrayLike<number>): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const b of blocks) {
    for (let i = 0; i < b.count * b.stride; i++) {
      const row = at(b.connectivity[i]);
      if (row === undefined) continue;
      for (let k = 0; k < 3; k++) {
        const v = coords[row * 3 + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
  }
  return { min, max };
}

/** True when the surface cells close on themselves and reach as far as the volume does. */
export function surfaceEnclosesVolume(model: MdpaModel): boolean {
  const skin = model.blocks.filter((b) => isSkinBlock(b) && b.count > 0);
  const volume = model.blocks.filter((b) => isVolumeBlock(b) && b.count > 0);
  if (skin.length === 0 || volume.length === 0) return false;
  const rows = new Map<number, number>();
  model.nodeIds.forEach((id, i) => rows.set(id, i));
  const at = (node: number): number | undefined => rows.get(node);

  const outer = bounds(volume, at, model.coords), covered = bounds(skin, at, model.coords);
  const tolerance = 1e-6 * Math.hypot(...outer.max.map((v, k) => v - outer.min[k]));
  if ([0, 1, 2].some((k) => covered.min[k] > outer.min[k] + tolerance || covered.max[k] < outer.max[k] - tolerance)) return false;

  // On a closed surface every edge belongs to at least two faces.
  const edges = new Float64Array(skin.reduce((n, b) => n + b.count * cornerCount(b.vtkCellType), 0));
  let n = 0;
  for (const b of skin) {
    const corners = cornerCount(b.vtkCellType);
    for (let i = 0; i < b.count; i++) {
      for (let k = 0; k < corners; k++) {
        const p = at(b.connectivity[i * b.stride + k]) ?? 0, q = at(b.connectivity[i * b.stride + ((k + 1) % corners)]) ?? 0;
        edges[n++] = Math.min(p, q) * model.nodeCount + Math.max(p, q);
      }
    }
  }
  edges.sort();
  for (let i = 0; i < edges.length; i++) if (edges[i] !== edges[i - 1] && edges[i] !== edges[i + 1]) return false;
  return true;
}
