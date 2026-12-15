import { test } from "node:test";
import assert from "node:assert/strict";
import { formulationRevolveAxis } from "../problemtype/revolveAxis";

// The axis each axisymmetric formulation implies, from the pinned Kratos
// sources (roadmap item 44 tail): structural/MPM radius is the x coordinate
// (revolve about y), FluidDynamics axisymmetric Navier-Stokes radius is y
// (revolve about x). Non-axisymmetric formulations name nothing.
test("formulationRevolveAxis names the axis only for axisymmetric formulations", () => {
  assert.equal(formulationRevolveAxis("structural", { elementBase: "AxisymSmallDisplacementElement" }), "y");
  assert.equal(formulationRevolveAxis("structural", { elementBase: "AxisymTotalLagrangianElement" }), "y");
  assert.equal(formulationRevolveAxis("structural", { elementBase: "SmallDisplacementElement" }), undefined);
  assert.equal(formulationRevolveAxis("structural", {}), undefined);
  assert.equal(formulationRevolveAxis("fluid", { elementType: "axisymmetric" }), "x");
  assert.equal(formulationRevolveAxis("fluid", { elementType: "qsvms" }), undefined);
  assert.equal(formulationRevolveAxis("mpm", { axisymmetric: true }), "y");
  assert.equal(formulationRevolveAxis("mpm", { axisymmetric: false }), undefined);
  assert.equal(formulationRevolveAxis("convectionDiffusion", { axisymmetric: true }), undefined);
  assert.equal(formulationRevolveAxis("structural", { elementBase: 42 }), undefined);
});
