# Tipo de problema: Thermo-Mechanical

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/thermoMechanical). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-thermoMechanical -->
**Thermo-Mechanical** (`thermoMechanical`) — Two-way thermo-mechanical coupling on one shared mesh: conduction (ConvectionDiffusionApplication) drives thermal strain in the structure (StructuralMechanicsApplication, ThermoMechanicallyCoupled)

- Etapa de análisis: `KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis`
- Model part raíz: `Structure`
- Archivo de materiales: `StructuralMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.1` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

### Estructura

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `s_solverType` | Análisis | enum | `"static"` |  | static, dynamic, eigen_value, harmonic_analysis |
| `s_analysisType` | Linealidad | enum | `"linear"` |  | linear, non_linear |
| `s_elementBase` | Formulación del elemento | enum | `"SmallDisplacementElement"` |  | SmallDisplacementElement, SmallDisplacementBbarElement, SmallDisplacementMixedVolumetricStrainElement, SmallDisplacementMixedVolumetricStrainOssElement, SmallDisplacementMixedVolumetricStrainOssNonLinearElement, SmallDisplacementMixedStrainElement, TotalLagrangianElement, UpdatedLagrangianElement, TotalLagrangianMixedVolumetricStrainElement, TotalLagrangianQ1P0MixedElement, AxisymSmallDisplacementElement, AxisymTotalLagrangianElement, AxisymUpdatedLagrangianElement, SolidShellElementSprism, NonLinearTimoshenkoBeamElement, LinearTimoshenkoBeamElement, LinearTimoshenkoCurvedBeamElement, CrBeamElement, CrLinearBeamElement, LinearTrussElement, TotalLagrangianTrussElement, TrussElement, TrussLinearElement, CableElement, ShellThinElementCorotational, ShellThickElementCorotational, ShellThinElement, MITCThickShellElement, MITCThickShellCorotationalElement, CSDSG3ThickShellLinearElement, CSDSG3ThickShellCorotationalElement, MembraneElement, NodalConcentratedElement, NodalConcentratedDampedElement, LineMassElement, SurfaceMassElement, BushingElement, SpringDamperElement |
| `s_schemeType` | Esquema | enum | `"bossak"` |  | newmark, bossak |
| `s_timeIntegration` | Integración temporal | enum | `"implicit"` |  | implicit, explicit |
| `s_explicitScheme` | Esquema explícito | enum | `"central_differences"` |  | central_differences, multi_stage |
| `s_harmonicType` | Análisis armónico | enum | `"modal"` |  | modal, direct |
| `s_harmonicDamping` | Usar amortiguamiento efectivo del material | bool | `false` |  |  |
| `s_harmonicAssembleDamping` | Ensamblar matriz de amortiguamiento | bool | `false` |  |  |
| `s_convergenceCriterion` | Criterio de convergencia | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `s_residualRelTol` | Tol. rel. residual | number | `0.0001` |  |  |
| `s_residualAbsTol` | Tol. abs. residual | number | `1e-9` |  |  |
| `s_displacementRelTol` | Tol. rel. de desplazamiento | number | `0.0001` |  |  |
| `s_displacementAbsTol` | Tol. abs. de desplazamiento | number | `1e-9` |  |  |
| `s_maxIteration` | Iter. máx. | int | `10` |  |  |
| `s_lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `s_useOldStiffness` | Usar la rigidez vieja en la primera iteración | bool | `false` |  |  |
| `s_rayleighAlpha` | Rayleigh α (masa) | number | `0` |  |  |
| `s_rayleighBeta` | Rayleigh β (rigidez) | number | `0` |  |  |
| `s_eigenCount` | Número de autovalores | int | `5` |  |  |
| `s_eigenMaxIteration` | Iter. máx. | int | `1000` |  |  |
| `s_eigenTolerance` | Tolerancia | number | `0.000001` |  |  |
| `s_eigenSolver` | Solver de autovalores | enum | `"eigen_eigensystem"` |  | eigen_eigensystem, spectra_sym_g_eigs_shift, dense_eigensolver, power_iteration_eigenvalue_solver, power_iteration_highest_eigenvalue_solver |
| `s_eigenShift` | Shift σ (ω² units) | number | `1000000` |  |  |
| `s_eigenModalDecomposition` | Calcular descomposición modal | bool | `false` |  |  |
| `s_eigenNormalizeEigenvectors` | Normalizar autovectores con la matriz de masa | bool | `false` |  |  |
| `s_linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `s_linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `s_linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `s_preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |

### Térmico

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `t_solverType` | Análisis | enum | `"stationary"` |  | transient, stationary |
| `t_analysisType` | Linealidad | enum | `"non_linear"` |  | linear, non_linear |
| `t_convergenceCriterion` | Criterio de convergencia | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `t_residualRelTol` | Tol. rel. residual | number | `0.00001` |  |  |
| `t_residualAbsTol` | Tol. abs. residual | number | `1e-7` |  |  |
| `t_temperatureRelTol` | Tol. rel. de temperatura | number | `0.00001` |  |  |
| `t_temperatureAbsTol` | Tol. abs. de temperatura | number | `1e-7` |  |  |
| `t_maxIteration` | Iter. máx. | int | `10` |  |  |
| `t_lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `t_linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `t_linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `t_linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `t_preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `t_computeReactions` | Calcular reacciones | bool | `false` |  |  |

## Condiciones

### Cuerpo estructural (`s_parts`)

Lista: `list_other_processes`

### Desplazamiento (`s_displacement`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Rotación (`s_rotation`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [rad] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Presión (`s_pressure`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Deformación volumétrica (`s_volumetricStrain`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor | number | `0` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Velocidad inicial (`s_initialVelocity`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Aceleración inicial (`s_initialAcceleration`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Velocidad angular (`s_angularVelocity`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [rad/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Aceleración angular (`s_angularAcceleration`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [rad/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Muelle (`s_spring`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `stiffness` | Rigidez [N/m] | vector3 | `[0,0,1000]` |  |  |
| `damping` | Razón de amortiguamiento | vector3 | `[0,0,0]` |  |  |
| `rotationalStiffness` | Rigidez rotacional [N·m/rad] | vector3 | `[0,0,0]` |  |  |
| `rotationalDamping` | Razón de amortiguamiento rotacional | vector3 | `[0,0,0]` |  |  |
| `partnerPart` | Parte compañera (en blanco = tierra) | smp |  |  |  |

### Masa puntual (`s_pointMass`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `mass` | Masa por nodo [kg] | number | `1` | kg |  |
| `inertia` | Inercia rotacional [kg·m²] | number | `0` | kg·m² |  |

### Enlace rígido (`s_rigidLink`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Parte master | smp |  |  |  |

### Simetría cíclica (`s_cyclicLink`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Parte master | smp |  |  |  |
| `axis` | Eje de rotación | enum | `"z"` |  | x, y, z |
| `angle` | Ángulo del sector [deg] | number | `90` | ° |  |
| `tolerance` | Tolerancia de emparejamiento [m] | number | `0` | m |  |

### Carga centrífuga (`s_centrifugal`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `axis` | Eje de rotación | enum | `"z"` |  | x, y, z |
| `omega` | Velocidad angular [rad/s] | number | `0` | rad/s |  |

### Excitación de base (mesa vibradora) (`s_baseExcitation`)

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

### Peso propio (`s_selfWeight`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [m/s²] | number | `9.81` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Carga puntual (`s_pointLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Momento puntual (`s_pointMoment`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N·m] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Carga puntual imaginaria (`s_imaginaryPointLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Carga móvil (`s_movingLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |
| `velocity` | Velocidad [m/s] | number | `1` |  |  |
| `motionDirection` | Dirección del movimiento | vector3 | `[1,0,0]` |  |  |
| `origin` | Origen [m] | vector3 | `[0,0,0]` |  |  |
| `motionType` | Tipo de movimiento | enum | `"base"` |  | base, total |

### Carga lineal (`s_lineLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N/m] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | El módulo es | enum | `"distributed"` |  | distributed, total |

### Carga superficial (`s_surfaceLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N/m²] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | El módulo es | enum | `"distributed"` |  | distributed, total |

### Remote force and moment (`s_remoteLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `point` | Point | vector3 | `[0,0,0]` |  |  |
| `force` | Force [N] | vector3 | `[0,0,0]` |  |  |
| `moment` | Moment [N·m] | vector3 | `[0,0,0]` |  |  |

### Bearing load (`s_bearingLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `force` | Force [N] | vector3 | `[0,0,0]` |  |  |
| `seat` | Cylinder | enum | `"hole"` |  | hole, shaft |

### Gear load (`s_gearLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `diameter` | Pitch diameter [m] | number | `0.1` |  |  |
| `torque` | Torque on the shaft [N·m] | number | `0` |  |  |
| `pressureAngle` | Pressure angle [deg] | number | `20` |  |  |
| `meshDirection` | Direction from the axis to the mesh point | vector3 | `[0,1,0]` |  |  |

### Belt load (`s_beltLoad`)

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

### Presión superficial (`s_surfacePressure`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |

### Cuerpo térmico (`t_parts`)

Lista: `list_other_processes`

### Resistencia de contacto (`t_contactResistance`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `partnerPart` | Parte compañera | smp |  |  |  |
| `thickness` | Grosor de capa [m] | number | `0.001` | m |  |
| `resistance` | Resistencia de contacto [K·m²/W] | number | `0.0001` | K·m²/W |  |

### Temperatura inicial (`t_initialTemperature`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [K] | number | `293.15` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Temperatura fija (`t_temperature`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Temperatura [K] | number | `293.15` |  |  |

### Flujo de calor (volumen) (`t_heatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Flujo de calor [W/m³] | number | `0` |  |  |

### Flujo de calor por cara (`t_faceHeatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [W/m²] | number | `0` |  |  |

### Cara térmica (radiación / convección) (`t_thermalFace`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `ambientTemperature` | Temperatura ambiente [K] | number | `273.15` |  |  |
| `addRadiation` | Agregar radiación ambiente | bool | `false` |  |  |
| `emissivity` | Emisividad | number | `0` |  |  |
| `addConvection` | Agregar convección ambiente | bool | `false` |  |  |
| `convectionCoefficient` | Coeficiente de convección [W/(m²·K)] | number | `0` |  |  |
| `stillAir` | Correlaciones de aire quieto (actualizar el coeficiente por paso) | bool | `false` |  |  |
| `gravity` | Gravedad [m/s²] | vector3 | `[0,-9.81,0]` |  |  |

## Leyes de material

### s_linear_elastic_3d

Ley constitutiva: `LinearElastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### s_linear_elastic_plane_strain

Ley constitutiva: `LinearElasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### s_linear_elastic_plane_stress

Ley constitutiva: `LinearElasticPlaneStress2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### s_linear_elastic_axisym

Ley constitutiva: `LinearElasticAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### s_thermal_elastic_3d

Ley constitutiva: `ThermalElasticIsotropic3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Expansión térmica [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Temperatura de referencia [K] | number | `293.15` | K |  |

### s_thermal_plane_strain

Ley constitutiva: `ThermalLinearPlaneStrain`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Expansión térmica [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Temperatura de referencia [K] | number | `293.15` | K |  |

### s_thermal_plane_stress

Ley constitutiva: `ThermalLinearPlaneStress`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `THERMAL_EXPANSION_COEFFICIENT` | Expansión térmica [1/K] | number | `0.000012` | 1/K |  |
| `REFERENCE_TEMPERATURE` | Temperatura de referencia [K] | number | `293.15` | K |  |

### s_beam_2d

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

### s_beam_3d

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

### s_truss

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

### s_shell

Ley constitutiva: `ReissnerMindlinShellElasticConstitutiveLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### s_membrane

Ley constitutiva: `LinearElasticPlaneStress2DLaw`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### s_laminate

Ley constitutiva: `ThicknessIntegratedCompositeConstitutiveLaw`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `plies` | Capas: grosor,ángulo,E1,E2,nu12,G12 por fila (separadas por ;) | string | `"0.001,0,135000000000,10000000000,0.3,5000000000"` |  |  |

### s_hyperelastic_3d

Ley constitutiva: `HyperElastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### s_hyperelastic_plane_strain

Ley constitutiva: `HyperElasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### s_kirchhoff_3d

Ley constitutiva: `KirchhoffSaintVenant3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### s_kirchhoff_plane_strain

Ley constitutiva: `KirchhoffSaintVenantPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### s_kirchhoff_plane_stress

Ley constitutiva: `KirchhoffSaintVenantPlaneStress2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### s_plasticity_iso_3d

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

### s_plasticity_iso_plane_strain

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

### s_plasticity_iso_plane_stress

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

### s_plasticity_kin_3d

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

### s_plasticity_kin_plane_stress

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

### s_plasticity_finite_iso_3d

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

### s_plasticity_finite_iso_plane_stress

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

### s_plasticity_finite_kin_3d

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

### s_plasticity_finite_kin_plane_stress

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

### s_plasticity_j2_3d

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

### s_plasticity_j2_plane_strain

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

### s_damage_iso_3d

Ley constitutiva: `SmallStrainIsotropicDamageFactory`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Tipo de ablandamiento | int | `0` |  |  |

### s_damage_iso_plane_strain

Ley constitutiva: `SmallStrainIsotropicDamageFactory`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `SOFTENING_TYPE` | Tipo de ablandamiento | int | `0` |  |  |

### s_damage_iso_plane_stress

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

### s_damage_plastic_3d

Ley constitutiva: `AssociativePlasticDamageModel3DVonMises`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1000000` | Pa |  |
| `FRACTURE_ENERGY` | Energía de fractura [J/m²] | number | `100` | J/m² |  |
| `HARDENING_CURVE` | Curva de endurecimiento | int | `0` |  |  |

### s_viscous_maxwell_3d

Ley constitutiva: `ViscousGeneralizedMaxwell3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `VISCOUS_PARAMETER` | Parámetro viscoso | number | `0.15` |  |  |
| `DELAY_TIME` | Tiempo de retardo [s] | number | `100` | s |  |

### s_viscous_kelvin_3d

Ley constitutiva: `ViscousGeneralizedKelvin3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `210000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |
| `DELAY_TIME` | Tiempo de retardo [s] | number | `1` | s |  |

### s_point_mass

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `NODAL_MASS` | Masa puntual [kg] | number | `1` | kg |  |
| `NODAL_INERTIA` | Inercia rotacional [kg·m²] | vector3 |  | kg·m² |  |
| `NODAL_DISPLACEMENT_STIFFNESS` | Rigidez del muelle [N/m] | vector3 |  | N/m |  |
| `NODAL_DAMPING_RATIO` | Coeficiente de amortiguador [N·s/m] | vector3 |  | N·s/m |  |

### s_spring

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `NODAL_DISPLACEMENT_STIFFNESS` | Rigidez traslacional [N/m] | vector3 |  | N/m |  |
| `NODAL_ROTATIONAL_STIFFNESS` | Rigidez rotacional [N·m/rad] | vector3 |  | N·m/rad |  |
| `NODAL_DAMPING_RATIO` | Amortiguador traslacional [N·s/m] | vector3 |  | N·s/m |  |
| `NODAL_ROTATIONAL_DAMPING_RATIO` | Amortiguador rotacional [N·m·s/rad] | vector3 |  | N·m·s/rad |  |

### s_bushing

Ley constitutiva: —, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `NODAL_DISPLACEMENT_STIFFNESS` | Rigidez traslacional [N/m] | vector3 |  | N/m |  |
| `NODAL_ROTATIONAL_STIFFNESS` | Rigidez rotacional [N·m/rad] | vector3 |  | N·m/rad |  |

### s_line_mass

Ley constitutiva: —, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `CROSS_AREA` | Área de sección [m²] | number | `1` | m² |  |

### s_surface_mass

Ley constitutiva: —, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |

### t_thermal

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `CONDUCTIVITY` | Conductividad [W/(m·K)] | number | `0.6` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Calor específico [J/(kg·K)] | number | `4184` | J/(kg·K) |  |
<!-- END GENERATED: problemtype-thermoMechanical -->
