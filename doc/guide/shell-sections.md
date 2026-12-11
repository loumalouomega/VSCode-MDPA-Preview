# Shell Sections & Local Axes

Shells are surfaces with a thickness the mesh never draws: a `ShellThinElement3D3N` plate is a zero-thickness sheet on screen whatever `THICKNESS` its `Properties` declare, and a beam's orientation about its own axis is invisible in a circular tube.

**Advanced ▸ Shell sections…** extrudes every Elements-kind surface cell whose `Properties` declare a positive `THICKNESS` into a solid prism, offset by `SHELL_OFFSET`:

```
Begin Properties 1
    THICKNESS 0.01
    SHELL_OFFSET 0.002
End Properties
```

At exaggeration 1 the drawn faces measure exactly `THICKNESS` apart; the offset follows Kratos' own convention (the reference surface sits `SHELL_OFFSET` off the midplane). Reversed elements show flipped slabs, exactly like their normal arrows do. Quadratic shells prism over their corner nodes. The slab is display-only — the model, its writers and its ids are untouched — and a mesh with no `THICKNESS` shows no new control.

**Advanced ▸ Beams…** draws `SECTION_TYPE RECT`/`I` profiles sized by `I22`/`I33` (see [Beam / Line Elements](./beam-elements#profiles-rectangles-and-i-beams)); anything else is the equivalent circle, labelled as such.

**Advanced ▸ Local axes…** draws the frame each element is solved in — X red, Y green, Z blue:

- beams: Kratos' own rule — an `ElementalData LOCAL_AXIS_2` field when the mesh carries one, else the default frame (global z × beam axis, with vertical special cases) rolled by `ANG_ROT`;
- shells: a geometric frame from the face itself (first edge, face normal).

Anchors are decimated on a uniform grid to 3,000, first per cell, so zooming in never changes which frames survive. The arrows follow the deformed-shape warp like every other glyph. A reversed shell shows its normal arrow on the other side.

Headless, [`mesh_info`](./mcp) reports per-`Properties` section data (`thickness`, `shellOffset`, `crossArea`, `i22`, `i33`, `torsionalInertia`, `angRot`, `shape`), the shell-cell count, and the count of beam cells with no resolvable frame.
