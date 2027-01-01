# Round and box cuts

![A round cut just outside a hole, coloured by stress, with the same cut laid out flat in the panel](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/shape-cut.png)

**Advanced ▸ Analysis ▸ Round or box cut…** cuts the volume elements with a cylinder, a sphere or a box. Use it to see the stress around a hole, or the temperature at a fixed depth in a shaft, where the flat **Clip** plane shows only one line of it. The command is **Round or Box Cut…**.

The panel opens with a cylinder through the middle of the mesh. The cut appears at once, and **Hide the mesh around the cut** keeps the solid out of the way. The mesh itself never changes.

## Picking a hole or a shaft

Press **Pick a round face** and click a hole, a shaft or a ball. The panel finds its centre, axis and radius from the mesh and places the cut half an element into the material, because there is nothing to cut on the face itself. Drag the **Radius** slider to move the cut in or out.

The face must be a real cylinder or sphere: its nodes may be off by up to 0.5% of the radius. Cones, flat faces and free-form surfaces are refused with a reason. If a click near the edge of a fillet is refused, click nearer its middle.

You can also type the numbers. The box is always aligned with the global axes.

## Colours and the unrolled plot

The cut takes the colours of the **Contour** in the Field panel. Nodal values are interpolated along the mesh edges the cut crosses. Element values stay constant over each element.

A coloured cylinder is also laid out flat in the panel: the angle around the axis runs across, the position along the axis runs up. 0° points along +X, or as near to it as the axis allows, and along +Y when the axis follows X. Lengths count from the **Point on axis**. Point at the plot to read a value.

## Limits

- Only linear volume elements and the corner nodes of quadratic ones are cut. A shell or beam mesh has nothing to cut.
- The cut is made of flat triangles between points that lie exactly on the shape, so its area is slightly small on a coarse mesh.
- The edges of a box are cut off where they pass through an element.
- The cut follows the original coordinates, not the **Deformed** view.
- A cut that misses the mesh draws nothing and gives the distance to the nearest node.

## Exporting

**Export…** writes the **Cut surface** with its values, or the whole **Cells inside** or **Cells outside** the shape. The cut covers the parts you have on view.

The `mesh_derive` tool does the same with kind `slice`: give `cutShape` instead of `origin` and `normal`, and `cutSide` for the cells on one side. `cutShape: {"part": "Hole"}` takes the shape of a round SubModelPart, and `offset` says how far into the material to cut.

The shape is saved with the view, so the cut returns when you open the mesh again.
