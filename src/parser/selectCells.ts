/**
 * Restrict a mesh to a chosen set of Elements, keeping everything that follows
 * from that choice: original entity ids, the Conditions and Geometries that
 * still lie on what remains, the fields, the SubModelParts (narrowed) and the
 * constraints whose nodes all survive.
 *
 * Pure module (no vscode / DOM / wasm). The structural sibling of
 * `cropMesh.ts` — the same `sliceBlock`/`sliceField` rebuild and the same
 * "decide which constraints die first, then remove orphans" order — but driven
 * by an explicit element selection (a threshold, later a selection set) rather
 * than a geometric test, so nothing is renumbered and the result stays
 * addressable by the ids the source file used.
 */

import { EntityKind, MdpaModel, SubModelPart } from "./types";
import { sliceBlock, sliceField } from "./subModelPartExtract";
import { removeOrphanNodes } from "./removeOrphanNodes";
import { definedConstraintIds, filterConstraintsByNode } from "./constraintsParser";
import { decompositionFor } from "./cellDecomposition";
import { cellCategory } from "./writers/writerCommon";

export interface SelectCellsResult {
  model: MdpaModel;
  keptElements: number;
  keptConditions: number;
  droppedElements: number;
  droppedConstraints: number;
}

export type CellSelection = Record<EntityKind, ReadonlySet<number>>;

/**
 * Restrict the mesh to an explicit selection of cells of ANY kind (each kind is
 * its own id space). Everything that follows from the choice is kept: original
 * ids, the fields sliced to the kept cells, SubModelPart lists narrowed to what
 * survives, and the constraints whose nodes all survive. Nodes are those the
 * kept cells use (plus, for a part, whatever it lists that is used) — a node
 * used by nothing kept is removed.
 */
export interface SelectCellsKernel {
  restrictToCells(model: MdpaModel, keep: CellSelection): SelectCellsResult;
  restrictToElements(
    model: MdpaModel,
    keepElements: ReadonlySet<number>
  ): SelectCellsResult;
  deleteEntities(
    model: MdpaModel,
    ids: { Elements?: readonly number[]; Conditions?: readonly number[]; Geometries?: readonly number[] }
  ): SelectCellsResult;
}

export function restrictToCells(
  model: MdpaModel,
  keep: CellSelection,
  kernel?: SelectCellsKernel
): SelectCellsResult {
  if (!kernel) return restrictToCellsTs(model, keep);
  return kernel.restrictToCells(model, keep);
}

export function restrictToCellsTs(model: MdpaModel, keep: CellSelection): SelectCellsResult {
  const usedNodes = new Set<number>();
  let droppedElements = 0;
  let keptElements = 0;
  let keptConditions = 0;
  for (const b of model.blocks) {
    for (let c = 0; c < b.count; c++) {
      if (keep[b.kind].has(b.entityIds[c])) {
        for (let k = 0; k < b.stride; k++) usedNodes.add(b.connectivity[c * b.stride + k]);
        if (b.kind === "Elements") keptElements++;
        else if (b.kind === "Conditions") keptConditions++;
      } else if (b.kind === "Elements") droppedElements++;
    }
  }
  const blocks = model.blocks.map((b) => sliceBlock(b, new Set(keep[b.kind]))).filter((b) => b !== undefined);
  const fields = model.fields
    .map((f) =>
      f.kind === "Nodal" ? f : sliceField(f, new Set(f.kind === "Conditional" ? keep.Conditions : keep.Elements))
    )
    .filter((f) => f !== undefined);

  // A constraint survives only when every node it names does. Decided HERE,
  // before removeOrphanNodes (which counts a constrained node as used).
  const { blocks: constraints, droppedIds } = filterConstraintsByNode(model.constraints, (id) => usedNodes.has(id));
  const keepConstraints = new Set(definedConstraintIds(constraints));
  const filterPart = (p: SubModelPart): SubModelPart => ({
    ...p,
    nodeIds: p.nodeIds.filter((id) => usedNodes.has(id)),
    elementIds: p.elementIds.filter((id) => keep.Elements.has(id)),
    conditionIds: p.conditionIds.filter((id) => keep.Conditions.has(id)),
    geometryIds: p.geometryIds.filter((id) => keep.Geometries.has(id)),
    constraintIds: model.constraints ? p.constraintIds.filter((id) => keepConstraints.has(id)) : p.constraintIds,
    children: p.children.map(filterPart),
  });
  const restricted: MdpaModel = {
    ...model,
    blocks,
    fields,
    constraints,
    subModelParts: model.subModelParts.map(filterPart),
  };
  const { model: cleaned } = removeOrphanNodes(restricted);
  return { model: cleaned, keptElements, keptConditions, droppedElements, droppedConstraints: droppedIds.length };
}

/**
 * `keepElements` are entity ids in the ELEMENTS id space. A Condition or
 * Geometry is kept when every node it names is still used by a kept element
 * (a boundary condition on the retained region stays; one on the discarded part
 * does not).
 */
export function restrictToElements(
  model: MdpaModel,
  keepElements: ReadonlySet<number>,
  kernel?: SelectCellsKernel
): SelectCellsResult {
  if (!kernel) return restrictToElementsTs(model, keepElements);
  return kernel.restrictToElements(model, keepElements);
}

export function restrictToElementsTs(model: MdpaModel, keepElements: ReadonlySet<number>): SelectCellsResult {
  const usedNodes = new Set<number>();
  for (const b of model.blocks) {
    if (b.kind !== "Elements") continue;
    for (let c = 0; c < b.count; c++) {
      if (keepElements.has(b.entityIds[c])) for (let k = 0; k < b.stride; k++) usedNodes.add(b.connectivity[c * b.stride + k]);
    }
  }
  const keep: Record<EntityKind, Set<number>> = { Elements: new Set(keepElements), Conditions: new Set(), Geometries: new Set() };
  for (const b of model.blocks) {
    if (b.kind === "Elements") continue;
    for (let c = 0; c < b.count; c++) {
      let all = true;
      for (let k = 0; k < b.stride && all; k++) all = usedNodes.has(b.connectivity[c * b.stride + k]);
      if (all) keep[b.kind].add(b.entityIds[c]);
    }
  }
  return restrictToCellsTs(model, keep);
}

/**
 * REMOVE the given entities (per kind — each kind its own id space) as an
 * ordinary edit. The complement of `restrictToCells`: compute each kind's keep
 * set = the id universe minus the deleted ids, then let `restrictToCells` run
 * the shipped machinery rather than a second rule — original ids kept, fields
 * sliced to survivors, SubModelParts narrowed, constraints whose nodes all
 * die filtered BEFORE orphan cleanup. A deleted Element's Conditions only
 * survive on the kept region, never the removed one, exactly as the selector
 * behaves. */
export function deleteEntities(
  model: MdpaModel,
  ids: { Elements?: readonly number[]; Conditions?: readonly number[]; Geometries?: readonly number[] },
  kernel?: SelectCellsKernel
): SelectCellsResult {
  if (!kernel) return deleteEntitiesTs(model, ids);
  return kernel.deleteEntities(model, ids);
}

export function deleteEntitiesTs(
  model: MdpaModel,
  ids: { Elements?: readonly number[]; Conditions?: readonly number[]; Geometries?: readonly number[] }
): SelectCellsResult {
  const universes: Record<EntityKind, Set<number>> = { Elements: new Set(), Conditions: new Set(), Geometries: new Set() };
  for (const b of model.blocks) {
    const target = universes[b.kind];
    for (const id of b.entityIds) target.add(id);
  }
  const dead = {
    Elements: new Set((ids.Elements ?? []).filter((v) => Number.isFinite(v))),
    Conditions: new Set((ids.Conditions ?? []).filter((v) => Number.isFinite(v))),
    Geometries: new Set((ids.Geometries ?? []).filter((v) => Number.isFinite(v))),
  };
  const keep: Record<EntityKind, Set<number>> = { Elements: new Set(), Conditions: new Set(), Geometries: new Set() };
  for (const kind of ["Elements", "Conditions", "Geometries"] as EntityKind[]) {
    for (const id of universes[kind]) if (!dead[kind].has(id)) keep[kind].add(id);
  }
  return restrictToCellsTs(model, keep);
}

/** Measure (length / area / volume) of every Element of the mesh's top dimension, by id. */
export interface ElementMeasuresResult {
  measure: Map<number, number>;
  dimension: 1 | 2 | 3 | 0;
}

export interface ElementMeasuresKernel {
  elementMeasures(model: MdpaModel, revolveAbout?: "x" | "y"): ElementMeasuresResult;
}

export function elementMeasures(
  model: MdpaModel,
  revolveAbout?: "x" | "y",
  kernel?: ElementMeasuresKernel
): ElementMeasuresResult {
  if (!kernel) return elementMeasuresTs(model, revolveAbout);
  return kernel.elementMeasures(model, revolveAbout);
}

export function elementMeasuresTs(
  model: MdpaModel,
  revolveAbout?: "x" | "y"
): ElementMeasuresResult {
  // Explicit revolution (roadmap item 44): Pappus per piece, measure x 2 pi x centroid radius.
  const radius = (pts: number[][]): number =>
    Math.abs(pts.reduce((sum, q) => sum + (revolveAbout === "x" ? q[1] : q[0]), 0) / pts.length);
  const measure = new Map<number, number>();
  const idx = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) idx.set(model.nodeIds[i], i);
  const p = (id: number): [number, number, number] => {
    const i = idx.get(id)!;
    return [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]];
  };
  let dimension: 0 | 1 | 2 | 3 = 0;
  for (const b of model.blocks) {
    if (b.kind !== "Elements") continue;
    const cat = cellCategory(b.vtkCellType);
    if (revolveAbout && cat === "volume") throw new Error("Revolved measures need a planar mesh of line or surface Elements; a volume cannot be revolved.");
    dimension = Math.max(dimension, cat === "volume" ? 3 : cat === "surface" ? 2 : cat === "line" ? 1 : 0) as 0 | 1 | 2 | 3;
  }
  for (const b of model.blocks) {
    if (b.kind !== "Elements") continue;
    const cat = cellCategory(b.vtkCellType);
    const d = cat === "volume" ? 3 : cat === "surface" ? 2 : cat === "line" ? 1 : 0;
    if (d !== dimension || d === 0) continue;
    const dec = decompositionFor(b.vtkCellType);
    for (let c = 0; c < b.count; c++) {
      const ids = Array.from(b.connectivity.subarray(c * b.stride, c * b.stride + (dec.corners || b.stride)));
      if (ids.some((id) => !idx.has(id))) continue;
      let m = 0;
      if (d === 3 && dec.tets) {
        for (const t of dec.tets) {
          const [a, bb, cc, dd] = t.map((k) => p(ids[k]));
          const u = [bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]];
          const v = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
          const w = [dd[0] - a[0], dd[1] - a[1], dd[2] - a[2]];
          m += Math.abs(u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0])) / 6;
        }
      } else if (d === 2 && dec.tris) {
        for (const t of dec.tris) {
          const [a, bb, cc] = t.map((k) => p(ids[k]));
          const u = [bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]];
          const v = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
          const area = 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
          m += revolveAbout ? area * 2 * Math.PI * radius([a, bb, cc]) : area;
        }
      } else if (d === 1) {
        const a = p(ids[0]);
        const bb = p(ids[1]);
        m = Math.hypot(bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]);
        if (revolveAbout) m *= 2 * Math.PI * radius([a, bb]);
      }
      measure.set(b.entityIds[c], m);
    }
  }
  return { measure, dimension: revolveAbout && dimension > 0 ? ((dimension + 1) as 1 | 2 | 3) : dimension };
}
