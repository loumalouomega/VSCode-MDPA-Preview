/**
 * Folds a cell layout back into polyhedra (`MdpaModel.polyhedra`, see types.ts).
 *
 * The model holds a read polyhedron as the tetrahedra it was decomposed into.
 * For a format that can hold the real cell (the native `.vtu` writer), the first
 * child of each polyhedron becomes the polyhedron itself and its siblings
 * disappear, so an Elemental field written against the Element ids still lands
 * on the right cell (the polyhedron takes its representative child's value).
 * The children carry the parent's value by construction and differ only after
 * a field-only op the side channel survives (`averageField`, per-element
 * `fieldCalc`, …) set per-tetrahedron values; the write entry points call
 * `agreePolyhedronCellFields` first so the folded value is then defined —
 * the volume-weighted mean of the children, diagnosed — instead of silently
 * erasing all but the representative's edit.
 *
 * A polyhedron is folded only if EVERY child is still a tetrahedron Element of
 * the layout and every face node resolves; otherwise it is left as its
 * tetrahedra, so a partly-deleted polyhedron degrades to what is actually there.
 *
 * Pure; no vscode / DOM.
 */

import { MdpaModel } from "../types";
import { VTK_POLYHEDRON } from "../polyhedraTopology";
import { CellLayout, LaidOutCell, cellCategory, nodeIndexMap } from "./writerCommon";

const VTK_TETRA = 10;

/** What `agreePolyhedronCellFields` changed: per field, how many polyhedra disagreed. */
export interface PolyhedronFieldDisagreement {
  variable: string;
  polyhedra: number;
}

/** The diagnostic wording both fold entry points share. */
export function polyhedronFieldDisagreementMessage(d: PolyhedronFieldDisagreement): string {
  return `"${d.variable}": the decomposed children of ${d.polyhedra} folded polyhedron cell(s) disagreed (an edit set per-tetrahedron values); each polyhedron carries their volume-weighted mean.`;
}

/**
 * Make every decomposed polyhedron's children agree on each Elemental field,
 * so folding writes a defined value (roadmap item 10). Children are Elements
 * by construction, so only Elemental fields are touched (Conditional ids are
 * a separate space and never child ids). A polyhedron whose present children
 * disagree — or whose representative child carries no row while a sibling
 * does — has all its children set to the volume-weighted mean per component
 * (arithmetic mean when the children's total volume is 0 or unknown; rounded
 * for integer-typed fields), and is counted in the result. The input model
 * is not mutated; with nothing to agree the same model is returned.
 */
export function agreePolyhedronCellFields(model: MdpaModel): { model: MdpaModel; disagreements: PolyhedronFieldDisagreement[] } {
  const poly = model.polyhedra;
  if (!poly || poly.count === 0) return { model, disagreements: [] };
  const idToIndex = nodeIndexMap(model);
  const tetNodes = new Map<number, ArrayLike<number>>();
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    for (let i = 0; i < block.count; i++) {
      tetNodes.set(block.entityIds[i], block.connectivity.subarray(i * block.stride, i * block.stride + 4));
    }
  }
  const volumeOf = (elementId: number): number => {
    const nodes = tetNodes.get(elementId);
    if (!nodes || nodes.length < 4) return 0;
    const p: number[][] = [];
    for (let i = 0; i < 4; i++) {
      const at = idToIndex.get(nodes[i]);
      if (at === undefined) return 0;
      p.push([model.coords[at * 3], model.coords[at * 3 + 1], model.coords[at * 3 + 2]]);
    }
    const [a, b, c, d] = p;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const wx = d[0] - a[0];
    const wy = d[1] - a[1];
    const wz = d[2] - a[2];
    return Math.abs(ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx)) / 6;
  };

  const disagreements: PolyhedronFieldDisagreement[] = [];
  let changedModel: MdpaModel | undefined;
  const fields = model.fields.map((field) => {
    if (field.kind !== "Elemental") return field;
    const comp = field.components;
    const rowOf = new Map<number, number>();
    for (let i = 0; i < field.ids.length; i++) rowOf.set(field.ids[i], i);
    const decisions: { poly: number; repRow: number; present: { id: number; row: number; weight: number }[] }[] = [];
    for (let p = 0; p < poly.count; p++) {
      const present: { id: number; row: number; weight: number }[] = [];
      let repRow = -1;
      for (let k = poly.childOffsets[p]; k < poly.childOffsets[p + 1]; k++) {
        const id = poly.childIds[k];
        const row = rowOf.get(id);
        if (k === poly.childOffsets[p]) repRow = row ?? -1;
        if (row !== undefined) present.push({ id, row, weight: volumeOf(id) });
      }
      if (present.length === 0) continue;
      const first = present[0].row;
      const disagree = present.some(({ row }) => {
        for (let c = 0; c < comp; c++) if (field.values[row * comp + c] !== field.values[first * comp + c]) return true;
        return false;
      });
      if (disagree || repRow < 0) decisions.push({ poly: p, repRow, present });
    }
    if (decisions.length === 0) return field;
    disagreements.push({ variable: field.variable, polyhedra: decisions.length });
    const ids = Array.from(field.ids);
    const values = Array.from(field.values);
    const integer = field.numericType === "integer";
    for (const { poly: p, repRow, present } of decisions) {
      const total = present.reduce((s, e) => s + e.weight, 0);
      const denom = total > 0 ? total : present.length;
      const mean: number[] = [];
      for (let c = 0; c < comp; c++) {
        let sum = 0;
        for (const e of present) sum += (total > 0 ? e.weight : 1) * field.values[e.row * comp + c];
        const m = sum / denom;
        mean.push(integer ? Math.round(m) : m);
      }
      for (const e of present) {
        for (let c = 0; c < comp; c++) values[e.row * comp + c] = mean[c];
      }
      // The representative (first child) must carry a row, or the folded cell
      // would write the layout's zero-fill instead of the agreed value.
      if (repRow < 0) {
        ids.push(poly.childIds[poly.childOffsets[p]]);
        values.push(...mean);
      }
    }
    changedModel = changedModel ?? { ...model };
    return { ...field, ids: Int32Array.from(ids), values: Float64Array.from(values) };
  });
  if (!changedModel) return { model, disagreements };
  return { model: { ...changedModel, fields }, disagreements };
}

/**
 * The polyhedra of `model` that a writer can fold back into real cells,
 * judged at model level (no layout): every decomposed child still exists as
 * a linear tetrahedron Element with resolvable nodes, and every face node
 * still exists. This mirrors `foldPolyhedra`'s layout criteria closely
 * enough for a caller that has no layout (the OpenFOAM field rows, whose
 * cell order must agree with what the meshio++ writer folds) to decide
 * which polyhedra become one cell and which stay decomposed tetrahedra.
 */
export function foldablePolyhedra(
  model: MdpaModel
): { index: number; representativeId: number; childIds: number[] }[] {
  const poly = model.polyhedra;
  if (!poly || poly.count === 0) return [];
  const nodeIds = new Set<number>();
  for (let i = 0; i < model.nodeCount; i++) nodeIds.add(model.nodeIds[i]);
  const tet = new Map<number, Int32Array>();
  for (const block of model.blocks) {
    if (block.kind !== "Elements" || block.vtkCellType !== VTK_TETRA) continue;
    for (let i = 0; i < block.count; i++) {
      tet.set(block.entityIds[i], block.connectivity.subarray(i * block.stride, i * block.stride + 4));
    }
  }
  const out: { index: number; representativeId: number; childIds: number[] }[] = [];
  for (let p = 0; p < poly.count; p++) {
    const childIds: number[] = [];
    let ok = poly.childOffsets[p + 1] > poly.childOffsets[p] && poly.cellOffsets[p + 1] - poly.cellOffsets[p] >= 4;
    for (let k = poly.childOffsets[p]; ok && k < poly.childOffsets[p + 1]; k++) {
      const id = poly.childIds[k];
      const conn = tet.get(id);
      if (!conn || conn.length < 4) {
        ok = false;
        break;
      }
      for (let j = 0; j < 4; j++) {
        if (!nodeIds.has(conn[j])) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
      childIds.push(id);
    }
    for (let f = poly.cellOffsets[p]; ok && f < poly.cellOffsets[p + 1]; f++) {
      for (let k = poly.faceOffsets[f]; k < poly.faceOffsets[f + 1]; k++) {
        if (!nodeIds.has(poly.nodes[k])) {
          ok = false;
          break;
        }
      }
    }
    if (ok) out.push({ index: p, representativeId: childIds[0], childIds });
  }
  return out;
}

/**
 * Child element id -> representative element id, for every foldable
 * polyhedron (the representative itself maps to itself). A volume cell is
 * written as ONE polyMesh cell exactly when its id is a key of this map's
 * values; its decomposed siblings are keys mapping to that representative.
 */
export function polyhedronRepresentativeOf(model: MdpaModel): Map<number, number> {
  const out = new Map<number, number>();
  for (const { representativeId, childIds } of foldablePolyhedra(model)) {
    for (const id of childIds) out.set(id, representativeId);
  }
  return out;
}

/** True when `model` carries a foldable polyhedron beside ordinary volume cells. */
export function hasMixedFoldedPolyhedra(model: MdpaModel): boolean {
  const repOf = polyhedronRepresentativeOf(model);
  if (repOf.size === 0) return false;
  for (const block of model.blocks) {
    if (block.kind !== "Elements" || cellCategory(block.vtkCellType) !== "volume") continue;
    // A block of linear tetrahedra may hold only polyhedron children.
    for (let i = 0; i < block.count; i++) {
      if (!repOf.has(block.entityIds[i])) return true;
    }
  }
  return false;
}

export interface FoldedLayout {
  layout: CellLayout;
  /** Folded cell index -> its faces as 0-based node indices (the cell's `type` is VTK_POLYHEDRON). */
  faces: Map<number, number[][]>;
  /** Number of polyhedra folded. */
  folded: number;
}

export function foldPolyhedra(model: MdpaModel, layout: CellLayout): FoldedLayout {
  const poly = model.polyhedra;
  if (!poly || poly.count === 0) return { layout, faces: new Map(), folded: 0 };
  const idToIndex = nodeIndexMap(model);

  const drop = new Set<number>(); // old cell indices of non-representative children
  const rep = new Map<number, number[][]>(); // old cell index of the representative -> faces (node indices)
  for (let p = 0; p < poly.count; p++) {
    const cells: number[] = [];
    let ok = poly.childOffsets[p + 1] > poly.childOffsets[p];
    for (let k = poly.childOffsets[p]; ok && k < poly.childOffsets[p + 1]; k++) {
      const c = layout.elementIdToCell.get(poly.childIds[k]);
      if (c === undefined || layout.cells[c].type !== VTK_TETRA) ok = false;
      else cells.push(c);
    }
    if (!ok) continue;
    const faces: number[][] = [];
    for (let f = poly.cellOffsets[p]; ok && f < poly.cellOffsets[p + 1]; f++) {
      const face: number[] = [];
      for (let k = poly.faceOffsets[f]; k < poly.faceOffsets[f + 1]; k++) {
        const idx = idToIndex.get(poly.nodes[k]);
        if (idx === undefined) {
          ok = false;
          break;
        }
        face.push(idx);
      }
      faces.push(face);
    }
    if (!ok || faces.length < 4) continue;
    rep.set(cells[0], faces);
    for (let i = 1; i < cells.length; i++) drop.add(cells[i]);
  }
  if (rep.size === 0) return { layout, faces: new Map(), folded: 0 };

  const oldToNew = new Int32Array(layout.cells.length).fill(-1);
  const cells: LaidOutCell[] = [];
  const faceMap = new Map<number, number[][]>();
  for (let i = 0; i < layout.cells.length; i++) {
    if (drop.has(i)) continue;
    oldToNew[i] = cells.length;
    const faces = rep.get(i);
    if (faces) {
      const unique: number[] = [];
      const seen = new Set<number>();
      for (const face of faces) {
        for (const n of face) {
          if (seen.has(n)) continue;
          seen.add(n);
          unique.push(n);
        }
      }
      faceMap.set(cells.length, faces);
      cells.push({ ...layout.cells[i], type: VTK_POLYHEDRON, nodes: unique });
    } else {
      cells.push(layout.cells[i]);
    }
  }
  const remap = (m: Map<number, number>): Map<number, number> => {
    const out = new Map<number, number>();
    for (const [id, c] of m) if (oldToNew[c] >= 0) out.set(id, oldToNew[c]);
    return out;
  };
  return {
    layout: {
      cells,
      elementIdToCell: remap(layout.elementIdToCell),
      conditionIdToCell: remap(layout.conditionIdToCell),
      geometryIdToCell: remap(layout.geometryIdToCell),
      skipped: layout.skipped,
    },
    faces: faceMap,
    folded: rep.size,
  };
}
