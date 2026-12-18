# Roadmap

Open work for Kratos MDPA Preview: full meshio++ integration, a unified UI shared with CAD-Preview, and practical mesh-preparation and results-analysis workflows. Delivered features are recorded in `CHANGELOG.md`; implementation architecture is in `AGENTS.md`; historical research and source-review evidence is archived in [Roadmap notes](./roadmap-notes.md).

This page is aspirational, not a release commitment. The current meshio++ baseline is `^21.2.0` (Tier 0); every tier below is scoped against that pin.

## How to read this roadmap

- **IDs are permanent.** An item keeps its number until it is complete; a completed item is removed and its number is retired, never reused or renumbered. Missing IDs are retired. Existing `roadmap item N` references in code, documentation and `CHANGELOG.md` remain valid historical labels; use `former roadmap item N` when referring to a retired item.
- **One state per item:** `Ready` (can start now), `Needs probe` (the first step is a source or runtime probe), `Blocked — Kratos run`, `Blocked — browser/host`, `Blocked — CAD-Preview/KKSS`, or `Standing` (recurring Tier 0 upkeep).
- **Effort** is approximate: **S** = a day or two, **M** = roughly a week, **L** = multi-week.
- **Keep items current.** Each item lists only what remains and how it closes. Delivered increments belong in `CHANGELOG.md`, implementation detail in `AGENTS.md`; remove the item here once its acceptance checks pass.

## Delivery rules

- **Keep the kernel current first.** Tier 0 precedes everything else: each tier's scope is measured against a specific meshio++ release, so a stale pin makes later estimates and acceptance checks describe the wrong artifact.
- **Prioritize integration and usability before breadth.** Tier 1 establishes a reliable shared foundation; later tiers add workflows on top. Independent UI work can proceed alongside kernel integration.
- **Full integration means access to the useful kernel surface through a consistent adapter.** It does not require deleting working native implementations or exposing duplicate buttons for equivalent algorithms. Choose a backend per operation on fidelity, performance and maintenance cost.
- **Preserve the extension's data contract.** Original node and entity IDs, independent Elements/Conditions/Geometries ID spaces, Properties, constraints, SubModelParts, field components, and source-cell correspondence must survive wherever the operation permits. For topology-changing operations, define generated IDs, field transfer, and metadata handling explicitly.
- **MCP parity ships with every headless capability.** Update `src/mcp/tools.ts`, `src/mcp/register.ts`, `src/test/mcpTools.test.ts`, and the tool documentation in the same implementation change. UI-only work is exempt; a UI wrapper around a new analysis or edit is not.
- **Acceptance checks are part of each estimate.** Use real format fixtures, numerical invariants, cancellation and undo/redo tests, and packaged-extension checks where appropriate. Retest the target package as normal integration work rather than leaving features indefinitely labelled “needs live-WASM verification.”

## Tier 0 — Keep meshio++ up to date

Admission criterion: upkeep that every other tier depends on, because each tier below is scoped against a specific meshio++ release. Unlike the numbered items further down, this tier is **standing work**: it is never removed when a bump lands, only its status line is refreshed.

### 0. Track upstream meshio++ releases — S per release, recurring

**State:** Standing · **Last bumped:** 2026-12-17, 21.1.0 → 21.2.0 (`^21.2.0`) · **MCP:** no new tool by itself; any newly routed format or operation must appear through `mesh_capabilities` and the existing info/convert tools in the same change.

The 21.2.0 release leaves the API and live format inventory unchanged (lean 98 readers/98 writers, full 100/98; `index.d.ts` and `src/index.mjs` byte-identical to 21.1.0): upstream's changelog is performance/memory work with unchanged results plus a separate desktop GUI package, so no routing or timeline classification changes. The 21.1.0 binding added one read-only CAD key `openscad` (`.csg` routes through the full artifact as a static read with a committed `cube.csg` fixture; `.scad` stays unclaimed because evaluating one needs an external `openscad` process the WASM build cannot run, recorded in `meshCapabilities`' `operations.unavailable` and the `MESHIO_READ_CANDIDATES` comment). The 21.0.1 release was bugfix-only and the 21.0.0 release added fourteen format keys plus six gradient operators, all routed. Per-bump findings, measured behaviour and decisions (16.14.0 through 21.2.0: audits, routing, licence statement, performance) live in `AGENTS.md` and `CHANGELOG.md`; the full research baseline is in [Roadmap notes](./roadmap-notes.md).

**Procedure per release:**

- Probe the published tarball (`index.d.ts` diff, exported functions, reader/writer keys, options-awareness, live format inventory, build flags) and classify the upstream changelog before bumping.
- Adopt additive capabilities with a measured test. Record unrouted ones with a reason in `meshCapabilities.ts`'s `operations.unavailable`, and keep `transientAudit.test.ts` unedited unless a classification really changed.
- For each changed format, decide explicitly whether to route it and update `MESHIO_READER_KEYS`/`MESHIO_WRITER_KEYS`, `MESHIO_READ_CANDIDATES`, `EXPORT_MENU_GROUPS`, `SUPPORTED_MESH_EXTENSIONS` and the timeline lists. Every key the live artifact reports is either routed or listed as deliberately absent with a reason, never left unexamined.
- Re-check boundary/ABI changes, integer array types, `readMeshSelective`/`readMetadata` options, behaviour changes in paths the extension relies on, and upstream fixes that retire a local workaround. Admit an in-file timeline only with distinct time values that `readMetadata` can enumerate without a full read (`fellBackToFullRead: false`) and a committed fixture that proves step selection; record the decision in `src/test/fixtures/transient/README.md`.
- Update `package.json`/`package-lock.json`, confirm both `dist/meshio/` variants load and that `locateFile` stays name-aware, re-run the transient audit and per-format options-awareness pins, refresh `mesh_capabilities` expectations, record the packaged `.vsix` size, update the baseline here and in `roadmap-notes.md`, and add a `CHANGELOG.md` entry naming the version and notable capability changes.

Detection is automated by `.github/workflows/meshio-watch.yml`: a weekly job compares the declared range against `npm view @meshioplusplus/wasm version` and files or updates one issue when the latest release falls outside it. It reports rather than acts, because a major bump needs classification, routing and re-audit rather than a version-bump PR.

**Still unrouted by decision:** `agglomerate`, `retagRegions`, `fitPrimitives`, `refinePatches` without a `segment:patch` field, the remaining `fitCad` options (`freeformGeneral`, `snapJunctions`, `extendSurfaces`, `sewTolerance`), eleven structural CAE readers (former item 15), `subdivide` and other polyhedral-output operations (item 10), and the read-only result readers whose steps cannot be enumerated without a full read.

**KKSS embedding follow-up:** KKSS copies this extension's `dist/meshio` tree beside its application and MCP bundles. Mesh owns the staged-runtime contract and artifact checks for MCP, meshio++ loaders/WASM variants, and the MMG worker/WASM pair; KKSS copies the artifacts into its layout and repeats its shared CAD/mesh and MMG operations after a lockfile change. Keep runtime separation an explicit response to a demonstrated conflict. The MCP half is `npm run check:staged`; the provider/Electron half is in item 2.

**Acceptance:** the pinned version equals the latest published release (or a documented reason for staying behind is recorded here), the full test suite passes against it, every reader/writer key the live artifact reports is either routed or listed as deliberately absent, and no roadmap item cites a superseded version as its baseline.

## Active work at a glance

| Item | Title | State |
|---|---|---|
| 0 | Track upstream meshio++ releases | Standing |
| 1 | Improve the UI and unify it with CAD-Preview | Ready (cross-repo parts blocked) |
| 2 | Run expensive meshio++ work in cancellable workers | Ready; host acceptance blocked |
| 74 | One design layer shared with CAD-Preview and KKSS | Blocked — CAD-Preview/KKSS |
| 10 | Curved high-order and native polyhedral fidelity | Ready (upstream-blocked parts) |
| 11 | Optional Python companion for datasets and surrogate results | Blocked — external companion build |
| 15 | Future multilanguage support | Blocked — browser/host |
| 16 | Coupled problemtypes (FSI, CoSimulation) | Blocked — Kratos run |
| 17 | Solver-live monitors and solver-captured convergence fixtures | Blocked — Kratos run |
| 18 | Verify the ROM and Structural Optimization problemtypes against a Kratos run | Blocked — Kratos run |
| 19 | Plotting: unmet budgets and packaged acceptance | Blocked — browser/host |
| 32 | MPI/Trilinos and CoSimIO generator variants | Blocked — Kratos run |
| 63 | Quality metrics a solver cares about | Blocked — CAD-Preview/KKSS |
| 68 | Thermo-mechanical problemtype | Blocked — Kratos run |
| 69 | Particle-method problemtypes: DEM and MPM | Blocked — Kratos run |
| 77 | Optimization and ROM options left out “until asked” | Blocked upstream (thermal primal) |

Retired items whose remaining acceptance checks are still open are listed once in the [Verification queue](#verification-queue), grouped by blocker; items with an active section above carry their acceptance runs in the section.

## Tier 1 — Full integration and a unified user experience

Admission criterion: work that enables multiple subsequent features or improves the everyday workflow across the extension.

### 1. Improve the UI and unify it with CAD-Preview — L

**State:** Ready · **Depends on:** CAD-Preview and KKSS for the cross-repo parts · **MCP:** UI-only exemption; any new underlying operation discovered during this work still needs parity.

**What remains:** audit both extensions against the [shared UI design system](./ui-design-system.md) (after updating its stale “pending” descriptions against what actually ships) and converge on a common interaction vocabulary and component set — File/View/Advanced menus, toolbar hierarchy, navigation controls, orientation cube, layer-tree actions, selection feedback, form layouts, icons, spacing, typography, progress/cancel states, and empty/error states. Reduce the density of mesh-operation forms with searchable actions, clear categories, progressive disclosure of advanced settings, and consistent inline validation; establish predictable panel docking and overflow at narrow widths, with keyboard navigation, visible focus, accessible names, high-contrast themes, and reduced-motion behaviour. The panel-docking increment itself delivered 2026-10-20 (`panelLayout.ts`, Chromium regression `check-panel-dock.mjs`); the KKSS-side embedded interaction regression (a probe chart overlapping Selection's Box control in KKSS 4.6.0's Electron acceptance run) is KKSS's to retain, while mesh owns the layout fix and extension coverage.

**Results layout to try.** In [FElupe Studio’s engine mount](https://github.com/adtzlr/felupe-studio/blob/main/docs/images/engine-mount.png), the curve marker, current force and displacement sit alongside the contour. Use the existing plot pane and scrubber to give a saved Kratos run the same context. Put field, component, physical time and the current value with units in one labelled strip. Use a single accent for the active control and a distinct marker shape on the curve. Keep the legend title and units against a quiet background outside the plot bounds.

**Interaction check.** Scrub a load–unload cycle that passes through the same displacement twice. Move the marker by the owning run’s time and show the correct reaction on each branch. Selecting a recorded sample should return to its matching frame. Show a gap for missing data and disable the jump when time cannot be resolved. Reuse the existing cursor contract and leave unrelated previews untouched.

**Narrow view.** At 600 CSS pixels, dock the curve below the model and shorten the legend title while retaining units and the full accessible name, following the [compact layout](https://github.com/adtzlr/felupe-studio/blob/main/docs/guide.md). Test in VS Code and KKSS with Selection open. The Box control, legend and playback buttons must stay reachable. Restore the previous pane placement when the view widens.

**Done when:** the same open → inspect → clip → edit → export workflow is compared in both extensions with visual and interaction checks in dark, light, and high-contrast themes at small viewport sizes, and no visible panel action is unreachable by pointer or keyboard in either host.

### 2. Run expensive meshio++ work in cancellable workers — L

**State:** Ready (implementation) · Blocked — browser/host (acceptance) · **MCP:** the shared execution layer where applicable, with progress/cancellation through the MCP request lifecycle and nothing written to the stdio transport.

**What remains:** latency and memory budgets for very large meshes in Remote-SSH and desktop-GUI sessions (baselines: `npm run bench:large-mesh`, the 2026-10-27 real-host load of a 1,000,000-hexahedron `.mdpa` at about 35 s with all fields staged as metadata; timeline frame-cache and LOD auto-on were not driven in the host); a true level-of-detail surface sent before the full model, so something is on screen while the parse continues (a new host path, not verifiable without a real host); a block-wise read path for meshes past `kratos.preview.summaryThresholdMb` that never holds every block and every frame in memory at once, measured on a fixture of at least 10 M cells with peak memory recorded on desktop and under Remote-SSH; the staged-artifact checks for the MDPA and VTK providers and KKSS's Electron assertions against the same fixtures (the MCP half is `npm run check:staged`); a maintained packaged-extension harness covering save/revert/hot-exit, timelines, cancellation and sidebar/palette parity; and end-to-end memory including filesystem staging and webview delivery. (Transferable buffers were audited 2026-12-16 and **not adopted**: at 1M cells the measured saving is ~18–21 ms per one-way leg against multi-second operations, below the pre-committed 50 ms gate — `scripts/bench/transfer-bench.mjs`, decision in `AGENTS.md`; revisit if reply models routinely exceed ~200 MB.)

**Evidence:** every wasm-backed or long synchronous analysis, meshio++ read/write and adopting op already runs in a cancellable worker with latest-request-wins semantics (detail in `AGENTS.md`; `npm run bench:heartbeat` measures e.g. slice 462 ms → 10 ms of host stall), bounded probe replies ship (≤ 4,000 displayed rows, full resolution over MCP), and the real-host responsiveness check passed in code-server/VS Code 1.143.1 on 2026-10-27. `runPipeline` batching was evaluated 2026-12-14 and **not adopted** for history-carrying batches (single-shot, no intermediate meshes or cancel handle — see [Roadmap notes](./roadmap-notes.md)); cheaper adoption conversion is the item 87 pattern, whose flat-layout port was likewise measured and closed without adoption.

**Done when:** large reads and edits leave the extension host responsive in desktop and Remote-SSH sessions within published latency/memory budgets, cancellation releases resources and leaves geometry and history unchanged, and batching agrees with sequential execution.

### 74. One design layer shared with CAD-Preview and KKSS — M

**State:** Blocked — CAD-Preview/KKSS · **Depends on:** item 1 · **MCP:** UI-only.

**What remains:** the same failing drift check inside CAD-Preview (exists there, token-gated) and KKSS (whose copy is inside KKSS's own build), and CAD-Preview's `Cut Plane` → `Clip` rename (this repo already ships `Clip` and `BACK`). This repo's half delivered: local conformance (legacy segmented-picker classes folded into `.ui-segments`, bare hex colours replaced by tokens, forced-colours and high-contrast rules) and, on 2026-12-14, the mechanism decision — verbatim token copies plus a failing per-repo drift check (`npm run check:ui-drift`), no shared package until the file stabilises.

**Done when:** a divergent local token edit fails that repository's check in all three products, one token change propagates after each product's next build, and the design-system document describes only what ships.

## Tier 2 — Extension workflows and maintainability

Admission criterion: useful extension-level capabilities that build on the integrated kernel and existing document/run infrastructure.

### 10. Curved high-order and native polyhedral fidelity — L

**State:** Ready · **MCP:** faithful read/write and explicit tessellation/export (`mesh_derive` `tessellate`, `mesh_info` `polyhedra`); viewport tessellation alone is UI-only.

**What remains:** the upstream-blocked half of OpenFOAM polyhedral transfer — meshio++'s reader reorders volume types before polyhedron buckets, which needs a per-cell source index from upstream before nonuniform fields on mixed meshes can be transferred (today those fields are skipped on read with a diagnostic, and in-place geometry field writes on a mixed case are kept rather than risk permuted rows); and evaluating `subdivide`/`agglomerate` as adopting operations only after native polyhedral rendering and export are complete — they stay deliberately unoffered until then. OpenFOAM polyhedral output itself delivered 2026-12-17: single-region export folds through meshio++ (faces, patches, zones and one field row per polyhedron), in-place Save preserves a surviving side channel and rewrites tetrahedra with a diagnostic when an edit dropped it, and the native decomposed writer treats a polyhedron as one indivisible cell (a splitting re-partition refuses by name).

**Evidence:** curved display subdivision, explicit tessellation export with `SOURCE_ENTITY_ID`, the polyhedral side channel (`.vtu` fold-back, Inspect naming, `mesh_info` counts) and meshio++ polyhedral export to MED/CGNS/Exodus/EnSight all delivered by 2026-12-14 (`curvedDisplay.test.ts`, `polyhedralExport.test.ts`); display subdivision never reaches a writer, pinned by test. Edited-child field transfer (volume-weighted mean, diagnosed, identical on the TS and Rust/WASM VTU writers) and the browser-verified Inspect polyhedron line (`check-polyhedron-inspect.mjs` over `fixtures/vtk/polyhedron_cube.vtu`) delivered 2026-12-16. OpenFOAM polyhedral output (folded export, patches/zones/field rows, in-place preservation, atomic decomposed cells) delivered 2026-12-17 (`polyhedralExport.test.ts`, `openfoamFieldWrite.test.ts`, `openfoamOwnership.test.ts`).

**Done when:** curved shared faces remain watertight, high-order node ordering is checked per format, display subdivision never silently replaces original cells on save, and a polyhedron round-trips through one meshio++ writer with its faces and cell field intact.

### 11. Optional Python companion for datasets and surrogate results — L

**State:** Blocked — external companion build · **MCP:** mirror every enabled dataset/export/inference capability through the same optional backend; `mesh_capabilities` names the backend that provides each one.

**What remains:** the first operation increment waits on a companion build that actually carries PMSH/Zarr/USD (measured 2026-12-14: system Python has meshioplusplus 10.21.1 and a venv has classic meshio 5.3.5, neither with a companion-only writer — `has_zarr() == false`, no pmsh/usd writer). When such a build exists: export existing runs and load predicted fields with model metadata and comparison metrics, streamed for large datasets; training orchestration is a later scope decision. Do not assume the problemtype Pyodide runtime can host native Python, Torch, or CUDA dependencies.

**Evidence:** discovery delivered 2026-12-14 (`problemtype/companionProbe.ts`, `kratos.pythonCompanionPath`; `mesh_capabilities.pythonCompanion` reports versions, inventories and `onlyCompanionWriters`, and names absence rather than advertising availability). Edge-cut-quality partitioning no longer needs a companion (KaHIP is in the full WASM artifact).

**Done when:** a capability the WASM package lacks is discoverable with its version, missing dependencies are reported by name, large datasets stream, and predicted fields are labelled separately from solver output.

### 15. Future multilanguage support — L

**State:** Blocked — browser/host · **Depends on:** item 1's shared vocabulary settling first · **MCP:** unchanged — localisation is presentation, and MCP staying English is part of this item's acceptance.

**What remains:** re-run the Chromium pseudo-locale check after the 2026-12-14 string increments (it ran green 2026-12-11, before them); decide further documentation languages beyond the completed Spanish guide (62/62 pages) and Spanish reference pages; native-speaker review of the shipped translations is outstanding. Parser-originated messages stay untranslated by decision (they are also MCP error text, which remains English); host notifications, webview chrome/panels, manifest strings (`package.nls*`) and configuration descriptions are catalogued and guarded by tests (`manifestNls.test.ts`, `runtimeI18n.test.ts`).

**Done when:** VS Code's display language selects the catalogue with per-key English fallback, the pseudo-locale build passes in dark, light and high-contrast themes at 176 px with no clipped control, CSV/XLSX/recipes/sidecars/MCP output are byte-identical across locales, and every documentation page states its translation status and links to its English source.

### 16. Coupled problemtypes (FSIApplication, CoSimulationApplication) — M

**State:** Blocked — Kratos run · **MCP:** `problemtype_list`/`problemtype_describe`, `case_validate`/`case_generate`, and `case_run`/`case_status`/`case_convergence` share the builders, refusal rules and coupling records.

**What remains:** the acceptance run — a small 2D wall-style FSI case, and the same case through CoSimulation (weak, then strong with ALE), run to `vtk_output` through the existing Run path where FSIApplication, CoSimulationApplication, MappingApplication and MeshMovingApplication are installed, with its convergence records captured as fixtures (with item 17's captured runs); and per-solver output attribution, telling the fluid and structure outputs apart in an isolated run folder (the isolated run workspaces delivered with former item 6 are the related machinery). Every document key was read from Kratos master and its tests on 2026-10-15, not from a run, so the first run is a check of the generated files. Out of scope until a fixture proves them: CoSimIO and external solvers, MPI/Trilinos variants (item 32), embedded FSI, and the IBQN/randomized-SVD accelerators.

**Done when:** both coupled cases run to completion, their recorded coupling iterations read correctly through `case_convergence`, and each solver's output is attributable without opening both folders by hand.

### 17. Solver-live monitors and solver-captured convergence fixtures — M

**State:** Blocked — Kratos run · **Depends on:** item 16's acceptance run for the coupling records · **MCP:** `case_monitors` and `case_convergence` read the live tables through the same adapters; the server never owns a run and reports `orphaned`/`detached` rather than inventing an exit code or a verdict.

**What remains:** solver-written live monitors (point and surface monitors written by the solver itself at their own interval, independent of the VTK output cadence, through a supported Kratos output process or a generated hook in the `MainKratos.py` template, read back through the same `case_monitors` contract — never inferred from a log line); at least one converged, one divergent and one killed run captured from a real solver to replace or complement the hand-written files in `src/test/fixtures/convergence/`; and adapters beyond the built-ins (user-defined problemtypes and the Buoyancy and Conjugate Heat Transfer coupled problemtypes write nothing until they gain one; the Structural Optimization and ROM problemtypes gain none until item 18's runs are checked). The post-run half shipped earlier (convergence history read side, saved monitors evaluated over saved frames, authoring from Inspect and MCP; host flow verified 2026-10-27, with the region/coordinate variants not each driven — see the Verification queue).

**Done when:** a live monitor of a running case matches the same quantity evaluated from its saved frames at the frames both have, the captured fixtures reproduce the documented verdicts, and an unsupported adapter reports unavailable with the reason, never a value.

### 18. Verify the ROM and Structural Optimization problemtypes against a Kratos run — M

**State:** Blocked — Kratos run · **MCP:** no new tool; the same readers serve both sides.

**What remains:** confirm the cooperative stop routes against a real solver (optimization's `kkss_optimization_stop` process factory import and `Finalize` after the exception leaving a well-formed summary; ROM's stop check in the customized `KeepAdvancingSolutionLoop` and the partial-database summary); the design-field naming (`<model_part_full_name>_0` → `<prefix>_<rank>_<step>.vtm` grouping, and where `Optimization_Results/` is written); the SIMP and thickness projection keys and the shape control's filter/damping settings, one run per control; the ROM driver's document updates (`UpdateProjectParameters`/`UpdateMaterialParametersFile` ordering, materials file restoration, and where `RomParameters.json`, the singular values and the HROM ids/weights land); and solver-captured fixtures for `src/test/fixtures/optimization/` and a ROM `rom_data/` folder (both hand-written to the documented formats today). Item 77's later slices depend on this verification.

**Done when:** one optimization case per control type and one ROM case per physics run to completion through the existing Run path, a Stop of each finalizes cleanly and reads `stopped`/partial, and the progress panel, Kratos Runs rows and `case_optimization`/`case_rom` either report the captured files unchanged or the readers are corrected with the captured files committed as fixtures.

### 19. Plotting: unmet budgets and packaged acceptance — M–L

**State:** Blocked — browser/host · **Depends on:** item 2 · **MCP:** extend the existing plotting/run tools through the same host implementation; presentation-only changes remain exempt.

**What remains:** the Node-level budgets met on 2026-10-16 (`npm run bench:plot`, 1M-row table) are not yet measured inside VS Code, Remote-SSH or the webview — reproducible end-to-end memory, latency, responsiveness and cancellation measurements for million-row tables and large mesh/history inputs, including filesystem staging, worker/WASM lifetime, cache retention and webview delivery (the packaged code-server runs prove behaviour, not extension-host or remote-filesystem budgets; no real desktop VS Code, Remote-SSH or KKSS session was available); caching for run-bound and table sources (deliberately uncached today), a cheaper validity check than the stat shortcut for companions, resampling, and large-data measurements (retained fixed snapshots used by profile following must never silently change or reread disk); a user-supplied legacy-evidence import format for importing legacy runs (never infer past ownership by hashing current bytes or matching paths, frame indices or entity IDs); and native polyhedral faces for exterior-boundary extraction, with item 10.

**Done when:** the budgets pass in a real and a Remote-SSH-style session with fixtures, commands, thresholds and results published, the packaged checks pass without regressing existing plotting behaviour, and legacy-run import distinguishes verified ownership from unverified or unresolved data.

## Tier 3 — Case authoring and result evaluation

Admission criterion: workflows that build on Tier 1/2 infrastructure — authoring richer cases and evaluating their results.

### 32. MPI/Trilinos and CoSimIO generator variants — L

**State:** Blocked — Kratos run · **MCP:** `case_generate` takes the option; `case_validate` reports the missing MPI applications through the existing `checkInstall` probe.

**What remains:** MPI runs on 2 and 4 ranks (the generator half delivered 2026-11-09: `parallel_type: "MPI"`, distributed linear solver choice, Metis/Trilinos applications, serial-only solvers and eigenvalue/harmonic analyses refused by name — key names follow Kratos' sources and no MPI run has checked them); distributed output processes; and CoSimIO, which follows only after a fixture with a non-Kratos participant exists. Embedded FSI and the IBQN/randomized-SVD accelerators stay out of scope.

**Done when:** one structural and one fluid tutorial case generate an MPI variant that runs on 2 and 4 ranks on an MPI-enabled Kratos and matches the threaded baseline within solver tolerance (coordinated with KKSS's MPI verification item), and a serial-only solver choice is refused by name.

### 63. Quality metrics a solver cares about — M

**State:** Blocked — CAD-Preview/KKSS · **Depends on:** CAD-Preview's quality gate consumer · **MCP:** `mesh_quality` returns the new metrics and accepts a metric list.

**What remains:** sharing the metric definitions with CAD-Preview — one definition per metric in a module both repositories copy with a drift test, like the design tokens — and checking that both extensions report the same worst scaled Jacobian for the same MDPA. This repo's half delivered 2026-11-10/2026-12-01: scaled Jacobian (true corner tangents for quadratic cells), skewness, warpage, taper, tetrahedral radius ratio and size against the block median in `parser/elementMetrics.ts`, the Quality panel "Color by" overlay, and worst-cell navigation with sliver collapse (former remainder, delivered 2026-12-12).

**Done when:** a unit cube hexahedron reads scaled Jacobian 1 in both extensions, an inverted corner reads negative and is selected by the “invalid” filter in both, and the same MDPA reports the same worst scaled Jacobian in this extension and in CAD-Preview's quality gate.

### 68. Thermo-mechanical problemtype — M

**State:** Blocked — Kratos run · **MCP:** `problemtype_list`/`problemtype_describe` list it; `case_generate` and `case_validate` as for every built-in.

**What remains:** the solver acceptance runs only. The two-way authoring slice delivered 2026-12-17 (`builtins/thermoMechanical.ts`, composed from the structural and convection-diffusion built-ins on the new `sharedMesh` declaration: one shared case mesh, model parts `Structure`/`ThermalModelPart`, `solver_type: "ThermoMechanicallyCoupled"` under `convection_diffusion_analysis`, upstream test shape, refusals by name for a non-thermal structural law / non-positive thermal property / eigen-harmonic analysis; Node-tested in `thermoMechanical.test.ts`). The probe passed 2026-12-16 (Kratos `a6c9f51d`, files identical on master): coupling is shared-node cloning (`ConnectivityPreserveModeler`), the structural solver owns the clock with thermal solving first each step, and the upstream test JSONs — not the solver defaults — give the generation shape; full findings in `AGENTS.md`. The one-way increment delivered 2026-12-14 (thermal material laws, Temperature initial condition including item 92's from-field route, refusals by name; Node-tested via `thermoMechanical.test.ts`); its closed-form acceptance runs are in the Verification queue.

**Done when:** a bar heated uniformly by ΔT and free to expand reads strain αΔT and zero stress, the same bar clamped at both ends reads stress −EαΔT within 1 %, a material without an expansion coefficient is refused by name, and the two-way staggered case generates and preflights clean.

### 69. Particle-method problemtypes: DEM and MPM — L

**State:** Blocked — Kratos run · **MCP:** the standard problemtype tools and the `mesh_derive` `particleSeed` kind.

**What remains:** solver acceptance runs for every delivered increment (DEM inlet clusters and custom `.clu` files, pre-placed clusters, the DEM builtin; MPM increments 1–6 — body/grid documents, slip boundary and coupling-interface conditions, axisymmetric and UP formulations, hyperelastic/fluid laws and the Hencky Mohr–Coulomb plastic family), all currently Node-tested only because no importable `DEMApplication`/`MPMApplication` exists in this environment; and the laws deferred with reason — Borja–Cam-Clay and Johnson–Cook (further parameter sets, no pinned material fixture; Johnson–Cook is explicit-only per its header) and the Hencky perfect-plastic von Mises family — each needs its own probe and a pinned fixture before authoring.

**Done when:** GiDInterface's reference DEM and MPM examples generate byte-comparable solver input apart from documented differences and run to completion, particles colour by velocity and radius in the viewer, and an unavailable application is reported by `checkInstall` before generation.

### 77. Optimization and ROM options left out “until asked” — M

**State:** Blocked upstream (thermal primal) · **Depends on:** item 18's solver verification · **MCP:** `case_generate`/`case_optimization`/`case_rom` take the options through the state.

**What remains:** a thermal primal for the optimization problemtype is blocked upstream — the probe recorded under item 33 (2026-12-14) found the pinned OptimizationApplication's analysis-based responses are structural-only (`strain_energy`, `stress`, `partition_interface_stress`), so there is no thermal objective response to optimize against; revisit when upstream adds a thermal response type. Coupled-solver ANN modes remain from slice 3's list. Delivered in this item: the shape control's `mesh_moving_analysis` (slice 1, 2026-12-14) and the ANN/RBF-enhanced ROM decoders with dependency probing (slice 3, 2026-12-14); their solver acceptance runs are in the Verification queue. The older ShapeOptimizationApplication stays out permanently — Kratos' own optimization application supersedes it (see Non-goals).

**Done when:** a shape optimization case with mesh motion enabled reports no inverted element through item 46's series where the run without it does, each added option is refused by name when its application is missing, and a thermal primal either generates against a real upstream thermal response or stays recorded as blocked.

## Tier 4 — Long-term platform bets

Admission: an L-sized, multi-phase change to how the extension is built rather than what it does. No active items: the Rust/WASM core (former item 87) delivered Phases 1–4 and closed with its probed-and-skipped set recorded in [Roadmap notes](./roadmap-notes.md); its remaining webview-in-VS-Code check is in the Verification queue.

## Verification queue

Acceptance checks for items whose code has shipped but whose final verification needs a solver run, a real browser/host session, or another repository. An item leaves this queue (and its number stays retired) when its check passes or is recorded as failed with a follow-up item opened under a new number. Items with active sections above carry their runs in their sections and are not repeated here.

### Blocked — Kratos run

- **24** — Symmetry expansion against a full solve: a quarter-plate result mirrored twice matches a full-plate solve at shared nodes (displacement sign rule checked component by component); a revolved axisymmetric pipe shows hoop-constant fields; a pick on any copy names the source node.
- **46** — ALE quality: on the Mok FSI tutorial result the analysis reports no inverted element and a worst relative quality above zero.
- **55** — Contact: two blocks with non-matching interface meshes tied together reproduce the single-block displacement under tension within 2 %, and a Hertz contact matches its closed form.
- **56** — Time-dependent values: a point load ramped linearly from 0 to P over the case produces a tip displacement history linear in time for a linear static sequence, and a table-driven case runs through the generated documents.
- **57** — Multi-stage: structural and convection-diffusion stage sequences run through the orchestrator (the fluid stages already ran against a local Kratos build); a SubModelPart removed from the mesh is refused by the ordinary assignment check.
- **58** — Initial field: a thermal case started from a linear field reports that field at step 0 through a real solve.
- **67** — Adaptive recipe: on an L-shaped domain the adapted mesh concentrates elements at the re-entrant corner, the next solve's indicator total falls, every boundary SubModelPart of the source exists and is non-empty in the result, and a target count is met within 20 %.
- **68** — Thermo-mechanical: the one-way free-bar (αΔT, zero stress) and clamped-bar (−EαΔT within 1 %) closed forms, and the two-way staggered case through a real solve (item 68 above carries the runs).
- **69** — DEM/MPM solver runs per application (item 69 above).
- **70** — Terminal-launched runs: a case started with `python MainKratos.py` in any terminal appears in Kratos Runs within one watcher tick, shows its convergence row, stops through the sentinel only, ends `finished`/`failed` from its own exit record, and reads `orphaned` — never `running` — when the terminal is killed (stub-driver end-to-end delivered 2026-12-11; no solver run yet).
- **77** — Optimization/ROM acceptance: mesh-motion and ANN/RBF-decoder cases run where their applications are installed, and each option is refused by name when its application or TensorFlow is missing.
- **89** — Modal mass: on the eigen tutorial, confirm the solver's eigenvectors are mass-normalised (φᵀMφ = 1) as `modalMass.ts` assumes; a cantilever's first bending mode effective mass fraction reads within a few per cent of the closed-form 61 %.
- **92** — From-field boundary values: a pressure field mapped from the fluid tutorial onto a structural case reproduces the fluid's resultant force on the interface within the sampling error, and a non-covering source is refused with the uncovered count.
- **95** — Discrete conditions: springs, point masses and rigid links run in a structural solve, including the ground node's `DISPLACEMENT` fixed-flag route, which is solver-unverified.
- **96** — Laminate: a symmetric [0/90]s plate under pressure matches classical lamination theory's mid-plane strain within the mesh error, and a ply loaded to its supplied strength reads failure index 1.
- **98** — Centrifugal load: a rotating disc's radial stress at the bore matches the closed form within the mesh error (the dedicated Bolt pretension condition is deferred — see Non-goals).
- **99** — Cyclic symmetry: a 1/8 sector of a pressurised ring gives the same hoop stress as the full ring within the mesh error.
- **103** — Rayleigh damping: a cantilever released from a deflection decays at the damping ratio the helper was given, within a few per cent, through a real solve.
- **107** — Stress error: zero (to round-off) on a constant-stress patch test; on the plate-with-hole quarter model the percentage falls monotonically over three refinements with the largest contribution at the hole; a two-material bar under uniform tension shows no error spike at the interface.
- **108** — Still air: the 100 × 100 × 2 mm vertical plate at 5 W reads the same mean h and plate temperature as a hand calculation of the same correlations within 0.1 K, with and without radiation, and tilting it 90° switches to the horizontal correlations, through a steady solve.
- **109** — Thermal contact layer: two blocks in series between two fixed temperatures carry the heat flow ΔT / (L₁/k₁A + R/A + L₂/k₂A) within 1 %, and R = 0 reproduces the perfect-contact result to round-off.
- **110** — Shake table: on the eigen tutorial's cantilever with 2 % damping, the response peaks at the first eigenfrequency within one sweep step, the dynamic amplification at the peak is 1/(2ζ) = 25 within the stated tolerance, and the response at the lowest frequency approaches the static deflection under the same acceleration.

### Blocked — browser/host

- **17** (remainder) — Drive the region/coordinate monitor authoring variants in VS Code (the entity-monitor flow was host-verified 2026-10-27; the variants share the code but were not each driven).
- **23** — VS Code-hosted behaviour of the hanging-node overlay, Data table Constraints kind and Inspect constraint lines (Chromium-verified 2026-10-27; no integration harness drove them in VS Code).
- **25** — VS Code-hosted verification of Quantity Across Runs (tree and QuickPick flow not driven under VS Code) and of the Evaluation table's timeline-scrub behaviour.
- **27** — Sidebar expressions/parameters forms driven in VS Code (Chromium `check-case-expressions.mjs` delivered; the recorded cost is the loss of the number spinner) and the documented sidebar polish.
- **29** (remainder) — The Restart card's Choose run… QuickPick driven under VS Code (the solver-run half verified 2026-12-10 — see [Roadmap notes](./roadmap-notes.md)).
- **48** — Mode animation and complex-result views in a packaged VS Code session on the eigen tutorial (browser-verified on a simulated model; the GiD binary reader fix is pinned against a committed solver-written fixture).
- **60** — Element/condition labels in VS Code (delivered 2026-11-10, Chromium only): on a 1 M-element mesh the label pass stays within one frame budget at every zoom.
- **62** (remainder) — MP4 encoder probing in KKSS's Electron host (desktop and code-server browsers browser-verified 2026-12-11 on both renderers; where H.264 is unavailable the option must be hidden with the reason).
- **70** (remainder) — The terminal-launch paths driven from VS Code's own terminal, not only an external one.
- **71** — Browser harness runs for the Node-tested sub-items: (a) Shift+drag clip-plane movement, (b) volume-view settings persistence, (d) the six minimal Plots preset forms, (f) keyframe ranges and pause holds; each acceptance item is a Chromium `check-*.mjs` case plus its guide sentence removed.
- **72** — The handoff-suggestions banner in a browser run, and the end-to-end acceptance against a real CAD-Preview export (Parts carrying inlet/outlet/wall and a fluid material preflight clean after one Apply; an unmappable role is listed, not dropped).
- **75** — A packaged open of an MMG `.mesh` + `.sol` pair as one mesh with the metric as a field (the `mesh_convert` write round trip is Node-tested; no browser check ran).
- **82** — Time-extrude browser harness run (wiring delivered 2026-12-14, Node-tested only).
- **87** — The Rust/WASM core driven inside a real VS Code webview (verified in Chromium under the real CSP by `check-webview-wasm.mjs`; no integration harness drove it in VS Code).
- **97** — The Field panel Coord frame picker in a browser harness (core, op and MCP delivered Node-tested 2026-12-14; the Lamé thick-cylinder acceptance is analytic).
- **100** — Condition glyphs and load preview in a browser harness run (delivered Node-tested 2026-12-14).
- **101** — The strain-gauge save flow (Inspect button, displacement-field QuickPick) driven in VS Code (viewer half compile-checked only).
- **102** — The Plot Monitors Against Each Other QuickPick flow driven in VS Code (delivered Node-tested 2026-12-11).
- **104** — The run-guards viewer wiring in a VS Code harness (the pure rules and a stub-driver end-to-end are Node-tested; the viewer half is compile-checked only).

### Blocked — CAD-Preview/KKSS

- **1** — KKSS's embedded interaction regression: a probe chart and the Selection panel open together at default and narrow viewport sizes in KKSS's Electron shell, with resizing preserving draft input and focus (mesh owns the layout fix; item 1 above).
- **63** — The shared metric definitions and the same-worst-scaled-Jacobian check in CAD-Preview (item 63 above).
- **74** — The failing drift check inside CAD-Preview's and KKSS's builds, and CAD-Preview's `Cut Plane` → `Clip` rename (item 74 above).
- **11** — A companion Python build carrying PMSH/Zarr/USD to start the first operation increment (item 11 above).
- **32** — A CoSimIO fixture with a non-Kratos participant (item 32 above).

## Non-goals / known constraints

Standing exclusions. Each says what would change our mind; where a narrower version is now worth doing, it names the item that recovers it. Resolved exclusions and superseded decisions are archived in [Roadmap notes](./roadmap-notes.md) rather than repeated here.

- **Output times as a list of ranges.** Closed 2026-11-23 (former item 79) after probing the pinned Kratos sources: `OutputController` supports only `step`/`time` with one interval, and several output processes write the union of their frames, so exact ranges would need a new output process in Kratos, not a case option. *Would change our mind:* an upstream output process that accepts a list of times or ranges.
- **Run progress or convergence inferred from solver stdout.** Progress comes from `vtk_output/` and convergence from solver-published records (`kkss-convergence-v2.jsonl`), never from log lines; a parsed line that changes between Kratos versions would turn into a wrong verdict silently. *Would change our mind:* nothing for verdicts. Narrower versions that respect the rule: monitors refreshed from written frames (former item 26), item 17 (solver-written monitors) and item 70 (terminal runs tracked through the records their driver writes).
- **Adopting meshio++'s returned mesh for operations whose round trip is lossy.** Measured against `@meshioplusplus/wasm 20.1.0` on 2026-12-01 and recorded in `meshCapabilities.ts` (`fidelity.operationFidelity`, the source of truth): `adaptVolume`, `optimizeVolume`, `remesh` and `remeshVolume` drop cell carriers or regions and stay in `ADOPTING_OPS` (`adoptMeshioMesh`), while map-preserving ops (`repair`, `flipNormals`, `removeIslands`, `deviationRegions`, `tessellate`, `decimate`) and the native/oracle ops (`smooth`, `reorder`, `refine`, `mergeNodes`, `linearize`/`simplexify`) are unaffected. Tier 0 re-measures this table at each bump.
- **`runPipeline` for history-carrying batches.** Evaluated 2026-12-14 and not adopted: it is single-shot file-to-file with no intermediate meshes or cancel handle, so it cannot checkpoint between ops for undo and partial completion (see [Roadmap notes](./roadmap-notes.md)). It remains appropriate for history-free conversion chains, which `mesh_convert` already covers.
- **Python-only meshio++ capabilities advertised as bundled.** Point budgets, proximity graphs, PMSH/Zarr/CAE/USD time-series exports and PhysicsNeMo inference are not in the WASM build; they are reachable only through item 11's optional companion, and `mesh_capabilities` names the backend that provides each one. *Would change our mind:* a WASM binding for one of them.
- **Readers gated on vendor libraries the WASM build cannot link** (`vtx` needs ADIOS2, `szplt` needs TecIO). *Would change our mind:* a dependency-free or freely redistributable path.
- **Routing `medit_sol` as a mesh.** A SolAtVertices file carries values with no geometry, so it would open as nothing; the companion rule delivered under former item 75 (a `.sol`/`.solb` read as fields of its sibling `.mesh`, vertex counts matching exactly) is the supported path, and a `.sol` with no mesh beside it stays unopenable.
- **`agglomerate`, `subdivide` and other polyhedral-output operations** stay unoffered until item 10's native polyhedral path admits them; **`retagRegions`** stays unrouted because SubModelParts keep no native region tags; **`fitPrimitives`** is exposed as the `mesh_fit_primitives` report only, not an editing operation.
- **Solvers and coupling outside Kratos's own applications.** CoSimIO and non-Kratos participants, embedded FSI, and the IBQN/randomized-SVD accelerators stay out until a fixture proves them (items 16 and 32); the older ShapeOptimizationApplication stays out because Kratos' own optimization application supersedes it (item 77). Structural contact, thermo-mechanical coupling, DEM and MPM are Kratos' own applications and were never excluded, only absent: items 55 (delivered, acceptance queued), 68 and 69.
- **A dedicated Bolt pretension condition** is deferred (former item 98, probe recorded 2026-12-14): the paired-opposite-Point-loads route is authorable today, and a dedicated condition would have to synthesize load assignments, which generation cannot do from one card. *Would change our mind:* a generation path that can synthesize assignments from one card.
- **Translating machine-facing contracts.** MCP tool, parameter and result names, recipes, sidecars, `.mdpa` keywords and exported numbers stay English and `.`-decimal in every locale (item 15).
- **MCP tools for embedded editors and launchers.** The Flowgraph node editor, the Kratos sidebar, What's New and the command line are ways of reaching capabilities MCP already exposes by path, so they have no headless mirror. Rendering a picture of a view (`view_render`, former item 64) is not such a mirror: no other tool can produce an image, and it drives no editor.
