# Roadmap

Open work for Kratos MDPA Preview: full meshio++ integration, a unified UI shared with CAD-Preview, and practical mesh-preparation and results-analysis workflows. Delivered features are recorded in `CHANGELOG.md`; implementation architecture is in `AGENTS.md`; historical research and source-review evidence is archived in [Roadmap notes](./roadmap-notes.md).

This page is aspirational, not a release commitment. The current meshio++ baseline is `^22.0.0` (Tier 0); every tier below is scoped against that pin.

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

**State:** Standing · **Last bumped:** 2026-12-24, 21.3.0 → 22.0.0 (`^22.0.0`) · **MCP:** no new tool by itself; any newly routed format or operation must appear through `mesh_capabilities` and the existing info/convert tools in the same change.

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

Mesh owns geometry, mesh processing and result visualisation. The [Problemtypes roadmap](https://github.com/loumalouomega/KKSS-Problemtypes/blob/master/doc/roadmap.md) tracks solver declarations, materials, loads, contact and generation. Moved items retain their original numbers.

Start with load sliders (152) or cutting result fields (134). Probe crack insertion (136) and local hexahedral refinement (144) before committing to either.

| Item | Tier | Title | Effort | State |
|---|---|---|---|---|
| 0 | 0 | Track upstream meshio++ releases | S | Standing |
| 1 | 1 | Improve the UI and unify it with CAD-Preview | L | Blocked — CAD-Preview/KKSS |
| 2 | 1 | Run expensive meshio++ work in cancellable workers | L | Blocked — browser/host |
| 161 | 1 | [Restore MIT licensing for standalone Mesh](#standalone-mit) | L | Ready |
| 19 | 2 | Plotting: unmet budgets and packaged acceptance | M–L | Blocked — browser/host |
| 130 | 2 | Shear and moment diagrams along members | M | Needs probe |
| 134 | 2 | Cut results with a cylinder, sphere or box | M | Ready |
| 136 | 2 | Insert a crack into an existing mesh | L | Needs probe |
| 137 | 2 | Stress intensity along a crack front | M–L | Needs probe |
| 141 | 2 | Undo refinement where it is no longer needed | L | Needs probe |
| 144 | 2 | Refine part of a hexahedral mesh | L | Needs probe |
| 146 | 2 | Keep curved surfaces round when refining | M | Needs probe |
| 147 | 2 | Put mid-side nodes on the real surface | M | Needs probe |
| 149 | 2 | Sew two open borders whose nodes do not match | M | Needs probe |
| 152 | 2 | Load sliders | S–M | Needs probe |
| 153 | 2 | Lines along the principal stress | M | Needs probe |
| 119 | 4 | WebGPU rendering and progressive GPU streaming for 10M+ cell meshes | L | Needs probe |

The [Verification queue](#verification-queue) gathers all externally blocked acceptance runs (cross-repo, real-host/Remote-SSH, and solver runs) in one checklist so they can be dispatched together when a host or solver environment is available.

## Tier 1 — Full integration and a unified user experience

Admission criterion: work that enables multiple subsequent features or improves the everyday workflow across the extension.

### 1. Improve the UI and unify it with CAD-Preview — L

**State:** Blocked — CAD-Preview/KKSS · **Depends on:** CAD-Preview and KKSS for the cross-repo parts · **MCP:** UI-only exemption; any new underlying operation discovered during this work still needs parity.

**What remains:**

- In CAD-Preview, PR #242 (`51c1b83`, 2026-12-22) merged the short-window (`@media (max-height: 600px)`) vertical-scroll fix for stacked `#side` so the Edits list and variable controls remain reachable at ≤ 600 px viewport height (previously collapsed at 900×600 and 640×480 at `dacac82`).
- Run the same open → inspect → clip → edit → export audit in CAD-Preview and KKSS and compare the three; this extension's half passes `scripts/screenshots/check-ui-workflow.mjs` (three viewport sizes, three theme classes, every control reachable by pointer).

**Shipped baseline:** KKSS checks simultaneous probe and selection controls, including draft focus after resize, in `tools/e2e/mesh-submodule-features.mjs`. Local mesh convergence is complete — `doc/ui-design-system.md` documents the 11-recipe generated layer and unified interaction glossary (`Clip`/`Cut Plane`, `Persp`/`Ortho`, `BACK`/`REAR`, `Isolate`), panel docking (`panelLayout.ts`, `check-panel-dock.mjs`), linked contour/curve review (`plotLinkedReview.test.ts`, `check-linked-review.mjs`), aligned Mesh panel styling with a shared beveled navigation cube across both VTK renderers, and `scripts/screenshots/check-ui-audit.mjs` passing 22/22 checks (accessible names, visible keyboard focus, reduced-motion cancellation including `.ui-spinner`, high-contrast icon-accent override, zero page errors).

**Done when:** the same open → inspect → clip → edit → export workflow is verified in both extensions with visual and interaction checks in dark, light, and high-contrast themes at small viewport sizes, and no visible panel action is unreachable by pointer or keyboard in either host.

### 2. Run expensive meshio++ work in cancellable workers — L

**State:** Blocked — browser/host · **Depends on:** real desktop VS Code, Remote-SSH, and KKSS Electron test hosts · **MCP:** the shared execution layer where applicable, with progress/cancellation through the MCP request lifecycle and nothing written to the stdio transport.

**What remains:**

- Publish reproducible latency and memory budgets for very large meshes in real **desktop VS Code** and **Remote-SSH** sessions (extending `npm run bench:large-mesh` and the 2026-10-27 1M-hex code-server load of ~35 s, including timeline frame-cache and auto-LOD thresholds driven inside the host).
- Measure real desktop and Remote-SSH peak memory for the block-wise streaming preview path (the 10M-cell local Node run below is not a remote-host budget).
- Repeat the end-to-end memory measurement (`scripts/vscode-host/memory.mjs`: extension host, meshio++ staging and webview together) on desktop VS Code and Remote-SSH; the code-server figures in [Roadmap notes](./roadmap-notes.md) are the baseline, with the `.msh` route the heaviest in the extension host (about 1.7 GB peak for an 86 MB, 1M-cell file).

**Shipped baseline:** KKSS `tools/e2e/plot-budget.mjs` verifies the 1M-node MDPA summary and bounded surface preview in Electron. All WASM-backed analyses, meshio++ reads/writes and adopting ops already execute in cancellable worker threads with latest-request-wins semantics (`npm run bench:heartbeat` reduces slice host stall from 462 ms to 10 ms; bounded probe replies cap displayed rows at 4,000 while MCP keeps full resolution). Early LOD before full parse (`parseMdpaFile` partial snapshot via `WasmMdpaStreamParser::partialSnapshot` / `earlyPreviewHost.ts` at ≥ 8 MiB) and the block-wise bounded streaming preview past `summaryThresholdMb` (`mdpaBlockReader.ts` / `mdpaPreviewHost.ts`, 12k-cell / 60k-node sample caps) are implemented and locally verified: `mdpaBlockReader.test.ts` (5/5), `earlyPreview.test.ts` (9/9), Chromium `check-lod-preview.mjs` (11/11), `scripts/vscode-host/lod-preview.mjs` (2/2 in code-server 4.151.0), and `npm run bench:stream-mesh` on a 10,077,696-cell / 882.9 MB `.mdpa` fixture (scan median 2,197 ms, sampled LOD median 708 ms, peak 281 MB RSS vs 800 MB Node budget). Packaged host coverage (`npm run check:staged:providers`, `marks.mjs`, `autosave.mjs`, `hot-exit.mjs`, `evaluation-timeline.mjs`, `responsiveness.mjs`, `commands.mjs`, `sidebar-expressions.mjs`) passes in local code-server. Transferable buffers (`transfer-bench.mjs`, ~18–21 ms saving below the 50 ms gate) and `runPipeline` history-carrying batching (no intermediate checkpoints or cancel handle) were evaluated and deliberately not adopted (see Non-goals and [Roadmap notes](./roadmap-notes.md)).

**Done when:** large reads, edits and streamed previews leave the extension host responsive in desktop and Remote-SSH sessions within published latency and memory budgets, cancellation releases resources and leaves geometry and history unchanged, and early/streamed previews supersede cleanly without posting stale geometry.

### 161. Restore MIT licensing for standalone Mesh — L {#standalone-mit}

**State:** Ready · **Depends on:** a rights review for changes made since the MIT release · **MCP:** keep mesh tools available without loading solver integrations.

**Goal:** Distribute the current viewer and mesh editing tools under MIT while keeping the full AGPL build for KKSS. Users should be able to install the viewer without installing a simulation editor.

**Shipped baseline:** [Mesh 1.6.0](https://github.com/loumalouomega/VSCode-MDPA-Preview/tree/042b72c26bb330bc2025d16d0a1a9dfd42de83d7) built under [MIT](https://github.com/loumalouomega/VSCode-MDPA-Preview/blob/042b72c26bb330bc2025d16d0a1a9dfd42de83d7/LICENSE) before [Problemtypes](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/34) and [Flowgraph](https://github.com/loumalouomega/VSCode-MDPA-Preview/pull/35). The production bundles built and all 257 historical tests passed on Node 24 when invoked with `node --test out/test/*.test.js` after compilation. Use this snapshot to trace ownership and compare behaviour. The current extension still stages AGPL Problemtypes sources into the build through `problemtypes/stage.mjs`. Independently, `esbuild.js` bundles the Flowgraph server and copies its editor assets. Moving Problemtypes to a submodule left both paths in place.

**What remains:**

- Trace later changes and third-party assets to their licences. Preserve the original MIT copyright notice. Obtain permission for contributions that need relicensing, replace them or keep them in the AGPL build. Review the distribution terms for the bundled WASM libraries separately.
- Separate viewer, editor and mesh MCP entry points from simulation, case generation and Flowgraph. Give the standalone build its own dependency manifest and packaging rules. Move solver integrations into optional, separately distributed components. Keep the existing KKSS build working during the split.
- Build the viewer in CI from a clean checkout without the Problemtypes submodule or Flowgraph package. Inspect the dependency graph, bundle inputs and unpacked VSIX for solver code, editor assets and stale build output. Fail packaging on unexpected inputs or missing third-party notices.
- Align the licence file, package metadata, Marketplace listing and documentation with each distribution after the review. Retain the current AGPL terms for the combined extension.

**Done when:** Install the standalone VSIX in a clean VS Code profile, open MDPA and VTK fixtures, inspect results, edit and export a mesh, then reopen it and verify IDs, fields and SubModelParts. Check that mesh MCP tools work and unavailable simulation commands are absent. In the full build, open a saved case, edit it in Flowgraph and run it through KKSS. Publish the reviewed source and notices for each artifact.

## Tier 2 — Extension workflows and maintainability

Admission criterion: useful extension-level capabilities that build on the integrated kernel and existing document/run infrastructure.

### 19. Plotting: unmet budgets and packaged acceptance — M–L

**State:** Blocked — browser/host · **Depends on:** item 2 · **MCP:** extend the existing plotting/run tools through the same host implementation; presentation-only changes remain exempt.

**What remains:**

- Measure and publish reproducible end-to-end memory, latency, responsiveness and cancellation budgets inside **desktop VS Code** and **Remote-SSH** for million-row tables and large mesh/history inputs — covering filesystem staging, worker/WASM lifetime, cache retention and webview delivery. Code-server figures for a million-row table, a million-node mesh and a 100-step history (memory, extension-host and webview stalls, cancellation) are in [Roadmap notes](./roadmap-notes.md) as a baseline; the extension host stalled for up to 556 ms there.

**Shipped baseline:** KKSS checks cancellation, 1M-row tables, a 1M-node grid and a 100-step history in Electron using `scripts/plotFixtures.mjs`. The [measurements](https://loumalouomega.github.io/KKSS/guide/development#electron-measurements) show slow repeat requests and long host gaps. Node-level budgets passed on 2026-10-16 (`npm run bench:plot`, 1M-row table). Delivered 2026-12-19: persistent caching for table and verified run-bound sources with a companion directory-stat shortcut (verified run-bound histories still verify receipt/source/companion revisions before and after hits); the explicit gap-aware `resample` recipe transform; the version-1 user-supplied `.kkss-legacy-evidence.json` contract resolved to verified/unverified/unresolved with export protection and no ownership inference from current bytes or paths; and native polyhedral faces for exterior-boundary extraction (former item 10). Retained fixed snapshots and no-silent-reread behaviour are pinned by `plotFollow.test.ts` and `check-fem-plots-vsix.mjs`; `scripts/screenshots/check-plot-matrix-vsix.mjs` passes in local code-server 4.151.0 covering the real **Add analysis ▸ resample** flow, saved recipes, CSV+`.kratosplot.json` export and the installed MCP legacy-evidence contract.

**Done when:** the budgets pass in a real desktop and a Remote-SSH session with fixtures, commands, thresholds and results published, the packaged checks pass without regressing existing plotting behaviour, and legacy-run import distinguishes verified ownership from unverified or unresolved data.

Items 120–135 come from the [FreeCAD review](./roadmap-notes.md#freecad-review-—-2026-12-23). Most are independent; the exceptions name their dependency. Suggested order: 129 first, because its default values can give wrong results today, then 124, 123, 120, 125 and 121, then the rest.

### 130. Shear and moment diagrams along members — M

**State:** Needs probe · **Depends on:** — · **MCP:** a member-force table and diagram through the existing plot tools.

**Why:** Frames are judged by axial force, shear and bending moment along each member, and there is no such view here. FreeCAD's shaft wizard draws these diagrams from beam theory (`PartDesign/WizardShaft/ShaftDiagram.py`), but not from a solved model.

**What remains:**

- **Probe so far.** KKSS’s five-member frame on Kratos 10.4.3 checks local `FORCE` component 2 and `MOMENT` component 3 for `CrLinearBeamElement3D2N`. Three interior samples give the expected shear and extrapolated joint moment after [MDPA export](./guide/beam-elements.md#preserving-beam-end-releases). Check the other beam formulations and result-file conventions.
- If it passes, order the elements of a member, draw N, V, M and T along it in the plot pane and as filled diagrams in the 3D view, and mark the extremes.
- State the sign convention next to every diagram.

**Done when:** a simply supported beam with a central load gives FL/4 and a cantilever gives FL at the support, both within 1%. A mesh whose results lack section forces says which outputs to request; forces are never recreated from displacements without saying so.

### 134. Cut results with a cylinder, sphere or box — M

**State:** Ready · **Depends on:** — · **MCP:** new shapes on the existing slice derivation, plus a view setting.

**Why:** The clip was always a plane. `src/parser/shapeCut.ts` and `deriveMesh.ts` (`slice` with `shape` and `mode: "surface" | "inside" | "outside"`) now support cylinder, sphere, and box cuts with exact linear field interpolation, miss-distance reporting, `fitCylinderFromPart`, and `unrollCylinderCut`.

**What remains:**

- Wire the cylinder/sphere/box picker (including picking a round face) and the unrolled angle-vs-length plot into the viewer UI.

**Done when:** a linear field on a cylindrical cut matches its exact values, and the cut area converges to 2πrL. A shape that misses the mesh returns an empty result with the distance to the nearest cell.

Items 136–145 come from the [SALOME review](./roadmap-notes.md#salome-review-—-2026-12-23). Suggested order: 140, 142, 139 and 138, which build on shipped operations; then the probes for 136 and 144, because each decides whether a larger piece of work follows.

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

### 141. Undo refinement where it is no longer needed — L

**State:** Needs probe · **Depends on:** item 140 for the criteria · **MCP:** a new operation beside `refine`.

**Why:** In a transient run the region of interest moves, and a mesh that is only ever refined keeps growing. MMG can coarsen, but it moves nodes and replaces elements, so fields have to be interpolated each time. HOMARD goes back over its own earlier splits, so a cell returns to exactly what it was. It never coarsens beyond the starting mesh.

**What remains:**

- **Probe:** record parent and child cells during a refine, then restore a marked region and check that the result is conforming and that unmarked cells are untouched.
- If it passes, keep that record in a sidecar and offer refine and coarsen as one step with two thresholds.

**Done when:** refining and then coarsening everything returns the original mesh, IDs included. A hot spot moving across a plate keeps the element count steady over ten steps. If the record is missing or no longer matches the mesh, the operation is refused with the reason.

### 144. Refine part of a hexahedral mesh — L

**State:** Needs probe · **Depends on:** item 140 for the criteria · **MCP:** widens the existing `refine` operation.

**Why:** Refining a selected region works on triangles and tetrahedra only. Hexahedral meshes are refused, and the advice is to turn them into tetrahedra first, which gives up the reason for using hexahedra. HOMARD splits the marked hexahedra into eight and joins them to their neighbours with pyramids and tetrahedra. For a neighbour with one split face it uses four tetrahedra and five pyramids.

**What remains:**

- **Probe:** refine one corner cell of a 4 × 4 × 4 block, build the transition cells, and check conformity, volume and quality. Then confirm which Kratos elements accept the pyramids.
- If it passes, support hexahedra and quadrilaterals, and replace transition cells with a full split when the next refinement reaches them.

**Done when:** the volume is unchanged, no hanging node remains, and quality does not fall over five refinements at the same corner. A case type without a pyramid element refuses the mesh and names the element it lacks.

Items 146–149 come from the second pass of the same review. Start by probing 146, because 147 uses the same way of finding the real surface.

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

### 149. Sew two open borders whose nodes do not match — M

**State:** Needs probe · **Depends on:** — · **MCP:** a new operation in `mesh_transform`.

**Why:** Two shells meshed separately often meet along an edge with different node spacing. Merging nodes joins only those that coincide, and hole filling would lay a sliver strip between them. SMESH *Sewing* joins the end nodes, then inserts each remaining node into the element across the border.

**What remains:**

- **Probe:** find pairs of open borders that lie within a tolerance, join them, and split the elements that receive a node. Compare the result with merging alone on a scanned shell and a CAD export.
- If it passes, preview the pairs before applying, and let the user drop a pair or choose which side stays fixed.
- Keep SubModelParts, conditions and fields on the split elements, as `refine` does.

**Done when:** two flat strips with four and six edges along their common border join with eight shared edges, no open edge between them and the same total area. Borders farther apart than the tolerance are listed and left alone. Volume meshes are refused, with a pointer to mesh tying.

Items 150–153 are this project's own ideas, from [reading the shipped tools together](./roadmap-notes.md#own-ideas-—-2026-12-23). Item 152 mostly connects parts that exist. Item 153 starts with a probe.

### 152. Load sliders — S–M

**State:** Needs probe · **Depends on:** — · **MCP:** not needed; `mesh_combine` already evaluates any set of factors.

**What remains:**

- Measure the frame rate on the reference machine. Recombining two cases of 104,000 nodes takes about 40 ms; with software rendering a whole frame took 200–350 ms, so drawing is what to look at if it is too slow on a GPU.

**Done when:** two cases of 100,000 nodes update at ten frames a second or better on the reference machine.

### 153. Lines along the principal stress — M

**State:** Needs probe · **Depends on:** — · **MCP:** a new source for the streamline kind of `mesh_derive`.

**Why:** Principal directions are drawn as separate short marks. Joined into lines, they show how tension and compression run around a hole or into a support.

**What remains:**

- **Probe:** follow the largest principal direction with the existing line tracer. A principal direction has no front or back, and it is undefined where two principal values are equal. Test whether lines stay smooth across elements with a consistent choice of sign, and how often they must stop.
- If it passes, colour tension and compression differently, and end a line with the reason shown, as streamlines do.
- Explain in the panel that the lines show direction only. Their spacing does not measure how much force passes.

**Done when:** a strip under plain tension gives straight parallel lines along the load. In a plate with a hole, lines bend around the hole and mirror each other across the centre line within one element size. A block under equal pressure from all sides gives no lines, with the reason stated.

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

- **1** — Cross-repo open → inspect → clip → edit → export workflow comparison across both extensions in dark/light/high-contrast themes at narrow viewports (probe chart + Selection panel open together without overlapping Selection's Box control, resize preserving draft input and focus).

### Blocked — browser/host

- **2** — Desktop VS Code and Remote-SSH latency and peak-memory budgets for large meshes and block-wise streaming previews, end-to-end host + staging + webview memory measurements.
- **19** — Desktop VS Code, Remote-SSH and webview end-to-end latency, memory, responsiveness and cancellation budgets for 1M-row tables and large mesh/history plots.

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
