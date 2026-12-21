# Roadmap

Open work for Kratos MDPA Preview: full meshio++ integration, a unified UI shared with CAD-Preview, and practical mesh-preparation and results-analysis workflows. Delivered features are recorded in `CHANGELOG.md`; implementation architecture is in `AGENTS.md`; historical research and source-review evidence is archived in [Roadmap notes](./roadmap-notes.md).

This page is aspirational, not a release commitment. The current meshio++ baseline is `^21.3.0` (Tier 0); every tier below is scoped against that pin.

## How to read this roadmap

- **IDs are permanent.** An item keeps its number until it is complete; a completed item is removed and its number is retired, never reused or renumbered. Missing IDs are retired. Existing `roadmap item N` references in code, documentation and `CHANGELOG.md` remain valid historical labels; use `former roadmap item N` when referring to a retired item.
- **One state per item:** `Ready` (can start now), `Needs probe` (the first step is a source or runtime probe), `Blocked — Kratos run`, `Blocked — browser/host`, `Blocked — CAD-Preview/KKSS`, or `Standing` (recurring Tier 0 upkeep).
- **Effort** is approximate: **S** = a day or two, **M** = roughly a week, **L** = multi-week.
- **Keep items current.** Each item separates **What remains** (open work) from **Shipped baseline** (only the context needed to bound the remainder) and states **Done when** acceptance criteria. Detailed delivery logs belong in `CHANGELOG.md`, implementation architecture in `AGENTS.md`; remove the item here once its acceptance checks pass.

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

**State:** Standing · **Last bumped:** 2026-12-19, 21.2.0 → 21.3.0 (`^21.3.0`) · **MCP:** no new tool by itself; any newly routed format or operation must appear through `mesh_capabilities` and the existing info/convert tools in the same change.

The 21.3.0 release changes no API, format key or behaviour (lean 98 readers/98 writers, full 100/98; `index.d.ts` and `src/index.mjs` byte-identical to 21.2.0): upstream's 21.3.0 changelog covers desktop workspace, help, navigation, accessibility, settings, macros and selection-set work plus fewer allocations in mesh operations and several readers with bit-identical output, so no routing or timeline classification changes. The 21.2.0 release likewise left the API and live format inventory unchanged (performance/memory work with unchanged results plus a separate desktop GUI package). The 21.1.0 binding added one read-only CAD key `openscad` (`.csg` routes through the full artifact as a static read with a committed `cube.csg` fixture; `.scad` stays unclaimed because evaluating one needs an external `openscad` process the WASM build cannot run, recorded in `meshCapabilities`' `operations.unavailable` and the `MESHIO_READ_CANDIDATES` comment). The 21.0.1 release was bugfix-only and the 21.0.0 release added fourteen format keys plus six gradient operators, all routed. Per-bump findings, measured behaviour and decisions (16.14.0 through 21.3.0: audits, routing, licence statement, performance) live in `AGENTS.md` and `CHANGELOG.md`; the full research baseline is in [Roadmap notes](./roadmap-notes.md).

**Procedure per release:**

- Probe the published tarball (`index.d.ts` diff, exported functions, reader/writer keys, options-awareness, live format inventory, build flags) and classify the upstream changelog before bumping.
- Adopt additive capabilities with a measured test. Record unrouted ones with a reason in `meshCapabilities.ts`'s `operations.unavailable`, and keep `transientAudit.test.ts` unedited unless a classification really changed.
- For each changed format, decide explicitly whether to route it and update `MESHIO_READER_KEYS`/`MESHIO_WRITER_KEYS`, `MESHIO_READ_CANDIDATES`, `EXPORT_MENU_GROUPS`, `SUPPORTED_MESH_EXTENSIONS` and the timeline lists. Every key the live artifact reports is either routed or listed as deliberately absent with a reason, never left unexamined.
- Re-check boundary/ABI changes, integer array types, `readMeshSelective`/`readMetadata` options, behaviour changes in paths the extension relies on, and upstream fixes that retire a local workaround. Admit an in-file timeline only with distinct time values that `readMetadata` can enumerate without a full read (`fellBackToFullRead: false`) and a committed fixture that proves step selection; record the decision in `src/test/fixtures/transient/README.md`.
- Update `package.json`/`package-lock.json`, confirm both `dist/meshio/` variants load and that `locateFile` stays name-aware, re-run the transient audit and per-format options-awareness pins, refresh `mesh_capabilities` expectations, record the packaged `.vsix` size, update the baseline here and in `roadmap-notes.md`, and add a `CHANGELOG.md` entry naming the version and notable capability changes.

Detection is automated by `.github/workflows/meshio-watch.yml`: a weekly job compares the declared range against `npm view @meshioplusplus/wasm version` and files or updates one issue when the latest release falls outside it. It reports rather than acts, because a major bump needs classification, routing and re-audit rather than a version-bump PR.

**Still unrouted by decision:** `agglomerate`, `retagRegions`, `fitPrimitives` (exposed as the read-only `mesh_fit_primitives` report only), `refinePatches` without a `segment:patch` field, the remaining `fitCad` options (`freeformGeneral`, `snapJunctions`, `extendSurfaces`, `sewTolerance`), `subdivide` and other polyhedral-output operations (former item 10), the four name-matched result readers that stay `inputFormat`-only (`ansys_rst_cyclic`, `lsdyna_binout`, `radioss_anim`, `radioss_th`), `neuroglancer` (precomputed chunk directory), `medit_sol` (companion-only beside `.mesh`), read-only result readers whose steps cannot be enumerated without a full read, and the meshio++ 21.0.0 analysis, surface, deformation and cloud kernels scoped in items 111 and 113–115.

**KKSS embedding follow-up:** KKSS copies this extension's `dist/meshio` tree beside its application and MCP bundles. Mesh owns the staged-runtime contract and artifact checks for MCP, meshio++ loaders/WASM variants, and the MMG worker/WASM pair; KKSS copies the artifacts into its layout and repeats its shared CAD/mesh and MMG operations after a lockfile change. Keep runtime separation an explicit response to a demonstrated conflict. The MCP half is `npm run check:staged`; the provider/Electron half is in item 2.

**Acceptance:** the pinned version equals the latest published release (or a documented reason for staying behind is recorded here), the full test suite passes against it, every reader/writer key the live artifact reports is either routed or listed as deliberately absent, and no roadmap item cites a superseded version as its baseline.

## Active work at a glance

| Item | Tier | Title | Effort | State |
|---|---|---|---|---|
| 0 | 0 | Track upstream meshio++ releases | S | Standing |
| 1 | 1 | Improve the UI and unify it with CAD-Preview | L | Blocked — CAD-Preview/KKSS |
| 2 | 1 | Run expensive meshio++ work in cancellable workers | L | Blocked — browser/host |
| 74 | 1 | One design layer shared with CAD-Preview and KKSS | M | Blocked — CAD-Preview/KKSS |
| 111 | 1 | Adopt meshio++ 21.x surface, field and partition kernels | M | Needs probe |
| 112 | 1 | VTK-wasm renderer parity: GPU picking, ray-cast particles/beams and runtime upgrades | M–L | Needs probe |
| 19 | 2 | Plotting: unmet budgets and packaged acceptance | M–L | Blocked — browser/host |
| 113 | 2 | Surface geodesic paths, FVM mesh quality and field critical points | M | Needs probe |
| 114 | 2 | Free-form (FFD) and RBF mesh morphing | M | Needs probe |
| 115 | 2 | OpenFOAM Lagrangian particle clouds | S–M | Needs probe |
| 63 | 3 | Quality metrics a solver cares about | M | Blocked — CAD-Preview/KKSS |
| 116 | 3 | Solver verification of remaining GiDInterface-transcribed problemtypes | M | Blocked — Kratos run |
| 117 | 3 | GeoMechanicsApplication problemtype (consolidation, seepage and staged excavation) | L | Needs probe |
| 118 | 3 | Multi-run and multi-step line-probe profile comparison | M | Ready |
| 119 | 4 | WebGPU rendering and progressive GPU streaming for 10M+ cell meshes | L | Needs probe |

The [Verification queue](#verification-queue) gathers all externally blocked acceptance runs (cross-repo, real-host/Remote-SSH, and solver runs) in one checklist so they can be dispatched together when a host or solver environment is available.

## Tier 1 — Full integration and a unified user experience

Admission criterion: work that enables multiple subsequent features or improves the everyday workflow across the extension.

### 1. Improve the UI and unify it with CAD-Preview — L

**State:** Blocked — CAD-Preview/KKSS · **Depends on:** CAD-Preview and KKSS for the cross-repo parts · **MCP:** UI-only exemption; any new underlying operation discovered during this work still needs parity.

**What remains:**

- Run the cross-repo audit comparing one end-to-end open → inspect → clip → edit → export workflow across both extensions (and KKSS) in dark, light, and high-contrast themes at default and narrow viewport sizes.
- Verify the KKSS-side embedded interaction regression in KKSS's Electron shell: a probe chart and the Selection panel open together without overlapping Selection's Box control, with viewport resizing preserving draft input and keyboard focus.

**Shipped baseline:** local mesh convergence is complete — `doc/ui-design-system.md` documents the 11-recipe generated layer and unified interaction glossary (`Clip`/`Cut Plane`, `Persp`/`Ortho`, `BACK`/`REAR`, `Isolate`), panel docking (`panelLayout.ts`, `check-panel-dock.mjs`), linked contour/curve review (`plotLinkedReview.test.ts`, `check-linked-review.mjs`), aligned Mesh panel styling with a shared beveled navigation cube across both VTK renderers, and `scripts/screenshots/check-ui-audit.mjs` passing 22/22 checks (accessible names, visible keyboard focus, reduced-motion cancellation including `.ui-spinner`, high-contrast icon-accent override, zero page errors).

**Done when:** the same open → inspect → clip → edit → export workflow is verified in both extensions with visual and interaction checks in dark, light, and high-contrast themes at small viewport sizes, and no visible panel action is unreachable by pointer or keyboard in either host.

### 2. Run expensive meshio++ work in cancellable workers — L

**State:** Blocked — browser/host · **Depends on:** real desktop VS Code, Remote-SSH, and KKSS Electron test hosts · **MCP:** the shared execution layer where applicable, with progress/cancellation through the MCP request lifecycle and nothing written to the stdio transport.

**What remains:**

- Publish reproducible latency and memory budgets for very large meshes in real **desktop VS Code** and **Remote-SSH** sessions (extending `npm run bench:large-mesh` and the 2026-10-27 1M-hex code-server load of ~35 s, including timeline frame-cache and auto-LOD thresholds driven inside the host).
- Measure real desktop and Remote-SSH peak memory for the block-wise streaming preview path (the 10M-cell local Node run below is not a remote-host budget).
- Measure end-to-end memory across extension host, filesystem staging and webview delivery together.
- Run KKSS's Electron assertions against the same large-mesh fixtures and staged provider layout.

**Shipped baseline:** all WASM-backed analyses, meshio++ reads/writes and adopting ops already execute in cancellable worker threads with latest-request-wins semantics (`npm run bench:heartbeat` reduces slice host stall from 462 ms to 10 ms; bounded probe replies cap displayed rows at 4,000 while MCP keeps full resolution). Early LOD before full parse (`parseMdpaFile` partial snapshot via `WasmMdpaStreamParser::partialSnapshot` / `earlyPreviewHost.ts` at ≥ 8 MiB) and the block-wise bounded streaming preview past `summaryThresholdMb` (`mdpaBlockReader.ts` / `mdpaPreviewHost.ts`, 12k-cell / 60k-node sample caps) are implemented and locally verified: `mdpaBlockReader.test.ts` (5/5), `earlyPreview.test.ts` (9/9), Chromium `check-lod-preview.mjs` (11/11), `scripts/vscode-host/lod-preview.mjs` (2/2 in code-server 4.151.0), and `npm run bench:stream-mesh` on a 10,077,696-cell / 882.9 MB `.mdpa` fixture (scan median 2,197 ms, sampled LOD median 708 ms, peak 281 MB RSS vs 800 MB Node budget). Packaged host coverage (`npm run check:staged:providers`, `marks.mjs`, `autosave.mjs`, `hot-exit.mjs`, `evaluation-timeline.mjs`, `responsiveness.mjs`, `commands.mjs`, `sidebar-expressions.mjs`) passes in local code-server. Transferable buffers (`transfer-bench.mjs`, ~18–21 ms saving below the 50 ms gate) and `runPipeline` history-carrying batching (no intermediate checkpoints or cancel handle) were evaluated and deliberately not adopted (see Non-goals and [Roadmap notes](./roadmap-notes.md)).

**Done when:** large reads, edits and streamed previews leave the extension host responsive in desktop and Remote-SSH sessions within published latency and memory budgets, cancellation releases resources and leaves geometry and history unchanged, and early/streamed previews supersede cleanly without posting stale geometry.

### 74. One design layer shared with CAD-Preview and KKSS — M

**State:** Blocked — CAD-Preview/KKSS · **Depends on:** item 1 · **MCP:** UI-only.

**What remains:**

- Adopt the canonical `design/ui-tokens.json`, `design/ui-recipes.json` and `scripts/ui-tokens.mjs` marker gates inside KKSS's build so local token or recipe drift fails KKSS's test suite.
- Close remaining glyph parity and resolve the documented glossary differences (`Cut Plane`/`Clip`, `REAR`/`BACK`) across all three products.

**Shipped baseline:** both CAD-Preview and this repository adopted the canonical token/recipe source and generator on 2026-12-19 covering all 11 recipes (`ui-num`, `ui-glyph`, `ui-badge`, `ui-dot`, `ui-button`, `ui-icon-button`, `ui-field`, `ui-segmented`, `ui-section-header`, `ui-toast`, `ui-spinner` with `@keyframes ui-spin` and reduced-motion override). `webview/design-system.css` is generated between `GENERATED:UI_TOKENS`/`GENERATED:UI_RECIPES` markers, `npm run ui:tokens` checks or rewrites it, `src/test/uiTokens.test.ts` fails on local drift, and `npm run check:ui-drift` confirms CAD-Preview tokens and recipes are in sync with only documented KKSS differences remaining. The mechanism remains verbatim copies with a failing per-repo drift check rather than a shared npm package until the file stabilises.

**Done when:** a divergent local token or recipe edit fails that repository's check in all three products, one token change propagates after each product's next build, and `doc/ui-design-system.md` describes only what ships.

### 111. Adopt meshio++ 21.x surface, field and partition kernels — M

**State:** Needs probe · **Depends on:** Tier 0 (`@meshioplusplus/wasm ^21.3.0`) · **MCP:** add `mesh_mass_properties` (or extend `mesh_analyze`), add `subdivideSurface`, `denoiseSurface` and `smoothField` to `mesh_transform`, add `mesh_merge_partitions`, and refresh `mesh_capabilities`.

**Why:** `src/parser/meshCapabilities.ts` currently lists meshio++ 21.0.0's `massProperties`, `subdivideSurface`, `denoiseSurface`, `smoothField` and `mergePartitions` as unrouted kernels with no viewer or MCP surface yet, noting `massProperties` and `subdivideSurface` as the first candidates. Adopting them closes high-value surface preparation, mass/inertia inspection, field smoothing and partitioned-mesh reassembly workflows without adding a new dependency.

**What it delivers:**

- **Probe first:** measure carry → op → adopt fidelity, carrier survival (`mdpa:id`, `kratos:kind`, `gmsh:physical`, `kratos:smp`), return maps, and cancellation/worker timing for each kernel against `@meshioplusplus/wasm ^21.3.0`; classify any lossy topology op in `ADOPTING_OPS` and update `operationFidelity`.
- **`massProperties`:** read-only volume/area, center of mass, inertia tensor and principal axes per model or SubModelPart (refusing open or non-orientable surfaces cleanly when volume inertia is requested), exposed in the Inspect/Measure UI and MCP.
- **`subdivideSurface` and `denoiseSurface`:** undoable surface refinement (Loop / Catmull-Clark where surface-only) and feature-preserving surface denoising as `OpRecord`s in worker threads, with explicit ID/SubModelPart/field handling.
- **`smoothField`:** undoable mesh-aware Laplacian/Taubin smoothing of a selected Nodal scalar or vector field, preserving original geometry and entity IDs.
- **`mergePartitions`:** reassembling rank-partitioned meshes (the inverse of `mesh_partition` / MPI domain decomposition) into one model, welding shared interface nodes, preserving SubModelParts and fields, and reporting partition-boundary diagnostics.

**Done when:** every adopted kernel has live-WASM parity and fidelity tests on real fixtures, runs in a cancellable worker with undo/redo where mutable, exposes full MCP parity, and leaves `mesh_capabilities` with zero stale unavailable entries for the adopted operations.

### 112. VTK-wasm renderer parity: GPU picking, ray-cast particles/beams and runtime upgrades — M–L

**State:** Needs probe · **Depends on:** upstream Kitware VTK-wasm releases beyond `9.7.20261206` · **MCP:** UI-only exemption; `view_render` shares the same backend and benefits automatically.

**Why:** VTK-wasm is now the default renderer (since 6.1.0), but `doc/guide/renderer.md` records two capabilities that still belong exclusively to the legacy `vtk.js` fallback because the pinned VTK-wasm build does not wrap `vtkHardwareSelector` or `vtkOpenGLStickMapper`: GPU ID-buffer box/lasso selection (VTK-wasm falls back to a capped pick grid) and ray-cast spheres/tubes for particle and beam layers (VTK-wasm draws tessellated glyphs).

**What it delivers:**

- Track upstream Kitware VTK-wasm releases beyond `9.7.20261206` with the existing pinned-checksum download and CSP-safe glue verification (`npm run vtkwasm:prepare`).
- Adopt `vtkHardwareSelector` for exact GPU ID-buffer box and lasso selection under VTK-wasm once wrapped upstream (or evaluate an offscreen cell-ID color pass in the VTK-wasm backend if upstream remains unexposed).
- Adopt `vtkOpenGLStickMapper` (or instanced impostor rendering) for crisp, low-memory particle spheres and beam tubes without tessellation overhead on large DEM and frame models.
- Keep `doc/guide/renderer.md`, `doc/guide/volume-view.md` (which currently still carries a pre-6.x note about VTK-wasm volume view) and `doc/vtk-js-evaluation.md` aligned with measured backend capabilities.

**Done when:** box/lasso selection and particle/beam rendering reach functional parity between VTK-wasm and `vtk.js` on the DEM and beam fixtures, Playwright visual/interaction checks pass under both backends, and `doc/guide/renderer.md` reflects only genuine remaining differences.

## Tier 2 — Extension workflows and maintainability

Admission criterion: useful extension-level capabilities that build on the integrated kernel and existing document/run infrastructure.

### 19. Plotting: unmet budgets and packaged acceptance — M–L

**State:** Blocked — browser/host · **Depends on:** item 2 · **MCP:** extend the existing plotting/run tools through the same host implementation; presentation-only changes remain exempt.

**What remains:**

- Measure and publish reproducible end-to-end memory, latency, responsiveness and cancellation budgets inside **desktop VS Code**, **Remote-SSH** and the **webview** for million-row tables and large mesh/history inputs — covering filesystem staging, worker/WASM lifetime, cache retention and webview delivery (the packaged code-server runs prove behaviour, not desktop or remote-filesystem budgets).
- Run the same plotting acceptance checks in KKSS's Electron shell alongside item 2.

**Shipped baseline:** Node-level budgets passed on 2026-10-16 (`npm run bench:plot`, 1M-row table). Delivered 2026-12-19: persistent caching for table and verified run-bound sources with a companion directory-stat shortcut (verified run-bound histories still verify receipt/source/companion revisions before and after hits); the explicit gap-aware `resample` recipe transform; the version-1 user-supplied `.kkss-legacy-evidence.json` contract resolved to verified/unverified/unresolved with export protection and no ownership inference from current bytes or paths; and native polyhedral faces for exterior-boundary extraction (former item 10). Retained fixed snapshots and no-silent-reread behaviour are pinned by `plotFollow.test.ts` and `check-fem-plots-vsix.mjs`; `scripts/screenshots/check-plot-matrix-vsix.mjs` passes in local code-server 4.151.0 covering the real **Add analysis ▸ resample** flow, saved recipes, CSV+`.kratosplot.json` export and the installed MCP legacy-evidence contract.

**Done when:** the budgets pass in a real desktop and a Remote-SSH session with fixtures, commands, thresholds and results published, the packaged checks pass without regressing existing plotting behaviour, and legacy-run import distinguishes verified ownership from unverified or unresolved data.

### 113. Surface geodesic paths, FVM mesh quality and field critical points — M

**State:** Needs probe · **Depends on:** Tier 0 (`@meshioplusplus/wasm ^21.3.0`) · **MCP:** add `mesh_geodesic_path`, extend `mesh_quality` with an `fvm` metric group, and add `field_critical_points`.

**Why:** meshio++ 21.0.0 ships `shortestPath`, `geodesicVoronoi`, `attachFvmQuality` and `criticalPoints`, all recorded as unrouted in `src/parser/meshCapabilities.ts`. They directly fill three everyday engineering inspection gaps: measuring true along-surface distances on curved geometries, checking finite-volume face quality for CFD/OpenFOAM/Kratos Fluid meshes, and locating local field extrema/saddles beyond a single global min/max.

**What it delivers:**

- **Geodesic shortest paths & Voronoi regions (`shortestPath`, `geodesicVoronoi`):** pick two or more surface nodes/points to trace the shortest surface polyline, display geodesic vs Euclidean distance, optionally sample a field along the geodesic path into the Plots pane, and partition a surface into geodesic SubModelParts from seed nodes.
- **FVM mesh quality (`attachFvmQuality`):** face non-orthogonality, face skewness and cell-to-cell volume-ratio jump integrated into the Quality panel's "Color by" overlay and `mesh_quality`, alongside FEM scaled Jacobian (item 63), with worst-face navigation.
- **Field critical points (`criticalPoints`):** detect local minima, maxima and saddle points of a Nodal scalar field, display them as toggleable markers in the viewport and as a sortable table in the Inspect/Field panel, and return them over MCP.

**Done when:** probe measurements confirm exact node/cell correspondence on curved surface and 3D volume fixtures, all three capabilities run in cancellable workers with MCP parity and unit/parity tests, and `mesh_capabilities` drops the adopted kernels from `operations.unavailable`.

### 114. Free-form (FFD) and RBF mesh morphing — M

**State:** Needs probe · **Depends on:** Tier 0 (`@meshioplusplus/wasm ^21.3.0`) · **MCP:** add `deformFfd` and `deformRbf` operations to `mesh_transform` with control-cage / control-point specifications and cell-inversion diagnostics.

**Why:** Engineers running parametric aerodynamic, structural or shape-optimization studies often need smooth, boundary-preserving mesh deformations without re-meshing from CAD. meshio++ 21.0.0 already exposes `deformFfd` and `deformRbf` in the shipped WASM build, and the extension already has a fast Rust/WASM `invertedCells` check (`cell_inversion.rs`) to guard against folded or inverted elements.

**What it delivers:**

- **FFD (`deformFfd`):** define an axis-aligned or local-frame control lattice around a model or SubModelPart, move lattice control points, preview the displaced mesh, and commit as an undoable `OpRecord`.
- **RBF (`deformRbf`):** specify anchor and moved control points (or fixed SubModelPart boundaries plus displaced target parts) with kernel radius/basis selection to morph interior volume nodes smoothly while holding pinned boundaries fixed.
- **Safety and data contract:** preserve all node/entity IDs, Properties, SubModelParts, constraints and fields; run `invertedCells` before committing and warn or refuse (configurable) when any cell folds or inverts.

**Done when:** both morphers run in cancellable workers, preserve the full MDPA data contract, report `invertedCells` counts accurately, support undo/redo and MCP parity, and pass round-trip tests on 2D surface and 3D tetrahedral/hexahedral fixtures.

### 115. OpenFOAM Lagrangian particle clouds — S–M

**State:** Needs probe · **Depends on:** Tier 0 (`@meshioplusplus/wasm ^21.3.0`) · **MCP:** extend `mesh_info`, `mesh_convert` and timeline/series discovery to accept OpenFOAM `lagrangian/<cloud>` directories.

**Why:** The extension already reads OpenFOAM cases (`doc/guide/openfoam.md`) and renders/analyzes particle meshes with radius and field coloring (`sphereElements.ts`, `spherePanel.ts`), while `meshCapabilities.ts` records `readOpenfoamCloud` as an unrouted 21.0.0 kernel. Wiring it lets multiphase CFD users inspect spray, bubble and discrete-phase particle clouds alongside their Eulerian flow mesh.

**What it delivers:**

- Probe `readOpenfoamCloud` against real OpenFOAM time-directory `lagrangian/<cloud>` fixtures (ASCII and binary, with `positions`, `d`, `U`, `T`, `rho`).
- Map particle clouds into `VTK_VERTEX` blocks with `RADIUS = d / 2` (when diameter is present) and Nodal/Elemental particle fields, so the existing Sphere/Particle panel, timeline playback, field colormaps and histograms work out of the box.
- Support side-by-side or overlay inspection of a Lagrangian cloud with its parent OpenFOAM Eulerian mesh in split/linked views.

**Done when:** committed OpenFOAM Lagrangian fixtures open in the preview and via MCP, step through time directories cleanly, render with physical particle radii in the Sphere panel, and remove `readOpenfoamCloud` from `meshCapabilities`' unavailable list.

## Tier 3 — Case authoring and result evaluation

Admission criterion: workflows that build on Tier 1/2 infrastructure — authoring richer cases and evaluating their results.

### 63. Quality metrics a solver cares about — M

**State:** Blocked — CAD-Preview/KKSS · **Depends on:** CAD-Preview's quality gate consumer · **MCP:** `mesh_quality` returns the new metrics and accepts a metric list.

**What remains:**

- Extract the solver-relevant quality metric definitions into a shared canonical module copied by both this repository and CAD-Preview with an automated drift check (following the `design/ui-tokens.json` pattern in item 74).
- Add a cross-extension parity test verifying that both extensions report the exact same worst scaled Jacobian on the same `.mdpa` fixture.

**Shipped baseline:** this repository's half delivered 2026-11-10 / 2026-12-01 / 2026-12-12 — scaled Jacobian (true corner tangents for quadratic cells), skewness, warpage, taper, tetrahedral radius ratio and size against the block median in `src/parser/elementMetrics.ts` (with Rust/WASM acceleration in `crates/mdpa-core/src/metrics.rs`), the Quality panel "Color by" overlay, and worst-cell navigation with sliver collapse.

**Done when:** a unit cube hexahedron reads scaled Jacobian 1 in both extensions, an inverted corner reads negative and is selected by the “invalid” filter in both, and the same MDPA reports the same worst scaled Jacobian in this extension and in CAD-Preview's quality gate.

### 116. Solver verification of remaining GiDInterface-transcribed problemtypes — M

**State:** Blocked — Kratos run · **Depends on:** a Kratos install providing `FluidDynamicsApplication`, `ConvectionDiffusionApplication`, `ShallowWaterApplication` and `CompressiblePotentialFlowApplication` · **MCP:** no new tools; fixes any `case_generate` / `case_validate` drift uncovered by real solver runs.

**Why:** `doc/guide/gidinterface-sync.md` notes that while `fluid`, `structural`, `convectionDiffusion`, `contact`, `fsi`/`cosim`, `optimization`/`rom` and `dem`/`mpm` have real Kratos verification harnesses, five built-in problemtypes (`compressibleFluid`, `embeddedFluid`, `freeSurface`, `buoyancy`, `conjugateHeatTransfer`) are still transcribed from GiDInterface's writers without live solver verification.

**What it delivers:**

- Minimal, fast, deterministic solver-verification harnesses (`scripts/verify-*/run.mjs`) for each of the five problemtypes generating `ProjectParameters.json` and `Materials.json` through `case_generate` and running them against the pinned Kratos release.
- Physical sanity assertions on the resulting VTK/GiD outputs (finite fields, expected boundary values, non-trivial velocity/temperature/distance/pressure response) and fixes for any schema, process-name or constitutive-law drift discovered against Kratos.
- Updated verification notes in `doc/guide/gidinterface-sync.md` and `doc/guide/simulation.md`.

**Done when:** all five problemtypes generate, solve to completion without manual JSON edits against the pinned Kratos install, pass physical sanity checks on their written outputs, and leave no built-in problemtype unverified.

### 117. GeoMechanicsApplication problemtype (consolidation, seepage and staged excavation) — L

**State:** Needs probe · **Depends on:** Kratos `GeoMechanicsApplication` install for schema and solver probe · **MCP:** automatically exposed through `problemtype_list`, `problemtype_describe`, `case_validate`, `case_generate` and `case_run`, plus Python problemtype port.

**Why:** `GeoMechanics` is the largest actively maintained Kratos application still listed under "Not provided" in `doc/guide/gidinterface-sync.md`. Much of the supporting machinery already exists in this extension: multi-stage cases (former item 57), UP coupled elements and Mohr–Coulomb / Modified Cam-Clay constitutive laws (shipped for MPM), initial-condition field mapping (former item 58), and restart/continuation (former item 29).

**What it delivers:**

- **Probe first:** inspect Kratos `GeoMechanicsApplication`'s `ProjectParameters.json`, `MaterialParameters.json`, element names (`UPwSmallStrainElement2D*` / `3D*`, interface elements), processes (`apply_phreatic_line_pw_process`, `apply_k0_procedure_process`, `deactivate_model_part_operation`), and staged-analysis runner against the pinned Kratos release.
- **Built-in `geomechanics` problemtype:** 2D plane-strain / axisymmetric and 3D porous-media (`U-Pw`) consolidation and steady/transient seepage, K0 / geostatic stress initialization, hydrostatic/phreatic water-pressure conditions, Mohr–Coulomb and Modified Cam-Clay material presets, and staged excavation/construction activation via SubModelPart stages.
- **Verification:** end-to-end solver harness covering a 1D Terzaghi consolidation check and a staged excavation / phreatic seepage case, plus preflight checks for missing pore-pressure or drainage boundary conditions.

**Done when:** `geomechanics` passes `case_validate` and `case_generate`, solves the Terzaghi consolidation and staged-seepage verification cases against Kratos with pore-pressure/settlement invariants within tolerance, ships its Python problemtype port, and leaves `gidinterface-sync.md`'s "Not provided" list.

### 118. Multi-run and multi-step line-probe profile comparison — M

**State:** Ready · **Depends on:** existing `plot_build`, line-probe sampling and run-binding contracts · **MCP:** extend `plot_build` / line-sampling tools with multi-source profile overlays and difference metrics (L2, L∞, MAE).

**Why:** The viewer supports single-entity histories, regional monitors and split-view 3D comparison, but comparing a spatial profile along a line (such as centerline velocity, boundary-layer profile, temperature gradient or stress-linearization path) across multiple runs (mesh convergence, solver settings, parametric sweep) or against an experimental CSV currently requires exporting each profile and plotting externally.

**What it delivers:**

- A reusable **Profile comparison** recipe in the Plots workspace and `plot_build` that samples the same line (by endpoints or named saved line) across multiple result files, runs (with optional verified `plot_run_bind` provenance) or time steps, plus optional experimental/reference CSV overlays.
- Quantitative comparison summary per pair (common-arc-length resampling via the existing gap-aware `resample` transform, reporting L2, max absolute difference and relative error without inventing values across gaps).
- Linked 3D viewport highlight showing the shared probe line and hover-synced cursor position along the profile.

**Done when:** users and MCP clients can overlay line-probe profiles from 2+ runs/steps and a reference CSV in one saved `.kratosplot.json` recipe, difference metrics are pinned by analytical field fixtures, and unit + Chromium/packaged plot tests pass.

## Tier 4 — Long-term platform bets

Admission: an L-sized, multi-phase change to how the extension is built rather than what it does. (Former item 87, the Rust/WASM compute core, delivered Phases 1–4 and closed with its probed-and-skipped set recorded in [Roadmap notes](./roadmap-notes.md); its packaged VS Code webview check passed in `scripts/vscode-host/webview-wasm.mjs`.)

### 119. WebGPU rendering and progressive GPU streaming for 10M+ cell meshes — L

**State:** Needs probe · **Depends on:** item 2 (host/Remote-SSH memory budgets), item 112 (VTK-wasm runtime upgrades), and upstream WebGPU availability in VS Code's Electron webview · **MCP:** renderer-only; `view_render` uses the active backend.

**Why:** With block-wise LOD streaming (item 2) enabling 10M+ cell `.mdpa` previews on a bounded host memory budget, WebGL2 becomes the next architectural ceiling: it lacks depth peeling for translucent wireframes over opaque surfaces (`doc/guide/renderer.md`), incurs high single-threaded draw-call overhead on multi-part assemblies, and forces full CPU-to-GPU buffer copies on frame changes.

**What it delivers:**

- **Probe first:** benchmark Kitware's VTK-wasm WebGPU backend inside VS Code's Electron webview (adapter availability, CSP impact, shader compilation time, and fallback to WebGL2 / `vtk.js` when WebGPU is unavailable).
- **Feature-gated WebGPU backend:** opt-in renderer mode under `kratos.preview.renderer` with hardware-accelerated order-independent transparency (fixing translucent wireframe occlusion over opaque surfaces) and instanced rendering for large particle/beam/glyph scenes.
- **Progressive GPU buffer residency:** stream chunked surface/LOD buffers directly into GPU memory from the block-wise reader without materializing full duplicate JS typed arrays in the webview heap.

**Done when:** the WebGPU spike publishes reproducible VS Code desktop measurements comparing frame time, startup latency and GPU/webview heap against WebGL2 on a ≥ 5M-cell fixture, graceful fallback to WebGL2/`vtk.js` is verified when WebGPU is absent, and an explicit adopt-or-drop decision is recorded in [Roadmap notes](./roadmap-notes.md).

## Verification queue

Externally blocked acceptance runs grouped by blocker so they can be executed in batches when the corresponding host, sibling repository, or solver environment is available. An item leaves this queue when its check passes (retiring the item if no other work remains) or is recorded as failed with a scoped follow-up.

### Blocked — CAD-Preview/KKSS

- **1** — Cross-repo open → inspect → clip → edit → export workflow comparison across both extensions in dark/light/high-contrast themes at narrow viewports, plus KKSS's Electron embedded interaction regression (probe chart + Selection panel open together without overlapping Selection's Box control, resize preserving draft input and focus).
- **63** — Shared canonical quality-metric module with drift check and identical worst-scaled-Jacobian parity test in CAD-Preview.
- **74** — Failing token/recipe drift check inside KKSS's build, glyph parity, and glossary alignment (`Cut Plane`/`Clip`, `REAR`/`BACK`) across all three products.

### Blocked — browser/host

- **2** — Desktop VS Code and Remote-SSH latency and peak-memory budgets for large meshes and block-wise streaming previews, end-to-end host + staging + webview memory measurements, and KKSS Electron fixture assertions.
- **19** — Desktop VS Code, Remote-SSH and webview end-to-end latency, memory, responsiveness and cancellation budgets for 1M-row tables and large mesh/history plots, plus KKSS Electron checks.

### Blocked — Kratos run

- **116** — Live Kratos solver-verification harnesses for `compressibleFluid`, `embeddedFluid`, `freeSurface`, `buoyancy` and `conjugateHeatTransfer`.

## Non-goals / known constraints

Standing exclusions. Each says what would change our mind; where a narrower version is now worth doing, it names the item that recovers it. Resolved exclusions and superseded decisions are archived in [Roadmap notes](./roadmap-notes.md) rather than repeated here.

- **Output times as a list of ranges.** Closed 2026-11-23 (former item 79) after probing the pinned Kratos sources: `OutputController` supports only `step`/`time` with one interval, and several output processes write the union of their frames, so exact ranges would need a new output process in Kratos, not a case option. *Would change our mind:* an upstream output process that accepts a list of times or ranges.
- **Run progress or convergence inferred from solver stdout.** Progress comes from `vtk_output/` and convergence from solver-published records (`kkss-convergence-v2.jsonl`), never from log lines; a parsed line that changes between Kratos versions would turn into a wrong verdict silently. *Would change our mind:* nothing for verdicts. Narrower versions that respect the rule: monitors refreshed from written frames (former item 26), former item 17 (solver-written monitors) and former item 70 (terminal runs tracked through the records their driver writes).
- **Adopting meshio++'s returned mesh for operations whose round trip is lossy.** Measured against `@meshioplusplus/wasm 20.1.0` on 2026-12-01 and recorded in `meshCapabilities.ts` (`fidelity.operationFidelity`, the source of truth): `adaptVolume`, `optimizeVolume`, `remesh` and `remeshVolume` drop cell carriers or regions and stay in `ADOPTING_OPS` (`adoptMeshioMesh`), while map-preserving ops (`repair`, `flipNormals`, `removeIslands`, `deviationRegions`, `tessellate`, `decimate`) and the native/oracle ops (`smooth`, `reorder`, `refine`, `mergeNodes`, `linearize`/`simplexify`) are unaffected. Tier 0 re-measures this table at each bump.
- **`runPipeline` for history-carrying batches.** Evaluated 2026-12-14 and not adopted: it is single-shot file-to-file with no intermediate meshes or cancel handle, so it cannot checkpoint between ops for undo and partial completion (see [Roadmap notes](./roadmap-notes.md)). It remains appropriate for history-free conversion chains, which `mesh_convert` already covers.
- **Python-only meshio++ capabilities advertised as bundled.** Point budgets, proximity graphs, PMSH/Zarr/CAE/USD time-series exports and PhysicsNeMo inference are not in the WASM build; they are reachable only through former item 11's optional companion, and `mesh_capabilities` names the backend that provides each one. *Would change our mind:* a WASM binding for one of them.
- **Readers gated on vendor libraries the WASM build cannot link** (`vtx` needs ADIOS2, `szplt` needs TecIO, `openvdb` needs OpenVDB). *Would change our mind:* a dependency-free or freely redistributable path.
- **Routing `medit_sol` as a mesh.** A SolAtVertices file carries values with no geometry, so it would open as nothing; the companion rule delivered under former item 75 (a `.sol`/`.solb` read as fields of its sibling `.mesh`, vertex counts matching exactly) is the supported path, and a `.sol` with no mesh beside it stays unopenable.
- **`agglomerate`, `subdivide` and other polyhedral-output operations** stay unoffered: former roadmap item 10's native polyhedral path deliberately did not adopt them, and they remain a standing decision; **`retagRegions`** stays unrouted because SubModelParts keep no native region tags; **`fitPrimitives`** is exposed as the `mesh_fit_primitives` report only, not an editing operation.
- **Solvers and coupling outside Kratos's own applications.** CoSimIO and non-Kratos participants, embedded FSI, and the IBQN/randomized-SVD accelerators stay out until a fixture proves them (former item 16; MPI/Trilinos variants landed and were verified under former item 32, while CoSimIO/non-Kratos participants remain out). The older ShapeOptimizationApplication stays out because Kratos' own optimization application supersedes it (former item 77). Structural contact, thermo-mechanical coupling, DEM and MPM are Kratos' own applications and were never excluded, only absent: contact (former item 55), thermo-mechanical (former item 68) and DEM/MPM (former item 69) are verified and ship; GeoMechanics is queued as item 117.
- **A dedicated Bolt pretension condition** is deferred (former item 98, probe recorded 2026-12-14): the paired-opposite-Point-loads route is authorable today, and a dedicated condition would have to synthesize load assignments, which generation cannot do from one card. *Would change our mind:* a generation path that can synthesize assignments from one card.
- **Thermal primal in Structural Optimization (former item 77, closed 2026-12-19 as blocked upstream).** The probe `scripts/verify-optimization-rom/probe-thermal-response.mjs` against Kratos 10.4.4 enumerates OptimizationApplication's `ResponsesController.supported_responses` (no thermal/ConvectionDiffusion response type) and shows ConvectionDiffusionApplication's `point_temperature` response is a standalone `AdjointResponseFunction`, not an OptimizationApplication `BaseResponseFunction`. Coupled-solver ANN modes also remain unoffered with coupled ROM training. *Would change our mind:* upstream adds a thermal response type to OptimizationApplication's ResponsesController/base response factory.
- **Training orchestration and hosted companion runtimes.** The optional Python companion discovers capabilities, converts companion-only mesh formats, exports streaming datasets and compares predicted fields; it does not launch training runs or assume the problemtype Pyodide runtime hosts native Python, Torch or CUDA dependencies. *Would change our mind:* an explicit training-orchestration scope with a local companion process lifecycle.
- **Translating machine-facing contracts.** MCP tool, parameter and result names, recipes, sidecars, `.mdpa` keywords and exported numbers stay English and `.`-decimal in every locale (former item 15).
- **MCP tools for embedded editors and launchers.** The Flowgraph node editor, the Kratos sidebar, What's New and the command line are ways of reaching capabilities MCP already exposes by path, so they have no headless mirror. Rendering a picture of a view (`view_render`, former item 64) is not such a mirror: no other tool can produce an image, and it drives no editor.
