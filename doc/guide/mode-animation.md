# Mode animation and complex results

An eigenvalue or harmonic result gives a shape or amplitude/phase pair rather than a time history. **Advanced ▸ Mode animation…** sweeps any Nodal vector field as a mode shape over one period (`scale · sin φ · mode`) and derives amplitude, phase, real, imaginary, or value-at-phase views from paired real/imaginary fields.

## Animating a mode shape

1. Open **Advanced ▸ Mode animation…** (or run `modeAnimation` / `mode on` in the command line).
2. Choose the **Mode shape** vector field and tick **Show as mode shape**.
3. Adjust **Frames per period** (default 24) and drag **Phase φ** (`0°` to `360°`), or press **Play** to loop continuously. The displayed shape returns to the undeformed geometry at `φ = 0` and `φ = π`.
4. When the active frame's label states a frequency or eigenvalue, the panel displays it; a Kratos eigen result's `<mode>_EigenFrequency_[Hz]_<f>_<VAR>` field name supplies the frequency when the label has none; otherwise it notes that none was stated.

Mode animation is display-only: nothing enters the operation history, and exports and saved meshes always see the unscaled model. The view sidecar (`view.mode`) remembers an active mode shape across reopens.

Eigenvalue runs write their modes as binary GiD post files (`EigenResults/*.post.bin`). Those are read by a native reader in this extension (roadmap item 48a): the meshio++ `gid` reader returns the mesh from a `.post.bin` but none of its result fields, so eigenvector results would never reach this panel. The reader keeps the primary mesh section with nodes and elements when the file also carries skin and point meshes, and keeps one copy of each repeated result name — its unscaled step 0 — instead of listing every file animation step as another mode. Vector records carry a fourth magnitude float in the file, which the reader drops.

To save a loop as video or PNGs, open **Recorder** while **Show as mode shape** is on and pick **Mode animation** as the source. It captures one full period at `Frames per period` steps without repeating the starting frame.

## Complex-pair derived views

When the mesh carries a real/imaginary pair, the **Complex pair** and **Derived view** selectors appear (`Amplitude`, `Phase`, `Real`, `Imaginary`, `Value at phase φ`). Pairs are matched strictly by the listed suffix rules (`_REAL`/`_IMAG`, `_real`/`_imag`, `_RE`/`_IM`, `_re`/`_im`), never guessed. A real-only mesh shows no complex control.

Picking a derived view adds a temporary Nodal field (for example `DISPLACEMENT[amplitude]`) and focuses the Field panel on it. Like recovered flux, it is never saved or exported and is dropped when the panel closes.

In MCP, `mesh_info` lists `complexPairs` and `complexNameRules`, `mesh_capabilities` publishes `modeAnimation`, and `mesh_field_series` accepts `complexView` and `phase` (radians, `re · cos φ − im · sin φ`) when `variable` names the pair's base.

## Effective modal mass

**Compute modal mass** (in the Mode animation panel) scans every frame as one mode and tabulates the frequency (from the step label: `f=`/`freq=` in Hz, `EIGENVALUE` λ → √λ/2π, `omega=` → ω/2π, or Kratos's `<mode>_EigenFrequency_[Hz]_<f>_<VAR>` field name), the effective mass per global direction Γ² and its fraction of the total mass, and the cumulative fraction. Masses are lumped from element volumes × density (Properties `DENSITY`, else ask via `case_modes`' `density`); 3D meshes only. The numbers are only meaningful for eigenvectors the solver mass-normalised (`normalize_eigenvectors_with_mass_matrix` in the eigenvalue settings): a mode whose lumped φᵀMφ is not 1 gets no mass columns, with the reason stated — never an invented number. Excitation-band flags and the cumulative-below-90% warning (a rule of thumb, labelled as such) are available headlessly through the read-only `case_modes` tool (CSV output included).
