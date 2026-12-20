/**
 * Undeformed outline for the Deformed mode (roadmap item 90). Pure typed-array
 * code: the base layers' edges drawn at the ORIGINAL coordinates while the
 * warped surface shows the deformed shape, so "how far did it move and where
 * from" is visible without reading the colour bar.
 *
 * The rule: 2D surface cells (and line cells) contribute every edge — the
 * wire outline the reference tools draw. 3D volume cells contribute boundary
 * edges (used by one cell) plus feature edges (shared by two boundary faces
 * meeting at or above the feature angle); interior edges never draw, so a
 * solid mesh shows its silhouette, not a wire cage. Edges are deduplicated
 * across blocks, and quadratic cells contribute their corner edges only
 * (stated, display-only like the curved display's own subdivision).
 *
 * The webview feeds the result through the same overlay prop path the cut-cap
 * edges use (never pickable, flat style, one coincident line offset so it
 * reads above the surface).
 */

import { VtkCellType } from "../geometryMap";
import type { Cell, PreparedNodes } from "./displayGeometry";
import type { DisplayGeometry } from "./types";

export type Vec3 = [number, number, number];

/** Above this many segments the outline stops growing and says so. */
export const DEFORM_OUTLINE_MAX_SEGMENTS = 200000;

/** Dihedral angle at or above which two boundary faces keep their shared edge. */
export const DEFORM_OUTLINE_FEATURE_DEG = 30;

export interface DeformOutline {
  geometry: DisplayGeometry;
  /** Line segments emitted (`lines.length / 3`). */
  segments: number;
  /** True when the cap cut the outline short. */
  truncated: boolean;
  /** Cells skipped (unknown type or an unresolvable corner). */
  skippedCells: number;
}

/** Corner-node edges per linear VTK cell type. Quadratic cells use the same tables over their corner nodes. */
const CELL_EDGES: Record<number, number[][]> = {
  [VtkCellType.LINE]: [[0, 1]],
  [VtkCellType.TRIANGLE]: [
    [0, 1],
    [1, 2],
    [2, 0],
  ],
  [VtkCellType.QUAD]: [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
  ],
  [VtkCellType.TETRA]: [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ],
  [VtkCellType.PYRAMID]: [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [0, 4],
    [1, 4],
    [2, 4],
    [3, 4],
  ],
  [VtkCellType.WEDGE]: [
    [0, 1],
    [1, 2],
    [2, 0],
    [3, 4],
    [4, 5],
    [5, 3],
    [0, 3],
    [1, 4],
    [2, 5],
  ],
  [VtkCellType.HEXAHEDRON]: [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ],
};

/** Corner-node faces per linear volume VTK cell type (winding irrelevant: only the normal direction up to sign is read). */
const CELL_FACES: Record<number, number[][]> = {
  [VtkCellType.TETRA]: [
    [0, 1, 2],
    [0, 1, 3],
    [1, 2, 3],
    [0, 2, 3],
  ],
  [VtkCellType.PYRAMID]: [
    [0, 1, 2, 3],
    [0, 1, 4],
    [1, 2, 4],
    [2, 3, 4],
    [3, 0, 4],
  ],
  [VtkCellType.WEDGE]: [
    [0, 1, 2],
    [3, 4, 5],
    [0, 1, 4, 3],
    [1, 2, 5, 4],
    [2, 0, 3, 5],
  ],
  [VtkCellType.HEXAHEDRON]: [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ],
};

/** Corner-node count per VTK cell type id; unknown types are skipped. */
const CORNERS: Record<number, number> = {
  [VtkCellType.VERTEX]: 1,
  [VtkCellType.LINE]: 2,
  [VtkCellType.TRIANGLE]: 3,
  [VtkCellType.QUAD]: 4,
  [VtkCellType.TETRA]: 4,
  [VtkCellType.PYRAMID]: 5,
  [VtkCellType.WEDGE]: 6,
  [VtkCellType.HEXAHEDRON]: 8,
  [VtkCellType.QUADRATIC_EDGE]: 2,
  [VtkCellType.QUADRATIC_TRIANGLE]: 3,
  [VtkCellType.QUADRATIC_QUAD]: 4,
  [VtkCellType.BIQUADRATIC_QUAD]: 4,
  [VtkCellType.QUADRATIC_TETRA]: 4,
  [VtkCellType.QUADRATIC_PYRAMID]: 5,
  [VtkCellType.QUADRATIC_WEDGE]: 6,
  [VtkCellType.QUADRATIC_HEXAHEDRON]: 8,
  [VtkCellType.TRIQUADRATIC_HEXAHEDRON]: 8,
  [VtkCellType.CUBIC_TRIANGLE]: 3,
  [VtkCellType.QUADRATIC_WEDGE_18]: 6,
};

/** Quadratic cells reuse their linear family's tables over the corner nodes. */
const LINEAR_OF: Record<number, number> = {
  [VtkCellType.QUADRATIC_EDGE]: VtkCellType.LINE,
  [VtkCellType.QUADRATIC_TRIANGLE]: VtkCellType.TRIANGLE,
  [VtkCellType.CUBIC_TRIANGLE]: VtkCellType.TRIANGLE,
  [VtkCellType.QUADRATIC_QUAD]: VtkCellType.QUAD,
  [VtkCellType.BIQUADRATIC_QUAD]: VtkCellType.QUAD,
  [VtkCellType.QUADRATIC_TETRA]: VtkCellType.TETRA,
  [VtkCellType.QUADRATIC_PYRAMID]: VtkCellType.PYRAMID,
  [VtkCellType.QUADRATIC_WEDGE]: VtkCellType.WEDGE,
  [VtkCellType.QUADRATIC_WEDGE_18]: VtkCellType.WEDGE,
  [VtkCellType.QUADRATIC_HEXAHEDRON]: VtkCellType.HEXAHEDRON,
  [VtkCellType.TRIQUADRATIC_HEXAHEDRON]: VtkCellType.HEXAHEDRON,
};

const linearOf = (cellType: number): number => LINEAR_OF[cellType] ?? cellType;

/** Volume cells read boundary/feature edges off their faces; everything else draws every edge. */
function isVolumeCell(cellType: number): boolean {
  return CELL_FACES[linearOf(cellType)] !== undefined;
}

function newellNormal(xs: number[], ys: number[], zs: number[]): [number, number, number] {
  let nx = 0, ny = 0, nz = 0;
  const n = xs.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    nx += (ys[i] - ys[j]) * (zs[i] + zs[j]);
    ny += (zs[i] - zs[j]) * (xs[i] + xs[j]);
    nz += (xs[i] - xs[j]) * (ys[i] + ys[j]);
  }
  const len = Math.hypot(nx, ny, nz);
  return len > 0 ? [nx / len, ny / len, nz / len] : [0, 0, 0];
}

/**
 * The base layers' outline at the ORIGINAL coordinates: `2,a,b` line cells
 * over the prep's own point table (shared by reference, never copied).
 */
export interface DeformOutlineOptions {
  featureAngleDeg?: number;
  maxSegments?: number;
}

export interface DeformOutlineKernel {
  compute(
    cells: readonly Cell[],
    prep: PreparedNodes,
    opts: { featureAngleDeg: number; maxSegments: number }
  ): DeformOutline;
}

export function deformOutlineLines(
  cells: readonly Cell[],
  prep: PreparedNodes,
  opts: DeformOutlineOptions = {},
  kernel?: DeformOutlineKernel
): DeformOutline {
  if (!kernel) return deformOutlineLinesTs(cells, prep, opts);
  const featureAngleDeg = opts.featureAngleDeg ?? DEFORM_OUTLINE_FEATURE_DEG;
  const maxSegments = opts.maxSegments ?? DEFORM_OUTLINE_MAX_SEGMENTS;
  return kernel.compute(cells, prep, { featureAngleDeg, maxSegments });
}

/** Pure TypeScript oracle/fallback for `deformOutlineLines`. */
export function deformOutlineLinesTs(
  cells: readonly Cell[],
  prep: PreparedNodes,
  opts: DeformOutlineOptions = {}
): DeformOutline {
  const featureAngleDeg = opts.featureAngleDeg ?? DEFORM_OUTLINE_FEATURE_DEG;
  const maxSegments = opts.maxSegments ?? DEFORM_OUTLINE_MAX_SEGMENTS;
  const cosFeature = Math.cos((Math.max(0, Math.min(180, featureAngleDeg)) * Math.PI) / 180);
  const posOf = (nodeId: number): number | undefined => prep.index.get(nodeId);
  const pointCount = Math.floor(prep.coords.length / 3);

  let skippedCells = 0;
  // Phase 1: boundary faces of the volume cells (a face used by exactly one
  // cell). Sorted node-id keys, so shared faces match across blocks.
  const faceUse = new Map<string, number>();
  const faceNodes = new Map<string, number[]>();
  for (const cell of cells) {
    const faces = cell.cellType !== undefined ? CELL_FACES[linearOf(cell.cellType)] : undefined;
    if (!faces) continue;
    const corners = CORNERS[cell.cellType as number];
    if (!corners || cell.nodeIds.length < corners) {
      skippedCells++;
      continue;
    }
    const ids: number[] = [];
    let ok = true;
    for (let k = 0; k < corners; k++) {
      const gid = cell.nodeIds[k];
      if (posOf(gid) === undefined) {
        ok = false;
        break;
      }
      ids.push(gid);
    }
    if (!ok) {
      skippedCells++;
      continue;
    }
    for (const face of faces) {
      const key = face
        .map((c) => ids[c])
        .sort((a, b) => a - b)
        .join(",");
      faceUse.set(key, (faceUse.get(key) ?? 0) + 1);
      if (!faceNodes.has(key)) faceNodes.set(key, face.map((c) => ids[c]));
    }
  }

  // Phase 2: emit. Surface/line cells draw every edge; volume cells draw an
  // edge only off the boundary-face map (once = boundary edge, twice with a
  // sharp dihedral = feature edge, more = non-manifold, kept).
  const lines: number[] = [];
  const seen = new Set<number>();
  let truncated = false;
  const push = (a: number, b: number): boolean => {
    if (lines.length / 3 >= maxSegments) {
      truncated = true;
      return false;
    }
    const key = a < b ? a * pointCount + b : b * pointCount + a;
    if (seen.has(key)) return true;
    seen.add(key);
    lines.push(2, a, b);
    return true;
  };
  const faceNormal = (nodeIds: number[]): [number, number, number] => {
    const xs: number[] = [], ys: number[] = [], zs: number[] = [];
    for (const gid of nodeIds) {
      const p = posOf(gid)! * 3;
      xs.push(prep.coords[p]);
      ys.push(prep.coords[p + 1]);
      zs.push(prep.coords[p + 2]);
    }
    return newellNormal(xs, ys, zs);
  };
  // Boundary-face adjacency per edge, keyed like the emitted segments.
  const edgeFaces = new Map<number, Array<{ nodes: number[]; normal: [number, number, number] }>>();
  for (const [key, use] of faceUse) {
    if (use !== 1) continue;
    const nodes = faceNodes.get(key)!;
    const pts = nodes.map((gid) => posOf(gid)!);
    if (pts.length < 2) continue;
    const normal = faceNormal(nodes);
    for (let e = 0; e < pts.length; e++) {
      const a = pts[e], b = pts[(e + 1) % pts.length];
      const k = a < b ? a * pointCount + b : b * pointCount + a;
      let list = edgeFaces.get(k);
      if (!list) {
        list = [];
        edgeFaces.set(k, list);
      }
      list.push({ nodes, normal });
    }
  }
  const wantVolumeEdge = (a: number, b: number): boolean => {
    const k = a < b ? a * pointCount + b : b * pointCount + a;
    const adjacent = edgeFaces.get(k);
    if (!adjacent || adjacent.length === 0) return false;
    if (adjacent.length === 1) return true;
    if (adjacent.length === 2) {
      const [f, g] = adjacent;
      const dot = f.normal[0] * g.normal[0] + f.normal[1] * g.normal[1] + f.normal[2] * g.normal[2];
      return Math.abs(dot) <= cosFeature;
    }
    return true;
  };

  for (const cell of cells) {
    if (truncated) break;
    if (cell.cellType === undefined) {
      skippedCells++;
      continue;
    }
    const edges = cell.cellType !== undefined ? CELL_EDGES[linearOf(cell.cellType)] : undefined;
    const corners = cell.cellType !== undefined ? CORNERS[cell.cellType] : undefined;
    if (!edges || !corners || cell.nodeIds.length < corners) {
      skippedCells++;
      continue;
    }
    const ids: number[] = [];
    let ok = true;
    for (let k = 0; k < corners; k++) {
      const gid = cell.nodeIds[k];
      if (posOf(gid) === undefined) {
        ok = false;
        break;
      }
      ids.push(gid);
    }
    if (!ok) {
      skippedCells++;
      continue;
    }
    const volume = cell.cellType !== undefined && isVolumeCell(cell.cellType);
    for (const [ca, cb] of edges) {
      const pa = posOf(ids[ca])!, pb = posOf(ids[cb])!;
      if (volume && !wantVolumeEdge(pa, pb)) continue;
      if (!push(pa, pb)) break;
    }
  }

  return {
    geometry: { points: prep.coords, ...(lines.length ? { lines: Uint32Array.from(lines) } : {}) },
    segments: lines.length / 3,
    truncated,
    skippedCells,
  };
}

// --- Reference math ---------------------------------------------------------

/** A vector displacement warped by a display scale, exactly as the Deformed mode composes it. */
export function warpVectorPoint(base: Vec3, displacement: Vec3, scale: number): Vec3 {
  return [base[0] + scale * displacement[0], base[1] + scale * displacement[1], base[2] + scale * displacement[2]];
}

/** A nodal-scalar relief warped by a display scale (lift along +Z, the WarpScalar idea). */
export function warpReliefPoint(base: Vec3, height: number, scale: number): Vec3 {
  return [base[0], base[1], base[2] + scale * height];
}

export interface BothWays {
  base: { distance: number; delta: Vec3 };
  deformed: { distance: number; delta: Vec3 };
}

/** The Measure distance reported both ways: on base coordinates and on deformed ones. */
export function measureBothWays(aBase: Vec3, aDeformed: Vec3, bBase: Vec3, bDeformed: Vec3): BothWays {
  const delta = (p: Vec3, q: Vec3): Vec3 => [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const length = (d: Vec3): number => Math.hypot(d[0], d[1], d[2]);
  const baseDelta = delta(aBase, bBase);
  const deformedDelta = delta(aDeformed, bDeformed);
  return {
    base: { distance: length(baseDelta), delta: baseDelta },
    deformed: { distance: length(deformedDelta), delta: deformedDelta },
  };
}
