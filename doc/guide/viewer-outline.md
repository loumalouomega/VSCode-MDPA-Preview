# The 3D Viewer & Outline

## Panel navigation

Select **Use panel tabs** in the sidebar for a compact layout. Click the icons on the left to open several sections together. Each highlighted icon marks an open section. Click it again to close that section while others are open. **Go to panel** also opens a section.

When space runs out, the oldest section closes first. The most recently opened section always stays visible and scrolls internally if needed. Pin a section to keep it alongside the newest one whenever both fit. **Toggle focus mode** hides the panels until you pick one again.

Drag the divider to set a width. Double-click it to resume automatic sizing. **Stack panels** returns to the original layout. Select **Use panel tabs** to switch back.

The ribbon opens by default in KKSS. The VS Code extension starts with the ribbon off. With the ribbon enabled, use the magnifying glass in the panel rail to find a command. **Customize** lets you choose between the everyday commands and every command, and hide or reorder sections. Search finds every command, on the bar or not.

## How the mesh is drawn

The viewer builds **one layer per entity block** and one per SubModelPart:

- **Nodes, elements, conditions, geometries** are all rendered. Point-only data (node clouds, node-set SubModelParts) is drawn as vertex points.
- **Volume elements** (tetrahedra, hexahedra, wedges, pyramids) are shown as their **boundary surface** — interior faces shared by two cells are dropped, so you see the outer skin rather than a solid block.
- **Quadratic elements** are approximated by their **corner nodes** (the straight-edge hull); mid-edge nodes are not curved.
- When surface blocks enclose the volume blocks, the volume blocks open **hidden**, because their boundary is already drawn. Tick the volume layer to show it. Surface conditions on part of a body, such as one loaded face, leave the body in view.
- A flat model, such as a frame in the XZ plane, opens face-on.

## The outline tree (Layers)

The colored icons show what each SubModelPart contains, including its children. A cube means elements, a triangle means conditions and the combined shape means both. Dots mark node-only groups, a curve marks geometry and a folder marks an empty group.

Filter by name or entity type without changing visibility. Click an icon to isolate its layer. Click it again or choose **Restore** to return to the previous view. **Save visibility** keeps one snapshot for **Recall** until the scene is rebuilt. For reusable groups, use **View Layers**.

![The Layers tree: a Mesh group and a SubModelParts group, each row a toggleable layer with a color swatch and entity count](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/outline-layers.png)

The **Layers** section lists every layer in two groups:

- **Mesh** — one row per entity block (e.g. `Element3D4N`, `SurfaceCondition3D3N`), with the block's color swatch and entity count.
- **SubModelParts** — the full SubModelPart hierarchy, nested to any depth.

Each row has:

- a **checkbox** — activate / deactivate that layer (show / hide it),
- a **colored icon** showing the layer type and its color in the scene,
- a **label** — click it to **frame** (zoom the camera to) that layer,
- an **entity count**.

SubModelParts open **hidden** by default, so you can reveal them one at a time to isolate an inlet, outlet, boundary, or contact surface:

![One SubModelPart isolated: the full mesh hidden, a single sub-region shown in its layer color](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/outline-isolate.png)

Nested SubModelParts can get long. **View ▾ ▸ Flat SubModelPart list** replaces the tree with one flat list in depth-first order, labelling each nested part with its full path (`Domain/Left/Inlet`) so two children with the same name stay distinguishable. It only changes which rows are drawn: layer visibility, opacity, the row buttons and the mesh are untouched, and switching it off restores the tree with your checkboxes as you left them. The choice is saved in the view sidecar beside the mesh, so reopening keeps it.

SubModelPart rows also carry two extra buttons:

- an **export button** — write just that part (and its subtree) to any supported format (see [File menu](./opening-a-preview#the-file-menu)),
- a **✕ delete button** — remove the part and its entities from the mesh as an undoable edit (see [Mesh Editing & History](./mesh-editing)).

## Node and cell-id labels

The **Node IDs** toolbar button overlays each node's id in the scene, and the command line's `elementIds`, `conditionIds` and `labels target=… source=…` show element or condition IDs, Property IDs, SubModelPart paths or the active field value at cell centroids. With the vtk.js renderer every pane is labelled up to 6 000 visible labels per pane: nodes hidden behind a surface are culled against the depth buffer, crowded labels thin out on a screen-space grid, and the centroid build and projection are spread across animation frames so a 1 000 000-element mesh stays inside the 60 Hz frame budget at every zoom. The VTK-wasm renderer keeps the simpler 1 000-node, single-pane cap for node labels.

## The stats panel

The **Information** section — one of the read-only panels folded into the sidebar's collapsed **Advanced** group, below everything that edits the model — reports node / element / condition / geometry counts, the number of SubModelParts, the detected **2D / 3D** dimensionality, and the mesh **bounding box**. If a Kratos element type could not be mapped to a drawable VTK cell, its name is listed here rather than silently dropped — a quick way to spot an unusual element in a large file.
