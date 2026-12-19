/**
 * Thermal contact thin-layer emission (former roadmap item 109).
 *
 * The pinned ConvectionDiffusionApplication has no thermal-contact or mortar
 * condition (probe recorded in the roadmap), so a contact resistance R
 * between two touching parts is authored as a thin layer of cells with the
 * equivalent conductivity k = t / R. Assigning the Contact resistance
 * condition to part A (with partner B, thickness t and resistance R) makes
 * generation:
 *  1. find the faces A and B share (boundary faces of their volume cells, or
 *     their explicit surface/line elements, matched by node set),
 *  2. duplicate the interface into three coincident node groups: B's moved
 *     copies (B's cells are remapped onto them, t along the into-B normal),
 *     the layer's bottom nodes at A's interface, and the layer's top nodes at
 *     B's copies,
 *  3. fill the gap with layer cells (`Element3D4N` tets in 3D — a quad face
 *     becomes the standard 6-tet prism split — `Element2D4N` quads in 2D)
 *     in a sibling part `<A>ContactLayer`, and tie each layer node to its
 *     adjacent body node with a TEMPERATURE equality `LinearMasterSlaveConstraint`.
 *
 * Kratos' Convection-Diffusion elements read CONDUCTIVITY from nodes, so the
 * layer's own nodes are what let its material row (conductivity t/R, written
 * by the thermal builtin's materials hook) keep the blocks' conductivity
 * intact; sharing interface nodes would smear the layer value into A and B.
 * Refusals name the part pair.
 *
 * Pure module: no vscode / DOM imports. The input model is never mutated.
 */

import { EntityBlock, MdpaModel, SubModelPart } from "../parser/types";
import type { ConstraintBlock } from "../parser/constraintsParser";
import { VtkCellType } from "../parser/geometryMap";
import { decompositionFor } from "../parser/cellDecomposition";
import { collectIds, findSubModelPart, type IdSets } from "../parser/subModelPartExtract";
import { siblingPathFor } from "./emitLoadConditions";
import { dottedModelPart } from "./api";

export const CONTACT_LAYER_CONDITION = "contactResistance";
export const CONTACT_LAYER_SIBLING = "ContactLayer";

export interface ContactLayerRequest {
  smpPath: string;
  partnerPath: string;
  thickness: number;
  resistance: number;
  domainSize: 2 | 3;
}

export interface ContactLayerInfo {
  /** Slash path of the emitted layer part. */
  path: string;
  /** Dotted solver name of the layer part under `rootName`. */
  dottedPath: (rootName: string) => string;
  /** Equivalent conductivity t / R written into the layer's material row. */
  conductivity: number;
  faces: number;
  cells: number;
}

type V3 = [number, number, number];

const TET_FACES = [
  [0, 1, 2],
  [0, 3, 1],
  [1, 3, 2],
  [2, 3, 0],
];
const HEX_FACES = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];
const WEDGE_FACES = [
  [0, 2, 1],
  [3, 4, 5],
  [0, 1, 4, 3],
  [1, 2, 5, 4],
  [2, 0, 3, 5],
];
const PYRAMID_FACES = [
  [0, 3, 2, 1],
  [0, 1, 4],
  [1, 2, 4],
  [2, 3, 4],
  [3, 0, 4],
];
const TRI_EDGES = [
  [0, 1],
  [1, 2],
  [2, 0],
];
const QUAD_EDGES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
];

/** Local-corner faces of one cell row, or undefined for unsupported cell types. */
function cellFaces(block: EntityBlock, domainSize: 2 | 3): number[][] | undefined {
  const t = block.vtkCellType;
  const C = VtkCellType;
  if (domainSize === 3) {
    if (t === C.TRIANGLE || t === C.QUADRATIC_TRIANGLE) return [[0, 1, 2]];
    if (t === C.QUAD || t === C.QUADRATIC_QUAD || t === C.BIQUADRATIC_QUAD) return [[0, 1, 2, 3]];
    if (t === C.TETRA || t === C.QUADRATIC_TETRA) return TET_FACES;
    if (t === C.HEXAHEDRON || t === C.QUADRATIC_HEXAHEDRON || t === C.TRIQUADRATIC_HEXAHEDRON) return HEX_FACES;
    if (t === C.WEDGE || t === C.QUADRATIC_WEDGE) return WEDGE_FACES;
    if (t === C.PYRAMID || t === C.QUADRATIC_PYRAMID) return PYRAMID_FACES;
    return undefined;
  }
  if (t === C.LINE || t === C.QUADRATIC_EDGE) return [[0, 1]];
  if (t === C.TRIANGLE || t === C.QUADRATIC_TRIANGLE) return TRI_EDGES;
  if (t === C.QUAD || t === C.QUADRATIC_QUAD || t === C.BIQUADRATIC_QUAD) return QUAD_EDGES;
  return undefined;
}

interface PartFace {
  /** Node ids in the owning element's face order. */
  nodes: number[];
  /** The element contributing the face (for its attached centroid). */
  elementId: number;
  /** Connectivity corners of the contributing element. */
  corners: number[];
}

function faceKey(nodes: number[]): string {
  return [...nodes].sort((a, b) => a - b).join(",");
}

/** Boundary faces of a part: faces occurring once among its volume/surface cells. */
function boundaryFaces(model: MdpaModel, part: SubModelPart, domainSize: 2 | 3): Map<string, PartFace> {
  const sets: IdSets = { elements: new Set(), conditions: new Set(), geometries: new Set(), nodes: new Set() };
  collectIds(part, sets);
  const counts = new Map<string, number>();
  const faces = new Map<string, PartFace>();
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    const local = cellFaces(block, domainSize);
    if (!local) continue;
    const corners = decompositionFor(block.vtkCellType).corners || block.stride;
    for (let c = 0; c < block.count; c++) {
      if (!sets.elements.has(block.entityIds[c])) continue;
      const row: number[] = [];
      for (let k = 0; k < corners; k++) row.push(block.connectivity[c * block.stride + k]);
      for (const lf of local) {
        const nodes = lf.map((i) => row[i]);
        const key = faceKey(nodes);
        counts.set(key, (counts.get(key) ?? 0) + 1);
        if (!faces.has(key)) faces.set(key, { nodes, elementId: block.entityIds[c], corners: row });
      }
    }
  }
  const boundary = new Map<string, PartFace>();
  for (const [key, count] of counts) {
    if (count === 1) {
      const f = faces.get(key);
      if (f) boundary.set(key, f);
    }
  }
  return boundary;
}

function nodeIndex(model: MdpaModel): Map<number, number> {
  const m = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) m.set(model.nodeIds[i], i);
  return m;
}

function posOf(model: MdpaModel, index: Map<number, number>, id: number): V3 {
  const i = index.get(id);
  return i === undefined ? [0, 0, 0] : [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]];
}

function centroid(points: V3[]): V3 {
  const c: V3 = [0, 0, 0];
  for (const p of points) {
    c[0] += p[0];
    c[1] += p[1];
    c[2] += p[2];
  }
  const n = Math.max(1, points.length);
  return [c[0] / n, c[1] / n, c[2] / n];
}

/** Newell normal of a polygon face; [0,0,0] for a 2-point edge. */
function faceNormal(points: V3[]): V3 {
  const n: V3 = [0, 0, 0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const len = Math.hypot(n[0], n[1], n[2]);
  return len > 0 ? [n[0] / len, n[1] / len, n[2] / len] : [0, 0, 0];
}

function partCentroid(model: MdpaModel, index: Map<number, number>, part: SubModelPart): V3 {
  const sets: IdSets = { elements: new Set(), conditions: new Set(), geometries: new Set(), nodes: new Set() };
  collectIds(part, sets);
  const pts: V3[] = [];
  for (const id of sets.nodes) pts.push(posOf(model, index, id));
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    for (let c = 0; c < block.count; c++) {
      if (!sets.elements.has(block.entityIds[c])) continue;
      for (let k = 0; k < block.stride; k++) pts.push(posOf(model, index, block.connectivity[c * block.stride + k]));
    }
  }
  return centroid(pts);
}

function isAncestorOrSelf(ancestor: string, path: string): boolean {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

function lastSegment(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? path : path.slice(slash + 1);
}

/** Signed volume of a tet; the layer builder flips nodes until it is positive. */
function tetVolume(pts: V3[]): number {
  const [a, b, c, d] = pts;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  return (
    (u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0])) /
    6
  );
}

export function emitContactLayers(
  model: MdpaModel,
  requests: ContactLayerRequest[]
): { model: MdpaModel; layers: ContactLayerInfo[] } {
  const problems: string[] = [];
  const layers: ContactLayerInfo[] = [];
  let output = model;

  for (const req of requests) {
    const label = `Contact resistance between "${req.smpPath}" and "${req.partnerPath}"`;
    if (!(req.thickness > 0)) problems.push(`${label}: thickness must be greater than zero (got ${req.thickness}).`);
    if (!(req.resistance > 0)) problems.push(`${label}: resistance must be greater than zero (got ${req.resistance}).`);
    const partA = findSubModelPart(output, req.smpPath);
    const partB = findSubModelPart(output, req.partnerPath);
    if (!partA) {
      problems.push(`${label}: "${req.smpPath}" is not in this mesh.`);
      continue;
    }
    if (!partB) {
      problems.push(`${label}: partner "${req.partnerPath}" is not in this mesh.`);
      continue;
    }
    if (req.smpPath === req.partnerPath) {
      problems.push(`${label}: a part cannot form a contact layer with itself.`);
      continue;
    }
    if (problems.length > 0) continue;

    const index = nodeIndex(output);
    const facesA = boundaryFaces(output, partA, req.domainSize);
    const facesB = boundaryFaces(output, partB, req.domainSize);
    const shared: { key: string; a: PartFace; b: PartFace }[] = [];
    for (const [key, a] of facesA) {
      const b = facesB.get(key);
      if (b) shared.push({ key, a, b });
    }
    if (shared.length === 0) {
      problems.push(
        `${label}: the parts share no coincident faces, so no layer can be built (check the partner part and that the meshes touch conformally).`
      );
      continue;
    }

    // Into-B direction per face: towards B's attached-cell interior (the
    // contributing element's off-face nodes), else towards B's centroid.
    const bCentroid = partCentroid(output, index, partB);
    const nodeNormal = new Map<number, V3>();
    for (const { a, b } of shared) {
      const pts = a.nodes.map((id) => posOf(output, index, id));
      let normal = faceNormal(pts);
      const faceSet = new Set(a.nodes);
      const offFace = b.corners
        .filter((id) => !faceSet.has(id))
        .map((id) => posOf(output, index, id));
      const target = offFace.length > 0 ? centroid(offFace) : bCentroid;
      const fc = centroid(pts);
      const dir: V3 = [target[0] - fc[0], target[1] - fc[1], target[2] - fc[2]];
      const normalLen = Math.hypot(normal[0], normal[1], normal[2]);
      if (normalLen === 0) {
        // A 2D face is an edge: the Newell normal of two points vanishes, so
        // the into-B direction itself is the extrusion normal.
        const dirLen = Math.hypot(dir[0], dir[1], dir[2]);
        normal = dirLen > 0 ? [dir[0] / dirLen, dir[1] / dirLen, dir[2] / dirLen] : [0, 0, 0];
      } else if (normal[0] * dir[0] + normal[1] * dir[1] + normal[2] * dir[2] < 0) {
        normal = [-normal[0], -normal[1], -normal[2]];
      }
      for (const id of a.nodes) {
        const cur = nodeNormal.get(id) ?? [0, 0, 0];
        nodeNormal.set(id, [cur[0] + normal[0], cur[1] + normal[1], cur[2] + normal[2]]);
      }
    }
    for (const [id, n] of nodeNormal) {
      const len = Math.hypot(n[0], n[1], n[2]);
      if (len > 0) nodeNormal.set(id, [n[0] / len, n[1] / len, n[2] / len]);
    }

    // Duplicate the interface into three coincident node groups that stay
    // distinct: B's moved interface copies (the partner's own nodes), the
    // layer's bottom nodes (same positions as A's interface) and the layer's
    // top nodes (same positions as B's copies). Kratos' Convection-Diffusion
    // elements read CONDUCTIVITY from nodes, so sharing a node with A or B
    // would smear the layer material into the adjacent blocks; TEMPERATURE
    // constraints below tie each layer node to the adjacent body's node.
    let maxNode = 0;
    for (const id of output.nodeIds) maxNode = Math.max(maxNode, id);
    const copyOf = new Map<number, number>();
    const layerBottomOf = new Map<number, number>();
    const layerTopOf = new Map<number, number>();
    const newCoordsList: number[] = [];
    const newNodeIdsList: number[] = [];
    const addNewNode = (p: V3): number => {
      const nid = ++maxNode;
      newNodeIdsList.push(nid);
      newCoordsList.push(p[0], p[1], p[2]);
      return nid;
    };
    for (const id of nodeNormal.keys()) {
      const p = posOf(output, index, id);
      const n = nodeNormal.get(id) ?? [0, 0, 0];
      const moved: V3 = [p[0] + n[0] * req.thickness, p[1] + n[1] * req.thickness, p[2] + n[2] * req.thickness];
      const bCopy = addNewNode(moved);
      copyOf.set(id, bCopy);
      layerBottomOf.set(id, addNewNode(p));
      layerTopOf.set(bCopy, addNewNode(moved));
    }
    const copyIndex = new Map<number, number>();
    newNodeIdsList.forEach((nid, at) => copyIndex.set(nid, at));
    const posWithCopies = (id: number): V3 => {
      const at = copyIndex.get(id);
      if (at === undefined) return posOf(output, index, id);
      return [newCoordsList[at * 3], newCoordsList[at * 3 + 1], newCoordsList[at * 3 + 2]];
    };

    // Remap B's entities onto the copies; every other entity keeps its nodes.
    const setsB: IdSets = { elements: new Set(), conditions: new Set(), geometries: new Set(), nodes: new Set() };
    collectIds(partB, setsB);
    const remapSet = (kind: string) =>
      kind === "Elements" ? setsB.elements : kind === "Conditions" ? setsB.conditions : setsB.geometries;
    let blocks = output.blocks.map((block) => {
      const keep = remapSet(block.kind);
      let touched = false;
      const connectivity = Int32Array.from(block.connectivity);
      for (let c = 0; c < block.count && !touched; c++) {
        if (!keep.has(block.entityIds[c])) continue;
        for (let k = 0; k < block.stride; k++) {
          if (copyOf.has(connectivity[c * block.stride + k])) touched = true;
        }
      }
      if (!touched) return block;
      for (let c = 0; c < block.count; c++) {
        if (!keep.has(block.entityIds[c])) continue;
        for (let k = 0; k < block.stride; k++) {
          const at = c * block.stride + k;
          const copy = copyOf.get(connectivity[at]);
          if (copy !== undefined) connectivity[at] = copy;
        }
      }
      return { ...block, connectivity };
    });

    // Layer cells.
    let maxEntity = 0;
    for (const block of output.blocks) for (const e of block.entityIds) maxEntity = Math.max(maxEntity, e);
    const layerTets: number[][] = [];
    const layerQuads: number[][] = [];
    const orientTet = (tet: number[]): number[] =>
      tetVolume(tet.map(posWithCopies)) < 0 ? [tet[0], tet[1], tet[3], tet[2]] : tet;
    for (const { a } of shared) {
      const bottom = a.nodes.map((id) => layerBottomOf.get(id)!);
      const top = a.nodes.map((id) => layerTopOf.get(copyOf.get(id)!)!);
      if (req.domainSize === 3 && bottom.length === 3) {
        const [a0, b0, c0] = bottom;
        const [a1, b1, c1] = top;
        layerTets.push(orientTet([a0, b0, c0, a1]), orientTet([b0, c0, a1, b1]), orientTet([c0, a1, b1, c1]));
      } else if (req.domainSize === 3 && bottom.length === 4) {
        const [a0, b0, c0, d0] = bottom;
        const [a1, b1, c1, d1] = top;
        // 6-tet split of the prism around diagonal a0-c1.
        layerTets.push(
          orientTet([a0, b0, c0, c1]),
          orientTet([a0, c0, d0, c1]),
          orientTet([a0, d0, d1, c1]),
          orientTet([a0, d1, a1, c1]),
          orientTet([a0, a1, b1, c1]),
          orientTet([a0, b1, b0, c1]),
        );
      } else if (req.domainSize === 2 && bottom.length === 2) {
        let quad = [bottom[0], bottom[1], top[1], top[0]];
        const pts = quad.map(posWithCopies);
        let twiceArea = 0;
        for (let i = 0; i < 4; i++) {
          const a = pts[i], b = pts[(i + 1) % 4];
          twiceArea += a[0] * b[1] - b[0] * a[1];
        }
        if (twiceArea < 0) quad = [quad[0], quad[3], quad[2], quad[1]];
        layerQuads.push(quad);
      } else {
        problems.push(`${label}: a ${bottom.length}-node face is not supported by the thin-layer route.`);
      }
    }
    if (problems.length > 0) continue;

    const layerCells = req.domainSize === 3 ? layerTets : layerQuads;
    const layerIds = layerCells.map(() => ++maxEntity);
    const layerBlock: EntityBlock = {
      kind: "Elements",
      name: req.domainSize === 3 ? "Element3D4N" : "Element2D4N",
      vtkCellType: req.domainSize === 3 ? 10 : 9,
      count: layerCells.length,
      stride: req.domainSize === 3 ? 4 : 4,
      entityIds: Int32Array.from(layerIds),
      propertyIds: Int32Array.from(layerIds.map(() => 0)),
      connectivity: Int32Array.from(layerCells.flat()),
    };
    blocks = [...blocks, layerBlock];

    // Nodal fields: duplicated nodes copy their originals' rows.
    const fields = output.fields.map((f) => {
      if (f.kind !== "Nodal") return f;
      const rowOf = new Map<number, number>();
      f.ids.forEach((id, i) => rowOf.set(id, i));
      const extraIds: number[] = [];
      const extraValues: number[] = [];
      const extraFixed: number[] = [];
      for (const [orig, copy] of copyOf) {
        const row = rowOf.get(orig);
        if (row === undefined) continue;
        const bottom = layerBottomOf.get(orig)!;
        const top = layerTopOf.get(copy)!;
        for (const id of [copy, bottom, top]) {
          extraIds.push(id);
          for (let k = 0; k < f.components; k++) extraValues.push(f.values[row * f.components + k]);
          extraFixed.push(f.fixed ? f.fixed[row] : 0);
        }
      }
      if (extraIds.length === 0) return f;
      return {
        ...f,
        ids: Int32Array.from([...f.ids, ...extraIds]),
        values: Float64Array.from([...f.values, ...extraValues]),
        ...(f.fixed ? { fixed: Uint8Array.from([...f.fixed, ...extraFixed]) } : {}),
      };
    });

    // SubModelPart node lists: B's subtree (and the B-side ancestors below
    // the lowest common ancestor with A) swap originals for copies.
    const lcaDepth = (a: string, b: string): number => {
      const as = a.split("/");
      const bs = b.split("/");
      let d = 0;
      while (d < as.length && d < bs.length && as[d] === bs[d]) d++;
      return d;
    };
    const depth = req.partnerPath.split("/").length;
    const swapBelow = lcaDepth(req.smpPath, req.partnerPath);
    const swapTree = (part: SubModelPart): SubModelPart => {
      const partDepth = part.path.split("/").length;
      const swap = isAncestorOrSelf(req.partnerPath, part.path) || (partDepth > swapBelow && partDepth < depth && isAncestorOrSelf(part.path, req.partnerPath));
      return {
        ...part,
        nodeIds: swap
          ? Int32Array.from([...part.nodeIds].map((id) => copyOf.get(id) ?? id))
          : part.nodeIds,
        children: part.children.map(swapTree),
      };
    };
    let parts = output.subModelParts.map(swapTree);

    const layerPath = siblingPathFor(req.smpPath, CONTACT_LAYER_SIBLING);
    const layerNodeIds = new Set<number>();
    for (const cell of layerCells) for (const id of cell) layerNodeIds.add(id);
    const layerPart: SubModelPart = {
      name: lastSegment(layerPath),
      nodeIds: Int32Array.from([...layerNodeIds].sort((x, y) => x - y)),
      elementIds: Int32Array.from(layerIds),
      conditionIds: new Int32Array(0),
      geometryIds: new Int32Array(0),
      constraintIds: new Int32Array(0),
      path: layerPath,
      children: [],
    };
    const parentPath = layerPath.includes("/") ? layerPath.slice(0, layerPath.lastIndexOf("/")) : "";
    const insertUnder = (tree: SubModelPart[], at: string): SubModelPart[] => {
      if (at === "") return [...tree, layerPart];
      return tree.map((p) => (p.path === at ? { ...p, children: [...p.children, layerPart] } : { ...p, children: insertUnder(p.children, at) }));
    };
    parts = insertUnder(parts, parentPath);

    // Tie the layer's bottom nodes to A's interface and its top nodes to B's
    // moved copies with TEMPERATURE equality constraints (same-variable block,
    // so no mixed-variable reader repair is needed).
    let maxConstraint = 0;
    for (const block of output.constraints ?? []) {
      for (const row of block.rows) if (row.kind === "linear") maxConstraint = Math.max(maxConstraint, row.id);
    }
    const constraintRows: ConstraintBlock["rows"] = [];
    for (const id of nodeNormal.keys()) {
      const bCopy = copyOf.get(id)!;
      constraintRows.push(
        { kind: "linear", id: ++maxConstraint, constant: 0, weights: [1], slaveIds: [layerBottomOf.get(id)!], masterIds: [id] },
        { kind: "linear", id: ++maxConstraint, constant: 0, weights: [1], slaveIds: [layerTopOf.get(bCopy)!], masterIds: [bCopy] }
      );
    }
    let constraintBlocks: ConstraintBlock[] = output.constraints ? [...output.constraints] : [];
    const temperatureBlock = constraintBlocks.findIndex(
      (b) => b.name === "LinearMasterSlaveConstraint" && b.variables.length === 2 && b.variables.every((v) => v === "TEMPERATURE")
    );
    if (temperatureBlock >= 0) {
      constraintBlocks = constraintBlocks.map((b, i) => (i === temperatureBlock ? { ...b, rows: [...b.rows, ...constraintRows] } : b));
    } else {
      constraintBlocks = [...constraintBlocks, { name: "LinearMasterSlaveConstraint", variables: ["TEMPERATURE", "TEMPERATURE"], rows: constraintRows }];
    }

    output = {
      ...output,
      nodeCount: output.nodeCount + newNodeIdsList.length,
      nodeIds: Int32Array.from([...output.nodeIds, ...newNodeIdsList]),
      coords: Float32Array.from([...output.coords, ...newCoordsList]),
      blocks,
      fields,
      subModelParts: parts,
      constraints: constraintBlocks,
    };
    layers.push({
      path: layerPath,
      dottedPath: (rootName: string) => dottedModelPart(rootName, layerPath),
      conductivity: req.thickness / req.resistance,
      faces: shared.length,
      cells: layerCells.length,
    });
  }

  if (problems.length > 0) {
    throw new Error(`The contact resistance layer cannot be built, so no case files were written:\n- ${[...new Set(problems)].join("\n- ")}`);
  }
  return { model: output, layers };
}

/** The sibling path the layer of `smpPath` lands at (shared with the materials hook). */
export function contactLayerPath(smpPath: string): string {
  return siblingPathFor(smpPath, CONTACT_LAYER_SIBLING);
}
