# Beam sections and results

Open **Section Designer** from the Beams panel to sketch a profile. To assign one, select a Timoshenko beam formulation in the Structural problemtype and use **Section Designer** on its beam material. The case uses metres, newtons and pascals. The sketch uses millimetres, MPa and kg/m³.

![IPE 200 profile and triangle mesh](images/section-designer.png)

1. Select a nominal profile or set dimensions and choose **Replace profile**. Width is along local z and height along y. The catalogue idealises rolled shapes with straight parallel faces and sharp corners. Use manufacturer's values where certified properties are required.
2. In **Sketch**, choose a Boolean operation and a snap spacing. Click the canvas to place polygon vertices, then close the polygon. For precise rectangles and ellipses, enter the centre and dimensions. Insert replaces overlapping material. Cut removes it. Undo and redo retain the complete material layout.
3. Create or edit materials, then assign them to regions. For reinforcement choose the steel material and supply bar diameter in **Width / Ø**, row centre, pitch and count. Bars must fit in the first region. The RC presets use 16 mm bars with 40 mm centre cover.
4. Refine the mesh and compare shear and torsional stiffness until changes are acceptable. **Save** preserves geometry and materials as section JSON. **DXF** exports closed straight LWPOLYLINE contours in millimetres, with one layer per region, outer boundary first. Importing DXF assigns steel to every layer. Check material data before applying.
5. Apply to the beam and regenerate the solver files. Editing a derived scalar independently invalidates the snapshot. Detach first to enter independent values.

## Mechanical model

The solver uses a conforming constrained Delaunay triangulation. It integrates area, first and second moments exactly on each triangle. It uses E-weighted moments about the elastic centroid to recover axial and bending stiffness. The equivalent modulus is EA/A. Density preserves mass per length. Effective shear areas and torsion constant reproduce GA and GJ using the equivalent shear modulus and the first region's Poisson ratio.

The torsion calculation solves for Saint-Venant warping with linear triangles and free boundary traction. The transverse shear calculation uses a minimum-energy equilibrium approximation without Poisson corrections. Shear areas, shear centre and warping depend on mesh spacing. The uncracked linear model assumes a perfect bond. It excludes slip, yielding, cracking and local stress concentrations. Off-axis elastic coupling, significant 3D shear coupling or eccentricity and composite dynamic inertia require other constitutive models. Assignment or generation detects these cases.

## Reading a run

The generated driver records two-node straight Timoshenko members in `beam-results.jsonl` for static and dynamic runs. Open it with **Open results**. The first line holds the section definitions used at solve time. Each later line contains one step. Scalar-only beam assignments support diagrams without section recovery.

![Stress recovery in an uncracked reinforced section](images/section-recovery.png)

- Select a path, step and component. Each diagram uses actual Gauss samples in local element order. Distance runs along the undeformed chain in metres. Branches or reversed connectivity split paths. Gaps at joints preserve jumps. CSV retains the local signs.
- Slide to a station for the section cut. Positive N denotes tension. Normal stress combines axial strain, positive My acting at positive z and positive Mz acting at negative y. Shear combines transverse and torsional fields. Values are evaluated at triangle centroids. The von Mises field is an elastic diagnostic, unsuitable for assessing concrete failure.
- Drag **3D** to orbit. Scale multiplies nodal displacement and rotation. Each element sweeps between its two ends and uses its middle sample for surface colours. This view assumes standard local axes and a single section per path. Custom orientation, higher-order interpolation and curved members are outside this reconstruction.

Linear tutorials target Kratos 10.4.3. The nonlinear option requires a StructuralMechanicsApplication build registering NonLinearTimoshenkoBeamElement2D2N or NonLinearTimoshenkoBeamElement3D2N. See [the upstream source revision](https://github.com/KratosMultiphysics/Kratos/tree/73bf8969349f8d115fc0ede7bc252c3895b8e50f/applications/StructuralMechanicsApplication). Select the interpreter containing that build before running. The driver reports a missing element and stops. Nonlinear 3D resultants use elastic recovery from generalized strains.

For scripted calculations, the read-only MCP tool `beam_section` accepts a saved section object and returns numerical properties and SI assignment values. To regenerate nominal catalogue values after a solver change run `npm run build:tests` followed by `node scripts/beam-catalogue.cjs`.
