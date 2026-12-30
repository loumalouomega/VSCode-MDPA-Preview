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

Linear tutorials target Kratos 10.4.3. The nonlinear option requires a StructuralMechanicsApplication build registering NonLinearTimoshenkoBeamElement2D2N or NonLinearTimoshenkoBeamElement3D2N. See [the upstream source revision](https://github.com/KratosMultiphysics/Kratos/tree/73bf8969349f8d115fc0ede7bc252c3895b8e50f/applications/StructuralMechanicsApplication). Select the interpreter containing that build before running. The driver reports a missing element and stops. Nonlinear 3D resultants use elastic recovery from generalized strains.

For scripted calculations, the read-only MCP tool `beam_section` accepts a saved section object and returns numerical properties and SI assignment values. To regenerate nominal catalogue values after a solver change run `npm run build:tests` followed by `node scripts/beam-catalogue.cjs`.
