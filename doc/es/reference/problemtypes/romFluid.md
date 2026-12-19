# Tipo de problema: ROM · Fluid Dynamics

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/romFluid). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-romFluid -->
**ROM · Dinámica de fluidos** (`romFluid`) — Modelo de orden reducido (ROM POD-Galerkin y HROM) de Dinámica de fluidos, entrenado sobre valores muestreados del caso (RomApplication)

- Etapa de análisis: `KratosMultiphysics.FluidDynamicsApplication.fluid_dynamics_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `strategy` | Estrategia | enum | `"monolithic"` |  | monolithic, fractional_step, stokes |
| `elementType` | Elemento | enum | `"qsvms"` |  | qsvms, dvms, fic, vms, weakly_compressible, axisymmetric, p2p1 |
| `timeIntegrated` | El elemento integra en el tiempo | bool | `false` |  |  |
| `ficBeta` | Beta FIC | number | `0.8` |  |  |
| `soundVelocity` | Velocidad del sonido | number | `1000000000000` | m/s |  |
| `nonNewtonian` | No newtoniano (Herschel-Bulkley) | bool | `false` |  |  |
| `powerLawK` | Índice de consistencia K | number | `0.000001` |  |  |
| `powerLawN` | Índice de ley de potencia n | number | `1` |  |  |
| `yieldStress` | Tensión de fluencia | number | `0` | Pa |  |
| `regularization` | Coeficiente de regularización | number | `100` |  |  |
| `forceSteadyState` | Forzar estado estacionario | bool | `false` |  |  |
| `timeOrder` | Orden temporal | int | `2` |  |  |
| `useSlipConditions` | Condiciones de deslizamiento en la piel | bool | `true` |  |  |
| `considerPeriodic` | Fronteras periódicas | bool | `false` |  |  |
| `timeScheme` | Esquema temporal | enum | `"bossak"` |  | bdf2, bossak |
| `bossakAlpha` | Alfa de Bossak | number | `-0.3` |  |  |
| `oss` | Subescalas ortogonales | bool | `false` |  |  |
| `dynamicTau` | Tau dinámico | number | `1` |  |  |
| `timeStepMode` | Paso temporal | enum | `"fixed"` |  | fixed, adaptive |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.01` | s |  |
| `courantTarget` | Número de Courant objetivo | number | `1` |  |  |
| `minDeltaTime` | Paso temporal mín. | number | `0.0001` |  |  |
| `maxDeltaTime` | Paso temporal máx. | number | `0.1` |  |  |
| `refVelocity` | Velocidad de referencia (solo estimación) | number | `1` |  |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `maxIterations` | Iter. máx. | int | `10` |  |  |
| `relVelTol` | Tol. rel. de velocidad | number | `0.001` |  |  |
| `absVelTol` | Tol. abs. de velocidad | number | `0.00001` |  |  |
| `relPresTol` | Tol. rel. de presión | number | `0.001` |  |  |
| `absPresTol` | Tol. abs. de presión | number | `0.00001` |  |  |
| `velocityTolerance` | Tolerancia de velocidad | number | `0.001` |  |  |
| `maxVelocityIterations` | Iter. máx. de velocidad | int | `4` |  |  |
| `predictorCorrector` | Predictor-corrector | bool | `false` |  |  |
| `pressureTolerance` | Tolerancia de presión | number | `0.001` |  |  |
| `maxPressureIterations` | Iter. máx. de presión | int | `4` |  |  |
| `gravityValue` | Gravedad | number | `0` | m/s² |  |
| `gravityDirection` | Dirección | vector3 | `[0,-1,0]` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Calcular reacciones | bool | `false` |  |  |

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

### Cuerpo fluido (`parts`)

Lista: `list_other_processes`

### Velocidad inicial (`initialVelocity`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Presión inicial (`initialPressure`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Temperatura inicial (`initialTemperature`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [K] | number | `293.15` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Velocidad de entrada (`inlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | \|v\| [m/s] | number | `1` |  |  |
| `modulusExpression` | Expresión \|v\| | string | `""` |  |  |
| `intervalStart` | Activo desde [s] | number | `0` |  |  |
| `intervalEnd` | Activo hasta [s] | string | `"End"` |  |  |
| `direction` | Dirección | enum | `"automatic_inwards_normal"` |  | automatic_inwards_normal, automatic_outwards_normal, x, y, z |

### Presión de salida (`outlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Presión [Pa] | number | `0` |  |  |
| `hydrostatic` | Agregar contribución hidrostática | bool | `false` |  |  |
| `hTop` | Altura superior [m] | number | `0` |  |  |

### Pared de deslizamiento (`slip`)

Lista: `constraints_process_list`

### Pared sin deslizamiento (`noSlip`)

Lista: `constraints_process_list`

### Ley de pared (`wallLaw`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `wallModel` | Modelo de pared | enum | `"navier_slip"` |  | navier_slip, linear_log |
| `slipLength` | Longitud de deslizamiento [m] | number | `0.001` |  |  |
| `yWall` | Distancia de pared [m] | number | `0.001` |  |  |

### Restricciones de velocidad personalizadas (`velocityConstraints`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Restricciones de presión personalizadas (`pressureConstraints`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [Pa] | number | `0` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Frontera periódica (`periodic`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `master` | Frontera master | smp | `""` |  |  |
| `translation` | Dirección de traslación | vector3 | `[1,0,0]` |  |  |
| `magnitude` | Distancia de traslación [m] | number | `1` |  |  |

### Fuerzas y momentos sobre un cuerpo (`flowForces`)

Lista: `auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `referencePoint` | Punto de referencia de momento | vector3 | `[0,0,0]` |  |  |
| `writeMoments` | Escribir momentos | bool | `true` |  |  |
| `printToScreen` | Imprimir en pantalla | bool | `false` |  |  |

### Coeficientes aerodinámicos (`aerodynamicCoefficients`)

Lista: `auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `referenceArea` | Área de referencia [m²] | number | `1` |  |  |
| `referenceChord` | Cuerda de referencia [m] | number | `1` |  |  |
| `dynamicPressure` | Presión dinámica [Pa] | number | `1` |  |  |
| `referencePoint` | Punto de referencia de momento | vector3 | `[0,0,0]` |  |  |
| `printToScreen` | Imprimir en pantalla | bool | `false` |  |  |

### Coeficiente de presión (`pressureCoefficient`)

Lista: `auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `freestreamDensity` | Densidad de corriente libre [kg/m³] | number | `1.204` |  |  |
| `freestreamVelocity` | Velocidad de corriente libre [m/s] | number | `1` |  |  |
| `freestreamPressure` | Presión de corriente libre [Pa] | number | `0` |  |  |

### Y+ de pared (`yPlus`)

Lista: `auxiliar_process_list`

### Estadísticas en puntos de integración (`integrationStats`)

Lista: `auxiliar_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `statisticType` | Estadística | enum | `"average"` |  | average, variance, third_order_moment |
| `variable` | Variable(s) | string | `"VELOCITY"` |  |  |
| `tags` | Etiquetas | string | `""` |  |  |
| `outputFile` | Archivo de salida | string | `"statistics"` |  |  |
| `startTime` | Tiempo inicial [s] | number | `0` |  |  |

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
<!-- END GENERATED: problemtype-romFluid -->
