# Navigation & Orientation

Every preview carries always-on navigation aids, plus screenshot export and find-by-ID.

![The orientation cube with X/Y/Z axis arrows in the top-left corner, and the on-screen navigation dock along the bottom](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/navigation.png)

## Orientation cube & axis arrows

The cube at the top left follows the focused pane. Click a face, beveled edge or corner to snap to one of 26 views. The triangles turn the view by 45° and the curved arrows roll it by 90°. The small cube selects the isometric view. The circle switches to the opposite side. Click a colored axis tip to look along X (red), Y (green) or Z (blue).

## Navigation controls

A floating **dock** appears at the bottom-centre of the viewport once a model loads — one row of the everyday controls, which wraps to two rows in a narrow window:

- **Reset view** — back to the default front view (looking down −Z, +Y up), framed to the model.
- **Fit** — frame all visible geometry, keeping the current orientation (same as the toolbar's **Reset** button).
- **Zoom out / Zoom in** — dolly the camera (×0.8 / ×1.25); press-and-hold for continuous zoom.
- **Shaded | Wire**, the **Clip** group and the **Persp / Ortho** button — see [Extras](#extras).
- **⋯** opens a popover above the dock (click outside or press `Esc` to close it; clicking inside leaves it open):
  - **Rotate** — a step picker (15° / 45° / 90°) and four arrows that orbit the camera (azimuth / elevation); press-and-hold for continuous rotation.
  - **Pan** — four arrows that translate the camera plane (step proportional to the current zoom level).
  - **Clip** — **Flip**, and the X / Y / Z normal inputs when the **Free** axis is selected.
  - **Appearance** — the scene-theme picker (VS Code) and the global model-opacity slider.
  - **View** — **Center on model** (re-center the focal point on the visible bounds without changing the orbit angle or zoom) and the **Edges** toggle.
- The chevron at the end collapses the whole dock to a single small button.

Every control is reachable from the keyboard, and all of them are webview-local — no round-trip to the extension host. Each can also be typed into the bottom [command line](./command-line) (`view top`, `layout 1x2`, `clip on axis=x pos=0.5`, `ortho on`).

## Background grid

![The background grid: a labeled bounding-box with X/Y/Z axes and tick marks around the mesh](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/grid.png)

The **Grid** item in the **View ▾** menu toggles a bounding-box grid with labeled X / Y / Z axes and tick marks around the mesh — handy for reading off coordinates and scale. Axis and tick label colors adapt to the active theme.

## Screenshot export

The **Screenshot…** item in the **View ▾** menu opens a preview utility for field postprocessing. Choose layout or focused-pane capture, output dimensions, background, legends and captions, then save the reviewed PNG. See [Screenshot export](./screenshot-export).

::: tip
SVG export is not possible — the viewport is a rasterized WebGL canvas.
:::

## Find entity by ID

![Find: the searched entity highlighted in yellow while the rest of the mesh drops to wireframe](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/find-entity.png)

The **Find** toolbar button (or the **Find Entity by ID** command) opens a search bar: choose **Node**, **Element**, **Condition**, or **Geometry**, type an ID, and press **Go**. The matched entity is highlighted in **yellow** and the camera zooms to it, while every other layer drops to **wireframe** for contrast. Closing the bar restores the previous display state.

## Inspect

The **Inspect** toolbar button turns clicks on the mesh into a probe — no id needed up front, unlike Find. Click any node, element, or condition and a floating panel shows its id, block, SubModelPart membership, and every field value defined at it (both the clicked entity and its nearest node, when both resolve). The picked entity is highlighted and a **Frame** button zooms to it. With **View ▸ Constraint links** on, clicking a drawn slave→master link instead inspects that constraint whole — its segments and every node it names are highlighted and the panel lists its master/slave rows; clicks anywhere else still pick entities as usual.

Inside the panel, a **Measure** toggle switches to a two-click distance tool: click a first node, then a second, and the panel reports the distance and Δx/Δy/Δz between them with a line drawn in the 3D view. While measuring, **Angle** switches to three clicks: the panel reports the angle at the second node and the length of the path through all three. **Probe line** takes two clicks to open its profile; further clicks extend the probe into a polyline. On a timeline, **Follow this node** keeps the picked node at the same screen point while stepping, playing and recording — the camera translates with its (deformed) position; any camera move, layout change or Escape stops it, stated in the status bar while active.

## Roller supports

![Support markers and inclined bars](../../images/roller-support.png)

For a linear static Structural Mechanics case, assign **Roller support (XY)** to a node group. Pick **Normal to slope** and enter the slope angle counterclockwise from +X. At 30°, a node can slide along the slope and must satisfy `uy = tan(30°) ux`. For a cylindrical support, enter the XY centre of the Z axis. **Radial** prevents changes in radius. **Tangential** lets a ring expand while preventing circumferential motion.

Turn on **Show conditions on model** to see a short line through each sampled support in the blocked direction. The condition leaves Z free. Restrain remaining rigid motion separately. Keep the selected nodes clear of other displacement constraints and links, and exclude nodes on the cylinder axis for cylindrical directions. Use Cartesian elements with the generated Python process. The direction is fixed in the initial geometry.

## Multi-point constraints

![Multi-point constraint editor](../../images/manual-mpc.png)

In Mesh mode, choose **View → Multi-point constraints…** or open the editor from **Structural Mechanics → Conditions**. Select nodes first to use the first node as the slave and the others as equally weighted masters. You can also enter IDs directly. Set the slave variable, add one row per master degree of freedom and enter signed weights and an optional constant. A blank master variable inherits the slave variable.

For example, set node 3's X displacement to half of node 1's Y displacement minus twice its X displacement plus 3. Check the equation preview, optionally select an existing SubModelPart and choose **Create constraint**. Inspect the links in the viewport or expand **Existing constraints** to find and delete a row by ID. Save the MDPA to persist the equations independently of the case JSON.

Use degrees of freedom available in your solver. For mixed variables, run the generated Structural Mechanics case with its accompanying Python process. The [Kratos MDPA reader](https://github.com/KratosMultiphysics/Kratos/blob/master/kratos/sources/model_part_io.cpp#L2421) in 10.4.3 can assign the wrong master components when reading the MDPA alone.

Use `mpc` to open the editor. To create the example in a part called Plate, run

```text
createConstraint slave=3 masters=1,1 weights=0.5,-2 variable=DISPLACEMENT_X masterVariables=DISPLACEMENT_Y,DISPLACEMENT_X constant=3 part=Plate
```

## Extras

- **Clip** — an interactive clipping plane to slice into a solid mesh, in the dock's **CLIP** group: the **Off / On** toggle, the X / Y / Z / Free axis segments (**Free** for an oblique cut — type a normal vector's X/Y/Z components in the ⋯ popover), the position slider with its live readout, and **Flip** (in the popover) for the direction. The section is capped with a filled surface (colored by the active Contour field, when one is shown) and its element intersection edges, not just a hollow clip. **Export slice…** (in the ⋯ popover, while Clip is on) writes that cross-section as a mesh file, cut from the mesh's own cells with meshio++ and carrying the interpolated nodal fields and the source cell of every face (`SOURCE_ENTITY_ID` / `SOURCE_ENTITY_KIND`).
- **Display: Shaded / Wire / Edges** — the dock's **Shaded | Wire** segments render all layers shaded or as edges only; **Edges** (in the ⋯ popover) toggles the cell edge lines (off so a transparent mesh reads as surfaces rather than a wire cage).
- **Layer opacity** — hover any outline row (mesh block or SubModelPart) for a small opacity button that opens a live 0–100% slider.
- **Scene theme** — the dropdown in the ⋯ popover's Appearance section switches the viewport between Auto, Dark, Light, and Scientific palettes.
- **Persp / Ortho** — the dock's button toggles the camera between perspective and orthographic (parallel) projection.
- **Advanced ▸ Lighting…** — global specular / ambient / diffuse sliders and a backface-culling toggle (useful for spotting an inverted shell element from the inside). **Light** chooses a headlight that follows the camera (the default), a light fixed in the scene, or a point light, with azimuth and elevation sliders; a fixed light keeps a ridge or a dent looking the same as you orbit. **Smooth shading** shades with point normals averaged across faces that meet at less than the **Feature angle** (default 30°), so the hard edges of a mechanical part stay crisp while curved surfaces look smooth; 180° averages every face at a point. These need the vtk.js renderer.
- **Clip handle** — with **Clip** on, a draggable plane sits in the model: drag its surface to move the cut along its normal, or its arrow to tilt it. The slider and the numeric normal stay in step, and a plane dropped square to an axis snaps back to that X/Y/Z preset. Looking straight down the plane's normal the handle cannot move along it; Shift+drag vertically there (or use the slider). The vtk.js renderer only.
- **Advanced ▸ Shape history…** — the outline of one SubModelPart at several frames of a run, drawn in one view and coloured by time (blue = early, red = late), on top of the current frame. Pick the part, optionally a displacement field to deform by, and a frame range/stride; cancelling keeps the frames already drawn, and a frame without the part is skipped by name. The **Isovalue** form does the same for one level of a nodal field (pick the field, a component or the magnitude, and the level; in 3D the contour's boundary and feature edges are drawn): a frame whose field never reaches the level is skipped by name. Both forms export a CSV of drawn and skipped frames. Display only.
- **Advanced ▸ Camera Bookmarks…** — save the current view under a name and restore it later; the list is kept in the preview's [saved view](./view-layers#saved-view) beside the mesh, and a **Camera JSON** textarea lets you copy a view out (or paste one in and click Apply) for sharing across sessions.
- **Standard views** — press `1`–`6` for the six axis-aligned views (±X/±Y/±Z) or `i` for an isometric-style corner view; same views as clicking a face of the orientation cube.
