# Structural Contact

The structural problemtype can author **contact** and **mesh tying** with Kratos' [ContactStructuralMechanicsApplication](https://github.com/KratosMultiphysics/Kratos/tree/master/applications/ContactStructuralMechanicsApplication): mortar (segment-to-segment) formulations with dual Lagrange multipliers, solved with a semi-smooth Newton method. **Contact** is a card in the Problemtype sidebar, below the Restart and Parallel cards.

## Pairs

A contact **pair** names two SubModelParts:

| Side | Meaning |
|---|---|
| **slave** | The surface the formulation is built on. Its line (2D) or surface (3D) conditions are the interface. |
| **master** | The side it presses against — another boundary part, or the other body's Parts part, the way Kratos' own test cases do it. |

Pairs are authored in the card (typed or picked from the SubModelPart tree). Kratos' contact processes index the pairs of one process entry `"0".."9"`; Generate chunks further pairs into additional entries automatically, so there is no count cap. MCP and headless workflows author the same list through the case state (`CaseState.contact.pairs`), and `problemtype_describe` lists the available formulations.

## Formulations

| Formulation | Kratos `contact_settings.mortar_type` | Process | Extra fields |
|---|---|---|---|
| **Tie (mesh tying)** | `ComponentsMeshTying` for vector tied variables (default `DISPLACEMENT`), `ScalarMeshTying` for scalar ones | `mesh_tying_process` | tied variable (default `DISPLACEMENT`), static condensation |
| **ALM frictionless** | `ALMContactFrictionless` | `alm_contact_process` | — |
| **ALM frictional** | `ALMContactFrictional` | `alm_contact_process` | Coulomb friction coefficient |
| **Penalty** | `PenaltyContactFrictionless` / `PenaltyContactFrictional` | `penalty_contact_process` | Coulomb friction coefficient (0 = frictionless) |

Pairs that share the formulation and every process-level setting (search factor; for tying also the tied variable and the static-condensation choice) are written into one group of process entries — further pairs than Kratos' `"0".."9"` indexing holds are chunked into additional entries; a pair that differs in a process-level setting starts its own group, because Kratos' process validates one scalar per key. Every entry carries the application's module path, so the generated case requires `ContactStructuralMechanicsApplication` and the Run path and MCP `checkInstall` probe refuse to launch without it, naming it.

## What Generate writes

Two blocks in `ProjectParameters.json`, nothing else:

- `solver_settings.contact_settings: { "mortar_type": … }` — its presence makes the structural solver wrapper pick the contact solver (`contact_structural_mechanics_static/implicit/explicit_dynamic_solver`); the analysis stage stays `structural_mechanics_analysis`.
- `processes.contact_process_list: [ … ]` — the contact process(es), with the dotted slave parts under `contact_model_part` (or `mesh_tying_model_part`) and the master parts under `assume_master_slave`.

Contact is an active-set problem, so Generate always sets `analysis_type: "non_linear"` and writes the structural convergence fields (`residual_criterion`, relative and absolute tolerances, `max_iteration`) when the authored primal was linear; each process resolves its part names relative to `model_part_name`, lists both the slave and master surfaces under `contact_model_part` / `mesh_tying_model_part`, and names the slave under `assume_master_slave`.

Only settings you set are written. Kratos' processes validate and fill in their own defaults (search parameters, integration order, frictional law, ALM scale factors), so the document stays small and stays valid across Kratos versions. A **search factor** (radius in element sizes, Kratos' default 3.5) and the tying options are written only when you change them.

## Checks before Generate

The same mesh checks the coupled-problemtype interfaces use apply to both sides of every pair:

- A side that is not in the mesh, or holds no nodes and no cells, refuses generation by name.
- A side holding volume cells but no boundary conditions is a warning: Kratos' processes flag the part's whole node set — interior nodes included — as the interface. Assign line/surface conditions on the boundary instead.
- A node-only side is accepted (Kratos constructs the contact conditions from the nodes; its own tests do this) and reported as information, with the recommendation to use conditions.
- A pair whose sides do not overlap in space is a warning with the measured separation: contact between bodies that never come near each other does nothing. Unlike an FSI interface, a pair may legitimately start separated and close during the run.

The refusals are the same words from Generate, the Preflight card and MCP `case_validate` (`contact-part-missing`, `contact-side-empty`, `contact-self-pair` codes with clickable targets, plus the warning/info codes).

## Refusals

- **Other problemtypes**: contact is authored for the structural built-in (and its shipped Python port) only.
- **Eigenvalue and harmonic analyses** have no contact solver — refused by name.
- **The MPI variant** has no distributed contact strategy — refused by name (turn the Parallel card's MPI off).
- **Self contact** (one part against itself, an empty master list in Kratos) is not authored yet; a pair with the same part on both sides is refused.
- **MPC contact** (`mpc_contact_settings`), the axisymmetric mortar types and the adaptive-remeshing contact solver are not exposed.

## Results

The mortar formulations publish nodal contact results worth printing: `AUGMENTED_NORMAL_CONTACT_PRESSURE` (effective contact pressure), `WEIGHTED_GAP`, `LAGRANGE_MULTIPLIER_CONTACT_PRESSURE` and, for frictional pairs, `WEIGHTED_SLIP`. While the case declares pairs, the Output card offers them as one-click additions to the nodal-variables list; the solver also sets the `ACTIVE`, `SLAVE` and `MASTER` flags, which show up as nodal flag output you can add by name.

The convergence history keeps working: the contact solver wraps the standard structural criteria with mortar criteria automatically, and the generated driver's convergence adapter reads the same stage hook it always does.

## Status

The document shapes and key names were verified against the pinned Kratos sources and its own test cases (`mesh_tying_test`, `penalty_frictionless_contact_test_3D`, the ALM frictionless tests), then exercised by real Kratos 10.4.4 solves through `scripts/verify-contact/run.mjs` (2/2 checks, 2026-12-19). Two blocks with non-matching interface meshes (2 vs 4 segments) tied by `mesh_tying_process` reproduce the single-block displacement under 0.005 m tension at all 21 matched interface/node positions with relative error 0.363 % (0.00001819 m against a 0.005014 m reference; limit 2 %). A Hertz frictionless half-disk on a near-rigid plate reproduces the closed-form line-contact half-width 0.5 with fitted half-width 0.50332 (0.664 % error) and active-node extent 0.51366 (2.73 %; limit 10 %). The real runs drove the generation fixes above: non-linear solver settings, relative part names, both sides in the search list, the slave in `assume_master_slave`, and component-wise tying for vector variables.
