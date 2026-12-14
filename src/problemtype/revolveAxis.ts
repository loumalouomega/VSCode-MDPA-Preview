/**
 * The revolution axis a case's own formulation implies (roadmap item 44
 * tail), read from the pinned Kratos sources — never from the geometry:
 *
 * - StructuralMechanicsApplication axisymmetric elements
 *   (`StructuralMechanicsMathUtilities::CalculateRadius` sums
 *   `CurrentPosition[0]`, the x coordinate): radius is x, so the mesh
 *   revolves about **y**.
 * - MPMApplication axisymmetric (`MPMMathUtilities::CalculateRadius`,
 *   `current_position[0]`): likewise radius x, revolve about **y**.
 * - FluidDynamicsApplication `AxisymmetricNavierStokes`
 *   (`CalculateGaussPointRadius` sums `r_geom[i].Y()` and the element
 *   refuses negative y): radius is y, so it revolves about **x**.
 *
 * The axis is a property of the chosen formulation's element, so an
 * axisymmetric case names it here and integral surfaces may default to it;
 * a non-axisymmetric formulation names nothing (`undefined`) and callers
 * stay with their explicit argument / plain reading. Pure; `values` is the
 * flattened case values (`flattenValues`).
 */

import type { JsonValue } from "./types";
import type { RevolveAxis } from "../parser/revolvedIntegrate";

export function formulationRevolveAxis(
  problemtypeId: string,
  values: Record<string, JsonValue>
): RevolveAxis | undefined {
  switch (problemtypeId) {
    case "structural":
      return typeof values.elementBase === "string" && values.elementBase.startsWith("Axisym") ? "y" : undefined;
    case "fluid":
      return values.elementType === "axisymmetric" ? "x" : undefined;
    case "mpm":
      return values.axisymmetric === true ? "y" : undefined;
    default:
      return undefined;
  }
}
