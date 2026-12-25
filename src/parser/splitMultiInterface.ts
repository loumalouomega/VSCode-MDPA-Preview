/**
 * Multi-part interface splitting (roadmap item 138).
 *
 * Splits every shared boundary between a list of SubModelParts (or `"all"`) in
 * one pass, natively so every non-duplicated node ID, every original element ID,
 * every Property ID, and every SubModelPart survives untouched.
 *
 * - A node touched by `k >= 2` selected parts gets `k` copies (one per part),
 *   so a centre node shared by 8 parts becomes 8 distinct nodes.
 * - Each shared face (volume) or edge (surface) creates a named interface
 *   SubModelPart `Interface_<partA>_<partB>` (and zero-thickness cohesive
 *   elements by default: triangle->wedge, quad->hex, line->quad).
 * - Overlapping parts or parts sharing no faces are named and refused.
 */

import { EntityBlock, MdpaModel, SubModelPart } from "./types";
import { VtkCellType } from "./geometryMap";
import { cellCategory, cornerCount, nodeIndexMap, volumeFaces } from "./writers/writerCommon";
import { findSubModelPart } from "./subModelPartExtract";

export interface SplitMultiInterfaceParams {
  /** SubModelPart paths to split between, or `"all"` for every top-level part with elements. */
  parts: string[] | "all";
  /** Insert zero-thickness cohesive interface elements on every shared boundary (default true). */
  addCohesive?: boolean;
}

export interface InterfaceSummary {
  name: string;
  partA: string;
  partB: string;
  facetCount: number;
  /** Total area (3D faces) or length (2D edges) of the interface. */
  area: number;
  elementIds: number[];
}

export interface SplitMultiInterfaceResult {
  model: MdpaModel;
  interfaces: InterfaceSummary[];
  duplicatedNodes: number;
  cohesiveCells: number;
  summary: string;
}

function collectSubtreeElementIds(part: SubModelPart, out: Set<number>): void {
  for (const id of part.elementIds) out.add(id);
  for (const c of part.children) collectSubtreeElementIds(c, out);
}

function polygonArea3D(pts: number[][]): number {
  if (pts.length === 2) {
    return Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]);
  }
  let area = 0;
  const p0 = pts[0];
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = [pts[i][0] - p0[0], pts[i][1] - p0[1], pts[i][2] - p0[2]];
    const b = [pts[i + 1][0] - p0[0], pts[i + 1][1] - p0[1], pts[i + 1][2] - p0[2]];
    const cx = a[1] * b[2] - a[2] * b[1];
    const cy = a[2] * b[0] - a[0] * b[2];
    const cz = a[0] * b[1] - a[1] * b[0];
    area += 0.5 * Math.hypot(cx, cy, cz);
  }
  return area;
}

function facetKey(nodes: number[]): string {
  return [...nodes].sort((a, b) => a - b).join(",");
}

function cellFacets(vtkCellType: number, corners: number[]): number[][] {
  const vf = volumeFaces(vtkCellType);
  if (vf) return vf.map((f) => f.map((i) => corners[i]));
  if (cellCategory(vtkCellType) === "surface") {
    return corners.map((id, i) => [id, corners[(i + 1) % corners.length]]);
  }
  return [];
}

function sanitizePartName(name: string): string {
  return name.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "Part";
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}\0${b}` : `${b}\0${a}`;
}

export function splitMultiInterface(
  model: MdpaModel,
  params: SplitMultiInterfaceParams
): SplitMultiInterfaceResult {
  const addCohesive = params.addCohesive !== false;

  // 1. Resolve target parts.
  const targetNames: string[] = [];
  if (params.parts === "all") {
    for (const p of model.subModelParts) {
      const ids = new Set<number>();
      collectSubtreeElementIds(p, ids);
      if (ids.size > 0) targetNames.push(p.name);
    }
  } else {
    for (const raw of params.parts) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const found = findSubModelPart(model, trimmed);
      if (!found) {
        throw new Error(`SubModelPart "${trimmed}" not found.`);
      }
      if (!targetNames.includes(found.name)) targetNames.push(found.name);
    }
  }
  targetNames.sort();
  if (targetNames.length < 2) {
    throw new Error(
      `splitInterface needs at least two SubModelParts with elements (got ${targetNames.length}: ${targetNames.join(", ") || "none"}).`
    );
  }

  // 2. Map every element id to its owning target part; refuse overlaps.
  const elemToPart = new Map<number, string>();
  const partElements = new Map<string, Set<number>>();
  for (const name of targetNames) {
    const part = findSubModelPart(model, name)!;
    const ids = new Set<number>();
    collectSubtreeElementIds(part, ids);
    partElements.set(name, ids);
    for (const eid of ids) {
      const existing = elemToPart.get(eid);
      if (existing && existing !== name) {
        throw new Error(
          `SubModelParts "${existing}" and "${name}" overlap on element ${eid}. ` +
            `Parts must be disjoint before splitting interfaces.`
        );
      }
      elemToPart.set(eid, name);
    }
  }

  // 3. Collect facets across target elements and find node->parts membership.
  interface FacetSide {
    part: string;
    nodes: number[];
  }
  const facets = new Map<string, FacetSide[]>();
  const nodeToParts = new Map<number, Set<string>>();

  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    const nc = cornerCount(block.vtkCellType);
    for (let c = 0; c < block.count; c++) {
      const eid = block.entityIds[c];
      const part = elemToPart.get(eid);
      if (!part) continue;
      const off = c * block.stride;
      const corners = Array.from(block.connectivity.subarray(off, off + nc));
      for (const nid of corners) {
        let s = nodeToParts.get(nid);
        if (!s) {
          s = new Set();
          nodeToParts.set(nid, s);
        }
        s.add(part);
      }
      for (const f of cellFacets(block.vtkCellType ?? -1, corners)) {
        const key = facetKey(f);
        let list = facets.get(key);
        if (!list) {
          list = [];
          facets.set(key, list);
        }
        list.push({ part, nodes: f });
      }
    }
  }

  // 4. Collect inter-part shared facets.
  interface SharedFacet {
    partA: string;
    partB: string;
    nodes: number[]; // ordered consistently as side A's facet
  }
  const sharedFacets = new Map<string, SharedFacet[]>();
  let totalShared = 0;
  for (const sides of facets.values()) {
    if (sides.length !== 2) continue;
    const [s0, s1] = sides;
    if (s0.part === s1.part) continue;
    const [a, b] = s0.part < s1.part ? [s0, s1] : [s1, s0];
    const pk = pairKey(a.part, b.part);
    let list = sharedFacets.get(pk);
    if (!list) {
      list = [];
      sharedFacets.set(pk, list);
    }
    list.push({ partA: a.part, partB: b.part, nodes: a.nodes });
    totalShared++;
  }
  if (totalShared === 0) {
    throw new Error(
      `No shared faces found between SubModelParts: ${targetNames.join(", ")}.`
    );
  }

  // 5. Duplicate nodes shared by >= 2 parts: first part (sorted) keeps original id.
  const nIdx = nodeIndexMap(model);
  let maxNodeId = 0;
  for (let i = 0; i < model.nodeCount; i++) {
    if (model.nodeIds[i] > maxNodeId) maxNodeId = model.nodeIds[i];
  }
  const extraNodeIds: number[] = [];
  const extraCoords: number[] = [];
  const remapByPart = new Map<string, Map<number, number>>();
  for (const name of targetNames) remapByPart.set(name, new Map());

  let duplicatedNodes = 0;
  for (const [nid, partsSet] of nodeToParts.entries()) {
    if (partsSet.size < 2) continue;
    const sorted = [...partsSet].sort();
    const origIdx = nIdx.get(nid);
    if (origIdx === undefined) continue;
    const x = model.coords[origIdx * 3];
    const y = model.coords[origIdx * 3 + 1];
    const z = model.coords[origIdx * 3 + 2];
    remapByPart.get(sorted[0])!.set(nid, nid);
    for (let k = 1; k < sorted.length; k++) {
      const newId = ++maxNodeId;
      extraNodeIds.push(newId);
      extraCoords.push(x, y, z);
      remapByPart.get(sorted[k])!.set(nid, newId);
      duplicatedNodes++;
    }
  }

  const nodeIds = new Int32Array(model.nodeCount + extraNodeIds.length);
  nodeIds.set(model.nodeIds, 0);
  nodeIds.set(extraNodeIds, model.nodeCount);
  const coords = new Float32Array(model.coords.length + extraCoords.length);
  coords.set(model.coords, 0);
  coords.set(extraCoords, model.coords.length);

  // 6. Rewrite element connectivity using each part's node copies; original element ids stay untouched.
  let maxElemId = 0;
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    for (let c = 0; c < block.count; c++) {
      if (block.entityIds[c] > maxElemId) maxElemId = block.entityIds[c];
    }
  }

  const blocks: EntityBlock[] = model.blocks.map((block) => {
    if (block.kind !== "Elements") return block;
    const conn = new Int32Array(block.connectivity);
    for (let c = 0; c < block.count; c++) {
      const part = elemToPart.get(block.entityIds[c]);
      if (!part) continue;
      const remap = remapByPart.get(part)!;
      const off = c * block.stride;
      for (let k = 0; k < block.stride; k++) {
        const mapped = remap.get(conn[off + k]);
        if (mapped !== undefined) conn[off + k] = mapped;
      }
    }
    return { ...block, connectivity: conn };
  });

  // 7. Build zero-thickness cohesive interface elements and SubModelParts.
  const cohesiveByType = new Map<
    number,
    { vtkCellType: number; kratosName: string; stride: number; eids: number[]; pids: number[]; conn: number[] }
  >();
  const interfaces: InterfaceSummary[] = [];
  const interfaceParts: SubModelPart[] = [];
  let cohesiveCells = 0;

  const ensureCohesiveBlock = (nFacet: number) => {
    let vtkCellType: number;
    let kratosName: string;
    if (nFacet === 3) {
      vtkCellType = VtkCellType.WEDGE;
      kratosName = "Interface3D6N";
    } else if (nFacet === 4) {
      vtkCellType = VtkCellType.HEXAHEDRON;
      kratosName = "Interface3D8N";
    } else {
      vtkCellType = VtkCellType.QUAD;
      kratosName = "Interface2D4N";
    }
    let entry = cohesiveByType.get(vtkCellType);
    if (!entry) {
      entry = { vtkCellType, kratosName, stride: nFacet * 2, eids: [], pids: [], conn: [] };
      cohesiveByType.set(vtkCellType, entry);
    }
    return entry;
  };

  const sortedPairKeys = [...sharedFacets.keys()].sort();
  for (const pk of sortedPairKeys) {
    const list = sharedFacets.get(pk)!;
    const { partA, partB } = list[0];
    const remapA = remapByPart.get(partA)!;
    const remapB = remapByPart.get(partB)!;
    const intName = `Interface_${sanitizePartName(partA)}_${sanitizePartName(partB)}`;
    const eids: number[] = [];
    const nodeSet = new Set<number>();
    let area = 0;

    for (const f of list) {
      const pts = f.nodes.map((nid) => {
        const i = nIdx.get(nid)!;
        return [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]];
      });
      area += polygonArea3D(pts);
      const aNodes = f.nodes.map((nid) => remapA.get(nid) ?? nid);
      const bNodes = f.nodes.map((nid) => remapB.get(nid) ?? nid);
      for (const id of aNodes) nodeSet.add(id);
      for (const id of bNodes) nodeSet.add(id);
      if (addCohesive) {
        const newEid = ++maxElemId;
        const blk = ensureCohesiveBlock(f.nodes.length);
        blk.eids.push(newEid);
        blk.pids.push(0);
        if (f.nodes.length === 2) {
          blk.conn.push(aNodes[0], aNodes[1], bNodes[1], bNodes[0]);
        } else {
          blk.conn.push(...aNodes, ...bNodes);
        }
        eids.push(newEid);
        cohesiveCells++;
      }
    }
    interfaces.push({
      name: intName,
      partA,
      partB,
      facetCount: list.length,
      area,
      elementIds: eids,
    });
    interfaceParts.push({
      name: intName,
      path: intName,
      nodeIds: Int32Array.from([...nodeSet].sort((a, b) => a - b)),
      elementIds: Int32Array.from(eids),
      conditionIds: new Int32Array(0),
      geometryIds: new Int32Array(0),
      constraintIds: new Int32Array(0),
      children: [],
    });
  }

  for (const entry of cohesiveByType.values()) {
    blocks.push({
      kind: "Elements",
      name: entry.kratosName,
      vtkCellType: entry.vtkCellType,
      count: entry.eids.length,
      stride: entry.stride,
      entityIds: Int32Array.from(entry.eids),
      propertyIds: Int32Array.from(entry.pids),
      connectivity: Int32Array.from(entry.conn),
    });
  }

  // 8. Update nodeIds on target SubModelParts to reflect their own copies.
  const updatePart = (part: SubModelPart): SubModelPart => {
    const remap = remapByPart.get(part.name);
    const updatedNodes = remap
      ? Int32Array.from(part.nodeIds, (id) => remap.get(id) ?? id)
      : part.nodeIds;
    return {
      ...part,
      nodeIds: updatedNodes,
      children: part.children.map(updatePart),
    };
  };

  const subModelParts = [...model.subModelParts.map(updatePart), ...interfaceParts];
  const outModel: MdpaModel = {
    ...model,
    nodeCount: nodeIds.length,
    nodeIds,
    coords,
    blocks,
    subModelParts,
  };

  const summary =
    `Split ${interfaces.length} interface(s) across ${targetNames.length} parts: ` +
    `${duplicatedNodes} duplicated node(s)` +
    (cohesiveCells > 0 ? `, ${cohesiveCells} cohesive element(s) inserted` : "") +
    `. Original element and non-duplicated node IDs preserved.`;

  return { model: outModel, interfaces, duplicatedNodes, cohesiveCells, summary };
}
