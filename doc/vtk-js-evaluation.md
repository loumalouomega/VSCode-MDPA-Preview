# vtk.js capability evaluations (roadmap item 22, closed 2026-10-22)

Roadmap item 22 ("Unused vtk.js capabilities") is delivered and removed from the roadmap. Increments A (impostors) and B (hardware selection) are recorded in `AGENTS.md`; this page holds the measured verdicts for what was evaluated rather than built (increment G) and the delivery notes and negatives of increments C–F, one section each below.

Measured verdicts for the vtk.js 37.4.3 modules that were evaluated rather than built, in the manner of the [VTK-wasm spike](./vtk-wasm-spike.md). Environment: headless Chromium with SwiftShader (`/opt/pw-browsers`), the same setup as the screenshot harness; nothing here was run on a real GPU or inside a VS Code webview, so each verdict says what it rests on.

## WebGPU (`Rendering/WebGPU`)

- **Availability.** `navigator.gpu` exists only in a secure context (an `about:blank` or `file://` page has none; an `http://localhost` page does). With no flag, `requestAdapter()` returned `null`; with `--enable-unsafe-webgpu --enable-features=Vulkan` it returned a SwiftShader adapter. A VS Code webview is a secure context, so availability there depends on the shipped Electron enabling WebGPU on the user's GPU and platform — not measured here.
- **Parity.** The package has WebGPU counterparts for the mappers this extension draws (`PolyDataMapper`, `Glyph3DMapper`, `SphereMapper`, `StickMapper`, hardware selection, volume), **but none of the WebGPU poly-data mappers references a clipping plane** (`grep -c "clippingPlane|ClippingPlane"` over `PolyDataMapper.js` and `SphereMapper.js` returns 0). The Clip dock, the per-pane clip planes and the Clip export all rest on `addClippingPlane`, so a WebGPU backend would lose a core feature, and each pane's mapper-level plane has no WebGPU equivalent.
- **Verdict: not adopted.** Revisit only if upstream adds mapper clipping planes; the renderer boundary already isolates the choice (`BackendCaps`), so a third backend would be additive.

## WebXR (`Rendering/WebXR/RenderWindowHelper`)

- `navigator.xr` exists in headless Chromium but `isSessionSupported("immersive-vr")` is `false`. A VS Code webview is a sandboxed iframe whose permissions policy does not grant `xr-spatial-tracking`, so the immersive session cannot start there either way.
- **Verdict: dropped.** No viewer use case justifies fighting that policy.

## SurfaceLIC (`Rendering/Core/SurfaceLICMapper`, `Rendering/Core/SurfaceLICInterface`)

- The prerequisites hold in this environment: WebGL2 reports `EXT_color_buffer_float` and `OES_texture_float_linear`.
- It was **not integrated or compared pixel for pixel** against `streamlines.ts`. The module is a surface-only texture technique: it paints a dense per-pixel flow texture, whereas the existing streamlines are exportable line geometry that also works in a volume and writes `STREAM_*` fields, so LIC would be a display complement and never a replacement.
- **Verdict: deferred, not rejected.** Adopt only if a request for a dense surface vector-field view appears; nothing is blocked by leaving it. **Un-defer measurement (roadmap item 71g):** a 1 M-triangle surface at interactive rates on integrated graphics — LIC's per-pixel advection cost is what decides it, and until that number exists on modest hardware the deferral stands.

## ImageCPRMapper

- A curved reformat needs a centerline and an image volume. The extension has no workflow that produces either for a beam or pipe (beams are line cells with a section, not volumes).
- **Verdict: dropped** until such a use case exists.

## PolyDataSerializer

- **Does not exist in the 37.4.3 package** (no `IO/Geometry/PolyDataSerializer`, no serializer module under `IO/`). Nothing to evaluate.
- **Verdict: dropped.** Scene export stays with the existing writers and the problem archive.

# Increment E: display-only geometry filters

Delivered: the Lighting panel's **Smooth shading** (vtk.js `PolyDataNormals`, `PropStyle.smoothShading`, `BackendCaps.displayFilters`) and **scalar relief** (a nodal scalar can be picked in the Deformed mode's "Deform by" selector and lifts the mesh along +Z; this is the `WarpScalar` idea, done in `computeWarpedGeometry` because the warp is two lines and the result must flow into every overlay like the vector warp does). Checked by `scripts/screenshots/check-display-filters.mjs`.

- **PolyDataNormals** has no feature angle and no splitting, so the Lighting panel's Smooth shading uses it only at 180° ("average everything", right for scans and spheres). Below that, `src/parser/render/featureNormals.ts` splits points along edges sharper than the **Feature angle** (default 30°) and gives each copy its own angle-weighted normal; the copies are appended after the original points and the cells keep their order, so picking and per-cell colouring are unaffected (display only, vtk.js only).
- **WindowedSincPolyDataFilter** was not adopted: it moves points, so it would change what the viewer shows relative to the mesh being edited, which this item's rule forbids ("a display representation never replaces exported or edited geometry"). Smoothing the mesh itself is the `smooth` operation.
- **TubeFilter vs `streamlineTubes.ts`** (1,000 polylines of 100 points, 8 sides, Node): vtk.js 242 ms, ours 83 ms, both 800,000 points; ours also carries speed as point scalars and emits quads, so it is not replaced.
- **ClipClosedSurface** clips a *closed* surface and runs on the CPU like `computePlaneCut`, so it is not a GPU cap; the displayed layers are open boundary skins per block, so it has no closed surface to work on. The CPU section cap stays.
- **Calculator / ThresholdPoints**: not benchmarked and not adopted. The native `fieldCalc` and `thresholdCells` are shared with recipes and MCP, so a second evaluator would only add a way for the two to disagree.

# Increment F: lighting, appearance, colour, labels

Delivered, each with a Chromium check under `scripts/screenshots/`:

- **Colormap library** (`check-colormaps.mjs`): 27 curated ParaView presets (diverging, sequential, rainbow), resampled to 17 stops by `scripts/gen-colormap-presets.mjs` into `src/parser/colormapPresets.ts`, appended to the original 12 and offered through a searchable, category-grouped picker with a colour-blind-safe filter (`src/parser/colormapSearch.ts`). The colour-blind flag is hand-set from ColorBrewer's published ratings, not read from vtk.js. Legends, the scalar bar and the screenshot burn-in read the same `ColorStop[]`, so a preset reaches all of them.
- **Light modes** (`check-light-modes.mjs`): headlight (default), a scene light fixed in model space and a point light, with azimuth/elevation sliders in the Lighting panel (`src/parser/render/lightMode.ts`, `RView.setLight`, `caps.lightModes`). Returning to the headlight restores the original image exactly. Supported on both vtk.js and VTK-wasm (`scripts/vtk-wasm/check-capabilities.mjs`).
- **GPU-assisted node labels** (`check-gpu-labels.mjs`): the 1,000-node cap and the single-pane restriction are gone on vtk.js. Every node is projected per pane in typed arrays (`labelLayout.ts`, no per-point allocation), hidden nodes are culled against the depth buffer, a grid declutters the rest (at most 3,000 labels) and a pooled set of DOM labels is positioned; the work reruns only when a camera or rendered frame changed. On the 13,368-node `double_arch.mdpa`, 11,306 interior nodes are culled and 176 labels are drawn in one pane, 244 across four. The depth buffer comes from `PixelSpaceCallbackMapper` on a one-point probe actor: it is used only for the depth texels it hands back after the opaque pass (its own per-point callback allocates an array per point, so it is not used for projection). The cost is one full-framebuffer `readPixels` per render while Node IDs are on, which is why the probe is removed when they are turned off. Depth is 16-bit encoded, so culling is approximate (tolerance 2e-3 NDC). VTK-wasm also implements `gpuLabels` (`viewTile` + `compositeMatrix`, decluttered across split viewports without synchronous depth readback).

Evaluated and not adopted:

- **Skybox / Texture / PBR** (decided from the vtk.js source, not a measured spike): PBR interpolation needs an environment texture, i.e. a shipped HDR/cube image (bundle size and an `img-src` policy change), and the capture path assumes a flat or transparent background that the screenshot, recorder and theme picker all rely on. A reflective environment also hurts an engineering view, where the point is to read geometry, not to look photographic. The flat scene-theme background stays.

# Increment C: interactive widgets

Delivered (`scripts/screenshots/check-widgets.mjs`):

- **Clip plane handle** — vtk.js `ImplicitPlaneWidget` (`webview/render/vtkjs/widgets.ts`) and VTK-wasm's 3D handle (`webview/render/vtkwasm/widgets.ts` + `src/parser/render/planeWidgetDrag.ts`) behind `BackendCaps.widgets` / `RView.createPlaneWidget`. The handle is a view of `PaneClipState`: `src/parser/render/widgetMath.ts` maps a dragged plane back to the clip state (`clipFromPlane`: an X/Y/Z preset when it lands within 2° of an axis, Free otherwise, `t` clamped so a handle dragged outside the model parks on its face) and the clip state to the plane (`planeFromClip`, which `updateClipPlane` now uses too, so there is one source of truth). Slider, numeric normal and cap follow a drag through the same writers the slider uses. Measured: dragging the plane surface in the isometric view moved the slider from 30 % to 7 % on vtk.js and from 50 % to 0 % on VTK-wasm, and moving the slider moves the handle.
- **Known limit, from vtk.js:** the widget drags the plane along its normal by projecting the pointer ray onto that line, and `projectDisplayToLine` returns nothing when the view direction is (almost) parallel to the line. Looking straight down the clip normal — the default view for a Z clip of a flat model — the handle cannot move along it; the slider still works. The check therefore switches to the isometric view first.
- **Measure angle** — Measure gains an Angle mode (three node picks, angle at the middle one, plus the a–b–c path length), computed by `angleAt` / `polylineLength` in `widgetMath.ts` (Node-tested) and drawn with the existing measure overlay layers.
- **Probe polyline** — after the first two picks open the Probe line panel, further node picks extend the polyline (`probePoints`/`probePointIds`, redrawn by `drawProbeLayers`); the host already samples a polyline by arclength, so no message changed.

Evaluated and not adopted:

- **LineWidget / AngleWidget / PolyLineWidget / LabelWidget** (decided from the source): they place their handles through a manipulator (a camera-facing plane, or `PickerManipulator`, which returns a surface point), not onto mesh nodes. Measure and the probe report node ids and use node coordinates, and the Inspect pick already resolves them; handles at arbitrary surface points would lose that. The native angle and polyline above keep the node snapping.
- **InteractiveOrientationWidget** as an alternative to the orientation cube: the cube already snaps to the six standard views, labels its faces and follows the focused pane, so replacing it would only lose behaviour.

# Increment D: image-data and volume rendering

Delivered (`scripts/screenshots/check-volume.mjs`, scene `HARNESS_SCENE=lattice`): Advanced ▸ **Volume view…** (`kratos.mdpa.volume`) for a model that is a dense regular lattice.

- **Detection** (`src/parser/render/imageLattice.ts`, Node-tested): `detectLattice(model)` works from the coordinates, so it does not matter whether the source numbered nodes x-fastest (a `.vti`) or in any other order (a sampled grid written through another writer). It requires every block to be 8-node hexahedra/voxels, the distinct coordinates per axis to be evenly spaced (1e-3 of the step), the cell count to be exactly `(nx-1)(ny-1)(nz-1)`, no node off or duplicated on the lattice, at least two nodes per axis and at least one nodal scalar. Anything else (a tetrahedral mesh, a moved node, a missing cell, a flat 2D lattice) gets no Volume panel content and says why.
- **Rendering** (`webview/render/vtkjs/volume.ts`, `webview/render/vtkwasm/volume.ts`, `BackendCaps.volume`, `RView.createVolume`): `VolumeMapper` / `vtkGPUVolumeRayCastMapper` with the colormap's transfer function and a `PiecewiseFunction` opacity curve; three orthogonal `ImageSlice`s; up to four iso surfaces (`ImageMarchingCubes` / `vtkFlyingEdges3D`) coloured from the same transfer function; an outline frame. The opacity curve is plain data (`opacityTransfer.ts`, Node-tested: clamping, sorted points, pinned ends, presets) edited on a canvas in `webview/volumePanel.ts` (click adds a point, drag moves it, double-click removes an interior point). Verified on both vtk.js (`check-volume.mjs`) and VTK-wasm (`scripts/vtk-wasm/check-capabilities.mjs`).
- **Display only:** the surface layers are suppressed through a dedicated `Layer.volumeSuppressed` flag (never `visible`), so **Surface** restores the original image exactly (checked by image hash), and any model rebuild or layout change turns the view off because it belongs to one pane's renderer. Edits, exports and picks act on the mesh, not on the volume.
- **Measured (SwiftShader, no GPU):** a 64³ lattice (274 625 nodes) switches Surface → Volume in 0.35 s, → Slices in 0.04 s and → Iso in 0.08 s as seen from the click to the second animation frame; the 128³ harness did not finish loading its 2.1 million-node model within 120 s, which is the harness' model transfer and not the volume, so 128³ and the 256³ in the roadmap's budget were **not** measured.
- **`media/webview.js`** grew from 3 749 161 to 4 062 161 bytes (+313 KB: the volume, image-slice and marching-cubes modules and their OpenGL registrations).

Evaluated and not adopted:

- **`ImageStreamline` vs `streamlines.ts`**: measured on a rotational field on a 33³ lattice, 200 seeds, one revolution — vtk.js, fixed step 0.1: 119 ms, worst closure error 1.2e-2; step 0.02: 298 ms, 1.2e-3. The filter is a fixed-time-step second-order scheme in velocity units, with no arc-length step control, no stagnation or domain-exit reasons, no per-seed rejection and Float32 output, and it only reads image data. `streamlines.ts` integrates RK4 in arc length over unstructured simplices, reports why every line ended, and is the core MCP `mesh_derive` and the export share; a second, less capable tracer for lattices would only add a way for the two to disagree. Kept ours.
- **`ImageCroppingWidget` / `InteractorStyleImage` / `ResliceCursorWidget`**: the slice sliders cover the use case; a cropping box would need its own state, persistence and the widget-vs-trackball arbitration noted under increment C, for no new capability.

# Closing run (2026-10-22)

All eight item-22 Chromium checks pass on the final bundle (`check-impostors` spheres and beams, `check-hardware-selection`, `check-display-filters`, `check-colormaps`, `check-light-modes`, `check-gpu-labels`, `check-widgets`, `check-volume`); two of them (`check-light-modes`, `check-display-filters`) failed once while another Chromium capture was loading the machine and passed on every re-run, so their "restores the image exactly" comparisons are sensitive to CPU load under SwiftShader.

Render parity (`scripts/render-parity`, vtk.js, final against the post-impostor capture): 18 of 34 scenes pixel-identical and 16 over the per-pixel budget, all explained by intended changes and none by a change to the drawn mesh. The Clip scenes (`a10`, `a11`, `a12`, `a21`) now show the clip-plane handle; the field and mesh-size scenes (`a32`, `b01`–`b07`, `c01`, `c02`) differ only in the panel, which is taller because the colormap control gained a search box and a colour-blind filter (checked on `b01`: the difference image is the panel and the toolbar icons, not the model); `f01-node-ids` now draws depth-culled labels on every node instead of the first 1 000; `a30-normals` differs by 15 pixels at 3 levels. `b02`/`c02` are the known noise scenes. The baselines were not regenerated.
