# Tipo de problema: Generic Coupling (CoSimulation)

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/cosim). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-cosim -->
**Acoplamiento genérico (CoSimulation)** (`cosim`) — Acoplamiento débil o fuerte particionado de los solvers fluido y estructural a través de CoSimulationApplication

- Etapa de análisis: `KratosMultiphysics.CoSimulationApplication.co_simulation_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Acoplamiento

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `couplingType` | Acoplamiento | enum | `"weak"` |  | weak, strong |
| `numCouplingIterations` | Iter. máx. de acoplamiento | int | `10` |  |  |
| `absTolerance` | Tolerancia absoluta | number | `0.00001` |  |  |
| `relTolerance` | Tolerancia relativa | number | `0.00001` |  |  |
| `accelerator` | Acelerador de convergencia | enum | `"mvqn"` |  | none, aitken, mvqn, iqnils |
| `aitkenInitAlpha` | Relajación inicial α₀ | number | `0.1` |  |  |
| `aitkenInitAlphaMax` | Tope de relajación inicial | number | `0.45` |  |  |
| `aitkenAlphaMax` | Relajación mayor | number | `2` |  |  |
| `aitkenAlphaMin` | Relajación menor | number | `-2` |  |  |
| `acceleratorAlpha` | Relajación cuasi-Newton α | number | `0.125` |  |  |
| `predictor` | Predictor | enum | `"average_value_based"` |  | average_value_based, linear_derivative_based, none |
| `predictorBeta` | Peso del predictor β | number | `0.5` |  |  |
| `mapperType` | Mapeador | enum | `"nearest_element"` |  | nearest_element, nearest_neighbor, barycentric |
| `aleMesh` | Mover la malla fluida (ALE) | bool | `false` |  |  |
| `meshSolver` | Solver de movimiento de malla | enum | `"structural_similarity"` |  | structural_similarity, laplacian |

### Fluido

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `f_strategy` | Estrategia | enum | `"monolithic"` |  | monolithic, fractional_step, stokes |
| `f_elementType` | Elemento | enum | `"qsvms"` |  | qsvms, dvms, fic, vms, weakly_compressible, axisymmetric, p2p1 |
| `f_timeIntegrated` | El elemento integra en el tiempo | bool | `false` |  |  |
| `f_ficBeta` | Beta FIC | number | `0.8` |  |  |
| `f_soundVelocity` | Velocidad del sonido | number | `1000000000000` | m/s |  |
| `f_nonNewtonian` | No newtoniano (Herschel-Bulkley) | bool | `false` |  |  |
| `f_powerLawK` | Índice de consistencia K | number | `0.000001` |  |  |
| `f_powerLawN` | Índice de ley de potencia n | number | `1` |  |  |
| `f_yieldStress` | Tensión de fluencia | number | `0` | Pa |  |
| `f_regularization` | Coeficiente de regularización | number | `100` |  |  |
| `f_forceSteadyState` | Forzar estado estacionario | bool | `false` |  |  |
| `f_timeOrder` | Orden temporal | int | `2` |  |  |
| `f_useSlipConditions` | Condiciones de deslizamiento en la piel | bool | `true` |  |  |
| `f_considerPeriodic` | Fronteras periódicas | bool | `false` |  |  |
| `f_timeScheme` | Esquema temporal | enum | `"bossak"` |  | bdf2, bossak |
| `f_bossakAlpha` | Alfa de Bossak | number | `-0.3` |  |  |
| `f_oss` | Subescalas ortogonales | bool | `false` |  |  |
| `f_dynamicTau` | Tau dinámico | number | `1` |  |  |
| `f_timeStepMode` | Paso temporal | enum | `"fixed"` |  | fixed, adaptive |
| `f_timeStep` | Paso temporal | number | `0.01` | s |  |
| `f_courantTarget` | Número de Courant objetivo | number | `1` |  |  |
| `f_minDeltaTime` | Paso temporal mín. | number | `0.0001` |  |  |
| `f_maxDeltaTime` | Paso temporal máx. | number | `0.1` |  |  |
| `f_refVelocity` | Velocidad de referencia (solo estimación) | number | `1` |  |  |
| `f_maxIterations` | Iter. máx. | int | `10` |  |  |
| `f_relVelTol` | Tol. rel. de velocidad | number | `0.001` |  |  |
| `f_absVelTol` | Tol. abs. de velocidad | number | `0.00001` |  |  |
| `f_relPresTol` | Tol. rel. de presión | number | `0.001` |  |  |
| `f_absPresTol` | Tol. abs. de presión | number | `0.00001` |  |  |
| `f_velocityTolerance` | Tolerancia de velocidad | number | `0.001` |  |  |
| `f_maxVelocityIterations` | Iter. máx. de velocidad | int | `4` |  |  |
| `f_predictorCorrector` | Predictor-corrector | bool | `false` |  |  |
| `f_pressureTolerance` | Tolerancia de presión | number | `0.001` |  |  |
| `f_maxPressureIterations` | Iter. máx. de presión | int | `4` |  |  |
| `f_gravityValue` | Gravedad | number | `0` | m/s² |  |
| `f_gravityDirection` | Dirección | vector3 | `[0,-1,0]` |  |  |
| `f_linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `f_linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `f_linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `f_preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `f_echoLevel` | Nivel de eco | int | `0` |  |  |
| `f_computeReactions` | Calcular reacciones | bool | `false` |  |  |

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
| `s_echoLevel` | Nivel de eco | int | `1` |  |  |

## Condiciones

### Cuerpo fluido (`f_parts`)

Lista: `list_other_processes`

### Velocidad inicial (`f_initialVelocity`)

Lista: `fluid_initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Presión inicial (`f_initialPressure`)

Lista: `fluid_initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Temperatura inicial (`f_initialTemperature`)

Lista: `fluid_initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [K] | number | `293.15` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Velocidad de entrada (`f_inlet`)

Lista: `fluid_boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | \|v\| [m/s] | number | `1` |  |  |
| `modulusExpression` | Expresión \|v\| | string | `""` |  |  |
| `intervalStart` | Activo desde [s] | number | `0` |  |  |
| `intervalEnd` | Activo hasta [s] | string | `"End"` |  |  |
| `direction` | Dirección | enum | `"automatic_inwards_normal"` |  | automatic_inwards_normal, automatic_outwards_normal, x, y, z |

### Presión de salida (`f_outlet`)

Lista: `fluid_boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Presión [Pa] | number | `0` |  |  |
| `hydrostatic` | Agregar contribución hidrostática | bool | `false` |  |  |
| `hTop` | Altura superior [m] | number | `0` |  |  |

### Pared de deslizamiento (`f_slip`)

Lista: `fluid_boundary_conditions_process_list`

### Pared sin deslizamiento (`f_noSlip`)

Lista: `fluid_boundary_conditions_process_list`

### Ley de pared (`f_wallLaw`)

Lista: `fluid_boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `wallModel` | Modelo de pared | enum | `"navier_slip"` |  | navier_slip, linear_log |
| `slipLength` | Longitud de deslizamiento [m] | number | `0.001` |  |  |
| `yWall` | Distancia de pared [m] | number | `0.001` |  |  |

### Restricciones de velocidad personalizadas (`f_velocityConstraints`)

Lista: `fluid_boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Restricciones de presión personalizadas (`f_pressureConstraints`)

Lista: `fluid_boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Frontera periódica (`f_periodic`)

Lista: `fluid_boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `master` | Frontera master | smp | `""` |  |  |
| `translation` | Dirección de traslación | vector3 | `[1,0,0]` |  |  |
| `magnitude` | Distancia de traslación [m] | number | `1` |  |  |

### Fuerzas y momentos sobre un cuerpo (`f_flowForces`)

Lista: `fluid_auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `referencePoint` | Punto de referencia de momento | vector3 | `[0,0,0]` |  |  |
| `writeMoments` | Escribir momentos | bool | `true` |  |  |
| `printToScreen` | Imprimir en pantalla | bool | `false` |  |  |

### Coeficientes aerodinámicos (`f_aerodynamicCoefficients`)

Lista: `fluid_auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `referenceArea` | Área de referencia [m²] | number | `1` |  |  |
| `referenceChord` | Cuerda de referencia [m] | number | `1` |  |  |
| `dynamicPressure` | Presión dinámica [Pa] | number | `1` |  |  |
| `referencePoint` | Punto de referencia de momento | vector3 | `[0,0,0]` |  |  |
| `printToScreen` | Imprimir en pantalla | bool | `false` |  |  |

### Coeficiente de presión (`f_pressureCoefficient`)

Lista: `fluid_auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `freestreamDensity` | Densidad de corriente libre [kg/m³] | number | `1.204` |  |  |
| `freestreamVelocity` | Velocidad de corriente libre [m/s] | number | `1` |  |  |
| `freestreamPressure` | Presión de corriente libre [Pa] | number | `0` |  |  |

### Y+ de pared (`f_yPlus`)

Lista: `fluid_auxiliar_process_list`

### Desplazamiento de malla ALE (`aleMeshBC`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Interfaz de acoplamiento (lado fluido) (`fluidInterface`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Cuerpo estructural (`s_parts`)

Lista: `list_other_processes`

### Desplazamiento (`s_displacement`)

Lista: `structure_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Rotación (`s_rotation`)

Lista: `structure_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [rad] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Presión (`s_pressure`)

Lista: `structure_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Deformación volumétrica (`s_volumetricStrain`)

Lista: `structure_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor | number | `0` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Velocidad inicial (`s_initialVelocity`)

Lista: `structure_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Aceleración inicial (`s_initialAcceleration`)

Lista: `structure_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Velocidad angular (`s_angularVelocity`)

Lista: `structure_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [rad/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Aceleración angular (`s_angularAcceleration`)

Lista: `structure_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [rad/s²] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Temperatura (`s_temperature`)

Lista: `structure_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [K] | number | `293.15` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Muelle (`s_spring`)

Lista: `structure_loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `stiffness` | Rigidez [N/m] | vector3 | `[0,0,1000]` |  |  |
| `damping` | Razón de amortiguamiento | vector3 | `[0,0,0]` |  |  |
| `rotationalStiffness` | Rigidez rotacional [N·m/rad] | vector3 | `[0,0,0]` |  |  |
| `rotationalDamping` | Razón de amortiguamiento rotacional | vector3 | `[0,0,0]` |  |  |
| `partnerPart` | Parte compañera (en blanco = tierra) | smp |  |  |  |

### Masa puntual (`s_pointMass`)

Lista: `structure_loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `mass` | Masa por nodo [kg] | number | `1` | kg |  |
| `inertia` | Inercia rotacional [kg·m²] | number | `0` | kg·m² |  |

### Enlace rígido (`s_rigidLink`)

Lista: `structure_constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Parte master | smp |  |  |  |

### Simetría cíclica (`s_cyclicLink`)

Lista: `structure_constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `masterPart` | Parte master | smp |  |  |  |
| `axis` | Eje de rotación | enum | `"z"` |  | x, y, z |
| `angle` | Ángulo del sector [deg] | number | `90` | ° |  |
| `tolerance` | Tolerancia de emparejamiento [m] | number | `0` | m |  |

### Carga centrífuga (`s_centrifugal`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `axis` | Eje de rotación | enum | `"z"` |  | x, y, z |
| `omega` | Velocidad angular [rad/s] | number | `0` | rad/s |  |

### Excitación de base (mesa vibradora) (`s_baseExcitation`)

Lista: `structure_loads_process_list` — marca un SubModelPart, no emite ningún proceso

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

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [m/s²] | number | `9.81` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Carga puntual (`s_pointLoad`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Momento puntual (`s_pointMoment`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N·m] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Carga puntual imaginaria (`s_imaginaryPointLoad`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |

### Carga móvil (`s_movingLoad`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |
| `velocity` | Velocidad [m/s] | number | `1` |  |  |
| `motionDirection` | Dirección del movimiento | vector3 | `[1,0,0]` |  |  |
| `origin` | Origen [m] | vector3 | `[0,0,0]` |  |  |
| `motionType` | Tipo de movimiento | enum | `"base"` |  | base, total |

### Carga lineal (`s_lineLoad`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N/m] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | El módulo es | enum | `"distributed"` |  | distributed, total |

### Carga superficial (`s_surfaceLoad`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo [N/m²] | number | `0` |  |  |
| `direction` | Dirección | vector3 | `[0,0,-1]` |  |  |
| `loadMode` | El módulo es | enum | `"distributed"` |  | distributed, total |

### Remote force and moment (`s_remoteLoad`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `point` | Point | vector3 | `[0,0,0]` |  |  |
| `force` | Force [N] | vector3 | `[0,0,0]` |  |  |
| `moment` | Moment [N·m] | vector3 | `[0,0,0]` |  |  |

### Bearing load (`s_bearingLoad`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `force` | Force [N] | vector3 | `[0,0,0]` |  |  |
| `seat` | Cylinder | enum | `"hole"` |  | hole, shaft |

### Gear load (`s_gearLoad`)

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `diameter` | Pitch diameter [m] | number | `0.1` |  |  |
| `torque` | Torque on the shaft [N·m] | number | `0` |  |  |
| `pressureAngle` | Pressure angle [deg] | number | `20` |  |  |
| `meshDirection` | Direction from the axis to the mesh point | vector3 | `[0,1,0]` |  |  |

### Belt load (`s_beltLoad`)

Lista: `structure_loads_process_list`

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

Lista: `structure_loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |

### Interfaz de acoplamiento (lado estructura) (`structureInterface`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

## Leyes de material

### newtonian_3d

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.001` | Pa·s |  |

### newtonian_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.001` | Pa·s |  |

### bingham_3d

Ley constitutiva: `Bingham3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad plástica [Pa·s] | number | `0.001` | Pa·s |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1` | Pa |  |
| `REGULARIZATION_COEFFICIENT` | Coeficiente de regularización | number | `100` |  |  |

### bingham_2d

Ley constitutiva: `Bingham2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad plástica [Pa·s] | number | `0.001` | Pa·s |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1` | Pa |  |
| `REGULARIZATION_COEFFICIENT` | Coeficiente de regularización | number | `100` |  |  |

### herschel_bulkley_3d

Ley constitutiva: `HerschelBulkley3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `YIELD_STRESS` | Tensión de fluencia [Pa] | number | `1` | Pa |  |
| `POWER_LAW_K` | Índice de consistencia K | number | `0.001` |  |  |
| `POWER_LAW_N` | Índice de ley de potencia n | number | `1` |  |  |
| `REGULARIZATION_COEFFICIENT` | Coeficiente de regularización | number | `100` |  |  |

### temperature_dependent_3d

Ley constitutiva: `NewtonianTemperatureDependent3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `TEMPERATURE_TABLE` | Tabla de viscosidad [K, Pa·s] | string | `"293.15,1e-3; 373.15,2.8e-4"` |  |  |

### temperature_dependent_2d

Ley constitutiva: `NewtonianTemperatureDependent2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `TEMPERATURE_TABLE` | Tabla de viscosidad [K, Pa·s] | string | `"293.15,1e-3; 373.15,2.8e-4"` |  |  |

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
<!-- END GENERATED: problemtype-cosim -->
