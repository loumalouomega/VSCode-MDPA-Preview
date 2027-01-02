# Beam sections and results


![IPE 200 profile and triangle mesh](images/section-designer.png)

1. Select a nominal profile or set dimensions and choose **Replace profile**. Width is along local z and height along y. The catalogue idealises rolled shapes with straight parallel faces and sharp corners. Use manufacturer's values where certified properties are required.
2. In **Sketch**, choose a Boolean operation and a snap spacing. Click the canvas to place polygon vertices, then close the polygon. For precise rectangles and ellipses, enter the centre and dimensions. Insert replaces overlapping material. Cut removes it. Undo and redo retain the complete material layout.
3. Create or edit materials, then assign them to regions. For reinforcement choose the steel material and supply bar diameter in **Width / Ø**, row centre, pitch and count. Bars must fit in the first region. The RC presets use 16 mm bars with 40 mm centre cover.
4. Refine the mesh and compare shear and torsional stiffness until changes are acceptable. **Save** preserves geometry and materials as section JSON. **DXF** exports closed straight LWPOLYLINE contours in millimetres, with one layer per region, outer boundary first. On import, contours may appear in any order and winding. Each layer starts as one steel material. Within a layer, nested outlines alternate between solid and void. Contours on that layer must not cross or touch. Bonded regions can share a boundary across layers. Check material data before applying.
5. Apply to the beam and regenerate the solver files. Editing a derived scalar independently invalidates the snapshot. Detach first to enter independent values.

## Mechanical model

The solver uses a conforming constrained Delaunay triangulation. It integrates area, first and second moments exactly on each triangle. It uses E-weighted moments about the elastic centroid to recover axial and bending stiffness. The equivalent modulus is EA/A. Density preserves mass per length. Effective shear areas and torsion constant reproduce GA and GJ using the equivalent shear modulus and the first region's Poisson ratio.

The torsion calculation solves for Saint-Venant warping with linear triangles and free boundary traction. The transverse shear calculation uses a minimum-energy equilibrium approximation without Poisson corrections. Shear areas, shear centre and warping depend on mesh spacing. The uncracked linear model assumes a perfect bond. It excludes slip, yielding, cracking and local stress concentrations. Off-axis elastic coupling, significant 3D shear coupling or eccentricity and composite dynamic inertia require other constitutive models. Assignment or generation detects these cases.

## Reading a run

The generated driver records two-node straight Timoshenko members in `beam-results.jsonl` for static and dynamic runs. Open it with **Open results**. The first line holds the section definitions used at solve time. Each later line contains one step. Scalar-only beam assignments support diagrams without section recovery.

![Stress recovery in an uncracked reinforced section](images/section-recovery.png)

- Select a path, step and component. Each diagram uses the sample coordinates saved by the exporter in local element order. Distance runs along the undeformed chain in metres. Branches or reversed connectivity split paths. Gaps at joints preserve jumps. CSV retains the local signs.

  For static two-node CrLinear beams, use a fresh export with the quarter-point exporter. Kratos 10.4.3 reports local FORCE and MOMENT at 25%, 50% and 75% of each element. The exporter reverses 2D Mz to match the Timoshenko convention (positive for sagging under a downward central load on a simply supported beam along +X). Older portal files can contain Gauss coordinates instead. Re-run those cases before comparing stations. Missing resultants are reported with the required outputs.

![Portal frame with the largest sampled moment selected](images/beam-frame.png)

- Read the sign guide below **Diagram** or **Frame**. Local x follows the element from its first node to its second. On the positive x face, positive Vy and Vz act along local +y and +z. Positive N means tension and positive T follows the right-hand rule about +x. In bending alone, positive My stretches the +z side of the elastic centroid and positive Mz stretches the −y side. Frame ribbon offsets show the selected value, not the direction of a physical load.
- In **Frame** and **Displacement**, a gold ring sits just inside the released end of a member. Its label gives the local rotation axis (y, z or both). Inspect a sample in **Diagram** or **Frame** to see its member’s released node IDs. The markers require a static CrLinear export with explicit `releasedAxes` data. A missing marker in an older result does not establish a rigid joint.
- Choose **Frame** to see a signed ribbon on every member of the current step. Teal is positive and orange is negative. The offset uses local z for My and Vz, local y otherwise. Scale changes the ribbon width. The diagram stops at the outermost samples of each element. **Min** and **Max** search all paths for the selected component. Click a sample to select its path and station, then open **Stress** for that cut. CSV exports the selected path.
- Choose **Displacement** to compare the frame with its dashed reference. The colours and peak label show the solved nodal magnitudes in millimetres. **Auto scale** sets the largest displayed displacement to 12% of the frame bounding diagonal. **Animate** cycles between zero and the selected step at the chosen speed. This illustrates the deflected shape, without simulating a time history. The lines connect displaced nodes and omit section rotation.
- Slide to a station for the section cut. Positive N denotes tension. Normal stress combines axial strain, positive My acting at positive z and positive Mz acting at negative y. Shear combines transverse and torsional fields. Values are evaluated at triangle centroids. The von Mises field is an elastic diagnostic, unsuitable for assessing concrete failure.
- Drag **3D** to orbit. Scale multiplies nodal displacement and rotation. Each element sweeps between its two ends and uses its middle sample for surface colours. This view assumes standard local axes and a single section per path. Custom orientation, higher-order interpolation and curved members are outside this reconstruction.

![Displacement magnitude and undeformed reference](images/beam-displacement.png)

## Steel member check

Choose **Steel check** in an opened run to see how much of its resistance each steel member uses under EN 1993-1-1:2005. The view colours the members by their largest utilisation and prints the number beside them. Members over 1 are red and thick. Dashed members could not be checked. Click one to read its governing check with the clause, formula, input values, position and load combination.

![Frame coloured by the utilisation of its members](images/steel-check.png)

Members need a section shape with its dimensions and a steel grade. Set **Section** and **Steel grade** on the beam material before the run. A frame exported from CAD-Preview brings the section along. A run without a grade takes one from the panel. Typed section constants cannot be checked, because the class of a section and its plastic resistance need the dimensions.

| Checked | Clause |
| --- | --- |
| Section class from the stresses at each position | Table 5.2 |
| Axial force, shear, torsion and bending about both axes together | 6.2.3 to 6.2.10 |
| Flexural buckling about both axes | 6.3.1 |
| Compression with bending | 6.3.3 with Annex B |

- **A member** is the elements that run in line with one section, whatever their numbering. It ends at every joint where another member meets it, so a column with a floor beam at half height counts as two.
- **Buckling lengths** start at the member length. That is too short for a column of a frame that can sway, and for one that passes a joint which does not hold it. Enter the length for each axis in the panel. **Frame can sway** keeps the factors for the moment shape at 0.9 or more.
- **Load combinations** are typed one per line, such as `ULS 1: 1.35*G + 1.5*Q`, over the steps or named cases of the run. **Add a run as load case** brings in another run on the same mesh under its file name. Forces are added linearly, so a large-displacement run cannot be factored.
- **Earthquakes.** An earthquake run holds peaks without a sign. Add it as a load case beside the permanent loads and combine them, such as `G + 0.3*Q + E`. The peaks then count with both signs and as if all of them acted at once, which is on the safe side.
- **Lateral-torsional buckling is not checked.** Every I, H or channel section bent about its strong axis says so. Section class 4, angles, curved members and other shapes are refused with the reason. Joints, deflections and fatigue are outside this check.

### Welds at the member ends

Each member lists the throat that a fillet weld all round its end needs, such as `a5`, for the combination that asks most of it. The size follows the simplified method of EN 1993-1-8 4.5.3.3 with the steel grade of the member and γ_M2 = 1.25, and is never below 3 mm. Root fillets and flange edges do not count towards the weld length. A throat above the thickness of the section comes with the advice to use a butt weld.

A member that runs through a joint needs no weld there. Where several members cross, the upright one is taken to run through, or else the largest. Of two equal ones, such as the halves of a cross brace, both ends get a size.

**Compare with a CAD model…** opens the `.annotations.json` file beside the CAD model that the frame came from. Every weld symbol pinned there shows whether it is large enough for the member end it points at. Write sizes as `a5` (throat) or `z7` (leg). A butt weld without a size counts as a full one. Interrupted welds and symbols that point at no member end are listed as not compared.

The weld sizes are compared with hand calculations only. Stiffeners, end plates and the walls of tubes and columns that the welds pull on are not checked.

The results agree within 1% with the printed values of Access Steel SX002a (a column with intermediate restraints, 84%) and the sections of examples 6.5 and 6.6 of the *Designers' Guide to EN 1993-1-1*. The rules for compression with bending are compared with a hand calculation only. Use the check to find the members to look at. It does not replace an engineer's verification, and it takes no national annex into account.

`steel_member_check` gives the same results to scripts and agents, and writes them as CSV.

Linear tutorials target Kratos 10.4.3. The nonlinear option requires a StructuralMechanicsApplication build registering NonLinearTimoshenkoBeamElement2D2N or NonLinearTimoshenkoBeamElement3D2N. See [the upstream source revision](https://github.com/KratosMultiphysics/Kratos/tree/73bf8969349f8d115fc0ede7bc252c3895b8e50f/applications/StructuralMechanicsApplication). Select the interpreter containing that build before running. The driver reports a missing element and stops. Nonlinear 3D resultants use elastic recovery from generalized strains.

For scripted calculations, the read-only MCP tool `beam_section` accepts a saved section object and returns numerical properties and SI assignment values. To regenerate nominal catalogue values after a solver change run `npm run build:tests` followed by `node scripts/beam-catalogue.cjs`.
