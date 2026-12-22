/**
 * Orients boundary Conditions the way their adjacent element orders that edge or
 * face. GeoMechanics load conditions find their element by the node ordering and
 * refuse ("found without any corresponding element") when it is reversed, which
 * a mesh is free to do (measured against Kratos 10.4.4).
 */
import { cellCategory, cornerCount, volumeFaces } from "./writers/writerCommon";
import { VtkCellType } from "./geometryMap";
import type { MdpaModel } from "./types";

/** Local node order that reverses a face or edge, mid-side nodes following their edges. */
const REVERSED: Record<string, number[]> = {
  "2": [1, 0],
  "3line": [1, 0, 2],
  "3": [0, 2, 1],
  "4": [0, 3, 2, 1],
  "6": [0, 2, 1, 5, 4, 3],
  "8": [0, 3, 2, 1, 7, 6, 5, 4],
};

const sortedKey = (ids: number[]): string => [...ids].sort((a, b) => a - b).join();

/** True when `a` is a rotation of `b` (same cyclic orientation). */
function sameCycle(a: number[], b: number[]): boolean {
  if (a.length === 2) return a[0] === b[0] && a[1] === b[1];
  const start = b.indexOf(a[0]);
  return start >= 0 && a.every((x, i) => x === b[(start + i) % b.length]);
}

export function orientBoundaryConditions(model: MdpaModel): { model: MdpaModel; flipped: number } {
  const volume = model.blocks.some((b) => b.kind === "Elements" && cellCategory(b.vtkCellType) === "volume");
  // Corner-node key of every element edge (2D) or face (3D), with its ordering.
  const sides = new Map<string, number[]>();
  for (const b of model.blocks) {
    if (b.kind !== "Elements") continue;
    const faces = volume ? volumeFaces(b.vtkCellType) : null;
    if (volume ? !faces : cellCategory(b.vtkCellType) !== "surface") continue;
    const corners = volume ? 0 : cornerCount(b.vtkCellType!);
    for (let c = 0; c < b.count; c++) {
      const node = (k: number) => b.connectivity[c * b.stride + k];
      const list = faces
        ? faces.map((f) => f.map(node))
        : Array.from({ length: corners }, (_, i) => [node(i), node((i + 1) % corners)]);
      for (const side of list) sides.set(sortedKey(side), side);
    }
  }
  let flipped = 0;
  const blocks = model.blocks.map((b) => {
    if (b.kind !== "Conditions") return b;
    const category = cellCategory(b.vtkCellType);
    if (volume ? category !== "surface" : category !== "line") return b;
    const corners = volume ? cornerCount(b.vtkCellType!) : 2;
    const order = REVERSED[b.vtkCellType === VtkCellType.QUADRATIC_EDGE ? "3line" : String(b.stride)];
    if (!order) return b;
    let connectivity: Int32Array | undefined;
    for (let c = 0; c < b.count; c++) {
      const at = c * b.stride;
      const mine = Array.from({ length: corners }, (_, k) => b.connectivity[at + k]);
      const side = sides.get(sortedKey(mine));
      if (!side || sameCycle(mine, side)) continue;
      connectivity ??= Int32Array.from(b.connectivity);
      order.forEach((from, to) => (connectivity![at + to] = b.connectivity[at + from]));
      flipped++;
    }
    return connectivity ? { ...b, connectivity } : b;
  });
  return { model: flipped ? { ...model, blocks } : model, flipped };
}
