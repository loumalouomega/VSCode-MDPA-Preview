/**
 * Refining part of a mesh whose cells can only be split whole.
 *
 * A hexahedron, quadrilateral or wedge has no partial template that leaves only
 * hexahedra, quadrilaterals and wedges, so the border of the refined region
 * cannot be closed with transition cells. Instead every cell of the region is
 * split fully, and the nodes that end up in the middle of an edge or a face of an
 * unsplit neighbour are tied to its corners. The neighbour's own field is linear
 * along its edges and bilinear on its faces, so the tie makes both sides agree
 * everywhere on the border, not only at the nodes.
 *
 * Two rules keep the ties simple:
 *
 * - **One level.** A cell that has a tied corner is only split together with the
 *   coarse cells that carry that corner, so no master is ever tied itself.
 * - **Lower cells follow.** A condition on a face, or a beam along an edge, is
 *   split when a cell it lies on is, and selecting it selects those cells.
 *
 * Ties are found from the edges and faces that were split, never from
 * coordinates, so two bodies that merely touch are not joined.
 *
 * Pure: no `vscode`/DOM/wasm. Used by `refineMesh.ts`.
 */
import { VtkCellType } from "./geometryMap";
import { HANGING_PART, findHangingNodes, type HangingNode } from "./hangingNodes";
import { cellEdges } from "./meshTopology";
import type { EntityKind, MdpaModel } from "./types";
import { cellCategory, cornerCount, volumeFaces } from "./writers/writerCommon";

export interface TiedNode {
  node: number;
  masters: number[];
  weights: number[];
}

/** The hanging nodes a mesh already has. */
export interface KnownTies {
  /** In the middle of an edge (two masters) or a face (four). */
  middle: TiedNode[];
  /** Anything else: other weights, or masters taken over more than one level. */
  other: TiedNode[];
  /** The tied variables, when the mesh has ties. */
  variables: string[];
}

export const keyOf = (ids: readonly number[]): string => [...ids].sort((a, b) => a - b).join(",");

const isMiddle = (t: TiedNode): boolean =>
  (t.masters.length === 2 || t.masters.length === 4) && t.weights.every((w) => Math.abs(w * t.masters.length - 1) < 1e-2);

/** Cells that have at least one of the given nodes as a corner, by node. */
function cellsAround(model: MdpaModel, nodes: ReadonlySet<number>): Map<number, number[][]> {
  const out = new Map<number, number[][]>();
  for (const b of model.blocks) {
    for (let i = 0; i < b.connectivity.length; i++) {
      const id = b.connectivity[i];
      if (!nodes.has(id)) continue;
      const c = Math.floor(i / b.stride);
      const row = Array.from(b.connectivity.subarray(c * b.stride, (c + 1) * b.stride));
      const list = out.get(id);
      if (list) list.push(row);
      else out.set(id, [row]);
    }
  }
  return out;
}

/**
 * The hanging nodes of `model`: those its `HangingNodes` part ties, or, without
 * that part, those found in the geometry that share a cell with one of their
 * masters. The second condition leaves out a second body that only touches.
 */
export function knownTies(model: MdpaModel): KnownTies {
  const part = model.subModelParts.find((p) => p.path === HANGING_PART);
  const byNode = new Map<number, TiedNode>();
  const variables: string[] = [];
  if (part) {
    const own = new Set(part.constraintIds);
    for (const block of model.constraints ?? []) {
      for (const row of block.rows) {
        if (row.kind !== "linear" || !own.has(row.id) || row.slaveIds.length !== 1) continue;
        if (!variables.includes(block.variables[0])) variables.push(block.variables[0]);
        if (!byNode.has(row.slaveIds[0])) byNode.set(row.slaveIds[0], { node: row.slaveIds[0], masters: [...row.masterIds], weights: [...row.weights] });
      }
    }
  } else {
    const found = findHangingNodes(model).nodes;
    const around = cellsAround(model, new Set(found.map((h) => h.node)));
    for (const h of found) {
      if (around.get(h.node)?.some((row) => h.masters.some((m) => row.includes(m)))) byNode.set(h.node, { node: h.node, masters: h.masters, weights: h.weights });
    }
  }
  const ties = [...byNode.values()];
  return { middle: ties.filter(isMiddle), other: ties.filter((t) => !isMiddle(t)), variables };
}

/** Visits the edges and quadrilateral faces of every cell whose nodes are all in `among`. */
function eachSide(model: MdpaModel, among: ReadonlySet<number>, visit: (key: string, sideNodes: number[], block: number, cell: number) => void): void {
  model.blocks.forEach((block, b) => {
    const edges = cellEdges(block.vtkCellType);
    if (!edges) return;
    const faces = (block.vtkCellType === VtkCellType.QUAD || block.vtkCellType === VtkCellType.QUADRATIC_QUAD ? [[0, 1, 2, 3]] : volumeFaces(block.vtkCellType) ?? []).filter((f) => f.length === 4);
    const corners = Math.min(cornerCount(block.vtkCellType) || block.stride, block.stride);
    for (let c = 0; c < block.count; c++) {
      const base = c * block.stride;
      let hits = 0;
      for (let k = 0; k < corners; k++) if (among.has(block.connectivity[base + k])) hits++;
      if (hits < 2) continue;
      for (const side of [...edges, ...faces]) {
        if (side.length > hits) continue;
        const nodes = side.map((k) => block.connectivity[base + k]);
        if (nodes.every((id) => among.has(id))) visit(keyOf(nodes), nodes, b, c);
      }
    }
  });
}

const DIMENSION = { point: 0, line: 1, surface: 2, volume: 3 } as const;
const dimensionOf = (type: number | undefined): number => {
  const category = cellCategory(type);
  return category === undefined ? -1 : DIMENSION[category as keyof typeof DIMENSION] ?? -1;
};

/** Which cells to split: one flag per cell, block by block. */
export type Marks = Uint8Array[];

/**
 * Grows `selected` until every rule above holds.
 * `splits` says whether a cell type can be split into cells of its own type.
 */
export function closeMarks(
  model: MdpaModel,
  selected: Record<EntityKind, ReadonlySet<number>> | undefined,
  ties: KnownTies,
  splits: (type: number | undefined) => boolean
): { marks: Marks; passes: number } {
  const marks: Marks = model.blocks.map((b) => new Uint8Array(b.count));

  // Which cells carry each tie, and which cells each lower cell lies on.
  const wanted = new Map<string, [number, number][]>();
  const among = new Set<number>();
  const want = (nodes: readonly number[]): void => {
    const key = keyOf(nodes);
    if (!wanted.has(key)) wanted.set(key, []);
    for (const id of nodes) among.add(id);
  };
  for (const t of ties.middle) want(t.masters);
  const top = Math.max(-1, ...model.blocks.map((b) => dimensionOf(b.vtkCellType)));
  const lower = (b: number): boolean => {
    const d = dimensionOf(model.blocks[b].vtkCellType);
    return d === 1 || d === 2;
  };
  const cornersOf = (b: number, c: number): number[] => {
    const block = model.blocks[b];
    const n = Math.min(cornerCount(block.vtkCellType) || block.stride, block.stride);
    return Array.from(block.connectivity.subarray(c * block.stride, c * block.stride + n));
  };
  model.blocks.forEach((block, b) => {
    if (!lower(b)) return;
    for (let c = 0; c < block.count; c++) {
      want(cornersOf(b, c));
    }
  });
  eachSide(model, among, (key, _nodes, b, c) => wanted.get(key)?.push([b, c]));
  // A triangle on a tetrahedron, wedge or pyramid is a side too.
  const triangles = [...wanted.keys()].some((k) => k.split(",").length === 3);
  const cellsOf = new Map<string, [number, number][]>();
  model.blocks.forEach((block, b) => {
    const d = dimensionOf(block.vtkCellType);
    const tri = triangles ? (volumeFaces(block.vtkCellType) ?? []).filter((f) => f.length === 3) : [];
    for (let c = 0; c < block.count; c++) {
      if (d === 1 || d === 2) {
        const key = keyOf(cornersOf(b, c));
        const list = cellsOf.get(key);
        if (list) list.push([b, c]);
        else cellsOf.set(key, [[b, c]]);
      }
      for (const f of tri) {
        const nodes = f.map((k) => block.connectivity[c * block.stride + k]);
        if (nodes.every((id) => among.has(id))) wanted.get(keyOf(nodes))?.push([b, c]);
      }
    }
  });
  const at = new Map<number, TiedNode>(ties.middle.map((t) => [t.node, t]));
  const volumeTwins = top === 3 ? twins(model, cornersOf) : new Map<string, [number, number][]>();

  const queue: [number, number][] = [];
  const mark = (b: number, c: number): void => {
    if (marks[b][c]) return;
    marks[b][c] = 1;
    queue.push([b, c]);
  };
  // The sides of a cell that some lower cell covers.
  const sidesOf = (b: number, c: number): string[] => {
    const block = model.blocks[b];
    const nodes = cornersOf(b, c);
    const sides = [...(cellEdges(block.vtkCellType) ?? []), ...(volumeFaces(block.vtkCellType) ?? [])];
    return sides.filter((s) => s.length < nodes.length && s.every((k) => among.has(nodes[k]))).map((s) => keyOf(s.map((k) => nodes[k])));
  };

  model.blocks.forEach((block, b) => {
    for (let c = 0; c < block.count; c++) {
      if (selected && !selected[block.kind].has(block.entityIds[c])) continue;
      if (dimensionOf(block.vtkCellType) === 0) continue;
      if (!selected && !splits(block.vtkCellType)) continue; // an unsplittable neighbour is named below, or tied
      if (!splits(block.vtkCellType)) {
        throw new Error(
          `refine: the selection includes cells of "${block.name}", which cannot be split into cells of the same type. ` +
            `Leave them out of the selection, or run Simplexify first.`
        );
      }
      mark(b, c);
      // A selected face or edge stands for the cells it lies on.
      if (selected && lower(b)) for (const [hb, hc] of wanted.get(keyOf(cornersOf(b, c))) ?? []) if (splits(model.blocks[hb].vtkCellType)) mark(hb, hc);
    }
  });

  let passes = 0;
  while (queue.length > 0) {
    passes++;
    for (const [b, c] of queue.splice(0)) {
      const nodes = cornersOf(b, c);
      if (lower(b)) for (const [tb, tc] of cellsOf.get(keyOf(nodes)) ?? []) mark(tb, tc);
      else for (const [tb, tc] of volumeTwins.get(keyOf(nodes)) ?? []) mark(tb, tc);
      for (const side of sidesOf(b, c)) for (const [lb, lc] of cellsOf.get(side) ?? []) mark(lb, lc);
      for (const id of nodes) {
        const tie = at.get(id);
        if (tie) for (const [hb, hc] of wanted.get(keyOf(tie.masters)) ?? []) mark(hb, hc);
      }
    }
  }

  // What could not follow is named rather than left out.
  const stuck = new Map<string, number>();
  model.blocks.forEach((block, b) => {
    if (splits(block.vtkCellType)) return;
    const n = marks[b].reduce((sum, m) => sum + m, 0);
    if (n > 0) stuck.set(block.name, n);
  });
  if (stuck.size > 0) {
    throw new Error(
      `refine: ${[...stuck].map(([name, n]) => `${n} cell(s) of "${name}"`).join(", ")} would have to be split too, ` +
        `and cannot be split into cells of the same type. Choose cells further away from them, or run Simplexify first.`
    );
  }
  refuseOther(model, marks, ties.other);
  return { marks, passes };
}

/** Volume cells that appear more than once, such as an element and the geometry under it. */
function twins(model: MdpaModel, cornersOf: (b: number, c: number) => number[]): Map<string, [number, number][]> {
  const blocks = model.blocks.map((b, i) => [b, i] as const).filter(([b]) => dimensionOf(b.vtkCellType) === 3);
  const out = new Map<string, [number, number][]>();
  if (new Set(blocks.map(([b]) => b.kind)).size < 2) return out;
  for (const [block, b] of blocks) {
    for (let c = 0; c < block.count; c++) {
      const key = keyOf(cornersOf(b, c));
      const list = out.get(key);
      if (list) list.push([b, c]);
      else out.set(key, [[b, c]]);
    }
  }
  return out;
}

/** Ties that reach over more than one level have no middle to take over, so nothing beside them may be split. */
function refuseOther(model: MdpaModel, marks: Marks, other: readonly TiedNode[]): void {
  if (other.length === 0) return;
  const byNode = new Map<number, TiedNode[]>();
  for (const t of other) for (const id of [t.node, ...t.masters]) byNode.set(id, [...(byNode.get(id) ?? []), t]);
  const bad = new Set<number>();
  model.blocks.forEach((block, b) => {
    for (let c = 0; c < block.count; c++) {
      if (!marks[b][c]) continue;
      const row = block.connectivity.subarray(c * block.stride, (c + 1) * block.stride);
      for (const id of row) {
        for (const t of byNode.get(id) ?? []) {
          if (row.includes(t.node) || t.masters.filter((m) => row.includes(m)).length > 1) bad.add(t.node);
        }
      }
    }
  });
  if (bad.size > 0) {
    throw new Error(
      `refine: ${bad.size} hanging node(s) beside the selection, such as ${[...bad][0]}, are not in the middle of an edge or face, ` +
        `or hang over more than one level. Balance the mesh to one level first, or select cells further away.`
    );
  }
}

/**
 * The ties of a refined mesh. `middles` maps each node that was made, or was
 * already there, in the middle of an edge or face to the corners around it. A
 * cell that still has that whole edge or face leaves the node hanging.
 */
export function tiesOf(model: MdpaModel, middles: ReadonlyMap<number, readonly number[]>, kept: readonly TiedNode[]): HangingNode[] {
  const nodeOf = new Map<string, number>();
  const among = new Set<number>();
  for (const [node, parents] of middles) {
    if (parents.length !== 2 && parents.length !== 4) continue;
    nodeOf.set(keyOf(parents), node);
    for (const id of parents) among.add(id);
  }
  const found = new Map<number, HangingNode>();
  const wrong = new Set<string>();
  eachSide(model, among, (key, nodes, b) => {
    const node = nodeOf.get(key);
    if (node === undefined) return;
    const block = model.blocks[b];
    if (block.stride > (cornerCount(block.vtkCellType) || block.stride)) wrong.add(block.name);
    if (!found.has(node)) found.set(node, { node, masters: [...nodes].sort((x, y) => x - y), weights: nodes.map(() => 1 / nodes.length), on: nodes.length === 2 ? "edge" : "face" });
  });
  if (wrong.size > 0) {
    throw new Error(`refine: cells of "${[...wrong].join('", "')}" have nodes on their edges and touch the cells being split. Linearize them first.`);
  }
  for (const t of kept) if (!found.has(t.node)) found.set(t.node, { ...t, on: t.masters.length === 2 ? "edge" : "face" });
  for (const t of found.values()) {
    const chained = t.masters.find((m) => found.has(m));
    if (chained !== undefined) throw new Error(`refine: node ${t.node} would hang on node ${chained}, which hangs itself.`);
  }
  return [...found.values()].sort((a, b) => a.node - b.node);
}
