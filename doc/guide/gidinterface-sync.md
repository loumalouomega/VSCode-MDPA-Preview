# Syncing with GiDInterface

The built-in problemtypes mirror [KratosMultiphysics/GiDInterface](https://github.com/KratosMultiphysics/GiDInterface), the interface Kratos itself ships for GiD. This page records what was compared, so a later sync is a diff rather than a rediscovery.

**Baseline:** GiDInterface `master` at commit `36c552f` (2026-09-04).

## What is aligned

| GiD app | Built-in | Notes |
|---|---|---|
| Structural | [`structural`](../reference/problemtypes/structural) | formulations (small/large displacement, mixed, shells, beams, trusses, cables), static / dynamic / eigenvalue strategies, Newmark and Bossak schemes, Rayleigh damping, non-linear convergence criteria, linear solver, rotation and strain DOFs, initial conditions and loads |
| Fluid | [`fluid`](../reference/problemtypes/fluid) | monolithic QSVMS / DVMS / FIC / VMS with BDF2 or Bossak, fractional step, wall law, custom constraints, gravity, skin / no-skin split |
| CompressibleFluid | [`compressibleFluid`](../reference/problemtypes/compressibleFluid) | explicit compressible Navier-Stokes (2D) with shock capturing |
| EmbeddedFluid | [`embeddedFluid`](../reference/problemtypes/embeddedFluid) | embedded formulation, distance reading, drag, MMG adaptivity; the bounding-box wizard is not reproduced |
| FreeSurface | [`freeSurface`](../reference/problemtypes/freeSurface) | edge-based level set |
| ConvectionDiffusion | [`convectionDiffusion`](../reference/problemtypes/convectionDiffusion) | stationary / transient, convergence criteria, heat flux and thermal face |
| PotentialFluid | [`potentialFlow`](../reference/problemtypes/potentialFlow) | far field, wake, body |
| ShallowWater | [`shallowWater`](../reference/problemtypes/shallowWater) | the three solvers and their schemes, adaptive time step, initial perturbation, imposed flow |
| Buoyancy | [`buoyancy`](../reference/problemtypes/buoyancy) | `ThermallyCoupled` with the Boussinesq force |
| ConjugateHeatTransfer | [`conjugateHeatTransfer`](../reference/problemtypes/conjugateHeatTransfer) | fluid and solid domains, interface lists, modelers |
| FSI | [`fsi`](../reference/problemtypes/fsi) | partitioned Dirichlet-Neumann, ALE mesh solver, interface mapper |

Saved cases from earlier versions keep working: field ids are unchanged and regrouping is purely visual.

## Where the extension deliberately differs

- Process lists follow GiD (`initial_conditions_process_list`, `constraints_process_list`, `loads_process_list`, `list_other_processes`), with the per-physics lists of the coupled apps. Thermal heat flux and thermal face live in the constraints list, as GiD writes them.
- Coupled problemtypes slice the mesh you have open instead of expecting one per physics, and refuse a case with a missing domain or interface before writing anything. FSI also checks that the interface sides pair one-to-one, carry boundary cells of the right dimension and overlap, and its driver records the coupling iterations of every step. The generic CoSimulation problemtype (`cosim`) has no GiD counterpart; its shape follows the CoSimulationApplication's Mok FSI benchmark (see [Coupled Simulations](./coupled-simulations)). Thermo-Mechanical likewise has no GiD app (GiDInterface has no ThermoMechanical app): its shape follows the upstream solver test JSONs, and it is the one coupled problemtype that shares a single case mesh between domains instead of slicing it.
- Potential flow writes the far field with `apply_far_field_and_wake_process` (the process current Kratos ships; GiD still names the older `apply_far_field_process`), and offers no 3D wake, wing-tip or 3D body entries because GiD itself only writes a `placeholder_process` for them.
- The new problemtypes are written from GiDInterface's writers and have not been solver-run in this repository.

## Not provided

Dam, GeoMechanics, PFEM and its variants, Stent, CDEM, DEMPFEM, FluidDEM and StenosisWizard. (DEM left this list in 5.60.0, roadmap item 69 increment 2: seeded spheres over rigid FEM walls, from the pinned DEMApplication's own test shapes; extended with particle injectors in 5.61.0, pre-placed clusters in 5.62.0 and cluster injectors in 5.64.0. MPM left it in 5.63.0: body + background grid, gravity and grid displacements, extended in 5.64.0 with slip boundaries and particle loads — coupling interfaces remain to be authored.)

Structural **Contact** left this list in 5.44.0 (former roadmap item 55): it is authored for the structural problemtype from Kratos' ContactStructuralMechanicsApplication (mortar ALM frictionless/frictional, penalty and mesh tying) rather than from GiDInterface, which has no structural Contact app of its own — see [Contact](./contact).

## Updating

Compare `apps/<App>/xml/{Elements,Conditions,Strategies,NodalConditions,ConstitutiveLaws,Materials,Processes}.xml`, the `*.spd` trees and `write/writeProjectParameters.tcl` with the matching built-in in `src/problemtype/builtins/`. Keep field ids stable, add new options as fields in a group, regenerate the Python ports with `node scripts/problemtype-to-python.mjs <id>`, and update the baseline commit above.
