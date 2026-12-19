# Coupled Simulations (FSI and CoSimulation)

Two built-in problemtypes couple the fluid and structural solvers: **Fluid-Structure Interaction** (`fsi`, over the FSIApplication) and **Generic Coupling (CoSimulation)** (`cosim`, over the CoSimulationApplication). Both are built from the Fluid and Structural Mechanics problemtypes, so their fluid and structure fields, conditions and materials are the same ones those problemtypes use, prefixed per physics.

::: info Solver-verified
The case shapes follow Kratos master (read 2026-10-15): the FSIApplication's partitioned solver, and the CoSimulationApplication's Mok FSI benchmark (`tests/fsi_mok`). `scripts/verify-coupled/run.mjs` (5/5 checks) runs the generated FSI Mok wall setup and the same case through CoSimulation against Kratos 10.4.4 (needs FSI, CoSimulation, Mapping, MeshMoving, FluidDynamics, StructuralMechanics and LinearSolvers applications): FSI finishes 3 coupled steps with coupling iterations `[10,5,3]`, verdict `converged` and final residual `5.6707e-9`; CoSimulation weak finishes in 16.6 s with verdict `unavailable`; CoSimulation strong+ALE finishes with iterations `[1,3,2]` and residual `1.881e-6`; isolated-run output rows attribute three files each to Fluid and Structure; and all six frozen result receipts verify. Coupled convergence records are captured as `src/test/fixtures/convergence/{fsi_mok,cosim_mok_weak,cosim_mok_strong}.jsonl` and pinned by `coupledConvergenceFixtures.test.ts` and `coupledOutputs.test.ts`.
:::

## Which one to choose

| | Fluid-Structure Interaction | Generic Coupling (CoSimulation) |
|---|---|---|
| Analysis | one `FsiAnalysis` nesting both solvers | one `CoSimulationAnalysis` driving two separate solvers |
| Files | `ProjectParameters.json`, `MainKratos.py` | `ProjectParametersCoSim.json`, `ProjectParametersCFD.json`, `ProjectParametersCSM.json`, `MainKratosCoSim.py` |
| Coupling | always iterated (Dirichlet-Neumann with relaxation or quasi-Newton acceleration) | weak (one exchange per step) or strong (iterated to a criterion) |
| Fluid mesh | always moves (ALE mesh solver) | moves only when *Move the fluid mesh (ALE)* is on |
| Applications | FluidDynamics, StructuralMechanics, MeshMoving, Mapping, FSI | CoSimulation, FluidDynamics, StructuralMechanics, Mapping (+ MeshMoving with ALE) |

## Setting up a case

1. Open one mesh that contains both bodies. Each physics is a **domain**: assign its body with *Fluid body* / *Structure body*, and its conditions as you would in the single-physics problemtype.
2. Mark the interface on **both** sides: a fluid-side SubModelPart (*FSI fluid interface* or *Coupling interface (fluid side)*) and a structure-side one. Several interface pairs are allowed; the n-th fluid side is coupled with the n-th structure side, in the order you assigned them.
3. Assign materials to both bodies and generate. Generate writes one mesh per physics (`<name>_Fluid.mdpa`, `<name>_Structural.mdpa`), sliced from the open mesh, and one materials file per physics.
4. If a participant needs a setting neither form declares, use the **Additional settings** card: CoSimulation shows one JSON box per document (`ProjectParametersCoSim.json`, `ProjectParametersCFD.json`, `ProjectParametersCSM.json`), and each patch is merged last into its own document only. The materials files and the driver have no box. See [Additional settings](./simulation#additional-settings).

## What Generate checks

Generate refuses the case, writes nothing, and names what to fix when:

- a domain has no body, or an interface side is not assigned;
- the two sides of an interface are assigned a different number of times (they pair one-to-one);
- an interface side has no boundary cells of the right dimension: line conditions or elements in 2D, surface (face) conditions or elements in 3D. A mapper needs geometry, so a part holding only nodes is refused;
- the two parts of a pair do not overlap in space (their bounding boxes are compared with a tolerance of a millionth of the mesh diagonal), which usually means the pairing order is wrong;
- the fluid's time-stepping values are unusable;
- CoSimulation only: strong coupling is chosen without ALE mesh motion (the fluid would never see the structure's displacement), or *ALE mesh displacement* is assigned while ALE is off.

The same checks run in the sidebar's Preflight card and in MCP `case_validate`.

## CoSimulation options

The **Coupling** section of the CoSimulation problemtype:

- **Coupling** — *Weak* writes `coupled_solvers.gauss_seidel_weak`. *Strong* writes `coupled_solvers.gauss_seidel_strong` with **Max coupling iterations** (`num_coupling_iterations`, default 10) and one `relative_norm_previous_residual` criterion per interface pair on the fluid interface displacement, with **Absolute** and **Relative tolerance** (default 1e-5 each).
- **Convergence accelerator** (strong coupling) — *MVQN* (default), *IQN-ILS*, *Aitken relaxation* (with its four relaxation bounds under Advanced) or *None*, one per interface pair on the fluid interface displacement.
- **Predictor** — *Average value* (with the weight β), *Linear* (from the interface velocity, which adds a `VELOCITY` data entry per pair) or *None*.
- **Mapper** — the MappingApplication mapper between every pair: nearest element (default), nearest neighbor, or barycentric (which interpolates on lines in 2D and triangles in 3D).
- **Move the fluid mesh (ALE)** — the fluid participant becomes an `ale_fluid` solver with **Mesh motion solver** structural similarity or Laplacian. Its interfaces follow the structure, the fluid receives the displacement as `MESH_DISPLACEMENT`, and `processes.ale_boundary_conditions` holds the mesh fixed on the interfaces and on every boundary you mark with *ALE mesh displacement*.

The structure reads the fluid `REACTION` as its `POINT_LOAD` with the sign swapped (a reaction is the force on the fluid) and sends its `DISPLACEMENT` back. Pair *i* exchanges data named `fluid_interface_load`, `fluid_interface_load_2`, … so a single-pair case keeps the plain names.

## Required Kratos applications

Every generated driver starts by checking that `KratosMultiphysics` and each application the case needs can be imported, before it reads or writes anything. A missing one stops the run with exit code 3 and a line naming it. The applications are those the analysis stage and the generated documents name (`kratos_module`, a linear-solver factory key), plus those a problemtype declares (MeshMoving only when ALE is on). They are recorded in `kkss-preparation-v1.json`.

Before launching, **Run** asks the configured Python the same question and refuses with the list of missing applications instead of starting a run that would fail. When that probe cannot answer (no Python found, a timeout), the run starts and the driver's own check stands behind it. MCP `case_run` does the same, and `case_validate` with `checkInstall: true` reports the missing applications without running anything.

## Coupling iterations in the convergence history

Both drivers write one record per coupled step to `kkss-convergence-v2.jsonl`, which the Kratos Runs view, the convergence plot and MCP `case_convergence` read like any other run:

- **FSI** records the number of coupling checks of the step, whether the FSIApplication's own criterion converged, and the interface residual of each check, normalised as the solver logs it (`|res|/sqrt(nDOFS)`).
- **CoSimulation, strong** records the coupling iterations, whether the coupled solver converged, and per iteration the largest `|r|/sqrt(n)` over its criteria.
- **CoSimulation, weak** evaluates no criterion, so a completed weak run is reported as *unavailable*, never as converged.

The tree row reads, for example, *Convergence — step 12 · res 2.1e-6 · 4 coupling iterations · converged*. Residual units are undeclared.

## Solver-live monitors, adapters and per-solver outputs

A monitor defined with `liveInterval` (optional; absent means every solver step) is written by the solver-live hook in the generated `MainKratos.py` driver, independent of the VTK cadence: the config and small helper module are written beside the case, the hook samples `history` monitors and region `boundaryMean`/`boundaryIntegral`/`mean`/`min`/`max`/`sum` sources every N solver steps, and `case_monitors` exposes both the saved-frame table and the `live` stream. Coordinate `point` and `strainGauge` monitors stay saved-frame sources with an explicit unsupported reason. `scripts/verify-monitors-convergence/run.mjs` (3/3) verifies a thermal 16×16-triangle case: the first live row lands at 0.174 s with no saved frame yet (`vtkAtFirstLive: 0`), the run reports `liveAvailable: true` while its status is `detached`, and after finishing the 200-step history and 8-step surface-mean streams match saved frames at all four shared steps to `1.428e-12` and `1.4788e-11` relative; a user-defined JS problemtype gets the generic adapter (`kkss.generic-convergence`) and a real Kratos run converges with 3 steps/4 records; Buoyancy and CHT drivers carry `kkss.buoyancy-convergence`/`kkss.cht-convergence`; and an optimization case reports `available: false, supported: false` naming the unsupported adapter. Real Kratos convergence fixtures cover converged, not-converged and killed runs under `src/test/fixtures/convergence/`.

Coupled runs attribute outputs per solver: `discoverOutputs` reads each solver document and counts its configured output files (Fluid/Structure rows), shown by the Kratos Runs tree; isolated run receipts freeze each run's artifacts.

## Thermo-Mechanical (two-way, one shared mesh)

The **Thermo-Mechanical** problemtype (`thermoMechanical`, roadmap item 68) couples conduction and structural mechanics differently from everything above: there is no interface to mark and no mesh slicing. Both domains read the **one shared case mesh** — Generate writes a single adapted `.mdpa` (plus `StructuralMaterials.json` and `ConvectionDiffusionMaterials.json`) — and the solver's `ThermoMechanicallyCoupled` (`convection_diffusion_analysis`) imports it into `Structure` and clones it into `ThermalModelPart` on shared nodes, so `TEMPERATURE` lives on the structural nodes. The structural time stepping owns the clock; each step solves thermal first, then structural. The standard `vtk_output` runs on `Structure` and includes `TEMPERATURE` alongside `DISPLACEMENT`.

Set it up like the single-physics problemtypes: assign the body as *Structure body* and *Thermal body* (usually the same SubModelPart), give the structure a **Thermal** law (`ThermalElasticIsotropic3D` / `ThermalLinearPlaneStrain` / `ThermalLinearPlaneStress`, with the expansion coefficient and reference temperature), the thermal side its conductivity/density/specific heat, and temperature/heat-flux conditions on the thermal side. Generate refuses by name: a non-thermal structural law (it would silently decouple the thermal strain), a non-positive thermal property, and eigenvalue/harmonic structural analyses. It needs StructuralMechanicsApplication and ConvectionDiffusionApplication (plus ConstitutiveLawsApplication for the thermal law). The shape follows the upstream thermo-mechanical test JSONs; `scripts/verify-thermal/run.mjs` verifies the free/clamped bar closed forms (`αΔT = 1.2e-4`, expansion error `3.3e-8`, clamped stress `EαΔT = 24 MPa`), the plain-elastic refusal and the staggered shared-mesh case (steady 300→400 K linear field to `9e-5 K`, tip expansion `0.00068193 m` vs analytic `0.00068220 m`).

## Python ports

`example/problemtypes/coupled.py` defines both problemtypes in Python (`fsi_py`, `cosim_py`) and is parity-tested against the built-ins, including the CoSimulation participant documents. It shows `domains`, `coupling_interfaces`, `driver_template` and an `extra_files` hook returning JSON documents; see [Authoring Problemtypes (Python)](./problemtype-python).

## Not provided

CoSimIO and external (non-Kratos) solvers, the FSIApplication's IBQN and randomized-SVD accelerators, and embedded FSI are not offered. MPI/Trilinos generator variants are offered and verified on 2 and 4 ranks (`scripts/verify-mpi/run.mjs`). Per-solver output rows and isolated-run attribution ship with the coupled output discovery and run-workspace receipts.
