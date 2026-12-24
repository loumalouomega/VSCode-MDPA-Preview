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

**Still unrouted by decision:** `agglomerate`, `retagRegions`, `fitPrimitives` (exposed as the read-only `mesh_fit_primitives` report only), `refinePatches` without a `segment:patch` field, the remaining `fitCad` options (`freeformGeneral`, `snapJunctions`, `extendSurfaces`, `sewTolerance`), `subdivide` and other polyhedral-output operations (former item 10), the four name-matched result readers that stay `inputFormat`-only (`ansys_rst_cyclic`, `lsdyna_binout`, `radioss_anim`, `radioss_th`), `neuroglancer` (precomputed chunk directory), `medit_sol` (companion-only beside `.mesh`), read-only result readers whose steps cannot be enumerated without a full read.

**KKSS embedding follow-up:** KKSS copies this extension's `dist/meshio` tree beside its application and MCP bundles. Mesh owns the staged-runtime contract and artifact checks for MCP, meshio++ loaders/WASM variants, and the MMG worker/WASM pair; KKSS copies the artifacts into its layout and repeats its shared CAD/mesh and MMG operations after a lockfile change. Keep runtime separation an explicit response to a demonstrated conflict. The MCP half is `npm run check:staged`; the provider/Electron half is in item 2.

**Acceptance:** the pinned version equals the latest published release (or a documented reason for staying behind is recorded here), the full test suite passes against it, every reader/writer key the live artifact reports is either routed or listed as deliberately absent, and no roadmap item cites a superseded version as its baseline.

## Active work at a glance

**Where to start.** Take one of these first; they are ready and need no other item:

- **Cannot be solved today:** 163, because most shell elements accept none of the materials offered for them, and 165, a crash on a whole-number limit.
- **Result missing today:** 164, because a topology run saves no densities.
- **Wrong answers today:** 161, because a face heat flux is ignored by the solver, then 129, because the default beam section values can give wrong results.
- **Short and useful:** 124, 123, 140 and 148.
- **Easier to understand results:** 152 and 150.
- **New analysis:** 120 and 155, which KKSS items are waiting for.

Of the items marked "Needs probe", start with 143, 136 and 144, because each decides whether a larger piece of work follows.

| Item | Tier | Title | Effort | State |
|---|---|---|---|---|
| 0 | 0 | Track upstream meshio++ releases | S | Standing |
| 1 | 1 | Improve the UI and unify it with CAD-Preview | L | Blocked — CAD-Preview/KKSS |
| 2 | 1 | Run expensive meshio++ work in cancellable workers | L | Blocked — browser/host |
| 19 | 2 | Plotting: unmet budgets and packaged acceptance | M–L | Blocked — browser/host |
| 120 | 2 | Linear buckling analysis | M | Ready |
| 121 | 2 | Bearing, gear and belt loads on cylinders | M | Ready |
| 122 | 2 | Supports in rotated or cylindrical axes | M | Needs probe |
| 123 | 2 | Load direction from a picked face or edge | S | Ready |
| 124 | 2 | Switch a condition off without deleting it | S | Ready |
| 125 | 2 | Import FreeCAD material cards with source and licence | S–M | Ready |
| 126 | 2 | Reinforcement demand and Mohr-Coulomb fields | M | Ready |
| 127 | 2 | Stress triaxiality and ductile-rupture ratio | S | Ready |
| 128 | 2 | Electrostatics on the diffusion solver | M | Needs probe |
| 129 | 2 | Beam sections from dimensions | S | Ready |
| 130 | 2 | Shear and moment diagrams along members | M | Needs probe |
| 131 | 2 | Hinged member ends | M | Needs probe |
| 132 | 2 | Remote force and moment on a face | M | Ready |
| 133 | 2 | Keep a face flat | S–M | Needs probe |
| 134 | 2 | Cut results with a cylinder, sphere or box | M | Ready |
| 135 | 2 | Resistive (Joule) heating | M | Needs probe |
| 136 | 2 | Insert a crack into an existing mesh | L | Needs probe |
| 137 | 2 | Stress intensity along a crack front | M–L | Needs probe |
| 138 | 2 | Interface elements between many parts at once | M | Ready |
| 139 | 2 | Choose what a field transfer preserves | S–M | Ready |
| 140 | 2 | More ways to choose which cells to refine | S | Ready |
| 141 | 2 | Undo refinement where it is no longer needed | L | Needs probe |
| 142 | 2 | Checks for over-constrained, duplicate and unskinned elements | S–M | Ready |
| 143 | 2 | Check settings against Kratos's own defaults | M | Needs probe |
| 144 | 2 | Refine part of a hexahedral mesh | L | Needs probe |
| 145 | 2 | Particles hitting a flexible structure | L | Needs probe |
| 146 | 2 | Keep curved surfaces round when refining | M | Needs probe |
| 147 | 2 | Put mid-side nodes on the real surface | M | Needs probe |
| 148 | 2 | Map of a value along a line over the whole run | S | Ready |
| 149 | 2 | Sew two open borders whose nodes do not match | M | Needs probe |
| 150 | 2 | Show how a loose part can move | S–M | Ready |
| 151 | 2 | Ranked list of hot spots | M | Ready |
| 152 | 2 | Load sliders | S–M | Ready |
| 153 | 2 | Lines along the principal stress | M | Needs probe |
| 154 | 2 | Frequencies of a part under load | M | Needs probe |
| 155 | 2 | Apply a load in steps | S–M | Ready |
| 156 | 2 | Keep or empty regions in topology optimisation | M | Needs probe |
| 157 | 2 | Compare an optimised shape at several thresholds | M | Ready |
| 158 | 2 | Supports that only push | M | Needs probe |
| 159 | 2 | Energy balance of a dynamic run | M | Needs probe |
| 160 | 2 | Flow mesh scorecard | M | Ready |
| 161 | 2 | Face heat flux has no effect | S | Ready |
| 162 | 2 | A free vector component looks like a fixed zero | S | Ready |
| 163 | 2 | Shell elements reject the materials offered for them | S | Ready |
| 164 | 2 | A topology run saves no densities | M | Needs probe |
| 165 | 2 | A whole-number limit crashes the optimisation | S | Ready |
| 119 | 4 | WebGPU rendering and progressive GPU streaming for 10M+ cell meshes | L | Needs probe |

The [Verification queue](#verification-queue) gathers all externally blocked acceptance runs (cross-repo, real-host/Remote-SSH, and solver runs) in one checklist so they can be dispatched together when a host or solver environment is available.

## Tier 1 — Full integration and a unified user experience

Admission criterion: work that enables multiple subsequent features or improves the everyday workflow across the extension.

### 1. Improve the UI and unify it with CAD-Preview — L

**State:** Blocked — CAD-Preview/KKSS · **Depends on:** CAD-Preview and KKSS for the cross-repo parts · **MCP:** UI-only exemption; any new underlying operation discovered during this work still needs parity.

**What remains:**

- In CAD-Preview, PR #242 (`51c1b83`, 2026-12-22) merged the short-window (`@media (max-height: 600px)`) vertical-scroll fix for stacked `#side` so the Edits list and variable controls remain reachable at ≤ 600 px viewport height (previously collapsed at 900×600 and 640×480 at `dacac82`).
- Run the same open → inspect → clip → edit → export audit in CAD-Preview and KKSS and compare the three; this extension's half passes `scripts/screenshots/check-ui-workflow.mjs` (three viewport sizes, three theme classes, every control reachable by pointer).
- Verify the KKSS-side embedded interaction regression in KKSS's Electron shell: a probe chart and the Selection panel open together without overlapping Selection's Box control, with viewport resizing preserving draft input and keyboard focus.

**Shipped baseline:** local mesh convergence is complete — `doc/ui-design-system.md` documents the 11-recipe generated layer and unified interaction glossary (`Clip`/`Cut Plane`, `Persp`/`Ortho`, `BACK`/`REAR`, `Isolate`), panel docking (`panelLayout.ts`, `check-panel-dock.mjs`), linked contour/curve review (`plotLinkedReview.test.ts`, `check-linked-review.mjs`), aligned Mesh panel styling with a shared beveled navigation cube across both VTK renderers, and `scripts/screenshots/check-ui-audit.mjs` passing 22/22 checks (accessible names, visible keyboard focus, reduced-motion cancellation including `.ui-spinner`, high-contrast icon-accent override, zero page errors).

**Done when:** the same open → inspect → clip → edit → export workflow is verified in both extensions with visual and interaction checks in dark, light, and high-contrast themes at small viewport sizes, and no visible panel action is unreachable by pointer or keyboard in either host.

### 2. Run expensive meshio++ work in cancellable workers — L

**State:** Blocked — browser/host · **Depends on:** real desktop VS Code, Remote-SSH, and KKSS Electron test hosts · **MCP:** the shared execution layer where applicable, with progress/cancellation through the MCP request lifecycle and nothing written to the stdio transport.

**What remains:**

- Publish reproducible latency and memory budgets for very large meshes in real **desktop VS Code** and **Remote-SSH** sessions (extending `npm run bench:large-mesh` and the 2026-10-27 1M-hex code-server load of ~35 s, including timeline frame-cache and auto-LOD thresholds driven inside the host).
- Measure real desktop and Remote-SSH peak memory for the block-wise streaming preview path (the 10M-cell local Node run below is not a remote-host budget).
- Repeat the end-to-end memory measurement (`scripts/vscode-host/memory.mjs`: extension host, meshio++ staging and webview together) on desktop VS Code and Remote-SSH; the code-server figures in [Roadmap notes](./roadmap-notes.md) are the baseline, with the `.msh` route the heaviest in the extension host (about 1.7 GB peak for an 86 MB, 1M-cell file).
- Run KKSS's Electron assertions against the same large-mesh fixtures and staged provider layout.

**Shipped baseline:** all WASM-backed analyses, meshio++ reads/writes and adopting ops already execute in cancellable worker threads with latest-request-wins semantics (`npm run bench:heartbeat` reduces slice host stall from 462 ms to 10 ms; bounded probe replies cap displayed rows at 4,000 while MCP keeps full resolution). Early LOD before full parse (`parseMdpaFile` partial snapshot via `WasmMdpaStreamParser::partialSnapshot` / `earlyPreviewHost.ts` at ≥ 8 MiB) and the block-wise bounded streaming preview past `summaryThresholdMb` (`mdpaBlockReader.ts` / `mdpaPreviewHost.ts`, 12k-cell / 60k-node sample caps) are implemented and locally verified: `mdpaBlockReader.test.ts` (5/5), `earlyPreview.test.ts` (9/9), Chromium `check-lod-preview.mjs` (11/11), `scripts/vscode-host/lod-preview.mjs` (2/2 in code-server 4.151.0), and `npm run bench:stream-mesh` on a 10,077,696-cell / 882.9 MB `.mdpa` fixture (scan median 2,197 ms, sampled LOD median 708 ms, peak 281 MB RSS vs 800 MB Node budget). Packaged host coverage (`npm run check:staged:providers`, `marks.mjs`, `autosave.mjs`, `hot-exit.mjs`, `evaluation-timeline.mjs`, `responsiveness.mjs`, `commands.mjs`, `sidebar-expressions.mjs`) passes in local code-server. Transferable buffers (`transfer-bench.mjs`, ~18–21 ms saving below the 50 ms gate) and `runPipeline` history-carrying batching (no intermediate checkpoints or cancel handle) were evaluated and deliberately not adopted (see Non-goals and [Roadmap notes](./roadmap-notes.md)).

**Done when:** large reads, edits and streamed previews leave the extension host responsive in desktop and Remote-SSH sessions within published latency and memory budgets, cancellation releases resources and leaves geometry and history unchanged, and early/streamed previews supersede cleanly without posting stale geometry.

## Tier 2 — Extension workflows and maintainability

Admission criterion: useful extension-level capabilities that build on the integrated kernel and existing document/run infrastructure.

### 19. Plotting: unmet budgets and packaged acceptance — M–L

**State:** Blocked — browser/host · **Depends on:** item 2 · **MCP:** extend the existing plotting/run tools through the same host implementation; presentation-only changes remain exempt.

**What remains:**

- Measure and publish reproducible end-to-end memory, latency, responsiveness and cancellation budgets inside **desktop VS Code** and **Remote-SSH** for million-row tables and large mesh/history inputs — covering filesystem staging, worker/WASM lifetime, cache retention and webview delivery. Code-server figures for a million-row table, a million-node mesh and a 100-step history (memory, extension-host and webview stalls, cancellation) are in [Roadmap notes](./roadmap-notes.md) as a baseline; the extension host stalled for up to 556 ms there.
- Run the same plotting acceptance checks in KKSS's Electron shell alongside item 2.

**Shipped baseline:** Node-level budgets passed on 2026-10-16 (`npm run bench:plot`, 1M-row table). Delivered 2026-12-19: persistent caching for table and verified run-bound sources with a companion directory-stat shortcut (verified run-bound histories still verify receipt/source/companion revisions before and after hits); the explicit gap-aware `resample` recipe transform; the version-1 user-supplied `.kkss-legacy-evidence.json` contract resolved to verified/unverified/unresolved with export protection and no ownership inference from current bytes or paths; and native polyhedral faces for exterior-boundary extraction (former item 10). Retained fixed snapshots and no-silent-reread behaviour are pinned by `plotFollow.test.ts` and `check-fem-plots-vsix.mjs`; `scripts/screenshots/check-plot-matrix-vsix.mjs` passes in local code-server 4.151.0 covering the real **Add analysis ▸ resample** flow, saved recipes, CSV+`.kratosplot.json` export and the installed MCP legacy-evidence contract.

**Done when:** the budgets pass in a real desktop and a Remote-SSH session with fixtures, commands, thresholds and results published, the packaged checks pass without regressing existing plotting behaviour, and legacy-run import distinguishes verified ownership from unverified or unresolved data.

Items 120–135 come from the [FreeCAD review](./roadmap-notes.md#freecad-review-—-2026-12-23). Most are independent; the exceptions name their dependency. Suggested order: 129 first, because its default values can give wrong results today, then 124, 123, 120, 125, 121 and 132, then the rest.

### 120. Linear buckling analysis — M

**State:** Ready · **Depends on:** — · **MCP:** a new solver type in the structural problemtype, so the case and run tools inherit it; load factors join the result tools.

**Why:** Kratos 10.4.3's StructuralMechanicsApplication wheel ships `structural_mechanics_prebuckling_solver.py` and its own analysis class, but `structural.ts` offers static, dynamic, eigenvalue and harmonic only. A slender part can pass a stress check and still buckle. FreeCAD ships three such worked examples.

**What remains:**

- Offer a **Linear buckling** solver type and emit `solver_type: "prebuckling"`, `buckling_settings`, the eigensolver block and `problem_data.nsteps`, launched through `StructuralMechanicsPrebucklingAnalysis` rather than the usual analysis class.
- Read the load factors and mode shapes back, and label each factor as a multiplier on the applied load.
- Hide the end-time and time-step controls for this type: the solver uses `TIME` as its load factor and ignores them.

**Done when:** a pinned–pinned column agrees with Euler's π²EI/L² within 2% and approaches it on refinement; then FreeCAD's lateral-torsional beam agrees with its reference moment of 43.28 kNm. A pinned steel beam 1 m long and 20 mm deep is a quick extra case: Euler gives 65.80 MPa and 65.75 MPa with shear included, and ElmerStudio reports 65.72 MPa. A case with no compressive load, or a factor that has not converged, reports no result instead of a number. Every result states that imperfections and yielding are not included.

### 121. Bearing, gear and belt loads on cylinders — M

**State:** Ready · **Depends on:** — · **MCP:** new condition types appear in the existing problemtype tools.

**Why:** A uniform pressure on a bolt hole or shaft seat puts load where there is no contact. FreeCAD models these as separate constraints with physical inputs (`FemConstraintBearing`, `FemConstraintGear`, `FemConstraintPulley`), although its solver writers do not export them, so only the input design transfers.

**What remains:**

- **Bearing:** a total force and direction spread over the loaded half of a cylinder with a cosine distribution.
- **Gear:** diameter, torque or force, and pressure angle. **Belt:** two diameters, centre distance and tension, giving the resultant on the shaft.
- Fit the cylinder's axis and radius from the assigned SubModelPart, show them, and extend `totalLoad.ts` so the distribution is scaled by its measured integral.

**Done when:** the integrated force and moment on a coarse and a fine mesh equal the input within 0.1%, and the unloaded half carries nothing. A region that is not a cylinder is refused with the fit error.

### 122. Supports in rotated or cylindrical axes — M

**State:** Needs probe · **Depends on:** — · **MCP:** fields on the displacement condition, so existing tools inherit them.

**Why:** Rollers on inclined faces, and holes free to turn but not to grow, need a support that is not aligned with X, Y, Z. FreeCAD offers both as `FemConstraintTransform`.

**What remains:**

- **Probe:** on the pinned Kratos, tie components with the `LinearMasterSlaveConstraint` machinery in `constraintsDriver.ts` and confirm that reactions come back correctly.
- If it passes, let a displacement support choose global, rotated or cylindrical axes, and draw those axes at the region.
- Refuse a node that already takes part in a rigid, cyclic or contact link, because two ties on one node conflict.

**Done when:** a block on a 30° roller slides along the slope with zero movement normal to it, and a pressurised ring held only tangentially matches the Lamé solution. If the probe fails, the item records why and moves to Non-goals.

### 123. Load direction from a picked face or edge — S

**State:** Ready · **Depends on:** — · **MCP:** an optional direction source on condition assignment.

**Why:** Load directions are typed vectors, which is slow and easy to get wrong on inclined parts. FreeCAD's force constraint takes a face normal or an edge direction, with a reverse switch.

**What remains:**

- Add **Use face normal**, **Use edge direction** and **Reverse** next to the vector fields, filling in the numbers from the mesh selection.
- Store the source region with the vector and flag it when a new mesh changes that direction.

**Done when:** picking a face inclined by 30° fills the exact unit normal, and Reverse negates it. A curved selection is refused with its angular spread, never averaged silently.

### 124. Switch a condition off without deleting it — S

**State:** Ready · **Depends on:** — · **MCP:** an `enabled` field on assignments, readable and writable through the existing case tools.

**Why:** Trying a case without one load means deleting the assignment and typing it back in. FreeCAD lets any constraint or material be suppressed (`SuppressibleExtension`).

**What remains:**

- Add an on/off switch to each condition; a case that lacks the field reads as on.
- Leave switched-off conditions out of the generated case, and list them in the preparation report, preflight and run record.

**Done when:** switching a load off and on again regenerates a byte-identical case. Switching off the last support still triggers the missing-support check, and a run's record shows which conditions were off.

### 125. Import FreeCAD material cards with source and licence — S–M

**State:** Ready · **Depends on:** — · **MCP:** extend `material_preset_import`; no new tool.

**Why:** The material catalogue has the rows shipped here plus workspace library files, and refuses a row without a source. FreeCAD carries 213 `.FCMat` files, many with units, author and licence, though some hold only colours or hatch patterns.

**What remains:**

- Read a user-selected `.FCMat` card: convert its units, resolve `Inherits` from neighbouring cards, and map density, elastic, thermal and fluid values to the existing preset fields.
- Carry `Author`, `License` and the source reference into the preset. Copy no values into this repository.

**Done when:** `CalculiX-Steel` imports as 210 GPa, 0.3 and 7,900 kg/m³ with its author and CC-BY-3.0 licence. A card with no source keeps today's refusal unless the user supplies one; unknown units, missing parents and unmapped models are each named.

### 126. Reinforcement demand and Mohr-Coulomb fields — M

**State:** Ready · **Depends on:** — · **MCP:** new derived fields in the existing tensor and field tools.

**Why:** Concrete and soil models are judged by required steel and by shear-strength margin, not von Mises stress. FreeCAD computes both from the stress tensor (`femresult/resulttools.py`) after a published method (HERON 53-4).

**What remains:**

- Add required reinforcement ratios in x, y and z from a stress tensor and the steel yield strength, plus the Mohr-Coulomb stress from cohesion and friction angle.
- Label them as a pointwise stress result, not a design-code check: no cover, bar spacing, crack width or minimum steel.

**Done when:** all eleven test vectors in FreeCAD's `femtest/app/test_result.py` agree. Missing strength inputs leave the field unavailable, and shell or plane results that lack tensor components say which are missing.

### 127. Stress triaxiality and ductile-rupture ratio — S

**State:** Ready · **Depends on:** — · **MCP:** one tensor invariant plus one derived field.

**Why:** Triaxiality shows where metal tears instead of yielding, and `tensorInvariants.ts` already has both parts of it: hydrostatic and von Mises stress. FreeCAD adds a critical-strain ratio from a VTT report.

**What remains:**

- Add `triaxiality` = hydrostatic / von Mises to the invariants.
- Add the ratio of equivalent plastic strain to α·exp(−β·T), with user-supplied α and with β defaulting to 1.5.

**Done when:** uniaxial tension gives 1/3, pure shear 0 and equal biaxial tension 2/3. Zero von Mises stress gives no value rather than 0, and the rupture ratio is unavailable without a plastic-strain field.

### 128. Electrostatics on the diffusion solver — M

**State:** Needs probe · **Depends on:** — · **MCP:** a new problemtype, inherited by the case tools.

**Why:** Steady heat conduction and electrostatics solve the same equation, so capacitance and field strength may be reachable with the shipped solver. FreeCAD's examples show the study type, which it runs through Elmer.

**What remains:**

- **Probe (S):** run the pinned stationary convection-diffusion solver with permittivity as conductivity and voltage as temperature on two concentric spheres.
- If it passes, add an **Electrostatics** problemtype with potential and charge conditions, relative permittivity per material and results named in electrical terms.
- Derive the electric field and capacitance from the stored energy. Magnetics and time-varying fields are excluded.

**Done when:** concentric spheres match 4πε·ab/(b−a), and two separate spheres (radius 100 mm, centres 600 mm apart) match the image-charge value of 6.68 × 10⁻¹² F that FreeCAD's example also quotes, both within 2% and improving on refinement. FreeCAD encloses its spheres in a 1 m sphere, so report the effect of that outer boundary separately. ElmerStudio's two-ball case tests the whole capacitance matrix against an exact series: for radius 0.5 m and centres 2 m apart, 5.043·ε₀ to ground and 1.692·ε₀ between the balls (in metres). No result, unit or report field still says temperature. If the solver cannot work at a permittivity near 10⁻¹¹ without scaling, the probe records the scaling needed.

### 129. Beam sections from dimensions — S

**State:** Ready · **Depends on:** — · **MCP:** a section field on the existing Properties and case tools.

**Why:** The structural form asks for area, two bending inertias and a torsion constant as bare numbers, and defaults each to `1.0` (m² or m⁴). Forgetting one leaves a beam that is far too stiff, with no warning. FreeCAD asks for the shape instead: rectangle, circle, pipe, ellipse or box (`femobjects/element_geometry1D.py`).

**What remains:**

- Choose a shape, type its dimensions, and fill `CROSS_AREA`, `I22`, `I33` and `TORSIONAL_INERTIA` from exact or documented formulas. Keep the dimensions so the section can be edited later and drawn at its true shape.
- Read the section table from a CAD-Preview handoff the same way.
- Make preflight flag any beam or truss still using an untouched `1.0`.

**Done when:** each shape matches textbook values, including the torsion constant of a non-circular section, which is not the polar moment. A wall thicker than the section allows is refused, and existing cases with typed numbers keep them.

### 130. Shear and moment diagrams along members — M

**State:** Needs probe · **Depends on:** — · **MCP:** a member-force table and diagram through the existing plot tools.

**Why:** Frames are judged by axial force, shear and bending moment along each member, and there is no such view here. FreeCAD's shaft wizard draws these diagrams from beam theory (`PartDesign/WizardShaft/ShaftDiagram.py`), but not from a solved model.

**What remains:**

- **Probe:** on the pinned Kratos, find which beam elements write `FORCE` and `MOMENT` at integration points, and in which axes.
- If it passes, order the elements of a member, draw N, V, M and T along it in the plot pane and as filled diagrams in the 3D view, and mark the extremes.
- State the sign convention next to every diagram.

**Done when:** a simply supported beam with a central load gives FL/4 and a cantilever gives FL at the support, both within 1%. A mesh whose results lack section forces says which outputs to request; forces are never recreated from displacements without saying so.

### 131. Hinged member ends — M

**State:** Needs probe · **Depends on:** item 130 to check the result · **MCP:** a release field on beam Properties or elements.

**Why:** Many real frames have pinned connections, but every beam joint here is rigid. The Kratos 10.4.3 wheel contains `CONDENSED_DOF_LIST`, which its beam element uses to release end rotations. No matching FreeCAD feature was found; the need comes from KKSS's building-frame proposal.

**What remains:**

- **Probe:** confirm which beam elements accept `CONDENSED_DOF_LIST`, in which order, and with which solvers.
- If it passes, let the user release chosen rotations at either end of a member, and draw a hinge symbol there.
- Check for mechanisms before a run: a node where every member is released can spin freely.

**Done when:** a beam fixed at one end and hinged at the other carries zero moment at the hinge and matches the closed-form deflection. An unstable frame is refused by naming the free node, and an element type that ignores the setting is not offered it.

### 132. Remote force and moment on a face — M

**State:** Ready · **Depends on:** — · **MCP:** a new condition type in the existing problemtype tools.

**Why:** Loads often act through something that is not modelled, such as a bracket, a motor or a lever. Today they must be converted by hand into a pressure. FreeCAD's rigid-body constraint takes a reference point with a force and a moment (`FemConstraintRigidBody.cpp`).

**What remains:**

- Enter a point, a force and a moment, and generate a surface load that varies linearly over the face and has the same resultant.
- Draw the point and its link to the face.
- Leave the face free to deform, and say so. The rigid version needs constraints and belongs with item 122's machinery.

**Done when:** the integrated force and moment about the point equal the input within 0.1% on two meshes. FreeCAD's twisted elliptical bar (1 kN·m, half-axes 100 and 50 mm) gives its analytical shear stress of 2.55 MPa away from the loaded end. A face too narrow to carry the moment is refused.

### 133. Keep a face flat — S–M

**State:** Needs probe · **Depends on:** item 122's probe · **MCP:** a new condition type in the existing problemtype tools.

**Why:** A cut through a longer part, or a face bolted to something stiff, should stay flat while remaining free to move and tilt. FreeCAD offers this as `FemConstraintPlaneRotation`. The rigid link here is stricter: it ties nodes one to one.

**What remains:**

- **Probe:** tie each node's normal movement to three reference nodes with `LinearMasterSlaveConstraint`, and check that it stands up to refinement.
- If it passes, offer **Keep flat** on planar SubModelParts, choosing three well-spaced reference nodes automatically.

**Done when:** a bar in bending keeps a flat end face to within rounding, and its tilt matches beam theory. A face that is not flat to begin with is refused with its measured deviation. The result states that this holds for small rotations only.

### 134. Cut results with a cylinder, sphere or box — M

**State:** Ready · **Depends on:** — · **MCP:** new shapes on the existing slice derivation, plus a view setting.

**Why:** The clip is always a plane, so the stress around a bore or inside a spherical region cannot be seen in one view. FreeCAD's result pipeline cuts with a plane, cylinder, sphere or box (`FemPostFunction.h`).

**What remains:**

- Add the three shapes to the slice derivation, showing either the cut surface or one side of it.
- Place the cylinder from a picked round face.
- For a cylinder, add an unrolled plot of angle against length.

**Done when:** a linear field on a cylindrical cut matches its exact values, and the cut area converges to 2πrL. A shape that misses the mesh returns an empty result with the distance to the nearest cell.

### 135. Resistive (Joule) heating — M

**State:** Needs probe · **Depends on:** item 128 · **MCP:** a coupled study in the existing case tools.

**Why:** Busbars, heaters and fuses heat up from the current they carry. If item 128 works, the same solver gives the current, and the heat it makes can feed the thermal case that already ships. FreeCAD's example quotes 351.09 K after 50 s for a heated wire (`equation_staticcurrent_elmer.py`).

**What remains:**

- **Probe:** solve steady current with electrical conductivity, compute the heat per volume from the field, and pass it to a transient thermal run as `HEAT_FLUX`.
- If it passes, offer it as a one-way coupled study, with a second pass when conductivity depends on temperature.

**Done when:** the total heat equals voltage times current within 1%, and FreeCAD's wire case is reproduced after its value has been checked by hand. Induced and alternating currents are refused as out of scope.

Items 136–145 come from the [SALOME review](./roadmap-notes.md#salome-review-—-2026-12-23). Suggested order: 140, 142, 139 and 138, which build on shipped operations; then the probes for 143, 136 and 144, because each decides whether a larger piece of work follows.

### 136. Insert a crack into an existing mesh — L

**State:** Needs probe · **Depends on:** — · **MCP:** a new derivation in `mesh_derive`.

**Why:** Judging whether a defect in a part is acceptable means solving the part with a crack in it. Building that geometry by hand is slow, and nothing here can cut a crack into a finished mesh. SALOME's `blocFissure` does: it takes out the region around the crack, builds rings of hexahedra and prisms along the front, doubles the nodes on the crack faces, and fills the rest.

**What remains:**

- **Probe:** on a tetrahedral block, insert a flat elliptical crack in two steps. Cut with a level set, as **Level-set split (MMG)** already does, then double the nodes on the part of the cut inside the ellipse. Check that the front stays joined and the two faces separate.
- If it passes, offer ellipse, straight-front and rectangle shapes placed by point and normal, with the element size at the front and a radius of influence.
- Write the two crack faces and the front as SubModelParts, and keep the part's existing SubModelParts.

**Done when:** the new mesh passes the conformity check, its volume is unchanged, and no node on the front is doubled while every other crack node is. Existing SubModelParts keep their area or volume. A crack that misses the part, or whose front leaves it in more places than the shape allows, is refused.

**Limit to state in the panel:** a tetrahedral front is easier to insert but less accurate than `blocFissure`'s rings. That tool accepts only a linear hexahedral region and loses the groups it crosses, so neither approach is better everywhere.

### 137. Stress intensity along a crack front — M–L

**State:** Needs probe · **Depends on:** item 136 · **MCP:** a read-only analysis tool returning values along the front.

**Why:** A cracked mesh is useful only if the result can be compared with the material's toughness. KKSS can convert a J value into a stress intensity factor, but nothing computes J from a solved case.

**What remains:**

- **Probe:** compute the energy release rate from a solved linear-elastic case with a domain integral around the front, and compare it with the relative opening of the crack faces.
- If it passes, plot K along the front with both estimates, and mark points too close to the surface to trust.

**Done when:** a small circular crack in a large block under tension gives K = 2σ√(a/π) within 5%, and the value stops changing as the integration radius grows. Plastic or large-deformation results are refused rather than given a linear-elastic number.

### 138. Interface elements between many parts at once — M

**State:** Ready · **Depends on:** — · **MCP:** extends the existing `splitInterface` derivation.

**Why:** Layered, bonded or grained materials need interface elements on every shared boundary. `splitInterface` handles one pair of SubModelParts, and its result does not keep node or element IDs, so pairs cannot be chained safely. SMESH creates joint elements for a whole list of groups, with an option for all boundaries.

**What remains:**

- Accept a list of volume or surface SubModelParts, or all of them, and split every shared boundary in one pass.
- Give nodes where three or more parts meet one copy per part.
- Name each interface after its two parts, and keep original IDs for everything not duplicated.

**Done when:** a cube of eight parts has eight nodes at its centre, and every interface has the area of the face it replaces. Pulling two parts apart leaves the others joined. Parts that overlap or do not share faces are named and refused.

### 139. Choose what a field transfer preserves — S–M

**State:** Ready · **Depends on:** — · **MCP:** new option and report on `transferField`.

**Why:** **Transfer fields** keeps the total, which is right for mass or heat and can be wrong for temperature where the two meshes only partly overlap. MEDCoupling makes the user state what kind of quantity a field is, because no formula keeps both the total and the range of values there. Cells with no source currently receive 0, with no count of how many.

**What remains:**

- Ask whether to keep the total or keep the range. Suggest range for temperature and pressure, and total for sources, and never decide by name alone.
- Report how much of each mesh is covered, the total before and after, and the minimum and maximum before and after.
- Leave uncovered cells as gaps, as **Compare with another mesh** already does, unless the user gives a fill value.

**Done when:** a uniform field stays uniform on a partly overlapping mesh in range mode, and the total over the shared region is equal in total mode. MEDCoupling's documented case (values 4 and 100, overlaps 0.125 and 0.75) gives 86.29 in range mode. The first check records what the kernel does today in partly covered cells.

### 140. More ways to choose which cells to refine — S

**State:** Ready · **Depends on:** — · **MCP:** new selectors on the existing `refine` operation.

**Why:** Refining by a field needs an absolute threshold, which has to be guessed again for every result. HOMARD also offers the top share of elements, a share of the field's range, the mean plus a number of standard deviations, and the jump between neighbouring elements.

**What remains:**

- Add the four criteria to the field selector, with a live count of the cells each would mark.
- Add a minimum element size and a maximum level, below or beyond which a cell is left alone.
- Refuse the statistics on fields with gaps unless the gaps are explicitly skipped.

**Done when:** each criterion marks exactly the expected cells on a field with known statistics, equal values at the cut-off are treated the same way every time, and a constant field marks nothing under the jump criterion.

### 141. Undo refinement where it is no longer needed — L

**State:** Needs probe · **Depends on:** item 140 for the criteria · **MCP:** a new operation beside `refine`.

**Why:** In a transient run the region of interest moves, and a mesh that is only ever refined keeps growing. MMG can coarsen, but it moves nodes and replaces elements, so fields have to be interpolated each time. HOMARD goes back over its own earlier splits, so a cell returns to exactly what it was. It never coarsens beyond the starting mesh.

**What remains:**

- **Probe:** record parent and child cells during a refine, then restore a marked region and check that the result is conforming and that unmarked cells are untouched.
- If it passes, keep that record in a sidecar and offer refine and coarsen as one step with two thresholds.

**Done when:** refining and then coarsening everything returns the original mesh, IDs included. A hot spot moving across a plate keeps the element count steady over ten steps. If the record is missing or no longer matches the mesh, the operation is refused with the reason.

### 142. Checks for over-constrained, duplicate and unskinned elements — S–M

**State:** Ready · **Depends on:** — · **MCP:** new sections in the `mesh_quality` report.

**Why:** The quality panel measures shape, and `mesh_info` lists isolated nodes, but three common faults pass unnoticed. SMESH has a check for each: elements whose nodes are all on the boundary, which can lock when that boundary is fixed; two elements on the same nodes; and volumes at the surface with no boundary face to carry a load or support.

**What remains:**

- Add the three checks, each with a count, a highlight and a **save as selection** action.
- For the first, use the case's own supports when there is one, and call it a risk otherwise. SMESH's documentation notes that it matters only when all of those boundaries have fixed values.
- Compare nodes regardless of their order, so a reversed copy of an element is also found.

**Done when:** a mesh with one planted fault of each kind reports exactly those three. Conditions lying on element faces are not reported as duplicates, and neither are the paired faces of an interface element.

### 143. Check settings against Kratos's own defaults — M

**State:** Needs probe · **Depends on:** — · **MCP:** new findings in `case_validate`.

**Why:** A misspelt or outdated setting is found only when Kratos stops at start-up. Preflight checks the case, but not every name and type in `ProjectParameters.json`, and **Additional solver settings** accepts any JSON. SALOME's EFICAS shows the value of checking a parameter file against a catalogue while it is edited. Kratos already holds that catalogue: its solvers and processes publish default parameters. ElmerStudio goes one step further: a test builds every feature and study it offers and checks each keyword it writes against the solver's own list.

**What remains:**

- **Probe:** in the user's configured Python, read the defaults of the solver and processes used by each built-in case type. Count how many can be read without building a model.
- If most can, cache them per Kratos version and report unknown names, wrong types and settings that differ from the default.
- Show the closest known name beside an unknown one.

**Done when:** a misspelt setting in each built-in case type is reported before the run with its full path, and none of the shipped example cases produces a false error. When Kratos is not installed, or a class publishes no defaults, the report says **not checked**.

### 144. Refine part of a hexahedral mesh — L

**State:** Needs probe · **Depends on:** item 140 for the criteria · **MCP:** widens the existing `refine` operation.

**Why:** Refining a selected region works on triangles and tetrahedra only. Hexahedral meshes are refused, and the advice is to turn them into tetrahedra first, which gives up the reason for using hexahedra. HOMARD splits the marked hexahedra into eight and joins them to their neighbours with pyramids and tetrahedra. For a neighbour with one split face it uses four tetrahedra and five pyramids.

**What remains:**

- **Probe:** refine one corner cell of a 4 × 4 × 4 block, build the transition cells, and check conformity, volume and quality. Then confirm which Kratos elements accept the pyramids.
- If it passes, support hexahedra and quadrilaterals, and replace transition cells with a full split when the next refinement reaches them.

**Done when:** the volume is unchanged, no hanging node remains, and quality does not fall over five refinements at the same corner. A case type without a pyramid element refuses the mesh and names the element it lacks.

### 145. Particles hitting a flexible structure — L

**State:** Needs probe · **Depends on:** — · **MCP:** a new coupled case type in the existing problemtype tools.

**Why:** Rockfall nets, barriers and hoppers need particles and a deforming structure in one case. Particle cases here have rigid walls, and none of the coupled case types includes particles. KratosSalomePlugin lists two such examples, balls against a barrier and a rock falling into a cable net, but in the revision read both are empty placeholders.

**What remains:**

- **Probe:** find which released Kratos packages provide this coupling, and run the smallest case: one ball dropped on a clamped plate.
- If it passes, offer the coupled case with a particle part, a structural part and the contact surface between them.

**Done when:** the ball's rebound and the plate's peak deflection settle as the time step is reduced, and total momentum balances with the support reactions. A ball that passes through the plate is reported as a failure, not shown as a result.

Items 146–149 come from the second pass of the same review. Start with 148, which builds on a shipped tool. Then probe 146, because 147 uses the same way of finding the real surface.

### 146. Keep curved surfaces round when refining — M

**State:** Needs probe · **Depends on:** — · **MCP:** an option on the existing `refine` operation.

**Why:** Refining adds nodes at the middle of straight edges, so a coarse cylinder stays a coarse polygon however fine its mesh becomes. A cylinder with eight sides keeps 90% of its true volume at every level. HOMARD moves the new nodes onto the real boundary instead, taken from the CAD file or described as a cylinder, sphere, cone or torus. **Project onto CAD** already does this for a surface mesh with CAD tags, and **Shrinkwrap** can use a finer surface, but both are separate steps, and refining does not call them.

**What remains:**

- **Probe:** refine a solid cylinder and a thin curved shell, move only the new boundary nodes onto the fitted surface, and count inverted cells. Record how far the interior nodes must follow.
- If it passes, let `refine` take a surface for each SubModelPart: a CAD file, a finer mesh, or a shape fitted by the existing primitive recognition.
- Keep edges shared by two surfaces on both of them, and leave flat parts untouched.

**Done when:** two refinements of an eight-sided cylinder raise its volume from 90.0% to 99.4% of the true value, which is what 32 sides give. A move that would invert a cell is reduced and reported, and a part whose nodes do not fit the chosen surface is refused with the largest distance.

### 147. Put mid-side nodes on the real surface — M

**State:** Needs probe · **Depends on:** item 146 for finding the surface · **MCP:** an option on the existing `linearToQuadratic` operation.

**Why:** Converting to quadratic elements puts each new node at the middle of a straight edge, so the elements gain accuracy inside but the boundary stays faceted. SMESH offers to place these nodes on the geometry. An eight-sided circle then goes from 90.0% to 99.9% of its true area with no extra elements.

**What remains:**

- **Probe:** place the boundary mid-side nodes on a cylinder and a sphere, measure the smallest Jacobian with the existing quality check, and solve a pressurised thick cylinder with straight and curved elements.
- If it passes, add the option for the same surfaces as item 146. Where an element would fold, keep that edge straight and count it.

**Done when:** the eight-element circle reaches 99.9% of its area, every Jacobian stays positive, and the pressurised cylinder is closer to the exact solution than with straight edges. The message says how many edges were curved and how many were kept straight.

### 148. Map of a value along a line over the whole run — S

**State:** Ready · **Depends on:** — · **MCP:** a new source for the existing plot tools; `mesh_probe` already reads the data.

**Why:** One picture can show how a temperature front, a pressure wave or a water level moves along a line. ParaVis has *Depth Vs Time* and *Spatial Profile* for this. Here `mesh_probe` can already sample a line at every step, and the Plots pane already draws heatmaps, but nothing joins them: a probe curve in the pane holds one frame, and the table from `mesh_probe` names each step by its label, not its physical time.

**What remains:**

- Add an **Over the whole run** choice to the probe line. It draws distance against physical time, coloured by the value.
- Write the physical time beside the step label in the `mesh_probe` table.
- Clicking a point of the map moves the timeline to that step and marks the position on the mesh.
- Stay within the 65,536-cell limit for heatmaps by offering fewer positions or steps before reading any file.

**Done when:** a front moving at constant speed appears as a straight band with the right slope, also when the time steps are uneven. Positions outside the mesh and steps that could not be read stay blank, and unknown time is labelled as step number.

### 149. Sew two open borders whose nodes do not match — M

**State:** Needs probe · **Depends on:** — · **MCP:** a new operation in `mesh_transform`.

**Why:** Two shells meshed separately often meet along an edge with different node spacing. Merging nodes joins only those that coincide, and hole filling would lay a sliver strip between them. SMESH *Sewing* joins the end nodes, then inserts each remaining node into the element across the border.

**What remains:**

- **Probe:** find pairs of open borders that lie within a tolerance, join them, and split the elements that receive a node. Compare the result with merging alone on a scanned shell and a CAD export.
- If it passes, preview the pairs before applying, and let the user drop a pair or choose which side stays fixed.
- Keep SubModelParts, conditions and fields on the split elements, as `refine` does.

**Done when:** two flat strips with four and six edges along their common border join with eight shared edges, no open edge between them and the same total area. Borders farther apart than the tolerance are listed and left alone. Volume meshes are refused, with a pointer to mesh tying.

Items 150–153 are this project's own ideas, from [reading the shipped tools together](./roadmap-notes.md#own-ideas-—-2026-12-23). Suggested order: 152 and 150, which mostly connect parts that exist, then 151. Item 153 starts with a probe.

### 150. Show how a loose part can move — S–M

**State:** Ready · **Depends on:** — · **MCP:** a read-only tool that returns the free motions of each connected body.

**Why:** "Rigid-body motion survives" is hard to picture. Watching the part slide or swing shows at once which support is missing. KKSS's pre-solve check already computes these motions, but shows only the names of the free directions. Mode animation already moves a mesh along a vector field.

**What remains:**

- Move the calculation here, where the mesh and supports are, so that VS Code users get it too and KKSS can call it instead of keeping its own copy.
- Turn each free motion into a displacement field and play it with the mode animation, one motion at a time, with the existing supports highlighted.
- Say in the panel that this is what the supports allow, not a solved result.

**Done when:** a block held only against vertical movement shows three motions, two slides and one turn. A block held along one edge shows one swing about that edge. A fully fixed block shows none. Meshes over the size limit and supports the check cannot read are reported as not checked.

### 151. Ranked list of hot spots — M

**State:** Ready · **Depends on:** — · **MCP:** extends `mesh_critical_points` with grouping, ranking and a second result.

**Why:** A single maximum hides the second and third problem areas, and often sits at a sharp corner where the value has no limit. The analysis panel can already select every local maximum, but gives neither a ranking nor a hint about which ones to believe.

**What remains:**

- Group neighbouring maxima into separate hot spots, and list each with its value, place and SubModelPart. Clicking a row goes there.
- Let the user set how far apart, or how much lower between them, two peaks must be to count as separate.
- With a second result on a finer mesh, match hot spots by place and show how each value changed.
- Mark those that keep rising as "still growing with refinement: possibly a sharp corner".

**Done when:** on KKSS's plate-with-a-hole case, the hot spot at the hole settles as the mesh is refined. On its L-bracket case, the inner corner is marked as still growing. One mesh alone never earns that mark.

### 152. Load sliders — S–M

**State:** Ready · **Depends on:** — · **MCP:** not needed; `mesh_combine` already evaluates any set of factors.

**Why:** The combination panel takes typed factors and evaluates once. Dragging a factor and seeing the stress move is a quicker way to learn which load matters.

**What remains:**

- Add a slider beside each factor, with a range the user can set. Load the result files once, keep their arrays, and update the colours while dragging.
- Combine the tensor first and work out von Mises stress afterwards. Adding von Mises values is wrong.
- Hold the colour range still while dragging, and save the chosen factors as an ordinary combination.
- Keep today's refusal for different meshes and the warning for non-linear cases.

**Done when:** two cases of 100,000 nodes update at ten frames a second or better on the reference machine, the final picture equals `mesh_combine` with the same factors, and two equal and opposite cases at factor 1 give zero stress everywhere.

### 153. Lines along the principal stress — M

**State:** Needs probe · **Depends on:** — · **MCP:** a new source for the streamline kind of `mesh_derive`.

**Why:** Principal directions are drawn as separate short marks. Joined into lines, they show how tension and compression run around a hole or into a support.

**What remains:**

- **Probe:** follow the largest principal direction with the existing line tracer. A principal direction has no front or back, and it is undefined where two principal values are equal. Test whether lines stay smooth across elements with a consistent choice of sign, and how often they must stop.
- If it passes, colour tension and compression differently, and end a line with the reason shown, as streamlines do.
- Explain in the panel that the lines show direction only. Their spacing does not measure how much force passes.

**Done when:** a strip under plain tension gives straight parallel lines along the load. In a plate with a hole, lines bend around the hole and mirror each other across the centre line within one element size. A block under equal pressure from all sides gives no lines, with the reason stated.

Items 154–160 come from a [second look at ElmerStudio, PrePoMax and SimWB](./roadmap-notes.md#second-elmerstudio-prepomax-and-simwb-review-—-2026-12-23). Suggested order: 155 and 157, which are ready and which KKSS is waiting for, then 160. Do 154 together with 120, because both start from a loaded part.

### 154. Frequencies of a part under load — M

**State:** Needs probe · **Depends on:** — · **MCP:** a new option of the eigenvalue solver type, so the case and run tools inherit it.

**Why:** Tension raises the natural frequencies of a part and compression lowers them, down to zero when it buckles. Today the eigenvalue case always uses the unloaded part. A bolted plate, a cable or a spinning blade then gets the wrong frequencies.

**What remains:**

- **Probe:** Kratos's eigenvalue solver offers one scheme, and its source says a stability scheme could be added. On a pinned beam, test two routes: give the elements an initial stress, or solve the static load first and keep its state. See whether the frequencies move by the right amount.
- If one route works, add **Include the effect of a static load** to the eigenvalue case, with the load chosen from the existing conditions.
- Show the frequencies with and without the load side by side.

**Done when:** a pinned steel beam, 1 m long and 20 mm deep, gives 45.8 Hz without load, 55.2 Hz under 30 MPa of tension and 33.8 Hz under 30 MPa of compression, each within 1%. If the load is above the buckling load, the case reports that instead of a frequency.

### 155. Apply a load in steps — S–M

**State:** Ready · **Depends on:** — · **MCP:** a new setting of the structural case, inherited by the case tools.

**Why:** A static case applies the whole load at once, which often fails when the part bends far. A user can already write a load as a function of time and set the end time and step by hand, but must know that trick and repeat it for every load.

**What remains:**

- Add **Load steps** to static non-linear cases. The generator raises every load from zero to full in that many equal steps. Prescribed movements can follow the same ramp.
- Label each result step with its share of the load.
- Then offer automatic steps. Kratos 10.4.3 ships `structural_mechanics_load_stepping_analysis.py` with a step controller that shortens a failed step and tries again from the last good state. Check that analysis on a real run before relying on it.

**Done when:** a cantilever with a tip load of PL²/EI = 2 ends within 1% of 0.4935 L sideways and 0.1606 L back, and the final answer is the same with 5, 10 and 20 steps. If the run stops early, the last good step is kept and its share of the load is shown. Self-weight and pressure are included in the ramp or named as not included.

### 156. Keep or empty regions in topology optimisation — M

**State:** Needs probe · **Depends on:** — · **MCP:** new settings of the optimisation case.

**Why:** An optimised bracket must keep the material around its bolt holes and leave room for the tool. The topology control only has a design region today, and the fields for damped parts are removed for it. SimWB offers both, as regions that stay solid or stay empty.

**What remains:**

- **Probe:** for regions that stay solid, compare two routes: leave the region out of the design, or use the filter's own damping, which Kratos accepts for element densities. Check that the region is still full after 30 iterations and that the filter does not thin it from the side.
- **Probe:** for regions that stay empty, start them at the lowest density and hold them there.
- If they pass, let the user pick SubModelParts for each, and take CAD-Preview's planned Part roles as a suggestion.
- Count both regions in the volume target, and show the volume that is really free to change.

**Done when:** a cantilever with a solid ring around a hole and an empty box ends with every ring element above 0.99 and every box element at the minimum density, and reaches its volume target. A support or load on an empty region is refused, and so is a target that the solid regions alone already exceed.

### 157. Compare an optimised shape at several thresholds — M

**State:** Ready · **Depends on:** — · **MCP:** extends `case_optimization_cad`, which takes one threshold at a time.

**Why:** The optimiser returns densities between empty and full, and the shape depends on where they are cut. The default is 0.5, and nothing shows what another value would do. SimWB records that the stiffness of its test beam at a 50% cut varied from 0.60 to 0.75 over three runs.

**What remains:**

- For a few thresholds, 30, 50 and 70% by default, list the volume kept, the number of loose pieces, and how much of each support and loaded face is left.
- Show the shapes side by side with a shared camera. The chosen one goes to the existing export.
- Mark any threshold that cuts through a support or a load, or that leaves the part in pieces.

**Done when:** a made-up density field with a thin bridge of 0.4 is one piece at 30% and two pieces at 50%, and the listed volumes match the exported solids within 1%. The table says that strength is not checked here; KKSS plans that step.

### 158. Supports that only push — M

**State:** Needs probe · **Depends on:** — · **MCP:** a new condition in the structural problemtype.

**Why:** A machine standing on the floor can lift off, but a fixed support also holds it down, and so does a spring. The result looks stiffer than it is and shows pulling forces that cannot exist. PrePoMax offers a **compression only** support. Here the only way is to mesh a floor and define contact with it.

**What remains:**

- **Probe:** make a thin rigid floor under the chosen face and use the contact that already ships. Measure the extra time and whether it converges when the part starts exactly on the floor.
- **Probe:** as the simpler choice, solve with springs, remove those that pull, and solve again until none change.
- Offer whichever is more reliable as **Rests on**, with an optional starting gap.
- Show which part of the face is still touching.

**Done when:** a beam on three equally spaced supports, loaded at the middle of the first span, carries half the load on each of the first two supports and none on the third. With ordinary supports the third would pull down with 3/32 of the load. A part that nothing else holds is reported before the run.

### 159. Energy balance of a dynamic run — M

**State:** Needs probe · **Depends on:** — · **MCP:** new series in the monitor tools.

**Why:** In a dynamic run, the energy put in must equal the energy stored, moving and lost. If the total grows by itself, the time step is too large, even when the picture looks reasonable. PrePoMax plots these curves for CalculiX.

**What remains:**

- **Probe:** Kratos registers kinetic, internal, external and strain energy as names. Find which structural elements really compute them, and in which output.
- For what is missing, work it out from the saved fields: kinetic energy from mass and velocity, and the work of the loads from force and movement. Say that saving few steps makes these values rough.
- Plot the parts and the total over time, with the drift as a share of the largest energy.

**Done when:** a beam released from a bent shape, without damping, keeps its total energy within 1% over ten swings. The same case with a time step 20 times larger shows a drift that the plot reports. Quantities that cannot be computed are listed as missing and are not drawn as zero, and no balance is claimed without them.

### 160. Flow mesh scorecard — M

**State:** Ready · **Depends on:** — · **MCP:** a read-only tool; the virtual wind tunnel's report includes its result.

**Why:** The usual mesh checks tell whether cells are well shaped, not whether there are enough of them where the flow needs them. The wind tunnel already plans the first layer and reports some sizes, but there is no single page that says "the wake is too coarse". SimWB scores its flow meshes this way.

**What remains:**

- Measure, for any flow mesh with a named body: cell size on the wall, cells across the thinnest part, first-layer height, growth between neighbours, and size near the body and in its wake.
- Show each beside a limit that the user can change. SimWB's limits are a starting point: wall cells up to 1.5% of the body length, at least four cells across the thinnest part, growth up to 1.6 for 99% of the cells, near field up to 5% and wake up to 8%. They are practical rules, not a proof of accuracy.
- After the run, add the share of wall area in each y⁺ band: below 5, 5–30, 30–300 and above 300. State whether y⁺ was measured at the cell centre or its first node.

**Done when:** a wind-tunnel mesh with a deliberately coarse wake fails only on the wake row, and refining the wake clears it. Sizes agree with a mesh of known spacing. A mesh without a named body, or a run without wall results, shows **not checked** in those rows.

### 161. Face heat flux has no effect — S

**State:** Ready · **Depends on:** — · **MCP:** the fix is in the shared case generator, so the case and run tools inherit it.

**Why:** The **Face heat flux** condition of the convection–diffusion problemtype runs without error and applies no heat. The temperature field still looks plausible.

**Reproduction (at `b71a285`, Kratos 10.4.3):** a stationary case on a cantilever with a held temperature and `faceHeatFlux` of 1000 W/m² on one face. In the solved output, nodal `FACE_HEAT_FLUX` sums to 0 and the net reaction flux is 1,800 W. Changing only that process to `assign_scalar_variable_process` on the nodes gives a nodal sum of 172,000 and a net reaction flux of 88,460 W.

**Cause:** the case writes `FACE_HEAT_FLUX` on the conditions (`scalarOnConditions` in `src/problemtype/builtins/convectionDiffusion.ts`), and the `ThermalFace` condition reads it from the nodes.

**What remains:**

- Assign the face flux where the solver reads it, without spilling it onto faces that share only an edge or a corner with the loaded region.
- Check transient cases too: the `ThermalFace` replacement is currently set only for stationary ones, and only the stationary case was run.

**Done when:** a solver run of a slab with a face flux and a held temperature matches the one-dimensional answer, both stationary and transient.

### 162. A free vector component looks like a fixed zero — S

**State:** Ready · **Depends on:** — · **MCP:** UI only; the tools already accept `null`.

**Why:** A `null` component of a vector constraint leaves that direction free. The sidebar shows it as `0`, the same as a fixed zero, so a roller support reads as a clamp. Clearing the box writes `0`, so a direction cannot be set free from the sidebar.

**Cause (read, not clicked through):** `webview/problemtype.ts` renders a vector input with `String(vec[i] ?? 0)`, and `parseNumericText("")` returns `0`. Editing one component leaves the other components as they were.

**What remains:**

- Show a free component as free, and give a way to set and clear it.

**Done when:** a displacement card loaded with `[0, null, null]` shows two free directions, and the user can free and fix each direction and see the difference in the generated case.

### 163. Shell elements reject the materials offered for them — S

**State:** Ready · **Depends on:** — · **MCP:** the fix is in the shared problemtype, so the case and run tools inherit it.

**Why:** A structural case with shell elements passes case setup and then fails at solve time. With the thin shell elements there is no material choice that works.

**Reproduction (at `7cbb094`, Kratos 10.4.3):** a clamped flat plate of triangles under a surface load, linear static.

| `elementBase` | **Shell** law | **LinearElastic3DLaw** |
|---|---|---|
| `ShellThinElement` | fails | fails |
| `ShellThinElementCorotational` | fails | fails |
| `ShellThickElementCorotational` | fails | fails |
| `CSDSG3ThickShellLinearElement` | solves, centre deflection within 0.1 % of plate theory | fails |

- With the **Shell** law (`ReissnerMindlinShellElasticConstitutiveLaw`) the first three stop with "needs a ConstitutiveLaw with 3 or 6 components, instead of 8".
- With `LinearElastic3DLaw` they stop with "THICKNESS not provided": the law's variables in `builtins/structural.ts` have no thickness, so none is written.
- `CSDSG3ThickShellLinearElement` with `LinearElastic3DLaw` stops with "the StrainSize is NOT 8".

The MITC quadrilateral elements and the laminate law were not tried.

**What remains:**

- Offer each shell element only the laws it accepts, and write `THICKNESS` for every law used with a shell.
- Add a solver-backed test that runs each shell element with each law offered for it.

**Done when:** every shell element and material pair that the sidebar offers solves on a clamped plate.

### 164. A topology run saves no densities — M

**State:** Needs probe · **Depends on:** — · **MCP:** the fix is in the shared problemtype; `case_optimization_cad` needs the field.

**Why:** A SIMP run finishes, but its result files hold no design. There is nothing to cut a shape from, and item 157 has nothing to compare.

**Reproduction (at `7cbb094`, Kratos 10.4.3):** a cantilever with a SIMP control, a mass limit of half the start and the relaxed gradient projection, 30 steps. The limit is reached in `summary.csv`. Across every `.vtu` of every step the only data arrays are `DISPLACEMENT` and `REACTION`; `optimization_parameters.json` asks for `output_all_fields` on the control and `"list_of_output_components": ["all"]` on the output.

**What remains:**

- **Probe:** find the output setting or process that writes the element density on this Kratos release.
- Add it to the generated case, with a solver-backed test that reads the field back.

**Done when:** a finished topology run has a density field per element whose sum agrees with the reported mass, and the topology export to CAD accepts it.

### 165. A whole-number limit crashes the optimisation — S

**State:** Ready · **Depends on:** — · **MCP:** the fix is in the shared case generator.

**Why:** A constraint with **Reference: value** and a whole number, such as a mass of 1403600, stops with "Argument must be a string".

**Reproduction (at `7cbb094`, Kratos 10.4.3):** the number is written as `1403600`, which Kratos reads as an integer; `standardized_rgp_constraint.py` accepts only a decimal or `"initial_value"`. The same limit written as `1403600.5` solves. The plain gradient projection reads the value the same way (read, not run).

**What remains:**

- Write `scaled_ref_value` so that Kratos reads a decimal, for example `1403600.0`, which `JSON.stringify` does not do by itself.

**Done when:** a whole-number limit solves with both projection algorithms.

## Tier 4 — Long-term platform bets

Admission: an L-sized, multi-phase change to how the extension is built rather than what it does. (Former item 87, the Rust/WASM compute core, delivered Phases 1–4 and closed with its probed-and-skipped set recorded in [Roadmap notes](./roadmap-notes.md); its packaged VS Code webview check passed in `scripts/vscode-host/webview-wasm.mjs`.)

### 119. WebGPU rendering and progressive GPU streaming for 10M+ cell meshes — L

**State:** Needs probe · **Depends on:** item 2 (host/Remote-SSH memory budgets), item 112 (VTK-wasm runtime upgrades), and upstream WebGPU availability in VS Code's Electron webview · **MCP:** renderer-only; `view_render` uses the active backend.

**Why:** With block-wise LOD streaming (item 2) enabling 10M+ cell `.mdpa` previews on a bounded host memory budget, WebGL2 becomes the next architectural ceiling: it lacks depth peeling for translucent wireframes over opaque surfaces (`doc/guide/renderer.md`), incurs high single-threaded draw-call overhead on multi-part assemblies, and forces full CPU-to-GPU buffer copies on frame changes.

**Provisional decision (2026-12-22):** not adopted on the pinned build, on a headless software-adapter probe only (see [Roadmap notes](./roadmap-notes.md)). The measurements below are still owed; the next step is the same scene on VS Code desktop hardware.

**What it delivers:**

- **Probe first:** benchmark Kitware's VTK-wasm WebGPU backend inside VS Code's Electron webview (adapter availability, CSP impact, shader compilation time, and fallback to WebGL2 / `vtk.js` when WebGPU is unavailable).
- **Feature-gated WebGPU backend:** opt-in renderer mode under `kratos.preview.renderer` with hardware-accelerated order-independent transparency (fixing translucent wireframe occlusion over opaque surfaces) and instanced rendering for large particle/beam/glyph scenes.
- **Progressive GPU buffer residency:** stream chunked surface/LOD buffers directly into GPU memory from the block-wise reader without materializing full duplicate JS typed arrays in the webview heap.

**Done when:** the WebGPU spike publishes reproducible VS Code desktop measurements comparing frame time, startup latency and GPU/webview heap against WebGL2 on a ≥ 5M-cell fixture, graceful fallback to WebGL2/`vtk.js` is verified when WebGPU is absent, and an explicit adopt-or-drop decision is recorded in [Roadmap notes](./roadmap-notes.md).

## Verification queue

Externally blocked acceptance runs grouped by blocker so they can be executed in batches when the corresponding host, sibling repository, or solver environment is available. An item leaves this queue when its check passes (retiring the item if no other work remains) or is recorded as failed with a scoped follow-up.

### Blocked — CAD-Preview/KKSS

- **1** — Cross-repo open → inspect → clip → edit → export workflow comparison across both extensions in dark/light/high-contrast themes at narrow viewports, plus KKSS's Electron embedded interaction regression (probe chart + Selection panel open together without overlapping Selection's Box control, resize preserving draft input and focus).

### Blocked — browser/host

- **2** — Desktop VS Code and Remote-SSH latency and peak-memory budgets for large meshes and block-wise streaming previews, end-to-end host + staging + webview memory measurements, and KKSS Electron fixture assertions.
- **19** — Desktop VS Code, Remote-SSH and webview end-to-end latency, memory, responsiveness and cancellation budgets for 1M-row tables and large mesh/history plots, plus KKSS Electron checks.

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
- **Face-to-face cavity radiation.** Kratos 10.4.3's `apply_thermal_face_process.py` exchanges heat with one ambient temperature only and takes no view factors, so FreeCAD's `ccx_cavity_radiation.py` example cannot be reproduced. Radiation to ambient ships. *Would change our mind:* an upstream condition with view factors.
- **Training orchestration and hosted companion runtimes.** The optional Python companion discovers capabilities, converts companion-only mesh formats, exports streaming datasets and compares predicted fields; it does not launch training runs or assume the problemtype Pyodide runtime hosts native Python, Torch or CUDA dependencies. *Would change our mind:* an explicit training-orchestration scope with a local companion process lifecycle.
- **Translating machine-facing contracts.** MCP tool, parameter and result names, recipes, sidecars, `.mdpa` keywords and exported numbers stay English and `.`-decimal in every locale (former item 15).
- **MCP tools for embedded editors and launchers.** The Flowgraph node editor, the Kratos sidebar, What's New and the command line are ways of reaching capabilities MCP already exposes by path, so they have no headless mirror. Rendering a picture of a view (`view_render`, former item 64) is not such a mirror: no other tool can produce an image, and it drives no editor.
