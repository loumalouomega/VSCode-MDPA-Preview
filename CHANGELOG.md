# Changelog

All notable changes to the **Kratos MDPA Preview** VS Code extension are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [6.4.0] - 2026-12-19

### Added

- **Thermal, thermo-mechanical, still-air and multi-stage solver runs (roadmap items 57, 58, 68, 108 and 109 closed).** New `scripts/verify-thermal/run.mjs` drives generated cases through `caseRun` against a real Kratos install (needs `StructuralMechanicsApplication`, `ConvectionDiffusionApplication`, `LinearSolversApplication` and `ConstitutiveLawsApplication`), prints PASS/FAIL per check and writes `verify-thermal.json`. **Item 57:** a linear then non-linear static structural two-stage case writes `vtk_output_linear`/`vtk_output_nonlinear` (2 frames each) with stage-labelled convergence step/end records and identical tip displacement (`-2.2285715e-8 m`, relative difference 0); a uniform-heating transient case split across two convection-diffusion stages produces exactly `400, 500, 600, 700 K` matching the single-stage reference frame for frame; removing an assigned SubModelPart is refused by the ordinary preflight check (`smp-missing`: `Assignment "pointLoad": SubModelPart "Loaded" is not in the mesh.`). **Item 58:** a transient thermal solve (1e-9 s step) started from the linear field `300 + 10*x` reports `300/310/310/300 K` exactly on its first output frame both as an expression and as a spatial field source sampled onto a nine-node finer mesh (Assign omitted, `case_case.mdpa` carries the NodalData, preparation `fieldSources` covered 9/9). **Item 68:** a four-element steel bar verifies the closed forms and coupling — the free bar expands at αΔT = `1.2e-4` (max relative strain error `3.3e-8`) with von Mises stress `2.4e-7 Pa` (zero); the clamped bar reads |σ| = EαΔT = 24 MPa with zero relative error; a plain elastic law on the two-way problemtype is refused by name naming its missing `THERMAL_EXPANSION_COEFFICIENT`; the two-way staggered case preflights clean (0 errors, 0 warnings) and solves a shared-mesh steady 300→400 K linear field to `9e-5 K`, its mean tip expansion `0.00068193 m` matching the analytic integral `0.00068220 m` within 0.04 %. **Item 108:** stationary solves of the 100 × 100 × 2 mm plate at 5 W match hand calculations of the same correlations with and without radiation — vertical `342.414 K`/`322.020 K` (hand error `8e-6 K`/`7e-4 K`, mean h `5.6676`/`4.7677 W/m²K`) and laid flat `330.967 K`/`318.599 K` (mean h `7.7625`/`6.8788 W/m²K`), with the horizontal branch differing from the vertical one by >1 K and >1 W/m²K. **Item 109:** two blocks in series with a contact-resistance layer carry `2000.803 W/m²` against ΔT/(L₁/k₁A + R/A + L₂/k₂A) = `2000.800 W/m²` (`1.3e-6` relative, analytic node temperatures to `2e-5 K`); the R = 0 conforming perfect-contact case reproduces linear conduction exactly at VTK output precision, and a zero-resistance layer is refused by name. Guides `doc/guide/simulation.md` §Verifying the thermal, thermo-mechanical and multi-stage cases against a solver, `doc/guide/multi-stage.md` and their Spanish translations updated; roadmap items 57, 58, 68, 108 and 109 removed and item 68 retired.

- **Symmetry, ALE, contact, adaptive-remeshing, terminal and optimization/ROM solver acceptance (roadmap items 24, 46, 55, 67 and 70 closed; item 77's solver queue bullet retired while its thermal primal stays blocked upstream).** Five real-solver scripts retire every remaining Kratos-run verification-queue entry except item 69 (DEM/MPM), printing PASS/FAIL per check and writing `verify-*.json`. **Item 24:** `scripts/verify-symmetry/run.mjs` (3/3) mirrors a quarter-plate structural result twice and matches a full-plate solve at all 81 shared nodes component by component (max displacement and stress difference 0, opposite-sign `Ux` range `-4.7619046e-9…4.7619046e-9`), keeps scalar fields hoop-constant on a revolved axisymmetric pipe over 12 layers (max difference 0, max hoop displacement `1.856e-10`, radial error `1.7e-18`, axial 0) and maps all 300 copy nodes to source nodes 1–25; the Chromium copy-pick check `scripts/screenshots/check-mirror-view.mjs` confirms a pick on a mirrored copy names its source node. **Item 46:** `scripts/verify-fsi-ale/run.mjs` (4/4; needs the KKSS Mok tutorial assets via `--mok-dir`/`KRATOS_MOK_FSI_DIR`) runs the generated FSI setup for 3 coupled steps to 3 fluid VTK frames (43 s), measures max `MESH_DISPLACEMENT` `1.324928e-6`, and `mesh_ale_quality` reports 0 inverted elements in every frame over 9795 elements with worst `minShapeRatio` `0.9999919776`, `minMeasureRatio` `0.9999748997` (worst element 11). **Item 55:** `scripts/verify-contact/run.mjs` (2/2) ties two blocks with non-matching interface meshes (2 vs 4 segments) to the single-block displacement at 21 matched positions with relative error 0.3628 % (limit 2 %) and matches Hertz frictionless contact with fitted half-width 0.5033205 vs analytic 0.5 (0.664 % error; active extent 0.5136574, 2.73 %, limit 10 %). **Item 67:** `scripts/verify-adaptive/run.mjs` (4/4) adapts an L-shaped structural solve from 54 to 405 elements at target 400, corner density ratio 1.5465, preserved all six boundary SubModelParts non-empty, and lowered the next solve's global error `4.763851e-10 → 1.879882e-10` (indicator sum `2.666403e-9 → 2.631654e-9`). **Item 70:** `scripts/vscode-host/terminal-run-solver.mjs` drives the packaged extension in code-server with a real Kratos structural solve: a tracked terminal launch appears `running` with its convergence row and stops through the sentinel only (`cancelled`, `stopRung: "sentinel"`), a manual `python MainKratos.py` typed in the same integrated terminal is adopted and ends `finished` with exit code 0 from its own record, and killing the terminal of a long manual run reads `orphaned`, never `running`, while the solver is dead. **Item 77:** `scripts/verify-optimization-rom/run.mjs` (6/6) runs a shape optimization with MeshMovingApplication's structural-similarity motion on Kratos 10.4.4 (mass `3925 → 3576.084475 kg` over 2 iterations, `Mesh Moving Simulation` logged, no inverted design-field frame through item 46's series, worst shape ratio `0.8887`/measure ratio `0.7819`) and the same 0.25 step with design-surface-only motion (6 inverted elements in frame 2, worst shape ratio `-1.1228`/measure ratio `-0.5873`); it refuses a blocked `MeshMovingApplication` import and blocked TensorFlow import for ANN-enhanced ROM by name, and on a current Kratos master build with RBF support trains/runs an RBF-enhanced Galerkin ROM (6 samples, 14 runs, 6 ROM dofs, `projectionStrategy: "galerkin_rbf"`, singular values and RBF basis in `rom_data/`, `RBF-PROM` training logged, 6 ROM output folders). Guides `doc/guide/simulation.md` (new verification sections), `contact.md`, `optimization.md`, `reduced-order-models.md`, `running-a-case.md`, `symmetry-views.md` and their Spanish translations updated; roadmap queue items 24, 46, 55, 67, 70 and 77's solver bullet removed.

### Fixed

- **Contact generation disabled the active-set solver and misnamed its process parts.** Real Kratos 10.4.4 contact solves exposed that a linear structural form built the one-shot linear strategy (ignoring the contact active set), and that the generated processes needed part names relative to `model_part_name`, both slave and master surfaces in `contact_model_part`/`mesh_tying_model_part`, and the slave under `assume_master_slave`; vector-valued tying (default `DISPLACEMENT`) needs `ComponentsMeshTying`, not `ScalarMeshTying`. `src/problemtype/contact.ts` now emits `analysis_type: "non_linear"` with convergence defaults when the authored primal was linear, relative dotted part names, both search sides, the slave in `assume_master_slave`, and components tying for vector variables / scalar tying for scalars; `src/test/contact.test.ts` pins the corrected documents.
- **A killed terminal run could stay `running` on Linux because an unreaped zombie answered signal 0.** `isPidAlive` in `src/problemtype/runProcess.ts` now reads `/proc/<pid>/stat` on Linux and treats state `Z`/`X`/`x` (and a missing `/proc/<pid>` with `ENOENT`) as dead before the signal-0 fallback, so terminal sidecars reconcile to `orphaned` as the packaged real-solver check expects.
- **The mirrored-copy pick toast did not name the source node.** `webview/main.ts` appends `, source node N` when a mirrored pick carries both entity and source node ids, and `scripts/screenshots/check-mirror-view.mjs` now sweeps the expanded view to pick a mirrored copy and asserts the toast names a real source node (1–9) while the view stays view-only.
- **Still-air driver process could not start under Kratos.** The generated `kkss_still_air.py` `Factory` passed the whole process-list entry to `StillAirProcess` without unwrapping `settings["Parameters"]`, and classified conditions through `cond.GetProperties()` instead of the Python `Condition.Properties` attribute, so a real still-air solve failed during process initialization. `stillAirDriver.ts` now unwraps `Parameters` and reads `cond.Properties`; `stillAir.test.ts` pins both lines, and the real stationary solves above exercise the fixed driver.
- **Thermal contact layer nodes shared conductivity with both blocks, and 2D copies never moved.** Kratos' Convection-Diffusion elements read `CONDUCTIVITY` from nodes (`_assign_nodally_properties`), so the layer's material row overwriting interface nodes that also belonged to A or B smeared its conductivity into the adjacent blocks (the real solve gave a 13.7 K interface drop against 20 K and multidimensional temperatures); and in 2D the Newell normal of a two-point edge is zero, leaving the reference point's duplicated nodes unshifted. `emitContactLayers` now creates three coincident node groups per shared interface node — B's moved copies, the layer's bottom nodes and the layer's top nodes — keeps the layer's nodes out of A/B, ties each to the adjacent body node with same-variable TEMPERATURE `LinearMasterSlaveConstraint` rows, fixes tet orientation against the actual copied-node coordinates, and falls back to the into-B direction for 2D edge extrusion. `thermalContactLayer.test.ts` updates the 3D expectations (constraints, distinct copy sets) and adds the 2D case; the real solve above matches series conduction to `1.3e-6`.

## [6.3.0] - 2026-12-19

### Added

- **Real structural and coupled solver solves for from-field pressures, laminates, centrifugal loads, cyclic symmetry, stress error and the shake table (roadmap items 92, 96, 98, 99, 107 and 110).** `scripts/verify-structural/run.mjs` now runs all ten structural items against a real Kratos install (needs `FluidDynamicsApplication` as well as `StructuralMechanicsApplication` and `LinearSolversApplication`), printing PASS/FAIL per check and writing `verify-structural.json`. **Item 92:** the real fluid solve on `example/MDPA/cylinder_Fluid.mdpa` writes `PRESSURE`; mapping it onto a structural `surfacePressure` writes `POSITIVE_FACE_PRESSURE` NodalData (120/120 nodes covered, no Assign load process) and reproduces the fluid interface resultant force `(6.082821, -0.002196) N` with the structural reaction sum `(6.082829, -0.002195) N` (1.3e-6 relative error); a source shifted off the part is refused with `leaves 120/120 nodes uncovered (100.0% exceeds the allowed 5.0%)`. **Item 96:** the real solve exposed and fixed four generator bugs — a flat z=0 shell mesh is resolved as 3D through the new `STRUCTURAL_SHELL_FORMULATIONS` (passed through `resolveDomainSize` by generation, mesh planning and preflight); the laminate materials document puts `sub_properties` beside `Material`, each ply adds `EULER_ANGLES`, `ISOTROPIC_ANISOTROPIC_YIELD_RATIO` and a nested `LinearElasticPlaneStress2DLaw` sub-property, plus a top-level `POISSON_RATIO` from the first ply for CSDSG3's shear correction; and `vtkOutputProcess` drops the default `VON_MISES_STRESS` output for laminate cases because the pinned composite law segfaults when VTK extrapolates it. A 4×4 flat quad `[0/90]s` plate under 100 kN/m edge load matches CLT mid-plane strains to 1.6e-8 (εx) and 5.7e-8 (εy); loaded to Xt = 750 MPa, the 0° ply's maximum-stress failure index reads 1.00000002 (Tsai–Wu 1.123, reserve 0.924 because the cross-ply constraint leaves a 14.4 MPa transverse stress). **Item 98:** a 32×8 plane-stress annulus at ω=10 rad/s reads first-ring radial stress 107809 Pa vs the 106159 Pa closed form (1.55 % mesh error) and hoop stresses within 0.85 %. **Item 99:** a 45° (1/8) sector under 1000 Pa inner pressure matches the full ring's layer hoop stress to 3.1e-8 relative and the Lamé solution within 0.47 %; the real solve exposed and fixed the cyclic pairing's `cos/sin` sign bug (old code used `s*cos`, masked by 90° ties) and a Kratos 10.4.2 MDPA reader bug that reconstructs mixed-variable multi-master rows with the wrong variables — new `src/problemtype/constraintsDriver.ts` emits `kkss_linear_constraints.py` and a `LinearConstraintRepairProcess` entry that recreates all linear rows through `KM.LinearMasterSlaveConstraint` at initialize, injecting exact repaired rows for rotated ties and rotation-coupled rigid links. **Item 107:** constant-stress patch relative error 4.2e-6 %; the steel/aluminium bar reads 2.87 % (max/mean cell 1.31, no interface spike); the quarter plate-with-hole falls 9.43 % → 7.37 % → 6.01 % over 4/6/8 refinements, with the hole layer carrying 54.6 %/46.8 %/50.3 % of the error and the largest cell in the first layer. **Item 110:** the modal harmonic base-excitation sweep's `start_time` is now `ω_min − Δω` (and the Python port matches) so Kratos's first solved step lands on `frequencyMin` and all `points` frames are written; `modeFrequencyHz` now reads Kratos's `<mode>_EigenFrequency_[Hz]_<f>_<VAR>` labels. On the 8×2×1 cantilever the eigen solve gives f1 = 10.8096 Hz with first-bending mass fraction 0.6150; with 2 % Rayleigh damping the 120-frame sweep peaks at 10.8 Hz (within the 0.1 Hz step) with amplification 25.35 vs 25 (1.4 % error), and the 0.1 Hz displacement 0.00033506 m matches the static tip 0.00033427 m within 0.23 %. Tests: `cyclicSymmetry.test.ts` (45° pairing and repair payload), `laminate.test.ts` (sibling/nested material shape, flat shell domain, filtered VTK output), `shakeTable.test.ts`, `modalMass.test.ts`; guide/AGENTS/docs updated; items 92, 96, 98, 99, 107 and 110 removed from the Verification queue.

- **Real structural solves for time-dependent values, modal mass, discrete conditions and Rayleigh damping (roadmap items 56, 89, 95 and 103).** New `scripts/verify-structural/run.mjs` runs the generated structural cases through `caseRun` against a real Kratos install (needs `StructuralMechanicsApplication` and `LinearSolversApplication`), prints PASS/FAIL per check and writes `verify-structural.json`. **Item 56:** a static `1000*t` point-load ramp produces a tip displacement history linear in time (max relative deviation 6.6e-8 over t = 0.25…1) and a displacement driven by a generated `csv_table` object and CSV file follows its table values at every step. **Item 89:** a 16×2×2 hexahedron cantilever eigen solve with `normalize_eigenvectors_with_mass_matrix` writes three modes whose lumped φᵀMφ is 1.0049, 1.0049 and 1.0327, with the first bending mode carrying 0.6105 of the mass in its bending direction against the 0.6127 closed form; `case_modes` reads the same solver-written `.post.bin` (requiring `density` because GiD post files carry no Properties) and reproduces the normalisation and fraction. **Item 95:** the real solve exposed three generator defects now fixed — Kratos' `SpringDamperElement`/`NodalConcentratedElement` read `NODAL_DISPLACEMENT_STIFFNESS`/`NODAL_MASS` from element data, so `structural.ts`/`structural.py` now emit `assign_vector_variable_to_elements_process`/`assign_scalar_variable_to_elements_process` entries aimed at the emitted siblings; `SpringDamperElement` checks ROTATION DOFs on its nodes even for translation-only springs, so cases with a spring enable `rotation_dofs` and the synthesized ground node gets fixed ROTATION rows; and `emitDiscreteConditions` reserves property ids above the materials' own to avoid overwriting the emitted properties. The harness verifies a spring-to-ground's added stiffness matches the parallel-spring relation while its ground node stays fixed, a point mass changes a dynamic response through its NODAL_MASS assignment, and a rigid link transfers a point load across a gap to both master and slave identically. Tests: new case in `discreteConditions.test.ts` plus structural Python-port parity in `problemtypeExamples.test.ts`. **Item 103:** a Newmark cantilever released by an initial velocity with `computeRayleigh({zeta: 0.05, f1: 8.908, f2: 17.816})` (alpha 3.7313743144237166, beta 0.0005955506027985907) decays at a peak-fitted ratio 0.04965 — 0.7 % from the helper's target over 120 output steps. Guides: `doc/guide/simulation.md` §Verifying the structural cases against a solver, structural time-dependent/spring/centrifugal/Rayleigh notes and Spanish translation updated. Removed items 56, 89, 95 and 103 from the Verification queue.

- **Packaged eigen-mode and complex-result checks (roadmap item 48).** The GiD binary post reader now builds the model from the primary `MESH` section carrying nodes and elements when a file has several sections (the real Kratos eigen tutorial `.post.bin` carries volume, skin and point meshes), and keeps one copy of each repeated `Result` name — its unscaled step 0 — instead of listing every file animation step as another mode. Mode animation falls back to a `<mode>_EigenFrequency_[Hz]_<f>_<VAR>` result name when the active step label states no frequency, so the solver-written eigen tutorial shows `10699.4 Hz`. The real solver-written fixture `src/test/fixtures/gid-post/eigen_tutorial.post.bin` (1048 nodes, 3896 elements) is pinned in `gidPostBinary.test.ts` and `modeAnimation.test.ts`; new packaged check `scripts/vscode-host/eigen-modes.mjs` installs the extension into code-server, opens the file and checks the three mode vectors listed once, the frequency in Mode animation, a 90° phase sweep, a real/imaginary pair's derived `P[amplitude]` in the Field panel, unchanged mesh bytes and no page errors. Guide: `doc/guide/mode-animation.md` §Animating a mode shape (English and Spanish). Removed item 48 from the Verification queue.

- **Element and condition labels stay inside the frame budget on a million-element mesh (roadmap item 60).** The label path now keeps every pass within one 60 Hz frame (`16.67 ms`) even at 1 000 000 cells: `PreparedNodes` exposes a dense node-id lookup used by the cell-centroid builder; `createCellLabelPointBuilder` fills centroid arrays incrementally within a 4 ms budget; `createScreenLabelPickSession` splits projection, depth-texel occlusion and grid declutter across frames above 200 000 points (200 000 points per step) while `pickScreenLabels` keeps the one-shot oracle; the vtk.js backend returns raw RGBA depth texels instead of converting the whole depth canvas to a `Float32Array` each pass; and `labels.rs` adds the optional Rust/WASM `WasmLabelPicker` (one-shot `pick`, streaming `withCapacity`/`appendPoints`) with the TypeScript session as fallback. Packaged check `scripts/vscode-host/large-labels.mjs` opens a generated 1 000 000-hexahedron (1 030 301-node) mesh in the installed extension, turns element-id labels on through the command line and records every pass through the centroid build and five zoom levels — all within budget (worst recorded pass 7.0 ms). Tests: `labelLayout.test.ts` (fused/chunked/WASM parity incl. raw texels), `cellLabels.test.ts` (incremental builder), `hardwareSelection.test.ts`. Guides: `doc/guide/viewer-outline.md`, `doc/guide/opening-a-preview.md` (English and Spanish). Removed item 60 from the Verification queue.

- **KKSS Electron MP4-encoder probe check (roadmap item 62 remainder).** New `scripts/kkss-host/mp4-probe.mjs` drives the real KKSS dev Electron host's mesh renderer: it captures two turntable frames, opens Review and checks the Export format options against what the host can encode. In the local Electron host H.264 is unavailable, so the MP4 option is hidden, the panel names `MP4/H.264 encoding is unavailable in this environment.`, and PNG, GIF and WebM remain offered. No runtime change. Removed the item 62 remainder from the Verification queue.

- **Tracked terminal runs reconciled against their pid, with a packaged integrated-terminal check (roadmap item 70 remainder).** `RunManager.reconcileLiveTerminals()` runs from the Kratos Runs one-second ticker so a driver-maintained terminal sidecar whose recorded pid/start check is no longer alive becomes `orphaned` instead of lingering as `running` when its terminal is killed. New `scripts/vscode-host/stubKratos.mjs` supplies a stdlib-only fake Kratos package and wrapper (`StructuralMechanicsAnalysis` writes convergence records and honours the stop sentinel), and `scripts/vscode-host/terminal-run.mjs` drives the installed extension: **Run case** with `kratos.run.launchMode: terminal` opens VS Code's own integrated terminal, the driver consumes `.kratoslaunch.json`, the run appears `running` with its convergence row, and the inline **Stop Run** action ends it `cancelled` through the sentinel only while the terminal stays open; typing a manual `fake-python MainKratos.py` in that terminal adopts a `manual-…` run ending `finished` from its exit record; killing the terminal makes a long manual run read `orphaned`, never `running`. Guides: `doc/guide/running-a-case.md` §Tracked or interactive and `doc/guide/settings.md` (`kratos.run.launchMode`) updated (English and Spanish). Removed the item 70 remainder from the Verification queue; item 70 itself remains queued for a real solver run.

- **Real CAD-Preview handoff export accepted end to end (roadmap item 72).** Handoff matching now compares a manifest's element count against `Elements` blocks only (boundary `Conditions` are not part of CAD-Preview's top-dimension count), parses the manifest's optional `subModelPart` sizes, resolves sanitized MDPA SubModelPart names (`Far field` → `Far_field`), targets an unnamed volume Part's `parts` condition, maps a boundary Part's material hint onto the computing volume Part, converts CAD-Preview densities in g/cm³ to kg/m³ for the catalogue and matches presets by leading material name plus closest density. The committed fixture `src/test/fixtures/handoff/fluid.mdpa` + `.handoff.json` was exported by CAD-Preview 4.1.1's MCP server from `examples/STP/block.stp` (`extract_flow_volume`, a `Fluid` volume Part with CAD material `water`, then `export_mesh` `mdpaElements` + manifest); `handoffSuggestions.test.ts` checks five suggestions, preserved unmappable `far-field` role, four assignments plus one material and a clean preflight (0 errors, 0 warnings). New Chromium check `scripts/screenshots/check-handoff-suggestions.mjs` and packaged check `scripts/vscode-host/handoff-cad.mjs` pass — banner offers `5 assignments suggested by the CAD model`, Review lists Inlet/Outlet/Wall/Water and `Unused role "far-field" on Far field`, Apply writes the four assignments and fluid material, the follow-up preflight has no error/warning rows while the unused role stays listed with Apply gone, mesh bytes are untouched and no page errors occur. Guide: `doc/guide/running-a-case.md` §CAD handoff (English and Spanish). Removed item 72 from the Verification queue.

- **Packaged run-guards viewer check (roadmap item 104).** New `scripts/vscode-host/run-guards.mjs` arms `kratos.run.guardDivergenceFactor: 2` and `kratos.run.guardWallClockSeconds: 8` in the workspace settings, launches **Run case** through the Problemtype sidebar with the stub Kratos whose residual doubles after the warm-up, and checks the sidecar echoes both guards, the RunManager timer stops the viewer run through the cooperative sentinel recording `stopGuard: "divergence"`, `stopRung: "sentinel"`, `status: "cancelled"` and exit code 0, the message names the divergence watchdog with a clean finalization and the convergence stream ends with an end record, and Kratos Runs paints the cancelled row with no running row or webview page error. No runtime change. Removed item 104 from the Verification queue.

- **Linked contour/curve review — results layout (roadmap item 1).** A bound saved-run source in its owning embedded preview now shows one labelled strip with **Field**, **Component**, **Physical time** and **Current value** with supplied units (or explicit unknown), updates the curve with a distinct diamond/cross marker trace, and highlights the active curve control with the single primary accent. The title and series units move into an external HTML legend with its own quiet background outside the plot bounds; its accessible name stays the full title. Missing data is shown as `Gap`, and the existing Plotly legend is suppressed only in the UI while legacy recipe/figure defaults stay unchanged. Tests: `plotLinkedReview.test.ts` (strip/legend/marker options), Chromium `check-linked-review.mjs`.

- **Linked contour/curve review — physical-time interaction (roadmap item 1).** The linked marker resolves the recorded sample by the owning run's physical time (supplied `times` mapping or an explicit in-file time/unit context), never by matching a repeated plotted X value, so scrubbing a load–unload cycle that crosses the same displacement twice selects the correct reaction on each branch. Time matching now shares one tie-safe exact/nearest helper (`plot/timeCursor.ts`) with the existing `plot_time_cursor` contract; mismatched units, missing mappings or ambiguous matches leave the marker unresolved and disable **Jump to frame** with the reason, and selecting a recorded sample still posts its original `plotPick` origin to return to the matching frame. Unrelated previews and non-run series stay untouched. Tests: `plotLinkedReview.test.ts`; Chromium `check-linked-review.mjs` (load frame 2 → 10 N, unload frame 4 with the same displacement → 8 N, gap, unresolved jump disabled, sample jump to frame 2).

- **Compact narrow linked review (roadmap item 1).** At ≤600 CSS pixels the embedded Plots pane automatically docks the curve below the model and restores the user's previous beside/below placement when the view widens. The legend title shortens visibly (`Engine mount…`) while its units and full accessible name remain; the strip and controls reflow without horizontal overflow. The Chromium check opens Selection alongside the plots at 600 px and asserts the Selection **Box** control, legend and timeline playback buttons are inside the viewport and topmost/reachable, then restores the wide beside layout. Harness rendering now mirrors the provider's `#vtk-sub` container and loads the plots stylesheet/library for embedded checks. Tests: Chromium `check-linked-review.mjs`.

- **Shift+drag clip-plane browser check (roadmap item 71a).** New Chromium `scripts/screenshots/check-clip-shift-drag.mjs` drives a real vertical Shift+drag (and a reversing drag) on the default harness: `clip.t` and `#cut-slider` follow the drag, the 3D widget interaction counter does not start, the camera emits no change, and a plain drag leaves the clip position alone. Removed (a) from verification-queue item 71. No runtime behaviour change.

- **Volume-view persistence browser check (roadmap item 71b).** New Chromium `scripts/screenshots/check-volume-persistence.mjs` (built with `HARNESS_SCENE=lattice`) drives the Volume panel on the lattice scene and asserts the scalar, mode, colormap, opacity curve, slice count/visibility and iso values survive a layout rebuild, post in the `viewLayersSave` sidecar `view.volume`, and restore on a fresh page without echoing a save or posting `applyOp`. Removed (b) from verification-queue item 71.

- **Plots preset-form browser checks (roadmap item 71d).** New Chromium `scripts/screenshots/check-plot-preset-forms.mjs` drives the six remaining minimal Plots quick-panel forms (`tensorInvariants`, `tensorComponents`, `heatFluxBalance`, `volumeTotal`, `worstUtilisation`, `tableRelationship`) through the real embedded workspaces bundle and asserts each posts its validated inline recipe and title (`STRESS invariants: Wall`, `HEAT_FLUX components: Wall`, `HEAT_FLUX flux: Wall`, `ENERGY measure-weighted total`, `Worst UTILISATION by SubModelPart`, `c1 vs c0`) with zero page errors; the table form reads a real temp CSV. Removed (d) from verification-queue item 71.

- **Keyframe range/pause-hold browser check (roadmap item 71f).** New Chromium `scripts/screenshots/check-keyframe-recording.mjs` drives the Record panel's Camera keyframes source with three saved bookmarks: First/Last keyframe range `[2,3]`, Pause frames at keyframes, six captured frames through the real recording controller/drafts, an inverted range disabling capture, and zero page errors. Removed (f) from verification-queue item 71.

- **Field-panel Coord-frame browser check (roadmap item 97).** New Chromium `scripts/screenshots/check-field-coord-frame.mjs` drives the real Field panel on a vector/tensor fixture: applying a Cartesian frame derives `DISPLACEMENT_cartesian`, a collinear basis is refused by name, a tensor field without a layout is refused, a cylindrical frame derives `STRESS_cylindrical`, Clear restores the source field, and no `applyOp` is posted. Guide: `doc/guide/field-visualization.md ▸ Coord frame`. Removed item 97 from the Verification queue.

- **Condition glyphs and load preview browser check (roadmap item 100).** New Chromium `scripts/screenshots/check-condition-glyphs.mjs` drives the structural case's Conditions card: "Show conditions on model" draws non-pickable support/load glyphs and turns them off again (`glyphsOnChanged` vs restored `0`), leaves the posted case state untouched and posts no `applyOp`; the per-condition Preview button opens the Field panel on the derived `Nodal:VOLUME_ACCELERATION_preview` contour. Removed item 100 from the Verification queue.

- **Time-extrude browser harness check (roadmap item 82).** New Chromium `scripts/screenshots/check-time-extrude.mjs` drives View ▾ **Time extrude** and the `timeExtrude scale= stride=` command against a real three-frame planar PLY series through the production series collector: the extruded scene changes rendered stats and the viewport, the view sidecar saves `view.timeExtrude` (`{scale:1}` and `{scale:2,stride:1}`), picking a copy reports its source frame, and `timeExtrude off` posts the cancel, restores the original stats and reproduces the viewport image exactly. Added the **Time extrude** guide section in `doc/guide/symmetry-views.md` and its Spanish translation. Removed item 82 from the Verification queue.

- **Packaged open of a Medit `.mesh` + `.sol` metric check (roadmap item 75).** New `scripts/vscode-host/mmg-sol.mjs` installs the packaged extension into code-server and opens `metric.mesh` with its sibling `metric.sol`: the webview shows one 4-node/1-tetrahedron mesh, the Field panel lists the attached `SOL_1` scalar and `SOL_2` vector Nodal fields, and there are no webview page errors. Removed item 75 from the Verification queue.

- **Packaged constraints-view check (roadmap item 23).** New `scripts/vscode-host/constraints.mjs` drives the installed extension on `hanging_two_level.mdpa`: View ▸ **Constraint links** reports 36 slave→master segments and is checked, clicking the published link anchor opens Inspect on Constraint #1 with its master/slave line, the Data table **Constraints** kind lists 15 rows and selects a row, and Inspect shows constraint lines for a picked constrained node, with no webview page errors. Removed item 23 from the Verification queue.

- **Packaged monitor-authoring checks (roadmap item 17 remainder and item 101).** New `scripts/vscode-host/monitor-authoring.mjs` drives the installed extension's Inspect **At point**, **Monitor region** and **Strain gauge** buttons on a two-step VTK result series with a merged `Main.Parts` SubModelPart and scalar/vector Nodal fields: the host QuickPicks/InputBoxes prefill and collect the point monitor (`PRESSURE` at coordinates), the regional `pressureMoment` with its reference point, and the strain gauge (displacement-field QuickPick choosing `DISPLACEMENT`, direction `1,0,0`, radius `1`), and the case sidecar contains all three sources after successive saves. Removed the item 17 remainder and item 101 from the Verification queue.

- **Packaged Quantity Across Runs and Evaluation-table checks (roadmap item 25).** New `scripts/vscode-host/quantity-across-runs.mjs` drives the Kratos Runs ▸ **Quantity Across Runs…** context command and monitor QuickPick over two isolated runs with recorded settings and result frames, opening the Markdown report with `req-a`/`req-b` rows, the varied `assignments` column and last-frame values 6.948 and 3.032. New `scripts/vscode-host/evaluation-timeline.mjs` opens a two-step VTK series in the packaged preview, picks into the Inspect Evaluation table, scrubs to step 4 and verifies existing rows keep frame 2 while a new pick records frame 4. Removed item 25 from the Verification queue.

- **Packaged sidebar expressions and Parameters check (roadmap item 27).** New `scripts/vscode-host/sidebar-expressions.mjs` adds an `L = 2[m]` row through the packaged Problemtype sidebar's Parameters card, checks its live preview, enters `L * 2` and then `7.5` in a numeric field, and verifies the extension host persists the parameter table and expression text (then a plain number again) to `<stem>.kratoscase.json`; numeric fields are text inputs with no spinner arrows. Added the **Case parameters and expressions** guide section in `doc/guide/simulation.md` and its Spanish translation. Removed item 27 from the Verification queue.

- **Packaged Restart-card Choose run check (roadmap item 29 remainder).** New `scripts/vscode-host/restart-card.mjs` feeds an isolated run sidecar with restart files 3 and 4 into the packaged host, drives the Restart card's **Choose run…** run/label QuickPicks (selecting label 3), and verifies the sidebar label and persisted `restart.from` `{runDirectory, label: 3}` in `<stem>.kratoscase.json`. Removed the item 29 remainder from the Verification queue.

- **Packaged webview Rust/WASM check (roadmap item 87).** New `scripts/vscode-host/webview-wasm.mjs` opens a volume mesh in the installed extension and verifies the packaged webview fetches `mdpa_core_bg.wasm` with status 200, renders numeric Quality and Mesh-size panels, emits no `[mdpa-core]` fallback warning, and has no webview page errors. Removed item 87 from the Verification queue.

- **Packaged Plot Monitors Against Each Other check (roadmap item 102).** New `scripts/vscode-host/plot-monitor-pair.mjs` invokes the Kratos Runs context command on an isolated run with two saved monitors, drives the three host QuickPicks (first monitor, remaining second monitor, step/time basis), and verifies the Scientific Plots workspace opens `Pressure n9 vs Pressure n4` with one point per shared step and finite Y values exactly twice the X values. Removed item 102 from the Verification queue.

## [6.2.0] - 2026-12-18

### Added

- **OpenFOAM polyhedral output (roadmap item 10).** The meshio++ OpenFOAM writer accepts polyhedron blocks (probed on 21.1.0), so a read polyhedron now exports to a `.foam` case as one real polyhedral cell — its own faces, one owner — instead of its decomposed tetrahedra. Patch recovery and `cellZones`/`faceZones`/`pointZones` match the folded polyhedron's faces, and `0/<VAR>` field files carry one row per polyhedron: the volume-weighted mean its children agree to (diagnosed once), in the writer's emitted block order. In-place Save on a single-region case preserves the polyhedron when the side channel survives (geometry, field and patch-only edits; field rows are grafted from the baseline when a scoped edit dropped the channel), and a topology edit that dropped it rewrites the decomposed tetrahedra with a diagnostic instead of refusing the case. The native decomposed writer builds a polyhedron's faces as one indivisible global cell, and a re-partition that would split one across processors is refused by name. Still upstream-blocked: meshio++'s OpenFOAM reader reorders volume types before polyhedron buckets, so nonuniform fields on mixed polyhedron/ordinary-cell meshes are skipped on read (diagnosed) and kept rather than rewritten in place. Tests: `polyhedralExport.test.ts`, `openfoamFieldWrite.test.ts`, `openfoamOwnership.test.ts`.

- **Thermo-mechanical two-way problemtype (roadmap item 68, authoring half).** A new coupled built-in, **Thermo-Mechanical** (`thermoMechanical`), composes Structural Mechanics (`s_` fields/conditions/laws) and Convection-Diffusion (`t_` fields/conditions) into one `ThermoMechanicallyCoupled` solver document under `convection_diffusion_analysis`, following the upstream test JSONs (stationary non-linear thermal, structural-owned time stepping, standard process lists rooted at `Structure`/`ThermalModelPart`, `vtk_output` on `Structure` with `TEMPERATURE`). It is the one coupled problemtype on a **shared mesh** (`sharedMesh`): both domains read the single adapted case mesh (no per-domain slices, no modelers — the solver clones the mesh on shared nodes), with `StructuralMaterials.json` (Thermal laws only) and `ConvectionDiffusionMaterials.json` (variables only). Generate refuses by name a non-thermal structural law, a non-positive thermal property, a negative expansion coefficient, and eigenvalue/harmonic structural analyses; a from-field thermal initial condition resolves onto the shared case mesh. Reachable from the sidebar, `problemtype_list`/`problemtype_describe` and `case_generate`/`case_validate` (no new MCP tool). Tests: `thermoMechanical.test.ts`; the closed-form solver acceptance runs stay in the Verification queue.

- **Shape history gains the isovalue form (roadmap item 83, closed).** Advanced ▸ Shape history… now opens with a Part/Isovalue picker: the isovalue form draws one level of a nodal field (component or magnitude) at a chosen set of frames over the current frame, time-coloured like the part form — iso-lines in 2D, boundary and feature edges of the contour triangles in 3D. A frame whose field is missing, is a cell field, or never reaches the level is skipped and named; cancelling keeps the frames drawn, and the CSV export names the form on its header row. The scan (`shapeHistory.ts`, the `shapeHistory` series-scan kind) is unchanged in shape: displacement warping happens before contouring, and the segment budget still caps the total. Tests: `shapeHistory.test.ts`, controller cases in `seriesScanWorker.test.ts`, and the new Chromium harness `check-shape-history.mjs` (both forms over `fixtures/mdpa/shape_history.mdpa`).

- **Constraint links are clickable in Inspect (roadmap item 23, closed).** With View ▸ Constraint links on, clicking a drawn slave→master segment (within a few pixels) inspects that constraint whole: its segments and every node it names are highlighted and the panel lists its master/slave rows. Clicks anywhere else pick entities exactly as before — the overlay itself stays unpickable, and measure/probe/seed clicks are never diverted. The screen-space picker (`nearestConstraintSegment` in `constraintLinks.ts`, ties to the lowest segment) is Node-tested in `constraintLinks.test.ts`; `check-constraint-view.mjs` clicks a real segment in Chromium and asserts an away click captures nothing.
- **Edited polyhedra children transfer by volume-weighted mean (roadmap item 10).** A field-only edit the side channel survives (Average field, a per-element Field calculator result) can leave a decomposed polyhedron's tetrahedra disagreeing; folding used to write only the representative child's value. Both fold paths (native `.vtu` and the meshio++ polyhedron formats) now agree the children to their volume-weighted mean first (`agreePolyhedronCellFields`), diagnosed per field in the export report/warnings — identically for the TS and Rust/WASM VTU writers. Also: the Inspect polyhedron line ("Polyhedron #1 (decomposed into N tetrahedra)") is now browser-verified against the committed `polyhedron_cube.vtu` fixture (`check-polyhedron-inspect.mjs`).

- **Documentation: two-way thermo-mechanical probe recorded (roadmap item 68).** The pinned Kratos checkout (`a6c9f51d`, identical on master for these files) was source-probed for the staggered `ThermoMechanicallyCoupled` solver: shared-node cloning coupling, structural-owned time stepping, the test-JSON generation shape (not the solver defaults), both materials files and the process lists are recorded in `AGENTS.md`, and the item moves from *Needs probe* to *Ready* for the authoring slice. No behaviour change.

- **Transferable buffers audited and not adopted (roadmap item 2).** Every worker boundary was inventoried for ownership (single-use workers' replies are disposable; host→worker payloads are the live document, and the persistent plot worker's snapshots are retention-guarded) and measured with `npm run bench:transfer`: at 1M cells (72 MB) transfer saves ~18–21 ms per one-way leg against multi-second operations, below the pre-committed 50 ms gate. No behaviour change; the decision, numbers and revisit trigger (>200 MB reply models) are recorded in `AGENTS.md`.

### Changed

- **Dependency refresh (meshio++ 21.1.0 → 21.2.0).** `@meshioplusplus/wasm` `^21.1.0` → `^21.2.0`; `index.d.ts` and `src/index.mjs` are byte-identical to 21.1.0 and the live `availableFormats()` inventory, export keys and `readerSupportsOptions` answers are unchanged (lean 98 readers / 98 writers, full 100 / 98), so no routing or capability classification changes. Upstream 21.2.0 is performance and memory work with unchanged results across the volume, interpolation and mesh kernels plus the separate desktop GUI package; `mesh_capabilities` reports `21.2.0`. Packaged `.vsix` 69.65 MB (73,030,129 bytes; 68.45 MB at 21.1.0).
- **Releases compile the Rust/WASM core from source.** `.github/workflows/package.yml` installs the `wasm32-unknown-unknown` target and `wasm-bindgen-cli` 0.2.130 matching `Cargo.toml`, runs `npm run build:mdpa-wasm` before `npm test` so the parity tests exercise this checkout's Rust code, and packages the freshly built host (`dist/mdpa-core/`) and webview (`media/mdpa-core/`) modules. After packaging, `scripts/verify-mdpa-core-vsix.mjs` requires all three files in the `.vsix` and compares them byte-for-byte with the build outputs; `esbuild.js` now fails if either core output is missing instead of silently omitting the host module.

### Fixed

- **Volume panel opacity preset could be discarded by a later curve click.** Selecting an opacity preset in the Volume panel left the opacity editor's canvas closure bound to the stale pre-preset `working` point list, so a subsequent click on the curve threw the preset away. `webview/volumePanel.ts` now initializes `working` once, updates it and redraws on preset change, and keeps a single drag state; exposed by `check-volume-persistence.mjs` (roadmap item 71b).
- **`engines.vscode` realigned with `@types/vscode`.** Bumped `engines.vscode` from `^1.146.0` to `^1.150.0` after the merged Dependabot dependency refresh raised `@types/vscode` to `^1.150.0`; without the matching engine bump the manifest guard test failed and `vsce package` would refuse the release.
- **Documentation build tooling security update (Dependabot alert #71).** Bumped the `doc/` Vite override and lockfile from 6.4.5 to 6.4.6 (GHSA-p4f5-76q4-ffq7, critical: network-exposed development server permitted remote code execution). Both the root and `doc/` workspaces report 0 audit vulnerabilities, and `cd doc && npm ci && npm run docs:build` passes with Vite 6.4.6.
- **The Shape history panel had no CSS.** `#shape-history-panel` was missing from every panel rule list, so it rendered unpositioned beneath the canvas (the part form shipped Node-tested only and was never browser-driven). It now sits in the shared left-dock card/position lists beside `#ale-panel`; the harness above is the regression check.

## [6.1.0] - 2026-12-15

### Added

- **VTK-wasm backend capability parity (`webview/render/vtkwasm/`):** implemented `displayFilters` (smooth shading and feature-angle normals via `vtkPolyDataNormals` and `computeFeatureNormals`), `lightModes` (scene/positional/headlight via `vtkLight`), `gpuLabels` (`viewTile` and `compositeMatrix` via `vtkCamera::GetCompositeProjectionTransformMatrix`), `volume` (image-data volume via `vtkGPUVolumeRayCastMapper`, three orthogonal `vtkImageSlice`s, `vtkFlyingEdges3D` iso surfaces and a bounding-box outline in `webview/render/vtkwasm/volume.ts`), and `widgets` (interactive 3D clip-plane handle in `webview/render/vtkwasm/widgets.ts` backed by pure ray/drag math in `src/parser/render/planeWidgetDrag.ts` with unit tests in `src/test/planeWidgetDrag.test.ts`). Verified in headless Chromium under the real preview CSP by `scripts/vtk-wasm/check-capabilities.mjs` (0 console errors, 0 VTK `ERR|` warnings). Two capabilities remain `false` due to upstream wrapping limits in `9.7.20261206`: `hardwareSelection` (no `vtkHardwareSelector`/`vtkOpenGLHardwareSelector`, grid `pick` fallback stays) and `impostors` (`vtkOpenGLSphereMapper` is wrapped but `vtkOpenGLStickMapper` is not, tessellated glyphs stay).

### Changed

- **VTK-wasm is now the default renderer (`kratos.preview.renderer: "vtkwasm"`), with `vtkjs` retained as the legacy fallback.** Removed the `experimental` tag from `kratos.preview.renderer`, updated `DEFAULT_RENDERER` in `src/parser/render/rendererSelect.ts`, `package.json`, all five `package.nls*.json` locales, and the English/Spanish renderer and settings guides. Previews on hosts without WebAssembly JSPI, WebGL2, or the shipped runtime continue to fall back automatically to `vtk.js` with a one-line status reason.
- **VTK-wasm runtime re-pinned 9.7.20261018 → 9.7.20261206** (upstream dist `13565305`; issue #198). Updated the deterministic glue rewrite (`src/parser/render/vtkWasmGlue.ts`, `vtkWasmGlueNeedles.ts`) for Emscripten's `argsUseStackAlloc`/`stackSave` path (`embind-createJsInvoker-async@2`) and inlined `_emval_create_invoker` property (`emval-create-invoker@2`), verified across 2,000+ differential cases in `src/test/vtkWasmGlue.test.ts` with zero surviving dynamic-code sites. The 281-entry API usage audit resolves across 857 wrapped classes with zero problems; licence notices were re-collected (VTK nightly stamp `65603d17` on 2026-12-06, Emscripten `359d4472`; 46 VTK third-party + 6 Emscripten notices, no new third-party modules). All 9 Phase 0/1 browser gates pass under the strict CSP with zero violations, all 34 VTK-wasm render-parity scenes run with `errors=0 warnings=0 csp=0`, and `check-screenshot-export.mjs` and `check-recording-export.mjs` pass on both `vtkjs` and `vtkwasm`. Tarball grows `13,140,087` → `13,408,783` bytes (+262 KB compressed; `.wasm` `86,681,271` → `87,998,882` bytes unpacked; packaged `.vsix` 72,064,846 bytes / 68.73 MB, `verify-vsix.mjs` passes with 0 problems).

### Fixed

- **Quadratic mid-edge NaN parity (`linearToQuadratic`, roadmap item 87 Phase 3b).** A missing node id read `undefined` in the TypeScript oracle, and `undefined + number` carries a V8-specific NaN payload (`0xfff7ffff`) that `Float32Array.from` preserves, while the Rust `WasmQuadraticBuilder` emits canonical `0x7fc00000` — `quadraticWasmParity` failed its `deepStrictEqual` on the mid coords despite both sides being NaN. The TS kernel now normalizes a missing endpoint to `Number.NaN` so oracle and WASM agree bit-for-bit. Test-only degenerate input (a `99` reference with no defined node); no runtime behaviour change for well-formed meshes.

## [6.0.0] - 2026-12-15

### Fixed

- **The windows-latest CI leg is green again.** `companionProbe.test.ts` faked the Python executable with a `#!/bin/sh` script, which Windows cannot execute, so the `probeCompanion` spawn case and the `mesh_capabilities` report case failed on every push since the companion probe landed. The tests now put a fake `meshio` package first on `PYTHONPATH` and let a real interpreter import it, with a `meshioplusplus` shadow that refuses to import so a companion installed on the machine cannot leak its writers into the report; they skip, like `applications.test.ts`, when no Python is installed. Test-only: no runtime change.

## [5.121.0] - 2026-12-15

### Added

- **All problemtype labels translated in the Spanish reference (roadmap item 15).** The remaining 591 unique built-in labels (607 total texts through the reference generator, 0 falling back to English) are mapped in `LABEL_ES`; the 22 es problemtype pages regenerate fully localized end to end, verified by the reference freshness tests and `npm run docs:build`.

## [5.120.0] - 2026-12-15

### Added

- **Spanish reference pages from the docs generator (roadmap item 15).** `referenceDocs.ts` gains a locale hook and `npm run docs:reference` now also emits `/es/reference/` (commands, operations, MCP tools and all 22 problemtype pages): command/operation summaries fully translated, tool descriptions condensed from the Spanish MCP guide, problemtype headings and common labels mapped with per-string English fallback. The English islands are byte-identical, a freshness test guards both locales, and the es sidebar gains a Referencia section.

## [5.119.0] - 2026-12-15

### Added

- **Item 87 flat-layout port prototyped, measured, and closed by recorded decision.** On the Phase 3d model (212k nodes / 1,009,490 tets), a Rust flat extraction plus a flat consumer (contiguous-run grouping, range-copy connectivity, carriers from map pairs — output checksum-identical to the TS walk) runs the layout+group segment in ~320–335 ms vs ~460–470 ms TS (1.38–1.47×), but that is ~135 ms of `modelToMeshio`'s ~1016 ms, and the remaining consumers still need id→cell Maps. Not adopted; `WasmLayoutBuilder` and `scripts/bench/flat-layout-bench.mjs` stay as the measured prototype.

## [5.118.0] - 2026-12-14

### Added

- **Documentation status corrected after the full Spanish guide (roadmap item 15, closeout).** The Languages page (both locales), the VitePress locale comment and the roadmap now state that the guide is fully translated (62/62 pages); the generated `/reference/` pages remain English only, since they are regenerated by `npm run docs:reference` from the English tool/command registrations. No behaviour change.

## [5.117.0] - 2026-12-14

### Added

- **The guide is fully translated to Spanish (roadmap item 15, docs increment 12).** Running Kratos Simulations, Authoring Problemtypes (JavaScript) and Mesh Editing & History complete the set: all 62 guide pages now have an `/es/guide/` counterpart (62/62), registered in the es sidebar in guide order, verified by `npm run docs:build` including its dead-link check.

## [5.116.0] - 2026-12-14

### Added

- **Three more guide pages in Spanish (roadmap item 15, docs increment 11).** Running a Case, Scientific Plots and the Command Line reference are translated under `/es/guide/` and registered in the es sidebar (59 es pages total), verified by `npm run docs:build` including its dead-link check.

## [5.115.0] - 2026-12-14

### Added

- **Six more guide pages in Spanish (roadmap item 15, docs increment 10).** MMG Remesh & Level-set, Beam / Line Elements, Structural Optimization, CAD / glTF / IGA, Selection Sets & Properties Authoring and Authoring Problemtypes in Python are translated under `/es/guide/` and registered in the es sidebar (56 es pages total), verified by `npm run docs:build` including its dead-link check.

## [5.114.0] - 2026-12-14

### Added

- **Six more guide pages in Spanish (roadmap item 15, docs increment 9).** Structural Contact, Header Summary, Navigation & Orientation, OpenFOAM Cases, Coupled Simulations and the MCP Server reference are translated under `/es/guide/` and registered in the es sidebar (50 es pages total), verified by `npm run docs:build` including its dead-link check.

## [5.113.0] - 2026-12-14

### Added

- **Six more guide pages in Spanish (roadmap item 15, docs increment 8).** Field Visualization, VTK / Mesh Preview, Rendering Backend, Sphere / Particle Elements, Data Table & CSV Export and Split View are translated under `/es/guide/` and registered in the es sidebar (44 es pages total), verified by `npm run docs:build` including its dead-link check.

## [5.112.0] - 2026-12-14

### Added

- **Six more guide pages in Spanish (roadmap item 15, docs increment 7).** Reduced-Order Models, View Layers, Multi-Stage Analyses, Development, Streamlines and Flow Balance are translated under `/es/guide/` and registered in the es sidebar (38 es pages total), verified by `npm run docs:build` including its dead-link check.

## [5.111.0] - 2026-12-14

### Added

- **Six more guide pages in Spanish (roadmap item 15, docs increment 6).** Export Report & Provenance, Recording GIFs and Videos, Plot Over Time, Virtual Wind Tunnel, Field Integrals and Plot Presets are translated under `/es/guide/` and registered in the es sidebar (32 es pages total), verified by `npm run docs:build` including its dead-link check.

## [5.110.0] - 2026-12-14

### Added

- **Six more guide pages in Spanish (roadmap item 15, docs increment 5).** Syncing with GiDInterface, GiD Postprocess Files, Linked Previews, Symmetry Views, Face Normals and Batch Transform are translated under `/es/guide/` and registered in the es sidebar (26 es pages total), verified by `npm run docs:build` including its dead-link check.

## [5.109.0] - 2026-12-14

### Added

- **Six more guide pages in Spanish (roadmap item 15, docs increment 4).** Flowgraph Node Editor, Mode Animation, Mesh Size, Headless Rendering, Embedder Contracts and Mesh Analysis are translated under `/es/guide/` and registered in the es sidebar (20 es pages total), verified by `npm run docs:build` including its dead-link check.

## [5.108.0] - 2026-12-14

### Added

- **Eight more guide pages in Spanish (roadmap item 15, docs increment 3).** Screenshot Export, Ribbon, Compare in Split, Load-Case Combinations, Volume View, Recovered Flux, Shell Sections and the Settings Reference are translated under `/es/guide/` and registered in the es sidebar (14 es pages total), verified by `npm run docs:build` including its dead-link check.

## [5.107.0] - 2026-12-14

### Added

- **More documentation pages in Spanish (roadmap item 15, docs increment 2).** Opening a Preview, The 3D Viewer & Outline, Mesh Quality and Time-series Playback are translated under `/es/guide/` (untranslated cross-links point at the English originals), registered in the es sidebar beside Languages and Getting Started. Verified with `npm run docs:build` in `doc/` (dead-link check included).

## [5.106.0] - 2026-12-14

### Added

- **Adoption-conversion evaluation recorded (roadmap items 2/87).** Dispatching just the cell layout to Rust was measured and reverted the same day: Rust `finish` is 116 ms on the 1M-tet Phase 3d model, but flat-array extraction plus TS-side reconstruction of a million cell objects made the host path slower than the TS walk (511 ms vs 411 ms). The remaining win needs `modelToMeshio` consuming flat layout arrays directly; `LaidOutCell.block_index` lands in the shared Rust layout as groundwork. No behaviour change.

## [5.105.0] - 2026-12-14

### Added

- **`runPipeline` evaluated for batch adoption (roadmap item 2).** Bench (`npm run bench:pipeline-eval`, 212k nodes / 1M tets): one adoption round trip costs 2208 ms vs 1909 ms for a 1-iteration smooth, so the boundary copies really do dominate cheap adopting ops — but `runPipeline` is a single-shot file-to-file call with no intermediate meshes or cancel handle, so it cannot checkpoint between ops for undo/partial completion as item 2 mandates. Not adopted; the applicable follow-up is cheaper adoption conversion (item 87 pattern), recorded in the roadmap.

## [5.104.0] - 2026-12-14

### Added

- **Webview panel labels localized (roadmap item 15, webview increment).** The flow-balance, mesh-size, streamline and wind-tunnel panels' row/select labels and titles, `main.ts`'s outline section labels and status messages, the material-table hints and the plot chart catalog (now localized at call time via `chartChoices()`) go through `t()` with es/fr/de/pt catalogue entries. English output is unchanged.

## [5.103.0] - 2026-12-14

### Added

- **Documentation Spanish pilot locale (roadmap item 15, docs increment).** The VitePress site gains an `es` locale (locale switcher, translated nav/sidebar/footer) with Languages and Getting Started translated under `/es/guide/`; the English site is unchanged and untranslated pages link back to their English source. Verified with `npm run docs:build` in `doc/`.

## [5.102.0] - 2026-12-14

### Added

- **Webview tooltips localized (roadmap item 15, host increment 11 in the webview).** The remaining literal panel titles in `axesPanel.ts`, `shellPanel.ts`, `fieldPanel.ts` (field-mode labels and titles, derived-export button titles) and `problemtype.ts` (field-source tooltips, section titles) now go through `t()` with es/fr/de/pt catalogue entries. English output is unchanged.

## [5.101.0] - 2026-12-14

### Added

- **Long explanatory host texts localized (roadmap item 15, host increment 10).** The kernel-op and generator descriptions (localized at use time; the English records remain the source text), the STEP-fit labels and details, and the remaining input prompts in `meshExport.ts` now go through `t()` with es/fr/de/pt catalogue entries (~85 new strings). English output is unchanged.

## [5.100.0] - 2026-12-14

### Added

- **Configuration descriptions localized (roadmap item 15, host increment 9).** All 34 `config.kratos.*` setting descriptions and enum descriptions (including `pythonCompanionPath`) now have Spanish, French, German and Brazilian Portuguese translations in the manifest catalogues; settings text follows VS Code's display language like the rest of the manifest.

## [5.99.0] - 2026-12-14

### Added

- **Editor-provider host messages localized (roadmap item 15, host increment 8).** Both editor providers, the empty-preview host, the optimized-CAD command and the view-sidecar host now go through `t()` with es/fr/de/pt catalogue entries (~30 new strings), exhausting the `show*Message` host modules. Configuration descriptions and long explanatory prompts remain English for now; English output is unchanged.

## [5.98.0] - 2026-12-14

### Added

- **Remaining small host modules localized (roadmap item 15, host increments 6–7).** `problemArchive.ts`, `batchCommand.ts` and `extension.ts` (increments 6; the batch manifest's persisted per-entry message stays English), plus `runManager.ts`, `sequenceExport.ts`, `previewSession.ts`, `resultExportHost.ts`, `whatsNew.ts`, `meshDocument.ts`, `materialsPreview.ts` and `mediaExport.ts` (increment 7), now go through `t()` with es/fr/de/pt catalogue entries. English output is unchanged.

## [5.97.0] - 2026-12-14

### Added

- **More host messages localized (roadmap item 15, host increments 6–7).** `problemArchive.ts` (save/load problem dialogs and extraction toasts), `batchCommand.ts` (batch dialogs, resume/overwrite confirmations, run progress and summary) and `extension.ts` (activation guidance, entity finder, install-path picker, renderer-setting notice) now go through `t()` with es/fr/de/pt catalogue entries (~105 new strings). Persisted manifest text and parser-originated messages still pass through in English; English output is unchanged.

## [5.96.0] - 2026-12-14

### Added

- **Mesh-export host messages localized (roadmap item 15, host increment 5).** `meshExport.ts` dialogs, pickers and toasts (save/export flows, format flavours, derived/grid/tessellate/octree/CAD/kernel/generate/partition prompts, data-table export) now go through `t()` with es/fr/de/pt catalogue entries (~120 new strings); long explanatory descriptions and parser-originated messages still pass through in English, and English output is unchanged.

## [5.95.0] - 2026-12-14

### Added

- **Problemtype-controller host messages localized (roadmap item 15, host increment 4).** `ptController.ts` toasts and dialogs (material preset save/export, restart-source picker, case file save/generate/run reporting, rule-part refusal) now go through `t()` with es/fr/de/pt catalogue entries (28 new strings); English output is unchanged.

## [5.94.0] - 2026-12-14

### Added

- **Optional Python companion discovery (roadmap item 11, first increment).** `mesh_capabilities` now probes the configured Python (`companionPython` argument, else `$MDPA_PYTHON_COMPANION`, else the platform default; new `kratos.pythonCompanionPath` setting) for importable `meshio`/`meshioplusplus`/`zarr` and reports versions, format inventories and the writers only the companion has. Measured here: meshioplusplus 10.21.1 and classic meshio 5.3.5 carry no PMSH/Zarr/USD writer, so no companion-only operation exists to mirror yet — and absence is reported by name, never as available.

## [5.93.0] - 2026-12-14

### Added

- **Kratos Runs host messages localized (roadmap item 15, host increment 3).** `runTreeView.ts` toasts, confirmations and quick-pick placeholders now go through `t()` with es/fr/de/pt catalogue entries (26 new strings); parser-originated notes still pass through in English, and English output is unchanged.

## [5.92.0] - 2026-12-14

### Added

- **VTU polyhedron interleaving pinned (roadmap item 10 verification).** A test proves a folded polyhedron keeps its place among ordinary cells of its block on `.vtu` export (`10 42 10`), settling the recorded interleaving concern at block scope; the roadmap's remaining polyhedral scope is now OpenFOAM reader ordering, edited-child field transfer, and the Inspect line.

## [5.91.0] - 2026-12-14

### Added

- **Edit-history host messages localized (roadmap item 15, host increment 2).** The operation-history dialogs and toasts in `opHistory.ts`/`opApply.ts` (save/load recipes, replay cancellation, queued-step save/load, batch apply progress and summary) now go through `t()` with Spanish, French, German and Brazilian Portuguese catalogue entries; English output is unchanged. Messages originating in the pure parser layer still pass through in English.

## [5.90.0] - 2026-12-14

### Added

- **Multi-stage runs list their stages (roadmap item 57 tail).** The Kratos Runs view gains one row per stage (`Stage <name> — N files`) that opens that stage's latest results, and `case_compare` reports each side's ordered stage labels plus whether they match (rendered in the comparison report). **Open results** still lands on the last stage, the final state.

## [5.89.0] - 2026-12-14

### Added

- **UI drift check against the sibling extensions (roadmap item 74).** The cross-repo mechanism is decided — verbatim copies plus a failing drift check per repo, no shared package yet — and this repo's half ships: `npm run check:ui-drift` compares the `--ui-*` tokens in `webview/design-system.css` against CAD-Preview's and KKSS's stylesheets when those checkouts are present (skipped otherwise, non-zero exit on unallowed token drift, icon drift informational). The design-system document's glossary now matches what ships (`Clip`/`BACK` here; CAD-Preview's `Cut Plane` rename is still theirs to make).

## [5.88.0] - 2026-12-14

### Added

- **Polyhedral export through meshio++ writers (roadmap item 10, polyhedral-export increment).** Probed on meshio++ 21.1.0: MED, CGNS, Exodus and EnSight all accept polyhedron blocks. Exports to those formats now fold a read polyhedron's decomposed tetrahedra back into a real polyhedron block (faces intact on round-trip, cell data on the representative child, fold diagnosed in the export report) instead of always writing the decomposition; other formats keep the decomposed path. Pinned in `polyhedralExport.test.ts`.

## [5.87.0] - 2026-12-14

### Added

- **Recovered-flux subset exactness pinned (roadmap item 45 tail).** Tests now prove the boundary of the exactness claim: the recovered integral over a subset of faces equals that subset's reactions exactly when the cut splits no node's load (node-disjoint faces), and deviates by exactly the cut nodes' share when it does (shared diagonal), with the guide stating the concrete numbers. No behaviour change.

## [5.86.0] - 2026-12-14

### Added

- **Axisymmetric case formulations name their revolution axis (roadmap item 44 tail).** From Kratos' own element sources — structural/MPM axisymmetric elements take the radius from x, the fluid axisymmetric element from y — `mesh_field_integrate`, `mesh_info` measures and `mesh_flow_balance` now default an omitted `revolveAbout` from the saved case formulation next to the mesh (explicit argument wins; replies carry `revolveAboutSource`), and the Field integrals panel preselects that axis. The axis is still never inferred from geometry.

## [5.85.0] - 2026-12-14

### Added

- **Revolved probe circles for polar plots (roadmap item 30 tail).** `probeAroundAxis` samples a nodal field around a named circle (`center`, `axis`, `radius`, optional start angle; seam excluded, gaps stay gaps) and returns per-row angles; plot probe sources gain a validated `circle` variant whose extraction exposes the `angle` column a polar series plots against, the Plots workspace edits circle sources in place, and MCP `mesh_probe` takes `circle` instead of `points` (exactly one of the two) with the angle in its CSV too.

## [5.84.0] - 2026-12-14

### Added

- **Keyframe recordings can advance the timeline (roadmap item 62 tail).** The Record panel's Camera keyframes source gains an opt-in **Advance timeline during flight**: the step range (`firstStep`–`lastStep`) is spread evenly over every captured frame (pauses included, endpoints exact), each frame is recorded with its source step, and the original frame is restored afterwards. Refusals (invalid range, fewer than two steps) are named by the plan builder.

## [5.83.0] - 2026-12-14

### Added

- **Curved display tessellation in the Rust/WASM core (roadmap item 87, curved-display phase).** `WasmDisplayBuilder` now carries the curved path whole — edge/face shape-function tessellation, quadratic face tables, weighted-point welding with sorted-key equality, volume `faceFull` skins, linear fallthrough on patch failure — exactly identical to the TS oracle; the dispatcher no longer bypasses curved builds. Measured **3.08×** on a 251k-node / 125k-tri6 sheet at level 2 (`npm run bench:curved-display-wasm`); parity pinned in `curvedDisplayWasmParity.test.ts`.

## [5.82.0] - 2026-12-14

### Added

- **Display-geometry builder (linear path) in the Rust/WASM core (roadmap item 87, display phase).** `mdpa-core` gains `WasmDisplayBuilder`: point welding, verts/lines/polys routing, boundary-face cancellation in first-seen order, scalar arrays and pick maps — exactly identical to the TS oracle. `buildDisplayGeometry` takes an optional kernel; the webview supplies the web build via `wasmCore` (guarded, TS fallback) and curved builds keep the TS tessellation. Measured **4.44×** on 212k nodes / 1M tets end-to-end from the `Cell[]` stage (`npm run bench:display-wasm`); parity pinned in `displayGeometryWasmParity.test.ts`.

## [5.81.0] - 2026-12-14

### Added

- **Isosurface extraction in the Rust/WASM core (roadmap item 87, isoSurface phase).** `mdpa-core` gains `WasmIsoExtractor` mirroring the contouring whole — decomposition tables, quadratic/symmetric subdivisions with welded virtual points, marching tets/tris, packed-key edge welding — with bit-identical output to the TS oracle. `isoSurface.ts` takes an optional kernel (Phase 3c shape): the webview supplies the web build via `wasmCore` (guarded, TS fallback), the host via `geomKernels`. Measured **2.43×** on 212k nodes / 1M tets (`npm run bench:iso-wasm`); parity pinned in `isoSurfaceWasmParity.test.ts`.

## [5.80.0] - 2026-12-14

### Added

- **OBJ and PLY writers in the Rust/WASM core (roadmap item 87, OBJ+PLY writer phase).** `mdpa-core` gains `WasmObjPlyWriter` carrying the routing/formatting whole — id remap, vertex/group lines, dangling-cell skips, PLY field alignment and edge routing — byte-identical to the TS oracles and dispatched from `writeObj`/`writePly` with TS fallback; the boundary walk stays shared in `surfaceTrianglesHost`. Measured end-to-end **1.09× (OBJ) / 1.11× (PLY)** on the Phase 3d model (`npm run bench:objply-writer-wasm`; the shared walk dominates both paths, the delta is the formatting loop); parity pinned in `objPlyWriterWasmParity.test.ts`.

## [5.79.0] - 2026-12-14

### Added

- **STL writer formatting in the Rust/WASM core (roadmap item 87, STL-writer phase).** `mdpa-core` gains `buildStlText` rendering the per-facet lines (unit normal, `num()` formatting via `num_fmt`) byte-identical to the TS oracle, dispatched from `writeStl` with TS fallback; the boundary walk stays shared in `surfaceTrianglesHost`. Measured **1.27×** end-to-end on the Phase 3d model (212k nodes / 1M tets, `npm run bench:stl-writer-wasm` — the shared walk dominates both paths, the ~1.3 s delta is the formatting loop); parity pinned in `stlWriterWasmParity.test.ts`.

## [5.78.0] - 2026-12-14

### Added

- **VTK XML writers in the Rust/WASM core (roadmap item 87, XML-writer phase).** `mdpa-core` gains `WasmVtkXmlWriter` (`buildVtu`/`buildVtp`) on the legacy writer's shared layout: polyhedra fold-back with faces/faceoffsets and apex-node pruning, VTP section routing, integer-typed fields and XML name escaping — byte-identical to the TS oracles and dispatched from `writeVtu`/`writeVtp` with TS fallback. Measured **2.65×** on 262k nodes / 1.25M tets with point+cell data (`npm run bench:vtk-xml-writer-wasm`); parity pinned in `vtkXmlWriterWasmParity.test.ts`.

## [5.77.0] - 2026-12-14

### Added

- **Legacy VTK writer in the Rust/WASM core (roadmap item 87, legacy-VTK writer phase).** `mdpa-core` gains `WasmVtkLegacyWriter` carrying the layout whole — kind ordering, 0-based remapping, skipped-cell rules, point/cell field alignment, name sanitization and `num()` formatting — byte-identical to the TS oracle and dispatched from `writeVtkLegacy` with TS fallback. Measured **2.24×** on 1M nodes / 5M tets with point+cell data (`npm run bench:vtk-writer-wasm`); parity pinned in `vtkWriterWasmParity.test.ts`.

## [5.76.0] - 2026-12-14

### Added

- **Legacy VTK ASCII parser in the Rust/WASM core (roadmap item 87, legacy-VTK phase).** `mdpa-core` gains `parseVtkBytes` mirroring the streaming TS parser whole (header/BINARY handling, numeric token collection, POINT_DATA/CELL_DATA modes, identical diagnostics, stride walk + normalization with expansion returned for elemental realignment), dispatched from `parseVtk` and from a buffered route in `parseVtkFile` with the TS parser as oracle/fallback; binary legacy VTK stays on the TS reader. Measured **1.93×** on an 82 MB / 1M-hex file (`npm run bench:vtk-wasm`); parity pinned in `vtkLegacyParser.test.ts`.

## [5.75.0] - 2026-12-14

### Added

- **PLY parser in the Rust/WASM core (roadmap item 87, PLY phase).** `mdpa-core` gains `parsePlyBytes` mirroring the TS parser whole (header walk with fallback for unmirrored diagnostics, ASCII token stream, binary LE/BE scalar reads, element loops and skip diagnostics, normalization via the OBJ phase's block builder), dispatched from `parsePly` with the TS parser as oracle. Measured on 1.26M verts / 2M faces: ascii **1.79×**, binary **3.14×** (`npm run bench:ply-wasm`); parity pinned in `plyParser.test.ts`.

## [5.74.0] - 2026-12-14

### Added

- **OBJ parser in the Rust/WASM core (roadmap item 87, OBJ phase).** `mdpa-core` gains `parseObjBytes`: the staging scan plus polygon normalization mirrored from the TypeScript parser (fan triangulation, group block naming, identical diagnostics), dispatched from `parseObj` with the TS parser as oracle/fallback. Measured 2.14× on a 54.7 MB / 1M-face OBJ (`npm run bench:obj-wasm`); parity is pinned in `objParser.test.ts`. The earlier staging-only probe (1.55×, reverted) is superseded — the normalization tail was the missing half.

## [5.73.0] - 2026-12-14

### Fixed

- **`.post.bin` eigenvector results now read (roadmap item 48a).** Reproduced against a committed solver-written fixture: meshio++'s `gid` reader returns the mesh from a binary GiD post file but none of its result fields, so mode shapes never reached the viewer. A native GiD binary reader (host-side, meshio++ fallback) now surfaces nodal scalar/vector results (dropping the records' 4th magnitude float) and Gauss-point matrix results as integration fields — the KKSS VTK-rewrite workaround is no longer needed for these files.

## [5.72.0] - 2026-12-14

### Added

- **MPM Mohr-Coulomb plastic laws (roadmap item 69, MPM increments 5-6).** Perfectly-plastic Hencky MC laws (plane-strain 2D, axisym 2D, 3D, UP variants) and strain-softening variants (residual cohesion/friction/dilatancy + exponential beta, residuals defaulting to the peaks) with GiD's Sand-material defaults, gated by the axisymmetric/UP modes like the elastic set. Tests: `problemtypeMpm.test.ts`.

## [5.71.0] - 2026-12-14

### Added

- **ANN/RBF-enhanced ROM decoders (roadmap item 77, slice 3).** The ROM Decoder setting offers ANN-enhanced (pinned training settings: modes range, layer sizes, batch size, epochs, gradient regularisation) and RBF-enhanced alongside the linear decoder, written only while selected. ANN training needs TensorFlow in the run Python: declarations gained `pythonDependencies`, threaded through the generated case, the preparation record and the launch/`checkInstall` probe, which reports the missing module by name. Tests: `problemtypeRom.test.ts`, `applications.test.ts`.

## [5.70.0] - 2026-12-14

### Added

- **Item 69 tails: MPM hyperelastic/fluid laws + DEM custom `.clu` files.** MPM gains Neo-Hookean hyperelastic laws (plane strain, axisym, 3D) and the disp-Newtonian fluid law, gated by the axisymmetric/UP modes like the linear set (plastic laws stay deferred — no pinned material fixture to copy their variables from). DEM cluster materials and inlets can now select a **custom `.clu` file**: the materials/inlet rows carry its basename and generation copies the file beside the case (hashed into the preparation record; a missing file refuses generation naming the path). Tests: `problemtypeMpm.test.ts`, `problemtypeDem.test.ts`.

## [5.69.0] - 2026-12-14

### Added

- **MPM particle Dirichlet, axisymmetric and UP modes (roadmap item 69, MPM increment 4).** A plain **Particle Dirichlet** condition (value, imposition type, penalty coefficient, constrained mode incl. particle-based slip) on grid parts; an **Axisymmetric (2D)** mode writing `axis_symmetric_flag` with its gated linear-elastic law; and a **Pressure dofs (UP)** mode (`pressure_dofs` + stabilization) with gated hyperelastic UP laws. Mismatched law/mode assignments refuse by name; defaults are byte-identical to 5.68.0. Tests: `problemtypeMpm.test.ts`.

## [5.68.0] - 2026-12-14

### Added

- **MPM coupling-interface conditions (roadmap item 69, MPM increment 3).** **Coupling Dirichlet** (value, penalty/Lagrange/perturbed-Lagrange imposition, penalty coefficient, constrained mode, material points per condition) and **Coupling Neumann** (modulus, direction) on grid parts, emitting the pinned coupling processes against `Background_Grid` and slicing into the grid file. Generation refuses an interface part with no same-leaf-name Body counterpart and a penalty imposition without a positive penalty coefficient, both naming the part. Tests: `problemtypeMpm.test.ts`.

## [5.67.0] - 2026-12-14

### Added

- **Size advice published to the handoff manifest (roadmap item 33 remainder).** `generateCase` now carries `recommendedSize` (the same wall-rule advice `case_validate` reports), and both generate callers merge it into `<mesh>.handoff.json` (`recommendedElementSize` + `recommendedSizeRule`) preserving every foreign key — never fabricating a manifest and never clobbering an unparseable one. The y⁺ ≈ 33 check closes analytically (no recorded tutorial row exists in this repo or GiDInterface's examples).

## [5.66.0] - 2026-12-14

### Added

- **Mesh-moving analysis for shape optimization (roadmap item 77, slice 1).** The shape control's Mesh motion gains the *Mesh-moving analysis (structural similarity)* option: the control writes the pinned nested `mesh_motion_solver_settings` (primal model part, `use_input_model_part`, your time step), and `MeshMovingApplication` is required only while a shape control selects it — declaration `when` rules now also evaluate over collection entry values. The no-inverted-elements acceptance run remains solver-pending. Tests: `problemtypeOptimization.test.ts`, `applications.test.ts`.

## [5.65.0] - 2026-12-14

### Added

- **Thermal contact resistance (roadmap item 109, thin-layer route).** The thermal builtin gains a **Contact resistance** condition (partner part, layer thickness, resistance): generation duplicates the partner's interface nodes, extrudes a layer of cells between the shared faces into a `<part>ContactLayer` sibling (geometry grows by the thickness — stated), and writes the layer's material row with conductivity k = t/R. Pairs sharing no coincident faces are refused by name. The series-conduction solver run remains pending. Tests: `thermalContactLayer.test.ts`.

## [5.64.0] - 2026-12-14

### Added

- **DEM inlet clusters + MPM boundary conditions (roadmap item 69 batch).** DEM inlets can inject a built-in cluster shape (`clusterShape` on the Inlet condition): the injector SMP data stamps `CONTAINS_CLUSTERS 1`, `CLUSTER_FILE_NAME` and `ELEMENT_TYPE Cluster3D` through a new conditional SMP-data line form, and the `.clu` is written beside the case (plain inlets byte-identical). MPM gains a conforming **Slip boundary** (friction + tangential penalty coefficients, flip-normal option) and **Particle load** (modulus + direction) conditions on grid parts, both targeting the `Background_Grid` root and slicing into the grid file. Solver acceptance runs remain pending. Tests: `problemtypeDem.test.ts`, `problemtypeMpm.test.ts`.

## [5.63.0] - 2026-12-14

### Added

- **MPM problemtype (roadmap item 69, MPM increment 1).** New **MPM (material point)** built-in: assign the body **Body** (material points are generated solver-side from `MATERIAL_POINTS_PER_ELEMENT`, so no seeding step is needed) and the background mesh **Grid**, prescribe grid displacements, and Generate writes `<stem>_Body.mdpa` / `<stem>_Grid.mdpa`, the standard document with body/grid import settings (`Initial_MPM_Material` materials prefix, `Background_Grid` boundary root), gravity in its own process list, and linear-elastic laws. Slip/friction, coupling interfaces and UP formulations remain deferred; the solver acceptance run is pending. Tests: `problemtypeMpm.test.ts`.

## [5.62.0] - 2026-12-14

### Added

- **DEM clusters (roadmap item 69, increment 4).** The **DEM (particles)** builtin gains a **Clusters** condition and a cluster material law: pre-placed one-node cluster elements slice into `<stem>DEM_Clusters.mdpa`, the chosen built-in shape (six embedded GiDInterface `.clu` definitions) is written beside the case as a hashed extra file, and the materials row carries `CLUSTER_FILE_NAME`, `BREAKABLE_CLUSTER` and the `DEM_KDEM` continuum law. Nodal fields wider than a vector now write their size bracket (`[4] (…)` for `ORIENTATION`) in both writers. Inlet clusters and custom `.clu` files remain deferred; the solver acceptance run is pending. Tests: `problemtypeDem.test.ts`.

## [5.61.0] - 2026-12-14

### Added

- **DEM inlets (roadmap item 69, increment 3).** The **DEM (particles)** builtin gains an **Inlet** condition: injector parts slice into `<stem>DEM_Inlet.mdpa` (bare injector nodes kept) with velocity, radius, particle count, time window and distribution stamped as `SubModelPartData` through a new declarative `smpData` split-file option. The model itself learned `SubModelPartData` (parsed verbatim, emitted by the writer, preserved by extraction, round-trip tested; WASM parser/writer bypassed when data is present). The flat document flips `dem_inlet_option` when inlets exist and the assignation table gains `DEMInletPart` rows with the integer material id (the pinned test shape). Clusters remain deferred; the solver acceptance run is pending. Tests: `problemtypeDem.test.ts`.

## [5.60.0] - 2026-12-14

### Added

- **DEM problemtype (roadmap item 69, increment 2).** New **DEM (particles)** built-in: assign seeded sphere parts **Particles** and surface parts **Wall**, set gravity/time/contact once for every material pair, and Generate writes the flat `ProjectParametersDEM.json`, the DEM materials schema (deduplicated materials, pair relations, assignation table — via a new generic `materialsDocument` hook) and the split mesh files the DEM stage reads (`<stem>DEM.mdpa` with nodal `RADIUS`, `<stem>DEM_FEM_boundary.mdpa` with `RigidFace*` wall conditions). `particleSeed` now registers its spheres in the seeded part. Inlets, clusters and bonded particles remain deferred; the solver acceptance run is pending (no importable DEMApplication here). Tests: `problemtypeDem.test.ts`.

## [5.59.0] - 2026-12-14

### Added

- **DEM particle seeding + probe (roadmap item 69, increment 1).** New `mesh_derive` kind `particleSeed`: seeded rejection sampling of spheres inside a volume SubModelPart (minimum-distance rule, reproducible per seed), emitted as nodes + `Sphere3D1N` vertex elements + Elemental `RADIUS`. Probe recorded: pinned `DEMApplication` + GiDInterface DEM writers exist; the DEM builtin (its flat document and materials schema need a custom materials writer) is the next increment. Tests: `particleSeed.test.ts`.
- **Plot profile following re-binds automatically (roadmap item 71e)** when the same preview's timeline changes; pauses with the reason only when the file changes or the timeline disappears. **71g:** the SurfaceLIC un-defer measurement is recorded in `vtk-js-evaluation.md`.

## [5.58.0] - 2026-12-14

### Added

- **Laminate composite shells (roadmap item 96, probe passed).** Structural gains a **Laminate** material law (`ThicknessIntegratedCompositeConstitutiveLaw`): a ply table (thickness, angle, E1, E2, ν12, G12 per row) drives generation of the layer vectors, summed `THICKNESS`, and per-ply anisotropic sub-properties (declarative `laminate.pliesField`; Python ports byte-identical). New `plyFailure` op derives per-ply max-stress/Tsai–Wu indices and reserve factors from a stress tensor field with user-supplied strengths. Tests: `laminate.test.ts` (materials shape vs the pinned test's JSON, CLT cross-check, failure indices); the [0/90]s solver run remains pending.

## [5.57.0] - 2026-12-14

### Added

- **Shake-table harmonic sweep (roadmap item 110, probe passed).** Structural gains a **Base excitation** condition: per-node inertial loads −m·a (lumped masses) emitted as `POINT_LOAD` values on a sibling part, frequency range mapped onto the sweep's time stepping (modal harmonic reads TIME as frequency); refused by name without harmonic analysis, damping, a valid range, or a density. Reading: `frequencyResponse` core (peak displacement/acceleration and von Mises amplitude per frequency/region, nearest-eigenvalue annotation, past-the-highest-mode flag) wired as MCP `mesh_frequency_response` and the `frequencyResponse` plot preset (inline log–log). Tests: `shakeTable.test.ts`, parity; the cantilever acceptance run remains pending.

## [5.56.0] - 2026-12-14

### Added

- **Still-air convection boundary (roadmap item 108, probe passed).** The thermal face condition gains a **Still air** mode (gravity vector; refused without Add ambient convection): a generated `kkss_still_air.py` driver process classifies the part's faces, evaluates Churchill–Chu / plate correlations at the film temperature from the part's mean temperature each step, and writes the area-weighted `CONVECTION_COEFFICIENT` back to the properties `ThermalFace` reads. Pure correlation core hand-verified (vertical plate vs direct Churchill–Chu). Tests: `stillAir.test.ts`; the steady-solve convergence check remains pending.
- **Thermal contact resistance probe (roadmap item 109).** No thermal-contact/mortar condition exists in the pinned ConvectionDiffusionApplication; the thin-layer route (k = t/R) is recorded as its own scoped item. No behaviour change.

## [5.55.0] - 2026-12-14

### Added

- **Effective modal mass and excitation-band flags (roadmap item 89, probe passed).** New pure `modalMass` core: lumped nodal masses from element measures × density, per-mode frequency (label-parsed), Γ² effective mass fractions per direction with cumulative sums, band flags widened by a stated margin, and a cumulative-threshold rule-of-thumb warning; un-normalised modes get no mass columns with the reason. Wired as MCP `case_modes` (read-class, CSV) and a `modes` series-scan kind feeding the Mode animation panel's table. Tests: `modalMass.test.ts` (cantilever first mode ≈ 61%), `mcpTools.test.ts`; the eigen-tutorial solver run remains pending.

## [5.54.0] - 2026-12-14

### Added

- **Cyclic-symmetry constraint authoring (roadmap item 99, probe passed).** Structural gains a **Cyclic symmetry** condition: slave cut nodes pair to master nodes by rotated position (any unmatched node refuses the link by name with the count) and `LinearMasterSlaveConstraint` rows carry `u_slave = R·u_master` per component (rotation rows on ROTATION-dof formulations), emitted into the case mesh like item 95's rigid links; pairs with item 24's Sector repeat view. Python port byte-identical. Tests: `cyclicSymmetry.test.ts` (pairing, cos/sin rows, angle refusal, mdpa round-trip); the sector hoop-stress run remains pending.

## [5.53.0] - 2026-12-14

### Added

- **Springs, point masses and rigid links (roadmap item 95, probe passed).** Structural gains **Spring** (to a partner part by node order, or to a synthesized fixed ground node), **Point mass** and **Rigid link** conditions; `emitDiscreteConditions` synthesizes `SpringDamperElement`/`NodalConcentratedElement` siblings with their `NODAL_*` properties and `LinearMasterSlaveConstraint` rows (rotation rows on ROTATION-dof formulations) into the case mesh, refused by name on zero stiffness, non-positive mass and master = slave. Python port byte-identical. Tests: `discreteConditions.test.ts` (incl. mdpa round-trip).
- **Centrifugal load (roadmap item 98, probe half).** Axis + angular velocity written as per-component `VOLUME_ACCELERATION` functions ω²·r by a build hook; bolt pretension recorded as authorable today via paired point loads (dedicated condition deferred). Tests: `discreteConditions.test.ts`, parity.

## [5.52.0] - 2026-12-14

### Added

- **Plot preset selector drives all presets (roadmap item 71d).** The Plots quick panel's Preset selector now lists every `PLOT_PRESETS` entry with context enablement; distribution, components, heat-flux balance, worst-utilisation and table-relationship gain minimal forms (section/region pickers, table path + columns) alongside the three bespoke ones. Tests: `plotPresets.test.ts` (builders).
- **Keyframe recording range and pause (roadmap item 71f).** `RecordSettings` gains `firstKeyframe`/`lastKeyframe` (bookmark range) and `pauseFrames` (hold frames at each keyframe); `buildRecordPlan` validates them by name and keeps unset plans byte-identical; Record panel inputs shown for the keyframes source. Tests: `recordPlan.test.ts`.

## [5.51.0] - 2026-12-14

### Added

- **Condition glyphs and load preview (roadmap item 100).** New pure `conditionGlyphs` core derives support markers, magnitude-scaled load/pressure arrows, gravity and inlet/outlet arrows from the assignments (empty parts named), and `previewConditionField` evaluates constants/expressions/time tables per node or face through the same machinery generation uses. Sidebar **Show conditions on model** toggle draws them (hidden with their part, never pickable); each condition card's **Preview** button shows the values it will write at the case end time as a derived contour. Tests: `conditionGlyphs.test.ts`.

## [5.50.0] - 2026-12-14

### Added

- **Shape history of a boundary over a run (roadmap item 83, part form).** New `shapeHistory` core (`shapeHistoryFrameLines` reusing item 90's outline rule on optionally warped coordinates; `collectShapeHistory` with stride/from/to, progress, cooperative cancel keeping completed frames, missing part/field skipped and named, segment budget) + `shapeHistory` series-scan kind (worker path) + **Advanced ▸ Shape history…** panel (time-coloured line overlays with legend, CSV export). The isovalue form is not included. Tests: `shapeHistory.test.ts`.

## [5.49.0] - 2026-12-14

### Added

- **Thermo-mechanical one-way (roadmap item 68, generator half).** Structural gains **Thermal** material laws (`ThermalElasticIsotropic3D`, `ThermalLinearPlaneStrain`, `ThermalLinearPlaneStress` from the pinned `ConstitutiveLawsApplication`) and a **Temperature** initial condition (constant, expression, or from-field `TEMPERATURE` NodalData via item 92); the driver declares `TEMPERATURE` before mesh read only for cases carrying one. Refusals by name: thermal law without a Temperature assignment, negative expansion coefficient, thermal laws under eigenvalue/harmonic. Python port byte-identical (parity-tested). Tests: `thermoMechanical.test.ts`, `problemtypeExamples.test.ts`; the closed-form solver run remains pending.

## [5.48.0] - 2026-12-14

### Added

- **Boundary values from another run's field, all categories (roadmap item 92, generator half).** `collectFieldSources` no longer gates on `category === "initial"` — any scalar/vector3 condition value may hold the `fieldSource` marker, resolved through the same NodalData route (same/spatial, coverage/refusal, preparation record, Assign omitted); sidebar **From field…** on every such value. Tests: `fieldSource.test.ts` (non-initial collection + NodalData + mean-preserved resultant).

## [5.47.0] - 2026-12-14

### Added

- **Results in a user coordinate system, Field-panel picker (roadmap item 97).** Display-only **Coord frame** picker (Cartesian/Cylindrical, origin/axes/layout inputs, Apply/Clear) re-expresses the selected vector/tensor in the webview via the pure `transformFieldModel` and installs it as a `recovered` derived field (never saved/exported). Tests: `transformField.test.ts`, `commandSpec.test.ts`.
- **Small viewer limits (roadmap item 71a/b).** Shift+drag vertically moves the clip plane along its own normal (capture-phase, camera suppressed; guide updated). Volume view settings (mode/scalar/colormap/opacity/slices/iso) persist in `view.volume`, survive rebuild/layout/sidecar restore (guide updated). Tests: `viewState.test.ts`.
- **Space-time view wiring (roadmap item 82).** `timeExtrudeSeries` collector + `seriesScanJob`/`seriesScanHost` `timeExtrude` kind (worker path, progress/Cancel), `viewState.timeExtrude` (exclusive, wins), View ▾ **Time extrude** + `timeExtrude scale= stride=` command, extruded model display with source-frame pick toast. Tests: `timeExtrudeSeries.test.ts`, `viewState.test.ts`, `commandSpec.test.ts`.
- **Handoff suggestions banner (roadmap item 72, UI half).** `ptPreflight` carries `handoffSuggestions`; sidebar banner (count + Apply-all + Review list with mismatch/unused). Apply via pure `applyHandoffSuggestions` to ordinary assignments. Tests: `handoffSuggestions.test.ts`.

## [5.46.0] - 2026-12-14

### Added

- **Adaptive remeshing loop as a recipe (roadmap item 67).** New `adaptRecipe` (`adaptToResultRecipe`, `CadSizeMap`): joins `estimateErrorModel` / `hessianFieldModel`, `computeMeshSize`, binary-search target element count scaling within `[hMin, hMax]`, `remeshModel` via MMG `ADAPT_SIZE`, and `applyRuleParts` re-evaluation; writes the adapted mesh plus an optional CAD-Preview JSON size map with source result SHA-256, metric bounds, element counts and SubModelPart carry-over. MCP `mesh_adapt` (write-class). Tests: `adaptRecipe.test.ts` (no solver loop run).
- **Problemtype forms pre-filled from the handoff manifest (roadmap item 72, headless/MCP half).** New `handoffSuggestions` (`suggestHandoffAssignments` with explicit per-built-in role-to-condition tables, name-first/value-second material catalogue matching with `domainSize` filtering and density-mismatch detection, `unusedRoles` preservation, `applyHandoffSuggestions`): wired into `case_validate` (`handoffSuggestions`) and `case_generate` (`applyHandoffSuggestions: true`). Tolerantly parses optional `role`, `material`, `localAxes`, `recommendedElementSize`. Tests: `handoffSuggestions.test.ts`; sidebar banner UI pending.
- **Space-time view of a planar result, core (roadmap item 82, core).** New `timeExtrudeDisplay` (`timeExtrudeExpand`): stacks planar xy frames with unchanged topology into wedges/hexahedra/quads along +z scaled by physical time, carries Nodal fields onto each layer, enforces `TIME_EXTRUDE_MAX_CELLS`, refuses topology changes naming the frame, and maps picked ids back to source frame and entity. Tests: `timeExtrudeDisplay.test.ts`; webview `main.ts` / series-scan worker wiring pending.
- **Safety factor and allowable-limit check fields (roadmap item 88).** New `limitCheck` op (`limitCheckModel`: evaluates `vonMises`, `principalMax` or `tresca` from an explicit `TensorLayout` against user-supplied `allowables` per SubModelPart or `propertiesAllowables` per Properties id, writing `SAFETY_FACTOR` capped at `cap` default 15 recorded in provenance, plus `UTILISATION`; missing/zero-equivalent entries are `NaN` gaps), with `exceedingUtilisationSeed` field seed. New `worstUtilisation` plot preset (worst per SubModelPart bar chart, reports `worstPart`). Sidebar form, command line, `mesh_transform`, MCP `plot_preset`. Tests: `limitCheck.test.ts`, `commandSpec.test.ts`.
- **Results in a user coordinate system (roadmap item 97, core + op + MCP).** New `transformField` (`transformFieldModel`, `validateCoordinateFrame`): re-expresses 2/3-component vector or 3x3 tensor fields with explicit `TensorLayout` in a Cartesian or cylindrical frame, recording the frame in provenance and preserving dimensions. Wired as `transformField` op in `operations.ts`, `commandSpec.ts`, `mesh_transform`. Tests: `transformField.test.ts`, `commandSpec.test.ts`; Field-panel display-only picker pending.
- **Relative energy-norm error and stress-error field (roadmap item 107).** New `stressError` (`estimateStressErrorModel`: recovers smoothed stress within each SubModelPart independently so material interfaces do not smear, weights by elastic compliance from `Properties` or explicit `materials`, attaches Elemental `STRESS_ERROR` in stress units, reports `relativeErrorPercent`, `numSkipped`, high-share `flaggedCornerCells` and SimWB advisory thresholds without verdict). Wired as `preset: "stressError"` on `estimateError` (`operations.ts`, `commandSpec.ts`, `mesh_transform`). Tests: `stressError.test.ts`.

## [5.45.0] - 2026-12-13

### Added

- **Rust core in the webview (roadmap item 87, Phase 4).** The Quality panel, Mesh-size panel, Face-normals defects and quality selection seeds now run the WASM kernels in the webview (fetched from `media/mdpa-core/`, TypeScript fallback if unavailable). The preview CSP gains `'wasm-unsafe-eval'` and a `connect-src` scoped to the webview source for every renderer. Tests: `previewHtml.test.ts`, browser `check-webview-wasm.mjs`.
- **Worst-cell navigation and sliver collapse (roadmap item 93).** Each quality metric card gains **◂ Previous / Next ▸** stepping through its bad elements worst-first (frames the element, fills Inspect, shows `n / N`); new `collapseSlivers` op (sidebar form, command line, `mesh_transform`) collapses tetrahedra/triangles below a fraction of the median by their shortest edge, refusing and counting any collapse that would invert a neighbour. Tests: `collapseSlivers.test.ts`, browser `check-worst-navigation.mjs`. Guides: `mesh-quality.md`, `mesh-editing.md`.
- **Virtual strain gauge (roadmap item 101).** New monitor source `strainGauge`: the uniform strain best fitting the displacements around a point (a direction plus a radius or gauge length), reporting axial/principal strains, angle and fit error per saved frame. Saved from Inspect (**Strain gauge**) or `case_monitors`. Tests: `strainGauge.test.ts` (uniform/rigid/bending, validation, frame-by-frame tables, `case_monitors` round trip). Guide: `running-a-case.md ▸ Monitors`.
- **Colour range from the field histogram (roadmap item 94).** The Field panel's Range row gains a canvas histogram of the selected field and component (one value per node/entity; drag the edges or the middle to set the range override, double-click to reset; outside counts at each end). Display only. Tests: `fieldHistogram.test.ts`, browser `check-histogram-range.mjs`. Guide: `field-visualization.md ▸ Range`.
- **Follower camera (roadmap item 91).** Inspect gains **Follow this node** on a timeline: the focused pane's camera translates with the picked node's deformed position on every frame (orientation kept), stated in the status bar while active; any manual camera move, layout change or Escape stops it. Tests: `cameraFollow.test.ts`, browser `check-follow-camera.mjs`. Guide: `navigation.md ▸ Inspect`.
- **Medit solution remainder (roadmap item 75).** Pure binary `.solb` reader with the same `SOL`/`SOL_n` naming and mismatch diagnostics as ASCII; `.sol`/`.solb` openable from the Open dialog and both custom editors through the sibling rule; `mesh_convert` takes `meditSol: true` on `.mesh`/`.meshb` outputs to write the Nodal fields as the `<stem>.sol` companion. Tests: `meditSol.test.ts` (binary parity, writer round trip, pairing, `mesh_convert` write + refusal). Guides: `mmg-remeshing.md ▸ Medit solution files`.
- **View-menu view-template entries (roadmap item 65).** View ▾ lists saved view templates by name (requested on menu open, one one-shot entry per template); clicking one applies it through the existing prune-and-report path with no history or dirty-marker touch. Browser-verified by `check-view-templates.mjs`. Guide: `view-layers.md ▸ View templates`.
- Updated to meshio++ 21.1.0 (roadmap Tier 0, item 0). One new read-only CAD key `openscad`: `.csg` opens as the solid's triangulation through the full artifact (OpenCASCADE); a `.scad` script stays unclaimed because it needs an external `openscad` process the WASM build cannot run. Live probe: lean 98 readers/98 writers, full 100/98; typings byte-identical, no other key changes. Pin `^21.1.0`.

- **Apply a displacement field to the coordinates (roadmap item 106).** New `applyDisplacement` mesh operation: moves every node by `scale` times a chosen Nodal vector field, turning a deformed shape into the next mesh (formed part, springback check, pre-stressed geometry). Ids, blocks, SubModelParts and fields survive untouched; a node missing from the field refuses by name instead of folding to zero, and inverted or folded cells are reported, never silent. Available in Mesh Modification (field picker + scale), on the command line (`applyDisplacement variable=DISPLACEMENT scale=1`), in `mesh_transform` (with `OPS_HELP`), and in saved recipes. Tests: `applyDisplacement.test.ts` (field-then-negated restores to round-off, inversion named, refusals, recipe/message round-trips, replay undo math), `mcpTools.test.ts`, Chromium `check-apply-displacement.mjs`. Guide: `mesh-editing.md ▸ Apply displacement`.
- **Suggested end time from flow-through time (roadmap item 105).** The fluid time-step estimate now carries a suggested end time (default 5 flow-through times, overridable per call) with the step/frame/storage counts it implies, and warns when the case's end time is below two flow-through times or above three times the suggestion. The estimate box renders a **Use suggested end time** button that writes the value into the case. `case_estimate_timestep` takes `flowThroughs` and returns both. Tests: `timeStepEstimate.test.ts`, `mcpTools.test.ts`, Chromium `check-end-time-suggestion.mjs`.
- **Rayleigh damping and dynamic time-step controls (roadmap item 103).** The dynamic group gains a **Compute α, β helper** (two frequencies + damping ratio → exact Rayleigh coefficients) and a **time-step table** (pairs grid with CSV import, written as `time_stepping.time_step_table`, replacing the fixed step while set; a bad row refuses by name). Probe: the pinned solver supports `time_step` and `time_step_table` only, so the adaptive half narrows to the table. Python port and parity updated; ROM-structural and optimization inherit the hook. Tests: `rayleighHelper.test.ts`, `stepTable.test.ts` (incl. generate + parity), Chromium `check-step-table.mjs`.
- **One monitor plotted against another (roadmap item 102).** `monitorPairPlot` pairs two evaluated monitors by step union or equal physical time into an inline XY recipe (gaps stay gaps, never zeros; empty sides and step-labelled time pairing refused by name). MCP `plot_preset` `monitorPair` evaluates both monitors first; `plot_dataset` accepts the paired recipe. Kratos Runs **Plot Monitors Against Each Other…** (QuickPick A, B, then basis). Tests: `monitorPair.test.ts`, `mcpTools.test.ts` (evaluate + dataset acceptance).
- **Runs started in a terminal are tracked (roadmap item 70).** Every generated driver carries a stdlib-only tracking preamble: a tracked terminal launch writes a `.kratoslaunch.json` claim the driver adopts (read + deleted), otherwise a lone sidecar means a hand-started `python MainKratos.py` adopted with a fresh `manual-…` id. The driver writes the start record (own pid + `/proc` start time) and the terminal record at exit; a stop file holding this run's id finalizes through the sentinel rung, and a kill writes nothing so the run reads `orphaned`, never `running`. `RunManager` adopts these as `running` (pid trusted only with a matching start time), `case_status` agrees, and `case_stop`/Stop use the sentinel rung only — refusing with the reason when the script predates the contract. Tests: `runFile.test.ts` (trust rule), `runProcess.test.ts` (`processStartTicks`), `cooperativeStop.test.ts` (all six drivers parse + preamble, stub-driver claim/exit/stop/manual paths). Guide: `running-a-case.md ▸ Tracked or interactive`.
- **Undeformed reference for the Deformed mode (roadmap item 90).** The Field panel's Deformed mode gains an **Undeformed outline** toggle drawing the base layers' edges at the original coordinates over the warped surface (every edge of 2D surfaces, boundary and crease edges of solids, never pickable, per pane, removed with the mode). Inspect on a node shows Base, Deformed and Displacement side by side; Measure reports the two-click distance both ways. Display only, no MCP surface. Tests: `deformOutline.test.ts` (edges, creases, round-off warp math) + `viewState.test.ts`, Chromium `check-undeformed-outline.mjs`. Guide: `field-visualization.md ▸ Deformed shape`.
- **Run guards for tracked runs (roadmap item 104).** Optional automatic stops: a wall-clock limit, a divergence watchdog over the convergence stream (latest residual ≥ stated multiple of the best so far after a warm-up, or a step with no usable residual), and a plateau stop when every saved monitor settles within an absolute tolerance over a window of frames. Armed per run (`case_run` `guards`, persisted so any adopting window enforces them) or from four `kratos.run.guard*` settings, all off by default; checked every 2 s, stopped through the existing ladder (sentinel-only for driver-tracked runs), recorded as `stopGuard`, reading `cancelled` with the reason named — never converged. `case_status` echoes the guards and the fired guard. Tests: `runGuards.test.ts` (rules, warm-up, gaps, round-trips), `mcpTools.test.ts` (validation, persistence, stub-driver watchdog and wall-clock stops). Guide: `running-a-case.md ▸ Run guards`.

- **Browser-verification sweep for the viewer halves (roadmap items 15, 25, 38, 46–48, 51, 53, 54, 59, 61, 62, 64, 66, 71c).** Seven new Chromium checks, all green on headless SwiftShader: Gauss display selector and glyphs on a committed GiD `.post.msh`/`.post.res` pair with a 4-point rule (item 47, new `src/test/fixtures/gid/` pair), isosurface labels on a quadratic `HARNESS_OP=quadraticField` scene (item 38), the section-resultant panel end to end with stale-reply drop and CSV export (item 53), load-case combination with empty-term refusal and derived overlay (item 54), transient-mode gating plus part-face and selection seeding for particle traces (item 51), rule seeds travelling from the Selection panel (item 66), and exploded view with Measure refusal and pixel-identical restore (item 61). Previously written but unrun checks now pass: the evaluation table (item 25), mode animation (item 48), the ALE panel (item 46), MP4 recording on both renderers (item 62), `view_render` parity pixel-identical at 0 differing (item 64), the initial-field form (item 58), and the pseudo-locale at 176 px (item 15). The sweep also caught and fixed one real product bug: sequential commits to the initial-field file/field/match form clobbered each other (filling file then field kept only the field); every commit now re-reads all three live controls. No other product behaviour changed; five established checks needed check-only fixes for drifted selectors (light-mode select, Data-table, display-filter and section controls, pseudo-locale clip rule) plus two capture/support scripts on the same rename.

### Changed

- **More of the compute core in Rust/WASM (roadmap item 87, Phase 3).** The STL parser (binary and ASCII) now runs in `mdpa-core`, reproducing the `toFixed(6)` vertex-weld key exactly: 1M-facet binary 1.7 s → 0.33 s, 250k-facet ASCII 1.4 s → 0.23 s (`npm run bench:stl-wasm`). Linear → Quadratic's mid-edge dedup runs there too, 1.9 s → 0.49 s on 1M tetrahedra with a field and a part (`npm run bench:quadratic-wasm`). The TypeScript implementations stay as oracles and fallbacks, with parity tests over every committed fixture (`stlWasmParity.test.ts`, `quadraticWasmParity.test.ts`). Phase 3 then finished with the mesh-quality and mesh-size kernels (edge ratio, angles, gradation, NODAL_H, element size; host-only wrapper `meshGeometryHost.ts`): quality 1.8 s → 0.64 s and size 0.9 s → 0.32 s on 1M tetrahedra (`npm run bench:geom-wasm`, `meshGeometryWasmParity.test.ts`); the boundary walk behind the STL/OBJ/PLY writers, 4.3× (OBJ/PLY export of a 1M-tet mesh 5.1 s → 1.9 s, `bench:surface-tris-wasm`); and the surface-defect walk, 5.3× (`bench:surface-defects-wasm`). Refine got a numeric edge key and typed output buffers in plain TypeScript, 2.8 s → 1.4 s on 257k tetrahedra, which needed no Rust. Also fixed: `npm run build:tests` exited non-zero because `WebAssembly` is not a declared name in `tsconfig.test.json`.

### Fixed

- **Linear → Quadratic and Refine failed on large meshes.** `Math.max(...nodeIds)` throws a stack overflow past ~120k nodes; so did the `reduceField` min/max/abs globals (and the boundary-layer remesh preset built on them), recovered-flux ranges, and two MCP summaries. They now use spread-free `minOf`/`maxOf`.
- **A fault inside the Rust/WASM core crashed instead of falling back.** A panic in `mdpa-core` (including running out of wasm32's 4 GB) surfaced as `unreachable`, then hidden behind a borrow-guard error from `free()`, and a throw while streaming a `.mdpa` escaped as an uncaught exception. Every dispatch site now retires the module for the process and runs the TypeScript path (`mesh_capabilities` reports `runtime.mdpaBackendRetired`). Boundary-skin extraction also uses less memory, raising its limit from about 10M to about 20M conforming tetrahedra (the TypeScript walk stops near 8M, at the JavaScript `Map` size limit).

## [5.44.0] - 2026-12-11

### Added

- **Rule-defined SubModelParts that survive remeshing (roadmap item 66).** A SubModelPart keeps its selector beside its ids in a `<stem>.kratosrules.json` sidecar and is re-derived after every topology-changing operation and reload from disk. Creation: the viewer's **New SubModelPart from set** on a predicate set (formula, field window, property or quality — explicit picks stay ordinary), or MCP `mesh_select` with `saveAsRule`. `mesh_transform` (and batch) re-derives rules after the recipe and carries them to the output sidecar; an empty rule restores the last materialized ids and is flagged. `case_validate` reports `rule-part-empty` as an error and `case_generate` refuses; `mesh_info` lists each rule with its live membership and last evaluation. Tests: `ruleParts.test.ts` (incl. a real MMG remesh). Guide: `mesh-editing.md ▸ Rule-defined SubModelParts`.
- **Headless rendering of a saved view (roadmap item 64).** MCP `view_render` (write-class: writes a PNG) renders a mesh or result in a headless Chromium with no person driving the viewer — for reports, batch runs and assistants. The view is whatever the file opens with by default, unless one is given: an inline `viewState` object, an explicit `.kratosview.json` sidecar, or a named view template (item 65's remainder rides this tool: accepted by name, pruned in-page). `frame` selects a series step (default: the last); `timeStep` selects an in-file step instead; capture is the `#render-root` viewport at exactly the requested size (default 1280×720, max side 4096). The page reuses the preview bundle through the providers' own message protocol (`model` + `viewLayers`), and the screenshot harness now builds from the same shared page so the two cannot drift. Without a Chromium the tool answers `supported: false` with the reason — never downloads one, never an error. No new dependency (CDP over the global WebSocket, Chromium found on PATH / well-known paths / `KRATOS_VIEW_RENDER_BROWSER`). Parity script `render-parity/view-render-check.mjs` compares the interactive harness screenshot against the tool PNG with the catalog tolerance machinery (run where a browser exists). Guide: new `headless-rendering.md`.
- **Shell and beam sections drawn as they are, with local axes (roadmap item 59).** Shell Elements-kind surfaces whose `Properties` declare `THICKNESS` extrude into solid slabs under **Advanced ▸ Shell sections…** (offset by `SHELL_OFFSET` per Kratos' midplane convention, exaggeration control, display-only), beams draw `SECTION_TYPE RECT`/`I` profiles sized by `I22`/`I33` with an equivalent-circle fallback (panel names the mix), and **Advanced ▸ Local axes…** draws per-element frames (Kratos `LOCAL_AXIS_2`/default rule + `ANG_ROT` for beams, face geometry for shells; X red, Y green, Z blue; decimated to 3,000 anchors; warp-following). `mesh_info` reports per-`Properties` section data plus the unresolvable-frame count. Not browser-verified here. Guides: `beam-elements.md ▸ Profiles`, new `shell-sections.md`.
- **MP4 recording (roadmap item 62b).** The Record panel's export format gains **MP4 video (H.264)**: `RecordFormat` takes `"mp4"` (plan building is format-agnostic), the offline encoder worker muxes through mediabunny's `Mp4OutputFormat` (no new dependency — MPL-2.0, already bundled for WebM), and availability is probed per host and draft size with `canEncodeVideo("avc")` when the panel renders. Where the probe fails (open-source Chromium builds typically lack the proprietary codec) the option is hidden with a reason naming H.264 instead of a silent fallback, and a stale MP4 choice falls back to WebM/GIF. `check-recording-export.mjs` covers both outcomes. Not browser-verified here. Guide: `video-recording.md`.
- **Initial conditions from a field, an expression or another mesh (roadmap item 58, no-solver half).** An initial-category value (`initialTemperature`, `initialVelocity`, …) takes three forms: a constant as before, an expression in `x, y, z` (item 56's pass-through — every initial field is `temporal`, so `300+10*x` rides as a Kratos function with the same finiteness check), or a field source `{"fieldSource": {"file", "field", "match": "same"|"spatial", "component"?, "maxUnmatchedFraction"?}}` naming a Nodal field of a result file. `same` copies by node id; `spatial` samples pointwise at this mesh's nodes (the compare's barycentric sampling, exact on linear fields — the conservative remap is deliberately not used). The sampled values are written as NodalData in the case's own input (`<stem>_case.mdpa` forced even for an `.mdpa` source; the user's file is never touched), the Assign processes for those assignments are omitted, the source SHA-256 joins the preparation record (`fieldSources`, so staleness is detectable) and the run never reads the source again. `case_generate` accepts the three forms (coupled problemtypes refused); `case_validate` dry-runs the sampling and reports per-assignment coverage (`fieldSources`) with refusals naming the uncovered fraction, the missing file/field and the available Nodal variables; `problemtype_describe` lists `initialFromField`. A vector takes one whole-vector source, not a marker/constant mix, and a scalar from a vector names its component. Sidebar: **From field…** on initial values with a file/field/match form and **Constant…** way out. No solver run has exercised the NodalData path. Guide section: `simulation.md ▸ Initial conditions from a field`.
- Updated to meshio++ 21.0.1 (roadmap Tier 0, item 0). Bugfix release, no API/ABI change: live probe confirms the 21.0.0 inventory unchanged (lean 97 readers/98 writers, full 99/98), all routed keys still routed, EnSight still transient, gradient operators unchanged. Pin `^21.0.1`.
- **Multi-stage analyses (roadmap item 57).** The structural, fluid and convection-diffusion problemtypes (and their Python ports) gain a **Stages** card: an ordered list of stages run on one shared model by Kratos' `SequentialOrchestrator`, each with its own solver, linearity (fluid: time scheme), time span, active conditions and output cadence. Generate writes the orchestrator project file, a `kkss_multistage_stages.py` wrapper (per-stage convergence records and graceful stop) and a driver that declares every stage's nodal variables before the mesh is read; each stage writes its own `vtk_output_<name>/`. Open results, Pack results and result conversion use the last stage; the convergence summary names the current stage and no longer counts a stage boundary as a restart (`case_status` reports `stage`). Eigenvalue, harmonic, contact, restart and MPI cases are refused by name. No new MCP tool: stages ride the case state. Fluid stages were run against a local Kratos build; structural and convection-diffusion stages have not been run. Guide: `doc/guide/multi-stage.md`.

- **Time-dependent values: functions and tables (roadmap item 56).** Every scalar boundary value and load modulus can now vary over time without editing the generated JSON. A field marked `temporal` (per process capability, verified against the pinned Kratos sources) passes a text that does not resolve against the case parameters through as a **Kratos function of x, y, z, t**: unit literals are rewritten into the field's unit (`2[kN]*t` → `(2000)*t`), a mix of case parameters with x/y/z/t is refused ("a Kratos function sees only x, y, z, t"), an unknown symbol is named, a case parameter named x/y/z/t shadows the solver variable (item 27 wins), and Generate checks finiteness at t = 0 and the end time (a warning naming the instant). The form previews the function as a small curve over the case's time span at x = y = z = 0. A field marked `table` (the nodal value processes: `AssignScalarVariableProcess` and the per-component vector form, which pass values through verbatim) takes `{"table": "t,v; …"}` pairs — a **Table…** grid with the drag-to-edit plot the material tables use, **Import CSV…** through a host round trip (`ptTableImport`/`ptTableImported`), a **Constant…** way out, and a per-component table on vector3 fields; `resolveStateTables` validates by row (a non-increasing time column is refused naming the row), converts the value into Kratos' `{name: "csv_table", filename, delimiter, skiprows}` beside a deterministic CSV `extraFile` (`<stem>.<condId>.<part>.<field>[.<axis>].<n>.csv`, hashed into the preparation record and regenerated inside an isolated run's own workspace), and warns when the table ends before the case. A table on a field whose process takes none — the by-direction load moduli and the scalar conditions-field process take a constant or a function only — is refused by name with the reason. Since both conversions run before the hooks, the Python ports need no copy of them (parity-tested). `problemtype_describe` lists `temporalFields` per condition; no new MCP tool (values ride the case state). Chromium `check-time-value-grid.mjs`. Guide section: `simulation.md ▸ Time-dependent values`.

- **Structural contact authoring (roadmap item 55).** The structural problemtype (and its shipped Python port) gains a **Contact** card authoring pairs for Kratos' ContactStructuralMechanicsApplication: mesh tying (`ScalarMeshTying`, tied variable, static condensation), ALM frictionless and frictional contact (Coulomb coefficient), and penalty contact. `CaseState.contact.pairs` carries them; Generate writes `solver_settings.contact_settings.mortar_type` (which reroutes the structural wrapper to the contact solver; the analysis stage stays `structural_mechanics_analysis`) and `processes.contact_process_list` — pairs grouped by formulation and process-level settings and chunked into entries of ten (Kratos indexes one entry "0".."9"; its own comment says to add another entry beyond that), only user-set settings written, so the processes' own defaults apply. Both sides of every pair get the coupled-interface mesh checks (named refusals for a side not in the mesh, an empty side, a pair with the same part on both sides; warnings for volume-only sides, whose whole node set becomes the interface, for nodes-only sides, which Kratos accepts with a recommendation, and for sides that never overlap in space, with the measured separation). Eigenvalue and harmonic analyses and the MPI variant are refused by name (no contact solver exists for them); self contact, MPC contact and the axisymmetric mortar types are out of scope for now. The Output card offers the mortar result variables (`AUGMENTED_NORMAL_CONTACT_PRESSURE`, `WEIGHTED_GAP`, `LAGRANGE_MULTIPLIER_CONTACT_PRESSURE`, `WEIGHTED_SLIP` when frictional) while pairs exist. No new MCP tool: pairs ride the case state through `case_write_state`/`case_generate`; `case_validate` reports the pair findings as coded, clickable findings; the required-applications check picks up `ContactStructuralMechanicsApplication` from the generated process; `problemtype_describe` lists `contactFormulations`. Since `applyContact` runs at `generateCase` level, the Python ports need no copy of it (parity-tested). Chromium `check-contact-card.mjs`. Guide: `doc/guide/contact.md`.

## [5.43.0] - 2026-12-07

### Added

- **Load-case combinations and envelopes (roadmap item 54).** Added `src/parser/loadCaseCombine.ts`, `src/loadCaseHost.ts`, `webview/combinePanel.ts` (**Advanced ▸ Load combinations & envelopes…**, command `loadCombine`), `viewState.ts` persistence (`combinations`, `envelopes`), worker support (`loadCombine`), and MCP `mesh_combine` (write-class). Validates mesh geometry hashes (refusing mismatches with both hashes), warns when any source `ProjectParameters.json` declares a nonlinear `analysis_type`, and computes linear combinations and `max`/`min`/`absMax` envelopes with `<FIELD>_GOVERNING` 1-based source index fields. Guide: `doc/guide/load-combinations.md`.
- **Section resultant & stress linearisation viewer panel (roadmap item 53).** Added `webview/sectionResultantPanel.ts` (**Advanced ▸ Section resultant & linearisation…**, command `sectionResultant`) and worker kinds `sectionResultant` / `linearizeStress` (`src/meshAnalysis.ts`, `src/analysisWorker.ts`), with clip-plane sync and CSV export.
- **View templates in the viewer (roadmap item 65).** Added the `viewTemplate save|apply|list` command and `src/viewTemplateHost.ts` (shared by both providers): a template saved from one result is applied to another, applying what matches and listing the fields or layers the target lacks, without touching history or the dirty marker. View-menu entries and `view_render` names remain pending.
- **Mode-shape animation and complex-pair views (roadmap item 48, parts b & c).** Added `webview/modeAnimationPanel.ts`, `view.mode` sidecar persistence, the `mode` command, the `"mode"` recorder source, `mesh_info.complexPairs`/`complexNameRules`, `mesh_capabilities.modeAnimation`, and `complexView`/`phase` on `mesh_field_series` (part a, the `.post.bin` eigenvector misread, remains pending). Guide: `doc/guide/mode-animation.md`.
- **Embedder contracts (roadmap item 73).** Added five additive, versioned (`version: 1`) host/webview protocol contracts in `src/parser/embedderContract.ts`, `PreviewSession`, and `webview/main.ts`, documented in `doc/guide/embedder-contracts.md`: (a) `getCommandCatalogue` / `commandCatalogue` / `invokeCommand` exporting `commandSpec.ts` and `MENU_ACTION_COMMANDS` with availability reasons, (b) `undo`/`redo` routing and `historyState` events, (c) debounced `selectionChanged` events with kind counts, SubModelPart names, and bounded id samples, (d) `panelFocused` events mapped to stable panel ids and guide pages, and (e) `setCamera` / `cameraChanged` plus `setNavPreset` (`default`, `fusion`, `touchpad`) on both the vtk.js and VTK-wasm backends.
- **In-place `decimate` operation and dated operation fidelity matrix (roadmap item 76).** Re-measured `@meshioplusplus/wasm 20.1.0`: `decimate` and `decimateVolume` return `pointMap`/`cellMaps` (`returnMaps: true`) and preserve `mdpa:id`, `kratos:kind`, `gmsh:physical`, and `kratos:smp` regions, so `decimate` is promoted to an in-place, undoable `OpRecord` (`operations.ts`, `commandSpec.ts`, `mesh_transform`). `mesh_capabilities` (`fidelity.operationFidelity`) now publishes dated round-trip measurements for all `ADOPTING_OPS` and promoted/excluded kernel operations.
- **Design-system conformance and high-contrast/forced-colors rules (roadmap item 74, local half).** Folded legacy `.nav-segments`, `.nav-seg`, `.field-modes`, and `.meshsize-modes` into `.ui-segments` / `.ui-seg`, replaced bare hex colours in `webview/style.css` (`.quality-verdict`, `.meshsize-highlight-btn`, `#flowgraph-frame`, `#screenshot-panel`) with `--ds-*` / `--vscode-*` / `--ui-elev-*` tokens, added `@media (forced-colors: active)` and `body.vscode-high-contrast*` rules pinned by `styleTokens.test.ts`, and updated `doc/ui-design-system.md` (three sanctioned animations and the `#ribbon` recipe).
- **Derived flow quantities (`mesh_derive` `kind: "flowQuantities"`, roadmap item 50).** Added `src/parser/flowQuantities.ts` computing `vorticity`, `vorticityMagnitude`, `qCriterion`, `lambda2`, `helicity`, `strainRate`, `pressureCoefficient`, `totalPressure`, and `wallShearStress` on top of `gradientField.ts` with `fieldDimensions.ts` units, explicit formula/unit summaries, wall-boundary validation, and named refusal of missing reference values.
- **Tensor invariants, principal directions, and cylindrical transform in viewer and MCP (roadmap item 49).** Promoted `src/parser/tensorInvariants.ts` (re-exported by `src/parser/plot/tensorInvariants.ts` so plots and the viewer share one implementation), adding `signedVonMises`, `tresca`, cyclic Jacobi `principalDirections`, `transformTensorCylindrical`, and `computeTensorInvariants`. Added `"tensorInvariants"` to `analysisWorker.ts` / `meshAnalysis.ts`, tensor invariant and cylindrical frame selectors plus `principalGlyphSet` / `principalSignColoring` in `webview/fieldPanel.ts` and `webview/main.ts`, `mesh_derive` `kind: "tensorInvariants"`, and derived tensor name resolution (`<FIELD>:<invariant>` / `<FIELD>_<invariant>`) in `mesh_probe`.
- **Temporal statistics and frequency spectrum transform (roadmap item 52).** Added `temporalStatisticsSeries` in `src/parser/fieldSeriesStats.ts` (`min`, `max`, `timeOfMax`, time-weighted `mean`, `std`, `rms`, and `gaps` over a frame window), wired `"stats"` into `seriesScanJob.ts` and `statistics` into `mesh_field_series`. Added `{ op: "spectrum", mode?: "amplitude" | "psd", window?: "rectangular" | "hann" }` to `src/parser/plot/types.ts`, `recipe.ts`, and `numerics.ts` with uniform-sampling validation (refuses non-uniform `Δt` with measured spread) and peak detection.
- **Pyramid quality metrics and Quality panel metric colouring (roadmap item 63).** Added `PYRAMID`, `PYRAMID13`, and `WEDGE15` support plus `computeSolverMetricField` to `src/parser/elementMetrics.ts`, `computeGeometricMetricField` to `src/parser/meshQuality.ts`, and merged solver metrics with a per-metric **Color by** overlay in `webview/qualityPanel.ts` and `webview/main.ts`.
- **Rasterised icon contact sheet and validation (roadmap item 86).** Added `icons/icon-sheet.mjs` (`icons/icon-sheet.png`, linked from `icons/README.md`): verifies `TOOLBAR_ICONS` and `UI_GLYPHS` references in `webviewChrome.ts` and `src/problemtype/builtins/`, runs optional TeX-diff when `pdflatex` + `pdftocairo` are present, rasterises all 183 icons at 14, 16, and 24 px on dark and light backgrounds via headless Chromium, fails on blank/sub-threshold 14 px icons, and warns on outer-ring touches.
- **Bounded interactive line-probe reply (roadmap item 2 increment).** Added `downsampleProbeResult` (`PROBE_DISPLAY_MAX_ROWS = 4000`) in `src/parser/pathProbe.ts`, wired into `src/meshAnalysis.ts` and `webview/probePanel.ts`, preserving peaks, troughs, and gap transitions while bounding interactive IPC replies for up to 100,000-sample probes (`mesh_probe` keeps full-resolution CSV output).

## [5.42.0] - 2026-11-27

### Added

- Boundary-skin extraction (`extractSkinModel`) now runs its volume-face walk in the Rust/WASM `mdpa-core` crate when available, ~5.4× faster on a 1M-tet mesh (`12.5 s → 2.3 s`); `extractSkinModelTs` stays as the fallback and test oracle (roadmap item 87, Phase 2). No behaviour change.
- Solver element-quality metrics (scaled Jacobian, skewness, warpage, taper, radius ratio, size ratio) now run their per-cell kernels in the Rust/WASM `mdpa-core` crate when it is present, about 2.2× faster on a 848,000-cell mesh; the TypeScript implementation stays as the fallback and test oracle (roadmap item 87, Phase 2). No behaviour change.
- **Additional solver settings per case (roadmap item 80).** The Solution stage ends with an **Additional settings** card holding one raw JSON box per solver document, merged last into the generated document with JSON Merge Patch rules: objects merge, other values replace and `null` removes. The text lives in the case state (so a half-typed value survives), empty boxes leave every built-in's output byte-identical, and the patch never touches the materials files or the driver. A malformed patch, a non-object or an unknown document name refuses Generate with the document and a line/column; Preflight lists each changed path as information and each path the form already writes as a warning, and `case_validate` returns the overridden paths as `overrides`. The required-applications scan runs after the merge. The patch is recorded verbatim in `kkss-preparation-v1.json` and `case_compare` reports it as a setting difference. Coupled problemtypes declare their documents with `solverDocuments` (CoSimulation lists all three) and take one patch per document; the Python API mirrors it as `solver_documents`. MCP: `case_write_state`/`case_generate` carry `additionalSettings`, `case_generate` reports the applied changes, and `problemtype_describe` lists `solverDocuments`.
- **"Overridden" marker on condition cards (roadmap item 81).** A `condition-shared-nodes` finding now marks both partner assignment cards, not only the Preflight card: each badge names the other condition and SubModelPart, the 1-based positions of both processes in the generated `constraints_process_list`, which one wins (or that both fix the same value) and the full shared-node count. Clicking a badge selects the shared nodes through the existing preflight target handler; the badges are re-applied from the last report after a form rebuild, so editing is never interrupted, and removing a partner clears both on the next report. The finding carries the second card's `relatedSmpPath`/`relatedConditionId`, `sharedNodeCount`, `appliedOrder`/`relatedAppliedOrder`, `valuesDiffer`, the bounded `entityIds` and the full `nodeIds`; there is no second conflict rulebook. UI-only (`case_validate` already returns the finding). Tests: `nodeConflicts.test.ts`; Chromium `check-conflict-badges.mjs`.

### Fixed

- The reference-doc island tests (`doc/reference/*`) no longer fail on Windows checkouts with CRLF line endings: both the generated and the on-disk text are normalized to LF before comparing, and `applyIsland` always writes LF-only islands.

## [5.41.0] - 2026-11-17

### Changed

- The preview tab's unsaved dot now follows the edit history back to the save point (roadmap item 78). Undoing to the state the file on disk holds clears the dot — and the close prompt with it — instead of staying latched until a save; the redo tail is kept, and the clean-up neither writes nor re-reads the source file. Saving, **Clear** with nothing saved, and a manual **File ▸ Revert File** also leave the marker correct, while a watcher reload or a timeline step still never clears a marker that real edits set. UI-only.

## [5.40.0] - 2026-11-15

### Added

- Updated to meshio++ 20.1.0 (no format change: the live key audits pass unedited) and adopted its one new kernel, **`adaptVolume`**: Adapt tetrahedra (size field), an in-place, undoable operation in Mesh Modification ▸ Remeshing, the command line (`adaptVolume`), and `mesh_transform`. Tetrahedra inherit block, property, SubModelPart membership and element values from the nearest original one, boundary Conditions are re-derived from the new skin, and constraints, Geometries and Conditional fields are dropped with a stated message.
- The meshio++ kernels the extension did not yet use and that fit an editable model: `computeNormals` (**Point normals**, a nodal `NORMAL` field), `decimateVolume` (`mesh_derive` kind, also in Advanced ▸ Sweep, mirror and layers…), `findInterface`, `splitInterface` and `regionAdjacency` (`mesh_derive` kinds working on SubModelParts) and `contactPairs` (the read-only MCP tool `mesh_contact_pairs`). `blendSteps`, `dataToSets`/`setsToData`, `cropPredicate`, `undoGreen` and the file, render and introspection kernels are recorded with a reason in `mesh_capabilities` `operations.unavailable`.

## [5.39.0] - 2026-11-12

### Added

- Updated to meshio++ 20.0.0 and adopted its scan-metrology and surface-editing delta. New derive kinds in `mesh_derive` and Advanced ▸ Sweep, mirror and layers…: `sections`, `silhouette`, `fitCurves`, `clip`, `thicken`, `hollow`, `exaggerate`, `colorize` (COLOR_R/G/B fields) and `profileSolid` (full artifact). New in-place ops, also in the sidebar, command line and `mesh_transform`: `flipNormals`, `removeIslands`, `offsetSurface`, `autoAlign`, `registerLandmarks`, `deviation` (signed DEVIATION field from a reference file or primitive) and `deviationRegions` (excess / missing-material SubModelParts). New MCP tools `mesh_measure`, `mesh_symmetry_plane` and `mesh_fit_cad_iterate`. New options: `thickness` method sphere/cone, `registerRigid` auto start, `repairSurface` fill style, `decimate` measured-deviation bound, `slice` chaining and `fitPrimitives` sigma trimming / reference criterion. AutoCAD DXF (`.dxf`, line sketches) is a new read and write format.
- Element and condition id labels at the cell centroids (View ▸ Element IDs / Condition IDs, command `labels target= source=`): a source selector (id, Properties id, SubModelPart, active field), nearest-to-camera declutter so zooming reveals more, a **Label** button on the Find bar that pins the located entity, and the choice saved in the view sidecar (roadmap item 60).
- `mesh_quality` takes a `metrics` list that appends scaled Jacobian (quadratic cells use the true corner tangent, so an inverted mid-side node is caught), skewness, warpage, taper, tetrahedral radius ratio and size against the block median (roadmap item 63).
- A Medit `.mesh`/`.meshb` with a sibling ASCII `.sol` opens with the solution as nodal fields; a vertex-count mismatch opens the mesh alone with a warning, and a lone `.sol` explains that its mesh is missing (roadmap item 75).
- View ▾ ▸ Explode by SubModelPart and the `explode factor= axis=` command move each top-level part away from the model centre in the drawing only (roadmap item 61).
- View templates: a saved view without its file-specific parts, stored under `.kratos/recipes/views` and listed by `mesh_capabilities` (roadmap item 65, core and folder only).

## [5.38.0] - 2026-11-10

### Added

- **MPI variant: convection-diffusion and a distributed-solver choice.** Convection-diffusion cases now take the MPI variant, and `parallel.solver` picks the distributed linear solver for every serial choice: `amgcl` (default), `amesos` (Trilinos direct, Klu) or `multi_level` (ML), set from the Parallel card. Key names are from Kratos' sources, not an MPI run.
- **MPI/Trilinos variant (roadmap item 32, generator half).** `CaseState.parallel` (`{type: "mpi", partitionInMemory?}`, case file version unchanged) makes structural and fluid cases generate `parallel_type: "MPI"`, an algebraic-multigrid `amgcl` solver in place of the serial one (Conjugate gradients and BiCGStab keep tolerance and iterations as the Krylov method; Automatic becomes plain `amgcl`; fractional-step gets both velocity and pressure solvers), optional `partition_in_memory`, `MetisApplication`/`TrilinosApplication` in the required-applications list (driver check, preparation record, `case_validate checkInstall`, `case_run` probe) and `import KratosMultiphysics.mpi` in the driver. Serial-only solvers (`LinearSolversApplication.*`) and eigenvalue/harmonic analyses are refused by name, as is any other problemtype. A sidebar **Parallel** card sets it; MCP `case_generate`/`case_validate` take it through the state. Launching under `mpirun -n N` is the runner's job. Key names come from Kratos' sources, not an MPI run. Tests: `parallel.test.ts`; Chromium `check-parallel-card.mjs`.
- **Restart options (roadmap item 29, generator half).** A case can now save Kratos restart files (`restart.save`: frequency, step/time control, files to keep) and start from another run's restart (`restart.from`: run directory and label). `save` adds a `save_restart_process` under `output_processes.restart_output`; `from` switches `model_import_settings` to `input_type: "rest"`. Available for the structural, fluid and convection-diffusion built-ins; any other problemtype is refused by name. `case_generate` checks the source run before writing the solver files: it must have a terminal run receipt, the same solver mesh (SHA-256 of the file recorded in its preparation record) and exactly one matching `<name>__restart_files/<name>_<label>.rest`. The option rides in the case file (`restart`, version unchanged) and so in the preparation record. Document keys follow Kratos' sources and have not been run against a solver. **Also:** the label is optional (the run's latest restart is used and written into the document); a sidebar **Restart** card (structural, fluid, convection-diffusion) saves/clears restart files and **Choose run…** picks a finished isolated run of the case that wrote restart files (`ptRestartPick`/`ptRestartPicked`, all three providers); the sidebar and MCP share `resolveStateRestart`; the preparation record gains `restart: {requestId, label}` (identity only); Preflight reports `restart-source` errors; `case_status` returns `restartedFrom` and `case_compare` returns `restartedFrom` plus `same.restartSource` (also in the Markdown report). Tests: `restart.test.ts`, `runCompare.test.ts`; Chromium `check-restart-card.mjs`.
- **meshio++ 19.0.0.** The kernel moves from 18.3.0 (no format change expected; the live key audits pass unedited). Adopted:
  - **Check tetrahedra**: the new `checkTetrahedra` kernel counts inverted, degenerate and overlapping tetrahedra (linear and quadratic) with the smallest and largest signed volume. It is a **Check tetrahedra** button in the Mesh-analysis panel (cancellable, run in the analysis worker) and MCP `mesh_check_tetrahedra`. The kernel reports counts only, so no cells are selected.
  - **Octree volume fix**: `octreeMesh` now repairs its tetrahedra by default (`volumeFix`, with `zeroVolumeFactor`, `capFlatness`, `crossingMargin`, `crossingGap`), and the summary states what it fixed (gaps filled, degenerate tetrahedra collapsed, inverted ones reordered, caps removed, slivers removed, nodes untangled, overlaps remaining). The output differs from 18.3.0; pass `volumeFix: false` to restore it.
  - **`cadSurface` defaults**: upstream now turns `modelTolerances` and `virtualFaces` on by default. This extension keeps them off when a recipe omits them, so recorded results do not change; set them to `true` to get the new behaviour.
  - `mesh_capabilities` reports 19.0.0 and lists `checkTetrahedra`.

## [5.37.0] - 2026-11-06

### Added

- **Ribbon** (optional): tabs of the most common actions (View, Results, Inspect, Mesh, Tools) under the menu bar, in the style of the CAD-Preview ribbon. Every button runs the same action as the toolbar / menu entry of the same name. Off by default; turn it on with the new `kratos.preview.ribbon` setting. The tab, icons-only mode and collapsed state are remembered per mesh in `<stem>.kratosview.json`.

## [5.36.0] - 2026-11-06

### Added

- **Quantity Across Runs…** (roadmap item 25, viewer half): a Kratos Runs command that evaluates one saved monitor over the isolated runs of a case and opens a Markdown table with the varied case settings as columns, with an optional plot against a numeric parameter. A run without a value shows a dash and its reason, never 0. It uses the same core as MCP `case_run_quantity`.
- **Recovered flux in the viewer** (roadmap item 45, viewer half): Advanced ▸ **Recovered flux…** recovers a per-area traction or flux from the nodal reactions on a SubModelPart's faces and shows it in the Field panel as a field labelled "recovered". It is a derived, display-only field: never saved, exported or edited, and refused if its name matches an existing Nodal field. The panel and `recoverFlux` command line entry share the core behind MCP `mesh_recover_flux`.

## [5.35.0] - 2026-11-06

### Changed

- `@kitware/vtk.js` moves from 37.4.6 to 38.0.4. The orientation cube now null-checks the viewport `computeViewport()` returns, as its typings make it optional; no behaviour change. The npm minor-and-patch group also refreshed `mediabunny` (1.65.0), `plotly.js-strict-dist-min` (4.2.0), `@types/node` (26.6.6) and `@types/vscode` (1.144.0).
- `engines.vscode` is now `^1.144.0`, matching the `@types/vscode` typings from Dependabot's bump (`vsce` refuses typings newer than the declared minimum), so VS Code 1.140 to 1.143 are no longer supported.

## [5.34.0] - 2026-11-05

### Fixed

- A parent SubModelPart now contains the entities of all its descendants, as in Kratos. Parents that only had children defined no longer show 0 entities.

## [5.33.0] - 2026-11-05

### Added

- **Mirror view re-winds quadratic cells** (roadmap item 24): tri6, quad8/9, tet10, hex20/27, wedge15 and pyramid13 copies keep their mid-edge and face-centre nodes attached to the right edge or face instead of being copied un-wound.
- **Contour level labels** on the iso overlay (roadmap item 38): one label per level, anchored on the level and re-projected through each pane's camera.
- **Wavelength element-size rule** (roadmap item 33): `adviseWavelengthSize` gives h ≤ λ/n from an explicit wavelength or a frequency and wave speed.
- **Mirrored SubModelParts** (roadmap item 24): the Mirror view adds a `<name>_mirror` copy of every SubModelPart (children included) with mirrored node and entity ids.
- **Wavelength advice in `case_validate`** (roadmap item 33): `wavelength`, or `frequency` with `waveSpeed`, and `pointsPerWavelength` return `wavelengthAdvice` (h ≤ λ/n).
- **Revolved integrals of Nodal fields** (roadmap item 44): `mesh_field_integrate` and the Field integrals panel accept a Nodal field with `revolveAbout`, using exact lumped nodal weights that stay positive on the axis.
- **Crack-free isosurfaces on hexahedra and wedges** (roadmap item 38): linear hex and wedge cells are split about face and body centres, so neighbouring cells triangulate a shared quad face the same way.
- **Mirror plane picker** (roadmap item 24): View ▾ lists the y and z planes and the maximum and centre planes of the bounding box beside the x-min Mirror view.
- **Symmetry views guide** (`doc/guide/symmetry-views.md`) covering Mirror, Revolve and Sector repeat.

## [5.32.0] - 2026-11-05

### Added

- **Field integrals can be revolved (roadmap item 44).** The panel gets an Integrate selector (in the plane, revolved about y, revolved about x) for planar axisymmetric meshes; the axis is always the user's choice.
- **Expressions and a Parameters table in the Problemtype forms (roadmap item 27).** Numeric fields accept `10[mm]`, `20[degC]` or `L/2` (a plain number stays a number), and a new Parameters card holds the `name = expression` table with a live value for each line. Numeric inputs lose their spinner arrows.
- **Case expressions in vector fields (roadmap item 27).** Each component of a vector3 field (a load direction, a prescribed vector) may be a number, a unit-suffixed value or an expression over the case parameters; preflight reports a dimension mismatch as a `unit-mismatch` finding of its own.
- **A per-run quantity can be plotted against a case parameter.** `case_run_quantity` takes `plotParameter` (a dotted path, or `"auto"`) and returns an inline plot recipe of the monitor value against that recorded parameter, one point per run (roadmap item 30).
- **`mesh_recover_flux` handles 8- and 9-node quadrilateral faces** (consistent mass, exact for a uniform traction), and `SurfaceCondition3D9N` blocks now decode as biquadratic quads (roadmap item 45).
- **Isosurfaces follow more quadratic cells (roadmap item 38).** The viewer now contours 13-node pyramids through their mid-side values, and `mesh_derive`/Export isosurface subdivides quadratic tetrahedra, triangles, quads and 27-node hexahedra once before contouring, so the exported surface agrees with the drawn one; `SOURCE_ENTITY_ID` still names the cell of the open mesh.
- **ALE mesh quality panel (roadmap item 46).** Advanced ▸ **ALE mesh quality…** scans every frame of a time series (in the series-scan worker) and compares each element's signed measure and shape quality on the deformed mesh with the first frame: a worst-shape-ratio curve, a frame table, **Go to worst frame**, **Select worst elements** and CSV export. The same core as MCP `mesh_ale_quality`.
- **Sector repeat view (roadmap item 24, third increment).** View ▾ ▸ **Sector repeat** (command line `sector axis=x|y|z copies=<n> angle=<deg>` / `sector off`) repeats a cyclic-symmetry sector about an axis, display only. Axis nodes are shared, vectors and 3×3 tensors rotate with each copy, a pick on a copy names the source entity. Persisted as `view.sector`; exclusive with the mirror and revolve views.
- **`case_compare` takes a `quantity`.** An optional saved-monitor definition (the `case_run_quantity` JSON) is evaluated once on each side and reported as a `quantity` table beside the comparison (roadmap item 25).
- **Revolve view (roadmap item 24, second increment).** View ▾ ▸ **Revolve view** (and the command line `revolve axis=x|y sweep=<deg> layers=<n> start=<deg>` / `revolve off`) shows a 2D axisymmetric result (planar xy, radius ≥ 0) as a solid of revolution about the x or y axis. Display only: nothing is written and the history is untouched. Triangles become wedges, quads hexahedra, and cells touching the axis degenerate cleanly (wedge, tetrahedron, pyramid); nodes on the axis are shared; vectors and 3×3 tensors rotate with the ring; a pick on a copy names the source entity. Persisted as `view.revolve`; exclusive with the mirror view.
- **Mirror view (roadmap item 24, first increment).** View ▾ ▸ **Mirror view** (and the command line `mirror axis=x|y|z side=min|max|at=<v>` / `mirror off`) shows the mesh together with its reflection about an axis-aligned plane, for results solved on a half or quarter. Display only: nothing is written, the history is untouched. Nodes on the plane are shared; copies are re-wound to keep positive orientation; vectors flip their normal component and 3x3 tensors reflect as `R T R`; a pick on a copy reports the entity it mirrors. Persisted as `view.mirror` in the sidecar. Revolve and sector repeat are still pending.

- **The `.step` export can refine the patches before fitting.** The fit question gains **Fit CAD surfaces — refine the patches first (rough or organic skins)** (`{refineSegmentation: true, refineTolerance: 0.002}`), also asked by **Export Optimized Geometry as CAD**. The kernel defaults leave a skin that is not a CAD tessellation almost entirely faceted — 94.7 % of the area on the 22 236-triangle hook a Structural Optimization run ends with — while refinement left 41.9 % (20 planes, 13 cylinders, 7 cones, 12 B-splines, a sphere and 3 tori) in about three minutes, with the solid up to ~0.4 % of the diagonal from the skin. The kernel defaults stay first. The `fitCad` descriptions of `mesh_convert` and `case_optimization_cad` now name `refineSegmentation`/`refineTolerance` and give this advice, and the guide records why the freeform modes are not in the pick (8-12x slower with a larger deviation on a 3 000-triangle copy; unfinished after 45 minutes on the full skin).

- **meshio++ 18.3.0.** The kernel moves from 18.1.0 with no format change expected (the live key sets are checked by the existing audits). Adopted:
  - **Level-set cutting** (full artifact only): `cutLevelSet` and `cutQuadrature` are new derived-mesh kinds in Advanced ▸ Sweep, mirror and layers… and MCP `mesh_derive`. The first keeps the part of the mesh a level-set point field selects (`phi < 0`), cutting cells exactly with CutCells; the second writes the quadrature rules of that part as a point cloud with `QUADRATURE_WEIGHT`, `QUADRATURE_REFERENCE`, `QUADRATURE_RULE` and `QUADRATURE_PARENT_CELL`. The lean artifact refuses by name.
  - **STEP/IGES read controls**: MCP `mesh_info` and `mesh_convert` take `cadRead` (`deflection`, `angularDeflection`, `heal`, `sewTolerance`). A healed read states what was healed in the diagnostics.
  - **Clip cuts what is on view**: when SubModelPart layers are shown, the section cap and Export slice… cover only those parts (a part you hide drops out of the cut); with none shown the whole mesh is cut as before. MCP `mesh_derive` slice takes the same `parts`.
  - `mesh_capabilities` reports `build.cutcells` and lists `remeshQuads` (QuadriFlow / Instant Meshes are separate programs WebAssembly cannot run) under unavailable operations.

## [5.31.0] - 2026-11-04

### Added

- **meshio++ 18.1.0.** The kernel moves from 18.0.0 with no format change (lean 82 readers / 83 writers, full 84 / 83). All 14 new kernels are adopted:
  - **Seven in-place operations** in the Mesh Modification sidebar (Fields), the command line and `mesh_transform`: **Untangle** (repair inverted tetrahedra/hexahedra), **Morph** (boundary-driven displacement), **Register (rigid ICP)** (applies the transform, rotating vector and tensor fields with the mesh), **Geodesic distance**, **Surface eigenmodes**, **Cylindrical / spherical components** and **Prepare MMG metric**. They keep node and entity ids, Properties, SubModelParts and fields; a miss is a gap, never 0.
  - **Five derived-mesh kinds** (Advanced ▸ Sweep, mirror and layers…, `mesh_derive`): `convexHull`, `delaunay2d`, `reconstructSurface`, `estimateNormals` and `parameterize` (the UV atlas is the 2-component nodal field `UV`; OBJ/glTF texture coordinates are not written).
  - **`mesh_graph`** (MCP): the node, clique or cell connectivity graph with degree statistics and the bandwidth of the numbering, and a METIS `.graph` / Scotch `.grf` file with `outputPath`.
  - **Compressed input:** the headless readers open `.gz` and single-file `.zip` meshes; `.bz2`, `.zst` and `.xz` are refused by name with the way out. The custom editors still open uncompressed files.
  - **Length units:** a unit a file states (STEP/IGES millimetres, UNV, CGNS, MED) becomes `source.units.coords` with the exact `coordsScale`; MED, UNV and CGNS write it back. `in` and `ft` are known units. MED's per-axis padded unit string collapses to one unit.
  - Packaged `.vsix`: 59.05 MB.
  - `optimizeVolume` keeps defaulting to `energy` although upstream now defaults to `worst`. `apply_operations`, remote URL reads and third-party format entry points are Python-only upstream and are listed in `mesh_capabilities.operations.unavailable`.
  - Documentation: new screenshots `meshio181-derive.png` and `meshio181-forms.png` (`scripts/screenshots/capture-meshio181*.mjs`), a guide section in Mesh editing, and the README/MCP tool tables.

## [5.30.0] - 2026-11-04

### Added

- **Saved monitors follow a running case.** While a Kratos run is live, its Monitors row in Kratos Runs refreshes from the frames written so far (watcher-driven, at most one evaluation every 2 s, the newest possibly-truncated frame left out) and reads "evaluated from N written frames"; when the run ends one final evaluation replaces it. Stopping a run cancels the refresh. Values come from published output files, never stdout.

- **Inspect Evaluation table.** Each Inspect pick appends a frame-labelled row (entity, nearest node and coordinates, every field in its display unit) that does not change when the timeline moves; Copy, Export CSV and Clear.
- **Revolved field integrals.** `mesh_field_integrate` takes `revolveAbout` (`x` or `y`) for planar xy meshes; the reply states whether the result is revolved or the r-z plane integral.

- **Contours and isosurfaces follow 20-node hexahedra, 8-node quads and 15-node wedges.** Their missing face and body centres are supplied as virtual points built from the cell's own nodes, so the mid-side values the solver computed shape the surface or iso-line; linear cells are unchanged.

## [5.29.0] - 2026-11-02

### Added

- **meshio++ 18.0.0.** The kernel moves from 17.23.0 to 18.0.0 (no format key changes: lean 82 readers / 83 writers, full 84 / 83). The full artifact now links **Netgen (LGPL-2.1) and MMG 5.8.0 (LGPL-3.0)**, so the licence expression and the README notices list them; MMG has no ELAS, so the kernel's `move` stays unavailable.
- **Region selection.** New operation `selectRegion` (Mesh Modification ▸ Selection & combination, command line, `mesh_transform`) puts the cells or points chosen by a box, plane, sphere, field or quality test, the k-th connected component, or a **patch grown from a seed across a dihedral-angle limit** into a new SubModelPart, with its node closure.
- **Wall thickness.** New operation `thickness` measures the wall thickness (or, outward, the clearance) of a surface mesh per facet by ray casting and writes it as a field; a ray that reaches nothing is a gap, never a zero.
- **Self-intersections.** The Mesh-analysis panel and the new MCP tool `mesh_intersections` report where a surface meets itself or a second surface (exact triangle-triangle tests); the facets involved become a selection set and the intersection curve an overlay. `mesh_derive` kind `findIntersections` writes the curve as a line mesh.
- **Kernel MMG, polyhedral dual and Hessian metrics.** `mesh_derive` and Advanced ▸ Sweep, mirror and layers… gain `adapt`, `discretizeLevelset` and `meshDomain` (the kernel's own MMG, full artifact only, writing a new mesh), `metricFromHessian` (both artifacts) and `tetToPoly` (the median-dual polyhedral mesh; a `.vtu` keeps the polyhedra).

### Changed

- **`tetrahedralize` keeps the surface triangles** when the full artifact is installed (Netgen backend); `backend: "octree"` still forces the fitted-boundary octree mesher.
- **`optimizeVolume`** gains `objective` and `maxRingSize` and reports edge and multi-face removals, worst-cell smoothing and the least dihedral angle. The default objective stays `energy`, which was measured byte-identical to the 17.23.0 behaviour, so recorded recipes keep their result; `worst` (upstream's new default) never lowers the least dihedral angle.

## [5.28.0] - 2026-11-01

### Added

- **Revolved flow balance.** `mesh_flow_balance` and the flow-balance core accept `revolveAbout: "x" | "y"` for a planar r-z mesh: line boundaries sweep 2πr, so flux is the true volumetric flow rate (an axisymmetric Poiseuille inlet reads πR²·Ū) and areas are surfaces of revolution; the result says "revolved about y". Plot region sources accept it for boundary mean, integral and flux. A 3D mesh is refused; the r-z integral stays the default.
- **Per-run quantity.** New MCP tool `case_run_quantity` evaluates one saved-monitor definition once per finished isolated run and returns a table: one row per run, the case settings that differ between runs as columns (a sweep's inputs), and the monitor's final value; unfinished runs appear with a reason. CSV output. No viewer table yet.
- **Units and parameters in numeric case fields (generation side).** A numeric field of a case file may hold `10[mm]`, `20[degC]`, `2[bar]` or an expression over case-level `parameters` (`L = 2[m]`, then `2*L`); Generate converts it to the field's declared unit (`20[degC]` in a Kelvin field writes 293.15) and writes plain numbers. A unit that does not fit the field warns (`unit-mismatch`) and is never silently converted; a bad expression refuses with its name. Cases without expressions behave exactly as before. The sidebar inputs do not accept expressions yet.
- **Boundary flux recovered from nodal reactions (MCP).** New tool `mesh_recover_flux` turns the nodal reactions on a SubModelPart's faces into a per-area traction or heat-flux field by a consistent boundary-mass projection (no spots on quadratic faces). The integral over the part equals the reaction sum; the field is derived and labelled as recovered, and can be written with `outputPath`. No viewer action yet.
- **ALE mesh quality over time (MCP).** New tool `mesh_ale_quality` measures every element of a moving-mesh series on its deformed coordinates against the same element at the first frame (signed measure ratio, shape ratio), reports the inverted elements per frame and the worst frame, and can write a CSV. No viewer panel yet.
- **Primitive report for surface patches.** New MCP tool `mesh_fit_primitives` segments a surface mesh and says what each patch is: plane, sphere, cylinder, cone or torus, with radius, axis/normal and fit residual (a cube skin reports six planes; a cylinder's side reports its radius). `outputPath` writes an integer `FIT_PRIMITIVE` field so patches can be coloured by type. `mesh_capabilities` no longer lists `fitPrimitives` as unavailable. No viewer panel yet.
- **Recommended wall element size.** For fluid problemtypes with a reference velocity and a fluid material, `case_validate` returns `sizeAdvice`: the first-cell height for a target y⁺ of 30 (flat-plate friction law, over the mesh's longest side), the number of boundary-layer layers, and every input it used. Problemtypes without a defensible rule, and cases missing an input, report nothing.
- **Polar plots.** The Plots workspace gains a **Polar** family: the X column is the angle (degrees or radians, chosen explicitly in the recipe's `angleUnit`, never inferred) and the Y column the radius. Recipes without it are unchanged; `plot_dataset` accepts the family.
- **Revolved measure-weighted totals in plots.** A region source with the measure-integral operation accepts `revolveAbout: "x" | "y"`: element measures gain the 2π r factor, so an r-z result integrates to the true volumetric total (a revolved rectangle measures πR²H). Explicit, planar meshes only, noted in the series diagnostics.
- **Revolved measures (first increment).** `mesh_info` accepts `revolveAbout: "x" | "y"` for a planar xy mesh: part lengths become swept areas and areas become volumes (Pappus, per triangle/segment), and `measure.revolvedAbout` says so beside the value. A revolved unit rectangle of radius R and height H measures πR²H. The axis is always named by the caller; a 3D mesh or an out-of-plane axis is refused. Integrals, flow balance and plots do not take the option yet.
- **Isosurfaces and iso-lines follow quadratic cells.** On 10-node tetrahedra, 27-node hexahedra, 6-node triangles and 9-node quads the viewer's isosurface, iso-line and Field-panel contour extraction now subdivides each cell once over all of its nodes (in memory, never written), so the solver's mid-side values and curved edges decide where the surface lies; a field quadratic in x gives the analytic plane where the corner-only surface was off by half. Linear meshes are unchanged. Other quadratic types and the `mesh_derive` kernel path are still corner-only.
- **Material contents table.** Each material assignment in the Problemtype form has a collapsible **Contents** table listing every property its law takes — required ones first (marked *), each marked provided, from preset (with the preset's name and source), default or missing, with the rulebook's message on hover. `case_validate` returns the same rows as `materialContents`. It reads `validateMaterialAssignment`, so it adds no rule of its own. Every built-in variable declares a default, so "missing" appears for user problemtypes whose variables declare none.
- **Total force on a surface or line.** Structural **Line load** and **Surface load** gain a "Modulus is" choice: Distributed (N/m, N/m²) or **Total force [N]**. With a total, Generate divides it by the assigned part's undeformed length or area (a part with no measurable cells, or of the wrong dimension, is refused by name), the case file keeps the total so re-meshing recomputes the distributed value, and the preparation report lists each total, the measure used and the resulting modulus (`loadMeasures`). `case_generate`/`case_validate` and `problemtype_describe` carry it with no further change; cases written before this open unchanged.
- **Regional scalars in formulas.** `avg(PART, F)`, `int(PART, F)`, `max(PART, F)` and `min(PART, F)` work inside field-calculator formulas and formula selection seeds, evaluated once per apply from the same region reductions plots and monitors use (Elemental `avg`/`int` measure-weighted, entities without a value excluded). An unknown part or field is rejected before anything applies; `max(a, b)` keeps its two-argument meaning unless the first argument is a SubModelPart. Also available through `mesh_transform` `fieldCalc` and `mesh_select`.
- **Step through entities under the cursor.** With Inspect or the Selection panel open, **Up/Down** (or **+/−**) while hovering cycles through the pickable layers the view ray crosses, nearest first, and the toast says "k of n under the cursor — layer"; the next click within a few pixels takes the stepped entity. One hit per layer; the VTK-wasm renderer steps the same way.
- **Evaluated captions.** Screenshot titles/captions (and so recorder frames) accept `{max(F[,unit])}`, `{min(F[,unit])}`, `{avg(Part,F[,unit])}`, `{time}` and `{step}`, evaluated against the frame on screen with the field's display units. An unknown field, part or unit prints `?` and one note appears; capture never fails.
- **Visible linear-solver choice.** Preflight reports the chosen linear solver and an estimate of the unknowns (`solver-choice`), and warns (`solver-direct-large`) when a direct solver meets a large 3D case. `case_validate` returns `solver: {resolved, dofs, why}`. The generated JSON is unchanged.
- **Conflicting conditions on shared nodes.** Preflight now reports two different parts whose conditions fix the same variable on nodes they share (a support and an imposed displacement meeting at an edge, two inlets at a corner): a warning when the values differ, a note when they agree, naming both conditions, both parts, the variable components and the shared node count, with the nodes selectable from the finding. Judged from the generated `constraints_process_list`, so hook-built processes count; processes whose intervals never overlap are ignored. `case_validate` returns the same `condition-shared-nodes` finding.
- **Clickable preflight findings.** Every preflight row that names something is now a button: entity ids select those cells in a set called "Preflight", a condition or material-law id scrolls the case form to that card, and a Properties id opens the Properties editor on that set (a part path still frames the part). Rows without a target stay plain text.
- **Honest colour ranges.** A field constant within round-off draws in one colour, the Field panel gains **Symmetric range** (on by default for diverging colormaps until touched) and its legend always prints the true data min and max beside the mapping range. **Show extremes** marks the entities holding the true minimum (blue) and maximum (red) in the scene, with a **Go to** button for each that frames it and opens Inspect on it. `mesh_info` now reports each field's `min`/`max` value and entity id.
- **Auto deformation scale.** The Deformed-shape mode now starts on **Auto scale**: the largest displacement is drawn at about 10 % of the model's bounding-box diagonal, rounded down to a 1/2/5 × 10ⁿ factor and shown as "Auto (×N)". It is computed once when the mode is turned on (or the deform field changes) and held while the timeline is scrubbed; moving the slider turns it off. Saved in the view sidecar (`deformAuto`, `deformAutoScale`); a sidecar written before this keeps its typed factor. Display only.

## [5.27.0] - 2026-10-30

### Added

- meshio++ is now `^17.23.0` (from `^17.21.0`). The delta is additive: nine new kernel functions, 21 new procedural generators, new `voxelize` and `meshCadSurface` controls, and one new format key, `medit_sol` (lean 82 readers / 83 writers, full 84 / 83), which is left unrouted because a Medit solution file carries values only and no geometry. `transientAudit` and the format tables pass unedited. Neither artifact links Netgen or MMG (`hasNetgen()` / `hasMmg()` are false).
- **Advanced ▸ Sweep, mirror and layers…** (`kratos.mesh.exportKernelOp`) and `mesh_derive` kinds `extrude`, `revolve`, `mirror`, `boundaryLayer`, `tetrahedralize`, `errorSize` and `checkConformity` write a new mesh from the open one through the matching meshio++ kernel, with the kernel's own options as JSON (`options` in MCP). Without Netgen, `tetrahedralize` runs the native octree backend and says the boundary is fitted within a reported distance rather than kept exactly. `projectToCad` is not routed (it needs a mesh and a B-rep from two sources).
- **Generate mesh…** gains 21 shapes: `line`, `circle`, `helix`, `spherePoints`, `boxPoints`, `tetraSphere`, `octaSphere`, `cubeSphere`, `geoSphere`, `torus`, `moebius`, `tube`, `cone`, `capsule`, `boxSurface`, `platonic`, `ball`, `sphericalShell`, `pipe`, `fichera` and `solidTorus`, and a `complete` parameter on every shape with side regions that adds each region the generator can name.
- **Mesh CAD faces…** (`cadOptions`) gains `untangle`, `quads` (`none`/`dominant`/`all`), `quadPairs` and an anisotropic size metric read from another mesh (`metricBackgroundPath` + `metricArray` + `metricError`). `voxelize` takes a `plane` for planar surfaces.

- **Project onto CAD…** (`projectToCad` in the Mesh Modification sidebar, `mesh_transform` and the command line) moves the nodes of a CAD-tagged surface mesh back onto the B-rep of a `.cad.json` (or a STEP/IGES file on the full build). It reads the `CAD_FACE` (and optional `CAD_EDGE`) field that Mesh CAD faces… writes, changes only coordinates (ids, SubModelParts and fields are untouched), takes `maxDistance`, `movePart` and `pinPart`, and reports nodes too far, ambiguous, failed or outside a face's trim loops, plus any cell it folds over. A mesh with no `CAD_FACE` field is refused by name.

### Changed

- Wedge and pyramid blocks read from a kernel result are named `Element3D6N` / `Element3D5N` instead of `Element_13` / `Element_14`, so boundary-layer meshes are legal Kratos input.

### Fixed

- **Linux CI ran out of memory mid-suite** (run 40533717580, where the hosted runner was shut down during `node --test out/test/`). Every threaded meshio++ instance started eight worker threads that nothing released, so each in-process read kept about 75 MB and eight threads alive; the full suite peaked at 12.5 GB on a 16 GB machine. The threaded build is now instantiated only by a worker thread that runs one operation and then ends (the read, write, oracle, derived and analysis workers). The host thread and the workers that read many meshes use the sequential build, which the garbage collector reclaims.
- **A mesh load cancelled while its file was being sized could hang.** An abort that landed during the file-size read left the load pending forever and raised an uncaught error; the load now rejects with `cancelled`.

## [5.26.0] - 2026-10-27

### Added

- **Curved cells can be exported as a linear copy (roadmap item 10).** Advanced ▸ **Tessellate curved cells…** (`kratos.mesh.exportTessellated`) and `mesh_derive` with `kind: "tessellate"` and `levels` (0–5) write a copy of the mesh in which every 6-node triangle, 8/9-node quad, 10-node tetrahedron and 27-node hexahedron is tessellated through its own shape functions into linear triangles/tetrahedra. Unlike the sidebar's in-place Tessellate operation, the open mesh keeps its curved cells; the copy tags every Element and Condition with `SOURCE_ENTITY_ID`, the id of the cell it came from. A mesh with no curved cells is refused by name. New tests also pin that two adjacent quadratic tetrahedra weld into a watertight display surface and that the curved-display subdivision is imported by nothing but the display geometry builder, so it can never reach a writer.
- **Original polyhedra are remembered on read and written back to `.vtu` (roadmap item 10).** A `VTK_POLYHEDRON` cell in a `.vtu`, or a polyhedron block meshio++ hands over (CGNS `NFACE_n`, MED, OpenFOAM, …), is still drawn as the tetrahedra it is decomposed into, but the file's faces, the tetrahedra each polyhedron became and the nodes the decomposition invented are kept as a side channel (`MdpaModel.polyhedra`). The native `.vtu` writer emits the real polyhedron instead of its fan and leaves out the invented nodes; every other format still writes tetrahedra. Inspect names the polyhedron a picked tetrahedron belongs to, and `mesh_info` reports a `polyhedra` section. Any edit that can change a node or cell id drops the channel (only unscoped translate/scale/rotate and field-only operations keep it).
- **Staged-distribution check for the MCP server** (`npm run check:staged`, own CI job). It copies `dist/` outside the checkout, runs the shipped `mcpServer.js` from there over stdio and asserts kernel identity, that nothing resolves into the repository, a small-fixture matrix through the read, write, oracle, derived and MMG workers, agreement with the in-process core, cancellation of a running remesh and detection of each removable artifact. Skipped runtimes report UNVERIFIED rather than passing.
- **`mesh_capabilities.runtime`** reports how the server process was wired: where the meshio++ tree was resolved (`node_modules` or the bundled copy), whether each of the MMG, oracle, derived, read and write runners is a worker or fell back in-process, and where the MMG wasm came from.

### Fixed

- A `VTK_POLYHEDRON` whose `faces` entry is missing or truncated no longer shifts the Elemental cell data of every cell after it: the skipped cell now counts as a source cell that staged nothing.

## [5.25.0] - 2026-10-27

### Changed

- **Hanging-node constraints follow Kratos' constraint-block layout.** Kratos reads the number of master dofs from the `Begin Constraints` header (the slave variable followed by one variable per master) and needs every row of a block to match it. Constraint blocks now repeat the variable once for the slave and once per master, and rows are grouped so each block links the same number of dofs (an edge node has 2 masters, a face node 4). The writer also splits an older block that mixed master counts when it saves, and `createConstraint` writes the repeated header.
- **Any dof variable can be tied, not only `DISPLACEMENT`.** `addHangingNodeConstraints` (sidebar, command line, `mesh_transform`) and `mesh_derive` with `kind: "octreeMesh"` and `hangingConstraints` accept scalars such as `TEMPERATURE` or `PRESSURE` as they are, and expand a vector name (`DISPLACEMENT`, `VELOCITY`, `MESH_DISPLACEMENT`, or a nodal vector field of the mesh) to `_X`, `_Y` and, on a 3D mesh, `_Z`. The default is `DISPLACEMENT`. The Data table and Inspect show each variable name once.

### Added

- Inspecting a node that a multi-point constraint names now also highlights the nodes it is tied to, and `scripts/screenshots/check-constraint-view.mjs` checks the Constraint links overlay, the Data table **Constraints** kind and Inspect's constraint lines in Chromium against the new `hanging_two_level.mdpa` fixture.

## [5.24.0] - 2026-10-27

### Added

- **Hanging-node constraints (roadmap item 23).** A hexahedral or quadrilateral mesh with non-conforming nodes (a hexahedral octree, a refined patch) can now tie each hanging node to the end nodes of the coarse edge or face it sits on, with a `LinearMasterSlaveConstraint` per node and variable (default `DISPLACEMENT_X/Y/Z`), listed in a `HangingNodes` SubModelPart. The parents are recovered from the geometry, chains resolve to end masters, and a linear field is reproduced exactly at every hanging node. Reach it from the sidebar (**Tie hanging nodes**), the command line (`addHangingNodeConstraints`), `mesh_transform`, or `mesh_derive` with `kind: "octreeMesh"` and `hangingConstraints`. `createConstraint` and `deleteConstraint` edit single constraints. View ▸ **Constraint links** draws the slave→master segments, Inspect lists the constraints naming the picked node, the Data table has a **Constraints** kind (also `mesh_export_table`), and preflight warns about a constraint naming a node no cell uses or a slave that a constraint-list condition also fixes.

### Changed

- **The packaged plotting acceptance matrix grew (roadmap item 19).** The installed-VSIX harnesses now cover `plot_run_resolve` (verified, unverified with or without a receipt, unresolved), a changed companion and changed or missing PVD→PVTU→VTU pieces, the Field panel's **Plot distribution**, Plots **Show on mesh**, the `volumeTotal` and `sectionComparison` presets, the whole-mesh exterior-boundary integral, the opt-in persistent cache, and a million-row table cancelled, superseded in flight and disposed mid-collection. Fixtures, commands and observed values are recorded in `doc/plotting-library.md`. The budgets themselves stay Node-level: no real desktop VS Code, Remote-SSH or KKSS session was available here, so the extension-host, remote-filesystem and webview-delivery measurements remain explicitly unverified rather than passed.

### Fixed

- **An OpenFOAM case no longer re-discovers itself when the preview saves its view state.** Opening a `.foam` case persists `case.kratosview.json` beside the marker, and that format's timeline watcher (`{*,*/*}`) matched the sidecar as a mesh change: the debounced reload could start while **Show in mesh** was still loading the owning frame, and the navigation guard then refused the handoff with "Preview changed, is edited/resampled/busy, or navigation was superseded; no sample was selected." The extension's own `*.kratosview.json` sidecar is no longer treated as a mesh change, so an owning preview keeps the navigation it was asked for.

## [5.23.0] - 2026-10-26

### Added

- meshio++ is now `^17.21.0` (from `^17.13.0`). The whole functional delta is `meshCadSurface`; the other 136 kernel functions and every reader/writer key are identical (lean 81 readers / 82 writers, full 83 / 82), so `transientAudit` and the format tables pass unedited. All of it is adopted. Packaged `.vsix`: 54.75 MB (54.11 MB before).
- **Mesh CAD faces…** (and `mesh_derive` `kind: "cadSurface"`) gains the 17.19.0–17.21.0 controls: `minAngle` refinement with `smoothIterations`/`smoothMethod`, `lopCorners` and `poleRings`; curved `order: 2` (`triangle6`/`line3`) output; sizing by `curvatureDeviation`, `cellsAcrossGaps` and `grading`, per-face / per-edge sizes (`faceSizes`, `edgeSizes`) and a size field read from another mesh (`backgroundPath` + `backgroundArray`); `metric`, `virtualEdges`, `virtualFaces`, `modelTolerances` and `reparamConditionNumber`. The File-menu command asks for the edge length and then an optional JSON object of these controls; MCP takes them as `cadOptions`.
- The CAD surface report: the summary states the refinement and smoothing counts, whether the angle bound was met or which corners and poles force smaller angles, the edges limiting the size, curved elements kept straight, virtual edges, reparametrised and merged faces, accepted tolerances and lopped corners, and `mesh_derive` returns the same as a structured `cadSurface` object with the angle histogram.

### Changed

- `order: 3` (`triangle10`/`line4`) is refused by name for CAD surface meshes: the extension's cell model and renderer carry linear and quadratic cells only.
- A `cadSurface` background mesh is recorded in recipes and export provenance by file name, never as the mesh itself. The File-menu options prompt is compile-checked only (no VS Code integration harness).

## [5.22.0] - 2026-10-26

### Added

- Host-side messages start to follow the display language: the monitor-saving prompts and notifications are translated (es, fr, de, pt-br); other host notifications remain English.
- Inspect can now save coordinate monitors (**At point**) and regional monitors (**Monitor region** on a SubModelPart) as well as entity monitors; the host asks for the field, the quantity and, for moments, the reference point. Not driven under VS Code.
- View ▾ ▸ **Curved quadratic cells**: quadratic edges, faces and the boundary of quadratic volume cells are drawn with their mid-side nodes (display only; stored cells and exports are unchanged). Off by default.
- Per-format audit of quadratic node ordering (`highOrderOrdering.test.ts`): six quadratic cell types round-trip through eight meshio++ formats with every mid node still on its VTK-ordered edge; the Abaqus writer rejects pyramid13.
- Runtime localisation helper (`t()`) wired to the VS Code display language, adopted by the Quality, Inspect and Field panels with a seed Spanish catalogue; every other webview panel now localises its static labels the same way, and the docs gain a Languages page. Spanish, French, German and Brazilian Portuguese translations of the menus, panels and command titles ship (long tooltips and host notifications stay in English). Not verified in a browser or by native speakers.

### Changed

- Large meshes: geometry-first delivery with on-demand field rows now covers the VTK preview, the empty preview and edit re-renders, not only the first load of an `.mdpa`. Timeline playback, scrubbing and recording still send whole frames.
- Very large meshes (those delivered geometry-first) start with the Level of detail surface switched on; turn it off from View ▸ Level of detail. Picking is off while it shows.
- The header-summary card for XDMF and Gmsh files lists the data arrays as checkboxes, and **Open with selected fields** loads the mesh reading only those arrays.

## [5.21.0] - 2026-10-23

### Added

- meshio++ is now `^17.13.0` (17.12.0 was never published). The binding diff is additive and fully adopted; live format keys are unchanged (lean 81 readers / 82 writers, full 83 / 82) and `transientAudit` passes unedited. `dist/meshio/` is 91 MB raw (lean wasm +0.97 MB, full +0.9 MB per variant) and the packaged `.vsix` grows from 53.21 MB to **54.11 MB**.

- **Octree volume mesh** (Advanced menu, `kratos.mesh.exportOctree`, `mesh_derive` kind `octreeMesh`): tetrahedra, hexahedra or castellated hexahedra inside a closed surface on a balanced octree, with the quality report in the summary, `inside`/`boundary` SubModelParts, boundary faces as Conditions and `SDF_DISTANCE`. The 17.8.0 adaptive `octree` is available as kind `octree`.

- **Mesh CAD faces** (`kratos.mesh.exportCadSurface`, `mesh_derive` kind `cadSurface`): `meshCadSurface` triangulates the B-rep of a `.cad.json` or STEP/IGES read into one conforming surface, one SubModelPart per face, failed faces reported with their status.

- **Generate mesh** (`kratos.mesh.generate`, `mesh_derive` kind `generate`): the thirteen procedural generators (rectangle, box, disk, uvSphere, icosaSphere, cylinder, referenceTriangle, ngon, annulus, lshape, plateWithHole, honeycomb, referenceCells), validated and size-checked before the kernel runs.

- **Segment surface patches** and **Refine patches** operations (`segment`, `refinePatches`; sidebar forms, command line, `mesh_transform`): meshio++'s patch segmentation (angle and primitive methods) and variational refinement as oracle ops over a `SEGMENT_PATCH` field, optionally with a `Patch_<k>` SubModelPart per patch.

- The `.step` export accepts the 17.13.0 `fitCad` freeform options (`freeformMode`, `freeformParameterization`, `extraordinaryVertex`, `localRefine`, …); the export report names the freeform mode, network patches, extraordinary vertices, G1 jump, faceted area share and demotion reasons.

### Changed

- `mesh_capabilities`: `octree`, `segment`, `refinePatches`, `octreeMesh`, `meshCadSurface` and the generators move from `operations.unavailable` to `available`; `fitPrimitives` is added to the unavailable list with its reason.

## [5.20.0] - 2026-10-23

### Added

- Large `.mdpa` loads send field metadata first and fetch each field's rows only when something reads them (`requestField`).

- Webview chrome localisation foundation: `localizeHtml` with per-string English fallback, a `qps-ploc` pseudo-locale and the VS Code display language passed to the preview as `data-locale`. English output is unchanged.

- `mesh_info` and `mesh_convert` accept `fields`: read only the named point/cell data arrays of a meshio++ format (upstream's `arrays` selective read). Measured: the XDMF and Gmsh readers honour it; MED and Exodus return every array, and the result says so in its diagnostics.

- Staged field delivery for large `.mdpa` meshes: when a freshly opened mesh carries more than 2 million field rows, the preview now receives the geometry first and the fields one message each (`fieldsPending` / `modelField`), then rebuilds the scene once. Smaller meshes, edits and timeline frames are unchanged. Not yet verified inside VS Code.

### Fixed

- Virtual wind tunnel: the carve step failed ("Nothing to measure") or emptied the mesh since the remesh began keeping empty SubModelParts, because the lattice's empty `Fluid` part blocked renaming the fluid domain; the empty placeholders are now dropped before the rename, and a failed rename is an error instead of silent.

## [5.19.0] - 2026-10-23

### Added

- `kratos.preview.frameCacheMb` (default 256, `0` = off): a bounded cache of parsed timeline frames, with read-ahead of the next step, so stepping through a series no longer re-reads every file.

- `npm run bench:large-mesh`: a Node-level benchmark of parse, wire conversion, payload size, level-of-detail and memory on a synthetic million-cell block.

### Changed

- **Dependency refresh (`@kitware/vtk.js` 37.4.3 → 37.4.4).** A patch release of the renderer dependency; no source change accompanied it, and the webview bundles the new version.

### Fixed

- **Remeshing keeps the whole SubModelPart tree.** The rebuild used to drop every part that no longer owned an entity and had no surviving child, so a remesh silently removed empty contact or interface groups and pure containers — renaming paths that a solver's `ProjectParameters` refers to. Every declared part is now kept, empty or not, and the parts report still lists a part with no cells; a test covers a nested tree with empty parts.

## [5.18.0] - 2026-10-22

### Added

- **Part measures.** The Information section reports the model's volume (area in 2D), and each SubModelPart's ⓘ menu reports its length, area or volume. Measures come from the pure `partMeasures.ts` (quadratic cells use their corner nodes), are cached in the `.kratosview.json` sidecar with a structural fingerprint and only when the computation was expensive, and are exposed headlessly as `mesh_info`'s `measure`. A Conditions part reports the area of its faces.

- **Transforming one SubModelPart.** Scale, Translate and Rotate accept an optional `part` (SubModelPart path) in the sidebar, the command line and MCP, and move only that part's nodes — its listed nodes plus the nodes of its elements, conditions and geometries, including child parts. Cells shared with the rest of the mesh stretch, and the outcome message says so; an unknown or node-less part is a no-op with the reason.

- **Formula selection seeds.** The Selection panel's seed builder, `mesh_select` and `createSubModelPartFromSelection` accept `{"kind":"formula","expr":"z <= 0.0"}`, a boolean expression over `x`, `y`, `z`, nodal fields and globals with `< <= > >= == != && || !`. A cell qualifies when all its nodes do (default), any node does, or its centroid does; NaN compares false. A formula seed chains into a SubModelPart like any other seed.

- **Pick nodes directly into a selection.** The Selection panel's **Pick nodes** toggle makes Ctrl+click collect node ids, and **Add & create SubModelPart** carries them into the new part alongside the picked cells. `createSubModelPartFromSelection` gains `nodes`, and `addSubModelPartEntities` gains `closure` to add the nodes of the selected cells.

- **GPU box and lasso selection, plus X-ray.** On the vtk.js renderer, Box and Lasso read the GPU's id buffer through `HardwareSelector`, so they pick exactly the visible cells inside the region — down to a one-pixel cell and never one hidden behind another — instead of the capped picker grid; pixels from every pane and prop are decoded by the Node-tested `hardwareSelection.ts`, with non-pickable overlays hidden during the capture. The new **X-ray** toggle instead projects each entity's centroid, hidden entities included, ignoring Clip and capped at two million entities. The VTK-wasm renderer keeps the sampled-grid fallback.

- **Ray-cast spheres and beams.** Where the renderer exposes impostors (vtk.js), sphere and beam layers are drawn with `vtkSphereMapper`/`vtkStickMapper` — one point per glyph, clipped by the glyph centre — and the panels hide the tessellation control; the beams fall back to tessellated cylinders while any pane has Clip on. VTK-wasm keeps the tessellated glyph path.

- **Volume view for dense regular lattices.** **Advanced ▸ Volume view…** recognises a dense regular hexahedron lattice with a nodal scalar from its coordinates alone and shows it as a ray-marched volume with an editable opacity curve, three orthogonal slices or up to four marching-cubes iso surfaces, coloured from the usual colormap. It is display only (the surface layers are suppressed), and any scene rebuild returns to Surface. Vtk.js only.

- **Clip plane handle, angle measure and extendable probe polyline.** With Clip on, the vtk.js renderer shows a draggable `ImplicitPlaneWidget` that stays in step with the slider and numeric normal and snaps to an axis within 2°; a plane parallel to the view direction still needs the slider. Measure gains an **Angle** mode (three nodes, angle at the middle one and path length), and further clicks extend a probe line into a polyline. All are node-snapped.

- **Smooth shading, scalar relief and light modes.** The Lighting panel adds smooth shading (averaged point normals; no feature angle, so off by default) and a nodal scalar in the "Deform by" selector that lifts the mesh along Z as a relief. **Light** chooses a camera-following headlight, a scene light fixed in model space, or a point light with azimuth/elevation, re-placed after a layout or scene change. Vtk.js only.

- **Searchable colormap presets.** The colormap control gains 27 ParaView presets (diverging, sequential, rainbow) generated into `colormapPresets.ts` and appended to the original twelve, with search, category groups and a **Colour-blind safe only** filter. The legend, the in-scene scalar bar and the screenshot burn-in all read the same stops.

- **Depth-culled GPU-assisted node labels.** Node IDs are projected per pane in typed arrays, culled against a one-readPixels depth snapshot, decluttered on a grid and drawn from a pooled set of at most 3 000 DOM labels — so there is no node-count cap and every pane layout works. The depth probe runs only while Node IDs are on. Vtk.js only.

- **A fitted STEP now says how far it lies from the mesh you exported.** Every `.step` export measures the fitted B-rep against the skin it was fitted from and reports it — `skin deviation` is the largest distance between a face and the skin, with its RMS beside it, which is the tessellation's own chordal error rather than the fit's tolerance (reported separately, as before). The fit also states whether the solid came out **closed** (every edge of a shell borders two faces), so an open shell shows up in the export's message instead of in the CAD reader later. For a unit box the message reads `STEP: fitted CAD B-rep via fitCad — 6 planes (closed solid; skin deviation 1.24e-16 (RMS 5.12e-17)); …`; a cylinder tessellated with 32 facets lands 4.81e-3 from its skin. The measurement is on by default (`fitCad: {faceDeviation: false}` switches it off) and costs about 15 % on an 81,920-triangle skin. The same numbers reach the export report and the MCP `mesh_convert` / `case_optimization_cad` replies.

- **KaHIP partitioning.** `partition`, **Advanced ▸ Export partitions…** and `mesh_split` (`by: "partition"`) accept `method: "kahip"`, which minimizes the edge cut between parts. KaHIP is linked into the full meshio++ artifact (17.9.0+), which is loaded only for that call; the default stays the space-filling curve, so recipes recorded before keep their labels. `auto` now means KaHIP when the full artifact is installed (upstream's own `auto` is KaHIP there, although its typings say otherwise) and the curve otherwise. Measured on a 40×40 triangle grid: 40–47% fewer cut edges than the curve at 3 and 7 parts, equal at 4 parts of a square, imbalance up to ~2.4% against the curve's exact balance. The sidebar Partition form has a method selector, the Export partitions… prompt offers the choice where the full artifact is installed, the outcome message and the manifest name the method that ran, and `mesh_capabilities.partitioning` reports `backends` (which artifact serves each method) and `build.kahip`. Decomposed-OpenFOAM in-place save stays on the seed-0 curve on purpose.

### Changed

- **Five completed roadmap items are closed** (case preflight and isolated run workspaces, in-place save for directory-based cases, verifying the fluid problemtypes and the virtual wind tunnel against a Kratos run, the fluid follow-ups, and the unused vtk.js capabilities). Each was removed from `doc/roadmap.md` without renumbering, so the numbering now runs 0–2, 7, 10–12, 15–19 with gaps at 3–6, 8, 9, 13, 14, 20–22. Their delivery is recorded in `CHANGELOG.md` and their implementation details in `CLAUDE.md`; the citation sweep gives each former item a delivery date, because the numbers 6, 13, 20, 21 and 22 were already used by earlier, differently numbered items. Documentation only.

- **The shipped meshio++ runtime's licence statement is corrected.** meshio++ 17.11.0 compiles **Eigen (MPL-2.0)** into the lean WebAssembly artifact for the MED transpose, so the lean pair is no longer plain MIT: it is MIT AND MPL-2.0 (file-level copyleft, Eigen's own source stays available), and the full pair — OpenCASCADE, zstd, lz4, bzip2, KaHIP — keeps MIT AND (LGPL-2.1-only WITH OCCT-exception-1.0). The README said "licensed MIT" for both, which has been wrong for the full pair since 17.2.0; the component list, versions and licences are in `dist/meshio/THIRD_PARTY_NOTICES.md`, shipped with the extension.

- **Derived meshes and partition export no longer block the host.** Export slice / isosurface / region / simplified surface / grid, Export partitions… (curve or KaHIP) and the MCP `mesh_derive` / `mesh_split` tools run their synchronous meshio++ call in a worker thread (`dist/derivedWorker.js`), so a large input leaves the UI responsive and Cancel (or a cancelled MCP request) terminates the work and releases its WASM heap. Streamline traces keep their in-process per-seed progress. Results are unchanged. Measured on a 64,000-cell block: max host stall for a slice 462 ms to 10 ms, for a KaHIP partition 1,056 ms to 9 ms.

- **Dependency refresh (meshio++ 17.10.0 → 17.11.0).** The declared range is now `^17.11.0`; the binding diff is additive (upstream's ABI moves to 32, which does not affect a prebuilt-WASM consumer). Live format-key diff on both published artifact pairs: no reader or writer key added, removed or flipped (lean 81 readers/82 writers, full 83/82), and `transientAudit.test.ts` passes unedited. The release adds the `refinePatches` operation, six planar-domain generators and fifteen new `fitCad` options; `faceDeviation` is adopted (above), while `refinePatches`, the new generators and the remaining fit options are recorded as unrouted in `mesh_capabilities` with their reasons — `refineSegmentation` was measured to be a no-op on every shape tried (0 iterations, 0 splits, 0 merges) at about 30 % more time, so the export does not ask for it. `dist/meshio/` grows about 4.8 MB raw (lean +0.30 MB, full +2.12 MB per variant), and the packaged `.vsix` grows from 51.87 MB to **53.21 MB**.

### Fixed

- **The selection seed builder is shown before a set exists, and part measures no longer wait for a sidecar reply.** The builder used to be hidden until a selection set had been created, so a formula or field seed could not be written into an empty panel; it is now shown from the start. Measures also ran only after the view sidecar's cache reply, so a host or harness without a sidecar never showed them — the cache is now an optimisation, and the computation proceeds after a short grace period.

## [5.17.0] - 2026-10-20

### Added

- **Compare runs in the editor.** **Compare With Another Run…** on a finished, failed or cancelled run's context menu in Kratos Runs compares it with a second terminal isolated run picked from the tracked runs and opens the report as a Markdown document — verdict, identity table (source mesh, problemtype, settings, CAD source), every differing setting, and changed, one-sided and unverified outputs with the list bound named when hit. Same `compareRuns` core as MCP `case_compare` (facts only, never a judgement; incomparable pairs render their problems), UI-only otherwise.
- **In-place save for multi-region and decomposed OpenFOAM cases.** Topology edits rewrite each changed multi-region `constant/<region>/polyMesh` from its wrapper part (unchanged regions byte-identical) and re-partition decomposed cases natively over the same processor count (new addressing, `procBoundary` patches, zones and fields regenerated per processor); field edits apply per region and per processor (surgical `internalField` in geometry, wholesale from the model's values in topology, history elsewhere refused by name). Zone files (`cellZones`/`faceZones`/`pointZones`) are rewritten from genuine zone parts instead of blocking the save, and no new bogus zone is added. Same ownership rules through Save, `mesh_transform` without `outputPath` and `mesh_convert` onto the source.

### Changed

- **VTK-wasm runtime re-pinned 9.7.20261004 → 9.7.20261018** (upstream dist `6d15b9bf`; issue #170, supersedes the reported 9.7.20261011 build). Glue needles byte-identical, the 230-entry API audit resolves with zero problems, the patched glue boots under the strict CSP with zero violations and the Phase 0 browser gates pass. Licence notices re-collected (VTK nightly stamp 2026-10-18; one new permissive third-party notice: nanoflann, BSD-2-Clause). The 34-scene VTK-wasm parity catalog runs with zero errors/warnings/CSP violations and single-run perf stays within budgets. Packaged `.vsix` grows ~21 KB compressed (wasm 86,560,061 → 86,681,271 bytes unpacked), well inside the +15 MB Phase 5 budget.

- **Dependency refresh (meshio++ 17.7.0 → 17.8.0).** The declared range is now `^17.8.0`; the binding diff is additive only (the `octree` kernel operation with `OctreeBalance`/`OctreeTransition`/`PlanarPlane` types, ABI staying 30), so nothing is adopted. Live format-key diff on both variants: no reader/writer key added, removed or flipped (still 81/82 lean, 83/82 full), `transientAudit.test.ts` passes unedited, and `mesh_capabilities` reports `17.8.0` with `octree` recorded under `operations.unavailable` (no fidelity-checked adapter, field transfer or Kratos-semantics review yet). Packaged `.vsix` grows ~1.7 MB compressed (50.2 → 51.87 MB), inside the +15 MB Phase 5 budget.

### Fixed

- **The wall y+ monitor writes a real value.** Kratos computes `Y_PLUS` per wall face and stores it on the wall's conditions, but the generated case asked the volume output for it as nodal data — so every file carried a column of zeros. A case that assigns the monitor now gets a second, condition-typed VTK output on the wall's own part (a file beside the volume output, holding the wall's faces), and turns `compute_reactions` on, without which the y+ process reads an unwritten `REACTION` and the run dies in the first step. Verified on the wizard's body-fitted sphere through the existing Run path: the three RANS models read back `Y_PLUS` mean ~81 with 54–55% of faces in the 30–300 log band. The same change mirrors into the Python problemtype ports (`fluid.py`, `coupled.py`), which stay byte-identical on the parity cases.
- **The wind-tunnel cost estimate is refitted on measured worker runs.** The old constants were fitted on two pre-snap runs in a single process and the wall-law integral said nothing about refinement regions, so the plan under-estimated tetrahedra 2.5–4.8x and time by an order of magnitude. The estimate now adds each region's volume at its own size and runs the sum through the fitted power law (`measured = 248.4669 * ideal^0.629`, time and memory laws likewise), landing within a factor of two of every measured run; the ten measured runs are committed as `src/test/fixtures/windTunnel/estimate-refit-2026-10-20.json` with a Node test pinning the fit. The eleventh grid case crashed its worker on memory and is recorded as an error in the fixture. Roadmap item 21 is delivered.

- **A chart can no longer cover another panel's controls.** The Selection card and the two wide strips (the Probe chart and the Plot-over-time chart) shared the viewport's bottom-left corner but were positioned independently, so a chart painted over the card's lower half and swallowed its clicks: measured in the browser before the fix, the Probe strip covered Selection's **Delete entities** and **Clear** buttons, the whole seed builder and its **Add set** button, and the two strips overlapped each other the same way. The bottom-left cluster now has one layout authority (`src/parser/panelLayout.ts`, pure and Node-tested; `webview/panelDock.ts` applies it): the card keeps the left edge, the strips sit beside it, they move below it when the viewport is too narrow for both, the panels in a column stack upwards, and a panel that does not fit is shortened and scrolls instead of covering the canvas. The dock only **moves** the panels, so a form keeps what the user typed into it. Two supporting fixes: the card's action row now wraps (its five buttons were wider than the 300px card, and the last two hung over the edge where the strip beside them could paint over them), and the Probe strip's stale inline `bottom` no longer overrides the layout. Checked by `src/test/panelLayout.test.ts` and the Chromium regression `scripts/screenshots/check-panel-dock.mjs` (1680x1000, 1280x700, 1000x650).

- **Skin extraction dedups boundary Conditions against volume faces.** A volume mesh that also carries its boundary as surface cells (every CAD MDPA export: boundary Conditions over the same triangles as the tets' outer faces) came out of `extractSkinModel` — and of the STL/OBJ/PLY/STEP writers through `surfaceTriangles` — with every triangle twice, opposite winding: a non-manifold, zero-volume soup the distance oracles and the wind-tunnel carve cannot use. Volume faces coinciding with a pre-existing surface cell are now skipped (volume-only callers keep the old behaviour), with a regression test; the export fidelity table regenerated accordingly (STEP hex/simplicial references now measure instead of reporting unmeasurable).

## [5.16.0] - 2026-10-19

### Added

- **Isolated run workspaces (opt-in).** `kratos.run.isolate` gives every run a directory of its own, `<case folder>/<runs folder>/<stem>-<run id>/` (`kratos.run.runsFolder`, default `runs`): the mesh and case state are copied in, the case files are generated there and the solver writes `vtk_output/` there, so concurrent runs — including two cases sharing a source folder — never share inputs or outputs. Each workspace keeps `kkss-preparation-v1.json` (problemtype, source and solver mesh revisions, settings revision, effective parameters, run identity) and a `.kkss-execution.json` receipt written by the same writer MCP `case_run` uses. The latest-run sidecar gains `runDirectory` / `sourceMesh` / `requestId` / `ownerId` additively, so a reloaded window resolves results, logs, convergence, monitors and exports through the owning run rather than by matching a filename; legacy sidecars and receipts still parse and are never upgraded by hashing today's bytes. MCP `case_run` accepts `isolate: true` and plans the same layout from its request identity (a retry with the same `requestId` is idempotent).
- **MCP `case_compare`.** Compares two saved isolated runs by the evidence each owns — its execution receipt and its preparation manifest — reporting both identities, whether they share the source-mesh revision, problemtype, settings and CAD export revision, every differing setting as a dotted path with both values, artifacts only one side has, outputs whose frozen revision differs, and paired artifacts whose bytes neither side pinned a revision for (`unverified`, never reported as unchanged). Refuses (`comparable: false` with `problems`) for a live, missing or non-isolated run, and never matches files by name.
- **CAD handoff consumption.** When CAD-Preview exported the mesh, preflight (sidebar card and `case_validate`) reads `<mesh>.handoff.json` and adds `handoff-part-unresolved` (a CAD Part the case assigns to that resolved to nothing), `handoff-coverage` (boundary surfaces in no Part group), `handoff-overlap` (an entity in two groups), `handoff-units` (a non-unit export scale factor) and `handoff-stale` (the mesh no longer matches the export after a remesh, by node/element counts or recorded SHA-256); a file that is not a v1 handoff is one `handoff-unreadable` warning. The manifest is never rewritten, and generating a case from such a mesh records the export's identity (`handoff: {source, sourceRevision, replay}` — names and hashes only) in `kkss-preparation-v1.json`.

### Changed

- **Dependency refresh (meshio++ 17.3.0 → 17.7.0).** `@meshioplusplus/wasm` `^17.3.0` → `^17.7.0`, `@kitware/vtk.js` → `^37.4.3`, `ejs` → `^7.0.2`, `mediabunny` → `1.61.6` (`typescript` stays on 5.x; 7.0 is a new major, evaluated separately). No binding changes upstream (`index.d.ts` byte-identical) and no new reader/writer keys — still 81/82 lean, 83/82 full — so nothing re-routes: the 17.4.0–17.6.0 delta is deeper result-writer fidelity flowing through the same keys (OP2 element cards, coordinate systems, complex tables and full result layouts; `nastran_h5` MSC columns; `ansys_rst` cyclic sectors and element rotations; `binout` metadata/links/split layouts; `abaqus_fil` byte order; `t19`/`xplt` remeshed series and per-node surface variables). New tests pin the single-mesh path with fields attached (`.xplt`/`.t19` carry a Nodal scalar back; `.op2`/`.rst` keep the geometry while the kernel reports the unplaced array by name); the export-fidelity table re-measures identical. `mesh_capabilities` reports `17.7.0`.

### Fixed

- **Parsers settle only after the file handle closes.** The `.mdpa`, legacy `.vtk` and meshio++ staging readers resolved on the last line or `end`, before `autoClose` released the descriptor — on Windows the source file or directory could then not be removed (delete-pending entry, `rmdir` ENOTEMPTY). A parse promise now means the file is released.

## [5.15.0] - 2026-10-18

### Added

- **Materials tables: plot, drag-to-edit and preview.** A table-valued law variable (the temperature-dependent viscosity) now shows a plot beneath its grid: drag a point to edit the table (the input column stays increasing), arrow keys nudge a focused point and Delete removes it, a double-click adds one, and the grid and the plot stay one table. **Preview tables** on the Materials form, and the new **Kratos MDPA: Preview Material Tables** command (palette, Explorer and editor context menu on `*material*.json`), open the tables of the case on screen or of any Kratos materials JSON in the Scientific plots workspace, grouped by their input/output variable pair. Malformed tables or rows are skipped with a note. UI-only; no MCP change. Chromium check `scripts/screenshots/check-material-table-plot.mjs`.
- **Virtual wind tunnel: Sobolev wall snap** (body-fitted, on by default): after the carve, the wall is projected onto the surface and the Body displacement smoothed with the far-field and tunnel faces pinned — a size-preserving quality pass, an exact attempt, smoothed sub-steps coarse-to-fine, and a raw polish of the residual, keeping the largest move that inverts no cell and falling back to the carve with a reported gap. The report carries the carve fit before and the fit after (sharp box: 1.67% down to 0.29% of the body length). Wizard checkbox, `snap` in `wind_tunnel_plan`/`wind_tunnel_generate`.
- **Fluid: integration-point statistics monitor and temperature-dependent viscosity.** *Integration-point statistics* samples an average, variance or third-order moment at the integration points with the exact keys Kratos validates, merging entries on one part into a single process and refusing an incomplete set (a higher moment without its average) at Generate. The 2D/3D temperature-dependent Newtonian laws read the viscosity from a `TEMPERATURE`–`DYNAMIC_VISCOSITY` materials table (written from `T,mu; …` text, never as a variable), with an *Initial temperature* condition for the frozen field. No CFL monitor: Kratos only implements `Execute()`, which the analysis stage never calls.
- **Materials table editor.** Law variables that hold a materials table (the temperature-dependent viscosity laws' `T,mu; …` text today) edit as a grid — one row per pair, add/remove rows, malformed rows flagged in place — with the same validation in Generate, preflight and `case_material_assign`. Table text never lands in `Variables`.
- **Virtual wind tunnel: several bodies.** Extra bodies with their own file, unit, rotation, tunnel-frame position and name share one tunnel: the distance comes from the union of the surfaces (touching or overlapping bodies are refused with the pair and the gap), the carved wall splits into one `Body_1…n` part per body plus a `Bodies` parent, the first body gives the reference length, area and moment point, and every body gets its own force, coefficient, pressure-coefficient and y+ monitors (a RANS case puts its single wall-function wall on `Bodies`). Wizard list with per-body rows, `bodies` array in the MCP tools.
- **Virtual wind tunnel: refinement regions**: a list of `box`, `cone`/`frustum` and `ellipsoid` regions with a growth law replacing the single wake box (unset keeps the wake byte-identical). Wizard textarea (one region per line), `regions` array in the MCP tools, refused by name with the line or index.
- **Fluid verification harness** (`scripts/verify-fluid/run.mjs`): one small case per fluid family through the existing `caseRun` path — monolithic, fractional-step, Stokes and weakly compressible Fluid, embedded, two fluids, the three RANS models on a channel, and the wind-tunnel sphere on the wizard's mesh — reporting pass/fail/skip per family and skipping cleanly with the missing application names when the Kratos installation lacks them. No new MCP tool; `case_run`/`case_status` serve both sides.
- **Turbulent Flow (RANS)** problemtype over the RANSApplication's `CoupledRANS` solver: k-epsilon, k-omega and k-omega SST over the monolithic or fractional-step flow solver, steady or transient, the logarithmic wall function on one wall part with its roughness material, free-stream turbulence (intensity and length scale) turned into the initial `k`, dissipation and eddy viscosity and into every inlet's turbulence processes, the exact nodal periodic process, and the Fluid monitors and gravity. A test pins each combination to the key set the RANS formulations validate.
- **Two Fluids** problemtype over the two-fluids solver: the level-set interface read from the nodal `DISTANCE` field, convection and re-initialization settings, surface tension, mass source and momentum correction, the two-fluids inlet, the mass-conservation check, and the two fluid materials in the order the solver reads them (refused otherwise).
- **Virtual wind tunnel: turbulence model** (none, k-epsilon, k-omega, k-omega SST) with the free-stream intensity and length scale in the wizard and in `wind_tunnel_plan`/`wind_tunnel_generate`; a model prepares the RANS case on the body-fitted mesh.
- **Virtual wind tunnel wizard** (Advanced ▸ Virtual wind tunnel…, `kratos.mdpa.windTunnel`, the `windTunnel` command-line command): body, tunnel, flow, mesh and generate steps over one form, a live plan card (Reynolds number, first height for the target y+, estimated tetrahedra, memory and time, warnings and errors, refused above a limit), a build with progress and Cancel, and the prepared case — Fluid for a body-fitted tunnel (wall law with the first node row, moving ground, forces, aerodynamic and pressure coefficients, y+), Embedded Fluid for an embedded one. MCP tools `wind_tunnel_plan` and `wind_tunnel_generate` share the planner and builder; `mesh_capabilities` reports `windTunnel`.
- **Fluid Dynamics**: the weakly compressible, axisymmetric and P2-P1 monolithic elements, the Stokes strategy, FIC beta, time-integrated QSVMS, Bossak alpha, non-Newtonian fluids (the legacy VMS power-law parameters and the Bingham and Herschel-Bulkley material laws), fractional-step time order and slip conditions, periodic boundaries (the core periodic-condition process with master, translation and refusals for a half-set pair), and body monitors — forces and moments, aerodynamic coefficients, pressure coefficient and wall y+ — that stay out of the skin lists and add their output variables. The Python example ports and the FSI and CoSimulation fluid sides carry the same changes; a test pins each formulation to the key set Kratos validates.
- **Embedded Fluid**: the continuous, weakly compressible, Ausas and discontinuous weakly compressible embedded elements, with the speed-of-sound property only for the elements that read it.

- **Wall-layer remeshing**: `remesh` gains a `wall` mode that builds a boundary-layer metric from a scalar nodal distance field. The size across the wall (along the distance gradient, computed inline) starts at `firstHeight` and grows like a geometric stack, the size along the wall starts at `tangentialSize` and is limited to `maxAspect` times the across size, so MMG produces stretched tetrahedra near a wall (not prisms). Available in the Remesh sidebar form, `mesh_transform`, the command line and recipes.
- **Virtual wind tunnel planner and runner**: `planWindTunnel` turns an STL and a few parameters (unit, orientation, tunnel multiples, ground mode, half model, flow, sizes, y+) into an explicit plan — the placed body, the tunnel and its blockage, the flat-plate boundary layer, the sizing law with a wake refinement box, an estimate of the tetrahedra, memory and time (refused above a limit), and the ordered operations — and `runWindTunnel` executes it with progress and cancellation: graded background lattice, distance-driven refinement passes, level-set carve of the body, naming of the fluid/body/inlet/outlet/floor/ceiling/side parts, removal of the body interior, a stretched wall layer, hard mesh checks and a measured wall fit. An `embedded` mode skips the carve and writes the signed `DISTANCE`. Sharp-edged bodies are followed to about 1% of their length (reported, not hidden).
- **Virtual wind tunnel building blocks**: a graded, conforming tetrahedral tunnel box with named faces, body metrics read from an STL (size, area, volume, frontal area by rasterised shadow, closed or not), tunnel extents from multiples of the body with a blockage warning, flat-plate first-height and y+ estimates, and a calibrated cell-count estimate.

- **Material-law metadata**: a `materialLaw` may name the Kratos `application` its law (or factory) comes from — the generated driver requires it whenever a material uses the law, which the document scan cannot see — a `group` heading for the Materials form, `parameters` written into the `constitutive_law` block (the ConstitutiveLawsApplication factories' `law_type`/`yield_surface`/`plastic_potential`), and `when` rules over the case values that hide the law from the picker and make Generate refuse a material left on it. The Python authoring API mirrors the options.
- **Formulation-aware mesh naming**: a `meshNaming` kind may now be a `{ field, names }` table, giving each value of an enum field (element formulations) its own block names — a template (`"SpringDamperElement{dim}D"`), one exact name (`"CableElement3D2N"`) or a `{dim: {nodes: name}}` table of exact names. A value without an entry keeps the base meaning, and a shape a table omits is refused by preflight (renaming it would invent a Kratos type) instead of generated. The Python authoring API mirrors the form.
- **Structural elements and material laws**: the Structural problemtype (and the structural side of FSI and CoSimulation) now covers the full `StructuralMechanicsApplication` element set — solids (small/total/updated Lagrangian, mixed, OSS, Q1P0, SPRISM solid-shell, axisymmetric), beams, trusses and cables, shells and membranes, and discrete point/line/surface-mass, spring and bushing elements — each with the exact block names Kratos registers, plus the matching material laws (2D/3D solid, axisymmetric, beam, truss and cable, shell, membrane, point mass, spring, bushing, line and surface mass) offered only for the formulations they are written for, and the `ANGULAR_ACCELERATION` nodal condition. The Python example ports mirror the declarations and stay byte-identical on the parity cases.
- **Load-condition emission**: a condition may declare `emit: { sibling, source, family }` so assigning it synthesizes the Kratos conditions the load needs from the part's own entities into a sibling SubModelPart that the process targets. The Structural problemtype uses it for **point loads** (one `PointLoadCondition` per node, `AxisymPointLoadCondition2D1N` for axisymmetric formulations), **point moments** (`PointMomentCondition3D1N`) and the new **moving load** (`MovingLoadCondition` per line entity via `SetMovingLoadProcess`, with load, velocity, motion direction, origin and motion type); a moving load with a zero load or motion direction is refused at generate time. The Python authoring API takes the same dict as `emit=`.
- **Nonlinear constitutive laws**: the Structural problemtype (and the structural side of FSI and CoSimulation) now offers GiD's curated `ConstitutiveLawsApplication` set — hyperelastic Neo-Hookean and Kirchhoff Saint-Venant, small/finite-strain isotropic and kinematic plasticity, J2 plasticity, isotropic and plastic damage, and generalized Maxwell/Kelvin viscous laws — grouped in the Materials picker, offered only for the solid and shell formulations they fit, with the factory rows writing their `law_type`/`yield_surface`/`plastic_potential` keys. Using one pulls `ConstitutiveLawsApplication` into the generated driver's requirements. The Python example ports mirror the 36 rows and stay byte-identical on the parity cases.
- **Extended structural analyses**: explicit dynamics (central-differences or multi-stage, no system solve), eigenvalue analysis with a choosable eigensolver plus optional modal decomposition and mass normalization, and harmonic response — modal superposition for the regular loads, or a direct complex solve (`pardiso_lu_complex`) over the assigned real (`Point load`) and imaginary (`Imaginary point load`, emitted as `ImaginaryPointLoadCondition` siblings) load parts. The eigensolver and the direct harmonic solve pull `LinearSolversApplication` into the driver's requirements; a direct harmonic case without a real load is refused at generate time.
- **Periodic boundaries are checked against the mesh.** Before a case is written, translating the master part by the declared direction and magnitude must land every slave node on a master node. A mismatched pair is refused at Generate, in preflight and through MCP, and a reversed direction is named as the likely fix, because both solvers take the translation from the master to the slave.
- **RANS time schemes are validated.** Monolithic takes steady or Bossak, fractional step takes steady or BDF2, and the other pairings are refused at Generate, since Kratos rejects them at start.
- **Preflight warns about RANS periodic condition ids.** RANS numbers the periodic conditions it creates after the skin conditions, from k+1 to k+m. A mesh that already uses those ids stops the run with "a condition with the same Id already exists", so preflight names the range and the ids in the way.

### Fixed

- **The webview bundle no longer imports Node-only code.** The wind-tunnel form reached the meshio++ loader through `plan.ts` (for `checkRegion`), so `npm run compile` failed on the browser bundle even though typecheck and the tests passed. The region type and check now live in a leaf module (`windTunnel/regions.ts`), and CI compiles the bundles on Linux so this cannot go unnoticed again.
- **Windows CI**: the wind-tunnel host test hardcoded a forward-slash folder; it now builds the expected path with `path.join`.
- **Periodic parts resolve in Kratos.** The Fluid periodic process takes relative part names and targets the fluid computing part, because Kratos prefixes the model part name itself and a full dotted name stopped the run at start. RANS keeps both periodic parts out of the skin lists.
- **Fluid solver fixes from the verification harness.** The monolithic default time scheme is **Bossak** (was BDF2): stock Kratos segfaults on BDF2 with a classic element (plain QSVMS/DVMS/VMS/FIC), whose BDF2 scheme reads BDF coefficients the solver only computes for time-integrated elements — the harness caught it, and Bossak is Kratos' own solver default. BDF2 stays offered (it applies to time-integrated elements). Adaptive time stepping no longer writes `time_step` (Kratos' step estimator rejects keys outside its defaults; it starts from the minimum). The generated driver resolves `rans_analysis` to the `RANSAnalysis` class (title-casing gives a name the module does not have).
- **Embedded Fluid** wrote `solver_type: "Monolithic"`, which builds the monolithic solver and rejects an embedded element; it now writes `"Embedded"`, as GiD's strategy does. Its drag option wrote `compute_embedded_drag_process`, a module Kratos no longer ships, with keys the replacement does not read; it now writes `compute_embedded_flow_forces_and_moments_process` with `write_forces_output_file` and `print_to_screen`.

## [5.14.0] - 2026-10-16

### Added

- **meshio++ 17.3.0** (`^17.2.0` → `^17.3.0`; `index.d.ts` byte-identical, no binding changes): lean readers 80 → 81 (`neuroglancer`, native in the shared registry — deliberately unrouted: a precomputed segment directory, not a file) and writers 75 → 82 on both artifacts (`ansys_rst`, `lsdyna_d3plot`, `marc_t19`, `nastran_h5`, `neuroglancer`, `radioss_anim`, `xplt`). New export targets in the Solvers group: `.t19` (Marc post), `.xplt` (FEBio plot) and `.rst` (MAPDL results); Medit binary `.meshb` reads and writes (upstream dispatches on the suffix). `lsdyna_d3plot`/`radioss_anim` stay key-only (name-matched file families) and `nastran_h5` stays out of `.h5` (ambiguous against the XDMF companion and MOAB), all reachable via explicit `outputFormat`. The fidelity table is re-measured (`scripts/gen-export-fidelity.js`): new rows for the three routed writers, and OpenFOAM now retains Nodal fields (17.3 writes them to time directory 0).

### Added

- **CAD glyph for the mesh → CAD targets** (`icons/tikz-ui/cad.tex` → `svg-ui/cad.svg` → `toolbarIcons.ts`): a faceted two-triangle patch refined into a shaded fitted cylinder, in the set's own coarse → arrow → result language. It heads the File ▸ Export ▸ CAD group (the only export group with a glyph; per-format rows stay text-only) and is wired for the optimization CAD export's buttons.
- **Optimized geometry as CAD** (Structural Optimization): the Kratos Runs command **Export Optimized Geometry as CAD…**, the Optimization progress panel's **Export CAD** button and the MCP tool `case_optimization_cad` write the run's final design-field frame through the `.step` pipeline — same fit ask, same `<stem>.cad.json` B-rep companion, same faceted fallback and refusals as File ▸ Export ▸ CAD. **Shape** writes the frame mesh (vertex morphing moved the nodes); **topology** contours a density field at a threshold first (an Elemental field is averaged to the nodes, the threshold is always reported because it defines the solid, and a threshold the field never crosses is a refusal). `excludeNewest` drops a possibly half-written newest frame, matching Open Design Fields.

### Fixed

- **OpenFOAM export writes one time-zero file per field**: meshio++ 17.3.0 writes every field into the time directory itself, so an export carried its own copy beside the writer's. A field covering every cell appeared twice (the writer's with the recorded dimensions, meshio++'s with zeros), a partial field was zero-filled although the export refuses it, and a Conditional field came out as one zero-valued cell. The writer's copy of a cell-centred field is now the only one; a point-centred (Nodal) copy is kept as meshio++ writes it.

## [5.13.0] - 2026-10-16

### Added

- **The FULL meshio++ artifact ships beside the lean one** (meshio++ 17.2.0's second build: OpenCASCADE, zstd, lz4, bzip2; MIT AND (LGPL-2.1-only WITH OCCT-exception-1.0) — the package's own `THIRD_PARTY_NOTICES.md` ships with it). `dist/meshio/` grows ~27 → ~80 MB raw and the packaged `.vsix` from ~31.5 to **50.2 MB** (+~19 MB compressed). `mesh_capabilities` reports both live builds: the lean one's flavour and optional libraries, plus the full artifact's own backend, flags and reader/writer lists (82/75 vs the lean 80/75). The full build is loaded lazily, only where the lean build cannot serve.
- **STEP and IGES reads** (`.step`/`.stp`/`.igs`/`.iges`): the OpenCASCADE-backed CAD readers exist only in the full artifact, so those extensions dispatch straight to it and return the solid's own triangulation. They are deliberately the first static extensions — a directory of CAD parts is not a `<prefix>_<rank>_<step>` series — and an explicit `inputFormat` naming `step`/`iges` routes there too.
- **`.step` export auto-fits** (Skin to CAD): a closed, consistently wound all-triangle skin is fitted with `fitCad` into a real B-rep — analytic faces where a primitive fits (plane/sphere/cylinder/cone/torus, fillets, threads), freeform patches where none does, faceted patches as the last demotion — and the solid's B-rep also rides beside the file as a `<stem>.cad.json` companion. A quad skin, an open surface, a failed fit or a missing full artifact falls back to the faceted STEP writer (which refuses `{info}`: it writes faceted solids), and the export's diagnostic names which ran and what it fitted. Volume models export their boundary skin and say so. The Export menu asks once (kernel defaults / analytic-only / skip fitting); MCP `mesh_convert` takes `fitCad`, and `outputFormat: "step"` is now a valid writer key.
- **glTF/GLB reads** (`.glb`/`.gltf`, meshio++ 17.0.0's reader, lean build): static scenes with no timeline. The JSON spelling stages the external files its `buffers[].uri` names beside it (meshio++'s own writer emits `<stem>.bin`); a self-contained (data-URI) scene reads alone. The writer stays reachable through an explicit `outputFormat` but no extension routes to it.
- **IGA refine/sample** (`mesh_derive` kinds `igaRefine`/`igaSample`, lean build — no OpenCASCADE): a read of a `.cad.json`, a `.step`/`.igs` file or an MFEM NURBS `.mesh` keeps its NURBS patches on the model (`mesh_info` reports format and patch/face counts); `igaRefine` h/p-refines them (subdivisions per knot span/direction, degree elevation, B-rep edge/trim controls) and `igaSample` tessellates them into Lagrange cells. Any applied edit drops the channel — a moved mesh is no longer the patches' sampling, upstream's own "refuses a mesh moved or edited since" — and derived results never carry it: write `.cad.json`/`.mesh` and reopen to refine again. `igaEvaluate` stays unadopted (on request only).
- **Codec fallbacks through the full artifact**: a zstd/lz4-deflated VTK XML file or a bzip2 libMesh file fails on the lean build with its own flag-named refusal, and the read retries there, stating the fallback in a diagnostic. The extension-known `.xda.bz2`/`.xdr.bz2` path is unchanged (our own JS decoder inflates it before staging); the fallback only ever sees content-known bzip2. zlib-tagged VTK XML still parses natively first.

## [5.12.0] - 2026-10-16

### Changed

- **Plot budgets**: million-row table import peaks at about 10.6x the file (was 23x) and the plot worker no longer stalls the host while delivering a large result (about 2 s to 34 ms), by streaming the import and sending big arrays in acknowledged chunks (final and progressive results alike).
- **meshio++ 17.2.0** (roadmap Tier 0, `^16.42.0` → `^17.2.0`): the lean artifact is still the only one shipped (kernel tree unchanged at 27 MB). Live readers 81 → 80 (the OpenCASCADE-backed `step`/`iges` readers exist only in the full artifact; a `gltf` reader is new and unrouted), writers unchanged at 75; no timeline classification or export-fidelity row changed.

### Added

- **Convert solver results to other formats**: Problemtype **Output ▸ also export as** (saved as `output.exportFormats`), the Kratos Runs action **Convert Results to Other Formats…** and the MCP tool `case_export_results` convert a case's `vtk_output/` frames through meshio++. `.xdmf`/`.pvd` pack the series into one file, other formats write one file per step into `converted/`; a finished run converts automatically to the saved formats.
- **Roadmap item 9 closed** (scientific plotting): the item was removed from `doc/roadmap.md` and its unmet remainder (failing million-row memory and worker-stall budgets, packaged and Remote-SSH measurements, run-bound/table caches, legacy-run evidence import, native polyhedral faces) moved to new item 19. Documentation only.
- **Plot ownership resolution** (roadmap item 9): `plot_run_resolve` (MCP) / `resolvePlotRun` classify a result path as `verified` (only through an existing execution receipt that still verifies), `unverified` (legacy output or a latest-run sidecar: a present-state snapshot labelled as not ownership, never usable as a run binding) or `unresolved` (reused, stale, live or unreadable evidence).
- **Persistent plot cache stat shortcut**: lookups reuse the stored content revision when every file's size, mtime, ctime, inode and device and the directory listing are unchanged (files must be 2 s old when recorded; stores still rehash), about 30x faster than hashing on the benchmark. Run-bound and table sources stay uncached by design.
- **`npm run bench:plot`**: Node-level budget benchmark for million-row tables, history extraction and cancellation. First results show a million-row plot peaking near 1.5 GB and the worker blocking the host about 3 s during result delivery; both are recorded as open work.
- A test now pins that `flowBalance` and the region path agree to round-off on a linear field (they share the fan pieces and are both exact for degree 1).
- **Exterior-boundary conventions** (roadmap item 9): exterior region sources accept `interface: "region"` to include faces shared with an Element outside the region on the region's own side (the neighbour's side is never computed; the default still excludes them), and the outward-normal rule now excludes and reports a face whose owning Element is non-convex about it (corners on both sides of the face plane) instead of orienting it from the centroid.
- **Field display combined with Plots** (roadmap item 9): the Field panel gains **Plot distribution**, which opens the Plots pane on a histogram of the selected field and component (magnitude for a vector) over the mesh entities at the current frame; entities the field does not cover are excluded and reported, never counted as 0. The Plots quick panel gains **Show on mesh**, which colours the focused pane by the chosen Quantity and Component. Both are also reachable from the command line (`plotField`), and the new `fieldDistribution` preset is available headlessly through `plot_preset`.

## [5.11.0] - 2026-10-15

### Added

- **Tessellate curved cells** (meshio++ 16.42.0): a new undoable Mesh Modification operation (`tessellate`, sidebar form, command line, `mesh_transform`) that replaces every 6-node triangle, 8/9-node quad, 10-node tetrahedron and 27-node hexahedron with straight linear triangles/tetrahedra sampled through the cell's own shape functions, at 0–5 levels (a request above 5 million cells is refused before it runs). It is adopted in place: the first child keeps its parent's id and siblings take fresh ones, each child keeps the parent's property, SubModelParts (node lists gain the new mid-edge nodes, rebuilt here because upstream drops cell regions) and cell-field values, Nodal fields are interpolated, and blocks are renamed to Kratos types (`Element3D4N`, `SurfaceCondition3D3N`).
- **Kratos CAD JSON, `.fil` and `.op2` I/O** (meshio++ 16.42.0): `.cad.json` is read and written (quads as bilinear NURBS faces, lines as edges; a mesh with neither is refused with the reason before the write, and a plain `.json` stays reachable through `inputFormat`), and `.fil` (Abaqus results) and `.op2` (Nastran results) join the Solvers export menu. `lsdyna_binout` also gained a writer, but it is found by file name rather than extension, so it stays unrouted.

- **Exterior-boundary geometry conventions disclosed** (roadmap item 9): an exterior region (`boundary: "exterior"`) now reports higher-order Elements (corner skeleton for faces and Nodal values), Elements of unsupported type or with unresolved nodes (counted, and the result is flagged partial instead of treating them as absent neighbours) and faces shared by three or more Elements (non-manifold, excluded). `mesh_flow_balance` separates `nonManifold` facets from `internal` ones (new `non_manifold` CSV column). Known-value fixtures in `plotFem.test.ts` and `flowBalance.test.ts`.

- **Tensor-invariant plot preset** (roadmap item 9): `plot_preset` gains `tensorInvariants` (and a Presets-selector entry in the Plots pane): trace, hydrostatic, von Mises, J2, deviatoric norm, principal max/mid/min and maximum shear of a tensor field, over time, for a SubModelPart. The component layout is **required and never inferred** — `"full3x3"`, `"full2x2"` or explicit `{xx, yy, zz?, xy, yz?, xz?}` indices for a Voigt-style order — with optional engineering-shear halving; missing zz/yz/xz are taken as zero and disclosed, a non-finite row is a gap (never 0), and a layout/width mismatch is refused by name. Regional `mean`/`min`/`max` sources take the same `tensor` spec. Frame invariance, uniaxial, pure-shear and hydrostatic known values are tested (`plotTensor.test.ts`).

- **Manifest string catalogue** (roadmap item 15, first step): every user-facing string in `package.json` (command titles and categories, setting descriptions, view names, welcome text, editor names) now lives in `package.nls.json` and is referenced as `%key%`, VS Code's own localisation mechanism, so a translation is a `package.nls.<locale>.json` file with English as the per-key fallback. English text is unchanged. `manifestNls.test.ts` fails on an undefined or unused key or a new literal string.
- **Command-line file paths** (roadmap item 1): `open <file>`, `export <format> to=<file>`, `exportPart <format> <part> to=<file>` and `saveProblem to=<file>` (also `saveAs`, `exportSkin` and `loadProblem <zip> into=<folder>`) skip the host dialog, so file steps can sit inside a `;` sequence. Relative paths resolve against the mesh's folder, a missing extension is appended and a wrong one refused, and an existing file is never replaced unless `overwrite=true`. Without a path the dialogs are unchanged.
- **Problemtype collections and the Structural Optimization problemtype**: collections are repeatable lists of named entries (an optimization's responses, controls and constraints) that other fields refer to by name, with new `ref`, `smp`/`smpList`, `numberList`/`stringList` and `caseValue` field types. `collections.ts` is the one rulebook for names, types, part counts, missing parts and dangling refs (Generate refuses, preflight keeps each problem's code and the SubModelPart it names), renaming an entry rewrites every reference, case files round-trip collections tolerantly, and the Python authoring module gains `collection()`/`entry_type()`. The new Structural Optimization built-in targets the algorithm-based OptimizationApplication over a Structural Mechanics primal (material-property, shell-thickness, vertex-morphing shape and SIMP topology controls; mass, strain-energy, centroid-deviation and discrete-value-residual responses; projection-algorithm constraints; an objective naming a response), writing `optimization_parameters.json`, `primal_parameters.json`, the driver and a cooperative-stop process module with keys following OptimizationApplication's defaults at master. The sidebar gains a Setup stage that edits collections, addressed numerically via `caseAddress.ts`. No case has been run against a solver. See the new Structural Optimization guide.
- **ROM problemtypes for four physics** (RomApplication): new **ROM · Structural Mechanics**, **Convection-diffusion**, **Fluid Dynamics** and **Potential Flow** built-ins that keep their physics' forms, conditions, materials and hooks unchanged — the full-order `ProjectParameters.json` stays the physics' own document — and add a Reduced-order-model section (train/test stages, projection, assembling, SVD truncation, nodal unknowns defaulting to the physics' primary unknowns, snapshots, LSPG/PG basis and HROM selection), a Sampling section and a Parameters collection (any numeric case value picked from the case and given a range, located by perturbation diffing and refused by name when it changes nothing or is transformed by the generator), `RomManagerParameters.json` with every manager default written explicitly, `RomSamples.json` with the seeded training/test points (Latin hypercube, Halton, uniform or full grid, computed at generate time), and `MainKratosROM.py` (RomManager with the cooperative stop and progress records; it restores the materials file the manager rewrites in place byte for byte). New Reduced-Order Models guide, and glyphs `ptOptimization`, `ptRom`, `ptResponse` and `ptControl`.
- **Optimization progress panel, ROM results and MCP parity**: an optimization progress panel (Advanced menu, left dock) with formulation, objective and constraint charts, an iteration table, Open in Plots, design fields and CSV export, fed by a vscode-free host controller parsing the OptimizationApplication summary file into a verdict, objective change and per-constraint satisfaction classified by the case's own response names. An `npy` reader and a ROM results reader (`rom_data`, progress, summary); Kratos Runs rows and commands for optimization and ROM cases (plot the summary, open the per-iteration design fields, plot singular values, show the HROM elements as a selection set in the open preview). New `case_optimization` and `case_rom` MCP tools, with `case_status` gaining compact optimization and ROM fields.
- **Required Kratos applications and coupling interfaces checked before a run**: a problemtype may declare the Kratos applications it needs (with an optional `when` rule); generation unions them with the analysis stage and every module named in the written documents, the driver starts with a prelude that exits 3 naming any missing application before anything is read, the list is recorded in `kkss-preparation-v1.json`, and the extension's Run and MCP `case_run` probe the configured python first and refuse naming what is missing (`case_validate` gains `checkInstall`). Coupled problemtypes declare `couplingInterfaces`: the two sides must pair one-to-one by assignment order, carry line (2D) or face (3D) cells and overlap in space. FSI's own count check is replaced by it, and its fluid time-stepping check, skipped because of the `f_` prefix, now runs.
- **CoSimulation: strong coupling, several interface pairs and ALE mesh motion**: the `cosim` problemtype can now iterate each step (`gauss_seidel_strong` with a `relative_norm_previous_residual` criterion and an MVQN, Aitken or IQN-ILS accelerator), couple any number of interface pairs (pair *i* exchanges data suffixed `_i`, the first keeps the plain names), choose the mapper and the predictor (which now names the solver and data it predicts, as the factory requires), and move the fluid mesh (the CFD participant becomes an `ale_fluid` solver with `processes.ale_boundary_conditions` holding the interfaces and the boundaries marked "ALE mesh displacement"). The coupling follows CoSimulationApplication's Mok benchmark (the structure pulls the fluid REACTION with `swap_sign` and pushes its displacement; the fluid's exchange lists stay empty so an accelerated displacement is not overwritten by a second transfer). Strong coupling without ALE, and an ALE hold without ALE, are refused with the reason.
- **Coupling iterations recorded, and FSI and CoSimulation ported to Python**: the FSI and CoSimulation drivers write one `kkss-convergence-v2.jsonl` record per coupled step (adapters `kkss.fsi-convergence` and `kkss.cosim-convergence`) with the coupling iterations, the coupled solver's own verdict and each iteration's interface residual — FSI by wrapping the solver's `_CheckFSIConvergence`, a strong CoSimulation by wrapping its convergence criteria (a weak coupling evaluates no criterion and so never reads as converged) — and the Kratos Runs row says "N coupling iterations". A declaration can now name a shipped driver with `driverTemplate` (`standard`, `fsi`, `cosim`), `example/problemtypes/coupled.py` ports both problemtypes with byte-for-byte parity (CoSimulation participant documents included), a Python `extra_files` entry may return its content as a JSON value, and the Python API gains `coupling_interfaces`, `primary_document_name`, `driver_script_name` and `driver_template`. New Coupled Simulations guide (when to use FSI or CoSimulation, interface checks, options, required applications, coupling iterations); roadmap item 16 now lists only the acceptance run and per-solver output attribution as open.

### Fixed

- **ROM driver restores materials byte for byte on Windows**: it read `StructuralMaterials.json` in text mode and wrote it back in text mode, so on Windows every newline came back as CRLF and the restored file no longer matched the original bytes. It now keeps the original bytes and writes them back; the ROM test runs with LF and CRLF materials.

## [5.10.0] - 2026-10-14

### Added

- **Command line** (roadmap item 1, unification with CAD-Preview): a one-row input above the status bar, focused with `/` or **Kratos MDPA: Focus Command Line**, that runs every mesh operation (all 56), view toggle, panel, export and case action as text — `translate dx=1`, `smooth method=taubin iterations=10`, `view top`, `export vtu`, `translate {"dx":1}`, and `a ; b` sequences that wait for each step's result. Tab completes commands, parameters, enum values and the mesh's own field/SubModelPart/block names; ↑/↓ recalls history; `help <command>` / `list` show usage. Arguments are type-checked before anything is sent (an unknown key gets a did-you-mean instead of being silently dropped, and `fixBoundary=false` really is false), and the host now answers a `commandResult` with the actual reason when it refuses an operation. UI-only; no MCP change (`mesh_transform` takes the same operation JSON). See the [Command Line guide](https://loumalouomega.github.io/VSCode-MDPA-Preview/guide/command-line).
- **Cancellable host-side reads and loading-overlay Cancel** (roadmap item 2): the buffered native readers (`.mdpa`, legacy `.vtk`, VTK-XML, `.stl`/`.obj`/`.ply`) and the host staging around a meshio++ read (`.foam` case/zone collection, time-field reads, sibling reads, gunzip, XDMF companions) honour the request's abort signal between stages, and the streaming `.mdpa`/legacy-`.vtk` parsers honour it mid-parse. The loading overlay carries a **Cancel** button (`vtkCancelFrame`) that aborts the in-flight frame or discovery read in all three preview shells and on panel disposal; a cancelled load reports "Loading cancelled" and posts no stale frame. Derived-mesh (`deriveMesh`) and partition (`partitionParts`) computations check the signal between stages and are cancellable from MCP (`mesh_derive`, `mesh_split`) and from the viewer (cancellable progress for Export derived / Export partitions); a cancelled export writes nothing. `packXdmfSeries` takes the same signal alongside `beforeRead`, and the Pack dialog's discovery, byte-policy and stream all share the pack's abort scope. `mesh_batch_transform` series discovery, `mesh_info`/`case_evaluate_quantity` time probes and the heartbeat `--env` label (`node`/`vscode`/`remote-ssh`/`kkss`) are included. A synchronous wasm section still runs to completion once started; the cancel lands between stages.

## [5.9.0] - 2026-10-14

### Added

- **Cancellable in-flight series step reads** (roadmap item 2): `SeriesStep.load(signal?)` forwards the signal to `parseMeshFile`, so cancelling `mesh_field_series`, `mesh_flow_balance`, `mesh_probe` or a viewer series scan cuts a meshio++ read in the middle of a step instead of waiting for it; the cut step is dropped, not recorded as an error.
- **Tensor-component and heat-flux plot presets** (roadmap item 9): `plot_preset` gains `tensorComponents` (one history curve per component index of a tensor/vector field for a SubModelPart, named by index only — no Voigt order or invariant is inferred) and `heatFluxBalance` (flux of a supplied nodal heat-flux vector through boundary SubModelParts, positive out of the domain; no conductivity or gradient is inferred).
- **Pressure-drop unit conversion for plots** (roadmap item 9): a `boundaryMean` or `mean` region source (and the `sectionComparison` preset / MCP `plot_preset`) accepts an explicit `pressureDensity` (kg/m³) for a field recording SI kinematic pressure (m²/s²) and reports it in Pa, so two sections subtract into a pressure drop. The density is never inferred; unknown, already-physical or non-pressure fields and other operations are refused by name.
- **Plot presets and threshold check** (roadmap item 9, first increment): `src/parser/plot/presets.ts` builds ordinary validated plot recipes for a section comparison over time (a field's boundary mean or entity mean for two or more SubModelParts) and a table-column relationship (for example load against displacement, units only as supplied), and `checkThreshold` applies a user-supplied limit to an evaluated curve (equality is not a violation, gaps are counted and never passed or failed). New MCP tool `plot_preset` builds and optionally evaluates them; `mesh_capabilities.plotting` lists the presets. A second increment adds the `measureIntegral` region operation (a scalar Elemental field weighted by element length/area/volume, with elements lacking a value or measure excluded and reported, never zero), the `volumeTotal` preset, `sectionDifference` (from − to at exactly matching x, gaps and unit mismatches handled explicitly, requested through `plot_preset` `differences`) and a Preset selector in the Plots quick panel (not driven in a browser here).
- **OpenFOAM multi-region and decomposed cases save in place for coordinate-only edits** (roadmap item 13): translate, scale, rotate, smooth and similar edits now rewrite only each region's `constant/<region>/polyMesh/points` or each processor's `points` file (mapped through the sorted-region node order or `pointProcAddressing`, and checked against the file first). Field files, addressing and every other file stay untouched. Changes to cells or patches in these shapes are still refused by name; MCP `mesh_transform` without `outputPath` follows the same rules.

### Changed

- **meshio++ updated to 16.42.0** (roadmap Tier 0): 81 readers and 75 writers are live (readers `cad_json`, `iges`, `step`; writers `abaqus_fil`, `cad_json`, `lsdyna_binout`, `nastran_op2`; and the `tessellate` kernel operation). The `step` and `iges` readers throw without the OpenCASCADE backend, which this WASM build does not link, so nothing routes to them. The adoption of a result with hundreds of thousands of cells no longer overflows the call stack (it spread large arrays into `push`).
- **meshio++ updated to 16.41.0** (roadmap Tier 0): the kernel gains `svg`/`tikz` readers and `frd`, `radioss_th` and `step` writers (78 readers, 71 writers live). `frd` and `radioss_th` are now accepted `outputFormat` keys; no export extension routes to them yet, and `step` is listed as unrouted with its reason in `mesh_capabilities`. No timeline classification or existing behaviour changed.

## [5.8.0] - 2026-10-13

### Added

- **Isolated runs record their run and study** (roadmap item 6): an isolated `case_run` (`requestId` + `ownerId` + `runDirectory`) now writes `run: {runId, studyId?, clonedFrom?}` into `kkss-preparation-v1.json` (additive, schema version unchanged, identity only — no paths), and accepts optional `studyId` and `clonedFrom` labels. Cloning a run's settings uses a fresh directory, so the earlier run's inputs stay byte-identical. The sidebar's Run does not isolate yet.
- **Preflight reports mesh fields a problemtype expects** (roadmap item 6): problemtype declarations (built-in, JS and Python) may list `requiresFields` on a section — optionally only `when` the form values ask for it — or on a condition. The Preflight card and `case_validate` report a missing or wrongly shaped field as an advisory `field-missing` / `field-shape` warning; Generate is unchanged. Embedded Fluid now warns when *Distance field: From the mesh* is chosen and the mesh has no nodal `DISTANCE`.
- **Persistent plot extraction cache** (roadmap item 9, opt-in): the `kratos.plots.persistentCache` setting (also `plot_dataset`'s `cacheDir` and the `KRATOS_PLOT_CACHE_DIR` environment variable for MCP) keeps a bounded on-disk cache of mesh, probe, regional and history extractions. An entry is reused only while the source, its companion files and its timeline have exactly the content it was built from; changed, added or missing files are a miss. Live snapshots, run-bound sources and the fixed profile-following snapshots are never cached on disk. Off by default; large-data costs were not measured.
- **Exterior-boundary plot quantities** (roadmap item 9): region sources take `boundary: "exterior"` (Plots workspace: *Boundary* select), integrating boundary mean/integral, pressure force/moment and flux over the faces owned by exactly one Element of a SubModelPart's Elements (or the whole mesh) instead of requiring boundary Conditions. Nodal fields only, outward normals; faces shared with Elements outside the region are excluded, counted as uncovered measure and reported. Existing recipes are unchanged. The browser UI was not driven here.
- **MCP request cancellation reaches the remaining tools** (roadmap item 2): `mesh_field_integrate`, `mesh_size`, `mesh_curvature`, `mesh_compare`, `mesh_extract_submodelpart`, `mesh_find_entity`, `mesh_select`, `mesh_export_table`, `mesh_periodic`, `mesh_flow_balance`, `mesh_probe`, `mesh_field_series`, `mesh_pack_series`, `case_validate`, `case_generate`, `case_estimate_timestep` and `case_evaluate_quantity` now pass the request's signal to the mesh load. The four series tools also stop between steps; a cancelled series scan or pack reports `cancelled` rather than a partial result, and a cancelled pack writes nothing. `mesh_pack_series` and `mesh_field_series` send `notifications/progress` when the client supplies a token.
- **OpenFOAM in-place save keeps zero-face patches and writes per-patch boundary values** (roadmap item 13): when a topology change rewrites `constant/polyMesh/boundary`, patches the case on disk declares with `nFaces 0` (an unused `empty` or `cyclic` patch, for example) are kept instead of vanishing, with their type and extra keys (a cyclic patch whose partner is gone is downgraded to `patch` and the warning says why). A newly written field file now gets `fixedValue` with a uniform value on every patch whose conditions all carry the same Conditional value, and `zeroGradient` everywhere else. Existing field files keep their real `boundaryField`.

### Changed

- **More MCP tools honour request cancellation** (roadmap item 2): `mesh_info`, `mesh_quality`, `mesh_convert` and `mesh_extract_skin` hand the request's abort signal to the mesh load, so a cancelled request stops a running meshio++ read instead of letting it finish unobserved.

## [5.7.0] - 2026-10-13

### Added

- **Compare in split** (former roadmap item 3, closing increment): **Advanced ▸ Compare in split…** (or **Kratos MDPA: Compare in Split…**) shows a second mesh file in one split pane next to the primary mesh — two meshes in two panes of one preview, each with its own camera, field choice and clip plane. The peer rides the existing layer machinery as `compare:` layers drawn only in the compare pane (a non-persisted draw rule, so it never reaches the sidecar's layer keys), and the compare pane colours by the peer field of the same name, falling back to the peer's first field rather than colouring peer geometry with primary data. The peer is read-only: its outline rows toggle, frame and tune opacity, and nothing else — edits, selection, Inspect, analyses, plots and exports all stay on the primary mesh, picks in the compare pane resolve to nothing, and a streamline/flow/series request issued there is refused with a reason. The peer is a static snapshot (stepping the primary timeline rebuilds its layers alongside); a layout change closes it rather than showing it in the wrong pane. Its identity (sidecar-relative path, one per pane) persists in the view and re-loads on reopen, with a missing peer reported instead of failing the open. View-only, so no MCP surface — numeric comparison stays headless via `mesh_compare` / `compareField`.
- **Linked pane scope** (former roadmap item 3): an incoming linked change applies to the **Focused pane** (the default — the pane the pointer last touched, the same one every panel edits) or to **All panes** of the split layout, chosen from a segmented track in the Link panel. Reporting always reads the focused pane, so the scope only changes the application side. A linked field follows into the compare pane by name through the same rule, and the scope persists in the saved link settings.
- **Link by explicit time offset and scale** (former roadmap item 3): the Link panel gains a time **offset** and **scale** for runs on different time bases — the peer looks up `t × scale + offset` for this preview's time (seconds against milliseconds, or a run starting at t = 100 against one starting at t = 0), then matches exactly or nearest as usual. The mapping is disclosed wherever it matters (a match notes the mapped time it answered; a miss names the mapped time, not the raw one), and ties and out-of-tolerance times are refused exactly as without a mapping. Persists in the saved link settings.
- **Open analysis and overlay panels survive a reopen** (former roadmap item 3): the sidecar's additive `view.panels` key records which of Quality, Mesh Size, Spheres, Beams, Face normals, Field integrals, Flow balance, Streamlines, Data table, Selection, Properties, Lighting, Bookmarks, Record and Link previews were open. Restoring re-opens each through its show function, so it recomputes against the mesh that opened rather than trusting saved numbers; Inspect, Probe and Plot-over-time are deliberately excluded (they need a picked entity and are transient flows, not state).

- **Selection sets survive a reopen** (roadmap item 3, fourth increment): the named sets you build in the Selection panel — by Ctrl+click, box or lasso, or seeded from a SubModelPart, a field range, a quality metric or a property id — are now saved beside the mesh in `<stem>.kratosview.json` under the additive `view.selections` key, so closing and reopening a preview brings them back. What is saved is the **seed, not the answer**: a predicate set stores its definition and re-resolves against the mesh that opens, exactly as it already re-resolved on every frame and edit, so a field range follows whatever the file says now rather than what it said when you left; an explicitly-picked set has nothing to re-derive, so its id snapshot is saved too. A restored pick prunes to the mesh's own per-kind id universes and the picks that are gone are named in a status line rather than silently kept, an explicit set that comes back empty is dropped instead of being restored as a set you never made, and a stale snapshot in an older or hand-written sidecar is ignored rather than resurrected. Sets are bounded (at most 32 sets and 50 000 ids per kind), because the sidecar is a view annotation rather than a mesh export. View-only: saving or restoring a set never adds an entry to the Edit history, never marks a document unsaved and writes nothing but the sidecar, so there is no MCP surface — `mesh_select` already evaluates the same seeds headless and the acts a set drives (a new SubModelPart, an export, a delete) are ordinary operations.
- **MMG remeshes run off the MCP server thread** (roadmap item 2, ninth increment): `mcpServer.ts` now installs `dist/mmgWorker.js` through `createMmgWorkerRunner({ captureStdio: true })`, so `mesh_transform`, `mesh_batch_transform` and `mesh_derive` remesh/levelset runs no longer block the server event loop. Each worker carries its own module-level MMG progress listener, the existing promise-chain ordering is kept, progress still streams as MCP log notifications, and cancellation terminates the thread with the usual cancelled no-op outcome. Numbers are identical to the in-process runner.

## [5.6.0] - 2026-10-12

### Added

- **meshio++ reads run off the host thread and a superseded read is cancelled** (roadmap item 2, eighth increment): opening a `.msh`/`.med`/`.exo`/`.cgns`/`.foam`/… mesh, every timeline frame of such a file and the time-step and header probes each ran as one synchronous wasm call on the extension host, and a frame made stale by a newer timeline request (or by closing the tab) still ran to completion before its result was dropped. They now run in their own worker (`dist/meshioReadWorker.js`, one thread per read, installed through the same swappable-runner seam as the meshio++ write worker), so the host stays responsive, and a newer frame request, **Cancel** of a frame, closing the preview or a cancelled MCP request (`mesh_transform`, `mesh_batch_transform`, `mesh_derive`) terminates the read, frees its WASM heap and posts nothing. The result is identical to the in-process read (checked for a Gmsh file and for an OpenFOAM case with its fields, patch dictionaries and diagnostics). Measured with `npm run bench:heartbeat` (Node 22, 4 CPUs): reading a 91,125-node `.msh` stalled the host for 176.6 ms in-process and 6.4 ms in the worker, at about 28% more wall time. The MCP server uses the same worker with its stdio captured, so the JSON-RPC stream stays clean. Not covered: the native JS parsers and the host-side file collection for OpenFOAM cases have no abort point, the loading overlay has no Cancel button, and the other MCP tools do not pass a cancellation signal yet; nothing was measured inside VS Code, Remote-SSH or KKSS.
- **Save writes back into a single-region OpenFOAM case** (roadmap item 13, first increment): instead of refusing every `.foam` Save, the extension compares the model with the case on disk and writes only files it can own. A geometry-only edit (translate, scale, rotate, smooth, a computed field) rewrites just `constant/polyMesh/points` — unmoved points keep their original text — and replaces only the `internalField` entry of an edited field in the time directory on screen, leaving its `dimensions` and `boundaryField` untouched. A topology change rewrites the six polyMesh files and **refuses by file name** when `faceZones`, `pointZones`, `sets/`, `cellLevel`, a moving-mesh `<time>/polyMesh` or any `nonuniform` time-directory field would be left keyed by the old numbering; a polyhedral case is refused too. Everything else in the case is preserved byte for byte and nothing is deleted. Patch types that need extra keys (`cyclic`'s `neighbourPatch`, `transform`, `inGroups`, …) now keep them instead of being downgraded to `patch`, and a quoted or digit-leading patch name no longer shifts the names after it. Multi-region and decomposed cases are still refused, naming the region or `processorN`.
- **MCP**: `mesh_transform` without `outputPath` and `mesh_convert` onto its own input follow the same ownership rules as Save and return the same refusal. Previously they silently rewrote the case. Every other write into the case a model came from (a different `.foam` name beside it, `mesh_extract_*`, `mesh_derive`, `mesh_split`, a batch output) is now refused, and the same guard closes the extension's own sub-part, skin, derived-mesh, partition and split exports, which bypassed the Save check.

## [5.5.0] - 2026-10-12

### Added

- **meshio++ exports run off the host thread and can be cancelled** (roadmap item 2, seventh increment): Save As, Export, the SubModelPart / skin / derived-mesh / simplified-mesh exports and every partition or split file that goes through a meshio++ writer (Gmsh, MED, Exodus, XDMF, OpenFOAM, …) no longer run the conversion and the synchronous wasm write on the extension host. They run in a worker (`dist/meshioWriteWorker.js`) behind a notification with a **Cancel** button; cancelling writes nothing, reports "Export cancelled" and — because a save that did not happen must not look like one — leaves a document's unsaved marker in place. Bytes, companion files (an XDMF's `.h5`, an OpenFOAM `constant/` tree) and the writer's warnings are identical to the in-process write, and the files, the export report and the provenance sidecar are still written by the host. The native `.mdpa` / `.vtk` / `.vtu` / `.vtp` / `.stl` / `.obj` / `.ply` / `.vtm` writers are plain JS and are unchanged. The MCP server uses the same worker (stdio captured), so `mesh_convert`, `mesh_transform` and the other writing tools no longer hold its event loop during a large write; their request-cancellation hook is still limited to `mesh_transform`, `mesh_batch_transform` and `mesh_derive`. Heartbeat benchmark (Node 22, 4 CPUs, busy machine): an `.msh` export of a 29,791-node block stalled the host for 330 ms in-process and 16 ms in the worker. Reading meshio-routed formats, derived-mesh computation, `packXdmfSeries` and `runPipeline` batching remain pending.
- **meshio++ operations run off the host thread, and their Cancel button now works** (roadmap item 2, sixth increment): smooth, reorder, partition, field gradient / Hessian / error estimate, signed distance, field transfer, curvature, shrinkwrap, Sobolev deformation, field comparison, surface repair, surface and volume remeshing and volume optimisation each ran as one synchronous wasm call on the extension host, freezing every panel while they ran, and the progress bar's Cancel could not interrupt them. They now run in their own worker (`dist/oracleOpWorker.js`, one thread per operation, installed through the same swappable-runner seam MMG uses), so the host stays responsive and Cancel terminates the thread, frees its WASM heap and leaves the mesh and the undo history exactly as they were, reported as "… cancelled". A second mesh an operation needs (transfer, compare, signed distance to a file) is read inside the worker, an unreadable file is still a no-op with a reason, and results are identical to the in-process run. On the MCP server, `mesh_transform`, `mesh_batch_transform` and `mesh_derive` now honour the client's request cancellation (between steps, between files and between streamline seeds, and by terminating a running operation) and send per-request `notifications/progress` when the client supplies a progress token; the server runs these operations in a worker whose stdio is captured so it can never write into the JSON-RPC stream. Measured with `npm run bench:heartbeat` (Node 22, 4 CPUs): smoothing a 29,791-node skin stalled the host for 104 ms in-process and 7.6 ms in the worker, at about 37% more wall time. Reads and writes of meshio-routed formats, `runPipeline` batching and a measurement inside VS Code, Remote-SSH and KKSS remain pending.
- **Saved post-run monitors** (roadmap item 8, third increment): a case can now keep named monitors in `<stem>.kratosmonitors.json` beside the mesh — a point value of a field at one entity, or a regional quantity such as a boundary mean or a flux over a SubModelPart — and evaluate them over the saved result frames with exactly the extraction the scientific-plots workspace uses, so a monitor and the equivalent plot cannot disagree. A monitor may thin the saved frames with `stride` (every Nth, the first and last always kept) and carry a unit label (never converted). A field, entity, region or frame that is missing is a gap, never zero, and the run's newest frame is left out when the run did not finish. New `case_monitors` MCP tool (`list`/`set`/`remove`/`evaluate`, CSV output), and Kratos Runs gains a **Monitors** row plus **Export Monitors…** and **Plot Monitors** on a run's context menu. Evaluation reads the case's current saved outputs: it is not a live solver monitor and makes no run-ownership claim. Closing the roadmap item: a monitor can also be a **Nodal field interpolated at fixed coordinates** (survives remeshing, a gap where the point is outside the mesh), an evaluation can be **bound to a verified isolated run** (the receipt and the source/companion revisions are checked before and after the scan, and a changed run fails), and the Inspect panel gains a per-field **Monitor** button that saves the picked entity and variable to the case that owns the open result. Solver-live monitors, a divergent run captured from a real solver, adapters beyond the five built-in problemtypes and viewer authoring of the remaining monitor kinds need a Kratos installation to verify and moved to the new roadmap item 17.
- **Host-heartbeat benchmark** (roadmap item 2, fifth increment, developer tooling): `npm run bench:heartbeat` measures how long the host's event loop stalls while a time-series scan, flow balance, line probe or watertight check runs in-process versus in its worker, prints a table and, with `--check`, fails when an offloaded case stalls the host or is not clearly better than running in-process. A fixture too small to stall the in-process baseline is reported as inconclusive rather than as a pass. Not part of `npm test`.
- **Plot Convergence History** (roadmap item 8, second increment): a run's context menu in Kratos Runs gains **Plot Convergence History**, which opens the scientific-plots workspace already drawing the residual against the step on a log axis. The history is passed as an inline table, so nothing is written next to the case. A step the solver published no residual for is a gap, never zero; the axis says the residual's unit is undeclared; a restarted run is one series per segment instead of a line joined through the restart; and a run with no residual at all says so rather than showing an empty chart. Every other column (time, convergence ratio, nonlinear iterations) is in the table for the series settings. UI only: `case_convergence` already returns the same data headlessly.
- **Time-series scans run off the host thread** (roadmap item 2, fourth increment): Inspect ▸ **Plot over time** and the Flow-balance panel's **All steps** no longer parse and sample every step on the extension host. The scan now runs in its own worker (`dist/seriesScanWorker.js`), streams one progress report per step, and **Cancel still returns the series gathered so far** (the worker stops between steps and hands back the partial result, as before). Closing the panel or the document terminates the worker at once. The same scan code is shared by the VTK, MDPA and empty-preview providers instead of three copies, and the numbers are identical to the in-process scan (checked step for step). A **resampled** timeline holds closures that cannot cross a thread, so it still scans in-process. The MCP `mesh_field_series` and `mesh_flow_balance` tools are unchanged.
- **Linked previews** (roadmap item 3, third increment): open two meshes or runs in two previews and link them from **Advanced ▸ Link previews…** (or the **Kratos MDPA: Link Previews…** command) so one viewpoint, coloured field, colour map and range, clip plane or point in time drives the other, each with its own switch. Time is matched by **physical time, never by frame number**: exact, or nearest within a tolerance you set, with ties and out-of-tolerance times left unsynchronised and explained in the panel; a series whose steps are plain step numbers is never linked on time. A field the other mesh does not have is reported instead of applied. The compared runs are remembered in the view sidecar (`view.link`, additive, relative paths) and re-link when the other preview is open. View-only: nothing enters the edit history or marks a document unsaved.
- **Per-pane layer visibility** (roadmap item 3, second increment): in a split layout, every layer row in the outline gains a **panes** button that opens one checkbox per pane, so a layer can be hidden in some panes and shown in others (for example the whole mesh beside a view without the skin). The existing checkbox keeps its meaning as the master switch — off hides the layer everywhere, and switching it back on keeps the pane choice — and a layer hidden in some pane shows a small badge listing the panes it is drawn in. Switching layouts reseeds every pane from the focused one, as the camera, field and clip settings already do. The choice is saved in the view sidecar (`layerPaneHidden`, additive, sidecar version unchanged) and restored on reopen; a saved scope naming a layer or pane that no longer exists is dropped and reported.
- **Quality gate, Hausdorff distance, periodic matching, feature edges and flow balance run off the host thread** (roadmap item 2, third increment): the five remaining analysis kinds of the `meshAnalysis` round trip join the probe, watertight, integral and level-of-detail kinds in the analysis worker, each with its own latest-request-wins runner, so a large mesh no longer freezes the extension host while meshio++ checks quality or measures a distance. Every request is tagged and every reply — result, refusal, failure or cancellation — echoes the tag; the webview drops cancelled and superseded replies, the Mesh analysis panel gained a **Cancel running analysis** button and closing the Flow balance panel cancels its in-flight run. The three providers now share one streamline controller instead of a copy each (an explicit Cancel still draws the partial lines). MCP tools keep calling the same cores in-process.
- **Watertight check, field integrals and level of detail run off the host thread** (roadmap item 2, second increment): the three remaining wasm-backed analysis panels join the line probe in one analysis worker (`dist/analysisWorker.js`, replacing `dist/probeWorker.js`). Each kind keeps its own latest-request-wins runner, so a newer request, closing the document or closing the probe panel terminates the in-flight worker and frees its WASM heap, and a superseded request can no longer overwrite a newer result. Numbers are identical to the in-process cores and to the MCP tools, which are unchanged. Streamlines, `flowBalance`, `runPipeline` batching and the MCP progress lifecycle remain pending.
- **Line probe runs off the host thread** (roadmap item 2, first increment): Inspect ▸ Probe line no longer blocks the extension host while meshio++ samples the field. The synchronous wasm interpolation now runs in its own worker thread (`dist/probeWorker.js`); asking for a new probe (a timeline step, another field or sample count), closing the probe panel or closing the document terminates the in-flight worker and frees its WASM heap, and a superseded request can no longer overwrite a newer result. Replies — success, refusal, failure and cancellation — all carry the request's sequence tag. Numbers are identical to the in-process core and to MCP `mesh_probe`, which is unchanged. Other analyses, reads and `runPipeline` batching remain pending.
- **Solver convergence history** (roadmap item 8, first increment): the `kkss-convergence-v2.jsonl` that the generated `MainKratos.py` already wrote is now read back. A new `case_convergence` MCP tool returns per-step residual norm, convergence ratio, nonlinear iteration count and the solver's converged flag with a conservative verdict (`converged` needs a completed run; no end record is `incomplete`; a solve-hook exception is `solver-error`, an unknown outcome rather than proof of divergence; an unpublished residual is `null`, never 0) and writes the full table as CSV, and `case_status` carries a compact summary. The Kratos Runs view shows a Convergence row under each run and gains **Export Convergence History…**. Truncated last lines, restarts (a step counter going backwards) and unsupported record versions are reported, not guessed at. The history plot and saved monitors remain pending.
- **Case preflight** (roadmap item 6, first increment): the Problemtype sidebar gains a **Preflight** card that re-checks the case as it or the mesh changes, and `case_validate` returns the same structured findings (`severity`, stable `code`, `target`). The core is a dry run of case generation, so a report with no error is a case that generates; on top it reports computing parts with no material, materials off the computing parts, empty / wrong-kind / unused SubModelParts, Properties ids the mesh does not define or never uses, and mesh-wide quality concerns. A row naming a SubModelPart frames that part. `case_validate` now lists only errors in `issues` (warning-level material or time-stepping issues no longer fail it, matching Generate), adds `advisories`, `counts` and `findings`, and accepts `quality` / `qualityMaxElements`.
- **Reopenable view state** (roadmap item 3, first increment): closing and reopening a preview now restores how you left the viewer. `<stem>.kratosview.json` gains an additive `view` key (sidecar version unchanged) holding your camera bookmarks, the pane layout, each pane's camera, Field settings (variable, modes, colormap, range, iso values, threshold, deformation) and Clip plane, whether the Field panel was open, and the visibility and opacity of every block and SubModelPart layer. Restoring is tolerant and follows "refresh by definition": a field or layer the mesh no longer has is dropped with a one-line report and replaced by a default, and malformed entries degrade one at a time with warnings. Nothing is written just by opening a mesh or stepping a timeline — only an actual change, debounced — and restoring never echoes a save, posts an edit, enters the Edit history or marks the document dirty. Sidecar writes now keep the on-disk value of any key a save omits (layers, outline and view are independent), and a sidecar written by a newer version is left untouched instead of being overwritten at version 1. Both providers share one host helper that shows a repeating warning once. UI-only, so no MCP change; independent-run comparison and per-pane layer visibility remain pending in item 3.
- **View ▾ ▸ Flat SubModelPart list** (roadmap item 1, minor increment): a view-only toggle that replaces the nested SubModelPart tree in the Layers outline with one flat depth-first list, labelling each nested part with its full path so same-named children stay distinguishable. Layers, visibility, opacity, row actions and the mesh are untouched, and switching it off restores the tree with checkbox state intact. The choice persists in `<stem>.kratosview.json` under an additive `outline` key (sidecar version unchanged); a layers-only save keeps the stored value, and a malformed value degrades to the default with a warning. Rename in the flat view still edits the part's own name. UI-only, so no MCP change.

- Cooperative solver stop (roadmap item 14): a stop now writes a per-run sentinel file (`<stem>.kratosstop`, whose content is the run id) that the generated `MainKratos.py` checks between solution steps, so the solver leaves its loop through the analysis stage's normal `Finalize` and closes its last result file — on every platform, including Windows, where the only previous option was an immediate TerminateProcess. The launcher passes the file and run id as `KRATOS_PREVIEW_STOP_FILE` / `KRATOS_PREVIEW_RUN_ID`, a stale file naming another run is ignored, and a standalone launch with neither variable is untouched. The stop ladder is sentinel → grace period (10 s) → SIGINT → SIGTERM → SIGKILL (Windows: TerminateProcess), shared by the Kratos Runs view, adopted runs after a reload and MCP `case_stop`. It is offered only when the script on disk carries the marker, so a case generated before this change is stopped exactly as before. `<stem>.kratosrun.json` gains optional `stopSentinel` and `stopRung` keys (additive, version stays 1), and a run stopped at a step boundary reads "Stopped at a step boundary after a clean finalize" instead of "the final step may be incomplete". `case_stop` returns `outcome: "sentinel"` / `stopRung`. Tests run real node and python children, the latter through the real template with a stub `KratosMultiphysics`.
- Problemtypes are aligned with [GiDInterface](https://github.com/KratosMultiphysics/GiDInterface) (baseline `36c552f`, see the new "Syncing with GiDInterface" guide page). Structural gains the small/large-displacement, mixed, shell, beam, truss and cable formulations, static / dynamic / eigenvalue strategies, Newmark and Bossak schemes, Rayleigh damping and convergence criteria; Fluid gains QSVMS / DVMS / FIC monolithic and fractional-step solvers and a wall law; Convection-Diffusion, Potential Flow and Shallow Water (three solvers, adaptive time step) follow their GiD apps. Initial conditions are now emitted in `initial_conditions_process_list` where GiD writes them, and thermal heat flux and thermal face in the constraints list. New built-ins: **Compressible Fluid**, **Embedded Fluid**, **Free Surface**, **Buoyancy**, **Conjugate Heat Transfer** and **Fluid-Structure Interaction**. They follow GiDInterface's writers and have not been run against Kratos in this repository. MPM and DEM are not provided.
- Coupled problemtypes declare **domains**: each physics gets its own parts, conditions, materials file and mesh slice (`<name>_Fluid.mdpa`, `<name>_Structural.mdpa`…) cut from the open mesh by SubModelPart, while `ProjectParameters.json` stays one document. `validate` and `extraFiles` hooks let a problemtype refuse an incomplete case (a missing interface half) or write extra files; `case_validate` reports `domainProblems` and `problemtype_list` returns `family` and `domains`.
- The Problemtype sidebar is reorganised into stages with separators and icons: header card with summary chips, Parts, Materials, Initial conditions / Boundary conditions / Loads branches with counts, collapsible field groups with an *Advanced* fold, and the Generate / Run / Results actions. The dropdown is grouped by family, the condition picker by branch, and collapse state survives edits. Seventeen new icons. Declarations gain optional `group`, `min`/`max`/`step`, `advanced`, `visibleWhen` arrays, section `groups`/`icon`, condition `category`/`icon`/`noProcess`, `family` and `domains` (and the Python API the matching keyword arguments); existing declarations and saved `.kratoscase.json` files are unchanged.
- Material preset catalog extended from two rows to about sixty-five. New fluids (water at 40/60/80 °C, seawater, glycerol, ethanol, mercury, air at 0/40 °C); isotropic linear-elastic structural solids for the three linear-elastic laws (structural, reinforcing and stainless steel from the Eurocodes, ductile iron, aluminium EN 1999 / 6061-T6 / 7075-T6 / 2024-T3, Ti-6Al-4V, Inconel 718, copper, magnesium AZ31B, concrete C25/30–C40/50, timber C24, glulam GL24h, soda-lime glass, PMMA), quoted in GPa and converted to Pa on apply; thermal conduction rows for the convection-diffusion material (Incropera); Manning roughness rows for shallow water (Chow); and the materials the Kratos GiD interface offers (`gid-*`), labelled as the Kratos team's tutorial defaults. Rows live in `materialPresetData.ts`; a row now needs a reference temperature or a note.

- Generic CoSimulation problemtype (`cosim`, roadmap item 16, second increment): one case writes `ProjectParametersCoSim.json` (the `gauss_seidel_weak` coupling sequence with one solver wrapper per participant, one `kratos_mapping` operator and one `average_value_based` predictor), `ProjectParametersCFD.json` and `ProjectParametersCSM.json` (each participant's ordinary solver document, built by its physics problemtype from its own mesh slice and materials file) and `MainKratosCoSim.py`, whose cooperative stop is the same as the other drivers'. One interface pair and weak coupling only. The coupled solver's data names and the mapper and predictor settings are defaults for a fluid-structure pairing, and no solver run has been made here.
- A problemtype may name its primary document and driver script (`primaryDocumentName`, `driverScriptName`). The preparation record, the run, MCP `case_run`, the Kratos Runs view and the problem archive read those names instead of the fixed `ProjectParameters.json` and `MainKratos.py`. Existing problemtypes keep the old names.

### Fixed

- A reference temperature in kelvin is described as `300 K` instead of `300 °K`.
- Problem archives carry the case files the preparation record names, so a coupled case's per-physics mesh slices and participant documents are included. Before, only `<stem>_case.mdpa` and the single-physics names were collected.

## [5.4.0] - 2026-10-09

### Added

- Batch clash checking is companion-aware (roadmap item 5): `planBatch` claims writer companions the same way it claims outputs — an XDMF's `.h5`, TetGen's `.node`, EnSight's `.geo`, a GiD `.post.res`, an OpenFOAM `constant/` tree — refuses a `.foam` output inside an input's own case directory, and reports model-dependent `.vtm`/Dolfin-`.xml` children as plan warnings instead of guessing. Finished batch entries keep their export report in `kkss-batch.json` across resume skips. Named recipe presets: one JSON file per preset under `.kratos/recipes` (new `kratos.recipes.extraPaths` setting), holding a validated op list plus optional `naming`/`outputExt`/`overwrite` defaults; `mesh_batch_transform` takes `recipePreset`/`recipePresetDirs`, resolved last-match-wins like the material library. Queued steps are reorderable, editable and recipe-portable: per-row ↑/↓, an inline JSON editor with inline errors, and `Save queue…`/`Load into queue…` around the same recipe shape, over the pure `src/parser/opQueueCore.ts`. A `kratos.mesh.batchTransform` palette command runs whole batches from the viewer over the same plan/run core and load/apply/write pipeline, with modal plan preview, progress, cancellation and manifest resume. Cancelling mid-file aborts the in-flight op (an MMG remesh is terminated) and leaves that entry pending for the next resume instead of recording a failure; the MCP transport has no cancel channel, so mid-file abort applies wherever the caller supplies the signal.

### Changed

- `meshio++` bumped from 16.27.0 to 16.32.0 (roadmap Tier 0, item 0; `package.json` already declared `^16.31.0` since 5.3.0). The WASM boundary is not additive-only this time: 16.29.0 adds MED named multi-mesh reads/writes, glTF export options, PCD `lzf` codec, an Exodus time-series writer and region/interface/set helpers, and 16.32.0 adds a viewer typed-array surface call; none of it is routed yet. Live probe of both WebAssembly variants: 76 readers, 68 writers, 37 options-aware readers, cgnslib present — identical to 16.27.0, so no routing, timeline or options-awareness change, and the transient and meshio suites pass unedited. 16.29.0's native/reference Exodus writers preserve node and side sets (labelled 16.31.0 in the 5.3.0 entry below; the upstream text lives under 16.29.0). The packaged `.vsix` is 31.44 MB.

## [5.3.0] - 2026-10-09

### Added

- User **View Layers** (former roadmap item 4, removed without renumbering), kept separate from SubModelParts: named view-only groups in a new sidebar section (distinct `View Layers` copy, `eye` section icon, `lock`/`unlock` row glyphs) built from checked blocks, SubModelPart paths and a selection-set snapshot. Create, rename (inline), reorder, show/hide, lock, recolour and delete, with the topmost visible layer lending its colour and a hidden layer suppressing its members underneath your outline checkboxes. Layers prune by definition on every new model (vanished blocks/parts/ids drop with a report, like selection sets) and persist in a versioned `<stem>.kratosview.json` sidecar, so reopening restores them in order and a missing or newer sidecar leaves ordinary sections. **Promote** resolves a layer to explicit ids and posts the existing undoable `createSubModelPartFromSelection`. Layer actions never touch mesh bytes, history or the dirty marker; saving/exporting writes no layer data. No MCP tool (presentation-only); see `doc/guide/view-layers.md` and `images/view-layers.png`, verified by `scripts/screenshots/check-view-layers.mjs`.

### Changed

- `engines.vscode` is now `^1.140.0`, matching the `@types/vscode` typings from Dependabot's bump. `vsce` refuses to package an extension whose typings describe a newer API than its declared minimum, so VS Code 1.138 and 1.139 are no longer supported.
- Exodus export keeps node sets (meshio++ 16.31.0): a file's `Node Set` SubModelParts come back with their nodes. Element groups that do not match a whole block still do not survive.

## [5.2.1] - 2026-10-08

### Fixed

- Windows CI: `plotFollow` worker scratch cleanup no longer fails the run on a transient `EPERM` file lock (run 37803024100). `PlotWorkerSession.dispose()` now awaits worker termination, and test scratch directories are removed with extended backoff retries plus a warning instead of a failure, so antivirus/indexer holds on just-written `.vtk` files cannot turn passing assertions red.

### Security

- Updated `@modelcontextprotocol/sdk` 1.30.1 → 1.32.1 (MCP OAuth client could send credentials to a server-chosen authorization server; Dependabot alert 53).
- Updated `proxy-addr` 2.0.7 → 2.0.8 via explicit override (critical IP spoofing through IPv4-mapped IPv6 trust subnets; alert 51).
- Updated `source-map-js` 1.2.1 → 1.2.2 via explicit override and `postcss` 8.5.24 → 8.5.29 (event-loop DoS through indexed source-map section offsets; alerts 52/50).
- Updated `@kitware/vtk.js` 37.3.1 → 37.4.1.
- Docs site (`doc/`): `vue`/`@vue/server-renderer` 3.5.39 → 3.5.43 (XSS through missing CR in attribute-name blacklist; alert 49), `postcss` → 8.5.29 with pinned `source-map-js` 1.2.2; `npm audit` reports zero vulnerabilities there.
- `braces` ≤ 3.0.3 (alert 48, no upstream patch) remains dismissed as tolerable risk per 5.0.0: build-time only via `@kitware/vtk.js` → `shelljs` → `fast-glob` → `micromatch`, absent from `dist/` bundles and the `.vsix`.

## [5.2.0] - 2026-10-08

### Added

- First scientific plot-builder increment (roadmap item 14): a standalone read-only workspace and mesh/table/history/probe shortcuts, seven Cartesian families, graphical numerical-analysis controls, explicit units/alignment/gridding, versioned recipes, PNG/SVG and full-resolution CSV/provenance exports. Host workers provide cancellation, table-extraction caching and request invalidation. The shared numerical backend is exposed through `plot_table_read`, `plot_dataset` and `mesh_capabilities.plotting`.
- Scientific plotting guide with authentic packaged-extension screenshots in dark, light and high-contrast themes, plus a library decision/verification record. Item 14 remains open for unresolved ownership inventories, additional numerical presets/geometry, persistent caches, larger-scale/remote budgets and the remaining acceptance matrix.
- Mesh-native **Plots** pane for both MDPA and VTK: dock beside/below, resize by pointer/keyboard and collapse/restore without creating an editor tab. Inspect field actions and SubModelPart **Analyze / Plot** shortcuts expose simple point/quantity/component and region controls; Advanced stays hidden until requested. Local Plotly assets load only on first use, and Plots/Flowgraph expand exclusively rather than stacking splits.
- Shared read-only regional recipes/MCP: entity extrema/means, scalar/vector sums, supplied reaction moments, boundary scalar means/integrals, pressure forces/moments and supplied vector flux. Associations, pressure offset/normals, moment origin, optional 2D thickness and SI kinematic-pressure density are explicit; unknown units, missing coverage and corner/triangle-fan approximations are diagnosed. Batched point/region histories load each frame once, publish partial results and retain the last published dataset on cancellation. Full-resolution peaks retain entity/frame ownership independently of display sampling.
- Explicit **Follow timeline / Fix frame** for embedded spatial profiles. Frame-only updates resample followed probes from the owning provider and retain unrelated extractions under a bounded session budget, without rescanning histories. Timeline/rank/resampling changes and cancellation pause following until explicitly resumed. Fixed snapshots survive timeline replacement; headless/MCP sampling uses the captured frame index, and saved live recipes embed captured tables.
- Expanded plotting to twelve families: lines with/without markers, step, gap-separated area, first-class pure scatter, supplied-size bubbles, grouped/stacked/horizontal bars, pie/doughnut, histogram/box and heatmap/contour. Category aggregation and shares are host-computed and shared with MCP; pie weights require an explicit statistic, nonnegative values and a positive total, without claiming that overlapping regions form a physical partition. Bubble area mappings and full-resolution size scales are retained in recipes/exports.
- Theme-native visual chart picker with keyboard navigation, grouped SVG-icon actions, color-coded curve rows and chart-specific controls outside Advanced. Switching compatible chart types keeps curves and profile-following bindings. The pinned local strict-CSP Plotly 4.1.1 bundle adds circular traces without a CDN or script-CSP relaxation.
- **Saved run…** plotting discovery and pinned disk-run bindings reuse the existing isolated-run receipt, with shared `plot_runs`, `plot_run_bind` and `plot_time_cursor` MCP tools. Source-mesh, selected rank/timeline/SubModelPart files and recursive companions are content-verified before/after collection; live snapshots never substitute for bound disk values. Physical-time cursors require supplied units/mapping, exact or tolerance-bound nearest matching and refuse equal-distance ties. Opening the owning result is explicit; legacy/shared-output ownership remains unresolved and cross-mesh correspondence is never inferred. Added packaged run/recipe/export-dialog coverage and authentic run-workflow screenshots; refreshed the ten existing plotting screenshots.
- Explicit verified run-owned sample/peak and **Open time cursor…** navigation routes to the exact MDPA/VTK source/rank/frame, not the active case. Providers load off-screen and verify again before adopting or selecting; edited, resampled, busy, recording and superseded previews refuse the handoff. The shared `plot_run_target` MCP operation checks original-association entity/SubModelPart presence without inventing cross-mesh correspondence.
- Complete directory-result ownership inventories for OpenFOAM case/time/region/processor trees, Elmer binary/partition inputs and MFEM sibling ranks. The existing execution-receipt contract now supports a frozen, relocatable `inventoryRevision` in addition to individual artifact hashes, catching removed dependencies and added empty directory trees. Shared worker/MCP binding refuses marker-only receipts, linked inputs and changing/over-budget inventories; readers never retrofit past ownership from current bytes.
- Late file binding for the empty preview (roadmap item 14): a shared per-panel `PreviewSession` (`src/previewSession.ts` over the pure `src/parser/previewSessionCore.ts`) owns the history, loaded model, summary flags, timeline state, document chip, problemtype controller, op runner, engine relay and Flowgraph lifecycle, and publishes the save/revert/undo/redo hooks. Both custom-editor providers construct the same session in `resolveCustomEditor`; the empty shell constructs it before any file is known and binds its first pick in place through `session.bindDocument`, keeping its panel layout and view state with no second tab. Window reloads revive the shell through the registered serializer, re-binding the persisted file and replaying its ops recipe; a cancelled Open leaves the shell standing. File decisions on re-bind (same file preserves flags and history, a different file resets both) are pinned by `previewSessionCore` unit tests.

### Changed

- VTK-wasm runtime re-pinned 9.7.20260920 → 9.7.20261004 (upstream dist c20df9cb): glue needles byte-identical, the 230-entry API audit resolves with zero problems. The build now compares the `media/vtk-wasm/` provenance against the prepared tree and `verify-vsix` asserts the shipped candidate is the selected one, so a stale runtime can no longer pass silently; the screenshot/parity harness carries the Flowgraph/Plots panes.
- Plots default to the displayed field: new plot curves take the field currently shown in the viewport when it is still on the mesh, falling back to `DISPLACEMENT`, then `PRESSURE`, then the first field, instead of always starting at `DISPLACEMENT`/`PRESSURE`. Covered by a packaged proof test; plotting screenshots refreshed.
- Local install repaired (`bash install.sh`): the build fails fast with a `run npm ci` hint when `node_modules` predates the tree (previously a bare `ENOENT` mid-copy), and the installer now copies the manifest-referenced icons, `CHANGELOG.md` (the What's New popup reads it from the install dir), prunes stale installed versions and verifies the installed entry points.

### Fixed

- Probe validation/error replies retain their request sequence; untagged/stale probe replies no longer overwrite a newer profile. Field-series collection retains supplied source unit text and rejects frames whose units/dimensions change instead of combining different scales silently.
- Resampling controls open toward the mesh viewport rather than underneath the sidebar when Plots shares the editor. Advanced series edits also refresh the simple curve list.
- Terminal isolated-run receipts retain their observed artifact revisions: status polling no longer relabels rewritten result bytes as the old run. Plot exports/recipes also protect bound run records, input meshes and recorded companions, including symlink aliases.
- Saved-run actions ignore superseded/closed dialog replies and refuse changed source settings before opening results or publishing a cursor. Recipe changes during save dialogs are refused; captured image exports retain and protect their original run provenance even if the active recipe changes.
- Bound current mesh/probe/region exports retain their actual selected filename frame index, including nonzero opened frames, instead of dropping the frame ownership needed for navigation.
- Elmer/MFEM plotting inventories enumerate their complete staged inputs once instead of recursively rediscovering sibling entrypoints.
- Plot sample navigation switches the Data Table to the sample's original association, so an elemental selection cannot highlight a same-ID node row when the table opens.
- Corrected display-only unit divisors for metres to millimetres/kilometres and Pa·s to mPa·s. Kinematic pressure now offers the dimensionally correct mm²/s² alternative, and regression tests check conversion in both directions without changing stored samples.

## [5.1.0] - 2026-10-05

### Fixed

- Test-only: bounded retries (`maxRetries: 5`, `retryDelay: 100`) for the `plotFollow` worker scratch cleanup, fixing a transient Windows `ENOTEMPTY` CI failure. No runtime change.

## [5.0.0] - 2026-10-05

### Fixed

- Security: updated `fast-uri` 3.1.7 → 3.1.8 through the existing override (inconsistent host case normalization via percent-encoded octets; Dependabot alert 47).
- Security: `braces` ≤ 3.0.3 (stack-exhaustion DoS; Dependabot alert 48) has no patched release upstream. Verified the vulnerable code is unreachable in the shipped artifact — transitive via `@kitware/vtk.js` → `shelljs` → `fast-glob` → `micromatch`, build-time only, absent from `dist/` bundles and excluded from the `.vsix` — and dismissed the alert as tolerable risk pending an upstream fix.

### Changed

- Major version bump to 5.0.0.

## [4.23.1] - 2026-10-05

### Changed

- Roadmap: added a pending minor increment to item 1 — a view-only toggle hiding nested SubModelPart subgroup names in the outline tree (`webview/outline.ts`), flattening the list when the full hierarchy is noise. No model or MCP change.

## [4.23.0] - 2026-10-02

### Changed

- Updated `@kitware/vtk.js` to 37.3.1, `@modelcontextprotocol/sdk` to 1.30.1 and `@types/node` to 26.6.3.
- Export-fidelity measurements now run one writer per short-lived process, sequentially. The 232-round-trip matrix accumulated unmemoized WebAssembly instances past a hosted runner's memory budget and was being killed mid-file; measurements, the committed fidelity table and both fidelity assertions are unchanged.

## [4.22.0] - 2026-10-01

### Added

- **Export provenance and fidelity reports completed** (roadmap item 6). Partition/split manifests and MCP replies carry per-file reports; batch entries retain their reports across repeated resume. Difference-mesh exports return a report, and packing/resampling return compact per-step roll-ups with one optional collection sidecar. Structured VTI and temporal XDMF paths explicitly disclose unverified fidelity instead of borrowing another writer's measurements.
- **Graphical Export Report inspector**: **Show report**, **Advanced ▸ Export report…** and the Command Palette open status-grouped categories, companions, provenance, warnings and verification contradictions. A file selector handles multiple outputs; **Copy JSON** and an expandable JSON view retain machine-readable access. Packs outside a preview use a script-free standalone view.
- **Native embedded provenance**, controlled by the existing `kratos.export.provenance` setting: MDPA, OBJ, PLY and VTK XML (including VTM children and PVD indices) use safe comments; legacy VTK uses a 255-byte title and warns on truncation. STL remains sidecar-only. Problem ZIPs embed a separate source/recipe/version/hash record without rewriting pristine mesh bytes; `none` adds no new record.

### Changed

- Expanded the measured fidelity matrix to hex/quad, tetra/triangle, tetra-only and triangle-only references, including Conditional scalar/vector fields. `mesh_capabilities.exportFidelity` version 2 publishes per-reference coverage and rows. Claims use the narrowest covering reference; unknown or mixed unmeasured topology stays unverified. Triangle exports now use 2D coordinates only when z is exactly zero, otherwise refusing rather than projecting silently.
- Removed completed roadmap item 6 without renumbering the remaining items; historical citations remain unchanged.

## [4.21.0] - 2026-10-01

### Added

- **Streamlines completed** (roadmap item 9). The overlay draws **Lines** at a chosen pixel width or **Tubes** — a generated surface around each line, sized as a share of the bounding-box diagonal with a ring resolution and coloured by speed exactly like the lines. Styling is view-only: the export still writes line cells, and a tube layer over the ring-vertex budget falls back to lines and says so on the panel. **Use clip plane** fills a plane lattice from the focused pane's clip plane position and span, and orange markers preview the draft seeds while the panel is open. The trace runs in a worker thread with per-seed progress and a **Cancel** that keeps the partial result; a newer Trace supersedes the running one, and stepping the timeline re-traces as before. `mesh_derive` reports per-seed progress as log lines.
- **Fluid time-step and output-budget assistant completed** (roadmap item 10). One validation rulebook (`validateFluidTimeStepping`) is now shared by case generation (which refuses an inconsistent adaptive setup), `case_validate` (which reports the issues) and the problemtype estimate line. Adaptive keys are verified against the Kratos monolithic solver defaults, and a mesh with no measurable length basis reports the estimate as unavailable rather than inventing one.
- **Boundary flow balance completed** (roadmap item 11). The panel balances **All steps** of the series with per-step progress, cancellation and clickable rows, and the series CSV carries the per-step table. `pressureDensity` (with an optional `pressureReference` label) additionally reports section pressure means and the drop in Pa — only for a kinematic-pressure field, never falling back to the mass-flux density — and higher-order facets keep their linear skeleton with a warning.
- **Field dimensions completed** (roadmap item 12). The Field panel switches a known-dimensions field between same-dimension SI units per pane (colouring, legend, scalar bar and range/iso/threshold inputs follow; the stored samples never change). The kinematic-pressure conversion also takes a same-kind scalar **density field** (per-entity products over the ids both define, gaps elsewhere, provenance records the field). Curated MED unit names map to dimensions on read, derivative oracles divide dimensions by length, and the probe picker shows each variable's unit. A meshio++ round trip carries no dimensions by construction, and series differences stay gated at `compareField`/`mesh_compare`.

## [4.20.0] - 2026-10-01

### Changed

- Refreshed and verified all 45 README and guide screenshots against the current preview, retaining authentic VS Code framing where applicable and correcting camera views, panel content, and operation states.
- Made screenshot captures more deterministic with explicit scene selection, state assertions, and reliable workbench cleanup.

## [4.19.0] - 2026-09-30

### Added

- **File ▸ Import Mesh…** adds one or several meshes to the mesh you already have open, instead of opening a second preview. It runs the same undoable **Merge mesh** operation the sidebar uses — multi-select, one entry in the history, `Ctrl+Z` removes it — so ids are offset past the current maxima **per kind** (nodes, Elements, Conditions, Geometries and constraint ids each continue their own run), every imported file is wrapped in its own SubModelPart named after its stem, and **File ▸ Save** writes the combined mesh back to the open file wherever that format supports in-place saving. Coordinates are kept as they are: importing does not weld, so the imported mesh is not deformed by a tolerance you never asked for.
- Conflicting names are resolved automatically. An imported SubModelPart whose name is already taken takes a `_2`, `_3`, … suffix, and an imported field that cannot share the existing one is preserved under a suffixed variable name rather than dropped (below). Every rename is named in the operation message.

### Changed

- **The File menu's Export list is now a set of collapsible categories.** With the meshio++ formats there are ~30 targets, and the list grew until it was a scroll. All category names — Structural CAE, Kratos, VTK, Surface, Solvers, HDF5/netCDF — stay visible at once, and one expands in place to show its formats.
- **Merging keeps an incompatible imported field instead of skipping it.** Two same-name fields that cannot be one field (a different component count, or two known and different physical dimensions) previously left the imported data out with a diagnostic; the imported field is now retained under a unique `_2`… name, so nothing is lost in a merge. Compatible same-name fields concatenate exactly as before, and a known field merged with an undimensioned one still yields an unknown one.

## [4.18.0] - 2026-09-30

### Added

- **Batch recipes (roadmap item 4, first increment):** `mesh_batch_transform` applies one recipe to many files or a discovered series with a refusing output planner, per-file failure isolation and a resumable `kkss-batch.json` manifest. `mesh_transform` and the batch tool now share one per-op loop.

## [4.17.0] - 2026-09-30

### Added

- **Export report and provenance** (roadmap item 6). After File ▸ Save / Save As / Export and the SubModelPart, skin and derived-mesh exports, the notification carries a one-line summary and a **Show report** button. The report says, per kind of data the exported mesh holds — node coordinates and ids, connectivity, Element/Condition/Geometry ids, block names, Properties, constraints, SubModelParts, each field (kind and component count), field dimensions, global variables and source metadata — whether it was **retained**, **transformed**, **omitted** or **unverified**, and records the source, the applied operations, the writer, its companion files, the meshio++ version and every warning the writers raised. `mesh_convert`, `mesh_transform`, `mesh_extract_submodelpart`, `mesh_extract_skin` and `mesh_derive` return the identical `report`.
  - The statuses come from a **measured table**: a reference mesh (ids that are neither 1-based nor equal across kinds, Properties, a constraint, a nested SubModelPart, vector and scalar fields) is written through every writer and re-read, and a test fails when the committed table stops matching (`node scripts/gen-export-fidelity.js` regenerates it). A claim about cells, ids or blocks needs every block of your mesh to have a cell type the reference had, and a field claim a measured kind and width; otherwise, and for the eight writers the reference cannot be round-tripped through (DOLFIN, TetGen, EnSight, Triangle, MFM, FreeFem, write-only SVG/TikZ), the report says **unverified** with the reason.
  - `verify: true` on the MCP write tools re-reads the written file and grades every claim (`verified` per category, contradictions under `report.unexpected`).
  - **Provenance** (`kratos.export.provenance`, and the tools' `provenance` argument): `auto` (default) asks meshio++ to embed a block naming the source, the operation chain, the tool and a timestamp in formats with a header slot — measured at 16.27.0 as Abaqus, Exodus and OFF — and the report states whether it landed; `sidecar` additionally writes `<output>.kratosexport.json` beside the file, the route for `.mdpa`, `.vtu`, `.stl` and every format without a slot; `none` records nothing.
  - `mesh_capabilities` gains `exportFidelity`, the measured table in words, so an agent can ask what a format keeps before writing.
  - Saved recipes and problem archives note the kernel version and tool that wrote them (`provenance` in `<stem>.ops.json` and `kratosproblem.json`); readers that do not know the key ignore it and both format versions stay 1.

### Changed

- **meshio++ 16.25.0 → 16.27.0** (roadmap Tier 0). Live probe of both WebAssembly variants: **76 readers, 68 writers, 37 options-aware readers, cgnslib present — identical to 16.25.0**, so no routing or classification changed, and the JavaScript typings differ only by the additive `MdpaInfo` fields for Kratos blocks (not reachable here: `.mdpa` is parsed natively). The one behaviour change is that **XDMF header metadata now reports the block regions** it holds (16.25.0 answered none), still without a full read; the header-only test that pinned "no regions" now expects them, alongside Gmsh. The packaged `.vsix` is 28.85 MB.

## [4.16.0] - 2026-09-29

### Added

- **Field dimensions and an explicit pressure conversion** (roadmap item 12). An OpenFOAM field file's `dimensions [..]` vector (kg m s K mol A cd) is now kept on the field it describes, and it follows the field through the edits that keep one (extract, crop, delete part, orphan removal, node welding, refine, simplexify, quadratic, decimate, remesh field mapping). A field whose file states no dimensions has **unknown** units — never dimensionless and never guessed from a name such as `p`. Field pickers, the in-scene scalar bar, capture legends and the CSV headers of the data table, time series and probe line show the unit (`p [m²/s²]`) only for fields that state one, so every other header is unchanged. OpenFOAM export writes each field's recorded dimensions back instead of `[0 0 0 0 0 0 0]`.
- **Kinematic pressure → Pa** (Fields subsection; `convertFieldUnits` in recipes and `mesh_transform`). Writes a new field `values × density` from a field whose recorded dimensions are exactly `[0 2 -2 0 0 0 0]`, with a density in kg/m³ you must supply and an optional *gauge* / *absolute* label the conversion cannot infer. The original is kept, the result records its source and density, re-running with the same density replaces it and a different density is refused. A field with no recorded dimensions (a Kratos `PRESSURE`, or any `p` from another reader), one already in Pa and one in other dimensions are each refused by name.
- `mesh_info` reports `dimensions` and `unit` per field when they are known; the `mesh_field_series` and `mesh_probe` results carry `unit`.

### Changed

- **Comparison checks dimensions.** `mesh_compare` and the `compareField` op refuse two fields whose dimensions are both known and different, pointing at `convertFieldUnits`; with one side unknown they proceed and say so. The written `_DIFF`/`_ABS` fields keep the operands' dimensions and `_REL` is dimensionless. Merging meshes skips an incoming field whose dimensions differ from the existing one, and merging a known with an unknown field yields an unknown one. Clamping a field keeps its units; normalizing or standardizing leaves them unknown.

## [4.15.0] - 2026-09-29

### Added

- **Boundary flow balance** (roadmap item 11). **Advanced ▾ ▸ Flow balance…** integrates the volumetric flux `∫u·n dA` through named SubModelParts of Conditions and reports, for each, its area, flux and area-weighted mean pressure, then the net flux, the imbalance `net / max(inflow, outflow)` and, between two sections you pick, the pressure drop. Flux is positive **out** of the domain, so an inlet reads negative. By default each facet's normal is flipped away from the Element it belongs to; **As wound in the file** trusts the Conditions' node order instead. A facet with no adjacent Element, one shared by two Elements, a zero-area facet and a corner with no value are excluded and reported — never guessed, and never read as zero. A density you type adds a mass flux (it is never inferred), a 2D mesh gives flux per unit depth and says so, and with no flow the imbalance is shown as unavailable rather than infinite. The panel follows the timeline and **Export CSV** saves the table. Pressure is compared in the units the file carries; no conversion happens.
- **`mesh_flow_balance`** (MCP): the same numerical core, taking `sections`, `velocity`, `pressure`, `density`, `orientation`, `pressureDrop`, and either `timeStep` or `allSteps` to repeat over every step of the series (a step that fails to parse is recorded and skipped). `outputPath` writes a `.csv`.

### Fixed

- **A 4-node 3D surface Condition was read as a tetrahedron.** `SurfaceCondition3D4N` and its relatives were decoded by dimension and node count alone, which for an Element means a solid, so the quadrilateral faces on a hexahedral boundary drew as tetrahedra and were invisible to anything asking which cells are faces. A 3D Condition is now decoded as a boundary entity: 4 nodes as a quad, 6 as a quadratic triangle, 8 as a quadratic quad. Elements and Geometries are unchanged. Operations that split cells (such as Simplexify) now split these Conditions into triangles, as they do any quad.

## [4.14.0] - 2026-09-29

### Added

- **Streamlines** (roadmap item 9). **Advanced ▾ ▸ Streamlines…** traces steady streamlines of a nodal vector field from typed or picked seed points, a line, a plane lattice or the nodes of a SubModelPart, forward, backward or both, and draws them over the mesh coloured by speed. Integration is fourth-order Runge–Kutta in arc length through a point locator built on the mesh's own cells, bounded by maximum steps, length and seed count (more seeds than the limit are refused, not truncated). Every line ends for a recorded reason — a cap, the domain boundary, a stagnation point or a node with no value — and a seed that gives no line is counted in the summary rather than dropped. A drawn trace is re-traced when the timeline steps. **Export…** writes one node per vertex and one `Line2D2N` per segment with speed, velocity, arc length, seed, direction and termination code on them. These are steady streamlines of one frame, not transient pathlines.
- **`mesh_derive` gains `kind: "streamlines"`** (MCP): the same numerical core, seeded by exactly one of `seedPoints`, `seedLine`, `seedPlane` or `seedPart`, with `timeStep` to choose the frame. The reply carries the termination counts and the rejected seeds. `timeStep` now applies to every `mesh_derive` kind.

### Changed

- The point locator that maps fields across a remesh now lives in `src/parser/cellLocator.ts` and is shared with streamlines. Remeshing behaves as before; streamlines use its strict "inside no cell means outside the domain" lookup rather than the remesh's nearest-cell fallback.

### Security

- **`ip-address` updated to 10.7.2** in the lockfile, clearing two moderate advisories (GHSA-rpw4-54j3-4h4q and GHSA-2vr4-cq9g-pvrc: link-local and NAT64 ranges not classified, which permits SSRF and trust-boundary bypass). It is a transitive dependency of the MCP SDK's `express-rate-limit` and is bundled into `dist/mcpServer.js`; the stdio server does not call its address classifiers, so no behaviour changes.

## [4.13.0] - 2026-09-29

### Added

- **A time-step and output-budget assistant for the Fluid problemtype** (roadmap item 10). **Time stepping** is now **Fixed step** (unchanged default) or **Adaptive (CFL)**, which writes `automatic_time_step: true` with the target Courant number and the minimum and maximum step. Under the form, a guidance line shows the convective estimate `dt ≈ safety × Courant × h / |U|` with the length basis it used, the flow-through time and, given an end time and a time-based output interval, the step count, output-frame count and a rough storage range. A thin smallest element switches the basis to its shortest edge and says so; zero velocity or an unmeasurable mesh reports the estimate as unavailable rather than inventing one. Your own step is compared with the estimate, never replaced, and the **Reference velocity** field feeds only the estimate. The adaptive `CFL_number`/`minimum_delta_time`/`maximum_delta_time` keys have not yet been checked against an installed Kratos runtime.
- **`case_estimate_timestep`** (MCP): the read-only counterpart of that guidance, defaulting its arguments from the saved case. Apply a chosen step with `case_write_state`.
- **`.mdpa` files form numbered-file timelines** like VTK series. Sibling files named `<prefix>_<rank>_<step>.mdpa` show the timeline bar, a solver writing new steps extends it, and edits follow you through the steps (the edit stack is kept and replayed, slow operations such as remeshing are skipped until re-applied). While a series is shown, **Save writes the step on screen**, never the tab's own file. `mesh_field_series` and `mesh_pack_series` read MDPA steps too.
- **`.frd` and ASCII Gmsh `.msh` files with several steps inside one file now show a timeline**, and Gmsh time values are counted with a text scan of its data sections. They remain numbered-file series when the file holds one step or none, so existing `case_0_1.msh` series behave as before. Counting `.frd` steps reads the whole file.

### Changed

- Every supported extension now resolves to exactly one timeline kind (steps inside the file, or numbered sibling files), asserted over the full supported set. UNV and the solver-result readers stay numbered-file series: the audit admits a reader as an in-file timeline only with a committed fixture proving distinct step selection.

## [4.12.0] - 2026-09-29

### Added

- **A remeshed or adaptive run can now be packed** (roadmap item 20). **Pack** asks which container to write, because the choice is about the run rather than the filename: **XDMF** (the default) is one `.xdmf` plus its `.h5` and still needs the same mesh at every step, while a **ParaView collection (`.pvd`)** is an index plus one file per step, each carrying **its own mesh** — the only way to pack a series that changes size. A step that is already a VTK XML file is **copied byte for byte** rather than re-encoded, so a Kratos run's `.vtu` steps cost no conversion at all, and the `.pvd` target needs no mesh-format kernel, so it stays available even if the kernel cannot load. A packed `.pvd` re-opens in the preview as a timeline and reports `topologyChangedAt` — the step where the mesh changed size — in **Plot over time** and `mesh_field_series`, exactly as a directory of files does.
- **`mesh_pack_series` gained a `target` argument** (`"xdmf"` by default, `"pvd"` for the new container), and `target: "pvd"` can also repack a source that already carries its own steps (Exodus, GiD, MED, CGNS, a packed XDMF or `.pvd`) — which the one-file target refuses, having nothing to combine.

### Changed

- **The XDMF refusal now points at the container that can hold the series.** A changing series packed as XDMF still fails — a time series genuinely carries one grid for every step, and that boundary is unchanged — but the message names the step where the size changed *and* says to pack it as `.pvd` instead, rather than only saying no.
- **A `.pvd` pack will not overwrite an existing output.** It owns a *directory*, and deleting one because a name collided is the one way it could destroy something the user made; the one-file XDMF pack is unaffected. Both containers publish atomically, so a cancelled pack leaves nothing rather than an index pointing at files that were never written.

### Fixed

- **A `>` in a packed or resampled `.pvd` path no longer produces an unreadable index.** The extension's own XML tokenizer ends a tag at the first literal `>`, so an unescaped one inside an attribute truncated the element and that step was silently dropped from the series. The index writer escapes it.

## [4.11.0] - 2026-09-29

### Added

- **Reusable material presets with provenance** (roadmap item 13). The Problemtype sidebar's **Materials** form gains a searchable catalog of parameter values, each with its units, reference conditions and source. Two rows ship with the extension — **water (liquid, 20 °C)** and **air (dry, 20 °C, 1 atm)** — quoting density and kinematic viscosity with a citation, so a material is one pick rather than three typed numbers. Your own rows live as JSON in the workspace (`.kratos/materials/*.json`, configurable through `kratos.materials.extraPaths`) and can be imported from a file, saved from a case row, or exported to share.
  - **A preset is values, not a law.** It names the laws it fits, and a law the row does not name is refused rather than half-filled. Swapping a constitutive law never reinterprets a preset's numbers.
  - **Kinematic viscosity becomes dynamic viscosity exactly once.** A row quoting ν and ρ fills `DYNAMIC_VISCOSITY` as **μ = ρ·ν**, and the status line shows the multiplication. Applying the same preset again replaces the value rather than compounding it, and a preset quoting μ directly is used as given. Unit conversion runs both ways (`g/cm³`, `cP`, `cSt`, `GPa`, `psi`, …) and refuses, with a reason, any pair it cannot place in the same dimension.
  - **Each case keeps a snapshot.** Applying a preset copies the resolved numbers plus the row's source, version and reference conditions into `<mesh>.kratoscase.json`. Editing the material later changes the case, never the snapshot; editing or deleting the library file never rewrites a case that already used it. When the library row has since changed, the material offers an explicit **re-apply** — it never happens on its own. `Save problem…` and `problem_pack` carry the snapshot with the case, so a shared problem arrives with its provenance intact.
- **Three headless tools for the catalog**: `material_preset_list` (list or inspect, filtered by law, with an importable `outputPath`), `material_preset_import` (validate a preset file and install it into the workspace library), and `case_material_assign` (fill one SubModelPart's material from a preset or explicit values and write the case state, reporting the conversions and derivations it performed).
- **Problemtype form fields can declare their unit** (`unit=` in the Python authoring API, `unit` in the declaration). Material presets convert into it; a field without one falls back to the unit in its label and then to a well-known Kratos variable name, and a value whose unit cannot be established is never converted.

### Changed

- **A case with an unusable material no longer generates.** A material law the problemtype does not declare, a preset paired with a law it does not fit, and a non-positive density, viscosity or Young's modulus are reported by `case_validate` and then **refused** by **Generate**, instead of being written out (or silently dropped) for Kratos to fail on later. A physically impossible Poisson ratio remains a warning. This is the one behaviour change: a case carrying a stale law id used to generate with that material silently missing.

## [4.10.0] - 2026-09-29

### Added

- **Structural CAE formats from meshio++ 16.25.0.** Open and export Code_Aster, FEBio, Femap, libMesh, COMSOL binary, Patran, and Z88 meshes; open Elmer serial, binary, and partitioned cases through `.elmer` markers; merge MFEM rank files and retain partition labels. Tecplot remains the default `.dat` reader with Marc as retry, and Medit remains the default `.mesh` reader with MFEM as retry. Marc and Radioss writers are available through explicit MCP `outputFormat`, labelled as mesh-only exports. The host decodes bzip2 libMesh files because the published WASM build does not include bzip2.
- **Meshio++ analysis and region operations.** Add feature-edge preview/export, sampled Hausdorff comparison, quality-gate reports, periodic-node pairing with original Kratos IDs, and replayable union/intersection/difference of SubModelParts. Region retagging and native side-region editing remain unavailable because the Kratos model does not retain those selectors.
- **Interactive sequence resampling and PVD export.** Choose target times, linear/nearest/previous selection, extrapolation, explicit filename-series times, and optional coordinate blending. Linear interpolation checks topology and metadata, holds at most two frames, interpolates floating fields, and takes integer or unknown fields from the nearer frame unless the user marks an unknown field continuous. PVD export stages the frames before publishing and leaves source files unchanged.
- **Capture → review → export for transient animations.** Record selected steps with range/stride controls into recoverable disk-backed PNG drafts. Review, trim and exclude frames, then export numbered PNGs with timing metadata, GIF, or timestamped VP9/VP8 WebM. Playback FPS is independent of solution-loading speed. Capture shares screenshot composition, freezes pane cameras/color ranges, and restores the original view. GIF/WebM encoders are bundled for offline use; cancellation and export failures retain captured frames. See [Recording GIFs and videos](doc/guide/video-recording.md).

## [4.9.0] - 2026-09-27

### Added

- **A field screenshot utility** replaces the one-click PNG capture with a reviewed export panel. Choose the whole layout or focused pane, viewport/2×/4× or custom dimensions, scene/solid/custom/transparent backgrounds, per-pane automatic legends, field units, frame labels and export-only titles/captions. Transparent output preserves real renderer alpha; mismatched custom aspect ratios are padded. The same compositor decorates PNG recording frames, and temporary renderer size/background/scalar-bar state is restored after capture. See [Screenshot export](doc/guide/screenshot-export.md).

### Changed

- **meshio++ bumped from 16.14.0 to 16.22.0** (roadmap Tier 0, item 0). This is the smallest change this dependency has produced: across the three published WebAssembly legs in the range (16.16.0, 16.21.0, 16.22.0) **no reader was added or removed, no reader's step-selection support changed, and the JavaScript type surface is byte-identical** to 16.14.0's. Measured by loading both published artifacts side by side: 76 readers before and after, 66 → **68** writers, 37 options-aware readers before and after, the same module exports, and both bundled WebAssembly variants still loading with the version-aware `locateFile` intact.
  - **Two formats became writable.** meshio++ 16.17.0 added writers for **OpenRadioss starter decks** and **MSC Marc input decks**. Neither is offered yet: both are preprocessor inputs with no Kratos analogue, both are already tracked as deferred structural-CAE formats, and the extension routes to neither, so nothing in the open or export menus changes. They remain listed in `mesh_capabilities` with an updated reason.
  - **The performance work in this range does not speed up the operations this extension runs.** 16.15.0 through 16.21.0 are a large parallelisation and I/O campaign that upstream reports as byte-identical in output. Timed on a 48,000-tet mesh here, the routed operations came out mixed — `reorder` 1.61× faster, `estimateError` 1.13×, `hessian` 1.10×, `smooth` 1.06×, against `curvature` 0.83×, the watertight check 0.87× and partitioning 0.95×. The reason is visible in the changelog: upstream parallelised `extract_surface`, `refine`, cell elevation, volume optimisation and decimation hardest, and this extension **replaces all of them with its own implementations** because the meshio++ path loses data. Upstream's larger text-reading gains (Tecplot 2.1×, SU2 3.5×) are real but cannot be reproduced against this repository's few-kilobyte fixtures.
  - **Quadratic and tricubic hexahedra in Exodus files now read with the right nodes on the right edges.** meshio++ 16.17.0 corrected the node ordering it uses for 20- and 27-node hexahedra (SEACAS lists the vertical mid-edges before the top ring, and the Hex27 body centre before the face centres) and added 15-node wedges and 13-node pyramids. `.exo`/`.e`/`.ex2` are supported formats, so a file written by another Exodus writer now loads correctly where those cells used to be scrambled. The matching fix in meshio++'s own Kratos reader does not apply here, because `.mdpa` is read by this extension directly.
  - **The packaged extension grows by about 0.4 MB.** The two meshio++ WebAssembly binaries grow 1.27 MB (22.5 MB to 24.0 MB), most of which packaging absorbs; the `.vsix` goes from 28.52 MB to 28.91 MB. Both figures are measured by packaging each dependency version, not estimated.

## [4.8.0] - 2026-09-26

### Added

- **An experimental VTK-wasm renderer** (roadmap item 18). Setting `kratos.preview.renderer` to `vtkwasm` draws previews with the VTK C++ rendering engine compiled to WebAssembly (VTK 9.7.20260920) instead of vtk.js, through the same panels and features. vtk.js remains the default renderer; VTK-wasm is an experimental, opt-in alternative and is not planned to replace it. See the new [Rendering Backend](https://loumalouomega.github.io/VSCode-MDPA-Preview/guide/renderer) guide page.
  - **Nothing weakens the default.** With vtk.js selected the webview's Content Security Policy is byte-for-byte what it was. With VTK-wasm selected it gains exactly `'wasm-unsafe-eval'` and a `connect-src` scoped to the extension's own files, never `'unsafe-eval'`. The runtime's JavaScript glue is rewritten at build time so it needs no `eval`, and the rewrite is checksum-pinned and differentially tested against the original.
  - **It falls back rather than failing.** A host without WebAssembly JSPI or WebGL2, a runtime that fails to load, or an installation built without the runtime all open the preview on vtk.js, with one status line saying why.
  - **Picking resolves the cell you see.** The new backend first picks the exact cell under the pointer and uses vtk.js's tolerance only as a fallback. Measured against an exact ray cast, it found the true front cell on every hit, where the tolerance alone let a neighbouring triangle win on about half of them.
- **The `.vsix` now ships the VTK-wasm runtime**, fetched by commit from Kitware's distribution, verified file by file and re-verified inside the packaged extension, with its licence notices reproduced from source at pinned commits. The packaged extension grows by about 13 MB (16.6 MB to 29.9 MB).

### Fixed

- **Picking on HiDPI screens landed in the wrong place.** Inspect, Measure, the probe line, Ctrl+click selection, box and lasso selection and orientation-cube clicks passed CSS pixels to a picker that works in device pixels, so at a device-pixel ratio of 2 every click resolved an entity at half its coordinates. They now scale by the canvas's own ratio.

## [4.7.0] - 2026-09-25

### Changed

- **The marketplace icon is redrawn** as a shaded hexahedral mesh with a magnified triangular cell, replacing the previous flat L-tromino of three unit cubes. Both 512×512 variants are regenerated from `icons/tikz-icon/icon.tex` (`images/icon.png` 47 KB → 14 KB, `icon_transparency.png` 55 KB → 17 KB), and the icon Makefile's transparency flag is corrected to poppler's `-transp`.
- **meshio++ bumped from 15.4.0 to 16.14.0** (roadmap Tier 0, item 0) — the first bump to cross a major version, spanning 16 releases. The WebAssembly binding surface is **additive only** (one new export, `tensorInvariants`; no removals, no signature changes), so this is a routing exercise rather than a compatibility one, and the C++ ABI break in 16.0.0 (`CellType::Custom` moving 76→77) does not reach a prebuilt-WASM consumer. The live build grows from 54 to 76 readers and 57 to 66 writers, with 21 → 37 options-aware readers.
  - **Eleven solver-result readers are now routed**: Abaqus `.fil`, MAPDL `.rst`/`.rth`, LS-DYNA `.d3plot`, MSC Marc `.t19`, MSC Nastran `.h5` (retried after MOAB's `.h5m`, which refuses a non-MSC file by name) and `.op2`, and FEBio `.xplt`. None drives an in-file timeline: every one reports `fellBackToFullRead: true`, the same bar that keeps CalculiX `.frd` a filename series, so a timeline whose length is only knowable by reading the whole file stays out.
  - **Four more are reachable by explicit format only**, because upstream finds them by file *name* rather than by extension: `ansys_rst_cyclic` (a cyclic model's full rotor — deliberately **not** an automatic `.rst` retry, since that would silently change what a plain `.rst` means), `lsdyna_binout`, `radioss_anim` and `radioss_th`.
  - **`wedge18` and `triangle7` are drawable.** MED's 18-node wedge and the new 7-node triangle join `hexahedron27` in the meshio++→VTK cell-type table, so a Code_Aster or higher-order MED mesh opens with its 3-D cells instead of dropping them.
  - **The packaged extension grows by about 5 MB.** The two WebAssembly binaries go from 17.42 MB to 22.47 MB (+5.05 MB), which is the whole of the change; the packaged `.vsix` is now 16.69 MB, up from about 11.6 MB.
  - Eleven structural CAE readers (`code_aster`, `elmer`, `febio`, `femap`, `libmesh`, `marc`, `mfem`, `mphbin`, `patran`, `radioss`, `z88`) are **not** routed here; each is named with a reason in `mesh_capabilities`' `unroutedReaders` and tracked as roadmap item 15.
- **An upstream format can no longer go missing unnoticed.** `mesh_capabilities`' `unroutedReaders` previously fell back to the sentence "not routed by this extension", which read like a decision — a newly published upstream format appeared in the list, every assertion still passed, and the format was simply unavailable with nothing recording that anyone had looked. An unexamined key is now reported as `UNEXAMINED` and `mesh_capabilities` **fails a test** until the key is routed or its reason is written down.
- **A version bump behind a major release is now reported automatically.** `.github/workflows/meshio-watch.yml` runs weekly, compares the declared range against the latest published release, and files or updates one issue when they diverge. This is the one dependency update Dependabot structurally cannot propose, because a caret range never crosses a major.
- **A non-transient multi-zone Tecplot file now reads all of its zones.** Previously every `ZONE` but the first was silently discarded, so opening such a file showed a fraction of the mesh with no diagnostic. Each zone now also becomes its own SubModelPart.
- **Cross-mesh field transfer conserves better.** meshio++ 16.14.0 fixes `conservative_interpolate` losing up to 0.7% of a total between aligned meshes — a source corner lying exactly on a target face plane was dropped from the clip or clipped as outside while capped as on-plane. The property is now pinned positively rather than only implied.

### Fixed

- Selection counts and action availability refresh immediately after model changes, including undo and timeline updates, while preserving draft inputs and focus.

## [4.6.0] - 2026-09-25

### Added

- **Line probe (Tier 2 item 3), interactive half.** The Inspect panel's new **Probe line** button takes two picks the way Measure does, draws the line between them, and opens a distance-versus-value profile chart (webview/probePanel.ts, seriesPanel-style) for one nodal field. The sampling rides one `meshAnalysis` round trip (`kind: "probe"`) through the same `probeAlongPath` core the `mesh_probe` MCP tool calls, so the plot's numbers equal the tool's for the same endpoints; a path that leaves the mesh — or crosses a region the field was never written — breaks the chart line rather than bridging it, and the panel says how many samples are uncovered. While a timeline exists, the plot follows the timeline step: each frame re-request samples the same endpoints, requests carry a sequence tag, and a straggling reply during playback never overwrites the newer profile. Works in both previews (a single-frame profile in the MDPA tab); CSV export rides the existing webview-built `menuExportSeries` route. UI-only on purpose — no new MCP surface.

## [4.5.0] - 2026-09-24

### Added

- **Selection sets (Tier 3 item 4).** The new **Selection** toolbar panel keeps named selection sets over Elements, Conditions and Geometries — each kind its own id space, never merged. While the panel is open **Ctrl+click** toggles the picked entity in the active set and **Box select** turns a left-drag into a rubber-band batch add (Escape clears). A set carries a **seed** — explicit picks, a SubModelPart subtree, a field `[lo, hi]` window (the viewer's Threshold cells, all/any rule included), a `meshQuality` metric's bad/unacceptable elements, or a property id — and the rule the whole feature stands on is **refresh by definition**: every new model (a timeline step, an edit, a watcher tick) re-resolves each seed, so a field seed follows the timeline step by step while explicit picks keep exactly the ids that still exist and prune the rest. Nothing about selection enters the operation history; the persistent artifacts are the ops you route through it.
- **Selection-driven editing.** A set drives **New SubModelPart** (an ordinary, undoable `createSubModelPartFromSelection` — the selected cells' node closure rides with them so the Kratos parent/child subset rule holds; an id the mesh does not define refuses by name instead of writing phantom entities), **Export selection** (its own file through `restrictToCells`: original ids, sliced fields, narrowed SubModelParts) and **Isolate / Hide / Restore** (whole block layers, with the granularity stated on each button).
- **Properties authoring.** The Advanced menu's **Properties editor…** lists every `Begin Properties <id>` set, editable in place: `setProperty`, `createProperty`, `cloneProperty` (variables AND tables to a fresh id without touching blocks), `assignProperty` (rewrites the selected blocks' `propertyIds` rows; Geometries carry no propertyIds and are refused; a `part` scope resolves the subtree at apply time) and `deleteProperty` (refused while any block still references the set). Both authoring shapes are exposed — editing a **shared** set in place, and **clone-and-reassign**. These ops never write a field: a Properties value and an Elemental `CROSS_AREA` would be two sources of truth, and `beamElements` resolves a beam's CROSS_AREA through the sets, so an edit re-renders the beams with no extra wiring.
- **The gesture surface gained its third mode.** The Selection panel's mode toggle is now a Single / Box / **Lasso** segmented track. The lasso places vertices one click at a time (an SVG polygon follows the cursor with vertex dots); clicking the first point or pressing Enter closes the region, Escape cancels, and picks resolve through the SAME region collector the box uses, filtered by the polygon (even-odd `pointInPolygon`, unit-tested for concave regions).
- **Delete the selection as one undoable edit.** The new `deleteEntities` op (Elements/Conditions/Geometries id lists, the Selection panel's **Delete entities** button) is the complement of the selection export, run through the same `restrictToCells` machinery — no second rule: conditions on the surviving region stay, constraints whose nodes all vanish are dropped before orphan cleanup, fields slice to survivors and SubModelParts narrow. `mesh_transform` takes it too.

- **`mesh_select` (MCP)** evaluates the same predicates headlessly and returns the per-kind id lists (capped in the reply, uncapped at `outputPath`), and `mesh_transform` accepts the five property ops plus `createSubModelPartFromSelection` whose `seed` resolves against the ROLLING model at apply time — "select by field, tag properties, group into a part" is a single chained op array. New commands: `kratos.mdpa.propertiesEditor`; the Selection panel rides its toolbar button.

## [4.4.1] - 2026-09-24

### Fixed

- **The windows-latest CI leg went green again.** Run 35977526015 failed three ways there, all memory related: the wasm-heaviest MCP test file aborted a few subtests from its end, `oracleOps.test.js` crashed after all its subtests had already passed, and a test-only child failed to commit a 60 MB heap — system commit exhaustion at `--test-concurrency=4`, not test-content failures. The Windows leg now runs at `--test-concurrency=2`, with the run's measured evidence added to the CI comment.
- **Hot-exit backup deletion is reliable on Windows.** `deleteOpsBackup` fire-and-forgets its delete by contract, but the first unlink can fail with a transient Windows EPERM while Defender still holds a freshly written file, and Node only retries when `maxRetries` is set — so the test's 50 ms wait lost that race. The rm now retries internally (linear backoff, failures still swallowed), and the test polls for deletion with a named-path failure message.
- **`mcpToolsHeavy.test.ts` is a new test file**, the wasm-heaviest tail of `mcpTools.test.ts` (the field ops, `mesh_derive`, the format round trips and `case_evaluate_quantity`), split for the same windows-leg OOM `meshioOpenfoam.test.ts` was split out of `meshio.test.ts` for.

## [4.4.0] - 2026-09-23

### Added

- **Durable, queue-managed case runs over MCP.** `case_run`, `case_status` and `case_stop` accept an optional `requestId`, `ownerId` and `runDirectory`. With them a run executes in a fresh isolated workspace, with the mesh and case state snapshotted there, and a durable receipt is written beside it. Retrying the same `requestId` never dispatches the solve twice, and status and cancellation require the matching `ownerId`, so a caller cannot look up or stop a run it does not own. The run sidecar records the same identity, so the extension and the MCP server report it identically.
- **`case_evaluate_quantity` (MCP).** Evaluates one explicitly selected scalar from a solver result: field, location, component (`scalar`/`x`/`y`/`z`/`magnitude`), region (`global` or a SubModelPart, descendants included), time step, reduction and a required unit. It reuses the parser's existing field and reduction routines and returns a version-1 record bound to the run id and the result file's content revision. Units are never inferred, a missing or non-finite value stays `null`, and the result file is never modified.
- **Solver convergence is recorded, not assumed.** The structural problemtype's `MainKratos.py` now writes one `kkss-convergence-v1.jsonl` record per solution step (`converged`, iteration, time, and the error text if the solve raised). A clean process exit alone is no longer treated as convergence.

### Changed

- **Run is gated on the configured simulation environment.** A host embedding the extension can attach a read-only capability check. The Problemtype section then shows "Checking the configured simulation environment…", disables **Run** with the reason when the environment is unavailable, and refuses to start a direct run with a "Run unavailable" message. Without a check attached, behaviour is unchanged.
- Merged master (4.3.0) into the branch. The new MCP tools sit alongside `mesh_curvature`, `mesh_compare`, `mesh_derive`, `mesh_probe` and `mesh_split`.

## [4.3.0] - 2026-09-23

### Added

- **OpenFOAM multi-region and decomposed cases.** A case with no top-level `constant/polyMesh` but one `constant/<region>/polyMesh` per region now opens with every region merged, each as its own top-level SubModelPart named after the region with its patches as children, and same-named time-directory fields (say, `T` in both `fluid` and `solid`) merged into one field. MCP `mesh_info`/`mesh_convert` take a new `region` argument to read just one region. A decomposed case (`processorN/constant/polyMesh` plus the `*ProcAddressing` files `decomposePar` writes) is reconstructed by meshio++'s own reader, and patch names are recovered from `processor0`'s boundary. Fields under `processorN/<time>/` are not reconstructed, and a diagnostic says so. In-place Save of such a case is still refused, since the writer produces a single `constant/polyMesh`.
- **OpenFOAM field export.** Exporting to OpenFOAM now writes each Elemental field covering every volume cell as `0/<VAR>` (`volScalarField`, `volVectorField` or `volTensorField` by component count), with `zeroGradient` on every patch. A partial or boundary-only field is named and skipped rather than written with invented zeros. `dimensions` is always `[0 0 0 0 0 0 0]`, because the extension carries no physical units for a field.
- **Parallel VTK XML (`.pvtu`/`.pvtp`) opens.** Every piece a `.pvtu`/`.pvtp` names is found and read as one dataset, and ghost cells duplicated at partition seams are dropped by default. MCP `mesh_info`/`mesh_convert` take `piece` (read one piece only) and `dropGhosts` (pass `false` to keep ghosts). These formats are read-only.
- **ParaView collections (`.pvd`) open as a timeline.** A `.pvd` is read natively from its small XML index. Each step's `.vtu`/`.vtp` pieces are merged through the same code as `.vtm`, and the collection's time values drive the timeline bar, Plot over time and `mesh_field_series`. A rewritten piece invalidates the MCP cache and trips the summary gate like any other companion file.
- **VTKHDF (`.vtkhdf`/`.hdf`) time series drive the timeline.** A multi-step VTKHDF file reports distinct time values from its header alone, so it now drives the in-file timeline like Exodus, MED and CGNS, and `mesh_info` answers `metadataOnly` for it.
- **OpenFOAM zones and patch types.** `cellZones`/`faceZones`/`pointZones` are now staged when present and read as named SubModelParts, the same way a named group survives for every other format (their absence — the ordinary case — produces no diagnostic). A recovered boundary patch `type` that needs no extra dictionary key (`wall`/`empty`/`symmetry`/`symmetryPlane`) now round-trips through a write instead of always defaulting to `patch`; a type needing extra keys (`cyclic` and similar) is still downgraded, named in the diagnostic rather than silently changed.
- **FLAC3D (`.f3grid`) named groups read back clean, and face groups read back as Conditions.** meshio++'s own `zone:<name>:<slot>` region-naming convention used to be carried through verbatim (`zone:Inlet:Default`, alongside a redundant per-block group like `zone:Element3D4N:Default`); it now reads back as a plain `Inlet` SubModelPart, folding away the common `Default` slot and keeping a non-default one as `<name> (<slot>)`. FLAC3D's FACE section is structurally 2D-only, so those blocks — previously all read as Elements, the generic meshio-bridge limitation — now read back as Conditions, with SubModelPart membership and any spanning field remapped to match. The reader's own bookkeeping field (`cell_ids`) no longer shows up as a user field. The write side needed no change: a plain SubModelPart name already round-trips.
- **A `.msh` (Gmsh) export names what it silently drops.** A SubModelPart holding only nodes has no cell to carry a Gmsh physical-group tag and never survived an export; it now gets a diagnostic naming it (pointing at `.med`/`.inp`, which keep point-only groups) instead of vanishing with no explanation. Also confirmed, by reading a real export back rather than only checking its declared `$PhysicalNames` text: a SubModelPart sharing any cell with a named block always loses to the block, since a block's own region always covers its full cell set — pinning a claim CLAUDE.md already made but no test had checked.
- **MED's own mesh name, description and units are surfaced.** A `.med` file's `MedInfo` side channel (upstream's own family/units/step metadata) is now requested on read, so a conditional `source` section — `mesh_info`, and matching rows in the sidebar's Information panel — reports the file's own mesh name, description and units (coordinate, time, per-field) when it actually sets them. A lenient MED read's diagnostic also now names the specific constructs it could not represent (e.g. `field 'TEMP' timesteps 2..2`) instead of only saying a lenient read was needed.
- **DOLFIN, TetGen and EnSight Gold are export targets, not just read formats.** They were excluded outright through 4.2.0 — DOLFIN's writer raises on anything but triangles/tetrahedra, and TetGen/EnSight each write a second companion file (`.node`/`.geo`) that nothing checked for before the wasm ran. A new `exportEligibility.ts` refuses cleanly before the write with the actual reason (no representable cells; a mixed mesh keeps its triangles/tetrahedra and warns which blocks are dropped), and the companion mechanism already built for XDMF's `.h5` and OpenFOAM's `constant/polyMesh/` writes the second file for free. Reachable from File ▸ Export, Advanced ▸ Export skin/SubModelPart, and MCP `mesh_convert`/`mesh_transform`'s `outputPath`; **Export partitions…**/**Split mesh…** check eligibility per part/group, so one ineligible part cannot abandon the rest of a batch.

### Changed

- **An export to a format this meshio++ build does not link is refused by name.** Before writing, the resolved writer is checked against the live build's writer list. Previously such a mismatch surfaced as a raw WebAssembly exception from inside the write.
- **meshio++ bumped from 12.0.0 to 15.4.0** (roadmap item 3's Tier 0 step). No breaking JS API changes across the four majors — `readMeshSelective` gained `piece`/`dropGhosts`. Five new format keys are now routed: **`vtkhdf`** (`.vtkhdf`/`.hdf`, read/write, HDF5-backed), **`pcd`**/**`xyz`** (`.pcd`; `.xyz`/`.xyzn`/`.xyzrgb`, read/write, point clouds with no cells), **`lsdyna`** (`.k`/`.key`/`.dyn`, read/write, geometry keywords only) and **`frd`** (`.frd`, read-only, CalculiX results). `.pvd` and `.pvtu`/`.pvtp` are handled separately (see Added); the write-only `gltf`/`glb` keys stay unrouted, since nothing here consumes them (see `mesh_capabilities`' `unroutedReaders`). The transient audit was re-run against 15.4.0: no existing classification changed, and `frd` stays a filename series because its metadata read falls back to a full read.

## [4.2.0] - 2026-09-22

### Added

- **meshio++ surface and volume meshing, adopted in place.** Three new undoable operations in the Remeshing subsection and `mesh_transform`: `surfaceRemesh` (ACVD surface redistribution to an exact vertex count, isotropic / quadric / anisotropic), `volumeMesh` (retetrahedralization of a closed surface or volume on a lattice, boundary optionally written as Conditions) and `optimizeVolume` (2-3 / 3-2 flips and vertex relocation on a fixed node set). meshio++ drops all cell data for them, so a shared cell-identity policy (`cellInheritance.ts`) gives the produced cells a block, property, SubModelPart membership and element-field values: an unchanged tetrahedron is recognised by its node set and keeps its id, and every other cell inherits from the nearest original cell. Each outcome reports counts, smallest angle, manifoldness and the deviation of the new nodes from the original surface; volume meshing states that lattice generation carries no boundary-quality guarantee. Subdivision and agglomeration are deliberately not offered (polyhedral cells have no round trip here).
- **Sample to grid: voxel occupancy and signed-distance volumes.** **Advanced ▸ Sample to grid…** (and `mesh_derive` with `kind: "grid"`, `"voxelize"` or `"sdfVolume"`) samples a surface — or a solid's boundary skin — onto a regular lattice and writes it as a new file: a `VOXEL_OCCUPANCY` field over the cells inside, or an `SDF_DISTANCE` field (negative inside) at every lattice point, dense or as an adaptive octree. The cell count and memory are estimated before anything is allocated, confirmed above five million cells and refused above twenty million. A complete lattice can be written as **`.vti`** straight from meshio++ — the only container that keeps the `sdf:*` header — while a partial voxelization or an octree is refused as `.vti` by name; `grid` needs no input mesh at all. An open surface is sampled with a warning that the sign is unreliable.
- **Simplify surface and a preview level of detail.** **Advanced ▸ Simplify surface…** (and `mesh_derive` with `kind: "decimate"`) writes a simplified copy of a triangle surface through meshio++'s quadric-error edge collapse, by fraction to keep, target face count or maximum error. Boundary and crease vertices are pinned, surviving faces keep their entity ids, property ids and cell-field values (never averaged), SubModelParts are narrowed, and the report states the reduction and the largest collapse error as a share of the bounding-box diagonal; volume cells, quads, higher-order cells and mixed lines/points are refused by name. **View ▸ Level of detail** draws a decimated surface in place of the full layers so a very large mesh stays navigable — the mesh itself is untouched and picking is disabled while it shows.
- **Export partitions, ghost layers and split by component.** **Advanced ▸ Export partitions…** writes the mesh as N per-part files plus a `.partitions.json` manifest, with optional ghost layers: every cell is owned by exactly one part, each part is rebuilt natively from the source cell ids (so ids, kinds, Properties, SubModelParts, fields and constraints survive), ghosts are flagged with `PARTITION_GHOST`, a `Ghost` SubModelPart and `PARTITION_INDEX` (the owner), and the manifest gives interface nodes and imbalance. **Split mesh…** writes one file per connected body, element type or scalar-field value, flagging isolated fragments; a new `markComponents` op writes the component index as a field. New MCP tool **`mesh_split`** covers both (with weights by an elemental field), and `mesh_capabilities` gains a `partitioning` section reporting what the live build can run — the WebAssembly build has no KaHIP, so the cut is a space-filling curve.
- **Export slices, isosurfaces and threshold regions; probe a field along a line.** The Clip dock gains **Export slice…**, and the Field panel's Isosurface and Threshold modes gain **Export isosurface…**, **Export region…** and **Export boundary…**, each writing a real mesh file in any exportable format. A slice or isosurface is cut from the mesh's own cells, carries the interpolated nodal fields and tags every face with the cell it came from (`SOURCE_ENTITY_ID` / `SOURCE_ENTITY_KIND`). A threshold region is a genuine extraction that keeps original ids, groups, fields, Properties and the conditions still on it, and reports the selected share of the volume. New MCP tools **`mesh_derive`** (slice / isosurface / threshold, with normalized windows against an explicit fixed reference range) and **`mesh_probe`** (a nodal field along a polyline, gaps where the path leaves the mesh, optionally across every step of a time series, with CSV output).
- **Compare meshes and fields.** A new operation (`compareField`, sidebar **Fields ▸ Compare with another mesh…**, `mesh_transform`) compares one of the mesh's fields with the same field of another file — by entity id, or by spatial point sampling of the other mesh's nodal field for different discretizations — and writes `<name>_DIFF`, `_ABS` and `_REL` fields, with uncovered entities left as gaps and never compared as 0. A new **`mesh_compare`** MCP tool reports the structural comparison (a verdict, moved nodes, entities only in one mesh or with changed connectivity, block and SubModelPart differences, per-field norms) and can write the difference mesh. The comparison is native, over the models themselves, so it sees ids, entity kinds and SubModelParts that a comparison of meshio++ conversions cannot.
- **Shrinkwrap and Sobolev deformation.** Two new operations (`shrinkwrap`, `sobolevDeform`; sidebar **Smoothing & renumbering**, `mesh_transform`, recipes) that move nodes through meshio++. *Shrinkwrap* projects onto a triangle surface named as a file, a SubModelPart of the mesh or its own skin, with offset, maximum distance, an unclamped blend, `move only` / `keep fixed` parts and an optional `SHRINKWRAP_DISTANCE` field. *Sobolev deformation* low-pass filters a nodal displacement field through the mesh's own finite-element operators and applies it, with pinned parts or boundary, a non-convergence report that keeps the last iterate, and an exact constant-displacement guarantee. Both change only coordinates — pinned nodes stay bit-identical and everything else survives — and both report the volume cells they inverted and the surface cells they folded over, since neither has an inversion guard.
- **Surface curvature.** A new operation (`curvature`, sidebar **Fields ▸ Surface curvature**, `mesh_transform`) writes the discrete mean, Gaussian and (optionally) principal curvature of a triangle/quad surface as nodal fields `CURVATURE_MEAN`, `CURVATURE_GAUSSIAN`, `CURVATURE_K1`/`_K2` and `CURVATURE_AREA`, choosing between the mixed-Voronoi and barycentric dual area and leaving boundary nodes as gaps. It reports the Gauss–Bonnet check for a closed surface and warns when mixed winding makes the sign of the mean curvature unreliable. A new read-only **`mesh_curvature`** MCP tool returns the statistics without writing anything, and the Remesh (MMG) `size = ƒ(h)` mode gains a **Curvature-adaptive surface** preset that computes the curvature first when the mesh has none.
- **Repair surface.** A new undoable operation (`repairSurface`, sidebar **Element order & topology**, `mesh_transform`) that repairs a triangle/quad surface through meshio++'s `repair`: fix inconsistent winding, orient closed components outward, fill bounded holes, split non-manifold vertices and optionally weld. It is the first operation to adopt a meshio++ result in place: untouched entities keep their ids, kinds, property ids, SubModelParts and field values, block names are recovered, and the faces it creates join the source block, are listed in a `Repair_Fill` SubModelPart and carry no invented element values. The message reports the boundary / non-manifold / inconsistent-pair counts before and after.
- **Where a surface is defective, not just how badly.** Advanced ▸ Face normals now outlines hole rims (orange) and non-manifold edges (violet) beside the wound-against-a-neighbour faces, and `mesh_quality` gains a `surfaceDefects` section with the node-id pairs of those edges and the ids of flipped and zero-area faces (capped by the new `defectLimit`, with the true totals beside them).
- **Field management and conditioning.** Four new synchronous operations, reachable from the sidebar (**Manage fields**, **Condition field**), `mesh_transform` and recipes: `renameField`, `keepFields`, `dropFields` and `conditionField` (clamp / normalize / standardize, per component or by magnitude, with an explicit NaN policy and an optional output name). All are native and lossless — sparse coverage, Nodal fixity and global reductions survive — and the conditioning is cross-checked against meshio++'s `dataCondition` in the test suite.
- **Every column of a wide field in the Field panel.** The **Component** selector now lists all components of a Hessian or tensor field, labelled by index like the data table's columns, instead of only X/Y/Z.
- **Foundation for in-place meshio++ operations.** `MeshioModule` now declares the repair, decimation, curvature, shrinkwrap, Sobolev, surface/volume remeshing, grid/voxel/SDF, comparison, slice/isosurface, split, partition and data-conditioning kernels, and `runAdoptingOp` (`adoptOp.ts`) is the shared carry → run → adopt → tidy pipeline for operations that take meshio++'s result as the new mesh: ids, kinds, Properties and SubModelParts survive through carriers, block names are recovered from per-block regions, upstream provenance arrays are dropped, and non-finite rows stay gaps. `mesh_capabilities.fidelity.adoptingOperations` now lists the operations that use it (none yet).

### Fixed

- **Nodal fields mapped onto a remeshed SURFACE were wrong.** The field-transfer that follows an MMG remesh or level-set built triangle barycentric weights from cross-product norms, so every weight was non-negative by construction, containment accepted the first candidate of every bucket, and a surface's nodal field came back scaled by the wrong triangle (a field bounded by 1 read up to 3.96). The weights are now signed. Tetrahedral meshes were never affected.
- **`sdfDistance` with sign `winding` or `none` failed outright.** The wasm spells those `winding-number` and `unsigned`; our option names were passed straight through and the whole operation threw. They are now translated, and every documented sign option is tested.

## [4.1.0] - 2026-09-21

### Changed

- **UI redesign to the CAD-Preview v3 language.** The whole webview chrome now speaks the same design language as CAD-Preview 3.0 (the visual reference for the Kratos preview family): one metric layer (`--ui-*` radii, spacing, elevation, type scale and a 24 px control height, with the older `--ds-*` tokens aliased onto it), one hand-authored line-glyph set (`uiGlyphs`) for chrome, and a rule that `style.css` carries no literal font size, radius or transition. In detail:
  - **Sidebar.** Section headers read chevron · icon tile · title · actions, with only the chevron collapsing a section; Edit's undo / redo / clear moved into its header; the read-only sections (Information and friends) fold into one collapsed **Advanced** card with an "n of m" count; Mesh Modification subsections get a left rail; the sidebar defaults to 272 px with an invisible, keyboard-operable resize sash; Layers rows are 24 px with a quiet selection lift, a round swatch, a mono count and hover-revealed actions.
  - **Menubar and status bar.** The File trigger is CAD's bordered pill (home glyph · label · chevron), and a **document chip** at the right shows the file name, format badge and "N unsaved edits" — a count of the operations that differ from what the file holds, so undoing back to the save point clears it at once. A new full-width **status bar** shows which WASM engines this session has used (meshio++, MMG, Pyodide — inferred from real calls), the node / element / condition counts, the timeline frame and the last Inspect pick. The toast moves to bottom-centre above the dock. New host→webview messages: `documentInfo`, `engineStatus`.
  - **Toolbar and dropdowns.** One floating card of ghost buttons (glyph + label): the plain toggles fill with the accent colour only while on, and the View / Advanced triggers carry a chevron and a quiet lift plus a dot while open. The View, Advanced and File menus share one dropdown behaviour — one open at a time, an outside click dismisses without also orbiting the model, `Esc` closes and returns focus, arrow keys move between items — and clicking a toolbar icon now works.
  - **Navigation dock.** The bottom-centre card is CAD's one-row dock: **reset · fit · zoom out · zoom in**, a **Shaded | Wire** segmented track, an inline **CLIP** group (Off/On, X/Y/Z/Free, position slider and readout) and **Persp/Ortho**, then a **⋯** popover (rotate step and compass, pan, Flip and the Free-normal inputs, scene theme, opacity, Edges, Center on model) and a collapse chevron. It wraps to a second row in a narrow window, every control is keyboard-operable, and **Reset view** is new (default front view, framed; **Fit** frames from the current angle). The toast sits just above the dock's measured height.
  - **Floating panels and controls.** Quality, Field, Inspect, Mesh size, Spheres, Beams, Field integrals, Lighting, Bookmarks, Record, the time-series chart, the data table, the header summary and the find bar are one card recipe (widget surface, 1 px border, 8 px radius, light shadow) with a CAD-style header — an 11 px uppercase title, a hairline and a 24 px glyph close. Panels that anchor to the bottom edge now stop above the dock instead of covering its ends, and the Field panel's five mode toggles wrap under their label instead of overflowing into a horizontal scrollbar. Every input, number field and select is 24 px with the input tokens and a focus-colour border; secondary buttons share one look, with the accent fill only while a toggle is on; 1-of-N pickers (Colour by, Detail, table kind, recorder source and format, the dock's tracks) are CAD's inset segmented track; numeric readouts are monospaced so a changing value never reflows its row.
  - **Timeline bar.** Prev / play-pause / next are ghost glyph buttons (with accessible names) on the status bar's surface; the frame label and fps field are monospaced.
  - **Housekeeping.** The indeterminate progress sweep now respects `prefers-reduced-motion`; the theme guard no longer warns about a missing `--ds-border`; `doc/ui-design-system.md` documents the final radius / type / control recipes; and `src/test/styleTokens.test.ts` pins the token discipline.

## [4.0.7] - 2026-09-19

### Added

- **Distance to the mesh's own exterior skin.** Beside "a second file" and "a SubModelPart", the Variables panel has a new **Distance to mesh skin** method, the standalone *Distance to surface…* form's SubModelPart selector gains a **◆ mesh skin (exterior boundary)** entry, and `mesh_transform`'s `sdfDistance` accepts `"skin": true` (remesh's `expr` mode the equivalent `"distanceSurfaceSkin": true`). The surface is the same boundary File ▸ Export skin… writes, with quads split into triangles so hexahedral meshes work too. A mesh with no volume cells has no skin distinct from itself (every distance would be 0), so that case is a noop with a message rather than a field of zeros.
- **Global (scalar) variables: `min`/`max`/`minAbs`/`maxAbs`/`mean`/`std`/`median`/`sum`/`count`/`q1`/`q3`/`iqr` of any field, usable in every formula.** A new sync `reduceField` op records only the *spec* (`{variable, kind, reduction}`) on `model.globals`; every formula scope (field calculator at all locations, remesh sizing, Variables rows, remesh-form inline validation) recomputes the value from the current fields, so a global can never go stale across crop/refine/merge/remesh/timeline steps — and stays live when scrubbing a time series. Vectors reduce over magnitude; a name colliding with a reserved variable or a field warns but still records. Reached from `mesh_transform`, reported with live values in `mesh_info`, and a first-class Variables method showing its live value in the row.
- **Every Fields operation is now a Variables method, with its form's icon.** The row dropdown offers calculator, average, gradient, Hessian, error estimate, distance, transfer and global reduction — same options as their forms (blank names adopt the host default, so tracking stays exact), and computing from any Field form upserts a prefilled definition row. Transfer rows are nameless launchers reporting how many new fields arrived.
- **The Boundary-layer remesh preset is now driven by globals: `clamp(0.85*mean_h*(abs(d)/maxabs_d), 0.85*min_h, 1.15*max_h)`.** Finest `0.85*min_h` at the wall, growing to `0.85*mean_h` at the farthest node (`1.15*max_h` is only a safety cap, never reached since the mean cannot exceed the maximum): the wall distance is normalized by `maxabs_d`, the largest `|d|` (a global of the distance field itself, not of the mesh size), so `abs(d)/maxabs_d` runs from 0 to 1 and `mean_h` sets the far-field size — mesh-unit-relative at every scale. Picking it now also prepares the Variables section automatically: a `d` row is added idle (its surface stays your call — pick a part or file, then Play), and the missing `mean_h`/`min_h`/`max_h` global rows are added and computed in one batch (writing `NODAL_H` first when absent). `maxabs_d` reduces `d` itself, so it is computed with that batch only when `d` is already on the mesh and is otherwise added idle — press Play on it once `d` exists. Re-picking with everything present is a no-op.

### Fixed

- **The Variables panel's method icons, Browse and delete buttons were nearly invisible.** The TikZ-compiled glyphs (distance, average, Hessian, error estimate, transfer) use a ~60-unit viewBox with sub-unit strokes and were drawn at 12px, i.e. ~0.15px lines; the Browse button also fell back to the browser's light default button, swallowing its white icon. Icons are now 16px with a fixed screen-space stroke and the buttons are styled like the other secondary buttons.
- **`Unknown name "d"` in the Remesh formula after computing `d` in the Variables panel.** The primary cause was a stale install, not the formula scope: several extension versions were installed side by side (`~/.vscode/extensions`), and VS Code activates the *highest version number* — a 4.0.3 packaged from older sources (no Variables panel, `d` gated on an attached distance surface by design) was shadowing the 4.0.2 workspace build that had the fix. `scripts/reinstall-local.sh` now prunes stale versions in *both* install locations (`~/.vscode-server/extensions` and `~/.vscode/extensions`); it previously pruned only the server dir, so desktop reinstalls accumulated stale versions indefinitely. If you still see the old behavior, reload the window (`Developer: Reload Window`) so the fresh build activates.
- **A Variables row could keep reading "Computed." for a field no longer on the mesh.** A timeline step replays history with `skipAsyncOps` (and `sdfDistance` is async), wiping the computed variable while the row kept its label, exactly when the Remesh formula next door correctly reported the name as unknown. (A remesh itself no longer wipes fields — see below.) A `done` row whose field vanishes now drops back to idle with a "press Play to recompute" note on the next model update.
- **A Variables row could read "Computing…" forever when its op produced nothing.** A noop posts no model, so the webview heard nothing at all beyond the host toast. The host now re-posts `opState` even for noops (single op and empty batch alike), and the row settles to an error naming the missing field once the op finishes (guarded so a row is never failed mid-run).
- **The Remesh `d` error named the problem, not the fix.** An `Unknown name "d"` inline error is reworded to say nothing named `d` is on the mesh yet and to compute one first in the Variables section; any other unknown name passes through unchanged.
- **Remesh and level-set now carry data fields onto the new mesh instead of dropping them.** Nodal values are barycentric-interpolated (exact for linear fields, bit-exact on an identical mesh), Elemental/Conditional values come from the containing source cell (sparse sources resolve through the nearest covered cell); the result message names what landed and what (if anything) was dropped with its reason, and a mapping failure degrades to the old drop message rather than failing the run. Deliberately native rather than meshio++'s `conservativeInterpolate`: measured against the live wasm, that engine returns quarter-strength values on boundary nodes (a coplanar boundary face reports "no source overlap", is zero-filled, and poisons the point→cell→point composition) and zeroes cell data on 1D/coplanar boundary cells — wrong by construction on any mesh with boundary Conditions.
- **The Boundary-layer remesh preset produced absurd meshes on any mesh not ~1 unit in size.** Its hardcoded `clamp(0.001 + 0.05*d, 0.001, 0.02)` refined a 5-unit mesh 10× everywhere (6k→59k nodes) and explodes larger ones. It is now mesh-unit-relative — `clamp(0.1*h + 0.5*d, 0.1*h, 2*h)`, ~10× finer than local size at the wall relaxing to twice local size away (measured 6k→3.7k nodes with 4.4× wall density on the same mesh) — and picking it also switches the mode to `size = ƒ(h)`, since the formula means nothing in any other mode.
- **Distance to an edge-only surface failed with a cryptic backend error.** `sdfDistance` (and the remesh distance surface) now refuse a triangle-less surface up front, naming the cell types found — an edge-only 2D wall part can never satisfy meshio++'s triangle requirement.
- **Variables and the Field panel are now one synced field inventory.** Every field on the mesh gets a Variables row — file fields, Field-form outputs, remesh-mapped fields, MCP-made ones — so the two panels can never disagree about what exists. Computing a field from any Field form auto-creates its row, prefilled with that form's inputs where they fully define the computation (formula + location, distance + sign/band); anything without a reconstructible definition renders as a locked tracking row (name, kind, origin, show-on-mesh, delete). Formula rows gained the Field calculator's location picker (Nodal/Elemental/Conditional, with per-location validation scope) and distance rows the Signed-distance form's sign/band; all of it derives from the already-built `applyOp` message through one choke point (`noteFieldFireFromMessage`), so the two UIs cannot disagree. The Field panel badges row-claimed fields (●) with a reveal jump to the row. Deleting a row removes only the row, never the field.

## [4.0.3] - 2026-09-18

### Added

- **A new "Variables" sidebar section for defining and reusing named quantities across the sidebar.** Add a variable, name it, pick a compute **method** — a **formula** over coordinates and existing fields, or the **signed distance** to a surface (a file, or a SubModelPart already in the mesh) — then hit its own **Play** button. This is deliberately UI-only sugar over the already-existing `fieldCalc` and `sdfDistance` ops (no new backend capability, no separate MCP surface: `mesh_transform` already reaches both), rebuilt into a repeatable list (`webview/variablesPanel.ts`) the way the Remesh form's per-part sizing overrides already are. Once a variable is computed it is an ordinary Nodal field, so the extension opens the Field panel automatically, colors the mesh by it (Contour mode), and — the actual point of the feature — makes it immediately usable anywhere ELSE a formula is accepted: the Field calculator already reaches any existing field, and the Remesh `size = ƒ(h)` formula's scope now widens with the mesh's own Nodal fields too (see below), so `d` computed here can drive `clamp(0.001 + 0.05*d, 0.001, 0.02)` in the Remesh form with no separate wiring, and variables can reference each other in turn (define `d` from a distance, then a second variable as a formula over `d`). The Distance-to-file method's own file picker rides the same `pickMeshFile`/`mergeMeshPicked` mechanism every other sidebar file field uses, under a new `variableDistance` target (`src/meshExport.ts`'s `MESH_PICK_TARGETS`).
- **The Remesh `size = ƒ(h)` formula, and the standalone Signed-distance-to-surface form, can now also read the distance surface from a SubModelPart already in the mesh, and the Remesh formula's scope now includes every other existing Nodal field by name.** Previously `sdfDistance` (`src/parser/sdfField.ts`) only accepted an external file (`path`); it now also accepts `part` — a SubModelPart of the SAME model, extracted via `extractSubModelPart` with no file or I/O — mutually exclusive with `path`, mirroring the `distanceSurfacePath`/`distanceSurfacePart` split the Remesh form's own distance picker already has. Separately, `remesh`'s `expr` mode scope (`h`, `x`, `y`, `z`, the whole-mesh `NODAL_H` statistics, and `d` when a distance surface is attached) now ALSO includes every other existing Nodal field on the mesh, by name, in `fieldCalc.ts`'s own scalar/`_x`/`_y`/`_z` naming convention — a field named the same as a reserved variable (`h`/`x`/`y`/`z`/the stats) is always dropped rather than shadowing it, while a field literally named `d` is dropped only when THIS call itself attaches a distance surface (the surface's own meaning wins); otherwise a field named `d` — e.g. one the new Variables panel or `sdfDistance` just computed — is an ordinary variable like any other. `mesh_transform` now builds and runs each `ops` entry ONE AT A TIME against the ROLLING model rather than the mesh as originally opened, which is what lets a `remesh` step reference a field an EARLIER step in the SAME sequence just produced (e.g. `[{"op":"sdfDistance","part":"Skin","output":"d"},{"op":"remesh","mode":"expr","sizeExpr":"clamp(0.1+0.45*d,0.1,0.55)"}]` in one call); the sidebar's own queued-batch path (`opQueue.ts`/`applyBatch`) does not share this chaining across queued steps, only within a single `mesh_transform`/single Play-button call, since `OperationHistory.applyMany` runs pre-built records with no hook to re-derive a later one mid-sequence. `src/parser/sizeExpr.ts` gains `validateSizeExprLenient` (a permissive syntax-only check for `operations.ts`'s recipe-load-time `validateParams`, which is model-free by design and so cannot resolve arbitrary field names — full resolution still happens at replay time) and widens `remeshSizeExprVars`/`parseSizeExpr`/`validateSizeExpr` accordingly; `opRecordFromMessage` gains an optional `model` parameter (threaded from `opApply.ts` and MCP's `mesh_transform`) used only for this widening. `src/mcp/register.ts` (`OPS_HELP`), `CLAUDE.md` and `README.md` updated together.

- `mesh_transform`'s `remesh` op still accepts `distanceSurfacePath`/`distanceSurfacePart` for scripted/recipe use (measures the unsigned distance from every node to a second file or an in-mesh SubModelPart, exposed to the `expr` formula as `d`), but the Remesh (MMG) sidebar form no longer has a dedicated picker for either — see "Changed" below for why.

### Changed

- **The Remesh (MMG) form's own "distance to" file/SubModelPart picker is gone, replaced by a small preset dropdown and the general Variables-panel/field-scope widening above.** Now that any existing Nodal field — including one named `d` from the new Variables panel — is directly usable in the sizing formula, a remesh-specific way to compute a distance was redundant UI: the interactive path is now "compute a variable once (e.g. Distance to surface, named `d`), then reference it here like any other field," rather than a one-off picker duplicated per form. The `expr`-mode block instead offers a **preset** select (`#remesh-preset`) that fills the formula box with a starting point — "Uniform: half the current size (`0.5*h`)" or "Boundary layer (needs a variable named d)" (`clamp(0.001 + 0.05*d, 0.001, 0.02)`, the same formula the old picker used to auto-fill) — always overwriting on pick, since choosing a preset is itself the explicit action (unlike the old auto-fill, which only touched an untouched default). The form's inline validation (`webview/meshMod.ts`'s `validateExprInputs`) now tracks the mesh's own Nodal field names (`remeshFieldVars`, refreshed by `setMeshModFields` on every model/frame message) so a formula referencing a real field — `d` included — is never flagged as an "unknown name" error client-side, matching what the host will actually accept. The backend `distanceSurfacePath`/`distanceSurfacePart` op parameters, the standalone Signed-distance-to-surface form's own `path`/`part` split, and `mesh_transform`'s scripted access are all unaffected — only the Remesh form's redundant picker was removed. `src/webviewChrome.ts`, `webview/meshMod.ts`, `src/meshExport.ts` (`MESH_PICK_TARGETS` drops the now-unused `remesh` target) updated together.

### Fixed

- **The entire Remesh (MMG) form went inert — Apply silently did nothing in ANY mode — on any mesh with no nodal scalar field.** `setMeshModFields`'s `fillNodalSelect("remesh-aniso-variable", ...)` disables every input/select/Apply-button inside `.closest(".edit-form")` when its own field list is empty, as the correct guard for the **anisotropic** mode (which genuinely needs a nodal field to differentiate). But the aniso select shares its ONE outer `.edit-form` with the mode selector, the `expr`-mode formula box and its distance-surface pickers, and the shared Apply button — so "no nodal fields" (true of most freshly-opened meshes, including every `.mdpa` with no written field data) disabled the whole form regardless of which mode was selected, including `expr` mode, which needs no nodal field at all. `fillNodalSelect` gained an optional `scope` parameter, and the `remesh-aniso-variable` call now passes `#remesh-aniso-block` explicitly instead of relying on the default `.closest(".edit-form")`, so only the aniso sub-block's own controls go inert — every other mode's Apply button now works regardless of whether the mesh carries a nodal field. Reproduced and verified end to end via the screenshot harness driving the real compiled `media/webview.js` in headless Chromium: before the fix, `.edit-apply-mmg[data-op="remesh"]` was `disabled` from first render with zero interaction, and clicking it sent nothing; after, selecting `expr` mode + a distance surface and clicking Apply posts the real `applyOp` message.

## [3.29.0] - 2026-09-17

Closes roadmap Tier 1 item 1, "Consolidate the meshio++ adapter" (removed from `doc/roadmap.md`).

### Added

- `src/parser/meshioAdapter.ts`: the shared meshio++ integration/dispatch layer behind every "oracle" operation (`smoothMesh`/`reorderMesh`/`partitionMesh`/`gradientField`/`hessianField`/`errorEstimate`/`sdfField`/`transferField`, plus `fieldIntegrate`/`watertight`) — one preamble, one block-order 1:1 guard, one BigInt64Array-safe flattener, one field-attach postamble, replacing code that had drifted into five different BigInt conversions and two independent copies of the same guard.
- `src/parser/meshioFidelity.ts`: an explicit fidelity adapter replacing the blanket "adopting a meshio++ result is too lossy" prohibition. `modelToMeshio(model, diagnostics, {carriers: true})` opt-in emits `mdpa:id`/`kratos:kind`/`gmsh:physical` carrier arrays (the first and third are meshio++'s own MDPA conventions) plus `propertySets`; `adoptMeshioMesh` reconstructs entity ids/kinds/propertyIds/Properties/constraints/nested SubModelParts from an operation's result and reports exactly what it could and could not retain via a `FidelityReport`. Off by default and never used by ordinary export. No existing operation was converted to adoption — this ships as infrastructure for Tier 2 items that have no oracle form (repair, decimate, slice/isosurface exports, partition export, …).
- `mesh_capabilities` gains a `fidelity` section publishing the carrier inventory, the SubModelPart region prefix, and which model slots the carry/adopt path retains.
- `mesh_extract_submodelpart` and `mesh_extract_skin` now report `warnings`/`diagnostics` like every other write tool; `mesh_convert`/`mesh_transform` gain a `diagnostics` section for read-side parse diagnostics.

### Fixed

- **Every `modelToMeshio` export diagnostic was silently discarded on both the UI and MCP write paths** — the sparse-field zero-fill warning, the cell-data collision rename, the dropped-VTK-cell-type message — because `writers/meshWriter.ts` called `writeMeshioBytes` with an `onWarning` callback but no `diagnostics` array to collect into, so `writeMeshioBytes`'s own `opts.diagnostics ?? []` default threw them away before `onWarning` ever saw them. `mesh_convert`'s `warnings` array (and the equivalent UI post-save notice) now report them.
- `transferField.ts` (the cross-mesh field-transfer operation) used `meshioBlockOrder` with no 1:1 correspondence check against the meshio result — the same hole `partitionMesh.ts`/`errorEstimate.ts` already guarded against — so a target mesh whose blocks fused (two same-named blocks) could silently mislabel cell data past the fused pair. It now shares the same guard.

## [3.28.0] - 2026-09-17

### Fixed

- **Field data could silently arrive empty in the webview for large meshes.** VS Code's extension-host↔webview message transport loses the contents of `FieldData.ids`/`.values` typed arrays once a model carries enough cumulative typed-array volume (many fields, each with one entry per node/element/condition) — the array's type tag survives but its length reads 0. This made the Field panel report a flat `0 → 0` range for fields that genuinely had data, indistinguishable from a real, flat field, on meshes large enough to trigger it. `model.fields` now rides as plain arrays specifically at the `postMessage` boundary (`toWireModel`), leaving the internal typed-array representation — and every other property, including mesh geometry — untouched.
- Selecting a field whose effective range is degenerate (a genuinely constant field, or a user-entered `[min,min]` override) could render the surface an arbitrary, GPU-driver-dependent color instead of a flat one: `vtk.js`'s per-vertex scalar-to-texture-coordinate mapping divides by the range width with no zero guard, producing `NaN` texture coordinates that only some GPUs happen to render sensibly. Field contour, the cut-cap, the mesh-size color overlay, the field-threshold overlay, and quiver/sphere/beam glyph coloring now all bypass texture-based scalar mapping for a degenerate range and paint one deliberate mid-colormap color directly instead — independent of the GPU.
- The in-scene scalar bar's legend range for a degenerate field colormap no longer fans out to a fake `[min, min+1]`, which had corrupted both the legend's own ticks and, via that same widened range, the mapper's actual surface color.
- `webview/meshBuilder.ts`'s boundary-face dedup key packed node ids into 20 bits, silently truncating any id ≥ 1,048,576 and risking corrupted boundary geometry or field-scalar assignment on meshes with large or non-contiguous node ids; the key now spans the full 32-bit range.

### Added

- The Field panel's in-scene scalar bar can be laid out vertically (default, right side) or horizontally ("Cornejo's mode", bottom-center) via two new radio options under "Show scalar bar in scene".
- The Field panel can be minimized to just its header via a new `^` button next to Close, without discarding its settings or the active scene overlay.
- `@meshioplusplus/wasm` updated to `^12.0.0`: `partitionModel`/`transferFieldModel` handle its `BigInt64Array` label/value arrays, MED and CGNS gain native in-file timeline metadata, and `mesh_capabilities` reports live build information.

## [3.27.0] - 2026-09-16

### Added

- Closed the Tier 1 roadmap queue (the `Queued` section is removed). `.vtm` writes back as an index plus one `.vtu` per top-level SubModelPart, with geometry no part claims as an extra `Base` dataset — the round trip that used to flatten to `.vtu`, losing the block structure. MCP parity is free via `mesh_convert`; `.vti`/`.vts`/`.vtr` stay read-only.
- Exporting to `.msh`/`.inp` asks which writer to use (Gmsh / ANSYS / FreeFem, Abaqus / ANSYS) via a QuickPick on every UI export route — File Export, per-part export and Export skin — instead of silently writing the default flavour the way only MCP `mesh_convert`'s explicit `outputFormat` could previously override.
- Split-view captures burn one Field legend per pane instead of dropping them: `compositePaneLegends`/`drawLegendInRect` over the shared `splitLegendPlacements()`, covering screenshots and PNG/video recordings alike, with the global mesh-size coloring keeping one whole-capture legend. Verified end to end by `scripts/screenshots/capture-split-legends.mjs`.

## [3.26.0] - 2026-09-16

### Added

- The Quality, Mesh Size and Field integrals panels can export to CSV: each serializes what it already shows (per-metric aggregates, box-whisker stats, whole-mesh plus per-region rows) and saves it through a new `menuExportAnalysis` message, reusing the time-series saver. Id lists over 100 arrive truncated with a trailer; counts stay whole.
- A dedicated MCP Server guide page (`doc/guide/mcp.md`) with the full 22-tool table, linked from the top nav, the sidebar and the eight guide pages that pointed at pages with no MCP content.
- The window tour rewritten as three tables (toolbar, View ▾, Advanced ▾) so all nine menu-only features are visible to a reader and Inspect is documented; the Grid and Screenshot sections name their View-menu homes.

## [3.25.0] - 2026-09-16

### Added

- Closed the Tier 1 roadmap queue. An OpenFOAM case packs into a problem archive: `collectProblemFiles` walks the case tree (marker plus `constant/polyMesh/`) instead of refusing `.foam` by name, via the existing `problem_pack` / `problem_unpack` surface.
- A merged-in file's `Properties` survive a merge: `mdpaWriter.ts` emits `Properties` from the model instead of copying the base file's source text verbatim, and `mergeMesh.ts` rebases incoming property ids in their own id space with `from→to` diagnostics. Properties an operation dropped are named and omitted rather than copied stale.
- OpenFOAM patch names round-trip through a write: with no upstream `OpenFoamInfo` binding at meshio++ 10.21.1, names are recovered locally onto the written companions from the model's leaf SubModelParts (coordinate-matched, regrouped contiguous, types defaulting to `patch`). The in-place-save refusal stays, since zones, patch types and time directories still do not survive.

## [3.24.0] - 2026-09-10

### Fixed

- **Fixed the `v3.23.0` release build**, which failed at the `vsce package` step ([run 34517036013](https://github.com/loumalouomega/VSCode-MDPA-Preview/actions/runs/34517036013)): Dependabot's `@types/vscode` bump to `^1.136.0` arrived without a matching `engines.vscode`, which `vsce` refuses to package (`@types/vscode` must not declare a newer API surface than the extension's own declared minimum VS Code version). `engines.vscode` is now `^1.136.0` to match — the same packaging-metadata fix as `3.6.1`. No functional change. A regression test now pins the invariant (`engines.vscode` must cover `@types/vscode`), so the next such bump fails CI on its own PR instead of on the release tag.

## [3.23.0] - 2026-09-10

### Fixed

- Dependency-only security release: `hono` to 4.13.7 and `js-yaml` to 4.3.2, resolving four Dependabot alerts (CVE-2026-84375, CVE-2026-84365, CVE-2026-84364, CVE-2026-84363).

## [3.22.0] - 2026-09-10

### Added

- Filename-based timelines for STL, OBJ, PLY and meshio-backed formats without an in-file timeline. Playback, live discovery, Plot over time, sequence packing and MCP share the same eligibility rules and per-frame readers.
- A live-WASM temporal audit with genuine multi-step MED, CGNS, Tecplot, Gmsh and EnSight fixtures plus H5M time-indexed tags. No additional in-file formats qualify in meshio++ 10.20.2; existing timelines are unchanged.

### Fixed

- Filename subpart merging preserves root-file groups, resolves sparse node IDs and keeps root Elements, Conditions and Geometries in their own ID spaces.
- Packing non-VTK series uses native field parsing and companion-file readers.

## [3.21.0] - 2026-09-07

### Added

- **A finished solve can become one file.** Kratos writes one mesh per step, so a run is a directory of hundreds of files that have to be kept, copied and opened together. **Pack Results Into One File…** — on the right-click menu of any finished run in **Kratos Runs**, and in the palette for the series you have open — combines them into a single XDMF time series. The step numbers from the filenames become the time axis, so a `_0_2`/`_0_4`/`_0_6` series packs to times 2, 4 and 6 rather than 0, 1, 2, and **the packed file re-opens here as a timeline**: you can scrub it exactly as you scrubbed the directory. It streams one step at a time, so a 200-step run costs one step of memory rather than all of them, and it can be cancelled. Note this is not the File menu's **Export as ▸ XDMF**, which writes the frame you are looking at; this writes every step. Two things are refused rather than half-done: a lone file or a format that already carries its own steps (there is nothing to combine), and a series whose mesh changes between steps — an XDMF series carries one grid for every step, so the message names the step where the size changed. Also available to agents as the `mesh_pack_series` MCP tool.

## [3.20.0] - 2026-09-07

### Added

- **A level-set split can now keep your mesh's own structure.** Splitting a mesh along an isosurface used to throw away everything that identified it: MMG rewrites every cell to its own inside/outside references, so the result was two `MMG_Domain_*` blocks and every original block name and SubModelPart membership was gone. **Keep materials** puts each split cell back into its **original block** and its **original SubModelParts**, and carries the side on the generated `MMG_Domain_Inside` / `MMG_Domain_Outside` parts instead — so a part like `Inlet` survives the cut and both sides stay separately selectable. It is off by default, because turning it on changes the shape of the output and a saved recipe should keep replaying to what it produced when it was recorded. **No-split blocks / parts** name materials the level set must leave uncut.
- **Parasitic components can be cleaned up.** A level-set split — especially the `Signed distance` → `Level-set split` chain the extension can now generate for itself — tends to leave small detached blobs behind. **rmc** deletes components below a volume fraction of the mesh, and **base references** delete any split domain that does not touch a named boundary, which is the topological version of the same cleanup. Both are available from the sidebar and over MCP through `mesh_transform`.

## [3.19.0] - 2026-09-07

### Added

- **Refine where the error is.** The error estimator has been writing an `ERROR_MARKED` field that nothing could act on, and Refine could only split the whole mesh. Refine now takes a **where**: the whole mesh as before, the cells a per-cell field marks (defaulting to the estimator's own output), or a SubModelPart. Selected cells split fully and their neighbours get the smallest partial split that keeps the mesh conforming, so **the result has no hanging nodes** — the refined region blends into the coarse one instead of leaving a seam a solver would reject. Selective refinement is triangles and tetrahedra only; a quad, hex or wedge mesh is refused by name and pointed at Simplexify, and boundary lines and triangles follow the volume they bound automatically. Available from the sidebar and over MCP through `mesh_transform`.

### Fixed

- **The error estimator wrote unusable rows for every block after the first.** `Error estimate` lays its per-cell result back onto the mesh block by block, but indexed the entity ids with one counter running across *all* blocks — so on any mesh with more than one block (Elements beside Conditions is the ordinary shape) every cell past the first block got a row keyed to id `0`, which Kratos never issues. Nothing complained: the Field panel simply showed nothing there, and both `ERROR_INDICATOR` and `ERROR_MARKED` were affected. It went unnoticed because every test fixture was single-block.
- **A block that cannot be refined no longer gains hanging nodes in silence.** A pyramid sitting against a hex was passed over while its neighbours split, quietly leaving nodes inside its edges. Any cell that shares a refined edge now stops the operation by name and points at Simplexify.
- **A re-read no longer moves the camera on a mesh with no edits**, while preserving it on one with edits — an asymmetry nobody chose, and most visible when a running solver appends a time step.
- **A redo that has quietly become impossible now says so.** Redoing an operation that no longer applies to a file that changed underneath it used to advance the history silently, leaving the row looking applied and writing the operation into saved recipes despite it having changed nothing.

## [3.18.1] - 2026-09-07

- **Undoing every operation no longer lets a re-parse destroy them.** Both previews chose between "this is a new file" and "this is a re-read of the same one" by looking at the *cursor*, so with everything undone the history looked empty — and any re-read (a solver appending a step, Reload from disk, one arrow-key on a VTK timeline) took the new-file path, which resets the whole stack. The rows stayed on screen offering *"Redo up to this step"* for operations that no longer existed. A re-read of the same document now always keeps the stack, so the redo the sidebar offers is a redo you can take. (It is session state, though: the operations you have *applied* are what get saved and restored, and that is unchanged.)
- **The same fix closes a sharper one.** A file re-read that queued behind the header summary's **Open full mesh anyway** restore re-ran as a "new file" and wiped the entire just-restored operation recipe — applied operations included — while the tab still showed as unsaved.
- **Opening a left-hand panel now closes the one it would have covered.** Quality, Mesh size, Spheres, Beams and Field integrals all dock to the same corner and are opaque, so opening one hid another completely while the hidden one's button still looked pressed. Only the panel is dismissed — sphere and beam glyphs keep rendering, and closing those panels yourself still turns them off as before.
- **The Field panel scrolls instead of running off the screen.** It was the one floating panel with no height limit, and the one that grows without bound — the five modes stack and Isosurface draws a slider per value, up to twenty — so with several active the lower controls became unreachable.
- **Palette commands say something when there is no preview open.** Reset Camera, Toggle Node IDs, Compute Mesh Quality, Field Visualization, Spheres, Beams, Mesh Size, Screenshot and Find Entity all did nothing at all from a cold window — no panel, no error, no clue — while every File-menu command already explained itself. Find Entity was the worst: it asked for an entity type and an ID first, then discarded the answer.
- **Six features gained a Command Palette entry**: Face Normals, Field Integrals, Data Table, Lighting, Camera Bookmarks and Record were reachable only from the Advanced or View dropdown. A test now fails if a future menu entry ships without one.

## [3.18.0] - 2026-09-06

Mesh edits are now unsaved work that VS Code protects, instead of state that disappeared with the tab.

- **Applying an operation marks the preview tab unsaved.** Both previews were read-only custom editors, so nothing told VS Code there was anything to save: closing a tab after twenty minutes of remeshing, cropping and field-calculator work discarded the whole history silently — no dot, no prompt, nothing to undo back to. They are now full custom editors, so the tab gets the dirty dot, the "save changes?" prompt on close, and hot exit: a window closed with edits pending brings them back when it reopens. What is stored for hot exit is the operation recipe — the same JSON **Save operations…** writes — not a copy of the mesh, so it stays cheap on a multi-gigabyte file.
- **`Ctrl+Z` / `Ctrl+Shift+Z` undo and redo in a preview.** Undo lived only on the sidebar buttons while the extension rebound `Ctrl+S`, `Ctrl+O` and `Ctrl+E` in the same place, so the keys most people reached for did nothing. They drive the same history the buttons do. Also **Kratos Mesh: Undo / Redo Mesh Operation** in the Command Palette.
- **A refused save no longer clears the marker.** Saving in place can decline — an OpenFOAM case, a format with no writer, or a dismissed overwrite confirmation — and each of those paths returned quietly. Routed through the editor lifecycle unchanged, that would have reported success and cleared the dot on a file nothing had written. The save path now reports whether it wrote, and the tab stays marked when it did not.
- **A preview never auto-saves.** Being a real editor means `files.autoSave` now applies to it, and that would be actively harmful: saving re-serialises the whole mesh over the source file, and the overwrite warning is a one-time gate, so after the first acceptance every edit would silently rewrite the file you opened — one second after clicking an operation to see what it does. Automatic saves are refused and the tab simply stays marked as unsaved; `Ctrl+S` and **File ▸ Save** are unaffected. The new `kratos.preview.autoSave` setting opts back in.
- The marker is a deliberate latch: it clears on a save or **File ▸ Revert File** (which drops every operation and re-reads from disk), not on undoing back to zero. Scrubbing a VTK time series is not an edit and never marks anything unsaved.

Two claims this project was making without evidence are now measured:

- **OpenFOAM zone files really are ignored by the reader.** The diagnostic said so on the strength of a file existing on disk, while the staging code only ever handed the reader five filenames — so a zone file never reached it and the claim could not have been checked. Handing the reader one directly changes nothing about the result, which is now pinned by a test (along with a second one establishing that the staged directory is the one the reader opens, since otherwise the two are indistinguishable).
- **The `windows-latest` CI leg now exercises the stop path it exists for.** Its stop tests were skipped there and asserted POSIX-shaped facts Windows cannot report; three of the skips did not even return, so their bodies ran unreported. The portable claim — the process really is gone — is now asserted on both platforms, the signal's name only where signals are real, and `ci.yml` states what the leg does and does not cover.

## [3.17.1] - 2026-09-06

Four silent-correctness fixes. None of them threw, and none was visible in the mesh — which is why each now ships with the test that would have caught it.

- **Refine and Simplexify no longer scramble field values and SubModelPart membership across entity kinds.** Elements, Conditions and Geometries each have their own id numbering, so an `Element 1` beside a `Condition 1` is what every Kratos mesh looks like — and both operations kept one parent→children table keyed by the bare number, so whichever block was processed last won. Refining a mesh gave the element's elemental data and its SubModelPart membership to the *condition's* children, and the element's real children lost their values. Geometry membership was not updated at all, so a part kept only the first child of each geometry it contained.

- **`kratos.run.stopOnWindowClose: false` now actually keeps a solve running.** The setting was consulted when starting a run but not when closing the window, so every live solve was killed regardless — and then recorded as "orphaned", a status meaning *we do not know what happened*, for a process the extension had just terminated. A run left alive this way now also writes its output to `<name>.kratosrun.log` rather than the Output panel, because that panel's pipes die with the window and would take the solver with them.

- **Large multi-file meshes are sized and cached by every file they are read from.** The header-summary threshold and the MCP model cache both looked only at the file you opened. For a GiD pair, a tetgen pair, an EnSight case or an XDMF whose data lives in a sibling `.h5`, that file can be a few kilobytes beside gigabytes of mesh — so a huge mesh never triggered the summary, and a rewritten companion was never noticed, serving a stale model indefinitely.

- **Partition, Error estimate and Transfer field no longer attach values to the wrong cells** when a mesh contains two blocks with the same name — which is what Merge mesh routinely produces. The blocks were being fused on the way to the mesh library while the extension still counted them separately.

## [3.17.0] - 2026-09-06

- **OpenFOAM cases can now be opened, not just exported.** Open a case's `.foam` marker — the empty file ParaView uses, which this extension already writes on export — and its `constant/polyMesh/` loads: volume cells as Elements, boundary faces as Conditions, and **one named SubModelPart per boundary patch**. Those names (`inlet`, `outlet`, `movingWall`) do not survive the mesh library, which returns the patches as anonymous numeric tags, so they are recovered by reading `constant/polyMesh/boundary` directly — without them a case's boundary is one unnamed surface and no boundary condition can be assigned to it.

  Cases written with `writeCompression on` are decompressed on the way in, and the preview watches `constant/polyMesh/`, so re-running `blockMesh` or `snappyHexMesh` refreshes the view in place.

  What is **not** read is reported rather than silently dropped: time-directory fields (a case opens as geometry only), zones, moving-mesh `<time>/polyMesh`, multi-region and decomposed (`processor*/`) cases.

  **Saving a case in place is refused.** The file you open is a 0-byte marker while the mesh is in sibling files, so saving "the file" would rewrite the real `constant/polyMesh/` — collapsing every patch name into the single `defaultFaces` the writer synthesizes. Export and Save As write a new case directory instead, and exporting into the same directory under a different `.foam` name is refused for the same reason.

- **Fixed: an XDMF that keeps its data in a subdirectory now opens.** A `<DataItem>` referencing `data/beam.h5` — which ParaView writes — was silently dropped, so the file opened without its heavy arrays or failed outright. The staging filesystem could not hold a nested path before; it can now.

## [3.16.0] - 2026-09-06

- **A very large mesh now opens as a header summary instead of hanging the window.** Above `kratos.preview.summaryThresholdMb` (default **250 MB**; set it to `0` to always load the full mesh) the preview reports what is *in* the file — node and cell counts, entity blocks, nodal/cell/field variable names, regions, time steps — with one button, **Open full mesh anyway**, that loads it for real. That choice sticks for as long as the tab is open.

  It covers **every supported format**, and says what the answer cost rather than implying it was free, because that differs enormously: VTK XML, legacy VTK, PLY, binary STL and `.vtm` need only a bounded prefix (a binary STL reads 84 bytes whatever its size); `.mdpa`, `.obj` and ASCII STL are streamed once without building anything — `.mdpa` declares no counts anywhere, so there is no header to read, and the saving is the arrays and the model rather than the I/O; the meshio++ formats are read whole because their readers are.

  The card also names what a format genuinely *cannot* report — bounds are never computed, and cell types are not in a VTK XML header — so a missing number is never mistaken for a zero.

  A file that grows past the threshold while you watch a solve will not flip into a summary, and a summarized file will not silently become a full parse on the next write.

- **`mesh_info` gained `summary: true`** — the same report, headless, for every supported format, with `cost` and `bytesRead` saying what it took. Distinct from `metadataOnly`, whose stricter meshio++ header-only contract is unchanged.

## [3.15.2] - 2026-09-06

- **GiD postprocess files now show their timeline, and a results file a solver is still writing refreshes the preview in place.** A `case.post.msh` / `.post.res` / `.post.bin` / `.post.h5` opened as a single static frame with no timeline bar, no play/scrub/step and no field-series plot ("This file has no time series to plot."), and no file watcher at all — despite the steps being discoverable and the behaviour being documented. The preview resolved the file's format with a last-dot split, which reads `case.post.msh` as `.msh` (**gmsh**, a different format), so it matched neither timeline list; the compound-aware resolver the rest of the codebase uses was simply not reached here. Exodus time series were unaffected.

  The three-way choice — steps inside one file, steps across sibling files, or no timeline — is now one pure function that the preview and the headless series scan share, so the two cannot drift apart again, and it is unit-tested where the previous spelling could not be. A GiD ascii pair also watches **both** halves, since the steps are appended to the `.post.res` while the open tab is usually the `.post.msh`; opening either half gives the same timeline.

## [3.15.1] - 2026-09-04

- **Fixed the Kratos sidebar's Recent Meshes description on Windows.** The `~`-abbreviated folder path compared against `path.sep` (a backslash), while the underlying path could carry forward slashes — the abbreviation silently failed rather than shortening. No effect on the mesh itself.

## [3.15.0] - 2026-09-04

- **Open the extension from a Kratos sidebar, without opening a file first — replacing the minimal "Kratos" Explorer view added in 3.13.0.** That view offered two links (Open Mesh File…, Load Problem (zip)…) in the Explorer; it is retired in favor of a dedicated **Kratos** icon in the activity bar, which is a superset in the same place a reader would look for it first.

  The panel offers **Open Mesh File…**, **Load Problem…**, and **Open Empty Preview**, which brings up the viewer itself over an empty viewport for when you want the tool up before choosing a mesh; opening a file from it hands over to the ordinary preview. Below the buttons, **Recent Meshes** lists the last ten meshes you opened, newest first — click to reopen, with an inline **✕** to forget one and a title-bar button to clear the list. Meshes that have since been moved or deleted drop off by themselves.

  **Kratos Runs** now appears in this panel as well as in the Explorer, so a running solve can be watched without leaving it.

## [3.14.4] - 2026-09-04

- **SubModelPart layers now draw the nodes that are isolated within the part, and mesh edge lines can be toggled off globally.** A node used somewhere in the main mesh but by no cell of a given SubModelPart was invisible when that part was isolated with the main mesh hidden — the global isolated-nodes highlight only sees whole-model connectivity. Each part layer now folds its own isolated nodes in as point cells (new pure helper `findIsolatedNodeIdsInScope`), so they follow the part's visibility and opacity with no extra outline row; node-only parts keep their existing rendering. Separately, a global **Edges** switch (View ▾ menu + the nav card's Display group, on by default) hides the darkened cell edges on every mesh layer — faces and edges share one alpha, so a transparent mesh kept reading as a wire cage with no way to turn the edges off. Point-only layers stay edge-free regardless.

## [3.14.2] - 2026-09-04

- **`mesh_info` can now report a file header without parsing the mesh.** `metadataOnly: true` returns counts, block shapes, data-array names, regions, bbox and time values straight from meshio++'s `readMetadata` — available only for the formats whose reader stays header-only (`.xdmf`/`.xmf`, `.msh`, the GiD `.post.*` set, measured per format against the live build), and refused with a message anywhere else rather than served at header price: Exodus, MED, CGNS and the rest fall back to a full read, so a "fast" path for them would cost the same as parsing. Regions come back empty and the bbox is omitted on every native header path (upstream maps neither there), and the fast path bypasses the model cache in both directions so a summary never shadows a parsed model.

## [3.14.1] - 2026-09-04

- **CI now also runs on `windows-latest`.** A graceful Windows stop via Ctrl+Break (`GenerateConsoleCtrlEvent` through inbox PowerShell) was tried and reverted after the first real run on this leg: rather than failing soft as anticipated, the break escaped its intended process group under the nested console chain a `run:` step actually spawns and froze the whole CI job — a correctness risk beyond CI, since the same mechanism could disrupt an end user's own console session. Stopping a run on Windows remains an immediate terminate, same as before (no graceful rung there — see `doc/roadmap.md` Tier 1 item 1 for a possible next attempt).

## [3.14.0] - 2026-09-04

- **Remesh (MMG) can now freeze entities, bound sizes per part, and adapt anisotropically.** Three long-queued remeshing-depth items (roadmap Tier 2), all capability already compiled into the bundled MMG WASM — no new dependency. A **Frozen entities & local sizes** block in the Remesh form names whole EntityBlocks or SubModelPart subtrees MMG must leave bit-identical (a coupled or contact surface another code owns), and assigns per-block / per-part `hmin`/`hmax`/`hausd` bounds ("nothing smaller than 2 mm in the boundary layer, whatever the formula says") — both ride the same block+SubModelPart reference table the harvest regroups by, and both are remesh-only. A fifth mode, **anisotropic**, differentiates a scalar nodal field twice inline and assembles a clamped positive-definite tensor metric from its Hessian ("adapt the mesh to the curvature of this solution": fine across a boundary layer, coarse along it). All three reach `mesh_transform`, saved recipes and the worker-thread progress/cancel UI.

## [3.13.0] - 2026-09-04

- **Node-only SubModelParts are now previewable, and isolated nodes highlight automatically.** A SubModelPart containing only nodes (no elements, conditions or geometries) previously rendered as near-invisible 6px points; such layers now draw at the same prominent point size as the quadratic mid-nodes overlay. On top of that, every node referenced by no cell connectivity — SubModelPart listing does not count — gets an automatic, on-by-default orange highlight under a new **Diagnostics → Isolated nodes** outline section, plus a warn-styled **Isolated nodes** row in the Information panel. `mesh_info` (MCP) reports the same set as a conditional `isolatedNodes` section (`count` plus the `ids`, capped at 1000).

- **New Kratos entry view in the Explorer.** With nothing open there was no way to reach the extension from the side bar; the always-visible **Kratos** section now offers **Open Mesh File…** and **Load Problem (zip)…**, reusing the existing commands.
## [3.12.0] - 2026-09-03

- **Constraints are now read as real entities, so editing a mesh keeps them correct.** The previous release stopped `Begin Constraints` blocks (Kratos master/slave constraints) from being thrown away on Save, by carrying the original text through unchanged. That text names nodes by id, so it went stale the moment anything renumbered or removed a node — and all the extension could do was warn you.

  Constraints are now parsed, and every operation that touches nodes maintains them. **Renumber** relabels a constraint's master and slave columns along with everything else, and compacts the constraint ids themselves — the `SubModelPartConstraints` lists follow. **Merge nodes** welds the columns, and drops a constraint that welding turned into a node tied to itself. **Crop**, **Linearize** and deleting a SubModelPart drop the constraints whose nodes are gone. **Merge mesh** carries a second file's constraints in with their own ids and node references shifted. Cleaning up orphan nodes no longer deletes a node that only a constraint refers to. Each of these says what it did.

  Because they come from the model rather than from the original file, **Save As** and every export now keep constraints even when there is no source file to copy from — which was impossible before.

  A row in a shape this extension does not recognise is kept exactly as written rather than dropped or guessed at, so an unusual constraint type still round-trips; operations that cannot maintain such a row say so instead of renumbering around it.

- **Fixed: exporting a SubModelPart no longer writes the whole file's constraints into it.** Exporting one part wrote every `Begin Constraints` block of the parent mesh into a file containing a fraction of its nodes. Extracting a part now takes only the constraints that belong to it. The same applied to **Export skin**, which listed constraint ids while defining none.

- **A saved file that names a constraint it does not define now tells you.** This is a file Kratos cannot read back, and until constraints were parsed there was nothing to check it against.

- `mesh_info` (MCP) reports a `constraints` section for an `.mdpa` that declares any — per block its name, variables, row count and id range — plus the constraint ids a SubModelPart lists that no block defines. Every SubModelPart in the tree now reports a constraint count alongside its other counts.

## [3.11.1] - 2026-09-02

- **Fixed: saving an `.mdpa` that declares constraints no longer throws them away.** A `Begin Constraints` block (Kratos master/slave constraints) was read only as a line count and was never written back — while the `SubModelPartConstraints` lists that *reference* it still were. So **File ▸ Save** and **Save As** produced a file naming constraints it no longer contained, which is not a mesh Kratos can read back. The same applied to `mesh_transform` writing over its input.

  Constraints are now carried through verbatim, and placed after the nodes and the elements rather than at the top of the file, because Kratos resolves a constraint's master and slave columns against nodes it has already read.

  Verbatim text is keyed by node id, so the two ways that keying can go stale are now reported instead of being silent: saving tells you if node ids the constraints were written against are no longer in the mesh, and **Renumber** tells you it has just invalidated them. Neither blocks the save — a file that keeps its constraints is better than one that quietly dropped them — and the complete fix, reading constraints as real entities so edits can maintain them, is queued as the top of the roadmap.

- **Exporting a field that covers only part of the mesh now says so.** A cell field defined on some elements but not others is written as `0` in the gaps, and a `0` there cannot be told from a real value when the file is read back. The Exodus attribute path already avoided this for scalars; a vector never could. Either way the export now names the field and how much of the mesh it actually covered.

- The **Mesh Size** and **Beams** panels are now reachable from the Command Palette, like every other panel already was.

- Security: pinned the build's transitive `qs`, `browserslist` and `fast-uri`, and the documentation site's `nanoid`, past published advisories. `npm audit` reports no vulnerabilities in either package.

## [3.11.0] - 2026-09-02

- **Each split-view pane gets its own field settings and its own clip plane.** Until now a pane had only its own camera: layers, fields and the clip were global, so four panes were four viewpoints of one picture. Now the **Field panel and the Clip controls act on the focused pane**, so you can put DISPLACEMENT beside VELOCITY, a contour beside an isosurface, or a clipped section beside the whole model — each with its own variable, component, colormap, colour range, threshold, deformation and scalar bar.

  The panel names the pane it is editing (**Pane 2 of 4**) and offers **Copy to all panes** when you want them to agree again. Splitting seeds every new pane from the one you were working in and then lets them diverge, exactly as it already did for the camera.

  What stays shared is deliberate: which layers exist and their visibility, colours, opacity and display mode, plus the mesh-size, sphere, beam and face-normal overlays. Those are edited from one outline tree and one panel apiece; the ask was different *fields*, not different *layer sets*.

  Geometry is still built once and shared. Each pane wraps it in its own view of it rather than a copy, so switching layouts is as instant as before.

- **Fixed: "acts on the pane you last touched" was not true for anything you reached with the mouse.** The focused pane was read live from vtk.js's poked renderer, which is reset the moment the pointer leaves the canvas — so **Reset**, **Frame**, the navigation card and the keyboard view shortcuts quietly acted on the first pane rather than the outlined one, while the outline itself kept pointing at the right pane. The focus is now latched when you press or release inside a pane and holds until the next time you do, which is also what makes the per-pane panels usable at all.

- The Field panel's legend is burned into a screenshot in the single-pane layout only: panes can now colour by different fields, and one legend drawn in a corner would be describing the wrong ones. In a split, tick **Show scalar bar in scene** — that legend lives in each pane and is already part of the capture.

## [3.10.0] - 2026-08-29

- **Start and stop Kratos runs from an MCP client** — `case_run` and `case_stop`, completing the loop `case_status` began. All three meet the editor on the same `<stem>.kratosrun.json` file beside the mesh, so a run started on either side is visible from both, and **Show output** in the Kratos Runs view opens an agent-started run's log.

  The MCP server cannot *own* a solver — its stdout is the protocol channel and it exits with its client — so `case_run` always starts one **detached**, with its output appended to `<stem>.kratosrun.log`. It outlives the server. The case files are regenerated first by default, because a stale ProjectParameters.json solves the wrong problem silently.

  `waitSeconds` (default 10) is how long the call waits for the exit. A short case returns its exit code; a long one returns `running` with the pid and the log path and keeps solving, which is a handoff rather than a failure — the only timeout that can apply belongs to the client, and the server cannot see it. Poll `case_status`, which will read `detached` for the same run that `case_run` called `running`: it has only a pid, and pids are reused, so it will not claim more than it can verify.

  `case_stop` escalates SIGINT → SIGTERM → SIGKILL and says which rung worked. The SIGINT rung matters: it is what lets python close its last result file instead of truncating it. It records the stop before signalling, so the run reads *cancelled* rather than *failed*.

- **Stopping an adopted run is now graceful.** A run adopted from a sidecar after a window reload was terminated immediately, skipping the SIGINT rung that lets the solver shut down cleanly. It now uses the same ladder every other stop uses.

- Fixed: a stop requested in the editor latched only in memory, so the intent never reached the status file. And a run started in one place could silently overwrite the status record of a run started in another, destroying the only note of its pid and leaving it running, unlistable and unstoppable; the existing confirmation prompt now covers that case too.

## [3.9.0] - 2026-08-29

- **Beam / line-element rendering.** Advanced ▸ **Beams…** draws line elements as real tubes sized by their cross-section, instead of the fixed-width screen polylines that made a 6 mm tie rod and a 600 mm girder look identical at every zoom. The radius is the circular-equivalent `sqrt(A / π)` of the `CROSS_AREA` in the cell's own `Properties` block — resolved **per cell**, since repeated `Begin Elements` blocks merge into one layer that routinely holds members on several properties — falling back to an `ElementalData CROSS_AREA` field and then to a suggested constant. Thickness multiplies the radius only, never the length, so a member never detaches from its end nodes; tessellation and colour-by-section are there too, and the tubes follow the deformed-shape warp.

  A line cell is also the shape a 2D **boundary** takes, so the rendering only enables itself on real evidence: the section must be a genuine `CROSS_AREA`, and only *Elements* count towards enabling it — a `LineCondition2D2N` skin that shares a structural part's property id never flips it on by itself. A mesh with no sections at all (an imported wireframe, a fluid skin) keeps drawing as plain lines. Draw line conditions deliberately with **Line conditions**. Tubes are circular: a section area cannot orient a non-circular profile.

- **`Begin Properties` values are parsed.** Previously the extension kept only a label and a line count for a Properties block. It now reads the values — scalars, booleans, `[3] (…)` vectors, `[3,3] ((…),(…))` matrices and nested `Begin Table` blocks — and an unrecognised value (a constitutive-law name, for instance) is kept verbatim rather than dropped. `mesh_info` reports them as a `properties` section, alongside a new `beams` section for meshes with line cells. Saving is unchanged: Properties are still copied through verbatim, so the round-trip stays lossless.

  Two malformed-file behaviours are now explicit rather than accidental: a `Begin Properties` with no readable id is reported and skipped instead of silently shadowing the real `Properties 0`, and a duplicate id keeps the first block rather than letting a later empty one blank it. A `Begin Table` or `Begin SubModelPart` nested inside a Properties block is no longer leaked into the model — the latter previously became a genuine, phantom SubModelPart.

- New example `example/MDPA/portal_frame.mdpa` — a frame of beams, trusses and a line condition with mixed sections, showing all of the above at once.

## [3.8.0] - 2026-08-29

- **Split view.** View ▾ ▸ **Layout** puts the mesh in 1, 2 or 4 viewports at once — side by side, stacked, or a quad — each with its own camera, so you can watch the front and the top simultaneously or keep an overview beside a zoomed-in detail. It costs cameras, not geometry: every pane draws the SAME `vtkActor` instances, verified against vtk.js's own `ViewNode._renderableChildMap`, so switching to four panes is instant even on a large mesh. Only the camera is per-pane — layers, fields, clip and display mode stay shared, a deliberate scope (per-pane fields is a separate, larger, still-queued roadmap item). Node ID labels are refused outside a single pane rather than drawn over the wrong viewport.

- **Run manager** (**Kratos Runs** in the Explorer). Running a case used to be fire-and-forget: the terminal handle was dropped on the floor, two panels on same-named meshes in different folders could fight over one terminal, and the status line was never updated again once a solve started. Runs are now spawned as tracked child processes with a real exit code, appear in a **Kratos Runs** view with live progress read from `vtk_output/`, can be stopped from there (SIGINT → SIGTERM → SIGKILL, so python's finalizers close the last result file instead of truncating it), and outlive the preview panel that started them. A run started in the editor and one read by an agent through the new `case_status` MCP tool agree through the same `<stem>.kratosrun.json` file beside the mesh. `kratos.run.launchMode: "terminal"` keeps the old interactive terminal for anyone who wants a prompt instead.

- **Record the viewport as a video or a PNG sequence.** View ▾ ▸ **Record…** captures either a camera turntable (any mesh, `.mdpa` included) or a playthrough of a VTK time series, saved as a WebM video or as numbered PNG frames (with the exact `ffmpeg` command to turn those into an mp4, since this Chromium cannot encode H.264 itself). Pane separators are drawn into the capture in a split view, and the loading overlay no longer blanks a frame mid-recording.

- **A brand mark on the loading overlay.** The full-screen loading screen now shows a small turning wireframe mark above its progress bar, so there is something on screen saying the extension is alive even when the host cannot yet report a total size (previously the bar just sat at 0%). The motion is slow, single-axis and disabled under `prefers-reduced-motion: reduce`.

## [3.7.0] - 2026-08-29

- **Data table view**, with CSV and XLSX export. Advanced ▸ **Data table…** shows every node, element, condition or geometry as a row of plain values — coordinates or block+connectivity, optional SubModelPart membership, and every field defined there. A vector field splits into `NAME_X`/`_Y`/`_Z` columns (a 9-component Hessian into `NAME_0..NAME_8` — the naming rule is shared, not truncated, so nothing is silently dropped). The panel paginates at 100 000 rows before it virtualizes the visible window, since a single scroll spacer sized to a multi-million-row mesh would exceed the browser's own maximum layout height and make the tail of the mesh unreachable. Clicking a row highlights and frames the entity in the 3D view. **CSV** and **XLSX** always export the whole table, never just the visible page — CSV is streamed with no size limit, XLSX is capped at Excel's own worksheet limit and reports what it had to leave out. Coordinates export at their true 32-bit float precision rather than the doubled-precision noise a naive conversion produces. Also reachable from the Command Palette and as the `mesh_export_table` MCP tool, the first tool that reports field *values* rather than metadata.
- **Plot a field value over time.** From the **Inspect** panel, click a node or element in a VTK time series and a new **Plot over time** button charts that entity's value across every step — the bulk counterpart of Inspect's own single-step, single-click answer. The scan runs in the extension host, not the preview: the viewer only ever holds one frame, so charting from it would mean stepping the whole timeline and rebuilding the scene once per step just to read one number. Progress is reported per step and the scan can be cancelled without losing what was already read. A step where the variable is missing or the entity is absent leaves a genuine break in the line rather than a value interpolated across it, and the two causes are reported separately since they have different fixes; a mesh that changes size mid-series is flagged, since the id may no longer be the same entity after that point. Edit operations applied in the sidebar are *not* replayed per step (that would cost roughly what scrubbing the timeline by hand costs), and the panel says so when any are applied rather than letting the plotted values silently disagree with what Inspect shows. Clicking a point on the chart jumps the 3D view to that step; **CSV** exports the series. Also reachable headlessly as the `mesh_field_series` MCP tool, which discovers a sibling `<prefix>_<rank>_<step>` or in-file (Exodus/GiD) series from a single file path exactly as the preview does.

## [3.6.1] - 2026-08-28

- **Fixed the `v3.6.0` release build**, which failed at the `vsce package` step ([run 33189202342](https://github.com/loumalouomega/VSCode-MDPA-Preview/actions/runs/33189202342)): a merge from `origin/master` brought in Dependabot's `@types/vscode` bump to `^1.134.0` without a matching `engines.vscode`, which `vsce` refuses to package (`@types/vscode` must not declare a newer API surface than the extension's own declared minimum VS Code version). `engines.vscode` is now `^1.134.0` to match. No functional change — the type-only dependency bump introduced no new API usage; this is a packaging-metadata fix.

## [3.6.0] - 2026-08-28

- **Updated `@meshioplusplus/wasm` to 10.20.2** (from the 9.22.0 the tree was actually running — `package-lock.json` said 10.0.0 and `node_modules` said 9.22.0, so nothing here had ever executed against a 10.x artifact). The upgrade needed no call-site changes at all: v10.0.0 is a version-*number* bump only, and every function this extension already called is byte-identical in signature across the whole window. The version-stamped fidelity notes in `CLAUDE.md`, `README.md` and the parser docblocks were re-measured against the live artifact rather than merely re-dated — including the gmsh `$PhysicalNames` export gap, which is **still open** at 10.20.2 and is now pinned by a test, so a future upstream fix fails loudly instead of leaving a stale note. The new upstream `vti` format is deliberately *not* routed: reading `.vti` is our own parser's, and upstream's writer raises on anything but a dense lattice. Provenance became on-by-default upstream in 10.17.0; measured across the jump it only rewrites the banner comment these formats already carried (`.msh`/`.mesh`/`.unv`/`.su2` are byte-identical), and a test now pins that it stays a comment rather than becoming a structural block.
- **GiD postprocess files open and export** (`.post.msh` + `.post.res`, `.post.bin`, `.post.h5`). GiD is Kratos's reference pre/post-processor, so its results now open directly in the preview — geometry, nodal and elemental fields, and **multi-step time series** driving the same timeline bar a Kratos VTK output series does. Opening either half of the ascii pair finds the other. Export offers the ascii flavour under **Solvers**, and writes both files: the `.post.res` half rides the same companion mechanism that already carries XDMF's `.h5` and OpenFOAM's `polyMesh/` tree, so the writer layer needed no change at all.
- **Compound extensions are resolved longest-suffix-first.** GiD forced this and it was a real trap: `case.post.msh`, `case.msh` and `case.post` are *three different formats* (GiD, Gmsh, PERMAS), and the plain last-dot extension a path yields for the first of those is `.msh` — so a GiD file was silently handed to the Gmsh reader. A single `meshExtname` helper is now the one authority for "which format is this path?" at every dispatch site, with a matching `meshStem` so a stem is the whole name minus the whole extension.
- **ODT smoothing** (`smooth`, `method: "odt"`). A third smoothing method aimed at a different goal from the other two: Taubin and Laplacian smooth a *surface*, while ODT moves each free interior vertex to the volume-weighted average of its incident tetrahedra's circumcenters, raising element **quality** — the one to run before a solve. Tetrahedra-only, and it says so by name rather than quietly doing nothing.
- **Field Hessian** (new operation). The second derivative of a scalar nodal field, as its nine flattened components. A field that is at most linear has an exactly zero Hessian on any mesh — the one shape-independent guarantee, and what the tests assert.
- **Error estimate** (new operation). The Zienkiewicz-Zhu recovery-based indicator, per cell, with optional marking (absolute / fraction / Dörfler) into a second 0/1 field that the Field panel's threshold mode can isolate directly. A field the mesh represents exactly has zero error, so a near-zero result is good news rather than a failure.
- **Distance to surface** (new operation). The signed distance from every node to a surface mesh picked from disk, negative inside. It pairs with the existing **Level-set split (MMG)**, which could already cut a mesh along the isosurface of a nodal field but had no way to obtain one from an imported geometry: the two together are "cut this mesh along that surface".
- **Transfer fields** (new operation). Mass-preserving transfer of another mesh's fields onto this one — over the shared region the measure-weighted total is conserved, which pointwise interpolation does not guarantee. Two behaviours are surfaced rather than hidden: nodal data travels by a cell round trip and is therefore *smoothed* rather than resampled, and an array whose entity count no longer matches is dropped **and named** instead of being scattered onto the wrong elements.
- **Watertightness** now appears on the **Face normals** status line and in the `mesh_quality` MCP tool: boundary edges (holes), non-manifold edges, inconsistently wound face pairs and zero-area faces. The existing native check is *relative* — it finds faces wound against each other but cannot tell you the surface is open — and these are counts rather than a pass/fail, because three boundary edges is a pinhole and three thousand is a surface that was never closed.
- **Field integrals** (new Advanced-menu panel + `mesh_field_integrate` MCP tool). The cell-measure-weighted total and mean of every cell field, for the whole mesh and per named region — which here means per entity block and per SubModelPart, so "the total mass of this part" needs no slicing. Regions overlap rather than partition, so their totals need not sum to the whole-mesh row; that is stated in the panel itself.
- The sidebar's mesh-file picker now carries which form asked for it, so the two new single-file forms cannot land their pick in the multi-select Merge mesh field.

## [3.5.0] - 2026-08-06

- **Combine operations into one apply** ([#13](https://github.com/loumalouomega/VSCode-MDPA-Preview/issues/13)). Every sidebar operation used to apply the moment its Apply button was clicked — one click, one history row, one toast, and a second operation fired while the first was still running was rejected outright rather than queued.
  - **New "Queue operations for one apply"** checkbox in the Edit section. While it's checked, every Apply button in the sidebar — Edit's transform forms and every Mesh Modification form — stages its operation into a list instead of running it immediately, with a short summary and a ✕ to drop a staged step. Build up a sequence from as many different forms as you like, then **Apply queued steps** runs them all in order under one progress bar.
  - **Each queued step still lands as its own independently undoable history entry** — queuing only saves the clicks, it does not change how steps are recorded. Undo peels them off one at a time, exactly as before.
  - **A queue that stops early keeps whatever already succeeded.** Cancelling, or a genuine failure partway through, does not roll back the steps that already ran — the toast reports how far it got.
  - Internally, `OperationHistory` gained `applyMany` — a small loop over the existing `applyNew`, so nothing about how a single operation is recorded had to change. The in-flight guard and apply/progress/rerender logic that used to be duplicated verbatim in both preview providers is now one shared module (`src/opApply.ts`), which the new batch handler needed anyway.
  - No MCP changes were needed — `mesh_transform`'s `ops`/`recipePath` array already applies several operations in one call; this brings the interactive UI up to the same capability.

## [3.4.0] - 2026-08-05

- **Combine meshes, with renumbering** ([#25](https://github.com/loumalouomega/VSCode-MDPA-Preview/issues/25)). Merging existed but was binary; renumbering did not exist at all.
  - **New `Renumber` operation** — compacts ids into a gapless run, the natural cleanup after a **Crop**, a **Merge mesh** or a **Remove orphan nodes**, each of which leaves holes behind. Elements, Conditions and Geometries are numbered **independently**, which is what Kratos means: an `Element 1` beside a `Condition 1` is correct, not a collision. Connectivity, SubModelPart membership and every field record follow their ids automatically. Coordinates, property ids and constraint ids are deliberately left alone, and the operation says how many of the last two it left rather than passing over them silently.
  - **`Reorder` and `Renumber` are different things, and the docs said otherwise.** `Reorder` permutes *storage order* and every node keeps its own id — which is exactly why SubModelParts and fields survive it untouched. Four places described it as renumbering the ids. Corrected; running Reorder then Renumber is the full RCM renumbering.
  - **Merge mesh now takes several files at once.** Pick any number in the Browse dialog and they merge in one operation: one pass of id offsetting, one weld across every seam instead of one per file, one entry in the history to undo. Each source is wrapped in its own SubModelPart named after its file, so you can still frame, export or delete one of them; give the operation a **name** and that becomes their shared parent instead.
  - Ids are now offset **per kind**, so elements continue the element run and conditions the condition run rather than both jumping past a shared maximum.
  - **Four defects fixed in merging**, all of which produced a quietly wrong model:
    - A merged-in child SubModelPart kept its old path, so it was addressed as `Inlet` while living under `MergedMesh` — unreachable from the outline, from Find, and from any operation targeting a part.
    - Constraint ids were never offset, so a merged file's constraint 7 collided with yours.
    - Nodal fixity flags were kept at their original length beside a doubled id list.
    - Both meshes' diagnostics were discarded.
  - **Fidelity losses are now reported instead of silent**: a merged file's `Properties` blocks cannot be carried over (only their line counts are parsed) so its cells' property ids resolve against your mesh's Properties, and a field that disagrees on component count between the two meshes is skipped rather than added as a second entry under the same name.
  - Both operations are reachable headless through the `mesh_transform` MCP tool. Recipes written before Merge mesh became multi-file still load unchanged.

## [3.3.0] - 2026-08-05

- **Reorganize SubModelParts** ([#12](https://github.com/loumalouomega/VSCode-MDPA-Preview/issues/12)). Only rename and delete existed; the tree itself could not be edited. Five new operations, each undoable, replayable in a recipe and reachable from `mesh_transform`: `createSubModelPart`, `moveSubModelPart`, `mergeSubModelParts`, `addSubModelPartEntities` and `removeSubModelPartEntities`.
  - **The parent/child subset rule is now maintained rather than ignored.** Kratos requires a child's entities to be a subset of its parent's, and nothing in this codebase enforced, checked or even mentioned it. These operations keep it true the way Kratos itself does, measured against `kratos/sources/model_part.cpp`: adding an entity to a part also adds it to every **ancestor** (`ModelPart::AddNode` calls the parent's first, line 297) and removing one also removes it from every **descendant** (`RemoveNode` loops over the sub model parts, lines 439-440). Move and merge propagate upward for the same reason. The invariant therefore holds by construction, and each operation reports how many ids it propagated so the knock-on effect is visible instead of silent.
  - **UI**: every SubModelPart row gains an organize button — *New child* (an inline name field, no native prompt), *Move under*, *Merge into* and *Edit membership* (a kind selector plus an id-list field accepting ranges, e.g. `1,2,5-10`). Destinations that cannot work (the part itself, or anything in its own subtree) are not offered rather than offered and refused.
  - Removing an entity from a part changes **membership only** — the node or element itself stays in the mesh.

## [3.2.0] - 2026-08-05

- **Reload from disk — and applied operations now survive a re-parse.** Filed as a missing button ([#10](https://github.com/loumalouomega/VSCode-MDPA-Preview/issues/10)); the button was the small half. `OperationHistory.setBase` cleared the op stack, the cursor and the MMG snapshot map, and it ran on *every* parse — so an external file change, or merely pressing the timeline arrow once, silently discarded every edit with no prompt and nothing to undo back to.
  - **`rebase` beside `setBase`.** `setBase` still resets, but only for a genuinely new document; every re-parse path now rebases (keeping ops and cursor, dropping the snapshots, which were computed against the old base) and replays the stack onto the new contents.
  - **File ▸ Reload from disk**, the **Kratos Mesh: Reload from Disk** command and `Ctrl+Alt+R`.
  - **An operation that no longer applies is kept and marked**, not dropped, and the ops after it still run. There is deliberately no "failed" state: a real failure and a legitimate nothing-to-do both come back as a noop, so the row shows `no effect` with the operation's own message as its tooltip rather than claiming a distinction the layer below cannot make.
  - **Stepping a VTK time series skips the expensive operations.** Geometric edits follow you from frame to frame; MMG remesh, level-set split, smooth, reorder, partition, merge and field gradient are marked `skipped` instead of re-running on every arrow-key press. A new **Re-apply skipped operations** button runs them on the current frame.
- **The operation history is now testable, and tested.** The class used no `vscode` yet sat outside the test build, so the entire stateful layer — where this defect lived — had zero coverage. It moved to a pure `src/parser/opHistoryCore.ts` with the vscode glue (recipe dialogs, the replay progress notification) left in `src/opHistory.ts`, mirroring the `whatsNewCore.ts` split.
- **Watcher fixes** around the same code:
  - The VTK directory watcher is genuinely debounced (its handler was named `scheduleRediscover` and scheduled nothing), and a discovery that arrives mid-parse is now **queued instead of dropped** — a solver writing a burst of step files could previously have its final state simply missed.
  - The MDPA watcher handles `onDidDelete` (an atomic save is delete-then-create), and re-parses on **saving the `.mdpa` in a text editor** rather than waiting for a later disk flush.

## [3.1.0] - 2026-08-05

- **meshio++ upgraded from 9.9.0 to 9.22.0** — fourteen minor versions. Three capabilities reach the extension, and every version-pinned format claim in the codebase was re-measured against the new build rather than assumed:
  - **OpenFOAM export.** `.foam` joins File ▸ Export ▸ Solvers. It is the one format that writes a *directory*: the chosen `.foam` path becomes a 0-byte marker and the mesh lands in `constant/polyMesh/` beside it (`points`, `faces`, `owner`, `neighbour`, `boundary`). A companion file's name is therefore a relative path rather than a basename, and both callers create the intermediate folders. Export-only, with the single synthesized `defaultFaces` patch `blockMesh` itself produces.
  - **Polyhedral meshes open.** A CGNS `NGON_n`/`NFACE_n`, MED `POE` or VTU `VTK_POLYHEDRON` file used to open EMPTY — ragged cell blocks were diagnosed and skipped. They are now split into tetrahedra for display, fanning each face about its corner average so the decomposition fills the original cell exactly even when its faces are non-planar, deduplicating shared faces so neighbouring cells do not tear apart, and orienting every tetrahedron positively. Nodal fields are interpolated at the invented apex nodes and cell data is replicated to the children. The same path fixes VTK_POLYHEDRON in our own `.vtu` reader, which previously staged such a cell as a meaningless n-node blob because its shape lives in the `faces`/`faceoffsets` arrays. Polygonal (1-level ragged) blocks now simply draw, via the existing polygon normalization.
  - **Field gradient.** A new mesh operation — the gradient, divergence or curl of a nodal field — in the Mesh Modification sidebar's Fields group and as a `mesh_transform` op. Green-Gauss (exact for a linear field on any cell) or least-squares. Cells that cannot be differentiated come back `NaN` rather than approximated, and both that count and any least-squares fallbacks are reported instead of leaving a part-`NaN` field looking clean. An elemental field is piecewise constant, so it is refused by name and pointed at Average field.
  - **cgnslib is now compiled into the WASM build**, making ADF-backed containers and the CGNS 3.x section layout readable for the first time. Pinned by a test, since a build that silently dropped it would still read everything meshio++ writes itself.
  - Re-measured and unchanged: MED and Abaqus still carry SubModelParts out as families/sets, Exodus still round-trips block names but no node or side sets, and **gmsh still writes no `$PhysicalNames`**, so `.msh` export still carries no groups. The DOLFIN, TetGen and EnSight write exclusions all still hold for their original reasons.
  - The bundled `.wasm` grows by roughly 1.2 MB across both variants.

## [3.0.0] - 2026-07-31

- **Unified UI with the sibling CAD-Preview extension.** The interface adopts the shared design language documented in the new `doc/ui-design-system.md`, materialised as `webview/design-system.css` — a token/base layer written so CAD-Preview and KKSS can adopt the identical file verbatim. No functionality changed; this is a visual/interaction convergence:
  - **Toolbar and File buttons are solid primary pills** (the reference's signature look); an enabled mode (Pan, Wireframe, Cut Plane, Grid, Find, Inspect, …) now shows as an info-tinted fill with a focus outline instead of a filled blue button, so "mode on" and "option selected" read differently, as in CAD-Preview. The scene-theme picker restyles as an input control.
  - **Sidebar becomes a distinct column** (`sideBar-*` theme tokens) with CAD-Preview's section-header typography and text chevrons (`▾`/`▸`).
  - **Dropdown menus share one recipe** (File, Advanced, per-part export/info/opacity popovers): radius-5 panels, menu tokens, selection-coloured hover, 6×12 item padding, and a reserved tick column for checkable items (Parallel Projection).
  - **Navigation card matches the reference view-controls bar**: 24 px filled D-pad/zoom/view cells, the rotate step as a filled segment row, `⌄`/`⌃` collapse chevrons, uppercase group captions.
  - **Orientation cube** adopts the reference uniform blue faces, white bold labels and matching RGB axis arrows.
  - **One floating-panel chrome** (Quality/Mesh Size/Spheres/Field/Inspect/Lighting/Bookmarks): widget surface + border with no drop shadows (shadows are now exclusive to menus), a single header/close recipe, and every slider restyled to the shared 3 px-track/round-thumb recipe.
  - The message line becomes a status pill; typography/radii/spacing normalise to the reference scale throughout.



- **Upgraded to meshio++ 9.9.0** (from 9.8.0). The release closes the shapeless-data-boundary bug that was behind most of the extension's remaining format workarounds — a vector field crossed into the WebAssembly module as a flat array with no notion of its width, so an `(n, 3)` field arrived as `(3n, 1)` — and every consequence of that is fixed here:
  - **MED (Salome) is now an export format**, not read-only. The blocker was exactly the above: any mesh carrying a vector field (which a real Kratos mesh nearly always does) wrote without complaint and then could not be read back. Re-measured against the Kratos fixture that used to fail — the vector field round-trips, and **SubModelParts now survive an MED export as MED families**
  - **CGNS export no longer silently drops every field.** Point and cell data now round-trip through CGNS `FlowSolution` nodes, vectors included (CGNS has no component concept, so a vector is split into sibling scalars and rejoined on read). Note CGNS still writes no cell data for a mesh that mixes dimensions (tets plus boundary triangles, say), since there is nowhere to put it
  - **Exodus export keeps much more**: any elemental/conditional data that is not a per-element attribute is now written as an Exodus element variable (vectors included) instead of being dropped, and **element block names round-trip** — a re-opened export shows `Element3D4N` rather than the anonymous `Block 0` it used to. Genuine SubModelParts still do not survive an Exodus export (the writer emits no node sets or side sets); use `.mdpa`, `.vtu` or now `.med` when the grouping matters
  - **A real Salome/Code_Aster MED file opens.** Files using MED features the strict reader declines (field units, non-default time-step keys, named profiles) previously failed outright, because the fallback reader that covers them exists only in meshio++'s Python bindings. Such a file is now retried with a lenient read, which gets through it and skips only the individual constructs that cannot be represented
- **SubModelParts now survive an export to the formats that model named groups.** The extension previously never wrote its grouping out at all: `.med` gets MED families, `.inp` gets real `*NSET`/`*ELSET` set definitions, and every mesh block keeps its own name in `.exo`. Each mesh block is also kept as a separate block on export rather than being merged with same-shaped blocks, so an `Elements` and a `Conditions` block of the same cell type no longer fuse into one. (Measured while doing this and worth knowing: a `.msh` (Gmsh 4.1) export still carries no groups — meshio++ writes no `$PhysicalNames` for a mesh that did not come from Gmsh.)
- **Fixed: a spurious diagnostic on every Exodus file.** meshio++ 9.9.0 attaches the time of the step it read to every Exodus mesh, which the extension reported as dropped data the user never wrote.

## [2.9.1] - 2026-07-30

- **Upgraded to meshio++ 9.8.0** (from 9.7.0). No new formats — this is a correctness release for two the extension already exposed:
  - **CGNS export actually produces a readable file now.** Earlier builds wrote only the *first* tetrahedral block they found and left empty element sections for everything else, so exporting any other mesh — every surface mesh, every hexahedral mesh, every multi-block Kratos model — silently produced a `.cgns` file that no tool could read back, including this extension's own reader. meshio++ 9.8.0 rewrites CGNS as a genuine CGNS/SIDS-compliant subset: every cell type up to `hexahedron27` is written, each mesh block keeps its own element section in order, and the result is readable by cgnslib/ParaView/VTK. Files written by older versions (and by upstream `meshio`) still open, via a legacy-layout fallback. Note that CGNS carries geometry and topology only — no field data of any kind — so export to `.vtu`/`.mdpa` if you need the fields
  - **MED (Salome) remains read-only, but for a narrower reason.** 9.8.0 removed the blocker that made MED export impossible for essentially every Kratos mesh — a model with two cell blocks of the *same* type (routine here) used to be rejected outright, before field data even entered the picture — and multiple scalar fields now write and read back correctly. What still fails is any **vector** field: it writes without error but cannot be read back. Since a real Kratos mesh almost always carries one, MED stays excluded from the export list rather than shipping as a writer that fails on the common case
- **Fixed inaccurate format documentation** found while verifying the above: the notes claimed CGNS round-trips scalar and vector fields (it carries no field data at all) and misdescribed why MED export was disabled. Both now state what was actually measured against the shipped WebAssembly build

## [2.9.0] - 2026-07-29

- **Field visualization power-ups**: the Field panel's Contour/Isosurface now support an editable and lockable **color range** (with a reset-to-data button), an optional **log scale**, and **discrete color bands** (5/10/20) — all three transform the same colormap stops shown in the legend, the 3D coloring, and the new in-scene scalar bar together. Vector fields gain a **component selector** (Magnitude/X/Y/Z) for Contour/Isosurface/Threshold (Quiver stays magnitude). The colormap list grows from 4 to 12 (added Plasma, Inferno, Magma, Cividis, Turbo, Blue-Orange, Spectral, HSV). **Isosurface** now takes a count spinner and shows multiple independently-draggable iso values at once instead of a single slider. A new **"Show scalar bar in scene"** toggle renders a real `vtkScalarBarActor` legend that (unlike the panel's own legend) is captured by the Screenshot button; when it's off, a screenshot instead composites a legend onto the captured image automatically.
- **New Field mode: Threshold** — shows only the Elements/Conditions whose value falls inside an editable `[min, max]` window, with an all-nodes-in-range vs. any-node-in-range rule for nodal fields. Combines with Contour to color the surviving cells, or stands alone to isolate a region.
- **New: Inspect** (`Inspect` toolbar button) — click any node, element, or condition on the mesh to see its id, block, SubModelPart membership, and every field value defined at it, with no id needed up front (unlike Find). A **Measure** sub-mode inside the panel draws a line between two clicked nodes and reports the distance and Δx/Δy/Δz.
- **Cut Plane gains an oblique "Free" mode**: type an arbitrary normal vector (X/Y/Z) instead of only picking an axis preset, for a cut plane at any angle. The slider, flip, and field-colored cap all generalize to it.
- **Per-layer opacity**: hovering any outline row (a mesh block or a SubModelPart) reveals a small button that opens a live 0–100% opacity slider for that layer.
- **New Advanced-menu rendering-quality controls**: **Parallel Projection** toggles the camera between perspective and orthographic; **Lighting…** exposes global specular/ambient/diffuse sliders and a backface-culling toggle (useful for spotting an inverted shell element from the inside); **Camera Bookmarks…** saves and restores named views for the session, with a JSON textarea to copy a view out or paste one in for sharing across sessions. Standard axis-aligned views are now one keypress away — `1`–`6` for ±X/±Y/±Z, `i` for an isometric corner view — reusing the same snap logic as clicking a face of the orientation cube.
- The main toolbar and the Cut Plane panel markup are now single shared constants (`src/webviewChrome.ts`) consumed by both the `.mdpa` and mesh previews and the screenshot-documentation harness, instead of three copies that could silently drift.
- **Upgraded to meshio++ 9.7.0** (from 9.3.0). **Gmsh MSH 4.1 files are now actually readable**: every real Gmsh-written 4.1 file starts with a `$Entities` section that earlier builds rejected on sight, so in practice no real 4.1 file could be opened at all — `$Entities` is also where 4.1 records physical-group membership, so upgrading also means 4.1 files now get their named groups as SubModelParts. **MED (Salome) gains named regions** (`*FAS`/`*GRO` families), which flow through the same SubModelPart pipeline as every other format's named groups.

## [2.8.0] - 2026-07-28

- **10 new mesh operations** in the **Mesh Modification** sidebar, `mesh_transform` and the `mergeMesh` file picker's `mesh_extract_skin`/`kratos.mesh.exportSkin` sibling — a survey of what the bundled meshio++ WASM offers, kept native wherever the extension already does the job (`transform`, `clean`, `convertCells "elevate"`, `attachQuality`, `stats`, `isosurface`, `split by regions` and `dataInfo` were all ruled out that way):
  - **Smooth** (Taubin/Laplacian, with boundary/feature pinning and an inversion guard), **Reorder** (RCM bandwidth reduction, or Morton/Hilbert space-filling curves), and **Partition** (space-filling-curve domain decomposition into an Elemental `PARTITION_INDEX`, optionally with per-part SubModelParts) all use meshio++ strictly as an **oracle**: it computes a result whose shape survives losslessly (moved coordinates, a node permutation, a label array), which is then applied onto the extension's own mesh — its SubModelParts, ids, entity kinds and material assignments are never round-tripped through meshio++'s own (and, verified while researching this, quite lossy) mesh representation
  - **Refine** (uniform tri/quad/tet/hex/wedge/line subdivision, up to 4 levels, with exact field interpolation and no hanging nodes), **Quadratic → Linear** (the missing inverse of Convert Linear → Quadratic), **Simplexify** (hex/wedge/pyramid/quad → tets/triangles), **Crop** (bounding box or plane, keep-all/keep-any), **Field calculator** + **nodal ↔ elemental averaging** (a safe formula evaluator over coordinates and existing fields — never `eval`), and **Merge mesh** (append another mesh file's nodes/cells with id offsetting and an optional coincident-node weld) are implemented natively, reusing primitives the extension already had (edge/face tables, block/field slicing, the MMG-sizing expression evaluator) rather than repairing a lossy round-trip
  - Smooth/Reorder/Partition/Merge mesh run asynchronously with the same inline progress bar and play/stop cancel button as MMG remeshing; the rest apply instantly. Every operation joins the same undoable history, JSON recipe, and `mesh_transform` MCP tool as the original op set
  - **Advanced ▸ Export skin…** (+ the `mesh_extract_skin` MCP tool) extracts the boundary of a mesh's volume cells as a standalone surface mesh — a native boundary-face walk, so SubModelParts survive it (narrowed to node membership), unlike meshio++'s own surface/skin extractors which drop every region
- **Documentation**: every new operation now has its own worked screenshot in the [Mesh Editing guide](https://loumalouomega.github.io/VSCode-MDPA-Preview/guide/mesh-editing) — for the geometric ones a before/after pair in a single view, for the field-producing ones the result coloured by the variable they create, each next to the form showing the exact parameters that produced it
- **Mesh Modification, reorganized into subcategories**: with the additions above the section had grown to fourteen flat items. It is now six collapsible groups — **Element order & topology**, **Remeshing (MMG)**, **Smoothing & renumbering**, **Selection & combination**, **Fields**, **Sphere elements** — each collapsed by default, so the section reads as a short list of categories rather than a long scroll of forms
- **Toolbar cleanup**: **Mesh Size** moved from its own toolbar button into the **Advanced** menu (alongside Spheres…, Face normals and Export skin…), and the **Advanced** button itself moved to sit right after **Find**, next to **Screenshot** — the toolbar no longer grows a dedicated button for every analysis panel
- **Fixed: a popup-only Advanced-menu action's "active" highlight never worked** — `Mesh Size`'s (and, latently, `Spheres`') active-state toggle queried `#toolbar button[data-action="…"]`, but a menu item lives in the `#advanced-popup` sibling, not inside `#toolbar`, so the query always matched nothing. Both now query `[data-action="…"]` unscoped
- **Fixed: `mergeMesh`'s file picker couldn't actually merge a `.mdpa` file** — its own dialog lists `.mdpa` first, but the op read the second file through the mesh-format dispatcher that deliberately excludes `.mdpa` (parsed natively everywhere else in the extension), so picking the single most likely file silently no-opped with "Unsupported mesh file extension"

## [2.7.0] - 2026-07-27

- **SPHERE / particle element support** ([#63](https://github.com/loumalouomega/VSCode-MDPA-Preview/issues/63)): an Exodus file written by a peridynamics or DEM code failed to open outright with `Exodus: unknown element type SPHERE` — on a type meshio++ had mapped correctly all along. The cause was the *encoding*: [NetCDF.jl](https://github.com/JuliaGeo/NetCDF.jl), which PeriLab and other Julia solvers write Exodus with, counts the C string's terminating NUL in the `elem_type` attribute's length, so the value arrived as the 7 characters `"SPHERE\0"` and matched no key — and the NUL was invisible in the error message too. Fixed in meshio++ 9.3.0
  - **Particles now render as spheres.** A one-node element has no extent, so it used to draw as a fixed-size screen point that told you nothing about the discretization. The new **Spheres** toolbar button draws real sphere glyphs scaled in model space: they grow as you zoom, and neighbouring particles visibly touch or do not. A mesh carrying a `RADIUS` field switches to them automatically
  - **A radius where the file has none.** Most particle files declare no radius at all — the file from the issue has 504 `SPHERE` elements and not one Exodus attribute. The panel suggests one (half the median nearest-neighbour spacing, so a regular lattice renders as spheres that just touch) and draws every particle at it. Ordinary point clouds are left alone
  - **The radius is editable and it persists.** **Set element radius** is a normal undoable mesh operation — set an absolute value (creating the field), or *scale* existing radii without flattening their variation, optionally limited to one SubModelPart. It saves, exports, rides along in a saved recipe and a problem archive, and is reachable from the `mesh_transform` MCP tool; `mesh_info` now reports a `spheres` section so an agent can tell a radius-less particle file from a radius-carrying one
- **New: an "Advanced" toolbar menu**, for operations that are useful but not everyday, so the toolbar does not grow a button per niche feature. It opens with the sphere rendering above and:
  - **Face normals** — draws an arrow on every surface face and every boundary face of a volume mesh. This is how you find an **inverted element**: a cell's winding decides both its normal direction and the sign of its Jacobian, so a flipped cell points against its neighbours — unmistakable on screen, invisible in the statistics, and a hard error for the solver. Elements wound against a neighbour are counted and highlighted in red, with the caveat that this is a *relative* test: a uniformly inside-out mesh is self-consistent, so the arrows remain the check for global orientation
- **Exodus is now writable** (`.e`/`.exo`/`.ex2`), where it was read-only. A `RADIUS` round-trips as a genuine Exodus per-element attribute. The export is otherwise **lossy and deliberately so**: element blocks and nodal fields survive, but SubModelParts do not (the writer discards regions and synthesizes `Block N` names), a time series is flattened to a single step, and the output is NetCDF-4/HDF5 rather than classic netCDF-3. Export to `.mdpa` or `.vtu` when the grouping matters
- **Fixed: NaN from an Exodus attribute could become a real value.** meshio++ fills NaN for the blocks that do not declare an attribute, and the writers map NaN to `0` — so an unfiltered radius would have claimed every non-sphere element had radius 0. Such values are now dropped at the read boundary, and re-injected as NaN on the way back out, which is what lets a file where only some blocks carry an attribute round-trip unchanged
- **Fixed: Field ▸ Quiver drew nothing.** Building the arrow glyphs turned out to need a vtk.js rendering back end that the geometry profile does not register, so the arrows were created, added to the scene and silently never drawn — since the feature was introduced. Found while adding the sphere rendering, which is built the same way
- Upgraded to meshio++ 9.3.0 (from 8.7.0). The bundled WebAssembly grows by ~6.2 MB: since 8.8.0 the package ships a threaded build alongside the sequential one and selects it itself under Node, so both must be present — shipping only the old pair made **every** extended format fail to load with an opaque `LinkError`

## [2.6.0] - 2026-07-24

- **EXODUS II support** ([#56](https://github.com/loumalouomega/VSCode-MDPA-Preview/issues/56)): `.e`/`.exo`/`.ex2` open in the mesh preview, read-only. Requires meshio++ >= 8.6.0 — earlier builds (including 8.0.0–8.5.0, which only added the WASM HDF5/netCDF plumbing) threw on `qa_records`, a variable every file written by SEACAS, Cubit or Sierra carries, making the format unusable on anything but a synthetic test file
  - **Time steps.** A multi-step Exodus file drives the same timeline bar as a Kratos `.vtk` series, off the steps recorded *inside* the one file rather than sibling filenames — no `<prefix>_<rank>_<step>` naming needed. A solver still appending steps to the same file extends the timeline live
  - **Element blocks, node sets and side sets become SubModelParts**, through the same named-groups pipeline gmsh physical groups and Abaqus sets already use (added last release): two element blocks of the same cell type stay distinguishable rather than collapsing together, and a side set materializes as a real boundary-facet **Conditions** layer
  - `mesh_info`/`mesh_convert` gained a `timeStep` parameter; `mesh_info` reports the available `timeValues`
- **New read-only format: `.med`** (Salome). meshio++ 8.7.0 added MED field-write support for a mesh carrying exactly one data field, but writing two or more fields together — verified for every scalar+vector and point+cell combination — still fails ("field data size does not match its declared shape"), which is the common case for any real Kratos mesh, so `.med` stays read-only here
- **Fixed a silent data-loss regression**: meshio++ 8.7.0 lets ragged (polygon/polyhedron) cell blocks cross the WebAssembly boundary for the first time — previously they were rejected outright with an error. This extension's converter assumed every block was uniform (fixed node count per cell), so a ragged block silently contributed zero cells with **no diagnostic at all**, and every block's cell-index accounting after it silently shifted, corrupting named-group membership. Both are fixed: a ragged block is now skipped with a diagnostic naming its real cell count, and index accounting stays correct across it
- Upgraded to meshio++ 8.7.0 (from 8.5.0)

## [2.5.0] - 2026-07-23

- **Named groups now become SubModelParts.** Gmsh physical groups, Abaqus `*NSET`/`*ELSET`/`*SURFACE`, and every other named group meshio++ recognizes arrive in the outline tree as SubModelParts, with the usual frame / export / rename / delete actions. A **surface** group (a set of cell *facets* rather than whole cells) is materialized into real boundary-facet **Conditions**, so it is a visible layer — and exporting to `.mdpa` yields genuine Kratos Conditions. The same grouping is visible to the `mesh_info` MCP tool and sliceable with `mesh_extract_submodelpart`, which previously only worked on `.mdpa`
- **New formats**: `.cgns`, `.h5m` (MOAB), `.hmf` and `.med` (Salome) can be opened, and all but `.med` exported. `.med` is read-only because its WebAssembly writer rejects any mesh carrying data arrays
- **Fixed: an XDMF using HDF storage could not be opened at all** — the reader opens the companion `.h5` by the name written inside the XML, which was never placed alongside it. This is what ParaView writes by default
- **Fixed: exporting to `.xdmf` wrote a dangling file.** meshio++ 8.0.0 moved the heavy arrays out of the XML into a companion `<stem>.h5`; both files are now written next to each other, named after the destination
- Upgraded to meshio++ 8.5.0 (from 6.6.1). Note the bundled WebAssembly binary grows from 2.3 MB to 5.6 MB — it now statically links HDF5 and netCDF, which is what makes the formats above reachable

## [2.4.0] - 2026-07-18

- **Expression-driven remesh sizing**: a new **`size = ƒ(h)`** mode for **Remesh (MMG)** sets each node's target size from a formula of the current nodal size `h` (Kratos `NODAL_H`), the whole-mesh size statistics (`mean`, `std`, `min`, `max`, `median`, `q1`, `q3`, `iqr`) and the node coordinates `x, y, z` — for example `0.5*h`, `clamp(0.5*h, mean-1.5*std, mean+1.5*std)`, or a coordinate-graded `clamp(0.6 - 0.45*x, 0.1, 0.6)`. A collapsible **Per-part sizing** block assigns different formulas to individual SubModelParts (the statistics stay whole-mesh). The same `mode:"expr"` (`sizeExpr` + optional `sizeParts`) is reachable from the `mesh_transform` MCP tool and saved operation recipes
- Mesh-size statistics now include the population **standard deviation** (surfaced in the `mesh_size` MCP tool)

## [2.3.0] - 2026-07-18

- Added a **"What's New!"** screen that opens on startup after the extension updates, summarizing the changelog entries newer than the version you last saw (dismiss it and carry on). First installs stay silent; reopen anytime with the **Kratos MDPA: Show What's New** command, or disable the auto-popup with the `kratos.showWhatsNew` setting

## [2.2.0] - 2026-07-18

- Upgraded to meshio++ 6.6.1 (from 6.1.0), adding read support for **EnSight Gold** (`.case`/`.geo`) and **Triangle** (`.poly`) meshes
- Export now offers Triangle `.poly` and the write-only **SVG/TikZ** figure formats (a 2D/3D-projected drawing of the mesh) in a new "Figures" menu group
- These new formats are also reachable from the `mesh_convert`/`mesh_info` MCP tools via the extension defaults and `inputFormat`/`outputFormat` overrides

## [2.1.0] - 2026-07-17

- Deformed-shape field mode, combinable with the other Field modes (Contour · Quiver · Isosurface) instead of switching exclusively ([#51](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/51))
- Mesh Size panel (nodal/element size color overlay, box-and-whisker distribution, highlight smallest/largest elements, write sizes into the mesh) ([#51](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/51))
- Upgraded to meshio++ 6.1.0 ([#51](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/51))
- Dependabot auto-merge workflow for CI and dependency update PRs ([#51](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/51))
- Dependency updates: `esbuild`, `ejs`, `@kitware/vtk.js`, `express`/`@types/express`, `@vscode/vsce`, and GitHub Actions (`setup-node`, `checkout`, `deploy-pages`, `upload-pages-artifact`, `action-gh-release`) ([#39](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/39)–[#50](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/50))

## [2.0.0] - 2026-07-16

- Extended mesh-format support via [`@meshioplusplus/wasm`](https://www.npmjs.com/package/@meshioplusplus/wasm): dozens of additional read/write formats (gmsh, Abaqus, Ansys, FreeFEM, tetgen, and more) alongside the native VTK/MDPA/STL/OBJ/PLY support ([#38](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/38))

## [1.9.4] - 2026-07-14

- **Problemtypes**: build and run Kratos simulation cases directly from the preview — declarative problemtype catalog (built-in Structural, Fluid, Convection-Diffusion, Potential Flow, Shallow Water) with sidebar forms for conditions, materials, and VTK output, generating `ProjectParameters.json`, materials files, and `MainKratos.py`, plus Generate/Run/Open-results actions ([#34](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/34))
- **Flowgraph**: embedded node-graph problemtype editor for visually composing Kratos processes, with a live ProjectParameters bridge to/from the generated case ([#35](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/35))

## [1.6.0] - 2026-07-10

- Maintenance release (no functional changes since v1.5.9).

## [1.5.9] - 2026-07-08

- Maintenance/patch release following the MMG remeshing feature.

## [1.5.8] - 2026-07-08

- Added MMG-based mesh remeshing (uniform factor / target size / optimize modes with advanced tuning) and level-set splitting to the Mesh Modification sidebar, running off the main thread in a worker with live progress and cancellation ([#32](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/32))

## [1.4.5] - 2026-07-08

- Added a mesh-editing suite: linear → quadratic conversion, an undo/redo/partial-revert operation history with JSON recipe save/load, coordinate transforms (scale, translate, rotate), and SubModelPart rename/inspect from the outline tree ([#31](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/31))

## [1.3.4] - 2026-07-08

- Patch release following the File menu addition.

## [1.3.3] - 2026-07-08

- Implemented the webview File menu (Open, Save, Save As, Export) with palette-command parity ([#29](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/29))

## [1.3.1] - 2026-07-08

- Patch release following the multi-format preview extension.

## [1.2.4] - 2026-07-08

- Extended the preview to the full VTK family and surface-mesh formats: VTK XML (`.vtu`/`.vtp`/`.vti`/`.vts`/`.vtr`), multiblock (`.vtm`), binary legacy VTK, and STL/OBJ/PLY ([#28](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/28))

## [1.2.2] - 2026-07-07

- Version bump to 1.2.1 and added the local reinstall script/task (`npm run reinstall`) ([#19](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/19))

## [1.1.1] - 2026-07-03

- Added a VitePress documentation site, published to GitHub Pages ([#17](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/17))

## [1.1.0] - 2026-07-03

- Added plane-cut visualization for volume meshes with true element cross-sections ([#16](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/16))

## [1.0.2] - 2026-07-03

- Added a publish step to the Visual Studio Marketplace in CI.

## [1.0.1] - 2026-07-01

- Updated toolbar button labels with icons.

## [1.0.0] - 2026-06-26

- Added on-screen view navigation controls (orbit/pan/zoom/fit/center) and improved the orientation cube ([#9](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/9))

## [0.9.1] - 2026-06-26

- Added VTK preview support: timeline animation for time-series output, SubModelPart tree, and field visualization for Kratos VTK output ([#8](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/8))

## [0.8.1] - 2026-06-26

- Added coordinate axes and a reference grid to the scene ([#7](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/7))

## [0.7.0] - 2026-06-25

- Added field visualization: Contour, Quiver, and Isosurface modes ([#6](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/6))

## [0.6.0] - 2026-06-25

- Added a scene theme selector (presets, toolbar UI, and persistence) with related fixes to theme validation, VTK background flash, and select hover state.

## [0.5.1] - 2026-06-24

- Icon and minor fixes following the entity-search feature.

## [0.5.0] - 2026-06-24

- Added "find entity by ID" with wireframe context highlighting ([#5](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/5))

## [0.4.1] - 2026-06-24

- Added a mesh-quality panel with plots and bad-element highlighting ([#4](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/4))

## [0.3.0] - 2026-06-24

- Added large-file support ([#3](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/3))
- Ignored the `.worktrees/` directory in Git ([#2](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/2))

## [0.2.0] - 2026-06-23

- Added mesh panning, an example mesh, `CLAUDE.md`, and VS Code tasks; cleaned up the README.

## [0.1.0] - 2026-06-23

- Initial release: custom editor preview for `.mdpa` files.

[Unreleased]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v6.4.0...HEAD
[6.4.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v6.3.0...v6.4.0
[6.3.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v6.2.0...v6.3.0
[6.2.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v6.1.0...v6.2.0
[6.1.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v6.0.0...v6.1.0
[6.0.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.121.0...v6.0.0
[5.121.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.120.0...v5.121.0
[5.120.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.119.0...v5.120.0
[5.119.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.118.0...v5.119.0
[5.118.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.117.0...v5.118.0
[5.117.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.116.0...v5.117.0
[5.116.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.115.0...v5.116.0
[5.115.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.114.0...v5.115.0
[5.114.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.113.0...v5.114.0
[5.113.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.112.0...v5.113.0
[5.112.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.111.0...v5.112.0
[5.111.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.110.0...v5.111.0
[5.110.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.109.0...v5.110.0
[5.109.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.108.0...v5.109.0
[5.108.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.107.0...v5.108.0
[5.107.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.106.0...v5.107.0
[5.106.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.105.0...v5.106.0
[5.105.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.104.0...v5.105.0
[5.104.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.103.0...v5.104.0
[5.103.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.102.0...v5.103.0
[5.102.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.101.0...v5.102.0
[5.101.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.100.0...v5.101.0
[5.100.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.99.0...v5.100.0
[5.99.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.98.0...v5.99.0
[5.98.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.97.0...v5.98.0
[5.97.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.96.0...v5.97.0
[5.96.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.95.0...v5.96.0
[5.95.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.94.0...v5.95.0
[5.94.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.93.0...v5.94.0
[5.93.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.92.0...v5.93.0
[5.92.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.91.0...v5.92.0
[5.91.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.90.0...v5.91.0
[5.90.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.89.0...v5.90.0
[5.89.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.88.0...v5.89.0
[5.88.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.87.0...v5.88.0
[5.87.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.86.0...v5.87.0
[5.86.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.85.0...v5.86.0
[5.85.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.84.0...v5.85.0
[5.84.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.83.0...v5.84.0
[5.83.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.82.0...v5.83.0
[5.82.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.81.0...v5.82.0
[5.81.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.80.0...v5.81.0
[5.80.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.79.0...v5.80.0
[5.79.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.78.0...v5.79.0
[5.78.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.77.0...v5.78.0
[5.77.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.76.0...v5.77.0
[5.76.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.75.0...v5.76.0
[5.75.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.74.0...v5.75.0
[5.74.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.73.0...v5.74.0
[5.73.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.72.0...v5.73.0
[5.72.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.71.0...v5.72.0
[5.71.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.70.0...v5.71.0
[5.70.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.69.0...v5.70.0
[5.69.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.68.0...v5.69.0
[5.68.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.67.0...v5.68.0
[5.67.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.66.0...v5.67.0
[5.66.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.65.0...v5.66.0
[5.65.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.64.0...v5.65.0
[5.64.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.63.0...v5.64.0
[5.63.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.62.0...v5.63.0
[5.62.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.61.0...v5.62.0
[5.61.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.60.0...v5.61.0
[5.60.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.59.0...v5.60.0
[5.59.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.58.0...v5.59.0
[5.58.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.57.0...v5.58.0
[5.57.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.56.0...v5.57.0
[5.56.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.55.0...v5.56.0
[5.55.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.54.0...v5.55.0
[5.54.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.53.0...v5.54.0
[5.53.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.52.0...v5.53.0
[5.52.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.51.0...v5.52.0
[5.51.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.50.0...v5.51.0
[5.50.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.49.0...v5.50.0
[5.49.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.48.0...v5.49.0
[5.48.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.47.0...v5.48.0
[5.47.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.46.0...v5.47.0
[5.46.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.45.0...v5.46.0
[5.45.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.44.0...v5.45.0
[5.44.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.43.0...v5.44.0
[5.43.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.42.0...v5.43.0
[5.42.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.41.0...v5.42.0
[5.41.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.40.0...v5.41.0
[5.40.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.39.0...v5.40.0
[5.39.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.38.0...v5.39.0
[5.38.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.37.0...v5.38.0
[5.37.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.36.0...v5.37.0
[5.36.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.35.0...v5.36.0
[5.35.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.34.0...v5.35.0
[5.34.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.33.0...v5.34.0
[5.33.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.32.0...v5.33.0
[5.32.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.31.0...v5.32.0
[5.31.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.30.0...v5.31.0
[5.30.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.29.0...v5.30.0
[5.29.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.28.0...v5.29.0
[5.28.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.27.0...v5.28.0
[5.27.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.26.0...v5.27.0
[5.25.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.24.0...v5.25.0
[5.24.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.22.0...v5.24.0
[5.15.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v5.14.0...v5.15.0
[4.20.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.19.0...v4.20.0
[4.19.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.18.0...v4.19.0
[4.18.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.17.0...v4.18.0
[4.17.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.16.0...v4.17.0
[4.16.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.15.0...v4.16.0
[4.15.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.14.0...v4.15.0
[4.14.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.13.0...v4.14.0
[4.13.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.12.0...v4.13.0
[4.12.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.11.0...v4.12.0
[4.11.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.10.0...v4.11.0
[4.10.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.9.0...v4.10.0
[4.9.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.8.0...v4.9.0
[4.4.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.4.0...v4.4.1
[4.5.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.4.1...v4.5.0
[4.8.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.7.0...v4.8.0
[4.7.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.6.0...v4.7.0
[4.6.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.5.0...v4.6.0
[4.4.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.3.0...v4.4.0
[4.3.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.2.0...v4.3.0
[4.2.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.1.0...v4.2.0
[4.1.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v4.0.7...v4.1.0
[4.0.7]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.29.0...v4.0.7
[4.0.3]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.29.0...v4.0.3
[3.27.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.26.0...v3.27.0
[3.26.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.25.0...v3.26.0
[3.25.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.24.0...v3.25.0
[3.24.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.23.0...v3.24.0
[3.23.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.22.0...v3.23.0
[3.22.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.21.0...v3.22.0
[3.21.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.20.0...v3.21.0
[3.20.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.19.0...v3.20.0
[3.19.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.18.1...v3.19.0
[3.18.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.18.0...v3.18.1
[3.18.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.17.1...v3.18.0
[3.17.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.17.0...v3.17.1
[3.17.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.16.0...v3.17.0
[3.16.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.15.2...v3.16.0
[3.15.2]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.15.1...v3.15.2
[3.15.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.15.0...v3.15.1
[3.15.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.14.4...v3.15.0
[3.14.4]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.14.2...v3.14.4
[3.14.2]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.14.1...v3.14.2
[3.14.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.14.0...v3.14.1
[3.14.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.13.0...v3.14.0
[3.13.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.12.0...v3.13.0
[3.12.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.11.1...v3.12.0
[3.11.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.11.0...v3.11.1
[3.11.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.10.0...v3.11.0
[3.10.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.9.0...v3.10.0
[3.9.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.8.0...v3.9.0
[3.8.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.7.0...v3.8.0
[3.7.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.6.1...v3.7.0
[3.6.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.6.0...v3.6.1
[3.6.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.5.0...v3.6.0
[3.5.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.4.0...v3.5.0
[3.4.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.3.0...v3.4.0
[3.3.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.2.0...v3.3.0
[3.2.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.1.0...v3.2.0
[3.1.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v3.0.1...v3.1.0
[3.0.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.10.0...v3.0.0
[2.10.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.9.1...v2.10.0
[2.9.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.9.0...v2.9.1
[2.9.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.8.3...v2.9.0
[2.8.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.7.1...v2.8.0
[2.7.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.6.0...v2.7.0
[2.6.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.5.1...v2.6.0
[2.5.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.4.0...v2.5.0
[2.4.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.9.4...v2.0.0
[1.9.4]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.6.0...v1.9.4
[1.6.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.5.9...v1.6.0
[1.5.9]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.5.8...v1.5.9
[1.5.8]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.4.5...v1.5.8
[1.4.5]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.3.4...v1.4.5
[1.3.4]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.3.3...v1.3.4
[1.3.3]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.3.1...v1.3.3
[1.3.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.2.4...v1.3.1
[1.2.4]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.2.2...v1.2.4
[1.2.2]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.1.1...v1.2.2
[1.1.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.9.1...v1.0.0
[0.9.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.8.1...v0.9.1
[0.8.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.7.0...v0.8.1
[0.7.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.3.0...v0.4.1
[0.3.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/loumalouomega/VSCode-MDPA-Preview/releases/tag/v0.1.0
