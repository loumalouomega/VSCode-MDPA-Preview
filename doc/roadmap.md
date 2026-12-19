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

**Still unrouted by decision:** `agglomerate`, `retagRegions`, `fitPrimitives`, `refinePatches` without a `segment:patch` field, the remaining `fitCad` options (`freeformGeneral`, `snapJunctions`, `extendSurfaces`, `sewTolerance`), eleven structural CAE readers (former item 15), `subdivide` and other polyhedral-output operations (former item 10; their adoption was not part of that work), and the read-only result readers whose steps cannot be enumerated without a full read.

**KKSS embedding follow-up:** KKSS copies this extension's `dist/meshio` tree beside its application and MCP bundles. Mesh owns the staged-runtime contract and artifact checks for MCP, meshio++ loaders/WASM variants, and the MMG worker/WASM pair; KKSS copies the artifacts into its layout and repeats its shared CAD/mesh and MMG operations after a lockfile change. Keep runtime separation an explicit response to a demonstrated conflict. The MCP half is `npm run check:staged`; the provider/Electron half is in item 2.

**Acceptance:** the pinned version equals the latest published release (or a documented reason for staying behind is recorded here), the full test suite passes against it, every reader/writer key the live artifact reports is either routed or listed as deliberately absent, and no roadmap item cites a superseded version as its baseline.

## Active work at a glance

| Item | Title | State |
|---|---|---|
| 0 | Track upstream meshio++ releases | Standing |
| 1 | Improve the UI and unify it with CAD-Preview | Ready (cross-repo parts blocked) |
| 2 | Run expensive meshio++ work in cancellable workers | Ready; host acceptance blocked |
| 74 | One design layer shared with CAD-Preview and KKSS | Blocked — CAD-Preview/KKSS |
| 11 | Optional Python companion for datasets and surrogate results | Blocked — external companion build |
| 19 | Plotting: unmet budgets and packaged acceptance | Blocked — browser/host |
| 32 | MPI/Trilinos and CoSimIO generator variants | Blocked — Kratos run |
| 63 | Quality metrics a solver cares about | Blocked — CAD-Preview/KKSS |
| 77 | Optimization and ROM options left out “until asked” | Blocked upstream (thermal primal) |

Retired items whose remaining acceptance checks are still open are listed once in the [Verification queue](#verification-queue), grouped by blocker; items with an active section above carry their acceptance runs in the section.

## Tier 1 — Full integration and a unified user experience

Admission criterion: work that enables multiple subsequent features or improves the everyday workflow across the extension.

### 1. Improve the UI and unify it with CAD-Preview — L

**State:** Ready · **Depends on:** CAD-Preview and KKSS for the cross-repo parts · **MCP:** UI-only exemption; any new underlying operation discovered during this work still needs parity.

**What remains:** audit both extensions against the [shared UI design system](./ui-design-system.md) (after updating its stale “pending” descriptions against what actually ships) and converge on a common interaction vocabulary and component set — File/View/Advanced menus, toolbar hierarchy, navigation controls, orientation cube, layer-tree actions, selection feedback, form layouts, icons, spacing, typography, progress/cancel states, and empty/error states. Reduce the density of mesh-operation forms with searchable actions, clear categories, progressive disclosure of advanced settings, and consistent inline validation; establish predictable panel docking and overflow at narrow widths, with keyboard navigation, visible focus, accessible names, high-contrast themes, and reduced-motion behaviour. The panel-docking increment itself delivered 2026-10-20 (`panelLayout.ts`, Chromium regression `check-panel-dock.mjs`); the KKSS-side embedded interaction regression (a probe chart overlapping Selection's Box control in KKSS 4.6.0's Electron acceptance run) is KKSS's to retain, while mesh owns the layout fix and extension coverage. The linked contour/curve review layout, physical-time sample interaction and compact narrow placement delivered 2026-12-18 (`plotLinkedReview.test.ts`, Chromium `check-linked-review.mjs`; full VS Code/KKSS host acceptance still belongs to the cross-repo workflow comparison).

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


### 11. Optional Python companion for datasets and surrogate results — L

**State:** Blocked — external companion build · **MCP:** mirror every enabled dataset/export/inference capability through the same optional backend; `mesh_capabilities` names the backend that provides each one.

**What remains:** the first operation increment waits on a companion build that actually carries PMSH/Zarr/USD (measured 2026-12-14: system Python has meshioplusplus 10.21.1 and a venv has classic meshio 5.3.5, neither with a companion-only writer — `has_zarr() == false`, no pmsh/usd writer). When such a build exists: export existing runs and load predicted fields with model metadata and comparison metrics, streamed for large datasets; training orchestration is a later scope decision. Do not assume the problemtype Pyodide runtime can host native Python, Torch, or CUDA dependencies.

**Evidence:** discovery delivered 2026-12-14 (`problemtype/companionProbe.ts`, `kratos.pythonCompanionPath`; `mesh_capabilities.pythonCompanion` reports versions, inventories and `onlyCompanionWriters`, and names absence rather than advertising availability). Edge-cut-quality partitioning no longer needs a companion (KaHIP is in the full WASM artifact).

**Done when:** a capability the WASM package lacks is discoverable with its version, missing dependencies are reported by name, large datasets stream, and predicted fields are labelled separately from solver output.





### 19. Plotting: unmet budgets and packaged acceptance — M–L

**State:** Blocked — browser/host · **Depends on:** item 2 · **MCP:** extend the existing plotting/run tools through the same host implementation; presentation-only changes remain exempt.

**What remains:** the Node-level budgets met on 2026-10-16 (`npm run bench:plot`, 1M-row table) are not yet measured inside VS Code, Remote-SSH or the webview — reproducible end-to-end memory, latency, responsiveness and cancellation measurements for million-row tables and large mesh/history inputs, including filesystem staging, worker/WASM lifetime, cache retention and webview delivery (the packaged code-server runs prove behaviour, not extension-host or remote-filesystem budgets; no real desktop VS Code, Remote-SSH or KKSS session was available); caching for run-bound and table sources (deliberately uncached today), a cheaper validity check than the stat shortcut for companions, resampling, and large-data measurements (retained fixed snapshots used by profile following must never silently change or reread disk); a user-supplied legacy-evidence import format for importing legacy runs (never infer past ownership by hashing current bytes or matching paths, frame indices or entity IDs); and native polyhedral faces for exterior-boundary extraction (former item 10).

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


### 77. Optimization and ROM options left out “until asked” — M

**State:** Blocked upstream (thermal primal) · **Depends on:** former item 18's solver verification (passed 2026-12-19) · **MCP:** `case_generate`/`case_optimization`/`case_rom` take the options through the state.

**What remains:** a thermal primal for the optimization problemtype is blocked upstream — the probe recorded under item 33 (2026-12-14) found the pinned OptimizationApplication's analysis-based responses are structural-only (`strain_energy`, `stress`, `partition_interface_stress`), so there is no thermal objective response to optimize against; revisit when upstream adds a thermal response type. Coupled-solver ANN modes remain from slice 3's list. Delivered in this item: the shape control's `mesh_moving_analysis` (slice 1, 2026-12-14) and the ANN/RBF-enhanced ROM decoders with dependency probing (slice 3, 2026-12-14); their solver acceptance passed 2026-12-19 through `scripts/verify-optimization-rom/run.mjs` — against Kratos 10.4.4, a shape optimization with mesh motion lowered mass 3925 → 3576.084475 kg over 2 iterations with no inverted design frames (worst shape ratio 0.8887), the same step with design-surface-only motion inverted 6 elements in frame 2, and requests for missing MeshMovingApplication and TensorFlow were refused by name; against a current Kratos master build with RBF support, the RBF-enhanced Galerkin ROM trained 6 samples (14 runs, 6 ROM dofs, `projectionStrategy: "galerkin_rbf"`, singular values written, `RBF-PROM` training logged, 6 ROM output folders). The older ShapeOptimizationApplication stays out permanently — Kratos' own optimization application supersedes it (see Non-goals).

**Done when:** a shape optimization case with mesh motion enabled reports no inverted element through the former item 46 mesh-quality series where the run without it does, each added option is refused by name when its application is missing, and a thermal primal either generates against a real upstream thermal response or stays recorded as blocked.

## Tier 4 — Long-term platform bets

Admission: an L-sized, multi-phase change to how the extension is built rather than what it does. No active items: the Rust/WASM core (former item 87) delivered Phases 1–4 and closed with its probed-and-skipped set recorded in [Roadmap notes](./roadmap-notes.md), and its packaged VS Code webview check passed (`scripts/vscode-host/webview-wasm.mjs`).

## Verification queue

Acceptance checks for items whose code has shipped but whose final verification needs a solver run, a real browser/host session, or another repository. An item leaves this queue (and its number stays retired) when its check passes or is recorded as failed with a follow-up item opened under a new number. Items with active sections above carry their runs in their sections and are not repeated here.

### Blocked — CAD-Preview/KKSS

- **1** — KKSS's embedded interaction regression: a probe chart and the Selection panel open together at default and narrow viewport sizes in KKSS's Electron shell, with resizing preserving draft input and focus (mesh owns the layout fix; item 1 above).
- **63** — The shared metric definitions and the same-worst-scaled-Jacobian check in CAD-Preview (item 63 above).
- **74** — The failing drift check inside CAD-Preview's and KKSS's builds, and CAD-Preview's `Cut Plane` → `Clip` rename (item 74 above).
- **11** — A companion Python build carrying PMSH/Zarr/USD to start the first operation increment (item 11 above).
- **32** — A CoSimIO fixture with a non-Kratos participant (item 32 above).

## Non-goals / known constraints

Standing exclusions. Each says what would change our mind; where a narrower version is now worth doing, it names the item that recovers it. Resolved exclusions and superseded decisions are archived in [Roadmap notes](./roadmap-notes.md) rather than repeated here.

- **Output times as a list of ranges.** Closed 2026-11-23 (former item 79) after probing the pinned Kratos sources: `OutputController` supports only `step`/`time` with one interval, and several output processes write the union of their frames, so exact ranges would need a new output process in Kratos, not a case option. *Would change our mind:* an upstream output process that accepts a list of times or ranges.
- **Run progress or convergence inferred from solver stdout.** Progress comes from `vtk_output/` and convergence from solver-published records (`kkss-convergence-v2.jsonl`), never from log lines; a parsed line that changes between Kratos versions would turn into a wrong verdict silently. *Would change our mind:* nothing for verdicts. Narrower versions that respect the rule: monitors refreshed from written frames (former item 26), former item 17 (solver-written monitors) and former item 70 (terminal runs tracked through the records their driver writes).
- **Adopting meshio++'s returned mesh for operations whose round trip is lossy.** Measured against `@meshioplusplus/wasm 20.1.0` on 2026-12-01 and recorded in `meshCapabilities.ts` (`fidelity.operationFidelity`, the source of truth): `adaptVolume`, `optimizeVolume`, `remesh` and `remeshVolume` drop cell carriers or regions and stay in `ADOPTING_OPS` (`adoptMeshioMesh`), while map-preserving ops (`repair`, `flipNormals`, `removeIslands`, `deviationRegions`, `tessellate`, `decimate`) and the native/oracle ops (`smooth`, `reorder`, `refine`, `mergeNodes`, `linearize`/`simplexify`) are unaffected. Tier 0 re-measures this table at each bump.
- **`runPipeline` for history-carrying batches.** Evaluated 2026-12-14 and not adopted: it is single-shot file-to-file with no intermediate meshes or cancel handle, so it cannot checkpoint between ops for undo and partial completion (see [Roadmap notes](./roadmap-notes.md)). It remains appropriate for history-free conversion chains, which `mesh_convert` already covers.
- **Python-only meshio++ capabilities advertised as bundled.** Point budgets, proximity graphs, PMSH/Zarr/CAE/USD time-series exports and PhysicsNeMo inference are not in the WASM build; they are reachable only through item 11's optional companion, and `mesh_capabilities` names the backend that provides each one. *Would change our mind:* a WASM binding for one of them.
- **Readers gated on vendor libraries the WASM build cannot link** (`vtx` needs ADIOS2, `szplt` needs TecIO). *Would change our mind:* a dependency-free or freely redistributable path.
- **Routing `medit_sol` as a mesh.** A SolAtVertices file carries values with no geometry, so it would open as nothing; the companion rule delivered under former item 75 (a `.sol`/`.solb` read as fields of its sibling `.mesh`, vertex counts matching exactly) is the supported path, and a `.sol` with no mesh beside it stays unopenable.
- **`agglomerate`, `subdivide` and other polyhedral-output operations** stay unoffered: former roadmap item 10's native polyhedral path deliberately did not adopt them, and they remain a standing decision; **`retagRegions`** stays unrouted because SubModelParts keep no native region tags; **`fitPrimitives`** is exposed as the `mesh_fit_primitives` report only, not an editing operation.
- **Solvers and coupling outside Kratos's own applications.** CoSimIO and non-Kratos participants, embedded FSI, and the IBQN/randomized-SVD accelerators stay out until a fixture proves them (former item 16 and item 32); the older ShapeOptimizationApplication stays out because Kratos' own optimization application supersedes it (item 77). Structural contact, thermo-mechanical coupling, DEM and MPM are Kratos' own applications and were never excluded, only absent: contact (former item 55), thermo-mechanical (former item 68) and DEM/MPM (former item 69) are verified and ship.
- **A dedicated Bolt pretension condition** is deferred (former item 98, probe recorded 2026-12-14): the paired-opposite-Point-loads route is authorable today, and a dedicated condition would have to synthesize load assignments, which generation cannot do from one card. *Would change our mind:* a generation path that can synthesize assignments from one card.
- **Translating machine-facing contracts.** MCP tool, parameter and result names, recipes, sidecars, `.mdpa` keywords and exported numbers stay English and `.`-decimal in every locale (former item 15).
- **MCP tools for embedded editors and launchers.** The Flowgraph node editor, the Kratos sidebar, What's New and the command line are ways of reaching capabilities MCP already exposes by path, so they have no headless mirror. Rendering a picture of a view (`view_render`, former item 64) is not such a mirror: no other tool can produce an image, and it drives no editor.
