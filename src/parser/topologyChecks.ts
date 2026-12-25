// Three faults the shape metrics cannot see: elements that the boundary holds
// entirely, two elements on the same nodes, and solids with a bare outer face.

import { topo } from "./meshQuality";
import { EntityBlock, MdpaModel } from "./types";

export interface TopologyCheck {
  key: "allBoundary" | "duplicates" | "unskinned";
  label: string;
  elements: number[];
  conditions: number[];
}

const corners = (b: EntityBlock, c: number): number[] =>
  Array.from(b.connectivity.subarray(c * b.stride, c * b.stride + topo(b.vtkCellType).corners));
const sorted = (ids: ArrayLike<number>): string => Array.from(ids).sort((a, b) => a - b).join(",");

/** `fixedNodes`: the nodes the case supports, when there is a case; else the whole boundary. */
export function topologyChecks(model: MdpaModel, fixedNodes?: ReadonlySet<number>): TopologyCheck[] {
  const volumes = model.blocks.filter((b) => b.kind === "Elements" && topo(b.vtkCellType).category === "volume");
  const solid = volumes.length > 0;
  const cells = solid ? volumes : model.blocks.filter((b) => b.kind === "Elements" && topo(b.vtkCellType).category === "surface");

  // Sides of the computing cells; a side only one cell has is on the boundary.
  const sides = new Map<string, { nodes: number[]; element: number } | null>();
  for (const b of cells) {
    for (let c = 0; c < b.count; c++) {
      const cell = corners(b, c);
      const faces = solid ? topo(b.vtkCellType).faces!.map((f) => f.map((k) => cell[k])) : cell.map((id, k) => [id, cell[(k + 1) % cell.length]]);
      for (const nodes of faces) {
        const key = sorted(nodes);
        sides.set(key, sides.has(key) ? null : { nodes, element: b.entityIds[c] });
      }
    }
  }
  const boundary = new Set<number>();
  for (const side of sides.values()) if (side) for (const id of side.nodes) boundary.add(id);
  const held = fixedNodes ?? boundary;
  const allHeld: number[] = [];
  for (const b of cells) {
    for (let c = 0; c < b.count; c++) if (corners(b, c).every((id) => held.has(id))) allHeld.push(b.entityIds[c]);
  }

  // Elements against every element; conditions only against their own kind of
  // condition, since two different ones on one face can both be meant.
  const duplicates = { Elements: [] as number[], Conditions: [] as number[] };
  const first = new Map<string, { id: number; listed: boolean }>();
  for (const b of model.blocks) {
    if (b.kind !== "Elements" && b.kind !== "Conditions") continue;
    const scope = b.kind === "Elements" ? "E" : `C${b.name}`;
    for (let c = 0; c < b.count; c++) {
      const key = `${scope}:${sorted(b.connectivity.subarray(c * b.stride, (c + 1) * b.stride))}`;
      const seen = first.get(key);
      if (!seen) first.set(key, { id: b.entityIds[c], listed: false });
      else {
        if (!seen.listed) duplicates[b.kind].push(seen.id);
        seen.listed = true;
        duplicates[b.kind].push(b.entityIds[c]);
      }
    }
  }

  const skin = new Set<string>();
  for (const b of model.blocks) {
    if (b.kind === "Conditions") for (let c = 0; c < b.count; c++) skin.add(sorted(corners(b, c)));
  }
  const bare = new Set<number>();
  if (solid) for (const [key, side] of sides) if (side && !skin.has(key)) bare.add(side.element);

  return [
    {
      key: "allBoundary",
      label: fixedNodes ? "Elements with every node supported (can lock)" : "Elements with every node on the boundary (risk if it is all fixed)",
      elements: allHeld,
      conditions: [],
    },
    { key: "duplicates", label: "Elements or conditions on the same nodes", elements: duplicates.Elements, conditions: duplicates.Conditions },
    { key: "unskinned", label: "Solid elements with an outer face that has no condition", elements: [...bare], conditions: [] },
  ];
}
