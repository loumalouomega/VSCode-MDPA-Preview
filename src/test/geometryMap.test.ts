import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeTypeName, VtkCellType } from "../parser/geometryMap";

test("decodes standard Element<dim>D<n>N names", () => {
  assert.equal(decodeTypeName("Element2D3N").vtkCellType, VtkCellType.TRIANGLE);
  assert.equal(decodeTypeName("Element2D4N").vtkCellType, VtkCellType.QUAD);
  assert.equal(decodeTypeName("Element3D4N").vtkCellType, VtkCellType.TETRA);
  assert.equal(decodeTypeName("Element3D8N").vtkCellType, VtkCellType.HEXAHEDRON);
  assert.equal(decodeTypeName("Element3D6N").vtkCellType, VtkCellType.WEDGE);
});

test("decodes application-prefixed names", () => {
  assert.equal(
    decodeTypeName("SmallDisplacementElement3D4N").vtkCellType,
    VtkCellType.TETRA
  );
  assert.equal(
    decodeTypeName("LineCondition2D2N").vtkCellType,
    VtkCellType.LINE
  );
  assert.equal(
    decodeTypeName("SurfaceCondition3D3N").vtkCellType,
    VtkCellType.TRIANGLE
  );
});

test("decodes quadratic element names", () => {
  assert.equal(decodeTypeName("Element3D10N").vtkCellType, VtkCellType.QUADRATIC_TETRA);
  assert.equal(decodeTypeName("Element3D20N").vtkCellType, VtkCellType.QUADRATIC_HEXAHEDRON);
  assert.equal(decodeTypeName("Element2D6N").vtkCellType, VtkCellType.QUADRATIC_TRIANGLE);
});

test("decodes bare geometry names via family fallback", () => {
  assert.equal(decodeTypeName("Triangle2D3").vtkCellType, VtkCellType.TRIANGLE);
  assert.equal(decodeTypeName("Line2D2").vtkCellType, VtkCellType.LINE);
  assert.equal(decodeTypeName("Tetrahedra3D4").vtkCellType, VtkCellType.TETRA);
  assert.equal(decodeTypeName("Hexahedra3D8").vtkCellType, VtkCellType.HEXAHEDRON);
});

test("decodes non-standard prefixed names via the trailing <dim>D<n>N suffix", () => {
  assert.equal(
    decodeTypeName("TotalLagrangianElement3D4N").vtkCellType,
    VtkCellType.TETRA
  );
  assert.equal(
    decodeTypeName("UPwSmallStrainElement3D10N").vtkCellType,
    VtkCellType.QUADRATIC_TETRA
  );
  assert.equal(
    decodeTypeName("AxisymmetricLoadCondition2D2N").vtkCellType,
    VtkCellType.LINE
  );
});

test("trailing <dim>D<n>N suffix wins over an earlier <dim>D in the name", () => {
  // "2D" appears first, but the authoritative suffix is 3D4N → tetrahedron
  const d = decodeTypeName("Stress2DPlaneElement3D4N");
  assert.equal(d.dimension, 3);
  assert.equal(d.nodeCount, 4);
  assert.equal(d.vtkCellType, VtkCellType.TETRA);
});

test("reports undefined for unmappable names", () => {
  assert.equal(decodeTypeName("MysteryElement").vtkCellType, undefined);
});

test("extracts dimension and node count", () => {
  const d = decodeTypeName("Element3D8N");
  assert.equal(d.dimension, 3);
  assert.equal(d.nodeCount, 8);
});

test("a 3D Condition is a boundary entity: 4/6/8 nodes are a quad and its quadratic forms, not a solid", () => {
  // Left to the (dim, nodes) table these read as tet / wedge / hex, which made
  // every 4-node surface condition on a hexahedral boundary invisible to
  // anything asking which cells are faces.
  assert.equal(decodeTypeName("SurfaceCondition3D4N", "Conditions").vtkCellType, VtkCellType.QUAD);
  assert.equal(decodeTypeName("SurfaceCondition3D6N", "Conditions").vtkCellType, VtkCellType.QUADRATIC_TRIANGLE);
  assert.equal(decodeTypeName("SurfaceCondition3D8N", "Conditions").vtkCellType, VtkCellType.QUADRATIC_QUAD);
  // Faces and edges that already resolved correctly are untouched.
  assert.equal(decodeTypeName("SurfaceCondition3D3N", "Conditions").vtkCellType, VtkCellType.TRIANGLE);
  assert.equal(decodeTypeName("LineCondition2D2N", "Conditions").vtkCellType, VtkCellType.LINE);
  // Elements and Geometries keep the volume reading, and so does an unqualified call.
  assert.equal(decodeTypeName("Element3D4N", "Elements").vtkCellType, VtkCellType.TETRA);
  assert.equal(decodeTypeName("Tetrahedra3D4", "Geometries").vtkCellType, VtkCellType.TETRA);
  assert.equal(decodeTypeName("SurfaceCondition3D4N").vtkCellType, VtkCellType.TETRA);
});

test("shell, membrane and surface elements are faces, solid shells are not", () => {
  // The names and shapes registered by Kratos 10.4.3.
  for (const name of [
    "ShellThinElementCorotational3D4N", "ShellThickElement3D4N", "MITCThickShellElement3D4N", "MITCThickShellCorotationalElement3D4N",
    "MembraneElement3D4N", "SurfaceElement3D4N", "SurfaceMassElement3D4N", "HelmholtzSurfaceElement3D4N",
  ]) assert.equal(decodeTypeName(name, "Elements").vtkCellType, VtkCellType.QUAD, name);
  assert.equal(decodeTypeName("SurfaceElement3D6N", "Elements").vtkCellType, VtkCellType.QUADRATIC_TRIANGLE);
  assert.equal(decodeTypeName("SurfaceElement3D8N", "Elements").vtkCellType, VtkCellType.QUADRATIC_QUAD);
  assert.equal(decodeTypeName("SurfaceElement3D9N", "Elements").vtkCellType, VtkCellType.BIQUADRATIC_QUAD);
  assert.equal(decodeTypeName("ShellThinElement3D3N", "Elements").vtkCellType, VtkCellType.TRIANGLE);
  assert.equal(decodeTypeName("SolidShellElementSprism3D6N", "Elements").vtkCellType, VtkCellType.WEDGE);
});

test("three nodes on a line are a curved edge, not a triangle", () => {
  for (const name of ["LineCondition2D3N", "LineCondition3D3N", "AxisymLineLoadCondition2D3N", "SmallDisplacementLineLoadCondition3D3N"]) {
    assert.equal(decodeTypeName(name, "Conditions").vtkCellType, VtkCellType.QUADRATIC_EDGE);
  }
  for (const name of ["LinearTimoshenkoBeamElement2D3N", "LinearTrussElement3D3N"]) {
    assert.equal(decodeTypeName(name, "Elements").vtkCellType, VtkCellType.QUADRATIC_EDGE);
  }
  assert.equal(decodeTypeName("Line2D3", "Geometries").vtkCellType, VtkCellType.QUADRATIC_EDGE);
  assert.equal(decodeTypeName("Line3D3", "Geometries").vtkCellType, VtkCellType.QUADRATIC_EDGE);
  // "Linear" is not "Line".
  assert.equal(decodeTypeName("NavierStokesLinearLogWallCondition3D3N", "Conditions").vtkCellType, VtkCellType.TRIANGLE);
});
