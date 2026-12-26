# Problemtype: ROM · Structural Mechanics

Generated from the built-in `ProblemtypeDeclaration`; run `npm run docs:reference` after changing it.

<!-- BEGIN GENERATED: problemtype-romStructural -->
**ROM · Structural Mechanics** (`romStructural`) — Reduced-order model (POD-Galerkin ROM and HROM) of Structural Mechanics, trained over sampled case values (RomApplication)

- Analysis stage: `KratosMultiphysics.StructuralMechanicsApplication.structural_mechanics_analysis`
- Root model part: `Structure`
- Materials file: `StructuralMaterials.json`
- Domain sizes: 2, 3

## Sections

### Problem data

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `solverType` | Analysis | enum | `"static"` |  | static, dynamic, eigen_value, harmonic_analysis |
| `analysisType` | Linearity | enum | `"linear"` |  | linear, non_linear |
| `elementBase` | Element formulation | enum | `"SmallDisplacementElement"` |  | SmallDisplacementElement, SmallDisplacementBbarElement, SmallDisplacementMixedVolumetricStrainElement, SmallDisplacementMixedVolumetricStrainOssElement, SmallDisplacementMixedVolumetricStrainOssNonLinearElement, SmallDisplacementMixedStrainElement, TotalLagrangianElement, UpdatedLagrangianElement, TotalLagrangianMixedVolumetricStrainElement, TotalLagrangianQ1P0MixedElement, AxisymSmallDisplacementElement, AxisymTotalLagrangianElement, AxisymUpdatedLagrangianElement, SolidShellElementSprism, NonLinearTimoshenkoBeamElement, LinearTimoshenkoBeamElement, LinearTimoshenkoCurvedBeamElement, CrBeamElement, CrLinearBeamElement, LinearTrussElement, TotalLagrangianTrussElement, TrussElement, TrussLinearElement, CableElement, ShellThinElementCorotational, ShellThickElementCorotational, ShellThinElement, MITCThickShellElement, MITCThickShellCorotationalElement, CSDSG3ThickShellLinearElement, CSDSG3ThickShellCorotationalElement, MembraneElement, NodalConcentratedElement, NodalConcentratedDampedElement, LineMassElement, SurfaceMassElement, BushingElement, SpringDamperElement |
| `schemeType` | Scheme | enum | `"bossak"` |  | newmark, bossak |
| `timeIntegration` | Time integration | enum | `"implicit"` |  | implicit, explicit |
| `explicitScheme` | Explicit scheme | enum | `"central_differences"` |  | central_differences, multi_stage |
| `harmonicType` | Harmonic analysis | enum | `"modal"` |  | modal, direct |
| `harmonicDamping` | Use effective material damping | bool | `false` |  |  |
| `harmonicAssembleDamping` | Assemble damping matrix | bool | `false` |  |  |
| `startTime` | Start time | number | `0` | s |  |
| `timeStep` | Time step | number | `0.1` | s |  |
| `endTime` | End time | number | `1` | s |  |
| `timeStepTable` | Time-step table | number | `0` | s |  |
| `loadSteps` | Load steps | int | `0` |  |  |
| `convergenceCriterion` | Convergence criterion | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `residualRelTol` | Residual rel. tol. | number | `0.0001` |  |  |
| `residualAbsTol` | Residual abs. tol. | number | `1e-9` |  |  |
| `displacementRelTol` | Displacement rel. tol. | number | `0.0001` |  |  |
| `displacementAbsTol` | Displacement abs. tol. | number | `1e-9` |  |  |
| `maxIteration` | Max iterations | int | `10` |  |  |
| `lineSearch` | Line search | bool | `false` |  |  |
| `useOldStiffness` | Use old stiffness in first iteration | bool | `false` |  |  |
| `rayleighAlpha` | Rayleigh α (mass) | number | `0` |  |  |
| `rayleighBeta` | Rayleigh β (stiffness) | number | `0` |  |  |
| `eigenCount` | Number of eigenvalues | int | `5` |  |  |
| `eigenMaxIteration` | Max iterations | int | `1000` |  |  |
| `eigenTolerance` | Tolerance | number | `0.000001` |  |  |
| `eigenSolver` | Eigensolver | enum | `"eigen_eigensystem"` |  | eigen_eigensystem, spectra_sym_g_eigs_shift, dense_eigensolver, power_iteration_eigenvalue_solver, power_iteration_highest_eigenvalue_solver |
| `eigenShift` | Shift σ (ω² units) | number | `1000000` |  |  |
| `eigenModalDecomposition` | Compute modal decomposition | bool | `false` |  |  |
| `eigenNormalizeEigenvectors` | Normalize eigenvectors with mass matrix | bool | `false` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Max iterations | int | `200` |  |  |
| `linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Echo level | int | `1` |  |  |

### Reduced-order model

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `romTrainStages` | Train | enum | `"ROM_HROM"` |  | ROM, ROM_HROM |
| `romTestStages` | Test | enum | `"none"` |  | none, ROM, ROM_HROM |
| `romProjection` | Projection | enum | `"galerkin"` |  | galerkin, lspg, petrov_galerkin |
| `romAssembling` | Assembling | enum | `"global"` |  | global, elemental |
| `typeOfDecoder` | Decoder | enum | `"linear"` |  | linear, ann_enhanced, rbf_enhanced |
| `decoderModesFrom` | Modes from | int | `3` |  |  |
| `decoderModesTo` | Modes to | int | `10` |  |  |
| `decoderRetrainIfExists` | Retrain if a network exists | bool | `false` |  |  |
| `annLayersSize` | ANN layers size | stringList | `["50","50"]` |  |  |
| `annBatchSize` | ANN batch size | int | `2` |  |  |
| `annEpochs` | ANN epochs | int | `200` |  |  |
| `annGradientRegularisation` | ANN gradient regularisation | number | `1` |  |  |
| `romSvdTolerance` | SVD truncation tolerance | number | `0.00001` |  |  |
| `romNodalUnknowns` | Nodal unknowns | stringList | `[]` |  |  |
| `romSnapshotsControl` | Snapshots every | enum | `"step"` |  | step, time |
| `romSnapshotsInterval` | Snapshot interval | number | `1` |  |  |
| `romPrintSingularValues` | Write singular values | bool | `true` |  |  |
| `romMonotonicity` | Monotonicity preserving | bool | `false` |  |  |
| `lspgTrainPetrovGalerkin` | Train Petrov–Galerkin basis | bool | `false` |  |  |
| `lspgBasisStrategy` | Basis strategy | enum | `"residuals"` |  | residuals, jacobian, reactions |
| `lspgIncludePhi` | Include Φ | bool | `false` |  |  |
| `lspgSvdTolerance` | SVD truncation tolerance | number | `1e-12` |  |  |
| `lspgSolvingTechnique` | Solving technique | enum | `"normal_equations"` |  | normal_equations, qr_decomposition |
| `hromSelectionTolerance` | Element selection tolerance | number | `0.000001` |  |  |
| `hromConstraintSumWeights` | Constrain sum of weights | bool | `true` |  |  |
| `hromVisualization` | Write HROM visualization model part | bool | `true` |  |  |
| `hromIncludeElements` | Always include elements of | smpList |  |  |  |
| `hromIncludeConditions` | Always include conditions of | smpList |  |  |  |
| `hromMinimumCondition` | Keep one condition per part | bool | `false` |  |  |
| `hromConditionParents` | Include condition parents | bool | `false` |  |  |
| `romSaveVtk` | Write VTK output per run | bool | `true` |  |  |

### Sampling

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `sampleMethod` | Method | enum | `"lhs"` |  | lhs, halton, random, grid |
| `sampleTrain` | Training samples | int | `6` |  |  |
| `sampleTest` | Test samples | int | `3` |  |  |
| `sampleSeed` | Seed | int | `1` |  |  |

## Conditions

### Body / Parts (`parts`)

List: `list_other_processes`

### Displacement (`displacement`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Rotation (`rotation`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [rad] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Pressure (`pressure`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [Pa] | number | `0` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Volumetric strain (`volumetricStrain`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value | number | `0` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Initial velocity (`initialVelocity`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Initial acceleration (`initialAcceleration`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Angular velocity (`angularVelocity`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [rad/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Angular acceleration (`angularAcceleration`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [rad/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Temperature (`temperature`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [K] | number | `293.15` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Spring (`spring`)

List: `loads_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `stiffness` | Stiffness [N/m] | vector3 | `[0,0,1000]` |  |  |
| `damping` | Damping ratio | vector3 | `[0,0,0]` |  |  |
| `rotationalStiffness` | Rotational stiffness [N·m/rad] | vector3 | `[0,0,0]` |  |  |
| `rotationalDamping` | Rotational damping ratio | vector3 | `[0,0,0]` |  |  |
| `partnerPart` | Partner part (blank = ground) | smp |  |  |  |

### Point mass (`pointMass`)

List: `loads_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `mass` | Mass per node [kg] | number | `1` | kg |  |
| `inertia` | Rotational inertia [kg·m²] | number | `0` | kg·m² |  |

### Rigid link (`rigidLink`)

List: `constraints_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Master part | smp |  |  |  |

### Cyclic symmetry (`cyclicLink`)

List: `constraints_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Master part | smp |  |  |  |
| `axis` | Rotation axis | enum | `"z"` |  | x, y, z |
| `angle` | Sector angle [deg] | number | `90` | ° |  |
| `tolerance` | Pairing tolerance [m] | number | `0` | m |  |

### Centrifugal load (`centrifugal`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `axis` | Rotation axis | enum | `"z"` |  | x, y, z |
| `omega` | Angular velocity [rad/s] | number | `0` | rad/s |  |

### Base excitation (shake table) (`baseExcitation`)

List: `loads_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `axis` | Shaking axis | enum | `"z"` |  | x, y, z |
| `amplitude` | Amplitude | number | `0.5` |  |  |
| `amplitudeUnit` | Amplitude unit | enum | `"g"` |  | g, ms2 |
| `frequencyMin` | Frequency min [Hz] | number | `0` |  |  |
| `frequencyMax` | Frequency max [Hz] | number | `50` |  |  |
| `frequencyPoints` | Frequency points | int | `51` |  |  |
| `density` | Density override [kg/m³] (0 = Properties) | number | `0` |  |  |

### Self weight (`selfWeight`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [m/s²] | number | `9.81` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |

### Point load (`pointLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |

### Point moment (`pointMoment`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N·m] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |

### Imaginary point load (`imaginaryPointLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |

### Moving load (`movingLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |
| `velocity` | Velocity [m/s] | number | `1` |  |  |
| `motionDirection` | Motion direction | vector3 | `[1,0,0]` |  |  |
| `origin` | Origin [m] | vector3 | `[0,0,0]` |  |  |
| `motionType` | Motion type | enum | `"base"` |  | base, total |

### Line load (`lineLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N/m] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | Modulus is | enum | `"distributed"` |  | distributed, total |

### Surface load (`surfaceLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N/m²] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | Modulus is | enum | `"distributed"` |  | distributed, total |

### Remote force and moment (`remoteLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `point` | Point | vector3 | `[0,0,0]` |  |  |
| `force` | Force [N] | vector3 | `[0,0,0]` |  |  |
| `moment` | Moment [N·m] | vector3 | `[0,0,0]` |  |  |

### Bearing load (`bearingLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `force` | Force [N] | vector3 | `[0,0,0]` |  |  |
| `seat` | Cylinder | enum | `"hole"` |  | hole, shaft |

### Gear load (`gearLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `diameter` | Pitch diameter [m] | number | `0.1` |  |  |
| `torque` | Torque on the shaft [N·m] | number | `0` |  |  |
| `pressureAngle` | Pressure angle [deg] | number | `20` |  |  |
| `meshDirection` | Direction from the axis to the mesh point | vector3 | `[0,1,0]` |  |  |

### Belt load (`beltLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `diameter` | This pulley's diameter [m] | number | `0.1` |  |  |
| `otherDiameter` | Other pulley's diameter [m] | number | `0.1` |  |  |
| `centreDistance` | Centre distance [m] | number | `0.5` |  |  |
| `towards` | Direction to the other pulley | vector3 | `[0,1,0]` |  |  |
| `tightTension` | Tight side tension [N] | number | `0` |  |  |
| `slackTension` | Slack side tension [N] | number | `0` |  |  |
| `torqueSense` | Torque sense | enum | `"positive"` |  | positive, negative |

### Surface pressure (`surfacePressure`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [Pa] | number | `0` |  |  |

## Material laws

### linear_elastic_3d

Constitutive law: `LinearElastic3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### linear_elastic_plane_strain

Constitutive law: `LinearElasticPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### linear_elastic_plane_stress

Constitutive law: `LinearElasticPlaneStress2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### linear_elastic_axisym

Constitutive law: `LinearElasticAxisym2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### thermal_elastic_3d

Constitutive law: `ThermalElasticIsotropic3D`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Thermal expansion [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Reference temperature [K] | number | `293.15` | K |  |

### thermal_plane_strain

Constitutive law: `ThermalLinearPlaneStrain`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Thermal expansion [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Reference temperature [K] | number | `293.15` | K |  |

### thermal_plane_stress

Constitutive law: `ThermalLinearPlaneStress`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Thermal expansion [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Reference temperature [K] | number | `293.15` | K |  |

### beam_2d

Constitutive law: `BeamConstitutiveLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `sectionShape` | Section | enum | `"custom"` |  | custom, rectangle, circle, pipe, ellipse, box |
| `sectionWidth` | Width b [m] | number | `0.1` | m |  |
| `sectionHeight` | Height h [m] | number | `0.1` | m |  |
| `sectionDiameter` | Outer diameter [m] | number | `0.1` | m |  |
| `sectionWall` | Wall thickness [m] | number | `0.005` | m |  |
| `AREA_EFFECTIVE_Y` | Effective shear area Y [m²] | number | `0` | m² |  |
| `CROSS_AREA` | Cross area [m²] | number | `1` | m² |  |
| `I33` | Bending inertia I33 [m⁴] | number | `1` | m⁴ |  |

### beam_3d

Constitutive law: `BeamConstitutiveLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `sectionShape` | Section | enum | `"custom"` |  | custom, rectangle, circle, pipe, ellipse, box |
| `sectionWidth` | Width b [m] | number | `0.1` | m |  |
| `sectionHeight` | Height h [m] | number | `0.1` | m |  |
| `sectionDiameter` | Outer diameter [m] | number | `0.1` | m |  |
| `sectionWall` | Wall thickness [m] | number | `0.005` | m |  |
| `AREA_EFFECTIVE_Y` | Effective shear area Y [m²] | number | `0` | m² |  |
| `AREA_EFFECTIVE_Z` | Effective shear area Z [m²] | number | `0` | m² |  |
| `CROSS_AREA` | Cross area [m²] | number | `1` | m² |  |
| `TORSIONAL_INERTIA` | Torsional inertia [m⁴] | number | `1` | m⁴ |  |
| `I22` | Bending inertia I22 [m⁴] | number | `1` | m⁴ |  |
| `I33` | Bending inertia I33 [m⁴] | number | `1` | m⁴ |  |

### truss

Constitutive law: `TrussConstitutiveLaw`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `sectionShape` | Section | enum | `"custom"` |  | custom, rectangle, circle, pipe, ellipse, box |
| `sectionWidth` | Width b [m] | number | `0.1` | m |  |
| `sectionHeight` | Height h [m] | number | `0.1` | m |  |
| `sectionDiameter` | Outer diameter [m] | number | `0.1` | m |  |
| `sectionWall` | Wall thickness [m] | number | `0.005` | m |  |
| `CROSS_AREA` | Cross area [m²] | number | `1` | m² |  |
| `TRUSS_PRESTRESS_PK2` | Prestress [Pa] | number | `0` | Pa |  |

### shell

Constitutive law: `ReissnerMindlinShellElasticConstitutiveLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### membrane

Constitutive law: `LinearElasticPlaneStress2DLaw`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### laminate

Constitutive law: `ThicknessIntegratedCompositeConstitutiveLaw`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `plies` | Plies: thickness,angle,E1,E2,nu12,G12 per row (; separated) | string | `"0.001,0,135000000000,10000000000,0.3,5000000000"` |  |  |

### hyperelastic_3d

Constitutive law: `HyperElastic3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### hyperelastic_plane_strain

Constitutive law: `HyperElasticPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### kirchhoff_3d

Constitutive law: `KirchhoffSaintVenant3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### kirchhoff_plane_strain

Constitutive law: `KirchhoffSaintVenantPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### kirchhoff_plane_stress

Constitutive law: `KirchhoffSaintVenantPlaneStress2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_iso_3d

Constitutive law: `SmallStrainIsotropicPlasticityFactory`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |

### plasticity_iso_plane_strain

Constitutive law: `SmallStrainIsotropicPlasticityFactory`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |

### plasticity_iso_plane_stress

Constitutive law: `SmallStrainIsotropicPlasticityFactory`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_kin_3d

Constitutive law: `SmallStrainKinematicPlasticityFactory`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Kinematic hardening type | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Kinematic hardening parameters | vector3 | `[1000000000,0,0]` |  |  |

### plasticity_kin_plane_stress

Constitutive law: `SmallStrainKinematicPlasticityFactory`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Kinematic hardening type | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Kinematic hardening parameters | vector3 | `[1000000000,0,0]` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_finite_iso_3d

Constitutive law: `FiniteStrainIsotropicPlasticity3DVonMisesVonMises`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |

### plasticity_finite_iso_plane_stress

Constitutive law: `FiniteStrainIsotropicPlasticityPlaneStressVonMisesVonMises`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_finite_kin_3d

Constitutive law: `FiniteStrainKinematicPlasticity3DVonMisesVonMises`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Kinematic hardening type | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Kinematic hardening parameters | vector3 | `[1000000000,0,0]` |  |  |

### plasticity_finite_kin_plane_stress

Constitutive law: `FiniteStrainKinematicPlasticityPlaneStressVonMisesVonMises`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Kinematic hardening type | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Kinematic hardening parameters | vector3 | `[1000000000,0,0]` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_j2_3d

Constitutive law: `SmallStrainJ2Plasticity3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `5500000` | Pa |  |
| `REFERENCE_HARDENING_MODULUS` | Reference hardening modulus | number | `1` |  |  |
| `ISOTROPIC_HARDENING_MODULUS` | Isotropic hardening modulus | number | `0.12924` |  |  |
| `INFINITY_HARDENING_MODULUS` | Saturation hardening modulus | number | `0` |  |  |
| `HARDENING_EXPONENT` | Hardening exponent | number | `1` |  |  |

### plasticity_j2_plane_strain

Constitutive law: `SmallStrainJ2PlasticityPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `5500000` | Pa |  |
| `REFERENCE_HARDENING_MODULUS` | Reference hardening modulus | number | `1` |  |  |
| `ISOTROPIC_HARDENING_MODULUS` | Isotropic hardening modulus | number | `0.12924` |  |  |
| `INFINITY_HARDENING_MODULUS` | Saturation hardening modulus | number | `0` |  |  |
| `HARDENING_EXPONENT` | Hardening exponent | number | `1` |  |  |

### damage_iso_3d

Constitutive law: `SmallStrainIsotropicDamageFactory`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Softening type | int | `0` |  |  |

### damage_iso_plane_strain

Constitutive law: `SmallStrainIsotropicDamageFactory`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Softening type | int | `0` |  |  |

### damage_iso_plane_stress

Constitutive law: `SmallStrainIsotropicDamageFactory`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Softening type | int | `0` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### damage_plastic_3d

Constitutive law: `AssociativePlasticDamageModel3DVonMises`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |

### viscous_maxwell_3d

Constitutive law: `ViscousGeneralizedMaxwell3D`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `VISCOUS_PARAMETER` | Viscous parameter | number | `0.15` |  |  |
| `DELAY_TIME` | Delay time [s] | number | `100` | s |  |

### viscous_kelvin_3d

Constitutive law: `ViscousGeneralizedKelvin3D`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |
| `DELAY_TIME` | Delay time [s] | number | `1` | s |  |

### point_mass

Constitutive law: —

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `NODAL_MASS` | Point mass [kg] | number | `1` | kg |  |
| `NODAL_INERTIA` | Rotational inertia [kg·m²] | vector3 |  | kg·m² |  |
| `NODAL_DISPLACEMENT_STIFFNESS` | Spring stiffness [N/m] | vector3 |  | N/m |  |
| `NODAL_DAMPING_RATIO` | Damper coefficient [N·s/m] | vector3 |  | N·s/m |  |

### spring

Constitutive law: —

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `NODAL_DISPLACEMENT_STIFFNESS` | Translational stiffness [N/m] | vector3 |  | N/m |  |
| `NODAL_ROTATIONAL_STIFFNESS` | Rotational stiffness [N·m/rad] | vector3 |  | N·m/rad |  |
| `NODAL_DAMPING_RATIO` | Translational damper [N·s/m] | vector3 |  | N·s/m |  |
| `NODAL_ROTATIONAL_DAMPING_RATIO` | Rotational damper [N·m·s/rad] | vector3 |  | N·m·s/rad |  |

### bushing

Constitutive law: —, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `NODAL_DISPLACEMENT_STIFFNESS` | Translational stiffness [N/m] | vector3 |  | N/m |  |
| `NODAL_ROTATIONAL_STIFFNESS` | Rotational stiffness [N·m/rad] | vector3 |  | N·m/rad |  |

### line_mass

Constitutive law: —, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `CROSS_AREA` | Cross area [m²] | number | `1` | m² |  |

### surface_mass

Constitutive law: —, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
<!-- END GENERATED: problemtype-romStructural -->
