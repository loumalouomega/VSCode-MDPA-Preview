# Tipo de problema: ROM · Structural Mechanics

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-romStructural -->
**ROM · Structural Mechanics** (`romStructural`) — Reduced-order model (POD-Galerkin ROM and HROM) of Structural Mechanics, trained over sampled case values (RomApplication)

- Etapa de análisis: `KratosMultiphysics.StructuralMechanicsApplication.structural_mechanics_analysis`
- Model part raíz: `Structure`
- Archivo de materiales: `StructuralMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `solverType` | Analysis | enum | `"static"` |  | static, dynamic, eigen_value, harmonic_analysis |
| `analysisType` | Linearity | enum | `"linear"` |  | linear, non_linear |
| `elementBase` | Element formulation | enum | `"SmallDisplacementElement"` |  | SmallDisplacementElement, SmallDisplacementBbarElement, SmallDisplacementMixedVolumetricStrainElement, SmallDisplacementMixedVolumetricStrainOssElement, SmallDisplacementMixedVolumetricStrainOssNonLinearElement, SmallDisplacementMixedStrainElement, TotalLagrangianElement, UpdatedLagrangianElement, TotalLagrangianMixedVolumetricStrainElement, TotalLagrangianQ1P0MixedElement, AxisymSmallDisplacementElement, AxisymTotalLagrangianElement, AxisymUpdatedLagrangianElement, SolidShellElementSprism, LinearTimoshenkoBeamElement, LinearTimoshenkoCurvedBeamElement, CrBeamElement, CrLinearBeamElement, LinearTrussElement, TotalLagrangianTrussElement, TrussElement, TrussLinearElement, CableElement, ShellThinElementCorotational, ShellThickElementCorotational, ShellThinElement, MITCThickShellElement, MITCThickShellCorotationalElement, CSDSG3ThickShellLinearElement, CSDSG3ThickShellCorotationalElement, MembraneElement, NodalConcentratedElement, NodalConcentratedDampedElement, LineMassElement, SurfaceMassElement, BushingElement, SpringDamperElement |
| `schemeType` | Scheme | enum | `"bossak"` |  | newmark, bossak |
| `timeIntegration` | Time integration | enum | `"implicit"` |  | implicit, explicit |
| `explicitScheme` | Explicit scheme | enum | `"central_differences"` |  | central_differences, multi_stage |
| `harmonicType` | Harmonic analysis | enum | `"modal"` |  | modal, direct |
| `harmonicDamping` | Use effective material damping | bool | `false` |  |  |
| `harmonicAssembleDamping` | Assemble damping matrix | bool | `false` |  |  |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.1` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `timeStepTable` | Time-step table | number | `0` | s |  |
| `convergenceCriterion` | Convergence criterion | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `residualRelTol` | Residual rel. tol. | number | `0.0001` |  |  |
| `residualAbsTol` | Residual abs. tol. | number | `1e-9` |  |  |
| `displacementRelTol` | Displacement rel. tol. | number | `0.0001` |  |  |
| `displacementAbsTol` | Displacement abs. tol. | number | `1e-9` |  |  |
| `maxIteration` | Max iterations | int | `10` |  |  |
| `lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `useOldStiffness` | Use old stiffness in first iteration | bool | `false` |  |  |
| `rayleighAlpha` | Rayleigh α (mass) | number | `0` |  |  |
| `rayleighBeta` | Rayleigh β (stiffness) | number | `0` |  |  |
| `eigenCount` | Number of eigenvalues | int | `5` |  |  |
| `eigenMaxIteration` | Max iterations | int | `1000` |  |  |
| `eigenTolerance` | Tolerance | number | `0.000001` |  |  |
| `eigenSolver` | Eigensolver | enum | `"eigen_eigensystem"` |  | eigen_eigensystem, spectra_sym_g_eigs_shift, dense_eigensolver, power_iteration_eigenvalue_solver, power_iteration_highest_eigenvalue_solver |
| `eigenModalDecomposition` | Compute modal decomposition | bool | `false` |  |  |
| `eigenNormalizeEigenvectors` | Normalize eigenvectors with mass matrix | bool | `false` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Max iterations | int | `200` |  |  |
| `linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

### Reduced-order model

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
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

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `sampleMethod` | Method | enum | `"lhs"` |  | lhs, halton, random, grid |
| `sampleTrain` | Training samples | int | `6` |  |  |
| `sampleTest` | Test samples | int | `3` |  |  |
| `sampleSeed` | Seed | int | `1` |  |  |

## Condiciones

### Body / Parts (`parts`)

Lista: `list_other_processes`

### Desplazamiento (`displacement`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Rotation (`rotation`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [rad] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Presión (`pressure`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [Pa] | number | `0` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Volumetric strain (`volumetricStrain`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value | number | `0` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Velocidad inicial (`initialVelocity`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Initial acceleration (`initialAcceleration`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Angular velocity (`angularVelocity`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [rad/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Angular acceleration (`angularAcceleration`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [rad/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Temperatura (`temperature`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [K] | number | `293.15` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Spring (`spring`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `stiffness` | Stiffness [N/m] | vector3 | `[0,0,1000]` |  |  |
| `damping` | Damping ratio | vector3 | `[0,0,0]` |  |  |
| `rotationalStiffness` | Rotational stiffness [N·m/rad] | vector3 | `[0,0,0]` |  |  |
| `rotationalDamping` | Rotational damping ratio | vector3 | `[0,0,0]` |  |  |
| `partnerPart` | Partner part (blank = ground) | smp |  |  |  |

### Point mass (`pointMass`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `mass` | Mass per node [kg] | number | `1` | kg |  |
| `inertia` | Rotational inertia [kg·m²] | number | `0` | kg·m² |  |

### Rigid link (`rigidLink`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Master part | smp |  |  |  |

### Cyclic symmetry (`cyclicLink`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Master part | smp |  |  |  |
| `axis` | Rotation axis | enum | `"z"` |  | x, y, z |
| `angle` | Sector angle [deg] | number | `90` | ° |  |
| `tolerance` | Pairing tolerance [m] | number | `0` | m |  |

### Centrifugal load (`centrifugal`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `axis` | Rotation axis | enum | `"z"` |  | x, y, z |
| `omega` | Angular velocity [rad/s] | number | `0` | rad/s |  |

### Base excitation (shake table) (`baseExcitation`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `axis` | Shaking axis | enum | `"z"` |  | x, y, z |
| `amplitude` | Amplitude | number | `0.5` |  |  |
| `amplitudeUnit` | Amplitude unit | enum | `"g"` |  | g, ms2 |
| `frequencyMin` | Frequency min [Hz] | number | `0` |  |  |
| `frequencyMax` | Frequency max [Hz] | number | `50` |  |  |
| `frequencyPoints` | Frequency points | int | `51` |  |  |
| `density` | Density override [kg/m³] (0 = Properties) | number | `0` |  |  |

### Self weight (`selfWeight`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [m/s²] | number | `9.81` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |

### Carga puntual (`pointLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |

### Point moment (`pointMoment`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N·m] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |

### Imaginary point load (`imaginaryPointLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |

### Moving load (`movingLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |
| `velocity` | Velocity [m/s] | number | `1` |  |  |
| `motionDirection` | Motion direction | vector3 | `[1,0,0]` |  |  |
| `origin` | Origin [m] | vector3 | `[0,0,0]` |  |  |
| `motionType` | Motion type | enum | `"base"` |  | base, total |

### Carga lineal (`lineLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N/m] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | Modulus is | enum | `"distributed"` |  | distributed, total |

### Surface load (`surfaceLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus [N/m²] | number | `0` |  |  |
| `direction` | Direction | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | Modulus is | enum | `"distributed"` |  | distributed, total |

### Presión superficial (`surfacePressure`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [Pa] | number | `0` |  |  |

## Leyes de material

### linear_elastic_3d

Ley constitutiva: `LinearElastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### linear_elastic_plane_strain

Ley constitutiva: `LinearElasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### linear_elastic_plane_stress

Ley constitutiva: `LinearElasticPlaneStress2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### linear_elastic_axisym

Ley constitutiva: `LinearElasticAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### thermal_elastic_3d

Ley constitutiva: `ThermalElasticIsotropic3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Thermal expansion [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Reference temperature [K] | number | `293.15` | K |  |

### thermal_plane_strain

Ley constitutiva: `ThermalLinearPlaneStrain`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Thermal expansion [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Reference temperature [K] | number | `293.15` | K |  |

### thermal_plane_stress

Ley constitutiva: `ThermalLinearPlaneStress`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Thermal expansion [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Reference temperature [K] | number | `293.15` | K |  |

### beam_2d

Ley constitutiva: `BeamConstitutiveLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `CROSS_AREA` | Cross area [m²] | number | `1` | m² |  |
| `I33` | Bending inertia I33 [m⁴] | number | `1` | m⁴ |  |

### beam_3d

Ley constitutiva: `BeamConstitutiveLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `CROSS_AREA` | Cross area [m²] | number | `1` | m² |  |
| `TORSIONAL_INERTIA` | Torsional inertia [m⁴] | number | `1` | m⁴ |  |
| `I22` | Bending inertia I22 [m⁴] | number | `1` | m⁴ |  |
| `I33` | Bending inertia I33 [m⁴] | number | `1` | m⁴ |  |

### truss

Ley constitutiva: `TrussConstitutiveLaw`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `CROSS_AREA` | Cross area [m²] | number | `1` | m² |  |
| `TRUSS_PRESTRESS_PK2` | Prestress [Pa] | number | `0` | Pa |  |

### shell

Ley constitutiva: `ReissnerMindlinShellElasticConstitutiveLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### membrane

Ley constitutiva: `LinearElasticPlaneStress2DLaw`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### laminate

Ley constitutiva: `ThicknessIntegratedCompositeConstitutiveLaw`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `plies` | Plies: thickness,angle,E1,E2,nu12,G12 per row (; separated) | string | `"0.001,0,135000000000,10000000000,0.3,5000000000"` |  |  |

### hyperelastic_3d

Ley constitutiva: `HyperElastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelastic_plane_strain

Ley constitutiva: `HyperElasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### kirchhoff_3d

Ley constitutiva: `KirchhoffSaintVenant3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### kirchhoff_plane_strain

Ley constitutiva: `KirchhoffSaintVenantPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### kirchhoff_plane_stress

Ley constitutiva: `KirchhoffSaintVenantPlaneStress2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_iso_3d

Ley constitutiva: `SmallStrainIsotropicPlasticityFactory`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |

### plasticity_iso_plane_strain

Ley constitutiva: `SmallStrainIsotropicPlasticityFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |

### plasticity_iso_plane_stress

Ley constitutiva: `SmallStrainIsotropicPlasticityFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_kin_3d

Ley constitutiva: `SmallStrainKinematicPlasticityFactory`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Kinematic hardening type | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Kinematic hardening parameters | vector3 | `[1000000000,0,0]` |  |  |

### plasticity_kin_plane_stress

Ley constitutiva: `SmallStrainKinematicPlasticityFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Kinematic hardening type | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Kinematic hardening parameters | vector3 | `[1000000000,0,0]` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_finite_iso_3d

Ley constitutiva: `FiniteStrainIsotropicPlasticity3DVonMisesVonMises`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |

### plasticity_finite_iso_plane_stress

Ley constitutiva: `FiniteStrainIsotropicPlasticityPlaneStressVonMisesVonMises`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_finite_kin_3d

Ley constitutiva: `FiniteStrainKinematicPlasticity3DVonMisesVonMises`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Kinematic hardening type | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Kinematic hardening parameters | vector3 | `[1000000000,0,0]` |  |  |

### plasticity_finite_kin_plane_stress

Ley constitutiva: `FiniteStrainKinematicPlasticityPlaneStressVonMisesVonMises`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Peak stress position | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Peak stress [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Kinematic hardening type | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Kinematic hardening parameters | vector3 | `[1000000000,0,0]` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### plasticity_j2_3d

Ley constitutiva: `SmallStrainJ2Plasticity3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `5500000` | Pa |  |
| `REFERENCE_HARDENING_MODULUS` | Reference hardening modulus | number | `1` |  |  |
| `ISOTROPIC_HARDENING_MODULUS` | Isotropic hardening modulus | number | `0.12924` |  |  |
| `INFINITY_HARDENING_MODULUS` | Saturation hardening modulus | number | `0` |  |  |
| `HARDENING_EXPONENT` | Hardening exponent | number | `1` |  |  |

### plasticity_j2_plane_strain

Ley constitutiva: `SmallStrainJ2PlasticityPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `5500000` | Pa |  |
| `REFERENCE_HARDENING_MODULUS` | Reference hardening modulus | number | `1` |  |  |
| `ISOTROPIC_HARDENING_MODULUS` | Isotropic hardening modulus | number | `0.12924` |  |  |
| `INFINITY_HARDENING_MODULUS` | Saturation hardening modulus | number | `0` |  |  |
| `HARDENING_EXPONENT` | Hardening exponent | number | `1` |  |  |

### damage_iso_3d

Ley constitutiva: `SmallStrainIsotropicDamageFactory`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Softening type | int | `0` |  |  |

### damage_iso_plane_strain

Ley constitutiva: `SmallStrainIsotropicDamageFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Softening type | int | `0` |  |  |

### damage_iso_plane_stress

Ley constitutiva: `SmallStrainIsotropicDamageFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Softening type | int | `0` |  |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |

### damage_plastic_3d

Ley constitutiva: `AssociativePlasticDamageModel3DVonMises`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Yield stress [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Fracture energy [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Hardening curve | int | `0` |  |  |

### viscous_maxwell_3d

Ley constitutiva: `ViscousGeneralizedMaxwell3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `VISCOUS_PARAMETER` | Viscous parameter | number | `0.15` |  |  |
| `DELAY_TIME` | Delay time [s] | number | `100` | s |  |

### viscous_kelvin_3d

Ley constitutiva: `ViscousGeneralizedKelvin3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `DELAY_TIME` | Delay time [s] | number | `1` | s |  |

### point_mass

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `NODAL_MASS` | Point mass [kg] | number | `1` | kg |  |
| `NODAL_INERTIA` | Rotational inertia [kg·m²] | vector3 |  | kg·m² |  |
| `NODAL_DISPLACEMENT_STIFFNESS` | Spring stiffness [N/m] | vector3 |  | N/m |  |
| `NODAL_DAMPING_RATIO` | Damper coefficient [N·s/m] | vector3 |  | N·s/m |  |

### spring

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `NODAL_DISPLACEMENT_STIFFNESS` | Translational stiffness [N/m] | vector3 |  | N/m |  |
| `NODAL_ROTATIONAL_STIFFNESS` | Rotational stiffness [N·m/rad] | vector3 |  | N·m/rad |  |
| `NODAL_DAMPING_RATIO` | Translational damper [N·s/m] | vector3 |  | N·s/m |  |
| `NODAL_ROTATIONAL_DAMPING_RATIO` | Rotational damper [N·m·s/rad] | vector3 |  | N·m·s/rad |  |

### bushing

Ley constitutiva: —, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `NODAL_DISPLACEMENT_STIFFNESS` | Translational stiffness [N/m] | vector3 |  | N/m |  |
| `NODAL_ROTATIONAL_STIFFNESS` | Rotational stiffness [N·m/rad] | vector3 |  | N·m/rad |  |

### line_mass

Ley constitutiva: —, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `CROSS_AREA` | Cross area [m²] | number | `1` | m² |  |

### surface_mass

Ley constitutiva: —, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
<!-- END GENERATED: problemtype-romStructural -->
