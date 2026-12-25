# Load-Case Combinations and Envelopes

Linear structural analyses are solved per load case and judged in combination. **Load combinations & envelopes** (**Advanced ▸ Load combinations & envelopes…**, command `loadCombine`, MCP `mesh_combine`) lets you combine results from multiple load cases or compute per-entity envelopes without modifying the underlying mesh files.

## Linear Combinations

A linear combination evaluates $\sum_i f_i \cdot \phi_i$ across matching Nodal, Elemental, and Conditional fields from multiple result files (or specific timeline frames). Gaps (`NaN` or missing entities) are propagated rather than treated as zero.

Von Mises stress is not linear in the load, so it is worked out again from the combined stress tensor (six or nine components). A von Mises field with no such tensor, and principal or Tresca fields, are left out and named in the summary.

### Factor sliders

After **Evaluate**, each term has a slider. Dragging it recombines the results already in memory and repaints the view; the colour range is held until you let go. **Slider range** sets the lowest and highest factor. The chosen factors are saved with the combination. A changed file or frame needs **Evaluate** again.

## Envelopes

An envelope evaluates the per-entity extreme (`max`, `min`, or `absMax`) across a list of result files, frames, or named combinations. Alongside each envelope field, a `<FIELD>_GOVERNING` scalar field records the 1-based index of the governing source at every entity.

## Mesh Identity and Linearity Checks

- **Mesh geometry hash:** Every source result is hashed by node count, node IDs, and node coordinates. If any source has a different mesh, evaluation is refused and both hashes are reported.
- **Linear superposition warning:** When a sibling or parent `ProjectParameters.json` declares a nonlinear `analysis_type`, a warning banner is shown beside the result reminding you that superposition holds for linear analyses only.

## Persistence and Export

Combination and envelope definitions are saved in `<stem>.kratosview.json` (`combinations` and `envelopes` keys) and stripped from reusable view templates. In the viewer, evaluated fields are display-only overlays; use the MCP tool `mesh_combine` to write a derived mesh file to disk.
