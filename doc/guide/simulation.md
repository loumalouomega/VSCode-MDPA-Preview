# Running Kratos Simulations

The **Problemtype** sidebar section turns any mesh preview into a case builder: pick a physics problemtype, fill in the solver settings, assign boundary conditions and materials to SubModelParts, and the extension generates everything a [Kratos Multiphysics](https://github.com/KratosMultiphysics/Kratos) run needs — then launches it in an integrated terminal. The mesh need not be an `.mdpa`: a mesh in any other format is converted to a `<name>_case.mdpa` case mesh on Generate, since the solver reads `.mdpa`.

![The Problemtype section: the Structural problemtype selected, the Problem data form, condition assignments (Body/Parts, a fixed Displacement, Self weight, a Surface pressure) and a LinearElastic3DLaw material bound to SubModelParts of the previewed mesh, with the Generate / Run / Open results actions below](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/problemtype.png)

## What gets generated

Clicking **Generate case files** writes three files next to the mesh:

| File | Contents |
|---|---|
| `ProjectParameters.json` | The full Kratos parameters document: `analysis_stage`, `problem_data`, `solver_settings` (pointing at your mdpa), `processes` (your condition assignments) and `output_processes` |
| `<Problemtype>Materials.json` | One `properties` entry per material assignment (`model_part_name`, constitutive law, variables) |
| `MainKratos.py` | The generic launcher: reads the JSON, imports the `analysis_stage` module and runs the simulation |

Output is always configured through Kratos' [`vtk_output_process`](https://github.com/KratosMultiphysics/Kratos/blob/master/kratos/python_scripts/vtk_output_process.py), so results land in a `vtk_output/` folder that this extension can preview directly — including [time-series playback](./timeline) that extends live while the solver is still writing steps.

Your form choices are auto-saved to `<name>.kratoscase.json` next to the mdpa and restored the next time you open the preview. The file is plain JSON — commit it to version control to share the case setup.

## Configure the Kratos location

Open **Settings → Extensions → Kratos MDPA Preview** (or search `kratos.` in settings):

| Setting | Meaning |
|---|---|
| `kratos.pythonPath` | Python executable used to run cases. Empty = `python3` (`python` on Windows) |
| `kratos.installPath` | Root of a **compiled** Kratos build (the folder containing `KratosMultiphysics/` and `libs/`, or a source checkout — see below). Leave empty for a pip-installed Kratos |
| `kratos.extraEnv` | Extra environment variables for the run terminal, e.g. `{"OMP_NUM_THREADS": "4"}` |
| `kratos.problemtypes.extraPaths` | Directories scanned for [user problemtypes](./problemtype-authoring) (default `.kratos/problemtypes`) |

Two common setups:

- **pip-installed Kratos** (recommended): `pip install KratosMultiphysics-all` into any Python, point `kratos.pythonPath` at that interpreter, leave `kratos.installPath` empty.
- **Custom-compiled Kratos**: run **Kratos Case: Select Kratos Installation Folder…** from the Command Palette and pick either the install root (the directory holding `KratosMultiphysics/` and `libs/`) or your Kratos **source checkout** — an in-tree build under `bin/Release` (or `RelWithDebInfo`/`Debug`/`FullDebug`) is detected automatically. The command validates the layout and writes `kratos.installPath` (workspace settings when a workspace is open). The run terminal then gets `PYTHONPATH` plus the platform's shared-library path (`LD_LIBRARY_PATH` on Linux, `DYLD_LIBRARY_PATH` on macOS, `PATH` on Windows). Note macOS System Integrity Protection strips `DYLD_*` variables for protected binaries — a pip install avoids the issue entirely.

## Build a case

1. Open the mesh in its preview (`.mdpa` or any other mesh format) and expand the **Problemtype** section.
2. Pick a problemtype from the dropdown, which is grouped by family (see [Built-in problemtypes](#built-in-problemtypes)).
3. Fill the solver cards: the **Problem data** section is split into collapsible groups (Time, Formulation, Solver, Convergence, Parallelism…), advanced options are folded under *Advanced*, and a card keeps its open/closed state while you edit.
4. Under **Conditions**, pick a condition and a SubModelPart and press **+**:
   - Assign the **Body / Parts** pseudo-condition to your domain SubModelPart(s) — it marks the computing domain and emits no process.
   - Assign boundary conditions (displacement, inlet, temperature…) and loads to boundary SubModelParts. Each assignment shows its parameter fields inline; **×** removes it.
5. Under **Materials**, assign a constitutive law to each Parts SubModelPart and adjust its variables — or pick a **material preset** and let it fill the row (see below).

The panel follows the order of GiD's data tree, with a separator and an icon for each stage: header (problemtype, description, summary chips), **Parts**, **Materials**, **Initial conditions**, **Boundary conditions**, **Loads**, the solution cards, **Additional settings** (last of the solution stage), **Output (VTK)** and the **Generate / Run / Results** actions. Conditions are listed under their branch with a count, and the condition picker offers them grouped the same way.

## Case parameters and expressions

The **Parameters** card holds named values as `name = expression` rows (for example `L = 2[m]`) with a live preview of the resolved value and its dimension, and saves them in the case file's `parameters` table. Any numeric field accepts an expression over those names (`L/2`) or a value with a unit (`10[mm]`, `20[degC]`), including each component of a vector field; a plain number is still stored and restored as a number, and a bad name or dimension is reported in the field. Numeric fields are text inputs with no spinner arrows (a decimal keypad is requested on touch devices), so units, parameters and expressions fit in the same control.

## Built-in problemtypes

The built-ins track [GiDInterface](https://github.com/KratosMultiphysics/GiDInterface) (baseline `36c552f`, see [Syncing with GiDInterface](./gidinterface-sync)).

| Family | Problemtypes |
|---|---|
| Solids & structures | **Structural Mechanics** — small/large displacement, mixed, shell, beam, truss and cable formulations; static, dynamic (Newmark/Bossak) and eigenvalue analysis; mortar contact and mesh tying (see [Contact](./contact)) |
| Fluids | **Fluid Dynamics** (monolithic QSVMS/DVMS/FIC/legacy VMS/weakly compressible/axisymmetric/P2-P1, Stokes and fractional step; wall law, periodic boundaries, non-Newtonian Bingham and Herschel-Bulkley fluids; force, aerodynamic-coefficient, pressure-coefficient and y+ monitors), **Compressible Fluid**, **Embedded Fluid**, **Turbulent Flow (RANS)** (k-epsilon, k-omega or k-omega SST with the wall function), **Two Fluids** (a level-set interface between two fluids), **Free Surface** (edge-based level set), **Potential Flow**, **Shallow Water** (three solvers) |
| Thermal | **Convection-Diffusion** |
| Coupled physics | **Buoyancy** (Boussinesq natural convection), **Conjugate Heat Transfer** (fluid + solid), **Thermo-Mechanical** (two-way conduction ⇄ thermal strain on one shared mesh), **Fluid-Structure Interaction** (partitioned Dirichlet-Neumann over an ALE mesh), **Generic Coupling (CoSimulation)** (weak or strong coupling of the fluid and structural solvers, optional ALE) — see [Coupled Simulations](./coupled-simulations) |
| Reduced-order models | **ROM · Structural Mechanics**, **ROM · Convection-diffusion**, **ROM · Fluid Dynamics**, **ROM · Potential Flow** (RomApplication's `RomManager`: POD basis and HROM over a sampled parameter space) — see [Reduced-Order Models](./reduced-order-models) |
| Optimization | **Structural Optimization** (OptimizationApplication: material, shell thickness, vertex-morphing shape and SIMP topology controls; gradient and projection algorithms) — see [Structural Optimization](./optimization) |
| Workflow | **Flowgraph** node editor |

### Coupled problemtypes

A coupled problemtype has several **domains** (for example *Fluid* and *Structure*). Each domain has its own Parts condition, conditions, materials and mesh: Generate writes one `ProjectParameters.json` plus `<name>_Fluid.mdpa`, `<name>_Structural.mdpa`… sliced from the mesh you have open by the SubModelParts you assigned to each domain, and one materials file per domain. The interface between the physics is marked with an *interface* condition on each side (FSI: *FSI fluid interface* / *FSI structure interface*; Conjugate Heat Transfer: *Fluid thermal interface* / *Solid thermal interface*); Generate refuses a case missing a domain's parts or either interface half, naming what to fix, and writes nothing. For FSI and CoSimulation the interface sides must also pair one-to-one, carry boundary cells of the right dimension and overlap in space; [Coupled Simulations](./coupled-simulations) lists every check, the CoSimulation options and how coupling iterations reach the convergence history. Thermo-Mechanical is the exception: both domains read the one shared case mesh (the solver clones it into the thermal model part on shared nodes), there is no interface marking, and Generate refuses a non-thermal structural law by name because it would silently decouple the thermal strain.

::: warning Not solver-verified
The new problemtypes follow GiDInterface's writers, but this repository has no Kratos to run them against. Treat the first run of Compressible Fluid, Embedded Fluid, Free Surface, Buoyancy, Conjugate Heat Transfer, Thermo-Mechanical, FSI, CoSimulation and the contact options ([Contact](./contact)) as a check of the generated files. Every generated driver checks that the Kratos applications the case needs can be imported before it starts, and **Run** asks the configured Python first, refusing with the missing applications named. MPM and DEM are not provided, nor are GiD's Dam, GeoMechanics, PFEM and Stent apps.
:::

## Material presets

A material preset is a **set of parameter values with a source**, not a constitutive law. The law still decides which variables exist and in which units; the preset supplies the numbers and says where they came from, at what reference conditions.

The Materials form carries a **searchable catalog**, filtered to the constitutive law of the row you are adding. About sixty-five rows ship with the extension, each with its units, reference conditions and a citation:

| Family | Fits | Rows |
|---|---|---|
| Fluids | `Newtonian3DLaw` / `2DLaw` | water at 20/40/60/80 °C, seawater, glycerol, ethanol, mercury, dry air at 0/20/40 °C |
| Structural solids | `LinearElastic3DLaw`, plane strain, plane stress | structural steel, reinforcing steel and stainless steel (Eurocodes), ductile iron, aluminium (EN 1999, 6061-T6, 7075-T6, 2024-T3), Ti-6Al-4V, Inconel 718, copper, magnesium AZ31B, concrete C25/30 · C30/37 · C40/50, softwood C24 and glulam GL24h, soda-lime glass, PMMA |
| Thermal | convection-diffusion material | water, air, aluminium, copper, iron, carbon and stainless steel, titanium, nickel, brass, concrete, glass |
| Roughness | shallow-water Manning | concrete finishes, excavated earth, natural streams, floodplain grass and crops (Chow, *Open-Channel Hydraulics*) |
| Kratos GiD defaults | all of the above | the materials the [Kratos GiD interface](https://github.com/KratosMultiphysics/GiDInterface) offers (steel, aluminium, dam concrete and soil, sand, water, air, gold, grass…), for cases moving over from GiD |

Structural rows are quoted the way their source prints them (`E = 210 GPa`) and converted to the law's Pa on apply. A structural row carries **density, Young's modulus and Poisson's ratio only**: the thickness of a plane law belongs to the model and is left alone, and yield stress, hardening or thermal expansion are not part of a linear-elastic law, so they are not carried. Two caveats are written into the rows themselves: timber is orthotropic and is offered only as an *isotropic* approximation, and the GiD defaults are the Kratos team's tutorial numbers, not handbook values (steel there is 206.9 GPa, against 210 GPa in EN 1993-1-1). Two GiD rows are left out on purpose — rubber, whose Poisson ratio of 0.5 is singular for a linear-elastic law, and the GeoMechanics "Dirt"/"Sand" entries, which are copies of steel and aluminium.

Choose a preset, choose a law and a SubModelPart, and press **+**. The water and air rows at 20 °C quote *kinematic* viscosity rather than dynamic, so the extension derives **μ = ρ·ν** — the status line shows the multiplication, and the material row then reads with the preset's name, source and reference conditions. This happens **exactly once per application**: applying the same preset again replaces the value rather than compounding it, and a preset that quotes μ directly is used as given.

- **A preset names the laws it fits.** It is refused — not partly applied — on a law it does not declare, so a fluid density can never half-fill a structural material.
- **Units convert, or the preset does not apply.** `g/cm³`, `kg/L`, `cP`, `mPa·s`, `cSt`, `mm²/s`, `GPa`, `MPa`, `psi`, `mm` and more are recognised in both directions. A pair that is not the same physical quantity (a density into a viscosity field) is refused with a reason rather than passed through, and a value whose unit cannot be established on either side is only accepted as an exact match.
- **Your own rows** live as JSON in the workspace — `.kratos/materials/*.json` by default, or wherever `kratos.materials.extraPaths` points. A file holds one preset or `{"version": 1, "presets": [ … ]}`. **import presets…** copies a file in; **save as preset** on a material row writes one out from the values on screen; and a row can be exported to share. A file that cannot be read is reported in the form rather than silently ignored, and a row with no `source` is rejected — a catalog entry that cannot cite anything is not an entry.

```json
{
  "version": 1,
  "presets": [
    {
      "id": "engine-oil-40c",
      "name": "Engine oil (40 °C)",
      "laws": ["newtonian_3d"],
      "values": { "DENSITY": 876, "KINEMATIC_VISCOSITY": 1e-4 },
      "units": { "DENSITY": "kg/m³", "KINEMATIC_VISCOSITY": "m²/s" },
      "reference": { "temperature": 40, "temperatureUnit": "C" },
      "source": { "name": "ISO 3448 VG 100", "version": "1992" }
    }
  ]
}
```

- **Each case keeps a snapshot.** Applying a preset copies the resolved values plus the source, version and reference conditions into `<mesh>.kratoscase.json`. Editing the material afterwards changes the case, never the snapshot; editing or deleting the library file never rewrites a case that already used it. When the library row has since changed, the material says which variables differ and offers an explicit **re-apply** — it never happens on its own. `Save problem…` and the MCP `problem_pack` carry the snapshot with the case, so a shared problem arrives with its provenance intact.
- **A material that cannot mean anything will not generate.** An undeclared law, a preset paired with a law it does not fit, and a non-positive density, viscosity or Young's modulus are reported in the row and refused by **Generate** (and by `case_validate` headlessly), instead of being written out for Kratos to fail on. A physically impossible Poisson ratio stays a warning.

6. Under **Output (VTK)**, choose the file format, output cadence and the nodal variables to write. A structural case with contact pairs offers the mortar results (`AUGMENTED_NORMAL_CONTACT_PRESSURE`, `WEIGHTED_GAP`, …) as one-click additions to the nodal list (see [Contact](./contact)).
7. If the solver needs a setting the form does not offer, open **Additional settings** — the last card of the Solution stage — and write a JSON object for the document it belongs in (see [Additional settings](#additional-settings)).
8. **Generate case files** — the generated `ProjectParameters.json` opens for inspection. Warnings (e.g. an assignment referencing a SubModelPart that no longer exists) surface as notifications.

**Preflight.** Under the Run buttons, a **Preflight** card re-checks the case as you edit it or as the mesh changes. A dry run of Generate supplies its errors (so a case with no error generates), and on top it lists, most severe first:

- **Errors** — a SubModelPart that is not in the mesh, a condition the problemtype does not declare, and everything Generate refuses on (unusable material values, bad time stepping, a missing coupled-domain interface, an unusable contact pair or option).
- **Warnings** — a computing part with no material, a material that sits off the computing parts, an assigned SubModelPart that is empty or has none of the entities its condition acts on, Properties ids the mesh does not define, and mesh-wide quality problems (bad-band metrics, inconsistently wound or zero-area surface faces).
- **Notes** — empty or unused SubModelParts, isolated nodes, defined-but-unused Properties.

A row that names a SubModelPart is clickable and frames that part in the viewport. Quality checks are skipped above 50 000 cells in the sidebar (the Quality panel still gives the full report). Headlessly, `case_validate` returns the same findings.

A `condition-shared-nodes` warning (two conditions fixing the same variable on shared nodes) also marks the two assignment cards themselves: each badge names the other condition and SubModelPart, both processes' positions in the generated process list, which one wins (or that both fix the same value) and how many nodes they share. Clicking a badge selects all shared nodes in the viewport. The badges are drawn from the finding's data after the cards render, so they never interrupt an edit, and the next report after fixing or removing an assignment clears them.

## Additional settings

The **Additional settings** card, collapsed at the bottom of the Solution stage, holds one raw JSON box per solver document the problemtype writes: `ProjectParameters.json` for a single-physics problemtype, and one box for each participant document of a coupled one (CoSimulation: `ProjectParametersCoSim.json`, `ProjectParametersCFD.json`, `ProjectParametersCSM.json`). It exists for what the form does not declare — a linear-solver factory option, a process a newer Kratos version added, a flag the GiD writer omits.

- **The patch is merged last.** It is applied after the form, the conditions, the materials, the output settings and every problemtype hook, with [RFC 7386 JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7386) rules: objects merge key by key, an array or scalar replaces what was there, and `null` removes a key. The materials files and the generated driver are never touched.
- **The text is the case.** A half-typed value is stored as typed in `<name>.kratoscase.json`, so reopening the case shows exactly what was written. An empty box is not an entry: Generate produces a byte-identical document to a case without the card, asserted for every built-in.
- **A bad box refuses Generate.** Invalid JSON, a value that is not an object, or the keys `__proto__`, `constructor` and `prototype` are reported in the box with their line and column, and Generate writes nothing until it is fixed. An entry naming a document the problemtype does not write is refused with the valid names listed.
- **Preflight lists what the patch changes.** Each added path is an information row (`Additional settings add \`solver_settings.echo_level\` = 0 to \`ProjectParameters.json\``); a path the form already writes — including one the patch removes — is a warning, because the patch wins. The row names the document path, not the sidebar field, since the generator keeps no path-to-field map. `case_validate` returns the same overridden paths as `overrides`, one per document and path with its `set`/`remove` action.
- **Applications are checked after the merge.** The required-applications scan reads the patched documents, so a linear solver or process the patch names is import-checked like one the form writes. A key Kratos itself rejects is the solver's error at run time, not Generate's.
- **The patch is evidence.** It is part of the case state, so `kkss-preparation-v1.json` records it under `settings` (and its hash in `settingsRevision`), `effectiveParameters` holds the merged primary document, and `case_compare` reports a changed patch as a setting difference under `additionalSettings.<document>`.

```json
{
  "solver_settings": {
    "linear_solver_settings": {
      "solver_type": "amgcl",
      "tolerance": 1e-10
    }
  }
}
```

A coupled problemtype declares its documents with `solverDocuments` (see [Authoring Problemtypes](./problemtype-authoring#coupled-problemtypes-domains)); a case naming any other document is refused rather than silently ignored.

## Material tables: plot, drag to edit, preview

A law variable that holds a table (the temperature-dependent viscosity's `T,mu; …` text) edits as a grid **and** as a plot beneath it, with the table's own variables on the axes. The two are one table: typing in the grid moves the points, and dragging a point rewrites the grid and the saved case.

- **Drag** a point to move it. The input column must increase (Kratos interpolates the table in order), so a point stops before its neighbours; the output is free. The axes are held still while you drag and re-fit when you let go.
- **Keyboard**: tab to a point, then the arrow keys nudge it (Shift for ten times the step) and **Delete** removes it. The readout under the plot names the values.
- **Double-click** empty space inside the plot to add a point at that position, in input order. A second point at an input that already has one is refused, because a table cannot give two outputs for one input.
- A row that does not parse stays in the grid, flagged, but is not drawn; with fewer than two drawable rows the plot shows a hint instead of an empty frame. Values written back are rounded to six significant digits so a drag leaves tidy text.

**Preview tables** (on the Materials form, when a material has a table) plots every table of the case on screen in the Scientific plots workspace, before anything is generated — zoom, hover and PNG/CSV export included. The command **Kratos MDPA: Preview Material Tables** does the same for any Kratos materials JSON file: run it from the palette on the open file (or pick one), or right-click a `*material*.json` file in the Explorer or editor. Tables that share an input and output variable share a chart, one line per table; a file with several variable pairs opens one chart each (it asks which when there are more than four). A malformed table or row is skipped with a note and never stops the others, a table whose inputs do not increase is drawn as written and flagged, and no unit is claimed because a materials file declares none.

## Time-dependent values: functions and tables

A boundary value or load modulus can vary over time without editing the generated JSON. Three forms per field, resolved or passed through at Generate (item 56):

- **A constant**, as always — including item 27's units (`10[mm]`) and case parameters (`L/2`).
- **A function of `x`, `y`, `z`, `t`** on the fields that accept one (`problemtype_describe`'s `temporalFields` marks them; the form's tooltip says so). Type it straight into the field — `2e3*t/10`, `0.1214*(1-cos(0.1*pi*t))` — and it is passed through as the string Kratos' own parser evaluates, unit literals rewritten into the field's unit (`2[kN]*t` becomes `(2000)*t`). A small curve under the input previews the function over the case's time span at `x = y = z = 0`, and Generate checks it is finite at `t = 0` and at the end time (a singular instant is a warning, not a refusal). A function may not reference the case parameters — Kratos sees only `x, y, z, t` — and a case parameter named `x`, `y`, `z` or `t` shadows the solver's variable, resolving to a constant like any other.
- **A time table** on the fields whose process reads one — the nodal value processes (`AssignScalarVariableProcess` and the per-component vector form): displacement/rotation/initial-velocity components, fixed temperature, initial water level, and the like. The field's **Table…** button opens a grid of `time,value` rows (the value column in the field's unit, time in seconds) with the same drag-to-edit plot the material tables use; **Import CSV…** reads a two-column file. The table is written as Kratos' `{name: "csv_table", filename, …}` value beside a generated CSV, so the case folder carries the data and an isolated run regenerates it in its own workspace. A time column that does not strictly increase is refused by row; a table that ends before the case warns that Kratos holds the last value from there.

A real structural static solve confirms both time-dependent forms: a point load with modulus `1000*t` produces a tip displacement history linear in time, and a displacement written as a `csv_table` is read from its generated CSV and followed at every step.

Every process does not take every form: the load processes Kratos drives through a modulus (`assign_vector_by_direction_to_condition_process`, the fluid inlet) take a constant or a function but **no table**, and Kratos' scalar field process (a pressure or flux on conditions) parses a function only. A table typed on such a field is refused by name before anything is generated, with the reason. The moving load takes a function for its travel velocity; its load vector is composed from the numeric modulus and direction.

## Initial conditions from a field

An initial condition (`Initial temperature`, `Initial velocity`, … — `interval: INITIAL`) is constant per SubModelPart by default, and item 29's restart carries a whole state or nothing. The middle case — a temperature distribution from a previous thermal result, a velocity field from a coarser mesh, a prestress from a formula — takes three forms (item 58, no-solver half):

- **A constant**, as before, including units and case parameters.
- **An expression in `x`, `y`, `z`** (and `t`, read at `t = 0`): every initial field is `temporal`, so item 56's pass-through applies unchanged — type `300+10*x` and it rides as the Kratos function the solver parses, with the same finiteness check.
- **A field source** `{"fieldSource": {"file", "field", "match": "same"|"spatial"}}` on the value: a Nodal field of a result file. `same` copies by node id (the same mesh); `spatial` samples pointwise at this mesh's nodes (exact on linear fields). A vector takes one whole-vector source; a scalar from a vector names its `component`; `maxUnmatchedFraction` (default 0.05) refuses a source that leaves more of the part uncovered, naming the fraction.

The sidebar's **From field…** button on initial values opens the file/field/match form (**Constant…** reverses it). At Generate the sampled values are written as NodalData in the case's own input (`<stem>_case.mdpa` is forced even for an `.mdpa` source; the user's file is never touched), the Assign processes for those assignments are omitted, the source SHA-256 joins the preparation record (`fieldSources`) so a changed source is detectable, and the run never reads the source again. `case_validate` reports per-assignment coverage; a missing file, an unknown field (naming the available Nodal variables) or an uncovered part refuses by name. Coupled problemtypes are refused for now (one mesh per domain has no single case model to write into). The boundary-value route is verified through a real fluid-to-structural solve: mapping the `PRESSURE` field of the cylinder fluid tutorial result onto a structural **Surface pressure** writes `POSITIVE_FACE_PRESSURE` NodalData (120/120 interface nodes, no Assign load process) and the structural reaction sum `(6.082829, -0.002195) N` matches the fluid interface resultant force `(6.082821, -0.002196) N` to `1.3e-6`; shifting the structural mesh off the source makes `case_generate` refuse `leaves 120/120 nodes uncovered (100.0% exceeds the allowed 5.0%)`.

## Showing conditions on the model, and previewing a value

Before solving, the Conditions card's **Show conditions on model** toggle draws the assigned conditions: support markers on fixed parts, arrows for point/line loads and surface pressures scaled by magnitude, a gravity arrow, and inlet/outlet markers — never pickable, hidden with their SubModelPart, and gone the moment the toggle is off (toggling changes no case file). Each condition card's **Preview** button evaluates the value it will write — constant, expression in x/y/z/t, or time table — per node or per face at the case end time and shows it as a derived contour field, so a hydrostatic pressure's gradient (or a ramp that never arrives) is visible before a run. Display only; the preview is dropped with the next frame.

## Springs, point masses, rigid links (structural)

Three conditions synthesize their Kratos entities into the case mesh at Generate (roadmap item 95; the ordinary mesh rarely carries them), each into a sibling part beside the assigned one:

- **Spring** — stiffness (and optional damping, rotational stiffness/damping) per direction. With a **Partner part**, one `SpringDamperElement` per node pair (by order; a count mismatch warns and stops at the shorter side). Without one, springs run to a synthesized ground node fixed by a `DISPLACEMENT` NodalData row; the real structural solve confirms its added stiffness matches the parallel-spring relation and keeps that ground node at zero displacement. A spring also enables ROTATION DOFs in the generated solver settings (with fixed ground ROTATION rows) because Kratos' `SpringDamperElement` checks them even for translation-only stiffness.
- **Point mass** — `NodalConcentratedElement` per node with `NODAL_MASS` (and optional `NODAL_INERTIA`).
- **Rigid link** — each node of the part follows the master part's node (same order) through `LinearMasterSlaveConstraint` rows: displacement always, rotation rows when the formulation carries ROTATION dofs. The master must be a different part; a real solve confirms a point load applied across a gap reaches the slaved node and its master identically. Generate assigns these element constants through Kratos' `assign_*_variable_to_elements_process` entries and reserves property ids above the materials' own, since the elements read the constants from element data rather than Properties.

A **Centrifugal load** condition (item 98) writes ω²·r about the chosen axis through the origin as per-component functions on `VOLUME_ACCELERATION`. Generation refuses, by name: zero spring stiffness, non-positive mass, and a rigid link whose master is the slave part itself. The spring-to-ground stiffness, point-mass dynamic response and rigid-link load across a gap are verified through real structural solves (`scripts/verify-structural/run.mjs`); the rotating-disc stress is verified too: a 32×8 plane-stress annulus at ω = 10 rad/s reads first-ring radial stress 107809 Pa against the 106159 Pa closed form (1.55 % mesh error) and hoop stresses within 0.85 %.

**Cyclic symmetry** (item 99) ties a sector's slave cut face to its master cut rotated by the sector angle about the chosen axis: nodes pair by rotated position (within the stated tolerance; any unmatched node refuses the link by name with the count), and `LinearMasterSlaveConstraint` rows carry `u_slave = R·u_master` per component — rotation rows too on ROTATION-dof formulations. Author the sector, then open its result with **Sector repeat** (item 24) to see the full ring. The pinned application has no dedicated cyclic process; the sector hoop-stress run against a full ring is verified (`scripts/verify-structural/run.mjs`): a 45° (1/8) sector under 1000 Pa inner pressure reproduces the full ring's layer hoop stress to `3.1e-8` relative and the Lamé solution within 0.47 %. Because Kratos 10.4.2's MDPA reader reconstructs mixed-variable multi-master constraint rows with the wrong master variables, Generate writes `kkss_linear_constraints.py` and a `LinearConstraintRepairProcess` that recreates the exact linear rows at initialize before the solver assembles them; same-variable blocks keep the ordinary MDPA path.

**Rayleigh damping and time stepping (structural dynamic analyses):** the dynamic group's **Compute α, β** helper takes two frequencies and a damping ratio and fills **Rayleigh α (mass)** and **Rayleigh β (stiffness)** with coefficients exact at both frequencies (under-damped between, over-damped outside). A dynamic analysis may also set a **Time-step table** of `time,dt` pairs, written as `time_stepping.time_step_table` and replacing the fixed step; a real Newmark cantilever solve confirms a released mode decays at the damping ratio supplied to the helper.

**Base excitation / shake table** (item 110): on the fixed supports, assign **Base excitation** (axis, amplitude in g or m/s², frequency range and points). Generation emits per-node inertial loads −m·a as `POINT_LOAD` values on a sibling part (lumped masses from element volumes × density — refused by name without one) and turns the frequency range into the sweep's time stepping (the modal strategy reads TIME as frequency; the stage starts one step early, `ω_min − Δω`, so Kratos's first solved step lands on `frequencyMin` and all `points` frames are written). Damping must be set (Rayleigh α/β) — undamped peaks are unbounded and Generate refuses. Read the sweep back with the `mesh_frequency_response` tool or the `frequencyResponse` plot preset: peak displacement/acceleration (and von Mises amplitude with a supplied layout) against frequency on log–log axes, with nearest-eigenvalue annotation. The pinned solver takes force loads, not imposed accelerations — the inertial load *is* the authoring route. The cantilever run is verified (`scripts/verify-structural/run.mjs`): f1 = 10.8096 Hz with first-bending mass fraction 0.6150; with 2 % Rayleigh damping the 120-frame sweep peaks at 10.8 Hz (within the 0.1 Hz step) with amplification 25.35 against the theoretical 25 (1.4 % error), and the 0.1 Hz displacement 0.00033506 m matches the static tip 0.00033427 m within 0.23 %.

**Laminate shells** (item 96): the structural material picker gains **Laminate** (shell formulations): a ply table — one row per ply, `thickness,angle,E1,E2,nu12,G12`, separated by `;` — from which Generate writes the composite law's layer vectors (z from the bottom face, one Euler angle per ply), the summed `THICKNESS`, and one anisotropic sub-property per ply, with `sub_properties` beside `Material` in the materials document, `EULER_ANGLES`/`ISOTROPIC_ANISOTROPIC_YIELD_RATIO` and a nested plane-stress law per ply, and a top-level `POISSON_RATIO` from the first ply for CSDSG3's shear correction; a flat z = 0 shell mesh resolves as 3D, and laminate cases omit the default `VON_MISES_STRESS` VTK extrapolation (the pinned composite law segfaults there). Renderer display still reads the total thickness (item 59). A real 4×4 flat quad `[0/90]s` plate under 100 kN/m edge load matches CLT mid-plane strains to `1.6e-8` (εx) and `5.7e-8` (εy); loaded to Xt = 750 MPa, the 0° ply's maximum-stress failure index reads `1.00000002` (Tsai–Wu 1.123 and reserve 0.924 because the cross-ply constraint leaves a 14.4 MPa transverse stress). After a solve, the `plyFailure` op (`mesh_transform`) derives per-ply max-stress and Tsai–Wu indices plus reserve factors from a stress tensor field — strengths always supplied per ply, never inferred.

**DEM particles** (item 69, increment 2): the **DEM (particles)** problemtype authors a discrete-element case. Seed a volume part with the `particleSeed` operation (or open a mesh that already carries spheres), assign it **Particles** with a sphere material, assign surface parts **Wall** with a wall material (and pre-placed one-node cluster elements **Clusters** with a cluster material whose shape is picked from the built-in library — or a custom `.clu` file of your own, copied beside the case under its file name), and set gravity, time stepping, the contact law and friction/restitution once for every material pair. Generate writes the flat `ProjectParametersDEM.json`, the DEM materials file (deduplicated materials, pair relations, assignation table), and the split mesh files the DEM stage reads: `<stem>DEM.mdpa` (spheres as `SphericParticle3D` with nodal `RADIUS`; background cells beside the seeded spheres are dropped), `<stem>DEM_FEM_boundary.mdpa` (wall surfaces as `RigidFace*` conditions) and `<stem>DEM_Inlet.mdpa` (one injector node per **Inlet** part with its velocity, radius, particle count, time window and distribution stamped as `SubModelPartData`; the part needs a sphere material, shared with the spheres), and `<stem>DEM_Clusters.mdpa` (pre-placed clusters as `Cluster3D` elements). A missing DEMApplication is reported before generation. An inlet can also inject a built-in or custom cluster shape instead of spheres (its `.clu` is written beside the case; a missing custom file refuses generation naming the path). Bonded/damage particles are not yet authored; the solver acceptance run remains pending.

**MPM material points** (item 69, MPM increment 1): the **MPM (material point)** problemtype authors a material-point case on a background grid. Assign the material body **Body** (its elements carry the `MPMUpdatedLagrangian*` names) with a linear-elastic, hyperelastic Neo-Hookean, disp-Newtonian fluid or Mohr-Coulomb plastic material — perfectly plastic or strain-softening, whose residual parameters default to the peaks (no softening until you lower them); all gated by the axisymmetric/UP modes like the linear set — `MATERIAL_POINTS_PER_ELEMENT` sets how many points the solver generates inside each body element, so no particle seeding step is needed — assign the background mesh **Grid**, and prescribe displacements, conforming slip boundaries (friction coefficient + tangential penalty, frictionless at zero) and particle loads on grid parts (all three target the `Background_Grid` root and slice into the grid file). Generate writes the two split files the solver reads (`<stem>_Body.mdpa`, read into `Initial_MPM_Material`, whose name the materials carry; `<stem>_Grid.mdpa`), the standard document with grid/body import settings, and gravity as its own process list. **Coupling Dirichlet/Neumann** conditions impose a displacement or force on the material points of the same-named (leaf name) body part — penalty, Lagrange or perturbed-Lagrange imposition for Dirichlet — and generation refuses an unpaired interface part or a missing penalty coefficient by name. **Particle Dirichlet** imposes the same parameter family directly on the points inside a grid part (constrained "slip" is the particle-based slip boundary). Two formulation modes complete the form: **Axisymmetric (2D)** (axisymmetric law, `Axisymmetry` element names on the body) and **Pressure dofs (UP)** (hyperelastic UP laws + `ppp`/`none` stabilization) — laws gate by mode, so a mismatched assignment is refused by name; axisymmetric+UP together is refused (no registered law). The solver acceptance run remains pending.

## Still-air convection (thermal face)

The thermal face condition's **Still air** mode (with Add ambient convection on) replaces the guessed constant coefficient with natural-convection correlations (roadmap item 108): Churchill–Chu on vertical faces (Ra scaled by cos tilt), plate correlations (0.54/0.15 hot-up, 0.52 hot-down) on horizontal ones, air properties at the film temperature. A generated `kkss_still_air.py` process beside the case classifies the part's faces (characteristic length A/P horizontal, height along gravity vertical), blends the classes by area — one coefficient per property set, stated — and updates `CONVECTION_COEFFICIENT` from the part's mean temperature each step. The coefficient field is the initial value. **Thermal contact resistance** (item 109, thin-layer route — the pinned application has no contact/mortar condition): assign **Contact resistance** to one part with the touching partner part, a layer thickness and the resistance in K·m²/W. Generation duplicates the partner's interface nodes, extrudes a layer of cells between the shared faces (geometry grows by the thickness), and writes the layer's material row with conductivity k = thickness / resistance — no hand-assigned layer material. Parts that share no coincident faces are refused by name; the series-conduction solver run remains pending.

## Thermo-mechanical one-way (structural)

A structural case can take a nodal temperature and turn it into thermal strain (roadmap item 68, one-way half). Pick a **Thermal** material law — `ThermalElasticIsotropic3D`, `ThermalLinearPlaneStrain` or `ThermalLinearPlaneStress` (`ConstitutiveLawsApplication`), offered for the same solid/shell formulations as the elastic laws — and set **THERMAL_EXPANSION_COEFFICIENT** and **REFERENCE_TEMPERATURE** in the material card. Assign **Temperature** (Initial conditions branch): a constant, an expression, or **From field…** a `TEMPERATURE` field of a thermal result (item 92's sampled NodalData); the driver declares the `TEMPERATURE` variable before the mesh is read (the structural solver never adds it). The law subtracts α·(T − T_ref) from every normal strain at the Gauss points ((1+ν) factor in plane strain). Generate refuses, by name: a thermal law with no Temperature assignment, a negative expansion coefficient, and thermal laws under eigenvalue/harmonic analyses. The two-way half is the **Thermo-Mechanical** problemtype (roadmap item 68): both domains read the one shared case mesh — the solver clones it into `ThermalModelPart` on shared nodes — with a Thermal law on the structure side, and Generate refuses a plain elastic law by name because it would silently decouple the thermal strain. A solver-verified closed-form run (free bar αΔT; clamped −EαΔT) is still pending — the generated files are the check until a run proves them.

## Element types and the case mesh

Kratos solvers expect specific element/condition block names in the mdpa, and your mesh may be named for different physics (or come from a generic mesher). Each problemtype declares what its solver needs, and **Generate checks the mesh**: when any block name differs, a renamed copy **`<name>_case.mdpa`** is written next to the original (which stays untouched) and `model_import_settings.input_filename` points at it. A notification lists the renames; `Properties` blocks are preserved verbatim.

- **Structural** has no solver-side element replacement, so concrete names are required: the **Element formulation** field picks one of the solid (small/total/updated Lagrangian, mixed, OSS, Q1P0, SPRISM, axisymmetric), beam, truss and cable, shell and membrane, or discrete point/line/surface-mass, spring and bushing formulations, and each names exactly the block shapes Kratos registers for it. The **material law** picker only offers the laws written for the chosen formulation: linear elastic (2D/3D solid, axisymmetric, beam, truss and cable, shell, membrane, point mass, spring, bushing, line and surface mass) plus the `ConstitutiveLawsApplication` hyperelastic, plasticity (isotropic, kinematic, finite-strain, J2), damage and viscous laws for solids and shells — factory laws write their `law_type`/`yield_surface`/`plastic_potential` keys and pull the application into the driver's requirements. Generate refuses a mesh block the formulation has no element for instead of inventing a Kratos type. Surface/line condition blocks become `SurfaceLoadCondition3D3N` / `LineLoadCondition2D2N`. **Point, moment and moving loads** need no condition blocks in the mesh: assigning them re-emits the part's nodes (or line entities) as `PointLoadCondition` / `MovingLoadCondition` blocks in a sibling SubModelPart that the process targets — a moving load travels along the part's lines at its velocity from its origin. **Analyses** cover static, implicit and explicit dynamics (central-differences or multi-stage, no system solve), eigenvalues (choosable eigensolver, optional modal decomposition and mass normalization — all needing `LinearSolversApplication`) and harmonic response: modal superposition for the regular loads, or a direct complex solve over the assigned real (`Point load`) and imaginary (`Imaginary point load`) load parts (needs `LinearSolversApplication` for `pardiso_lu_complex`).
- **Fluid** (and its variants), **Convection-Diffusion**, **Potential Flow** and **Shallow Water** solvers replace elements internally, so their meshes get *generic* names (`Element3D4N`, `WallCondition3D3N`, `SurfaceCondition3D3N`, `LineCondition2D2N`).
- Point (single-node) condition blocks are never renamed — their names are load-specific (e.g. `PointLoadCondition3D1N`).

If the mesh already matches, no copy is made and the case points at the original mdpa. (That conditional applies to `.mdpa` sources only: any other format is always converted, so a `.vtu` or `.msh` source gets a `<name>_case.mdpa` even when no block needed renaming. A converted mesh carries no verbatim `Properties` — like every other foreign-format export — and a source with no SubModelParts produces a case with nothing to attach conditions or materials to, which Generate reports as a warning.)

## Run and watch results

**Run case** re-generates the files and opens a terminal named `Kratos: <case>` with the configured environment, running `python MainKratos.py` in the case directory. The solver's output streams in the terminal; `Ctrl+C` interrupts it.

**Open results** opens the first file in `vtk_output/` with the VTK preview. Because the preview watches its folder, the timeline grows automatically as the solver writes more steps — you can watch the solution evolve while it runs.

All three actions are also available from the Command Palette: **Kratos Case: Generate Case Files**, **Kratos Case: Run Case**, **Kratos Case: Open Results**.

## Verifying the fluid cases against a solver

`scripts/verify-fluid/run.mjs` runs one small case per fluid family through the same `caseRun` path the sidebar uses — generate, launch, `case_status` — and reports pass/fail/skip per family:

```
node scripts/verify-fluid/run.mjs --list
node scripts/verify-fluid/run.mjs --install ~/src/Kratos/bin/Release --timeout 180
```

The families are the monolithic, fractional-step, Stokes and weakly compressible Fluid formulations, the embedded and two-fluids cases, the three RANS turbulence models on a channel, and the wind-tunnel sphere on the wizard's mesh. Each uses a tiny mesh and a few steps: a smoke run proving the generated `ProjectParameters.json`, materials and `MainKratos.py` are accepted and run to completion, not a physics benchmark. A family whose Kratos applications are not installed is skipped with the missing names (exit 0); a family that fails exits 1 with the log; no Kratos at all exits 2. The report is written to `verify-fluid.json` in the output directory.

Two upstream Kratos bugs surfaced through the harness. Monolithic BDF2 with a classic element (plain QSVMS/DVMS/VMS/FIC) segfaults stock Kratos, so the Fluid default time scheme is Bossak (Kratos' own solver default); the monolithic family runs plain QSVMS with Bossak, and the weakly compressible family (whose element integrates in time) keeps BDF2. The serial two-fluids wrapper used to name a module Kratos does not ship (`navier_stokes_two_fluid_solver`; only the plural exists), so the build this repository was tested against carries a one-file alias re-exporting the plural module — local to the build, documented here, to be removed when upstream fixes the wrapper. **As of Kratos 10.4.2 the wrapper is fixed: the two-fluids family runs without the alias**, so the alias is no longer needed and the family now reports that the bug it watched did not occur. Both are reported instead of worked around in the generator: `solver_type: "TwoFluids"` and the BDF2 option stay exactly what Kratos' own tests use.

**The wall y+ needs the solver's reactions.** The wall y+ monitor is computed from the wall's `REACTION`, so a case that assigns it turns `compute_reactions` on for the solver — without them the y+ process reads a variable nobody wrote and the run dies in the first time step. The y+ itself is a **condition** variable in Kratos (it is computed per wall face, from that face's parent element), so it is written by a second, condition-typed VTK output on the wall's own part — a file beside the volume output, holding the wall's faces. Asking the volume output for the y+ as nodal data writes a column of zeros, because the nodes never carry it. A SubModelPart whose node list does not cover the nodes its conditions use makes that condition output crash Kratos, so a wall part must list every node its conditions touch.

## Verifying the structural cases against a solver

`scripts/verify-structural/run.mjs` runs generated structural cases through the same `caseRun` path and checks the roadmap acceptance items:

```
node scripts/verify-structural/run.mjs --list
node scripts/verify-structural/run.mjs --install ~/src/Kratos/bin/Release --timeout 180
```

Item 56 runs a static point-load ramp and a `csv_table` displacement; item 89 solves a cantilever eigenvalue problem with mass-normalised eigenvectors and reads its modal mass through `case_modes`; item 92 maps the fluid cylinder tutorial's pressure onto a structural surface pressure and checks the resultant force and the uncovered-source refusal; item 95 checks a spring to ground, a point mass and a rigid link across a gap; item 96 matches a flat `[0/90]s` laminate plate to CLT and checks a ply at strength reads failure index 1; item 98 checks the rotating annulus radial and hoop stresses against the closed form; item 99 compares a 45° cyclic sector with the full ring and the Lamé solution; item 103 releases a cantilever with an initial velocity and fits its damping ratio from the tip-displacement peaks; item 107 checks the stress-error patch test, two-material interface and plate-with-hole refinements; item 110 runs the 2 % damped shake-table sweep and checks its peak frequency, amplification and static limit. It needs `StructuralMechanicsApplication`, `LinearSolversApplication` and `FluidDynamicsApplication`, prints PASS/FAIL per check, writes `verify-structural.json` to the output directory, and exits 2 when the Kratos environment is unusable.

## Notes

- Process `model_part_name`s are derived as `<RootModelPart>.<SubModelPart.Path.With.Dots>` — e.g. assigning to `Parts/Solid` in the Structural problemtype produces `Structure.Parts.Solid`.
- Materials use Kratos' `ReadMaterialsUtility`, which assigns properties per SubModelPart — the `properties_id`s in the materials file do **not** need to match the property ids inside the mdpa.
- Solver settings mirror what the [GiD interface](https://github.com/KratosMultiphysics/GiDInterface) writes for the same problems, so cases behave the same either way.
- Need physics the built-ins don't cover? [Author your own problemtype](./problemtype-authoring) in JavaScript or [Python](./problemtype-python). Faithful Python ports of all five built-ins ship as copyable examples in [`example/problemtypes/`](https://github.com/loumalouomega/VSCode-MDPA-Preview/tree/master/example/problemtypes).

## Fluid formulations, monitors and periodic boundaries

The **Fluid Dynamics** problemtype exposes every formulation `FluidDynamicsApplication`'s solvers build, each writing only the keys that formulation validates:

- **Monolithic** elements: Quasi-static VMS (optionally integrating in time inside the element), Dynamic VMS, FIC (with its beta), the legacy VMS (with Herschel-Bulkley power-law parameters for non-Newtonian fluids), weakly compressible (with the speed of sound), axisymmetric (2D only) and P2-P1 continuous (quadratic meshes). Bossak takes its alpha; Kratos' defaults (alpha −0.3, FIC beta 0.8) are not written.
- **Stokes** (monolithic, linear, optionally forced steady) and **Fractional step** (time order, slip conditions on the skin).
- **Non-Newtonian laws** in the material form — `Bingham3DLaw`/`Bingham2DLaw` and `HerschelBulkley3DLaw` — offered to the monolithic strategy.
- **Periodic boundary**: assign it to the slave boundary, name the master and the translation, and turn on *Periodic boundaries*; Generate refuses a pair left half set up. **The translation runs from the master to the slave** (master + translation = slave), for the Fluid and the RANS process alike. Generate checks it on the mesh: every slave node must have a master node at that distance, and a pair that does not match is refused naming the part, with a note when reversing the direction would match. This matters because Kratos does not complain: a mismatched pair creates zero constraints and the run finishes as an ordinary, unperiodic solve.
- **Monitors** (category *Other*): *Forces and moments on a body*, *Aerodynamic coefficients* (reference area, chord and dynamic pressure), *Pressure coefficient* and *Wall y+*. They are processes on the wall part and stay out of `skin_parts`; the pressure coefficient (a nodal variable) is added to the volume output automatically, while the wall y+ (a condition variable, computed per wall face) gets its own condition-typed output on the wall's part — a file beside the volume output — and turns `compute_reactions` on.
- **Integration-point statistics** (category *Other*, on the fluid volume): samples an *Average*, *Variance* or *Third-order moment* of a variable at the integration points over time and writes it to a file, with the exact keys `IntegrationPointStatisticsProcess` validates (`model_part_name`, `output_file_name`, `dimension`, `start_time`, `statistics`). Entries on one part merge into a single process; a variance or third-order moment needs its average on the same part (a component needs the vector's average), a vector average needs one tag per component (`VELOCITY` tags itself), and one file and start time hold per part — anything else is refused at Generate with the reason. There is deliberately no CFL monitor: Kratos' `ComputeCFLProcess` only implements `Execute()`, which the analysis stage never calls, so such an entry would silently do nothing; the adaptive controller and the time-step estimate above cover the Courant number.
- **Temperature-dependent viscosity** (monolithic only): the *Temperature dependent* 2D/3D laws read the viscosity from a `TEMPERATURE`–`DYNAMIC_VISCOSITY` table in the materials file (one `T,mu` pair per `;`, at least two; the table text is not written as a variable). The Materials form edits the table as a grid — one row per pair, malformed rows flagged in place — and a bad table is refused at Generate with the reason. Set the nodal `TEMPERATURE` with an *Initial temperature* (the law reads the frozen field — no energy equation is solved, so the temperature does not advect).

**Embedded Fluid** offers all four embedded elements (continuous, weakly compressible, Ausas and discontinuous weakly compressible) through the `Embedded` solver, with the speed-of-sound property only where the element reads it. Kratos has no dynamic-Smagorinsky switch in the solver settings (the utility is called from scripts), so large-eddy simulation here means the Dynamic VMS element's dynamic subscales.

## Turbulent flow (RANS)

**Turbulent Flow (RANS)** runs the `RANSApplication`'s `CoupledRANS` solver: the incompressible flow solver (monolithic VMS/QSVMS or fractional step) coupled with a two-equation turbulence model — **k-epsilon**, **k-omega** or **k-omega SST** — and the logarithmic wall function. The Problem data adds a *Turbulence* group: the model, the stabilization, how the wall friction velocity is found, and the free-stream **speed, intensity and length scale**. From those the case derives the initial turbulent kinetic energy `k = 1.5 (I U)²`, the dissipation (`epsilon = Cmu^0.75 k^1.5 / l`, `omega = √k / (Cmu^0.25 l)`) and the eddy viscosity, and gives every *Inlet* the matching intensity and mixing-length processes.

- **The wall.** Assign **Wall (wall function)** to ONE SubModelPart that holds every wall (the RANS wall function is applied once), and give that part the **Wall function** material, which carries the smoothness constant the function reads. Generation refuses a case with no wall, with more than one, or without the material. Keep the first node row at y+ 30–100.
- **Time.** *Steady* (the default) iterates pseudo-time steps until the solver reports convergence; BDF2 and Bossak are transient.
- **Periodic boundaries** use RANS's exact nodal periodic process, which pairs the nodes of the two boundaries one for one. Both parts join the solver's computing model part. The formulation numbers the periodic conditions it creates `k+1 … k+m` (k the conditions of the skin parts, m the slave nodes), so the mesh's own condition ids must not use that range and the largest id must reach `k+m`; otherwise the run stops with "a condition with the same Id already exists". Preflight warns with the exact range (`periodic-condition-ids`); numbering the skin conditions first and the pair's facets above them is enough.
- **Time schemes** follow the flow solver: monolithic takes *Steady* or *Bossak*, fractional step takes *Steady* or *BDF2*; the other pairing is refused at Generate (Kratos rejects it at start).
- The Fluid problemtype's body monitors (forces, coefficients, y+) and gravity carry over.

## Two fluids

**Two Fluids** runs `FluidDynamicsApplication`'s two-fluids solver: an interface that moves with the flow is the zero of the nodal **DISTANCE** field (negative is fluid 1, positive is fluid 2). The mesh must carry that field, or the distance is read from a `.post.res` file. The materials are fixed by the solver: the **first two** material assignments are fluid 1 and fluid 2, in that order, both on the fluid part (generation refuses anything else). The Interface group sets the level-set convection (CFL, sub-steps), the re-initialization, the smoothing and the distance modification; the formulation group adds surface tension (the coefficient is a material property), the mass source and the momentum correction. The **Two-fluids inlet** gives each fluid its own velocity on one inlet, and the **Mass conservation check** reports the volume each fluid gains or loses and can correct the interface.

## Time stepping guidance (fluid)

The Fluid problemtype's **Time stepping** choice is **Fixed step** (the default) or **Adaptive (CFL)**, which writes `automatic_time_step: true` with the target Courant number and the minimum and maximum step (no `time_step`: Kratos' step estimator rejects keys outside its defaults and starts from the minimum). The monolithic time scheme is **Bossak** by default; BDF2 is offered but stock Kratos segfaults on BDF2 with a classic (non-time-integrated) element — its BDF2 scheme reads BDF coefficients the solver only computes for time-integrated elements — so prefer Bossak or the time-integrated QSVMS there (upstream Kratos bug, verified against Kratos master). The emitted keys match Kratos `FluidDynamicsApplication`'s `NavierStokesMonolithicSolver` defaults (`CFL_number`, `minimum_delta_time`, `maximum_delta_time`); a non-positive step, Courant number or bound, or a minimum above the maximum is refused by **Generate** and reported by `case_validate`, and a step outside the adaptive interval warns that Kratos starts at the minimum and clamps the CFL estimate into it. Under the form, a guidance line shows a convective estimate `dt ≈ safety × Courant × h / |U|` from the mesh and the **Reference velocity** field, with the length basis used, the flow-through time and, when an end time and time-based output interval are set, the step count, output-frame count and a rough storage range. When the smallest element is thin, its shortest edge is used and the line says so; a mesh with no measurable elements falls back to bounding-box volume (or diagonal) per node and says so, rather than inventing a cell size. The estimate is guidance only: your entered step is compared with it, never replaced, and it is not a stability guarantee for implicit or diffusive solvers. The reference velocity is used only for the estimate and is not written to ProjectParameters.json. Headlessly, use `case_estimate_timestep`.
