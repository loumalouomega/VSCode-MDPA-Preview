# GiD binary postprocess fixtures

Real solver-written `.post.bin` files for the native GiD binary reader
(`src/parser/gidPostBinary.ts`):

- `MainModelPartTriangle.post.bin` — a StructuralMechanicsApplication test
  result: 5 nodes, 4 triangles, `DISPLACEMENT` (Nodal vector),
  `VOLUMETRIC_STRAIN` (Nodal scalar) and `CAUCHY_STRESS_VECTOR` (matrix on
  Gauss points).
- `eigen_tutorial.post.bin` — a Kratos 10.4.2 eigen run with volume, skin and
  point mesh sections and 20 `EigenVector_Animation` steps per mode; the reader
  keeps the primary volume mesh and each mode's unscaled step once.
- `dem_spheres.post.bin` — a Kratos 10.4.4 DEMApplication run (`Templates`-less
  generated case: four seeded `SphericParticle3D` spheres above a rigid wall,
  `PostVelocity`/`PostRadius`/`PostDisplacement` on, final time 0.05 s). It
  exercises the `Sphere` element layout (`ElemType Sphere Nnode 1`, records
  `[id][node][radius][material]`) and Nodal `VELOCITY`/`RADIUS` results; the
  four particles include one bounced upward with `VELOCITY_Z ≈ 0.5097` and
  three still falling at `VELOCITY_Z ≈ -0.4905` m/s. Captured 2026-12-19 with
  the `verify-dem-mpm` harness.
- `dem_circles.post.bin` — a Kratos 10.4.4 DEMApplication 2D run
  (`CylinderPartDEMElement2D`: two circles above a rigid edge wall, final time
  0.002 s). It exercises the `Circle` element layout (the element record adds
  the plane normal after the radius) and Nodal `VELOCITY`/`RADIUS` results;
  captured 2026-12-19 with the `verify-dem-mpm` harness.
