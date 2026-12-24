# Structural Optimization

The **Structural Optimization** problemtype writes a case for Kratos' [OptimizationApplication](https://github.com/KratosMultiphysics/Kratos/tree/master/applications/OptimizationApplication): the algorithm-based optimizer driven by `optimization_parameters.json` and `OptimizationAnalysis`. The primal analysis is set up exactly as in the [Structural Mechanics](./simulation#built-in-problemtypes) problemtype, and three lists on top of it describe the optimization problem: the **responses** it can measure, the **controls** it may change, and the **constraints** that must hold. Progress is followed in the **Optimization progress** panel, in Kratos Runs and through MCP; the per-iteration design fields open in the timeline viewer.

The older ShapeOptimizationApplication is not targeted.

::: info Solver-verified slices
The documents follow the OptimizationApplication's defaults and test cases at Kratos master (read 2026-10-14). `scripts/verify-optimization-rom/run.mjs --item 18` (10/10 checks against Kratos 10.4.4) exercises one run per control: a material control lowers `strain_energy` `9.311305764e-3 → 9.187224437e-3` over 4 rows with design-field frames (`Structure.Solid_0_0.vtm`); a thickness control lowers mass `39.25 → 39.00686546` with the implicit filter and adaptive sigmoidal projection (penalty 1); a shape control lowers mass `3925 → 2540.049134` with the explicit linear filter (radius 0.4), `nearest_entity`/cosine damping on `Structure.Support` `[true,true,true]` and no mesh motion; and a SIMP control lowers `strain_energy` `9.49539942e-8 → 9.41857341e-8` with density penalty 1, Young penalty 3 and 2 materials. A Stop ends cleanly (`exit 0`, `[stop requested - finalizing]`, well-formed summary), and solver-captured summaries live under `src/test/fixtures/optimization/` (pinned by `optimizationSummary.test.ts` and `mcpOptimizationRom.test.ts`). The shape control's mesh-moving analysis was also exercised end-to-end: two steepest-descent iterations lowered mass 3925 → 3576.084475 kg, the three design-field frames had no inverted element (worst shape ratio 0.8887), and the same step with design-surface-only motion inverted 6 elements in frame 2. Generation and the launch probe refuse a missing `MeshMovingApplication` by name only while that option is selected. The thermal primal response remains blocked upstream (former item 77; probed 2026-12-19 against Kratos 10.4.4: OptimizationApplication exposes no thermal response type and the ConvectionDiffusionApplication `point_temperature` response is a standalone adjoint response, not an OptimizationApplication base response).
:::

## Set up a case

Pick **Structural Optimization** in the Problemtype dropdown (the *Optimization* group). The sidebar shows the Structural forms, conditions and materials (the primal), followed by the **Setup** stage and the **Optimization** section.

### Primal analysis

The primal is the structural analysis evaluated once per iteration. It must be **static**, and a **linear strain energy** response needs a **linear** primal with at least one load; Generate refuses the case otherwise. Assign the Parts, supports, loads and materials as for a Structural case.

### Responses

A response is a quantity of the design that can be the objective or a constraint. A new case has two: `mass` and `strain_energy`.

| Type | Kratos response | Settings |
|---|---|---|
| Mass | `mass_response_function` | evaluated parts, perturbation size |
| Linear strain energy | `linear_strain_energy_response_function` | evaluated parts, perturbation size; evaluated on the primal |
| Geometric centroid deviation | `geometric_centroid_deviation_response_function` | evaluated parts |
| Discrete value residual | `discrete_value_residual_response_function` | container (nodal, element, condition, …), variable, residual type, discrete values |

A response with no parts is evaluated on the whole model part.

### Controls

A control is a design quantity the optimizer changes over a design region. Add at least one, and give it at least one SubModelPart.

| Type | Kratos control | What changes |
|---|---|---|
| Material property | `material.material_properties_control` | a property of the region's Properties (Young modulus, density, Poisson ratio or thickness) |
| Shell thickness | `thickness.shell_thickness_control` | the thickness of shell elements, between two physical thicknesses, through a filter and a projection |
| Shape (vertex morphing) | `shape.vertex_morphing_shape_control` | node positions of the design surface, filtered (implicit Helmholtz or explicit vertex morphing), with optional damped parts and filter-based mesh motion |
| Topology (SIMP) | `material.simp_control` | element densities of a volume region, interpolated between a list of materials (densities with increasing Young moduli) through a projection |

Filter radii are in mesh length units. A shell thickness control needs exactly two physical thicknesses; filter-based mesh motion needs the implicit filter; a SIMP control needs at least two materials with as many Young moduli as densities, increasing with density. Two controls that change the same quantity on the same SubModelPart are refused. The shape control's **Mesh motion** can instead select *Mesh-moving analysis (structural similarity)* (former roadmap item 77): interior nodes then move by a MeshMovingApplication solve (`mesh_motion_solver_settings` with the primal model part and a time step you set), and generation requires MeshMovingApplication only while that option is selected. Without it, larger shape changes tangle the interior mesh; the acceptance run at the same 0.25 step finds 6 inverted elements with design-surface-only motion and none with the structural-similarity solve (worst relative shape quality 0.8887).

### Constraints

A constraint names a response, a relation (`<=`, `<`, `=`, `>=`, `>`) and a reference: the response's **initial value**, or a **fixed value** in the scaled units the optimizer works in. The extra settings depend on the algorithm: gradient projection takes a scaling and a violation scaling, and the relaxed gradient projection algorithms take a buffer factor, a maximum constraint weight and a tolerance.

The objective's response may not also be a constraint.

### Optimization section

| Group | Settings |
|---|---|
| Objective | the response (a dropdown of the responses above), minimize or maximize, scaling |
| Algorithm | steepest descent, Nesterov accelerated gradient, Adam, gradient projection, relaxed gradient projection or momentum relaxed gradient projection; max iterations; the algorithm's own settings (momentum, Adam β₁/β₂/ε, correction size, history size…) appear only for the algorithm that reads them |
| Line search | constant, Barzilai–Borwein or quasi-Newton Barzilai–Borwein step; initial and max step; gradient scaling |
| Convergence | stop on max iterations only, or also on the search-direction norm, average improvement, a target value, a magnitude reduction or no improvement (patience) |
| Output | summary file name, whether to write the design fields as VTU, and their format |

Steepest descent, Nesterov and Adam take no constraints; pick a projection algorithm to use them. The initial step is in the units of the control, so a Young modulus control needs a step comparable to the modulus.

Renaming a response in the Setup stage updates the objective and every constraint that names it. A name that no longer exists is shown in red, and Generate refuses the case naming it.

## What Generate writes

| File | Contents |
|---|---|
| `optimization_parameters.json` | `problem_data`, the model part read from the case mesh, the primal analysis (`kratos_analysis_execution_policy` named `primal`), `responses`, `controls`, `algorithm_settings` and the output processes (the ascii summary and, optionally, the design-field VTU output) |
| `primal_parameters.json` | the structural solver document of the primal, reading the model part the optimizer already holds (`input_type: use_input_model_part`) and writing no output of its own |
| `StructuralMaterials.json` | the primal's materials, as for a Structural case |
| `MainKratosOpt.py` | the driver: imports the structural application, builds `OptimizationAnalysis` and runs it |
| `kkss_optimization_stop.py` | a small process the optimizer runs every iteration, so a **Stop** finishes the run cleanly |

Run the case with **Run case** as for any other problemtype. **Stop** asks the optimizer to stop at the next iteration; the driver then finalizes the analysis, so the summary file is closed and reads *stopped* rather than *incomplete*.

## Follow the run

**Optimization progress panel.** Advanced ▸ **Optimization progress…** (or the *Kratos MDPA: Optimization Progress…* command) opens a panel on the left of the preview showing:

- the formulation, e.g. *minimize strain_energy s.t. mass ≤ initial; controls: stiffness*;
- the verdict: running, finished, stopped, incomplete (no end-of-file marker: the run was killed or crashed) or no data yet;
- the objective against the iteration, with its change since the first iteration;
- each constraint's standardized value against the iteration, with a dashed zero line (at or below zero is satisfied);
- the last iterations as a table.

Its buttons open the full history in the [Plots workspace](./scientific-plots), open the design fields, export the summary as CSV, and export the final optimized geometry as STEP. The panel refreshes as the optimizer writes new iterations.

**Kratos Runs.** A run of an optimization case shows a row such as *iter 7/10 · objective −10.7% · 1/1 constraints satisfied*. Its context menu has **Plot Optimization History**, **Open Design Fields** and **Export Optimized Geometry as CAD…**.

**Design fields.** With *Write design fields* on, the optimizer writes the controls and their updates per iteration under `Optimization_Results/` and the primal solution under `Optimization_Solution/` (one folder for both would lose the densities of a SIMP run, a Kratos file-name collision). Where the dense material reaches the domain boundary, or the contour is not closed, the topology export cuts the solid from the volume with MMG; a design with an enclosed cavity is refused because the STEP writer cannot represent one. **Open design fields** opens them in the mesh preview with a timeline, one step per iteration; colour by a field such as `YOUNG_MODULUS`, `PHYSICAL_THICKNESS` or a gradient in the Field panel.

**Optimized geometry as CAD.** The final design-field frame goes through the [STEP export](./cad-import-export#exporting-an-optimization-result-as-cad): shape runs write the frame mesh (vertex morphing moved the nodes), SIMP runs contour a density field at a threshold first. The fit ask, the `<stem>.cad.json` companion and every refusal are the STEP export's own.

**MCP.** `case_optimization` returns the same summary, verdict and rows, `case_optimization_cad` writes the optimized solid as STEP, and `case_status` carries a compact copy. See [MCP Server](./mcp).

The summary is classified by the response names in the case's own `optimization_parameters.json`, never guessed from column names. A cell that is not a number is a gap, never 0.
