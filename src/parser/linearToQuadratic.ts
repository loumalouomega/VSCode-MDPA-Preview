/**
 * Transforms a linear mesh into a quadratic one by inserting mid-edge nodes
 * ("serendipity" refinement): Triangle2D3 → Triangle2D6, Tetrahedra3D4 →
 * Tetrahedra3D10, Hexahedra3D8 → Hexahedra3D20, Line2 → Line3, etc.
 *
 * Pure module: no vscode / DOM / vtk.js imports so it stays Node-testable —
 * mirroring subModelPartExtract.ts / meshQuality.ts.
 *
 * MDPA connectivity is id-based, so corner node ids are preserved verbatim; one
 * new node is created at the midpoint of every unique mesh edge (shared edges
 * are welded so adjacent cells reference the same mid node) and appended to each
 * cell's connectivity in the VTK/Kratos-canonical edge order. Cells whose type
 * has no quadratic counterpart (or that are already quadratic) are copied
 * unchanged and reported in `skippedBlocks`.
 */

import { EntityBlock, FieldData, MdpaModel, SubModelPart } from "./types";
import { VtkCellType } from "./geometryMap";
import { nodeIndexMap } from "./writers/writerCommon";
import { carryFieldMeta } from "./fieldDimensions";
import { maxOf } from "./arrayExtent";
import { freeQuietly, isWasmFault, loadMdpaWasm, retireMdpaWasm } from "./mdpaWasm";

const C = VtkCellType;

/** Linear VTK cell type → its quadratic (mid-edge-only) counterpart. */
const LINEAR_TO_QUADRATIC: Record<number, number> = {
  [C.LINE]: C.QUADRATIC_EDGE,
  [C.TRIANGLE]: C.QUADRATIC_TRIANGLE,
  [C.QUAD]: C.QUADRATIC_QUAD,
  [C.TETRA]: C.QUADRATIC_TETRA,
  [C.HEXAHEDRON]: C.QUADRATIC_HEXAHEDRON,
  [C.WEDGE]: C.QUADRATIC_WEDGE,
  [C.PYRAMID]: C.QUADRATIC_PYRAMID,
};

// Edge tables (local corner indices). The edge ORDER is the quadratic mid-edge
// node order VTK/Kratos expect, so these are defined fresh here rather than
// reusing planeCut.ts's cut-only (order-agnostic) tables.
const LINE_EDGES = [[0, 1]];
const TRIANGLE_EDGES = [[0, 1], [1, 2], [2, 0]];
const QUAD_EDGES = [[0, 1], [1, 2], [2, 3], [3, 0]];
const TET_EDGES = [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]];
const HEX_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0], // bottom ring
  [4, 5], [5, 6], [6, 7], [7, 4], // top ring
  [0, 4], [1, 5], [2, 6], [3, 7], // verticals
];
const WEDGE_EDGES = [
  [0, 1], [1, 2], [2, 0], // bottom triangle
  [3, 4], [4, 5], [5, 3], // top triangle
  [0, 3], [1, 4], [2, 5], // verticals
];
const PYRAMID_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0], // base
  [0, 4], [1, 4], [2, 4], [3, 4], // to apex
];

function edgesFor(linearType: number): number[][] | undefined {
  switch (linearType) {
    case C.LINE:
      return LINE_EDGES;
    case C.TRIANGLE:
      return TRIANGLE_EDGES;
    case C.QUAD:
      return QUAD_EDGES;
    case C.TETRA:
      return TET_EDGES;
    case C.HEXAHEDRON:
      return HEX_EDGES;
    case C.WEDGE:
      return WEDGE_EDGES;
    case C.PYRAMID:
      return PYRAMID_EDGES;
    default:
      return undefined;
  }
}

/** Bump the trailing node-count token: Element2D3N→Element2D6N, Triangle2D3→Triangle2D6. */
function renameToNodeCount(name: string, newCount: number): string {
  return name.replace(/(\d+)(N?)$/, (_m, _n, n) => `${newCount}${n}`);
}

export interface LinearToQuadraticResult {
  /** Fresh model with mid-edge nodes inserted (input is never mutated). */
  model: MdpaModel;
  /** Total cells widened to quadratic. */
  convertedCells: number;
  /** New mid-edge nodes created. */
  addedNodes: number;
  /** Ids of the new mid-edge nodes (for highlighting them in the preview). */
  addedNodeIds: number[];
  /** Names of blocks left unchanged (no quadratic counterpart / already quadratic). */
  skippedBlocks: string[];
}

/**
 * The mid-edge insertion, before fields and SubModelParts: per block the new
 * connectivity (`undefined` = block left as is), and the new nodes in creation
 * order with their sorted parents and midpoint coordinates.
 */
interface EdgeKernel {
  connectivity: (Int32Array | undefined)[];
  newIds: Int32Array;
  /** `(lo, hi)` per new node, flattened. */
  parents: Int32Array;
  /** xyz per new node, already rounded to float32 as the model stores it. */
  midCoords: Float32Array;
}

function quadraticTarget(block: EntityBlock): number | undefined {
  const quadType = block.vtkCellType !== undefined ? LINEAR_TO_QUADRATIC[block.vtkCellType] : undefined;
  return quadType !== undefined && edgesFor(block.vtkCellType!) !== undefined ? quadType : undefined;
}

function edgeKernelTs(model: MdpaModel, nextId: number): EdgeKernel {
  const idx = nodeIndexMap(model);
  const edgeMid = new Map<string, number>(); // "lo:hi" → mid node id
  const newIds: number[] = [];
  const parents: number[] = [];
  const mids: number[] = [];

  const midNodeFor = (a: number, b: number): number => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo}:${hi}`;
    const seen = edgeMid.get(key);
    if (seen !== undefined) return seen;
    const id = nextId++;
    edgeMid.set(key, id);
    newIds.push(id);
    parents.push(lo, hi);
    // Midpoint of the two endpoints (linear/straight-edge placement).
    // A missing node id (or a short coords array) reads `undefined` in JS,
    // whose `undefined + number` NaN carries a V8-specific payload that
    // `Float32Array.from` preserves (0xfff7ffff) instead of the canonical
    // 0x7fc00000 the Rust kernel emits. Normalize to `Number.NaN` so the
    // oracle and the WASM kernel agree bit-for-bit.
    const ra = idx.get(a);
    const rb = idx.get(b);
    for (let k = 0; k < 3; k++) {
      const va = ra === undefined ? undefined : model.coords[ra * 3 + k];
      const vb = rb === undefined ? undefined : model.coords[rb * 3 + k];
      mids.push(va === undefined || vb === undefined ? Number.NaN : (va + vb) / 2);
    }
    return id;
  };

  const connectivity = model.blocks.map((block) => {
    if (quadraticTarget(block) === undefined) return undefined;
    const edges = edgesFor(block.vtkCellType!)!;
    const corners = block.stride;
    const newStride = corners + edges.length;
    const out = new Int32Array(block.count * newStride);
    for (let c = 0; c < block.count; c++) {
      const src = c * corners;
      const dst = c * newStride;
      for (let k = 0; k < corners; k++) out[dst + k] = block.connectivity[src + k];
      for (let e = 0; e < edges.length; e++) {
        out[dst + corners + e] = midNodeFor(block.connectivity[src + edges[e][0]], block.connectivity[src + edges[e][1]]);
      }
    }
    return out;
  });
  return {
    connectivity,
    newIds: Int32Array.from(newIds),
    parents: Int32Array.from(parents),
    midCoords: Float32Array.from(mids),
  };
}

/**
 * The same kernel in the Rust/WASM crate (roadmap item 87, Phase 3b), or
 * `undefined` when it is not built or a block is too short for its declared
 * count (the TS reads `undefined` there, which only it reproduces).
 */
function edgeKernelWasm(model: MdpaModel, nextId: number): EdgeKernel | undefined {
  const Builder = loadMdpaWasm()?.WasmQuadraticBuilder;
  if (!Builder) return undefined;
  if (nextId > 0x7fffffff || model.blocks.some((b) => quadraticTarget(b) !== undefined && b.connectivity.length < b.count * b.stride)) {
    return undefined;
  }
  const builder = new Builder(model.nodeIds, model.nodeCount, model.coords, nextId);
  try {
    const connectivity = model.blocks.map((block) =>
      quadraticTarget(block) === undefined
        ? undefined
        : builder.convertBlock(block.vtkCellType!, block.connectivity, block.count, block.stride)
    );
    return { connectivity, newIds: builder.newIds(), parents: builder.parents(), midCoords: builder.midCoords() };
  } finally {
    freeQuietly(builder);
  }
}

export function linearToQuadratic(model: MdpaModel): LinearToQuadraticResult {
  const nextId = model.nodeCount > 0 ? maxOf(model.nodeIds) + 1 : 1;
  let kernel: EdgeKernel | undefined;
  try {
    kernel = edgeKernelWasm(model, nextId);
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
  }
  return finishQuadratic(model, kernel ?? edgeKernelTs(model, nextId));
}

/** `linearToQuadratic` with the TypeScript edge kernel: test oracle and fallback. */
export function linearToQuadraticTs(model: MdpaModel): LinearToQuadraticResult {
  const nextId = model.nodeCount > 0 ? maxOf(model.nodeIds) + 1 : 1;
  return finishQuadratic(model, edgeKernelTs(model, nextId));
}

function finishQuadratic(model: MdpaModel, kernel: EdgeKernel): LinearToQuadraticResult {
  let convertedCells = 0;
  const skippedBlocks: string[] = [];
  const blocks: EntityBlock[] = model.blocks.map((block, b) => {
    const connectivity = kernel.connectivity[b];
    const quadType = quadraticTarget(block);
    if (connectivity === undefined || quadType === undefined) {
      skippedBlocks.push(block.name);
      return block; // copied by reference; never mutated below
    }
    const newStride = block.stride + edgesFor(block.vtkCellType!)!.length;
    convertedCells += block.count;
    return {
      kind: block.kind,
      name: renameToNodeCount(block.name, newStride),
      vtkCellType: quadType,
      count: block.count,
      stride: newStride,
      entityIds: block.entityIds,
      propertyIds: block.propertyIds,
      connectivity,
    };
  });

  const added = kernel.newIds.length;
  const nodeIdArr = new Int32Array(model.nodeIds.length + added);
  nodeIdArr.set(model.nodeIds, 0);
  nodeIdArr.set(kernel.newIds, model.nodeIds.length);
  const coordArr = new Float32Array(model.coords.length + kernel.midCoords.length);
  coordArr.set(model.coords, 0);
  coordArr.set(kernel.midCoords, model.coords.length);
  const { newIds, parents } = kernel;

  // Nodal fields gain interpolated values at mid nodes whose BOTH parents carry
  // the field; elemental/conditional fields are unchanged (entity ids untouched).
  const fields: FieldData[] = model.fields.map((field) => {
    if (field.kind !== "Nodal") return field;
    const comps = field.components;
    const rowOf = new Map<number, number>(); // last record wins, as before
    for (let i = 0; i < field.ids.length; i++) rowOf.set(field.ids[i], i);
    const extraIds: number[] = [];
    const extraVals: number[] = [];
    for (let n = 0; n < added; n++) {
      const ra = rowOf.get(parents[2 * n]);
      const rb = rowOf.get(parents[2 * n + 1]);
      if (ra === undefined || rb === undefined) continue;
      extraIds.push(newIds[n]);
      for (let k = 0; k < comps; k++) {
        extraVals.push((field.values[ra * comps + k] + field.values[rb * comps + k]) / 2);
      }
    }
    if (extraIds.length === 0) return field;

    const ids = new Int32Array(field.ids.length + extraIds.length);
    ids.set(field.ids, 0);
    ids.set(extraIds, field.ids.length);
    const values = new Float64Array(field.values.length + extraVals.length);
    values.set(field.values, 0);
    values.set(extraVals, field.values.length);
    // `fixed` (is_fixed) only applies to originally-listed nodes; mid nodes are free.
    const fixed = field.fixed
      ? (() => {
          const f = new Uint8Array(ids.length);
          f.set(field.fixed, 0);
          return f;
        })()
      : undefined;
    return carryFieldMeta(field, { kind: field.kind, variable: field.variable, components: comps, ids, values, fixed });
  });

  // Extend SubModelPart node lists with mid nodes of fully-enclosed edges.
  const augmentPart = (part: SubModelPart): SubModelPart => {
    const owned = new Set<number>(part.nodeIds);
    const extra: number[] = [];
    for (let n = 0; n < added; n++) {
      if (owned.has(parents[2 * n]) && owned.has(parents[2 * n + 1])) extra.push(newIds[n]);
    }
    const partNodeIds =
      extra.length === 0
        ? part.nodeIds
        : (() => {
            const arr = new Int32Array(part.nodeIds.length + extra.length);
            arr.set(part.nodeIds, 0);
            arr.set(extra, part.nodeIds.length);
            return arr;
          })();
    return {
      name: part.name,
      nodeIds: partNodeIds,
      elementIds: part.elementIds,
      conditionIds: part.conditionIds,
      geometryIds: part.geometryIds,
      constraintIds: part.constraintIds,
      path: part.path,
      children: part.children.map(augmentPart),
    };
  };

  return {
    model: {
      nodeCount: nodeIdArr.length,
      nodeIds: nodeIdArr,
      coords: coordArr,
      blocks,
      subModelParts: model.subModelParts.map(augmentPart),
      meta: model.meta,
      properties: model.properties,
      // Global SPECS ride along — values recompute from the current fields on
      // read (see globalReduce.ts), so carrying them is always fresh.
      globals: model.globals,
      // Carried untouched: every existing node keeps its id and only mid-edge
      // nodes are added, so nothing a constraint names has moved or gone.
      constraints: model.constraints,
      fields,
      diagnostics: [],
      is3D: model.is3D,
      bounds: model.bounds, // midpoints lie within the existing extent
    },
    convertedCells,
    addedNodes: added,
    addedNodeIds: Array.from(newIds),
    skippedBlocks,
  };
}
