# Tipo de problema: ROM · Structural Mechanics

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/romStructural). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-romStructural -->
**ROM · Mecánica estructural** (`romStructural`) — Modelo de orden reducido (ROM POD-Galerkin y HROM) de Mecánica estructural, entrenado sobre valores muestreados del caso (RomApplication)

- Etapa de análisis: `KratosMultiphysics.StructuralMechanicsApplication.structural_mechanics_analysis`
- Model part raíz: `Structure`
- Archivo de materiales: `StructuralMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `solverType` | Análisis | enum | `"static"` |  | static, dynamic, eigen_value, harmonic_analysis |
| `analysisType` | Linealidad | enum | `"linear"` |  | linear, non_linear |
| `elementBase` | Formulación del elemento | enum | `"SmallDisplacementElement"` |  | SmallDisplacementElement, SmallDisplacementBbarElement, SmallDisplacementMixedVolumetricStrainElement, SmallDisplacementMixedVolumetricStrainOssElement, SmallDisplacementMixedVolumetricStrainOssNonLinearElement, SmallDisplacementMixedStrainElement, TotalLagrangianElement, UpdatedLagrangianElement, TotalLagrangianMixedVolumetricStrainElement, TotalLagrangianQ1P0MixedElement, AxisymSmallDisplacementElement, AxisymTotalLagrangianElement, AxisymUpdatedLagrangianElement, SolidShellElementSprism, NonLinearTimoshenkoBeamElement, LinearTimoshenkoBeamElement, LinearTimoshenkoCurvedBeamElement, CrBeamElement, CrLinearBeamElement, LinearTrussElement, TotalLagrangianTrussElement, TrussElement, TrussLinearElement, CableElement, ShellThinElementCorotational, ShellThickElementCorotational, ShellThinElement, MITCThickShellElement, MITCThickShellCorotationalElement, CSDSG3ThickShellLinearElement, CSDSG3ThickShellCorotationalElement, MembraneElement, NodalConcentratedElement, NodalConcentratedDampedElement, LineMassElement, SurfaceMassElement, BushingElement, SpringDamperElement |
| `schemeType` | Esquema | enum | `"bossak"` |  | newmark, bossak |
| `timeIntegration` | Integración temporal | enum | `"implicit"` |  | implicit, explicit |
| `explicitScheme` | Esquema explícito | enum | `"central_differences"` |  | central_differences, multi_stage |
| `harmonicType` | Análisis armónico | enum | `"modal"` |  | modal, direct |
| `harmonicDamping` | Usar amortiguamiento efectivo del material | bool | `false` |  |  |
| `harmonicAssembleDamping` | Ensamblar matriz de amortiguamiento | bool | `false` |  |  |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.1` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `timeStepTable` | Tabla de pasos temporales | number | `0` | s |  |
| `loadSteps` | Load steps | int | `0` |  |  |
| `convergenceCriterion` | Criterio de convergencia | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `residualRelTol` | Tol. rel. residual | number | `0.0001` |  |  |
| `residualAbsTol` | Tol. abs. residual | number | `1e-9` |  |  |
| `displacementRelTol` | Tol. rel. de desplazamiento | number | `0.0001` |  |  |
| `displacementAbsTol` | Tol. abs. de desplazamiento | number | `1e-9` |  |  |
| `maxIteration` | Iter. máx. | int | `10` |  |  |
| `lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `useOldStiffness` | Usar la rigidez vieja en la primera iteración | bool | `false` |  |  |
| `rayleighAlpha` | Rayleigh α (masa) | number | `0` |  |  |
| `rayleighBeta` | Rayleigh β (rigidez) | number | `0` |  |  |
| `eigenCount` | Número de autovalores | int | `5` |  |  |
| `eigenMaxIteration` | Iter. máx. | int | `1000` |  |  |
| `eigenTolerance` | Tolerancia | number | `0.000001` |  |  |
| `eigenSolver` | Solver de autovalores | enum | `"eigen_eigensystem"` |  | eigen_eigensystem, spectra_sym_g_eigs_shift, dense_eigensolver, power_iteration_eigenvalue_solver, power_iteration_highest_eigenvalue_solver |
| `eigenShift` | Shift σ (ω² units) | number | `1000000` |  |  |
| `eigenModalDecomposition` | Calcular descomposición modal | bool | `false` |  |  |
| `eigenNormalizeEigenvectors` | Normalizar autovectores con la matriz de masa | bool | `false` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

### Modelo de orden reducido

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `romTrainStages` | Entrenar | enum | `"ROM_HROM"` |  | ROM, ROM_HROM |
| `romTestStages` | Prueba | enum | `"none"` |  | none, ROM, ROM_HROM |
| `romProjection` | Proyección | enum | `"galerkin"` |  | galerkin, lspg, petrov_galerkin |
| `romAssembling` | Ensamblaje | enum | `"global"` |  | global, elemental |
| `typeOfDecoder` | Decodificador | enum | `"linear"` |  | linear, ann_enhanced, rbf_enhanced |
| `decoderModesFrom` | Modos desde | int | `3` |  |  |
| `decoderModesTo` | Modos hasta | int | `10` |  |  |
| `decoderRetrainIfExists` | Reentrenar si existe una red | bool | `false` |  |  |
| `annLayersSize` | Tamaño de capas ANN | stringList | `["50","50"]` |  |  |
| `annBatchSize` | Tamaño de lote ANN | int | `2` |  |  |
| `annEpochs` | Épocas ANN | int | `200` |  |  |
| `annGradientRegularisation` | Regularización de gradiente ANN | number | `1` |  |  |
| `romSvdTolerance` | Tolerancia de truncamiento SVD | number | `0.00001` |  |  |
| `romNodalUnknowns` | Incógnitas nodales | stringList | `[]` |  |  |
| `romSnapshotsControl` | Instantáneas cada | enum | `"step"` |  | step, time |
| `romSnapshotsInterval` | Intervalo de instantáneas | number | `1` |  |  |
| `romPrintSingularValues` | Escribir valores singulares | bool | `true` |  |  |
| `romMonotonicity` | Preserva la monotonicidad | bool | `false` |  |  |
| `lspgTrainPetrovGalerkin` | Entrenar la base Petrov–Galerkin | bool | `false` |  |  |
| `lspgBasisStrategy` | Estrategia de base | enum | `"residuals"` |  | residuals, jacobian, reactions |
| `lspgIncludePhi` | Incluir Φ | bool | `false` |  |  |
| `lspgSvdTolerance` | Tolerancia de truncamiento SVD | number | `1e-12` |  |  |
| `lspgSolvingTechnique` | Técnica de resolución | enum | `"normal_equations"` |  | normal_equations, qr_decomposition |
| `hromSelectionTolerance` | Tolerancia de selección de elemento | number | `0.000001` |  |  |
| `hromConstraintSumWeights` | Restringir la suma de pesos | bool | `true` |  |  |
| `hromVisualization` | Escribir model part de visualización HROM | bool | `true` |  |  |
| `hromIncludeElements` | Incluir siempre los elementos de | smpList |  |  |  |
| `hromIncludeConditions` | Incluir siempre las condiciones de | smpList |  |  |  |
| `hromMinimumCondition` | Conservar una condición por parte | bool | `false` |  |  |
| `hromConditionParents` | Incluir padres de condiciones | bool | `false` |  |  |
| `romSaveVtk` | Escribir salida VTK por corrida | bool | `true` |  |  |

### Muestreo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `sampleMethod` | Método | enum | `"lhs"` |  | lhs, halton, random, grid |
| `sampleTrain` | Muestras de entrenamiento | int | `6` |  |  |
| `sampleTest` | Muestras de prueba | int | `3` |  |  |
| `sampleSeed` | Semilla | int | `1` |  |  |

## Condiciones

### Body / Parts (`parts`)

Lista: `list_other_processes`

### Desplazamiento (`displacement`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Rotación (`rotation`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [rad] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Presión (`pressure`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Deformación volumétrica (`volumetricStrain`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor | number | `0` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Velocidad inicial (`initialVelocity`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Aceleración inicial (`initialAcceleration`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Velocidad angular (`angularVelocity`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [rad/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Aceleración angular (`angularAcceleration`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [rad/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Temperatura (`temperature`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [K] | number | `293.15` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Muelle (`spring`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `stiffness` | Rigidez [N/m] | vector3 | `[0,0,1000]` |  |  |
| `damping` | Razón de amortiguamiento | vector3 | `[0,0,0]` |  |  |
| `rotationalStiffness` | Rigidez rotacional [N·m/rad] | vector3 | `[0,0,0]` |  |  |
| `rotationalDamping` | Razón de amortiguamiento rotacional | vector3 | `[0,0,0]` |  |  |
| `partnerPart` | Parte compañera (en blanco = tierra) | smp |  |  |  |

### Masa puntual (`pointMass`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `mass` | Masa por nodo [kg] | number | `1` | kg |  |
| `inertia` | Inercia rotacional [kg·m²] | number | `0` | kg·m² |  |

### Enlace rígido (`rigidLink`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Parte master | smp |  |  |  |

### Simetría cíclica (`cyclicLink`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Parte master | smp |  |  |  |
| `axis` | Eje de rotación | enum | `"z"` |  | x, y, z |
| `angle` | Ángulo del sector [deg] | number | `90` | ° |  |
| `tolerance` | Tolerancia de emparejamiento [m] | number | `0` | m |  |

### Carga centrífuga (`centrifugal`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `axis` | Eje de rotación | enum | `"z"` |  | x, y, z |
| `omega` | Velocidad angular [rad/s] | number | `0` | rad/s |  |

### Excitación de base (mesa vibradora) (`baseExcitation`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `axis` | Eje de vibración | enum | `"z"` |  | x, y, z |
| `amplitude` | Amplitud | number | `0.5` |  |  |
| `amplitudeUnit` | Unidad de amplitud | enum | `"g"` |  | g, ms2 |
| `frequencyMin` | Frecuencia mín. [Hz] | number | `0` |  |  |
| `frequencyMax` | Frecuencia máx. [Hz] | number | `50` |  |  |
| `frequencyPoints` | Puntos de frecuencia | int | `51` |  |  |
| `density` | Densidad anulada [kg/m³] (0 = Properties) | number | `0` |  |  |

### Peso propio (`selfWeight`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [m/s²] | number | `9.81` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Carga puntual (`pointLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Momento puntual (`pointMoment`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N·m] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Carga puntual imaginaria (`imaginaryPointLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Carga móvil (`movingLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |
| `velocity` | Velocidad [m/s] | number | `1` |  |  |
| `motionDirection` | Dirección del movimiento | vector3 | `[1,0,0]` |  |  |
| `origin` | Origen [m] | vector3 | `[0,0,0]` |  |  |
| `motionType` | Tipo de movimiento | enum | `"base"` |  | base, total |

### Carga lineal (`lineLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N/m] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | El módulo es | enum | `"distributed"` |  | distributed, total |

### Carga superficial (`surfaceLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N/m²] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | El módulo es | enum | `"distributed"` |  | distributed, total |

### Remote force and moment (`remoteLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `point` | Point | vector3 | `[0,0,0]` |  |  |
| `force` | Force [N] | vector3 | `[0,0,0]` |  |  |
| `moment` | Moment [N·m] | vector3 | `[0,0,0]` |  |  |

### Bearing load (`bearingLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `force` | Force [N] | vector3 | `[0,0,0]` |  |  |
| `seat` | Cylinder | enum | `"hole"` |  | hole, shaft |

### Gear load (`gearLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `diameter` | Pitch diameter [m] | number | `0.1` |  |  |
| `torque` | Torque on the shaft [N·m] | number | `0` |  |  |
| `pressureAngle` | Pressure angle [deg] | number | `20` |  |  |
| `meshDirection` | Direction from the axis to the mesh point | vector3 | `[0,1,0]` |  |  |

### Belt load (`beltLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `diameter` | This pulley's diameter [m] | number | `0.1` |  |  |
| `otherDiameter` | Other pulley's diameter [m] | number | `0.1` |  |  |
| `centreDistance` | Centre distance [m] | number | `0.5` |  |  |
| `towards` | Direction to the other pulley | vector3 | `[0,1,0]` |  |  |
| `tightTension` | Tight side tension [N] | number | `0` |  |  |
| `slackTension` | Slack side tension [N] | number | `0` |  |  |
| `torqueSense` | Torque sense | enum | `"positive"` |  | positive, negative |

### Presión superficial (`surfacePressure`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |

## Leyes de material

### linear_elastic_3d

Ley constitutiva: `LinearElastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### linear_elastic_plane_strain

Ley constitutiva: `LinearElasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### linear_elastic_plane_stress

Ley constitutiva: `LinearElasticPlaneStress2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### linear_elastic_axisym

Ley constitutiva: `LinearElasticAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### thermal_elastic_3d

Ley constitutiva: `ThermalElasticIsotropic3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Expansión térmica [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Temperatura de referencia [K] | number | `293.15` | K |  |

### thermal_plane_strain

Ley constitutiva: `ThermalLinearPlaneStrain`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Expansión térmica [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Temperatura de referencia [K] | number | `293.15` | K |  |

### thermal_plane_stress

Ley constitutiva: `ThermalLinearPlaneStress`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Expansión térmica [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Temperatura de referencia [K] | number | `293.15` | K |  |

### beam_2d

Ley constitutiva: `BeamConstitutiveLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `sectionShape` | Section | enum | `"custom"` |  | custom, rectangle, circle, pipe, ellipse, box |
| `sectionWidth` | Width b [m] | number | `0.1` | m |  |
| `sectionHeight` | Height h [m] | number | `0.1` | m |  |
| `sectionDiameter` | Outer diameter [m] | number | `0.1` | m |  |
| `sectionWall` | Wall thickness [m] | number | `0.005` | m |  |
| `AREA_EFFECTIVE_Y` | Effective shear area Y [m²] | number | `0` | m² |  |
| `CROSS_AREA` | Área de sección [m²] | number | `1` | m² |  |
| `I33` | Inercia de flexión I33 [m⁴] | number | `1` | m⁴ |  |

### beam_3d

Ley constitutiva: `BeamConstitutiveLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `sectionShape` | Section | enum | `"custom"` |  | custom, rectangle, circle, pipe, ellipse, box |
| `sectionWidth` | Width b [m] | number | `0.1` | m |  |
| `sectionHeight` | Height h [m] | number | `0.1` | m |  |
| `sectionDiameter` | Outer diameter [m] | number | `0.1` | m |  |
| `sectionWall` | Wall thickness [m] | number | `0.005` | m |  |
| `AREA_EFFECTIVE_Y` | Effective shear area Y [m²] | number | `0` | m² |  |
| `AREA_EFFECTIVE_Z` | Effective shear area Z [m²] | number | `0` | m² |  |
| `CROSS_AREA` | Área de sección [m²] | number | `1` | m² |  |
| `TORSIONAL_INERTIA` | Inercia torsional [m⁴] | number | `1` | m⁴ |  |
| `I22` | Inercia de flexión I22 [m⁴] | number | `1` | m⁴ |  |
| `I33` | Inercia de flexión I33 [m⁴] | number | `1` | m⁴ |  |

### truss

Ley constitutiva: `TrussConstitutiveLaw`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `sectionShape` | Section | enum | `"custom"` |  | custom, rectangle, circle, pipe, ellipse, box |
| `sectionWidth` | Width b [m] | number | `0.1` | m |  |
| `sectionHeight` | Height h [m] | number | `0.1` | m |  |
| `sectionDiameter` | Outer diameter [m] | number | `0.1` | m |  |
| `sectionWall` | Wall thickness [m] | number | `0.005` | m |  |
| `CROSS_AREA` | Área de sección [m²] | number | `1` | m² |  |
| `TRUSS_PRESTRESS_PK2` | Pretensión [Pa] | number | `0` | Pa |  |

### shell

Ley constitutiva: `ReissnerMindlinShellElasticConstitutiveLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### membrane

Ley constitutiva: `LinearElasticPlaneStress2DLaw`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### laminate

Ley constitutiva: `ThicknessIntegratedCompositeConstitutiveLaw`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `plies` | Capas: grosor,ángulo,E1,E2,nu12,G12 por fila (separadas por ;) | string | `"0.001,0,135000000000,10000000000,0.3,5000000000"` |  |  |

### hyperelastic_3d

Ley constitutiva: `HyperElastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelastic_plane_strain

Ley constitutiva: `HyperElasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### kirchhoff_3d

Ley constitutiva: `KirchhoffSaintVenant3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### kirchhoff_plane_strain

Ley constitutiva: `KirchhoffSaintVenantPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### kirchhoff_plane_stress

Ley constitutiva: `KirchhoffSaintVenantPlaneStress2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### plasticity_iso_3d

Ley constitutiva: `SmallStrainIsotropicPlasticityFactory`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Posición de la tensión pico | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Tensión pico [Pa] | number | `2000000` | Pa |  |

### plasticity_iso_plane_strain

Ley constitutiva: `SmallStrainIsotropicPlasticityFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Posición de la tensión pico | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Tensión pico [Pa] | number | `2000000` | Pa |  |

### plasticity_iso_plane_stress

Ley constitutiva: `SmallStrainIsotropicPlasticityFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Posición de la tensión pico | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Tensión pico [Pa] | number | `2000000` | Pa |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### plasticity_kin_3d

Ley constitutiva: `SmallStrainKinematicPlasticityFactory`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Posición de la tensión pico | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Tensión pico [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Tipo de endurecimiento cinemático | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Parámetros de endurecimiento cinemático | vector3 | `[1000000000,0,0]` |  |  |

### plasticity_kin_plane_stress

Ley constitutiva: `SmallStrainKinematicPlasticityFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Posición de la tensión pico | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Tensión pico [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Tipo de endurecimiento cinemático | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Parámetros de endurecimiento cinemático | vector3 | `[1000000000,0,0]` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### plasticity_finite_iso_3d

Ley constitutiva: `FiniteStrainIsotropicPlasticity3DVonMisesVonMises`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Posición de la tensión pico | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Tensión pico [Pa] | number | `2000000` | Pa |  |

### plasticity_finite_iso_plane_stress

Ley constitutiva: `FiniteStrainIsotropicPlasticityPlaneStressVonMisesVonMises`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Posición de la tensión pico | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Tensión pico [Pa] | number | `2000000` | Pa |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### plasticity_finite_kin_3d

Ley constitutiva: `FiniteStrainKinematicPlasticity3DVonMisesVonMises`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Posición de la tensión pico | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Tensión pico [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Tipo de endurecimiento cinemático | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Parámetros de endurecimiento cinemático | vector3 | `[1000000000,0,0]` |  |  |

### plasticity_finite_kin_plane_stress

Ley constitutiva: `FiniteStrainKinematicPlasticityPlaneStressVonMisesVonMises`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |
| `MAXIMUM_STRESS_POSITION` | Posición de la tensión pico | number | `0.3` |  |  |
| `MAXIMUM_STRESS` | Tensión pico [Pa] | number | `2000000` | Pa |  |
| `KINEMATIC_HARDENING_TYPE` | Tipo de endurecimiento cinemático | int | `0` |  |  |
| `KINEMATIC_PLASTICITY_PARAMETERS` | Parámetros de endurecimiento cinemático | vector3 | `[1000000000,0,0]` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### plasticity_j2_3d

Ley constitutiva: `SmallStrainJ2Plasticity3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `5500000` | Pa |  |
| `REFERENCE_HARDENING_MODULUS` | Módulo de endurecimiento de referencia | number | `1` |  |  |
| `ISOTROPIC_HARDENING_MODULUS` | Módulo de endurecimiento isotrópico | number | `0.12924` |  |  |
| `INFINITY_HARDENING_MODULUS` | Módulo de endurecimiento por saturación | number | `0` |  |  |
| `HARDENING_EXPONENT` | Exponente de endurecimiento | number | `1` |  |  |

### plasticity_j2_plane_strain

Ley constitutiva: `SmallStrainJ2PlasticityPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `5500000` | Pa |  |
| `REFERENCE_HARDENING_MODULUS` | Módulo de endurecimiento de referencia | number | `1` |  |  |
| `ISOTROPIC_HARDENING_MODULUS` | Módulo de endurecimiento isotrópico | number | `0.12924` |  |  |
| `INFINITY_HARDENING_MODULUS` | Módulo de endurecimiento por saturación | number | `0` |  |  |
| `HARDENING_EXPONENT` | Exponente de endurecimiento | number | `1` |  |  |

### damage_iso_3d

Ley constitutiva: `SmallStrainIsotropicDamageFactory`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Tipo de ablandamiento | int | `0` |  |  |

### damage_iso_plane_strain

Ley constitutiva: `SmallStrainIsotropicDamageFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Tipo de ablandamiento | int | `0` |  |  |

### damage_iso_plane_stress

Ley constitutiva: `SmallStrainIsotropicDamageFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Tipo de ablandamiento | int | `0` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### damage_plastic_3d

Ley constitutiva: `AssociativePlasticDamageModel3DVonMises`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |

### viscous_maxwell_3d

Ley constitutiva: `ViscousGeneralizedMaxwell3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `VISCOUS_PARAMETER` | Parámetro viscoso | number | `0.15` |  |  |
| `DELAY_TIME` | Tiempo de retardo [s] | number | `100` | s |  |

### viscous_kelvin_3d

Ley constitutiva: `ViscousGeneralizedKelvin3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `DELAY_TIME` | Tiempo de retardo [s] | number | `1` | s |  |

### point_mass

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `NODAL_MASS` | Masa puntual [kg] | number | `1` | kg |  |
| `NODAL_INERTIA` | Inercia rotacional [kg·m²] | vector3 |  | kg·m² |  |
| `NODAL_DISPLACEMENT_STIFFNESS` | Rigidez del muelle [N/m] | vector3 |  | N/m |  |
| `NODAL_DAMPING_RATIO` | Coeficiente de amortiguador [N·s/m] | vector3 |  | N·s/m |  |

### spring

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `NODAL_DISPLACEMENT_STIFFNESS` | Rigidez traslacional [N/m] | vector3 |  | N/m |  |
| `NODAL_ROTATIONAL_STIFFNESS` | Rigidez rotacional [N·m/rad] | vector3 |  | N·m/rad |  |
| `NODAL_DAMPING_RATIO` | Amortiguador traslacional [N·s/m] | vector3 |  | N·s/m |  |
| `NODAL_ROTATIONAL_DAMPING_RATIO` | Amortiguador rotacional [N·m·s/rad] | vector3 |  | N·m·s/rad |  |

### bushing

Ley constitutiva: —, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `NODAL_DISPLACEMENT_STIFFNESS` | Rigidez traslacional [N/m] | vector3 |  | N/m |  |
| `NODAL_ROTATIONAL_STIFFNESS` | Rigidez rotacional [N·m/rad] | vector3 |  | N·m/rad |  |

### line_mass

Ley constitutiva: —, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `CROSS_AREA` | Área de sección [m²] | number | `1` | m² |  |

### surface_mass

Ley constitutiva: —, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
<!-- END GENERATED: problemtype-romStructural -->
