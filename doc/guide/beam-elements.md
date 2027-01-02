# Beam / Line Elements

A frame, a truss or a reinforcement cage is not made of triangles — it is made of **line elements**, each standing for a member with a cross-section. Kratos writes them as `TrussElement3D2N`, `CrLinearBeamElement3D2N` and the like.

**Advanced ▸ Beams…** renders them as real tubes instead of hairlines.

![A portal frame drawn as tubes: thick columns and beam, thin diagonal braces, and a line condition still drawn as a plain line](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/beams.png)

## Why a dedicated rendering

A line cell has no extent. Left to the ordinary path it draws as a **fixed-width screen polyline** — the same handful of pixels whether the member is a 6 mm tie rod or a 600 mm girder, and the same width however far you zoom out. A frame of wildly different sections looks like a wireframe of identical sticks.

Tubes are scaled in *model* space, so they behave like geometry: they grow as you zoom in, a heavy column visibly outweighs a slender brace, and the structure looks like what it is.

## Where the section comes from

**From the `Properties` block, when it has one.** This is where Kratos actually keeps a member's section — `CROSS_AREA`, alongside `I22`, `I33` and the rest — and every element row already names the property id it uses. The drawn radius is the circular-equivalent one, `sqrt(A / π)`.

```
Begin Properties 1
    DENSITY 7850.0
    CROSS_AREA 0.0201
End Properties

Begin Elements CrLinearBeamElement3D2N
1 1 1 2
End Elements
```

**From an `ElementalData CROSS_AREA` field**, if the mesh carries one instead — useful for a mesh that came in through a format with no Properties concept.

**From a constant, otherwise.** The panel suggests one — a twentieth of the median element length — and draws every sectionless cell at it.

The section is resolved **per cell, not per block**. That matters more than it looks: repeated `Begin Elements <Name>` blocks are merged into a single layer, so one layer routinely contains members on several different properties. In the example above, the braces and the tie live in one merged block and still get their own sections.

## Profiles: rectangles and I-beams

A section name in `Properties` draws more than a tube. `SECTION_TYPE` (this extension's own reading — Kratos defines no such variable, and it is never written back) selects the shape, and the inertias size it:

```
Begin Properties 2
    CROSS_AREA 0.01
    I22 8.33e-06
    I33 8.33e-06
    SECTION_TYPE RECT
End Properties
```

- **`SECTION_TYPE RECT`** with `I22`/`I33` draws a rectangular tube, `h = √(12·I33/A)` by `w = √(12·I22/A)`.
- **`SECTION_TYPE I`** with `I22`/`I33` draws an I-beam, solved with equal flange and web thickness.
- **Anything else — or dimensions that refuse to solve — draws the equivalent circle**, `d = 2·√(A/π)`, and the panel says which cells are equivalents.

Rotating a member's local y axis rotates its drawn profile with it: the frame comes from an `ElementalData LOCAL_AXIS_2` field when the mesh carries one, else Kratos' own default rule (global z × beam axis, with vertical special cases) rolled by `ANG_ROT`. **Advanced ▸ Local axes…** draws that frame per element — X red, Y green, Z blue — so a mis-oriented section is visible before it is a wrong result.

The I-beam's flange/web proportions are fixed (a display convention, stated in the panel); per-cell height and width come from the solved inertias, and **Thickness** multiplies the section as before.

## What is *not* drawn as a tube

This is the important half. A line cell is also the shape a **2D boundary** takes: a `LineCondition2D2N` skin around a plate, or a `WallCondition2D2N` around a fluid domain, is topologically identical to a truss. So the rendering turns itself on only when the mesh gives it a reason to:

- The mesh must declare a genuine `CROSS_AREA`. A mesh with none — an imported `.obj` wireframe, an extracted edge set, a fluid skin — stays as plain lines.
- Only **Elements** count towards switching it on. A boundary condition routinely references the same property id as the part it bounds, so a condition alone never flips the rendering for the whole mesh.

You can still draw line conditions deliberately: open the panel and turn on **Line conditions**.

## The panel

- **Show beams** — toggle the tubes. **Frame** zooms to them.
- **Thickness** — a multiplier on every tube's *radius*. The length always stays the element's own, so a member never detaches from its end nodes.
- **Constant radius** — used for cells with no `CROSS_AREA` (and for all of them when the mesh declares none). Prefilled with the suggestion.
- **Line conditions** — also draw line Conditions and Geometries. Off by default, for the reason above.
- **Detail** — cylinder tessellation (6 / 8 / 12 / 24), shown only while Clip is on; above ~50 000 tubes the panel warns you off the finer settings. Otherwise both renderers draw ray-cast cylinders, which need no tessellation. A ray-cast tube is clipped by its centre, so while Clip is on the tubes switch to tessellated cylinders to be cut exactly by the plane.
- **By section** — colour the tubes through the usual colormaps and legend, so a frame with graded members is readable at a glance. Only offered when the sections actually vary.

The tubes follow the [deformed-shape warp](./field-visualization) like every other glyph, so a displaced frame draws displaced members.

## Reading the section elsewhere

`Properties` values are parsed now, so they are also visible headless. The [`mesh_info` MCP tool](./mcp) reports them as a `properties` section, plus a `beams` section describing the line cells:

```json
{
  "properties": [{ "id": 1, "values": { "DENSITY": 7850, "CROSS_AREA": 0.0201 } }],
  "beams": { "cells": 8, "sectioned": 7, "elementsSectioned": 6, "suggestedRadius": 0.18 }
}
```

`sectioned` counts every line cell that resolves a section; `elementsSectioned` is the stricter count the viewer gates on. A mesh where the two differ sharply is usually a boundary sharing a structural part's properties. A `sections` object alongside reports the per-`Properties` section data the slab and profile layers read (`thickness`, `shellOffset`, `crossArea`, `i22`, `i33`, `torsionalInertia`, `angRot`, `shape`), the shell-cell count, and the beam cells with no resolvable local frame.

## Limits worth knowing

- **A bare section area draws a circle.** Without `SECTION_TYPE` + solved inertias there is nothing to orient a profile by — an I-beam needs a roll angle about its own axis, which the area alone does not carry. The panel lists the equivalents.
- **A quadratic line draws straight.** Its mid node is dropped and the tube chords its two end nodes, exactly as the underlying line already did.
- **`Line2D3` and `CrLinearBeamElement3D3N` are read as triangles.** A name of the form `<X>3D3N` is ambiguous — `Element3D3N` is a triangle far more often than it is a quadratic beam — and the extension resolves it that way. Only a suffix-less name such as `Line3` is read as a quadratic edge.
- **The section is read, not written.** There is no operation that edits `CROSS_AREA`: it belongs in the `Properties` block, which a Save emits from the model so the round-trip preserves it. The panel's constant is a viewing aid, not mesh data.

## Checking steel members

**Steel check** in Section Designer gives each steel member of a solved frame its utilisation to EN 1993-1-1, with the governing check, its position and the load combination. It also sizes the fillet welds at the member ends. An earthquake run can be combined with the permanent loads. See [Steel member check](https://github.com/loumalouomega/VSCode-MDPA-Preview/blob/master/BEAM_SECTIONS.md#steel-member-check) for what it covers and what it leaves out. `steel_member_check` does the same without a window.

## Preserving beam end releases

Open a static CrLinear `beam-results.jsonl` in Section Designer. When a member reports `releasedAxes`, **Frame** and **Displacement** draw gold rings inside that member’s ends. Labels identify the local bending rotations. Select a sample to read the node IDs in **Frame** or **Diagram**. Older runs need a fresh export to show these markers. A zero bending sample alone never creates a hinge.

When saving MDPA, Mesh writes explicit vector sizes for elemental `LOCAL_AXIS_2` and `CONDENSED_DOF_LIST`, including a release of just one rotation. Keep release lists of different lengths in separate blocks as in the CAD export. Mesh stores each block as a rectangular field. Mixing lengths inside one block can add zero padding, and Kratos interprets index zero as a translation.

For the static `CrLinearBeamElement3D2N` check in KKSS, local axis 2 follows profile height. The three reported `FORCE` and `MOMENT` samples are interior values. Check the end moment by extrapolating the linear diagram on an unloaded segment. A nonzero first sample alone does not mean a hinge transmits bending.
