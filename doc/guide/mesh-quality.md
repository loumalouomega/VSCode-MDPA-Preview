# Mesh Quality

The **Quality** toolbar button (or the **Compute Mesh Quality** command) computes purely geometric quality metrics for the mesh — no boundary conditions or solver required — inspired by Kratos' `ComputeMeshQualityProcess`.

![The Mesh Quality panel: verdict header, per-metric min/mean/max, band bars, and histograms, over the 3D mesh](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/quality-panel.png)

## The metrics

Every element is scored on four metrics:

| Metric | Meaning |
|---|---|
| **Aspect / edge ratio** | Ratio of longest to shortest edge (or the element aspect ratio) — high values flag stretched, sliver elements. |
| **Min angle** | Smallest dihedral angle (volume cells) or interior corner angle (surface cells). Small angles degrade solver conditioning. |
| **Max angle** | Largest dihedral / corner angle — values near 180° flag near-degenerate cells. |
| **Size gradation** | How abruptly element size changes from one node to its neighbours — large jumps mean an uneven mesh. |

The thresholds that separate the bands mirror the Kratos defaults.

::: tip Why "purely geometric"?
BC- and flag-dependent checks (dead-tetrahedra, gap / hole detection) are intentionally omitted — they are undefinable for a mesh viewed without its analysis context. Everything reported here depends only on node coordinates and connectivity.
:::

## Reading the panel

Each metric is one card containing:

- a **min · mean · max** line,
- a **stacked band bar** — the fraction of elements that are **Good**, **Acceptable**, **Bad**, or **Unacceptable**,
- a **histogram** of the metric across all elements.

The header shows an overall verdict — **Mesh quality criteria satisfied** (green) or a warning — and how many elements were analysed. In the example above, 62,980 tetrahedra score 99.9 % Good on aspect ratio, with no bad elements.

## Highlighting bad elements

When a metric has elements in the **Bad** / **Unacceptable** bands, its card gains a **Highlight bad (N)** button. Click it to build a red overlay layer of exactly those elements in the 3D view, and **Frame** to zoom to them — so you can find and inspect problem cells directly. Click again (or **Frame** on another metric) to move the highlight; closing the panel clears it.

**◂ Previous / Next ▸** step through that metric's bad elements in order of badness, worst first (ties by id). Each step highlights the metric, frames the element and fills Inspect with it; the readout between the buttons shows the position (`3 / 41`). **Collapse slivers** in the Edit sidebar is the matching repair: see `mesh-editing.md`.

## Export

**Export CSV** writes one row per metric — aggregates, band counts and shares, thresholds, and the bad-element ids — to a `.csv` file. Id lists over 100 arrive truncated with a `…(+N more)` trailer; the counts are whole.

## Free motions

With a case set up, **Show what the supports allow** lists the slides and turns that the displacement supports leave free on each connected body; **Play** animates one. It is what the supports allow, not a solved result, and a hinge inside a body is not detected. `mesh_free_motions` answers the same question over MCP.

## Solver-oriented metrics (MCP)

`mesh_quality` accepts a `metrics` list that appends scaled Jacobian, skewness, warpage, taper, radius ratio (linear tetrahedra) and size against the block median.
Scaled Jacobian is the smallest corner determinant divided by the product of the edge lengths, normalised so an ideal element reads 1; a negative value means an inverted element. On linear cells it equals the value meshio++ (and so CAD-Preview's quality gate) reports for hexahedra, tetrahedra, wedges, pyramids and quadrilaterals.
On quadratic cells the tangent at each corner uses the mid-side node, so a curved element with valid corners and an inverted mid-side node reads negative; meshio++ reads corner nodes only, so CAD-Preview does not catch that case.
Thresholds are advisory.

## Faults the metrics cannot see

Under the metric cards, three checks each give a count and a **Save as selection** button, which highlights what was found and keeps it ready to become a SubModelPart:

- **Elements with every node on the boundary** can lock if that whole boundary is fixed. When the case has supports, only elements with every node supported are listed.
- **Elements or conditions on the same nodes**, in any node order. Conditions lying on element faces are not counted.
- **Solid elements with an outer face that has no condition**, where no load or support can act.

`mesh_quality` reports the same as `topologyChecks`, using the whole boundary.
