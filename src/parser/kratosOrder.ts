/**
 * The node order of quadratic solids in an `.mdpa` file.
 *
 * Kratos lists the middles of the upright edges of a prism or hexahedron before
 * those of its top, VTK after them, and the two number the faces of a 27-node
 * hexahedron differently. Everything in this extension follows VTK, so the
 * order changes where an `.mdpa` file is read and where one is written. Lines,
 * triangles, quadrilaterals, tetrahedra and pyramids are alike in both.
 *
 * Pure module: no vscode / DOM / fs.
 */
import { VtkCellType } from "./geometryMap";
import type { EntityBlock, MdpaModel } from "./types";

const HEX20 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 16, 17, 18, 19, 12, 13, 14, 15];

/** For each place in VTK's order, the place of the same node in Kratos's. Kratos's own VTK output uses these. */
const KRATOS_AT: Record<number, readonly number[]> = {
  [VtkCellType.QUADRATIC_WEDGE]: [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 14, 9, 10, 11],
  [VtkCellType.QUADRATIC_HEXAHEDRON]: HEX20,
  [VtkCellType.TRIQUADRATIC_HEXAHEDRON]: [...HEX20, 24, 22, 21, 23, 20, 25, 26],
};

const orderOf = (b: EntityBlock): readonly number[] | undefined => {
  const order = b.vtkCellType === undefined ? undefined : KRATOS_AT[b.vtkCellType];
  return order?.length === b.stride ? order : undefined;
};

function reordered(b: EntityBlock, toKratos: boolean): EntityBlock {
  const order = orderOf(b);
  if (!order) return b;
  const connectivity = new Int32Array(b.connectivity.length);
  for (let at = 0; at < connectivity.length; at += b.stride) {
    for (let k = 0; k < b.stride; k++) {
      if (toKratos) connectivity[at + order[k]] = b.connectivity[at + k];
      else connectivity[at + k] = b.connectivity[at + order[k]];
    }
  }
  return { ...b, connectivity };
}

const convert = (model: MdpaModel, toKratos: boolean): MdpaModel =>
  model.blocks.some(orderOf) ? { ...model, blocks: model.blocks.map((b) => reordered(b, toKratos)) } : model;

/** A model as it stands in an `.mdpa` file, in the order the rest of the code uses. */
export const fromKratosOrder = (model: MdpaModel): MdpaModel => convert(model, false);
/** The model as an `.mdpa` file holds it. */
export const toKratosOrder = (model: MdpaModel): MdpaModel => convert(model, true);
