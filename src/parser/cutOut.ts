/**
 * Cuts a region out of a mesh so that it can be looked at more closely: the
 * elements the region touches, with everything that lies on them, and a
 * SubModelPart of the faces where the rest was cut away. A finer run drives
 * those faces with the displacements of the whole model.
 *
 * `crop` keeps what lies inside by its nodes, one cell at a time, so it can keep
 * an element and lose the support on its face. Here a condition stays exactly
 * when it lies on an element that stays. Elements are kept whole: the cut runs
 * along faces of the original mesh, where its displacements are continuous.
 *
 * Pure module: no vscode / DOM / fs. The input is never mutated.
 */
import { filterConstraintsByNode, definedConstraintIds } from "./constraintsParser";
import { VtkCellType } from "./geometryMap";
import { QUAD_EDGES, TRIANGLE_EDGES } from "./meshTopology";
import { removeOrphanNodes } from "./removeOrphanNodes";
import { centroid, cross, dot, sub } from "./roundFace";
import { sliceBlock, sliceField } from "./subModelPartExtract";
import { cellCategory, cornerCount, nodeIndexMap, volumeFaces } from "./writers/writerCommon";
import type { EntityBlock, EntityKind, MdpaModel, SubModelPart } from "./types";

type Triple = [number, number, number];

export type CutOutParams = { name?: string } & ({ kind: "bbox"; lo: Triple; hi: Triple } | { kind: "plane"; point: Triple; normal: Triple });

/** What is left of one SubModelPart: its elements, conditions and geometries, or its nodes when it has only those. */
export interface PartLeft {
  path: string;
  before: number;
  after: number;
}

export interface CutOutResult {
  model: MdpaModel;
  keptCells: number;
  droppedCells: number;
  /** The SubModelPart of the cut and the faces (edges, for a flat mesh) in it. */
  part: string;
  faces: number;
  /** The parts that lost something, in tree order. */
  parts: PartLeft[];
  droppedConstraints: number;
}

const C = VtkCellType;
const QUADRATIC = new Set<number>([
  C.QUADRATIC_EDGE, C.QUADRATIC_TRIANGLE, C.QUADRATIC_QUAD, C.BIQUADRATIC_QUAD, C.QUADRATIC_TETRA, C.QUADRATIC_HEXAHEDRON,
  C.TRIQUADRATIC_HEXAHEDRON, C.QUADRATIC_WEDGE, C.QUADRATIC_WEDGE_18, C.QUADRATIC_PYRAMID, C.CUBIC_TRIANGLE,
]);
const CONDITION: Record<string, { name: string; type: number }> = {
  "3:2": { name: "LineCondition3D2N", type: C.LINE },
  "2:2": { name: "LineCondition2D2N", type: C.LINE },
  "3:3": { name: "SurfaceCondition3D3N", type: C.TRIANGLE },
  "3:4": { name: "SurfaceCondition3D4N", type: C.QUAD },
};

const keyOf = (nodes: number[]): string => [...nodes].sort((a, b) => a - b).join(",");

/** The faces of a solid, or the edges of a flat element, as places in the cell. */
function sidesOf(type: number): readonly (readonly number[])[] {
  if (cellCategory(type) === "surface") return cornerCount(type) === 3 ? TRIANGLE_EDGES : QUAD_EDGES;
  return volumeFaces(type) ?? [];
}

function insideTest(p: CutOutParams): (at: Triple) => boolean {
  if (p.kind === "bbox") {
    if (p.lo.some((v, k) => !(v < p.hi[k]))) throw new Error("The box needs each minimum below its maximum.");
    return (at) => at.every((v, k) => v >= p.lo[k] && v <= p.hi[k]);
  }
  if (p.normal.every((v) => v === 0)) throw new Error("The direction across the plane cannot be zero.");
  return (at) => at.reduce((s, v, k) => s + (v - p.point[k]) * p.normal[k], 0) >= 0;
}

export function cutOut(model: MdpaModel, params: CutOutParams): CutOutResult {
  const inside = insideTest(params);
  const index = nodeIndexMap(model);
  const at = (id: number): Triple => { const i = index.get(id)!; return [model.coords[3 * i], model.coords[3 * i + 1], model.coords[3 * i + 2]]; };
  const elements = model.blocks.filter((b) => b.kind === "Elements" && b.vtkCellType !== undefined);
  const category = (["volume", "surface"] as const).find((c) => elements.some((b) => cellCategory(b.vtkCellType) === c));
  if (!category) throw new Error("Only meshes of solid or flat elements can be cut out.");
  const isBody = (b: EntityBlock): boolean => b.kind === "Elements" && cellCategory(b.vtkCellType) === category;
  if (model.blocks.some((b) => isBody(b) && QUADRATIC.has(b.vtkCellType!))) throw new Error("Make the elements linear first (Quadratic → Linear).");

  const kept: Record<EntityKind, Set<number>> = { Elements: new Set(), Conditions: new Set(), Geometries: new Set() };
  const nodes = new Set<number>();
  /** Sides of the kept and the dropped elements; of the kept, those without an element across. */
  const sides = new Set<string>(), dropped = new Set<string>();
  const open = new Map<string, { side: number[]; cell: number[] }>();
  let keptCells = 0, droppedCells = 0;
  const cellsOf = function* (b: EntityBlock): Generator<{ id: number; row: number[] }> {
    for (let c = 0; c < b.count; c++) yield { id: b.entityIds[c], row: Array.from(b.connectivity.subarray(c * b.stride, (c + 1) * b.stride)) };
  };
  for (const b of model.blocks.filter(isBody)) {
    const local = sidesOf(b.vtkCellType!);
    for (const { id, row } of cellsOf(b)) {
      const keep = row.some((n) => index.get(n) !== undefined && inside(at(n)));
      if (keep) { kept.Elements.add(id); row.forEach((n) => nodes.add(n)); keptCells++; } else droppedCells++;
      for (const s of local) {
        const side = s.map((k) => row[k]), key = keyOf(side);
        if (!keep) dropped.add(key);
        else { sides.add(key); if (open.has(key)) open.delete(key); else open.set(key, { side, cell: row }); }
      }
    }
  }
  if (keptCells === 0) throw new Error(`The ${params.kind === "bbox" ? "box" : "half space"} does not touch the mesh.`);
  if (droppedCells === 0) throw new Error(`The ${params.kind === "bbox" ? "box" : "half space"} holds the whole mesh, so there is nothing to cut.`);

  for (const b of model.blocks) {
    if (isBody(b)) continue;
    // A face of the body stays with the element it belongs to; anything else stays when all its nodes do.
    const face = b.vtkCellType !== undefined && b.stride === (category === "volume" ? cornerCount(b.vtkCellType) : 2) && cellCategory(b.vtkCellType) === (category === "volume" ? "surface" : "line");
    for (const { id, row } of cellsOf(b)) {
      if (row.every((n) => nodes.has(n)) && (!face || b.kind !== "Conditions" || sides.has(keyOf(row)))) { kept[b.kind].add(id); keptCells++; } else droppedCells++;
    }
  }

  const cut = [...open].filter(([key]) => dropped.has(key)).map(([, { side, cell }]) => {
    if (category === "surface") return side;
    // Away from the material, as the conditions of a mesh do.
    const [a, b, c] = side.map(at), here = centroid(side.map(at)), body = centroid(cell.map(at));
    return dot(cross(sub(b, a), sub(c, a)), sub(here, body)) < 0 ? side.reverse() : side;
  });
  let nextId = model.blocks.reduce((m, b) => (b.kind === "Conditions" ? b.entityIds.reduce((x, id) => Math.max(x, id), m) : m), 0) + 1;
  const faceBlocks: EntityBlock[] = [], faceIds: number[] = [];
  for (const size of category === "volume" ? [3, 4] : [2]) {
    const rows = cut.filter((s) => s.length === size);
    if (rows.length === 0) continue;
    const { name, type } = CONDITION[`${category === "surface" && !model.is3D ? 2 : 3}:${size}`];
    const ids = rows.map(() => nextId++);
    faceIds.push(...ids);
    faceBlocks.push({
      kind: "Conditions", name, vtkCellType: type, stride: size, count: rows.length,
      entityIds: Int32Array.from(ids), propertyIds: new Int32Array(rows.length), connectivity: Int32Array.from(rows.flat()),
    });
  }

  const { blocks: constraints, droppedIds } = filterConstraintsByNode(model.constraints, (id) => nodes.has(id));
  const tied = new Set(definedConstraintIds(constraints));
  const parts: PartLeft[] = [];
  const narrow = (part: SubModelPart, above: string): SubModelPart => {
    const path = above ? `${above}/${part.name}` : part.name;
    const now = {
      nodeIds: part.nodeIds.filter((id) => nodes.has(id)),
      elementIds: part.elementIds.filter((id) => kept.Elements.has(id)),
      conditionIds: part.conditionIds.filter((id) => kept.Conditions.has(id)),
      geometryIds: part.geometryIds.filter((id) => kept.Geometries.has(id)),
    };
    const size = (p: Pick<SubModelPart, "elementIds" | "conditionIds" | "geometryIds">): number => p.elementIds.length + p.conditionIds.length + p.geometryIds.length;
    const [before, after] = size(part) > 0 ? [size(part), size(now)] : [part.nodeIds.length, now.nodeIds.length];
    if (after < before) parts.push({ path, before, after });
    return { ...part, ...now, constraintIds: model.constraints ? part.constraintIds.filter((id) => tied.has(id)) : part.constraintIds, children: part.children.map((c) => narrow(c, path)) };
  };
  const taken = new Set(model.subModelParts.map((p) => p.name));
  const wanted = params.name?.trim() || "Cut";
  let name = wanted;
  for (let k = 2; taken.has(name); k++) name = `${wanted}_${k}`;
  const none = new Int32Array(0);
  const result: MdpaModel = {
    ...model,
    blocks: [...model.blocks.map((b) => sliceBlock(b, kept[b.kind])).filter((b): b is EntityBlock => b !== undefined), ...faceBlocks],
    fields: model.fields.map((f) => (f.kind === "Nodal" ? f : sliceField(f, kept[f.kind === "Conditional" ? "Conditions" : "Elements"]))).filter((f) => f !== undefined),
    constraints,
    subModelParts: [
      ...model.subModelParts.map((p) => narrow(p, "")),
      { name, path: name, nodeIds: Int32Array.from(new Set(cut.flat())), elementIds: none, conditionIds: Int32Array.from(faceIds), geometryIds: none, constraintIds: none, children: [] },
    ],
  };
  return { model: removeOrphanNodes(result).model, keptCells, droppedCells, part: name, faces: cut.length, parts, droppedConstraints: droppedIds.length };
}

export function describeCutOut(r: CutOutResult): string {
  const gone = r.parts.filter((p) => p.after === 0).map((p) => p.path), less = r.parts.filter((p) => p.after > 0).map((p) => p.path);
  const list = (names: string[]): string => (names.length > 6 ? `${names.slice(0, 6).join(", ")} and ${names.length - 6} more` : names.join(", "));
  return [
    `Kept ${r.keptCells} cell(s), dropped ${r.droppedCells}. The ${r.faces} cut face(s) are in the SubModelPart ${r.part}.`,
    gone.length ? `Nothing is left of: ${list(gone)}.` : "",
    less.length ? `Smaller than before: ${list(less)}.` : "",
    r.droppedConstraints ? `Dropped ${r.droppedConstraints} constraint(s) reaching outside.` : "",
  ].filter(Boolean).join(" ");
}
