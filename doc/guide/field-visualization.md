# Field Visualization

The **Field** toolbar button (or the **Field Visualization** command) plots the data arrays stored in the file: `NodalData`, `ElementalData`, and `ConditionalData` for `.mdpa`, and point / cell data arrays for every VTK and mesh format. While a field is shown, the base mesh dims to wireframe so the coloring or glyphs stand out.

## The panel

![The Field panel: variable and mode selectors, colormap dropdown, live legend, and a mesh colored by a nodal scalar](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/field-contour.png)

- **Variable** — pick any stored array. The dropdown labels each with its source (Nodal / Elemental / Conditional) and rank (scalar / vector), plus its unit when the file states one (`p [m²/s²]`).
- **Unit** — when the field's dimensions are known, switch the display between same-dimension SI units (Pa/kPa/MPa, m/mm/km, …). View-only: the coloring, legend, scalar bar, and range/iso/threshold inputs all follow, while the stored samples never change.
- **Modes** — Contour, Quiver, Isosurface, Threshold, and Deformed shape (see below). Each is an **independent toggle**, so you can combine any of them at once (e.g. Contour + Quiver, or Deformed + Contour). Modes that don't apply to the current variable are disabled (Quiver / Deformed need a vector; Isosurface needs a scalar).
- **Component** — for a vector field with Contour, Isosurface, or Threshold active: color/threshold by Magnitude (default), or a single X/Y/Z component. Quiver always colors by magnitude.
- **Coord frame** — re-express a vector or tensor field in a display-only Cartesian or cylindrical frame without changing the stored values or exporting anything: pick the frame kind, origin and basis (or an explicit tensor component layout), then **Apply frame** derives a new field named `<variable>_cartesian` or `<variable>_cylindrical` (shown with a *derived* badge and an explanatory note). A collinear basis or a tensor without its layout is refused by name; **Clear** removes the derived field and returns to the source.
- **Colormap** — Rainbow (jet, default), Viridis, Plasma, Inferno, Magma, Cividis, Turbo, Cool-warm, Blue-Orange, Spectral, HSV, or Grayscale. The choice drives the 3D coloring, the panel **legend**, and the optional in-scene scalar bar.
- **Range** — the color range defaults to the field's data range; type your own min/max to override it (the reset button restores the default), or drag the window on the histogram under the inputs (edges resize, the middle moves, double-click resets; the counts outside the window read at each end). Tick **Log scale** for a logarithmic mapping (only available when the range is strictly positive), and pick a **Bands** count (Continuous, 5, 10, or 20) for discrete color steps instead of a smooth gradient.
- **Show scalar bar in scene** — draws a legend directly in the 3D view (bottom-right) instead of only in the panel. Unlike the panel legend, this one is captured by the **Screenshot** button; leave it off and a screenshot still gets a legend composited onto it automatically.

## Colormaps

The colormap control lists the twelve built-in maps plus 27 ParaView presets (diverging, sequential, rainbow), grouped by category. Type in the search box to narrow the list and tick **Colour-blind safe only** to keep the maps rated safe by their published sources (marked ✓). The legend, the in-scene scalar bar and the screenshot burn-in all use the chosen map.

## Contour

Color the mesh by a scalar. Nodal fields are drawn as smooth interpolated point-data; elemental / conditional fields are drawn flat per cell. **Vector fields are colored by magnitude.** On a volume mesh, boundary faces inherit their owning cell's value.

## Quiver

Draw arrow glyphs oriented and scaled by a **vector** field — at nodes for nodal data, or at cell centroids for elemental / conditional data — colored by magnitude. The **Arrow scale** slider tunes glyph length so the arrows read clearly whatever the field's units.

## Isosurface

![Isosurface mode: the surface where a scalar equals the slider iso-value, cutting through the wireframe mesh](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/field-isosurface.png)

Extract the surface where a **scalar** equals a slider-driven **iso value**. On volume meshes this uses marching tetrahedra (each cell decomposed into tets); 2D and surface meshes fall back to **iso-lines**. A **Count** spinner adds more evenly-spaced values, each with its own independently-draggable slider, so you can see several iso-surfaces at once — drag any slider to sweep it through the field; the surfaces rebuild live.

**Export isosurface…** writes the isosurface(s) at the current values as a mesh file (`.vtu`, `.vtp`, `.stl`, `.ply` and every other exportable format). The file carries the interpolated nodal fields, the per-cell fields of each parent cell, `ISO_VALUE` and `ISO_INDEX`, and — so a face can be traced back — `SOURCE_ENTITY_ID` / `SOURCE_ENTITY_KIND`, the cell of your mesh it was cut from. Node and cell ids in the file are new. A cell (elemental) field is piecewise constant and has no level set, so it is refused by name; average it to the nodes first.

## Threshold

Show only the Elements/Conditions whose value falls inside an editable **"Show only" [min, max] window** — everything outside it is hidden, the same way Clip hides geometry but driven by field value instead of position. For a **nodal** field, a **Rule** selector picks whether a cell needs *all* of its nodes in range, or *any* one of them. Combine with Contour to color the surviving cells by the field, or leave it uncolored to just isolate a region (e.g. "only the elements above yield stress").

**Export region…** turns that window into a mesh file — a real extraction rather than a view. The region keeps its **original ids, groups, fields and Properties**: the conditions and geometries still lying on it stay, SubModelParts and fields are narrowed to what survives, and constraints reaching outside are dropped and counted. The message states the selected share of the volume (area, or length, for a lower-dimensional mesh). **Export boundary…** writes the region's boundary surface instead (with new ids). The window is absolute, in the field's own units; the `mesh_derive` tool also accepts a *normalized* window against an explicit fixed reference range — per-frame rescaling against the frame's own range is opt-in, because it changes the physical threshold from one time step to the next.

## Honest colour ranges

A field that is constant within solver round-off draws in a single colour and its legend says `constant: v`. **Symmetric range** maps −max|value| … +max|value| so zero sits at the colormap centre (on by default for diverging colormaps until you change it). The legend always prints the field's true minimum and maximum beside the mapping range, so a manual or symmetric range never hides what the data reaches. **Show extremes** marks the node or cell holding each (blue minimum, red maximum; values are node/cell values, not interpolated) and **Go to** frames it and opens Inspect on it.

## Deformed shape

Warp the geometry by a **vector** field to visualize displacement — the standard FE post-processing view. The deformation has its **own** "Deform by" selector (independent of the coloring variable), so you can deform by `DISPLACEMENT` while coloring by a stress scalar, and a **Warp scale** slider exaggerates or damps the motion. **Auto scale** (on by default for a vector displacement) draws the largest displacement at about 10 % of the model size, rounded down to a 1/2/5 × 10ⁿ factor and shown as "Auto (×2000)"; it is taken from the frame on screen when the mode is turned on and held while you scrub the timeline, and moving the slider turns it off. The warp is *global*: with Deformed shape on, Contour, Quiver, and Isosurface all render on the deformed geometry. **Undeformed outline** draws the base layers' edges at the original coordinates over the warped surface — the wireframe reference the deformed shape is read against (2D surfaces draw every edge; solids draw boundary and crease edges). It follows the pane, the clip plane and the layer visibility, is never pickable, and vanishes with the mode. Combine Deformed + Contour for the canonical "deformed shape colored by displacement" plot. A **nodal scalar** is also offered in the "Deform by" selector (as "height along Z"): it lifts the mesh along +Z by the scalar times the warp scale, which turns a 2D field into a relief. While deformed, **Inspect** on a node shows base coordinates, deformed coordinates at the current scale and the true displacement side by side, and **Measure** reports a two-click distance on the base coordinates and on the deformed ones.

::: tip
See also [Mesh size](./mesh-size) for a related Field-like view of the per-node and per-element mesh size, with a box-and-whisker of the element-size distribution.
:::

::: tip
For a Kratos time series, the active variable, mode, and colormap are preserved as you scrub the [timeline](./timeline), so a field animates across the steps.
:::
