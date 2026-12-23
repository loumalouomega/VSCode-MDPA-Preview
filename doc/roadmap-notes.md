# Roadmap notes

Archive of the research baseline, source reviews and external references behind the roadmap. It records what was examined and why an item was proposed; it is not the backlog. Some mappings below were delivered or retired after the review date, including item numbers that no longer appear in [`roadmap.md`](./roadmap.md). Delivered behaviour is recorded in `CHANGELOG.md` at the repository root, and implementation detail in `AGENTS.md`.

**Current state:** the roadmap's Tier 0 records the active meshio++ pin and baseline. Later decisions override older notes where they differ; for example, VTK-wasm became the default renderer in 6.1.0 after the earlier reviews below.

## Research baseline

Reviewed `/home/vicente/src/meshioplusplus` and the published WASM artifacts on **2026-09-29**, including releases 16.23.0–16.25.0 (re-probed 2026-09-30 against 16.27.0, 2026-10-09 against 16.32.0, 2026-10-19 against 17.8.0 and 2026-10-22 against 17.11.0: same inventory, see Tier 0), `bindings/wasm/js_bindings.cpp`, and `src/wasm/index.d.ts`. The extension now declares `@meshioplusplus/wasm: ^21.3.0`; sequential and OpenMP builds were loaded and probed alongside the previous packaged runtime (re-probed 2026-12-09 against 21.0.0: fourteen new keys, EnSight transient, gradient operators adopted — see Tier 0; re-probed 2026-12-10 against 21.0.1: identical inventory, bugfix only; re-probed 2026-12-12 against 21.1.0: one new read-only CAD key `openscad`, `.csg` routed, `.scad` deliberately absent — see Tier 0; re-probed 2026-12-17 against 21.2.0: identical inventory and byte-identical typings/wrappers, performance and memory work with unchanged results — see Tier 0; re-probed 2026-12-19 against 21.3.0: identical inventory, export list and byte-identical typings/wrappers, desktop/docs/accessibility work plus bit-identical allocation reductions — see Tier 0).

**16.25.0 keeps the WASM format inventory stable and adds operation exports.** The live probe found 76 readers, 68 writers, and 37 options-aware readers in both 16.22.0 and 16.25.0; no format key was added or removed, and `hasCgnslib` remains true. New bindings cover feature edges, Hausdorff distance, region editing, periodic-node matching, quality gates, agglomeration options, and sequence blending/resampling. Operation results are integrated through fidelity-checked adapters; agglomeration stays unavailable for editable Kratos models because polyhedral cells exceed the model representation. The 16.25.0 declarations are additive for the functions this extension uses. The host now decodes bzip2 libMesh inputs because the published WASM artifact does not link bzip2.

The three boundary *behaviour* changes are all no-ops here, and each for a different reason worth recording. (1) `val_to_mesh` now feeds polygon/polyhedron blocks to the stored CSR directly, which is internal and semantically identical for what `modelToMeshio` emits. (2) `writeMesh`/`convert`/`convert_surface`/`convert_surface_ops` switched from `resolve_format` to `resolve_write_format`, so a write no longer lets **the file it replaces** choose its format — the fix for upstream's `.dat`→`marc` misresolution. It cannot reach us because `writeMeshioBytes` always passes an explicit key from `MESHIO_WRITE_FORMAT` and throws when it has none, so upstream never resolves by name on any path the extension owns. (3) `encoding: 'raw_appended'` for `vtu` works at runtime but is **absent from the shipped `index.d.ts`**, and `.vtu` is written by our own `vtkXmlWriter` anyway, so it is a new option rather than a missing capability. Separately, `ensight`'s `fortran: true` write option exists in the C++ and Python APIs but is **not exposed in the WASM binding** (`unknown key 'fortran' in the write options`), so there is no decision to make.

**The performance work landed largely where this extension does not call.** 16.15.0–16.21.0 are a large parallelisation and I/O campaign that claims byte-identical operation output. Timed here on a 48,000-tet mesh (16 threads, OpenMP backend, median of 3) across the routed oracles: `reorder` 1.61×, `estimateError` 1.13×, `hessian` 1.10×, `smooth` 1.06×, but `curvature` 0.83×, `surfaceWatertightCheck` 0.87× and `partitionLabels` 0.95× — **mixed, and no reason to claim a speedup in the release notes.** The reason is legible in the changelog: 16.16.0's shared facet/edge tables and 16.19.0's per-operation parallel phases target `extract_surface`, `refine`, `convert_cells(elevate)`, `optimize_volume` and `decimate`, and this extension **replaced every one of those with a native implementation** (`extractSkin.ts`, `refineMesh.ts`, `simplexify.ts`, `meshing.ts`) precisely because the meshio++ path was lossy. The large text-reader gains (Tecplot 2.1×, SU2 3.5×, the C++ `mdpa` reader 3.2×) are real but unmeasurable here: the committed `.tec`/`.dat`/`.msh` fixtures are a few kilobytes, so a 384 KB Exodus read is ~1 ms either way. Whether they matter is a question about a user's file size, not about this bump.

**One fix does reach a routed path silently.** 16.17.0 corrected Exodus `hexahedron20`/`hexahedron27` **node ordering** (SEACAS lists the vertical mid-edges before the top ring, and the Hex27 body centre before the face centres) and added `wedge15`/`pyramid13`. `.e`/`.exo`/`.ex2` are routed, so a file written by another Exodus writer now reads correctly where meshio++ previously scrambled those cells. The same release fixed the same class of bug in Kratos `.mdpa` and taught its reader `Prism3D15`/`Pyramid3D13`; that half is **not reachable** — `mdpa` is parsed natively here — and `geometryMap.ts` already carried `3:13`, `3:15`, `3:18`, `3:27` plus the `prism:15`/`pyramid:13` family fallbacks, so no mapping work was owed.

The following paragraphs retain the prior-release audits as historical evidence.

Reviewed `/home/vicente/src/meshioplusplus` on **2026-09-25**, including its changelog through 16.14.0, `bindings/wasm/js_bindings.cpp`, and capability documentation. The extension declares `@meshioplusplus/wasm: ^16.14.0`. **This is the first bump to cross a major version** — 16 releases from the 15.4.0 baseline, and the measurement below is against the *published* artifact (downloaded and loaded side by side with the installed 15.4.0), not against the changelog's prose.

The WASM boundary is unchanged and that is the load-bearing finding: `git diff v15.4.0..HEAD` over `bindings/wasm/js_bindings.cpp` and `index.d.ts` is **additive only** — one new export (`tensorInvariants`), zero removals, zero signature changes. The v16.0.0 C++ ABI break (`CellType::Custom` moving 76→77 with `Triangle7` appended) is irrelevant to a prebuilt-WASM consumer, so this is a routing exercise, not a compatibility one. The one boundary *behaviour* change is `read_with_info`/`readMeshSelective` for `unv` now taking `ReadOptions`.

Live capability probe, 15.4.0 → 16.14.0: **54 → 76 readers, 57 → 66 writers, 21 → 37 options-aware readers**, no key removed, `hasCgnslib` still true. 16.13.0's `vtx`/`szplt` are **absent from the WASM build entirely** (they need optional ADIOS2/TecIO, which this build does not link), so they need no routing decision. The bundled `dist/meshio/` grows 17.42 MB → 22.47 MB, **+5.05 MB across both variants**.

**22 new reader keys at the 16.14.0 audit.** Eleven are solver *results*: `abaqus_fil`, `ansys_rst`, `ansys_rst_cyclic`, `lsdyna_binout`, `lsdyna_d3plot`, `marc_t19`, `nastran_h5`, `nastran_op2`, `radioss_anim`, `radioss_th`, `xplt`. Seven carry a real extension and are routed (`.fil`, `.rst`/`.rth`, `.d3plot`, `.t19`, `.h5`, `.op2`, `.xplt`); the other four are found upstream by **file name, not extension**, so no extension this extension offers can reach them and they stay `inputFormat`-only. **None is admitted to the in-file timelines**: every one reports `fellBackToFullRead: true`, the `frd` bar. The other eleven were structural CAE formats (`code_aster`, `elmer`, `febio`, `femap`, `libmesh`, `marc`, `mfem`, `mphbin`, `patran`, `radioss`, `z88`). Those were deferred at that audit and are now integrated under the former task 15, completed 2026-09-29; writer formats without a unique extension remain discoverable through MCP's named-writer inventory.

Behaviour changes touching code this extension already runs, all re-measured rather than assumed: the Fluent `ansys` **writer** was rewritten (16.9.0, now emits Fluent's own face-based layout its own reader accepts — the round trip survives, the row-for-row connectivity guarantee does not, and the test now says which); `conservative_interpolate` **lost up to 0.7% of mass** between aligned meshes until 16.14.0 fixed it, which is now pinned positively; UNV's group entity types were **swapped** and its `hexahedron20`/`wedge15` mid-edge order corrected (15.6.0); the Nastran bulk deck is now read **natively** (16.2.0), so `.bdf`/`.fem`/`.nas` open at all where they previously needed a Python twin wasm does not have; MED gained `HEXA27`/`PENTA18` and `triangle7` became a real cell type (16.0.0, `wedge18` and `triangle7` are now mapped to drawable VTK types); COMSOL's quadratic node order was **corrected** (16.1.0); and a non-transient **multi-zone Tecplot file now reads all its zones** instead of silently discarding all but the first (15.5.0).

The transient audit was re-run against 16.14.0 (`src/test/fixtures/transient/README.md`): **no existing classification changed.** Two already-routed readers flipped options-awareness: `unv` (genuinely, and still not admitted) and `ansysinp` (which registers a `ReadOptions` overload for a format with no time axis — the sharpest case of the flag not being capability). `mcpTools.test.ts` now **refuses** any unrouted key left on the `UNEXAMINED_REASON` fallback, so the next release's new formats fail a test until each is routed or its reason is written down. `.github/workflows/meshio-watch.yml` reports a major-version lag on a schedule, because a caret range never crosses a major and Dependabot's minor/patch group structurally cannot propose it.

| Evidence in the local checkout | Roadmap opportunity |
|---|---|
| [WASM bindings](https://github.com/loumalouomega/meshioplusplus/blob/master/bindings/wasm/js_bindings.cpp) and [JavaScript API](https://github.com/loumalouomega/meshioplusplus/blob/master/doc/wasm.md) expose `repair`, `computeCurvature`, `shrinkwrap`, `sobolevDeform`, `remesh`, `remeshVolume`, `optimizeVolume`, `grid`, `voxelize`, and `computeSdf` | Add preparation, analysis, and mesh-generation workflows beyond the operations already integrated. |
| The same binding exposes `diff`, `meshesEqual`, `interpolate`, `slice`, `isosurface`, `split`, `partition`, field-management operations, and provenance functions | Mesh comparison, sampled results, reusable derived meshes, partition exports, and traceable conversions. |
| [WASM pipeline documentation](https://github.com/loumalouomega/meshioplusplus/blob/master/doc/wasm.md) describes `runPipeline` and `convertSurfaceOps`, which keep intermediate meshes inside C++ | Reduce repeated whole-mesh transfers and enable bounded batch processing. |
| [Partition documentation](https://github.com/loumalouomega/meshioplusplus/blob/master/doc/partition.md) covers weights, recorded source indices, and ghost layers; bindings expose `ghostLayers` | Extend the existing partition-label operation into actual domain exports. |
| [Changelog](https://github.com/loumalouomega/meshioplusplus/blob/master/CHANGELOG.md) records FLAC3D group fixes in 10.36.0, curvature in 10.37.0, and repair/shrinkwrap/Sobolev deformation in 10.38.0 | Refresh format fidelity and integrate concrete new operations rather than treating every unused export as a feature request. |
| The changelog explicitly identifies curved tessellation (10.39.0), point budgets, proximity graphs, PhysicsNeMo workflows, and PMSH/Zarr/CAE/USD format additions as Python-only work | Track these separately as optional companion or future-binding work; resolving WASM defects does not automatically port Python code. |
| The 16.x changelog records optional-dependency readers `vtx` (16.13.0, ADIOS2) and `szplt` (16.13.0, TecIO), which the published WASM build **does not link** — `hasAdios2`/`hasTecio` are absent and neither key appears in `availableFormats()` | Nothing to do now, and the reason is worth recording: a format gated on a vendor library this build cannot ship is a different decision from one that merely lacks a wrapper. Revisit only if a dependency-free or freely-redistributable path appears. |
| The 16.x changelog added eleven structural CAE readers while the extension lacked directory and fixed-basename dispatch | Completed 2026-09-29 under former item 15: routed the formats with explicit retry order, marker and companion collection, rank handling, named writers, round-trip fixtures, and documented fidelity limits. |

The historical audits in `src/test/fixtures/transient/README.md` and `AGENTS.md` remain evidence about the versions tested. During integration, replace obsolete expectations with positive capability tests and retain relevant regression fixtures. **The 16.14.0 audit was a live-WASM one** (both artifacts loaded and probed side by side, upstream's own result fixtures staged read-only); earlier entries in this section were source inspection only, and their version claims are evidence about those versions, not about the current pin. A VTK-wasm rendering-runtime evaluation (standalone-session boot, bulk data transfer, and a minimal end-to-end render, testing the shipped webview CSP and required changes) was run and closed on **2026-09-18** with a drop verdict — see [`doc/vtk-wasm-spike.md`](./vtk-wasm-spike.md) for the full findings, measurements, and reproduction steps. That verdict remains evidence about the tested artifact. Item 12 then resolved its blockers for a newer build and shipped VTK-wasm as an **experimental, opt-in** renderer; by decision (2026-09-26) vtk.js remains the default and is not being replaced.

## Magnusim review — 2026-09-21

Implementation review at `af8d059`: read the result exporters, transient-control calculation, function-object writer, pressure conversions and material library, plus `test_transient.py`, `test_result_filter_registry.py` and the relevant local integration paths. This is source/test inspection, not a run of Magnusim or OpenFOAM.

| Source evidence | Concrete local gap / decision |
| --- | --- |
| [`estimate_delta_t` / `resolve_transient_control`](https://github.com/Lilmill2000/Magnusim/blob/af8d05945d3b65cd9daf220554cb08ab0392da2d/magnusim-web/python/cfddesk/project/transient.py) and [transient tests](https://github.com/Lilmill2000/Magnusim/blob/af8d05945d3b65cd9daf220554cb08ab0392da2d/magnusim-web/python/tests/unit/test_transient.py) | Our fluid problemtype writes a fixed time step; add transparent time-step and output-budget guidance. |
| [surface averages and summed `phi` monitors](https://github.com/Lilmill2000/Magnusim/blob/af8d05945d3b65cd9daf220554cb08ab0392da2d/magnusim-web/python/cfddesk/case/function_objects.py) | Existing field integrals are measure-weighted totals, not signed boundary flux or a conservation report. |
| [pressure conversion](https://github.com/Lilmill2000/Magnusim/blob/af8d05945d3b65cd9daf220554cb08ab0392da2d/magnusim-web/python/cfddesk/units/pressure.py) | The native OpenFOAM parsed-field interface does not retain `dimensions`; raw `p` cannot safely be labelled Pa. |
| [material library](https://github.com/Lilmill2000/Magnusim/blob/af8d05945d3b65cd9daf220554cb08ab0392da2d/magnusim-web/python/cfddesk/materials/library.py) | Problemtypes define constitutive laws and numeric defaults but lack a reusable physical-material catalog with provenance and unit conversion. |
| [volume threshold exporter](https://github.com/Lilmill2000/Magnusim/blob/af8d05945d3b65cd9daf220554cb08ab0392da2d/magnusim-web/python/tools/export_iso_volume.py) | `thresholdCells.ts` already provides a view-only threshold. Extend it to quantitative extraction/export; do not add a duplicate filter. |
| [streamline exporter](https://github.com/Lilmill2000/Magnusim/blob/af8d05945d3b65cd9daf220554cb08ab0392da2d/magnusim-web/python/tools/export_particle_trace.py) | Add seeded trajectories from actual volume velocity; its PyVista implementation is not available automatically in vtk.js. |

## ElmerStudio review — 2026-10-31

Source review of [ElmerStudio](https://github.com/loumalouomega/ElmerStudio) at `b1be253` (2026-10-30, GPL-2.0-or-later), a COMSOL-style Qt model builder for Elmer FEM: read its unit evaluator, parameter and selection handling, study runner, probes, datasets, derived values, material status table, meshing presets and its known-limitations page. This is source inspection, not a run of Elmer; only ideas transfer, no code. Geometry and meshing-size findings are scoped in CAD-Preview's roadmap and cross-mode workflow findings (dependency reports, multi-parameter and geometry sweeps, recovery, the wizard) in KKSS's; this table keeps what lands in this extension.

| Source evidence | Concrete local gap / decision |
| --- | --- |
| `core/units.py`: `10[mm]`/`20[degC]` bound to the operand before the bracket, a seven-exponent `Dim` deduced per expression, `unit_warnings` that warn and still apply the SI value | Problemtype fields already declare `unit` (`src/problemtype/types.ts`) and presets convert into it, but typed values are bare numbers and there are no case-level parameters. Item 27. |
| `core/datasets.py`: chainable Mirror, Revolution 2D (start angle, sweep, layers), Parametric Extrusion and Cut Plane views that delegate every evaluation to the base solution | `mesh_derive` `mirror`/`revolve` write a static file; nothing expands a symmetric or axisymmetric RESULT on screen while the timeline and field picker keep working. Item 24. |
| `ui/plots.py: click_values` (Evaluation 2D/3D: one row per click, every plot of the group in its unit) and `evaluate_derived` over a sweep (one row per run, swept parameter first) | Inspect shows one pick at a time and Plot over time covers one entity; there is no accumulating evaluation table and no "quantity per run" view. Item 25. |
| `core/probes.py` + `main_window.update_probes(live=True)`: probe columns re-read from the frames written so far, at most every 2 s, skipping the newest (possibly half-written) file | Saved monitors are evaluated post-run only; the RunManager already watches `vtk_output/`. Item 26 (distinct from item 17's solver-written monitors). |
| `ui/settings.py: _matprops` + `required_matprops`: required rows first with a status icon, a missing value is a node error naming the properties | The material rulebook validates assignments in the dry run, but there is no per-law "required / provided / from preset / missing" table before Generate. Item 28. |
| `core/study_runner.py`: initial values from another study (refused with a reason when the mesh differs) and "reuse solution from previous sweep step" through restart files | No problemtype writes or reads a Kratos restart; KKSS's sweep warm start needs this half. Item 29. |
| `ui/plots.py`: Polar plot group, Radiation Pattern and Directivity; Global plots against the swept parameter | `PLOT_FAMILIES` has no polar family, and a plot cannot take a case parameter as its x axis across runs. Item 30. |
| `core/meshing.py: SIZE_PRESETS`, flow halving, `acoustics.acoustic_hmax` = c_min/(5·f_max) | Problemtypes know the physics and `timeStepEstimate.ts` already estimates from mesh and case; nothing hands a recommended element size to the CAD mesher. Item 33 (CAD-Preview owns the presets). |
| `Solution._operator_funcs`: `aveop`/`intop`/`maxop` usable inside any result expression | `fieldCalc` formulas and formula seeds see x, y, z and fields but no regional scalar; `region.ts` already computes those reductions for plots and monitors. Delivered (item 34, 2026-11-01). |
| `MessagesPane.add(node=)`: every message about a node is a link to it | Preflight findings carry `conditionId`, `lawId`, `propertyId` and `entityIds` targets (`src/problemtype/preflight.ts`), but the webview only acts on `smpPath` (`webview/problemtype.ts`). Item 35. |
| `docs/.../known-limitations.adoc`: one explicit page of what is not available or only partly supported | The equivalent statements are spread over guide pages and `AGENTS.md`; the new Non-goals section below collects this file's standing exclusions, and KKSS tracks the user-facing page. |

**Second pass (same day, same commit):** a deeper read of `elmerstudio/ui/plots.py`, `ui/graphics.py`, `core/results.py`, `core/sif.py` and `core/physics.py` added the rows below; each gap was checked against this repository's code before it was listed.

| Source evidence | Concrete local gap / decision |
| --- | --- |
| `plots.py`: `Clim` carries the data's true extremes beside the mapping range, so the legend's ▲/▼ markers stay honest under a manual or symmetric range; `CONSTANT_RTOL = 1e-9` draws a near-constant field in one colour instead of stretching round-off over the whole table; a symmetric range is offered and implied by diverging tables | `fieldScalars.ts`'s `effectiveRange` returns the data range or the override with no degenerate-range rule, diverging colormaps exist (`colormaps.ts`) but nothing centres them on zero, and no marker shows where the extremes are. Item 36. |
| `results.py: auto_scale_deformation`: the largest displacement drawn at about 10 % of the bounding-box diagonal, rounded down to 1/2/5×10ⁿ | The deformation scale starts at 1 (`paneView.ts`) and the user hunts for a factor (the KKSS cantilever tutorial needed 1000×). Item 37. |
| `plots.py`: quadratic cells are tessellated before contouring so isosurfaces follow the curved interpolant | `isoSurface.ts` reads only the corner nodes of a quadratic cell (`decompositionFor(...).corners`), so mid-side values are ignored. Item 38. |
| `graphics.py: candidates_at`, `cycle_candidate`: Up/Down steps through every face the view ray crosses ("k of n under the cursor"); hover is red where a click adds, green where it removes | A pick always takes the front-most entity; reaching one behind it means hiding or clipping. Item 39 (CAD-Preview tracks the same interaction). |
| `plots.annotation_text`: `eval(expr, unit)` inside an annotation is evaluated at its point and printed in the unit | Screenshot titles and captions are fixed text (`capturePlan.ts`), apart from the step label. Item 40. |
| `sif.py: _merge` records the owner of every keyword per entity and fails when two features set it differently, naming both | Preflight reports the same condition twice on one part (`assignment-duplicate`) but not two different conditions fixing the same variable on shared nodes. Item 41. |
| `physics.py: _solid_bload`: a *Total force* is divided by the boundary's measured area at generation time | Structural surface and line loads take N/m² and N/m only. Delivered (item 42, 2026-11-01). |
| `sif.py: solver_settings`: direct below a DOF threshold, iterative above, always direct for eigen, with the reason recorded | `linearSolverSettings` (`builtins/common.ts`) omits `linear_solver_settings` for *automatic*, so Kratos picks its own default and nothing tells the user what that is for a large 3D case. Item 43. |

Not carried over from the second pass: its reaction-load flux reconstruction (regional `sum` and `reactionMoment` already ship in `plot/region.ts`), its random-node streamline seeding (seeded traces already ship) and its camera persistence (`keepCamera` already ships).

**Third pass (same day, same commit):** `core/results.py`'s integration and flux-recovery code and `core/deforming.py`/`mesh_motion.py`/`remesh.py`.

| Source evidence | Concrete local gap / decision |
| --- | --- |
| `results.py: _integrate_values`, `_axi_line_hrz`: integrals over a 2D axisymmetric result revolve by 2πr (on by default, labelled), with an r-weighted lumping that stays positive on the axis node | The fluid and structural problemtypes generate axisymmetric formulations (`builtins/fluid.ts`, structural `axisym`), but `plot/region.ts` and `partMeasures.ts` integrate in the r-z plane and `flowBalance.ts` refuses an axisymmetric boundary outright. Item 44. |
| `results.py: boundary_projection`, `_hrz_fractions`, `integrate`: a boundary flux field recovered from nodal reaction loads by a consistent boundary-mass projection (lumped HRZ where that does not apply), integrated with the same weights so subset integrals sum exactly to the total | `plot/region.ts` sums nodal reactions (`sum`, `reactionMoment`) but nothing shows where on a face they act; dividing nodal loads by a lumped area leaves quadratic-element corners at zero. Item 45. |
| `deforming.py: _quality`: quality measured relative to the reference mesh (signed area ratio and shape ratio), so an intentionally graded mesh is not flagged and only degradation since the last remesh triggers action | FSI and CoSimulation results carry `MESH_DISPLACEMENT`, but nothing reports whether the ALE mesh stayed valid over the run. Item 46. |

Not carried over from the third pass: per-frame topology switching (filename series already re-parse each frame), remeshing that keeps boundary numbers (MMG remeshing keeps SubModelParts and remaps fields), and the acoustics exterior field and electrochemistry kinetics (no counterpart problemtype).

**Limits found during review:** ElmerStudio's convergence plot parses solver log lines (`elmer.RunState.feed`); that contradicts this extension's rule that progress and convergence come from solver-published files, not stdout (see Non-goals), so it is deliberately not carried over. Its "Form Assembly identity pairs" (mortar continuity) are covered differently here by conformal meshes and hanging-node constraints (item 23). Its OpenFOAM and NASTRAN-95 backends have no counterpart: this extension generates Kratos cases only.

**Fourth pass (2026-11-13, same commit; ElmerStudio's HEAD had not moved):** the files no earlier pass cited, `tests/test_gui_state.py`, `test_model_integrity.py`, `test_time_steps.py`, `test_override_marker.py`, `tools/gen_docs_reference.py`, `tools/icon_sheet.py` and the README's feature rows. Each gap was checked against this repository's code before it was listed.

| Source evidence | Concrete local gap / decision |
| --- | --- |
| `test_gui_state.py: test_modified_flag_follows_the_undo_history`: undoing back to the saved revision clears the modified flag | Delivered 2026-11-17 (former item 78): the tab's unsaved marker now follows the undo history back to the save point, redo tail kept, without re-reading the file (`PreviewSession.markDirty`). |
| `test_time_steps.py`: output times as several ranges with growing steps (`range(0,0.01,0.1) range(0.2,0.1,1)`), saved exactly at the output times | Closed as a Non-goal 2026-11-23 (former item 79): the pinned Kratos `OutputController` accepts only `step`/`time` with one interval, `vtk_output_process`/`vtk_output.cpp` expose no time-list setting, and several output processes overlap rather than forming disjoint windows. See Non-goals. |
| README: every physics interface has an *Additional Elmer solver keywords* box for what the GUI does not expose | Delivered 2026-11-23 (former item 80): the Solution stage's **Additional settings** card takes one raw JSON object per solver document, merged last with JSON Merge Patch rules; refused by document on a malformed patch, listed path by path in Preflight and `case_validate.overrides`, recorded in the preparation report, and carried by `case_write_state`/`case_generate`. Coupled problemtypes patch each document. |
| `test_override_marker.py`: the Settings window marks a feature "(overridden)" by the same rules the input-file writer applies | Delivered 2026-11-25 (former item 81): each partner condition card carries a badge naming the other condition and SubModelPart, the generated process order of both, which one wins and the shared-node count; clicking it selects the shared nodes through the preflight target handler, a rebuild re-applies the badges from the last report, and removing a partner clears both on the next report. |
| `core/datasets.py`: Parametric Extrusion stacks a 2D result over a swept parameter or time (cited under item 24, never scoped) | Mirror, revolve and sector views expand a result in space; nothing lays the frames of a 2D or 1D result along a time axis. Item 82. |
| README, deforming electrodes: an *Electrode Shape* plot draws the moving boundary at every output time in one view | A moving boundary (FSI interface, free surface, optimized shape) can be seen one frame at a time only. Item 83. |
| `tools/gen_docs_reference.py`: the settings, result-variable and material reference pages are generated from the schema registry and CI fails on drift | `scripts/` holds two generators (colormap presets, export fidelity); the problemtype, operation, command and MCP tool references in `doc/` and `README.md` are written by hand. Item 84. |
| README: Ctrl+Space completion in Settings fields | Formula fields validate against a known scope (`sizeExpr.ts`, `fieldCalc.ts`'s `scopeVariables`) and report an unknown name after the fact; only the command line completes (`commandParse.ts`). Item 85. |
| `tools/icon_sheet.py`: a labelled contact sheet of the icon set, failing on a missing name, an icon blank at 16 px or an unparsable SVG, warning on one that touches the outer ring | `src/test/toolbarIcons.test.ts` checks the generated map's invariants, not what an icon looks like at the size it is drawn. Item 86, the same check as CAD-Preview's and KKSS's. |

Not carried over from the fourth pass: refusing a second interface that writes the same solver variable (problemtypes are single declarations, and coupled ones name their domains), the font-derived control metrics of `ui/theme.py` (the `--ui-*` tokens already scale from one base), and the convergence acceptance policy of `test_model_integrity.py` (a queue decision, scoped in KKSS's roadmap).

## Cross-extension and coverage review — 2026-11-10

Read this repository at 5.38.0 (`c53ea3a`) together with CAD-Preview 3.41.0 (`9afec8b`) and KKSS 2.36.0, asking three questions: what does a post-processor and case builder of this kind normally offer that is absent here, which shipped features stop short of a limit their own guide states, and where do the two extensions and the app present the same thing differently. This was a source and documentation review; no solver was run. Findings that belong to geometry and meshing are scoped in CAD-Preview's roadmap, cross-mode execution and the shell in KKSS's, and the rest below.

| Evidence | Opportunity and owner |
| --- | --- |
| Every built-in sets `gauss_point_variables_extrapolated_to_nodes` (`problemtype/generate.ts`); the viewer has nodal, elemental and conditional fields only | Mesh: item 47 (integration-point results). |
| Structural authors eigenvalue and harmonic analyses (`builtins/structural.ts`); the viewer shows one static frame, and KKSS's eigenmode tutorial rewrites eigenvectors with its own script because the GiD binary reader misreads them | Mesh: item 48. |
| Tensor invariants exist only as a plot recipe (`plot/tensorInvariants.ts`); the calculator has a generic gradient and no named flow quantity; `streamlines.ts` is steady-only; nothing reduces a field over time | Mesh: items 49–52. |
| Reactions can be summed (`plot/region.ts`) but no section resultant, stress linearisation or load-case combination exists | Mesh: items 53 and 54. |
| `doc/guide/gidinterface-sync.md` lists structural Contact, DEM and MPM as absent; only three inputs take an expression and none a table; a case is one analysis; initial conditions are constants | Mesh: items 55–58, 68 and 69. |
| Beams are circular tubes, shells have no thickness, only node ids are labelled (cap 3,000), recording has no camera path and no MP4, `meshQuality.ts` has four metrics | Mesh: items 59–63. |
| No picture can be produced without a person at the viewer; a saved view belongs to one file | Mesh: items 64 and 65; KKSS: its report builder. |
| A SubModelPart is an id list, so remeshing breaks assignments; error indicator, metric, MMG and field transfer exist but nothing joins them | Mesh: items 66 and 67; KKSS: its adaptive-refinement study. |
| `problemtype/handoff.ts` turns CAD-Preview's manifest into findings only; materials and boundary roles are chosen twice | Mesh: item 72; CAD-Preview: simulation intent on Parts. |
| KKSS cannot list mesh commands, route Undo, see the selection or know the focused panel; three copies of the design tokens exist with an informational drift check | Mesh: items 73 and 74, the same contracts as CAD-Preview's. |
| Three Non-goals state a condition that can now be tested or met from this repository | Mesh: items 75–77. |

**Limits found during review:** items 55, 57, 68, 69 and 77 name Kratos applications and document layouts taken from Kratos' and GiDInterface's sources; none was run here, so each starts with a probe against the pinned Kratos and its estimate holds only if the probe passes. Item 62's MP4 depends on an encoder the host may not have. Nothing below re-proposes a standing exclusion without saying which condition changed.

## PrePoMax and SimWB review — 2026-11-24

Read [PrePoMax](https://github.com/PrePoMax/PrePoMax) (a C# pre- and post-processor for CalculiX) and the Open Mechanical Simulation Workbench (SimWB, a Python study workbench with built-in FEM solvers, OpenFOAM and an assistant) at the revisions checked out beside KKSS, asking which case-authoring and result-evaluation features a structural or thermal user meets there that this extension lacks. A source and documentation review; neither project was built or run here, and no Kratos solve was made for it. Geometry and meshing findings are scoped in CAD-Preview's roadmap, cross-mode study, assistant and reporting findings in KKSS's, and the rest below.

| Evidence | Opportunity and owner |
| --- | --- |
| PrePoMax's derived field outputs include a limit check against allowables and per-ply reserve factors (`CaeResults/FieldOutput`); SimWB's static solver reports a safety factor capped at 15 and a per-part "stress as a share of yield" bar (`solvers/static_fem.py`, `qt/charts.py`). Here `plot/tensorInvariants.ts` derives von Mises from a caller-supplied layout, but nothing compares it with an allowable | Mesh: item 88. KKSS: the verdict tiles in its run review. |
| SimWB's modal study reports effective modal mass per mode and flags modes within ±15 % of an excitation band (`solvers/modal_fem.py`, `studies.py`); the structural problemtype here authors eigenvalue analyses and the viewer has no table of modes | Mesh: item 89, beside item 48 (mode-shape animation). |
| PrePoMax draws the undeformed model as a wireframe or solid beside the deformed one and its queries show base and deformed values side by side (`CaeResults/Enums`, `Forms/62_Query`); SimWB draws the undeformed outline. The Deformed mode here has an automatic scale (`autoDeformScale`) but no reference outline | Mesh: item 90. |
| PrePoMax's follower view keeps the camera on a node triad while results step (`Forms/02_View`) | Mesh: item 91. |
| PrePoMax maps loads and boundary conditions from another result (*imported pressure*, submodel BCs, distributions mapped from results; `CaeModel/Distributions`) | Mesh: item 92, beside items 56 and 58. |
| SimWB's mesh view shows cells below a threshold, zooms to the worst and collapses near-zero-volume slivers (`slivers.py`, `qt/viewport.py`); PrePoMax highlights elements beyond a quality threshold (`Forms/23_Element/FrmElementQuality.cs`) | Mesh: item 93, beside item 63. |
| SimWB sets the colour range by dragging on the field's distribution histogram; the Field panel here opens a histogram in the Plots pane and takes the range as typed numbers | Mesh: item 94. |
| PrePoMax's contact pairs, ties and surface interactions (`CaeModel/Contact`) | Already queued: item 55; CAD-Preview finds the pairs. |
| PrePoMax's tabular amplitudes (`CaeModel/Amplitudes`) and SimWB's transient loads | Already queued: item 56. |
| PrePoMax's result mirror, linear and circular patterns (`CaeResults/Transformations`) | Already queued: item 24 (mirror, revolve and sector views have shipped). |
| PrePoMax's exploded views (`CaeMesh/ExplodedView`) | Item 61 (delivered except a browser check). |
| PrePoMax's animation by scale or time with video export; SimWB's MP4 and turntable | Already queued: item 62. |
| PrePoMax's envelope field output | Already queued: item 54. |
| PrePoMax's raw solver keyword editor; SimWB's edited OpenFOAM dictionaries that replace the generated ones until reverted | Already queued: items 80 and 81. |
| SimWB's one-page HTML report with a screenshot | Item 64 (headless rendering); KKSS owns the report builder. |
| PrePoMax's equation parameters referenced from every input field (`CaeModel/Parameters`) | Item 27 (case parameters in forms); KKSS owns study-level parameters. |

**Limits found during review:** item 89 assumes the eigenvalue solver writes mass-normalised eigenvectors and that the mass matrix can be recovered per element; neither was checked against the pinned Kratos, so it starts with a probe on the eigen tutorial. Item 88's allowables are always the user's numbers: no material standard is shipped and no yield value is inferred from a material name. Nothing below re-proposes a standing exclusion.


**Second pass — 2026-11-24.** A deeper read of PrePoMax's model and results classes and SimWB's run, results and checks code:

| Evidence | Opportunity and owner |
| --- | --- |
| PrePoMax's constraints include rigid bodies, kinematic and distributing coupling, point and surface springs, joints and point masses (`CaeModel/Constraints`, `CaeModel/Sections`) | Mesh: item 95. |
| PrePoMax's composite shell sections with layers and ply failure (Max stress, Tsai–Hill, Tsai–Wu, Hashin; `CaeModel/Sections`, `CaeResults/FieldOutput/Composite`) | Mesh: item 96. |
| PrePoMax re-expresses vector and tensor results in a user or cylindrical coordinate system and in material axes (`ResultFieldOutputCoordinateSystemTransform.cs`, `ResultFieldOutputMaterialAxes.cs`) | Mesh: item 97; the coordinate systems are CAD-Preview's *Named local coordinate systems*. |
| PrePoMax's bolt pre-tension (force or displacement, direction from the surface) and centrifugal load (`Steps/Loads/PreTensionLoad.cs`, centrifugal load) | Mesh: item 98. |
| PrePoMax's cyclic symmetry constraint with a sector-angle check (`Constraints/CyclicSymmetry.cs`) | Mesh: item 99; item 24 already expands sector results for display. |
| PrePoMax previews hydrostatic, imported, equation-defined and table loads, temperatures and initial velocities as contours before solving (`IPreviewLoad.cs`); SimWB draws loads, supports and gravity as symbols on the model | Mesh: item 100. |
| PrePoMax's affine-fit virtual strain gauge (principal strains, angle and a normalised fit error; `AffineFitCalculator.cs`) | Mesh: item 101. |
| PrePoMax's history curves by equation, one history against another, merged, and from a typed table (`ResultHistoryOutputFromXY.cs`, `FromTable.cs`) | Mesh: item 102; table import already ships in the plot library. |
| PrePoMax's step damping and controls (`CaeModel/Steps/Damping`, `Steps/Controls`) | Mesh: item 103. |
| SimWB's divergence watchdog, wall-clock limit (writing the solution) and auto-stop when the monitored outputs stop changing (`solvers/openfoam/runner.py`) | Mesh: item 104 (tracked runs); KKSS: the same guards for queued solves. |
| SimWB's suggested end time from flow-through times with a "Use it" button (`project.py` `end_time_advice`) | Mesh: item 105, beside the shipped time-step estimate. |
| PrePoMax exports the deformed parts as a new mesh (`CExportDeformedPartsToCalculix.cs`) | Mesh: item 106. |
| SimWB's continue-N-iterations and extend-a-transient controls | Already queued: item 29 (restart) with KKSS's continue-a-run item. |
| SimWB's Q-criterion surfaces, contour planes and particles | Already queued: items 50 and 51. |
| SimWB's contour lines with values and draggable min/max labels | Shipped: contour level labels (item 38's increment) and Show extremes. |
| SimWB's mesh views by size jump and a cell budget per size band | Already queued: item 63 (solver-relevant quality metrics). |
| PrePoMax's history from integration (region size, total or average) | Shipped as saved region monitors; items 25 and 44 carry the rest. |

## SimWB examples review — 2026-12-12

Read the Open Mechanical Simulation Workbench (SimWB) again at `d725c4d`, the revision the 2026-11-24 review read, from the clone beside KKSS. This time the question was which **worked examples with a checkable answer** it carries and which case-authoring or result features those examples need here. The parts read were `examples/`, `examples/showcase/` (the `validation_heat.py` and `validation_modal.py` closed-form checks, `make_chip.py`, `make_aircraft.py` and its lifting-line hand calculation), and its user manual's stress-result, shake-test, symmetry and limits chapters. KKSS owns the tutorials themselves (its Tier 10, *Worked examples that check themselves*); only the upstream halves are scoped here. A source and documentation review: SimWB was not run, and only physics and reference values transfer.

| Evidence | Opportunity and owner |
| --- | --- |
| SimWB's *Stress error estimate* field (element stress against the smoothed nodal stress, in MPa), the energy-norm percentage in the summary, a warning above 15 %, and the note that a sharp inside corner never converges (`solvers/static_fem.py` `error_energy`, user manual *Stress results*); here `errorEstimate.ts` already wraps meshio++'s Zienkiewicz–Zhu indicator for any nodal field's gradient, without units or a relative measure | Mesh: item 107. KKSS: the plate-with-hole tutorial. |
| SimWB's *Natural convection + radiation (still air)* condition: h on every face from Churchill–Chu (vertical, Ra·cos tilt) or the horizontal-plate correlations, film properties, iterated with radiation, checked against a hand calculation to 0.01 K (README physics notes); here the thermal face condition takes a constant `convection_coefficient` and an `emissivity` | Mesh: item 108. KKSS: the natural-convection tutorial (its CFD counterpart). |
| SimWB's *Contact resistance between touching parts* (K·cm²/W, `studies.py`) and `make_chip.py`'s thermal interface materials modelled as that resistance, not as meshed layers | Mesh: item 109. KKSS: the heatsink conjugate-heat-transfer tutorial. |
| SimWB's shake test: the fixed supports shaken along x, y or z at an amplitude in g, damping in % of critical, peak stress, movement and acceleration against frequency on log axes, a resonance-peak table, and amplitude fields at the worst frequency (user manual *Shake test*) | Mesh: item 110, on items 48 (complex results) and 103 (damping). KKSS: the shake-table tutorial. |
| SimWB's thermal-stress study, next on its multiphysics roadmap | Already queued: item 68. KKSS: the thermal-stress tutorial, which waits for it. |
| SimWB's symmetry chapter: a structural plane is a frictionless support, and the summary lists the force each support carries | Already shipped in part: reaction sums per SubModelPart (region monitors) and **Recovered flux** (`recovered-flux.md`); symmetry result expansion is item 24. |

**Limits found during review:** items 108–110 depend on what the pinned Kratos offers (a per-iteration update of a face coefficient, an interface condition, an imposed support acceleration in a harmonic analysis), none of which was checked here, so each starts with a probe and is estimated for the probe-passed path only. Item 107's thresholds are SimWB's; they are advice shown with their source, never a pass or fail.

## FreeCAD review — 2026-12-23

Read [FreeCAD](https://github.com/FreeCAD/FreeCAD) at `85822bc` for analysis set-up and result ideas missing here, against this repository at 6.9.0. The parts read were `src/Mod/Fem/` (`App/`, `femexamples/`, `femresult/`, `femtools/`, `femtest/`), `src/Mod/Material/` and the example project `data/examples/FEMExample.FCStd`. Python files in the published Kratos 10.4.3 StructuralMechanicsApplication and ConvectionDiffusionApplication wheels were read to see what they accept. **Neither FreeCAD nor Kratos was run.** Physics, input design and reference values transfer; FreeCAD's code (LGPL-2.1-or-later) and material values are not copied. Geometry findings live in CAD-Preview's roadmap and project workflows in KKSS's.

| Evidence | Opportunity and owner |
| --- | --- |
| `femexamples/ccx_buckling_flexuralbuckling.py`, `buckling_lateraltorsionalbuckling.py` (reference moment 43.28 kNm), `buckling_platebuckling.py`; Kratos ships a `prebuckling` solver this extension never offers | Mesh: item 120. KKSS: an Euler benchmark. |
| `App/FemConstraintBearing.cpp`, `FemConstraintGear.cpp`, `FemConstraintPulley.cpp`: physical inputs for loads on cylinders; no solver writer in `femsolver/` or `femtools/` uses them | Mesh: item 121. |
| `App/FemConstraintTransform.cpp`: rotated and cylindrical axes | Mesh: item 122. |
| `App/FemConstraintForce.cpp`: direction from referenced geometry, with a reverse switch | Mesh: item 123. |
| `src/App/SuppressibleExtension.h`, used by constraints and materials | Mesh: item 124. |
| 213 `.FCMat` cards with units, inheritance, author and licence in `src/Mod/Material/Resources/Materials/` | Mesh: item 125. |
| `femresult/resulttools.py`: `calculate_rho`, `calculate_mohr_coulomb`, with eleven test vectors in `femtest/app/test_result.py`; example `rc_wall_2d.py` | Mesh: item 126. |
| `femresult/resulttools.py`: `calculate_csr` | Mesh: item 127. |
| `femexamples/equation_electrostatics_capacitance_two_balls.py` | Mesh: item 128. |
| `femexamples/ccx_cavity_radiation.py` | Non-goal: no view factors in the pinned thermal face process. |
| `femexamples/ccx_radiation_benchmark.py` (NAFEMS T2, 927 K), `ccx_disc_cyclic_symm_centrif.py` (109.78 MPa) | Already runnable here; KKSS: benchmark tutorials. |
| Every example's `get_information()`: element, constraints, solvers, material, equations | KKSS: find an example by physics, element, load or material. |

**Already covered here:** springs, point masses, rigid links, cyclic symmetry, centrifugal load, self weight, base excitation, moving loads, radiation to ambient, contact and tie constraints, linearised stress and CalculiX `.frd` results.

**Limits found during review:** items 122 and 128 depend on solver behaviour that reading cannot establish, so each starts with a probe and is estimated for the probe-passed path only. Item 120 is `Ready` because the wheel contains the solver, its analysis class and its settings, but no buckling case has been run yet. FreeCAD's reference values are quoted from its examples and were not recomputed.

**Second pass (2026-12-23).** The same revision, read again for result display, beam sections, couplings and selection (`src/Mod/Fem/App/FemPost*`, `src/Mod/Fem/femobjects/`, `src/Mod/PartDesign/WizardShaft/`, `src/Gui/CommandView.cpp`). Each idea was checked against this repository's code before it was admitted. The Kratos wheel's libraries were searched for variable names; nothing was run.

| Evidence | Opportunity and owner |
| --- | --- |
| `femobjects/element_geometry1D.py`: sections entered as shapes; here `structural.ts` defaults area and inertias to `1.0` | Mesh: item 129. |
| `PartDesign/WizardShaft/ShaftDiagram.py`: shear, moment and torque diagrams | Mesh: item 130. KKSS: the stepped-shaft check. |
| `CONDENSED_DOF_LIST` in the Kratos wheel; no FreeCAD equivalent found | Mesh: item 131. KKSS: building frames from IFC. |
| `App/FemConstraintRigidBody.cpp`; example `ccx_rigid_body.py` | Mesh: item 132. |
| `App/FemConstraintPlaneRotation.cpp` | Mesh: item 133. |
| `App/FemPostFunction.h`: plane, cylinder, sphere and box | Mesh: item 134. |
| `femexamples/equation_staticcurrent_elmer.py` | Mesh: item 135, after item 128. |

Two of FreeCAD's quoted reference values were recomputed by hand and agree: the two-sphere capacitance (6.68 × 10⁻¹² F) and the shear stress in the twisted elliptical bar (2.55 MPa). The 351.09 K wire temperature was not checked.

**Already shipped, so not proposed:** stepping through overlapping picks (FreeCAD's Clarify Selection), which both viewers have.

**Considered and not adopted:** solar heat load from place, date and orientation. It belongs to building physics, which is outside this extension's scope.

## SALOME review — 2026-12-23

Read the public [SALOME](https://github.com/SalomePlatform) modules for mesh preparation, adaptation, field transfer and result display, against this repository at 6.10.0. Revisions: SMESH `0caf79e`, HOMARD `2b39b5e`, MEDCoupling `96f14e8`, PARAVIS `c803a74` with its common add-ons `4a6490e`, EFICAS `3fef964`, and [KratosSalomePlugin](https://github.com/KratosMultiphysics/KratosSalomePlugin) `dce3119` (2021). This was source and documentation reading, plus keyword searches here to see what already ships. **SALOME and Kratos were not run, and no probe was run.** SALOME is LGPL-2.1-or-later and KratosSalomePlugin is BSD-3-Clause; ideas, file formats and reference values transfer, code does not.

| Evidence | Opportunity and owner |
| --- | --- |
| SMESH `src/Tools/blocFissure` (limits in `doc/principles.rst`) and `src/Tools/ZCracksPlug` | Mesh: items 136 and 137. KKSS: a cracked-component study. |
| SMESH `double_nodes_page.rst`: joint elements, "On all boundaries" | Mesh: item 138. |
| MEDCoupling `NatureOfField.dox`: intensive and extensive fields, conservation or maximum principle | Mesh: item 139. |
| HOMARD `gui_create_hypothese.rst`: percentage, relative, mean + n·σ and jump criteria | Mesh: item 140. |
| HOMARD `intro.rst`: unrefinement of earlier splits, never beyond the initial mesh | Mesh: item 141. |
| SMESH `over_constrained_volumes.rst`, `double_elements_control.rst`, `bare_border_volumes.rst` | Mesh: item 142. |
| EFICAS: parameter files checked against a catalogue | Mesh: item 143. |
| HOMARD `intro.rst`: conforming hexahedral refinement with pyramids and tetrahedra | Mesh: item 144. |
| KratosSalomePlugin `tui_examples/README.md`: `balls_barrier` and `rock_cablenet`, both placeholders | Mesh: item 145. |
| KratosSalomePlugin `tui_examples/mok_fsi` | Already a KKSS tutorial. |

**Already covered here:** conservative transfer, filling a volume with particles (`particleSeed`; SMESH's `padder`), animation of complex results, principal-direction glyphs, section resultants, flow through a section, Selafin and MED files, dual meshes (`tetToPoly`), cutting by a plane, one-pair interface splitting, and rule-defined groups.

**Limits found during review:** the value 86.29 in item 139 was computed by hand from the overlaps and field values in MEDCoupling's documentation. What `conservativeInterpolate` does in partly covered cells was not measured. Items 136, 137, 141, 143, 144 and 145 start with a probe, and their effort is for the probe-passed path only.

**Considered and not adopted:** body-fitted Cartesian meshing with cut polyhedra (polyhedra are only a display and conversion result here), Voronoi cells around Gauss points and unrolled surfaces as separate views (item 134 plans the unrolled cylinder), mesh pattern mapping, and the add-ons tied to EDF's own hydraulic and dam formats.

**Not available to read:** the HYDRO, FIELDS, PERSALYS, HOMARD plugin, generic solver and CGNS plugin repositories did not answer publicly.

**Second pass (2026-12-23).** The parts skimmed the first time: the remaining SMESH operations, HOMARD boundaries, the rest of MEDCoupling, and the individual PARAVIS add-ons, at the same revisions. Each idea was checked against this repository's code before it was listed. Again nothing was run.

| Evidence | Opportunity and owner |
| --- | --- |
| HOMARD `gui_create_boundary.rst`: following a CAD, discrete or analytical boundary | Mesh: item 146. |
| SMESH `convert_to_from_quadratic_mesh.rst`: medium nodes on the geometry | Mesh: item 147. |
| PARAVIS add-ons `DepthVsTime` and `SpatialPfl` | Mesh: item 148, reduced to the map, because `mesh_probe` with `allSteps` already samples the line. |
| SMESH `sewing_meshes.rst` | Mesh: item 149. |

**Also already covered:** vector and tensor components in cylindrical axes (`transformField`), strain-gauge values, recognising planes, cylinders and other primitives in a mesh, face groups split at sharp edges, repair of edges shared by more than two faces, and envelopes over load cases.

**Also set aside:** all-quadrilateral meshing along a channel's centre line, magnetic flux and rotating-machine filters, and sediment filters tied to hydraulic studies.

The percentages in items 146 and 147 are hand calculations for regular polygons and parabolic arcs, not measurements.

## Own ideas — 2026-12-23

Items 150–153 came from reading the shipped tools at 6.10.0 together with KKSS and CAD-Preview, not from another program. Nothing was solved, rendered or timed.

| What the code shows | Item |
| --- | --- |
| KKSS `restraintAudit.ts` returns each surviving motion as a translation and a rotation; its pre-solve check prints only the direction names. `modeAnimationPanel.ts` plays any nodal vector field. | 150 |
| `mesh_critical_points` returns unranked local extrema of one mesh. `stressError` can flag a possible corner singularity from the error share of a cell, on one mesh. | 151 |
| `combinePanel.ts` takes each factor in a number box and evaluates on request. | 152 |
| `principalGlyphSet` draws one bar per direction. `streamlines.ts` follows a nodal vector field with a definite direction. | 153 |

The ten frames a second in item 152 is a target, not a measurement. In item 151, the L-bracket expectation rests on KKSS's recorded adaptive case, where the peak stress grew 2.4 times under refinement.

## Second ElmerStudio, PrePoMax and SimWB review — 2026-12-23

Second look at the three programs, limited to what is new or was missed before, against this extension at 6.10.0: ElmerStudio at `66295c7`, PrePoMax at `d93bd03` and SimWB at `6667701`. This was source and documentation reading plus keyword searches here. None of the programs was run, Kratos was not run, and no probe was run. All three are GPL: ideas and reference values transfer, code does not.

| Evidence | Opportunity and owner |
| --- | --- |
| ElmerStudio `docs/modules/user-guide/pages/gossamer-structures.adoc`: beam frequencies under tension and compression | Mesh: item 154. |
| The same page: a cantilever bent far by a tip load; Kratos 10.4.3 `structural_mechanics_load_stepping_analysis.py`, `step_controller.py` | Mesh: item 155. |
| SimWB `docs/TOPOLOGY_OPTIMISATION.md`: keep-solid and keep-empty regions, removal of loose pieces, results at a 50% cut | Mesh: items 156 and 157. CAD-Preview: roles to mark the regions. KKSS: solving the chosen shape. |
| PrePoMax `CompressionOnly` constraint, with clearance and spring stiffness | Mesh: item 158. |
| PrePoMax `CaeJob/CalculixEnergyData.cs` | Mesh: item 159. |
| SimWB `docs/MESHING_GUIDE.md`, `simwb/wallview.py` | Mesh: item 160. |
| ElmerStudio `gossamer-structures.adoc`, `capacitance.adoc`, `tests/test_keyword_guard.py` | More evidence for items 120, 128 and 143. |

**What the Kratos 10.4.3 packages show, by reading only:**

- **Item 154:** `structural_mechanics_eigensolver.py` accepts only the `dynamic` scheme. Initial stress can be set through `set_initial_state_process.py`, and beams have `BEAM_PRESTRESS_PK2`. Whether either changes the eigenvalue stiffness is the question for the probe.
- **Item 156:** `simp_control.py` passes `filter_settings` to the shared filter, which supports damping for element data.
- **Item 158:** contact between parts ships here since former item 55. There is no one-sided support.
- **Item 159:** `KINETIC_ENERGY`, `INTERNAL_ENERGY`, `EXTERNAL_ENERGY` and `STRAIN_ENERGY` are registered names. That does not show which elements compute them.

**Checked by hand:** the frequencies in item 154, the Euler stress in item 120 and the cantilever values in item 155 were recomputed from their formulas and agree. The support forces in item 158 are the textbook values for two equal spans. The capacitance values in item 128 were recomputed from the series on ElmerStudio's page.

**Considered and not adopted:** flutter (only planned in SimWB), wear between sliding parts (needs accumulated slip as a result, which was not confirmed), fitting rubber laws to test data (the rubber laws offered here take only stiffness and Poisson's ratio), and sound radiation and electrochemistry (no matching problemtype).

## End-to-end memory in the packaged host — 2026-12-22

`scripts/vscode-host/memory.mjs` (`HOST_CYCLES=4`) on the v6.9.0 development tree, code-server 4.151.0 (Code 1.151.0), Chromium with SwiftShader, 4 vCPU and 15 GiB, Linux. The mesh is a structured block of 1,000,000 hexahedra (1,030,301 nodes), as `.mdpa` (80 MB) and Gmsh 2.2 `.msh` (86 MB). Figures are resident MB from `/proc`, sampled every 100 ms (shorter spikes can be missed; shared pages count once per process), as the range over four open/close cycles in one host. These are not desktop VS Code or Remote-SSH budgets.

| Route | Time to shown | Extension host peak | Extension host 15 s after close | Webview renderers peak | All processes, largest rise over idle |
|---|---|---|---|---|---|
| `.mdpa` full load | 11–13 s | 545–616 | 339–497 | 1649–2419 | 2.3 GB |
| `.msh` full load (meshio++) | 23–25 s | 1674–1772 | 618–846 | 1709–1899 | 2.1 GB |
| `.mdpa` streamed preview | 8 s | 478–571 | 306–430 | 1003–1079 | 1.1 GB |

The extension host idles at about 200 MB with no mesh open. What it keeps after a close rises and falls between cycles instead of growing with each one, so four cycles show no leak; they do not show where the retained memory goes. The `.msh` route costs the host about three times the `.mdpa` one at its peak (staging, the wasm heap and the model). The renderers usually return to about 480 MB after a close, but after the first three `.mdpa` cycles they still held 1.3–1.5 GB. Times include the quick-open keystrokes.

### Large inputs in the Plots webview

`scripts/vscode-host/plot-memory.mjs`, three fresh hosts per case on the same machine and versions, with a small mesh preview open beside the plot to time the extension host. Cases: a table (1,000,000 rows, eight columns), a mesh (a nodal field over the 1,000,000 nodes of a hexahedron block) and a history (one node across 100 VTK steps of 50,000 nodes each). The mesh and history cases load a recipe, which previews the source, before the timed Refresh, so their files are already in the OS cache. These are not desktop VS Code or Remote-SSH budgets.

| Measure | Table | Mesh | History |
|---|---|---|---|
| Chart drawn | 5.4–6.5 s | 6.5–7.9 s | 4.6–6.0 s |
| Longest gap between webview animation frames meanwhile | 133–217 ms | 267–400 ms | 67–183 ms |
| Longest round trip through the extension host meanwhile (9–25 ms idle) | 300–346 ms | 424–556 ms | 58–224 ms |
| Cancel to "Partial result", during a Refresh of the same input (upper bound, includes the test's polling) | 119–162 ms | 149–198 ms | 103–138 ms |
| Extension host peak | 1095–1162 MB | 1345–1406 MB | 326–348 MB |
| Extension host 15 s after the editors close (about 190 MB with nothing opened) | 572–584 MB | 572–586 MB | 244–282 MB |

The frame gaps include the second preview drawn with software rendering; an earlier table run without it saw 17 ms. A mesh plot is limited to 1,000,000 rows, so larger meshes need an ID list or a SubModelPart.

## Resolved non-goals and superseded decisions

These decisions were once tracked as exclusions in the roadmap; they are kept here as historical context rather than as open work.

- **In-place surface decimation (resolved 2026-12-01).** Re-measured against `@meshioplusplus/wasm 20.1.0`: both `decimate` and `decimateVolume` return `pointMap` and `cellMaps` (`returnMaps: true`) and preserve `mdpa:id`, `kratos:kind`, `gmsh:physical` and `kratos:smp` regions. Promoted to the in-place `decimate` `OpRecord` (`operations.ts`, `commandSpec.ts`, `mesh_transform`) backed by `decimateModel`/`decimateVolumeModel`, preserving surviving entity ids, kinds, property ids, Elemental/Conditional fields and SubModelParts (nodal fields at collapsed vertices are upstream's blend; constraints are dropped with a warning).
- **Switching the default renderer to VTK-wasm (decided, then superseded in 6.1.0).** The original decision kept vtk.js as the default and VTK-wasm as an experimental opt-in alternative; the full gate record lives in [`vtk-wasm-migration.md`](./vtk-wasm-migration.md). In 6.1.0 VTK-wasm became the default renderer (`kratos.preview.renderer: "vtkwasm"`), with `vtkjs` retained as the legacy fallback and automatic fallback on hosts without WebAssembly JSPI, WebGL2 or the shipped runtime. This is no longer a non-goal; see `CHANGELOG.md` and the [renderer guide](./guide/renderer.md).
- **`runPipeline` batching for history-carrying operations (evaluated 2026-12-14, not adopted — former roadmap item 2).** One adoption round trip costs 2208 ms on the Phase 3d model (212k nodes / 1,009,490 tets) against 1909 ms for a 1-iteration `smooth`, so JS/WASM boundary copies really do dominate cheap adopting ops; but `runPipeline` is a single-shot file-to-file call with no intermediate meshes and no progress/cancel handle, so it cannot checkpoint between ops and would break the undo and partial-completion semantics the worker item mandates. It remains the right tool only for history-free file conversion chains, which `mesh_convert` already covers per file. Bench: `npm run bench:pipeline-eval`; see `CHANGELOG.md`.
- **Dedicated Bolt pretension condition (deferred 2026-12-14, former roadmap item 98).** The probe route — paired opposite point loads on a cut's faces — is authorable today as two Point load assignments, and the centrifugal load shipped in the same batch (a position-dependent `VOLUME_ACCELERATION` function through item 56's pass-through); a dedicated condition would have to synthesize load assignments, which generation cannot do from one card, so it was deferred with that reason recorded here rather than silently dropped.
- **Rust/WASM compute core portfolio (former roadmap item 87, Phases 1–4 delivered 2026-11-26 to 2026-12-15).** `crates/mdpa-core` ports the MDPA parser/writer/summary scanner (1M-element file: parse 525.7 ms vs 2547.4 ms TypeScript, write 490.6 ms vs 1704.7 ms, byte-identical output), solver element metrics (2.21×), boundary skin (5.44×), STL parser (5.2–6.2×), Linear→Quadratic mid-edge kernel (3.9×), mesh-quality and mesh-size kernels (2.85×/2.73×), linear and curved display-geometry builders (4.44×/3.08×), isosurface extraction (2.43×), OBJ/PLY/VTK-XML/legacy-VTK writers and OBJ/PLY/legacy-VTK parsers (1.09–2.65×), plus a `--target web` build loaded by the webview with TypeScript fallback; per-phase measurements and parity tests are recorded in `CHANGELOG.md`, and the porting rules (≥2× probe bar, TypeScript oracle retained, WASM fault retires the module and falls back) in `AGENTS.md` § *Rust/WASM core*. Probed and deliberately not ported: `cellLocator.ts` (4.7 µs/query in TypeScript, about the cost of a WASM call), `mergeNodes.ts` (144 ms), `thresholdCells.ts` and `constraintsParser.ts` (small array maps, no CPU-bound loop), and the flat-layout adoption port (measured 2026-12-15 at 1.38–1.47× on the layout+group segment but only ~135 ms of `modelToMeshio`'s ~1016 ms, with a ~2–5% end-to-end ceiling — below the bar for the regression risk; `WasmLayoutBuilder` and `scripts/bench/flat-layout-bench.mjs` stay in-tree as the measured prototype).
- **Restart solver verification (former roadmap item 29, verified 2026-12-10).** From KKSS (`tools/workflows/restartVerify.mjs`, Kratos 10.4.3, tier-4 runtime): the published structural cantilever at 20 steps with `save_restart_process` at every step was stopped through the cooperative stop at label 3 (state `cancelled`, labels 1–4 written as `<name>__restart_files/<name>_<label>.rest`); a second case with `model_import_settings` `{input_type: "rest", input_filename, restart_load_file_label}` generated and ran to completion, `case_status` reported `restartedFrom {requestId, label}`, and its final max DISPLACEMENT (5.98143191634426e-7, Nodal magnitude) matched the uninterrupted reference exactly (difference 0.0) — the key names and `.rest` layout match the pinned Kratos. A finer ramp also improved the beam-reference error from 1.79 % (8 steps) to 0.28 %. This is the upstream half of KKSS's warm-start sweep rows and of continuing a stopped run from its Home screen; former item 58 covers the partial case (one field, or another mesh) that a whole-state restart cannot. The Restart card's Choose run… QuickPick under VS Code is now covered by the packaged check `scripts/vscode-host/restart-card.mjs` (run picker, restart-label picker, prefilled sidebar label and persisted `restart.from`).
- **WebGPU renderer (roadmap item 119, provisional 2026-12-22: not adopted on the pinned build).** In headless Chromium with a SwiftShader WebGPU adapter, the pinned VTK-wasm `9.7.20261206` crashed the tab as soon as the `vtkWebGPU*` classes rendered a sphere, with and without a WebGPU camera, while WebGL2 drew and clipped the same scene; the newer `9.7.20261220` drew no frame either. `vtkWebGPURenderWindow` also refuses `SetCanvasSelector` and binds only to a `#canvas` target. No measurements were taken in desktop VS Code or on a real GPU, so this rules out adopting it now, not later; item 119 stays open until those exist, and the failure may be specific to the software adapter.
- **Rust/WASM core performance pass (2026-12-22).** Profiling showed the facet walks limited by cache misses in a scattering hash map, and the VTK writers by one heap string per number. Fixed with a locality-preserving facet table, dense id lookups, streamed writers, a one-multiplication path for the 7-digit number format and a single vectorised line scan; results are in `CHANGELOG.md`. Measured and not adopted: building with `-C target-feature=+simd128` (1.26× on the header summary, nothing elsewhere, and older runtimes would lose the core). A new hash finish alone gave 1.0–1.3×. Passing bulk inputs by value removed a copy but did not lower the peak memory of the benchmark. Not ported: `criticalPoints`, `findHangingNodes` and `modelToMeshio`, where flat arrays in TypeScript gave 7.9×, about 2× and about 1.9×; CSV export (2.8 s for 975k rows, mostly V8 number formatting) and `mergePartitions` (2.3 s for 2 × 487k cells) were timed only and remain candidates.
- **Parallel pass, CPU and GPU (2026-12-22, four-core machine).** Adopted, with figures in `CHANGELOG.md`: a worker pool for filename time series (16 files of 1M tetrahedra: 2.1× for ASCII, 2.0× for zlib, start-up included; break-even near 40 MB of input) and for streamline seeds (1.8× at 1,000 seeds, 1.9× at 3,000), and shader deformation in vtk.js (71.1 to 1.3 ms of main-thread time per step on 125,000 triangles). Not adopted: WASM threads (they need a rebuilt standard library, which would change the reproducible build shared with KKSS); solver metrics on several threads (the kernel is only about half of the 1.1 s call, so four threads could give about 1.5×, below the 1.8× bar); ASCII decoding, zlib inflation and text writing on several threads (each is at most a few hundred milliseconds of a synchronous call after the previous pass; estimated, not built); two files at once in a batch transform (not tried: the heavy meshio++ operations already use a threaded build); WebGPU compute (no GPU API in the extension host, and item 119 is still open). GPU frame rates were not measured: the browser here renders in software, so only main-thread time and image equality are known.
