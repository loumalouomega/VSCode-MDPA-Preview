import type { FieldComponent } from "./fieldScalars";

export interface ReviewContour {
  requestId: number;
  frame: number;
  time: number;
  field: string;
  kind: "Nodal" | "Elemental" | "Conditional";
  component: string;
}

/** Never silently clamp a saved component or replace it with a tensor invariant. */
export function reviewComponent(component: string, width: number): FieldComponent | undefined {
  if (width === 1) return component === "scalar" ? "mag" : undefined;
  if (!Number.isInteger(width) || width < 2) return undefined;
  if (component === "magnitude") return "mag";
  const index = ["x", "y", "z"].indexOf(component);
  return index >= 0 && index < width ? index : undefined;
}
