/**
 * Bounded geometry-only slices of a mesh (roadmap item 2).
 *
 * The early level-of-detail preview needs something to draw while a large
 * parse is still streaming, and the block-wise preview path for meshes past
 * `kratos.preview.summaryThresholdMb` needs a surface without ever holding all
 * blocks. Both only need cells and the coordinates of the nodes those cells
 * reference — never fields, properties, SubModelParts or metadata.
 *
 * This helper turns "first N cells across blocks" plus a node table into a
 * standalone `MdpaModel` containing only the referenced node rows. It scans the
 * node table once and keeps only the referenced rows, so its memory is bounded
 * by the sample (`N * stride` node ids), not by the file. Each selected cell
 * keeps its original node ids in connectivity, matching the full parser's
 * representation; the blocks given are as they stand in an `.mdpa` file.
 */
import { fromKratosOrder } from "./kratosOrder";
import type { EntityBlock, EntityKind, MdpaModel } from "./types";

/** Info handed to `MdpaParseOptions.partial.onPartial`. */
export interface MdpaPartialParseInfo {
  bytesRead: number;
  totalBytes: number;
  /** Cells in the bounded snapshot (not the file's total). */
  cells: number;
}

/**
 * Early-preview hooks for a streaming MDPA parse (roadmap item 2). Only one
 * snapshot is sent successfully per parse; `fractions` are byte-progress
 * points at which a snapshot is attempted until one contains cells, so a file
 * whose Nodes block occupies the first half does not pay for repeated scans.
 */
export interface MdpaParseOptions {
  partial?: {
    maxCells?: number;
    fractions?: number[];
    onPartial?: (model: MdpaModel, info: MdpaPartialParseInfo) => void;
  };
}

/** Default byte-progress points for the early partial snapshot. */
export const PARTIAL_PARSE_FRACTIONS: readonly number[] = [
  0.05, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.97,
];

/**
 * Default maximum cells sampled into an early/block-wise preview snapshot.
 * Measured on the 10 M-cell hex fixture: 12k cells (~49k boundary faces) LODs
 * in under a second and peaks at ~350 MB RSS, while 50k cells (~189k faces)
 * makes meshio++'s quadric decimator spend ~20 s trying to hit the 50k-face
 * target — a previewer wants something on screen sooner than that.
 */
export const PARTIAL_PARSE_MAX_CELLS = 12_000;
/** Default maximum node rows retained for a preview geometry sample. */
export const PARTIAL_PARSE_MAX_NODES = 60_000;

export interface GeometryBlockSource {
  kind: EntityKind;
  name: string;
  vtkCellType?: number;
  /** Node ids per cell. A zero stride means no cell in this block has one yet. */
  stride: number;
  entityIds: ArrayLike<number>;
  /** `null` for Geometries (no property id column); `undefined` also omits it. */
  propertyIds?: ArrayLike<number> | null;
  connectivity: ArrayLike<number>;
}

export interface SampledGeometryResult {
  model: MdpaModel;
  sampledCells: number;
}

export function buildSampledGeometryModel(
  sourceNodeIds: ArrayLike<number>,
  sourceCoords: ArrayLike<number>,
  blocks: readonly GeometryBlockSource[],
  maxCells: number
): MdpaModel | undefined {
  return sampleGeometry(blocks, maxCells, { nodeIds: sourceNodeIds, coords: sourceCoords })?.model;
}

/**
 * Same as `buildSampledGeometryModel` but reports the retained cell count and
 * can read the node rows through a callback, which lets a streaming reader
 * collect only the referenced rows without first materialising a full node
 * table.
 */
export function sampleGeometry(
  blocks: readonly GeometryBlockSource[],
  maxCells: number,
  nodes:
    | { nodeIds: ArrayLike<number>; coords: ArrayLike<number> }
    | { lookup: (id: number) => readonly [number, number, number] | undefined; query: () => Iterable<number> }
): SampledGeometryResult | undefined {
  if (!(maxCells > 0)) return undefined;

  interface SelectedCell {
    block: number;
    cell: number;
    stride: number;
  }
  const selected: SelectedCell[] = [];
  const needed = new Set<number>();
  for (let bi = 0; bi < blocks.length && selected.length < maxCells; bi++) {
    const b = blocks[bi];
    if (!(b.stride > 0)) continue;
    for (let c = 0; c < b.entityIds.length && selected.length < maxCells; c++) {
      const start = c * b.stride;
      const end = start + b.stride;
      if (end > b.connectivity.length) break;
      let ok = true;
      for (let k = start; k < end; k++) {
        if (!Number.isFinite(b.connectivity[k])) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      selected.push({ block: bi, cell: c, stride: b.stride });
      for (let k = start; k < end; k++) needed.add(b.connectivity[k]);
    }
  }
  if (selected.length === 0) return undefined;

  // Collect coordinates for the referenced node rows only.
  const collectedIds: number[] = [];
  const collectedCoords: number[] = [];
  if ("lookup" in nodes) {
    for (const id of nodes.query()) {
      if (!needed.has(id)) continue;
      const xyz = nodes.lookup(id);
      if (!xyz) continue;
      collectedIds.push(id);
      collectedCoords.push(xyz[0], xyz[1], xyz[2]);
    }
  } else {
    const { nodeIds, coords } = nodes;
    const rows = Math.min(nodeIds.length, Math.floor(coords.length / 3));
    for (let i = 0; i < rows; i++) {
      const id = nodeIds[i];
      if (!needed.has(id)) continue;
      collectedIds.push(id);
      collectedCoords.push(coords[i * 3], coords[i * 3 + 1], coords[i * 3 + 2]);
    }
  }
  if (collectedIds.length === 0) return undefined;

  const nodeIds = new Int32Array(collectedIds);
  const coords = new Float32Array(collectedCoords);
  const found = new Set<number>(collectedIds);

  interface ScratchBlock {
    source: GeometryBlockSource;
    stride: number;
    entityIds: number[];
    propertyIds?: number[];
    connectivity: number[];
  }
  const bySource = new Map<number, ScratchBlock>();
  const order: ScratchBlock[] = [];
  for (const sel of selected) {
    const b = blocks[sel.block];
    const start = sel.cell * sel.stride;
    let valid = true;
    for (let k = 0; k < sel.stride; k++) {
      if (!found.has(b.connectivity[start + k])) {
        valid = false;
        break;
      }
    }
    if (!valid) continue;
    let scratch = bySource.get(sel.block);
    if (!scratch) {
      scratch = {
        source: b,
        stride: sel.stride,
        entityIds: [],
        ...(b.propertyIds !== undefined && b.propertyIds !== null ? { propertyIds: [] } : {}),
        connectivity: [],
      };
      bySource.set(sel.block, scratch);
      order.push(scratch);
    }
    scratch.entityIds.push(b.entityIds[sel.cell]);
    if (scratch.propertyIds) scratch.propertyIds.push(b.propertyIds?.[sel.cell] ?? 0);
    for (let k = 0; k < sel.stride; k++) scratch.connectivity.push(b.connectivity[start + k]);
  }
  if (order.length === 0) return undefined;

  const outBlocks: EntityBlock[] = [];
  let sampledCells = 0;
  for (const scratch of order) {
    const b = scratch.source;
    const block: EntityBlock = {
      kind: b.kind,
      name: b.name,
      vtkCellType: b.vtkCellType,
      count: scratch.entityIds.length,
      stride: scratch.stride,
      entityIds: Int32Array.from(scratch.entityIds),
      connectivity: Int32Array.from(scratch.connectivity),
    };
    if (scratch.propertyIds) block.propertyIds = Int32Array.from(scratch.propertyIds);
    outBlocks.push(block);
    sampledCells += block.count;
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let is3D = false;
  for (let i = 0; i < nodeIds.length; i++) {
    const x = coords[i * 3];
    const y = coords[i * 3 + 1];
    const z = coords[i * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (Math.abs(z) > 1e-12) is3D = true;
  }
  if (!Number.isFinite(minX)) {
    minX = maxX = minY = maxY = minZ = maxZ = 0;
  }

  return {
    sampledCells,
    model: fromKratosOrder({
      nodeCount: nodeIds.length,
      nodeIds,
      coords,
      blocks: outBlocks,
      subModelParts: [],
      meta: [],
      fields: [],
      diagnostics: [],
      is3D,
      bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
    }),
  };
}
