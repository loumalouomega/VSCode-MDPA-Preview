import type { OutlineCounts } from "./outline";

export const shapes = {
  Elements: "M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10",
  Conditions: "M2 20L11 3l11 17z M6 13h11 M11 3l1 17",
  Mixed: "M2 6l8-4 8 4v4 M2 6l8 5 8-5 M2 6v10l6 3 M10 11v4 M9 21l6-11 7 11z",
  Nodes: "M4 4h4v4H4z M16 6h4v4h-4z M9 16h4v4H9z",
  Geometries: "M3 18Q6 1 21 6 M3 16v4 M19 4l3 4",
  Empty: "M3 6h7l2 3h9v11H3z",
};
export type OutlineKind = keyof typeof shapes;

export function partKind(c: OutlineCounts): OutlineKind {
  if (c.elements && c.conditions) return "Mixed";
  if (c.elements) return "Elements";
  if (c.conditions) return "Conditions";
  if (c.geometries) return "Geometries";
  return c.nodes ? "Nodes" : "Empty";
}
