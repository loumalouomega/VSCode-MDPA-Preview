# Tipo de problema: Conjugate Heat Transfer

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/conjugateHeatTransfer). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-conjugateHeatTransfer -->
**Transferencia de calor conjugada** (`conjugateHeatTransfer`) — Intercambio de calor entre un fluido convectivo y un sólido conductor a través de una interfaz compartida (ConvectionDiffusion)

- Etapa de análisis: `KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Fluido y acoplamiento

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
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Calcular reacciones | bool | `false` |  |  |
| `gravityVector` | Gravedad | vector3 | `[0,-9.81,0]` | m/s² |  |
| `ambientTemperature` | Temperatura ambiente | number | `293.15` | K |  |
| `chtMaxIteration` | Iter. máx. de acoplamiento | int | `10` |  |  |
| `chtTolerance` | Tolerancia relativa de temperatura | number | `0.00001` |  |  |

### Térmico fluido

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `t_analysisType` | Linealidad | enum | `"linear"` |  | linear, non_linear |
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
| `t_bodyHeat` | Fuente de calor volumétrica [W/m³] | number | `0` |  |  |

### Sólido

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `s_analysisType` | Linealidad | enum | `"linear"` |  | linear, non_linear |
| `s_convergenceCriterion` | Criterio de convergencia | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `s_residualRelTol` | Tol. rel. residual | number | `0.00001` |  |  |
| `s_residualAbsTol` | Tol. abs. residual | number | `1e-7` |  |  |
| `s_temperatureRelTol` | Tol. rel. de temperatura | number | `0.00001` |  |  |
| `s_temperatureAbsTol` | Tol. abs. de temperatura | number | `1e-7` |  |  |
| `s_maxIteration` | Iter. máx. | int | `10` |  |  |
| `s_lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `s_linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `s_linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `s_linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `s_preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `s_computeReactions` | Calcular reacciones | bool | `false` |  |  |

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

### Térmico · Resistencia de contacto (`t_contactResistance`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `partnerPart` | Parte compañera | smp |  |  |  |
| `thickness` | Grosor de capa [m] | number | `0.001` | m |  |
| `resistance` | Resistencia de contacto [K·m²/W] | number | `0.0001` | K·m²/W |  |

### Térmico · Temperatura inicial (`t_initialTemperature`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [K] | number | `293.15` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Térmico · Temperatura fija (`t_temperature`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Temperatura [K] | number | `293.15` |  |  |

### Térmico · Flujo de calor (volumen) (`t_heatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Flujo de calor [W/m³] | number | `0` |  |  |

### Térmico · Flujo de calor por cara (`t_faceHeatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [W/m²] | number | `0` |  |  |

### Térmico · Cara térmica (radiación / convección) (`t_thermalFace`)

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

### Interfaz térmica fluida (`fluidThermalInterface`)

Lista: `constraints_process_list`

### Cuerpo sólido (`s_parts`)

Lista: `solid_list_other_processes`

### Resistencia de contacto (`s_contactResistance`)

Lista: `solid_list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `partnerPart` | Parte compañera | smp |  |  |  |
| `thickness` | Grosor de capa [m] | number | `0.001` | m |  |
| `resistance` | Resistencia de contacto [K·m²/W] | number | `0.0001` | K·m²/W |  |

### Temperatura inicial (`s_initialTemperature`)

Lista: `solid_initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [K] | number | `293.15` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Temperatura fija (`s_temperature`)

Lista: `solid_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Temperatura [K] | number | `293.15` |  |  |

### Flujo de calor (volumen) (`s_heatFlux`)

Lista: `solid_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Flujo de calor [W/m³] | number | `0` |  |  |

### Flujo de calor por cara (`s_faceHeatFlux`)

Lista: `solid_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [W/m²] | number | `0` |  |  |

### Cara térmica (radiación / convección) (`s_thermalFace`)

Lista: `solid_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `ambientTemperature` | Temperatura ambiente [K] | number | `273.15` |  |  |
| `addRadiation` | Agregar radiación ambiente | bool | `false` |  |  |
| `emissivity` | Emisividad | number | `0` |  |  |
| `addConvection` | Agregar convección ambiente | bool | `false` |  |  |
| `convectionCoefficient` | Coeficiente de convección [W/(m²·K)] | number | `0` |  |  |
| `stillAir` | Correlaciones de aire quieto (actualizar el coeficiente por paso) | bool | `false` |  |  |
| `gravity` | Gravedad [m/s²] | vector3 | `[0,-9.81,0]` |  |  |

### Interfaz térmica sólida (`solidThermalInterface`)

Lista: `solid_constraints_process_list`

## Leyes de material

### newtonian_3d

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.001` | Pa·s |  |
| `CONDUCTIVITY` | Conductividad térmica [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Calor específico [J/(kg·K)] | number | `1012` | J/(kg·K) |  |

### newtonian_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.001` | Pa·s |  |
| `CONDUCTIVITY` | Conductividad térmica [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Calor específico [J/(kg·K)] | number | `1012` | J/(kg·K) |  |

### temperature_dependent_3d

Ley constitutiva: `NewtonianTemperatureDependent3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `TEMPERATURE_TABLE` | Tabla de viscosidad [K, Pa·s] | string | `"293.15,1e-3; 373.15,2.8e-4"` |  |  |
| `CONDUCTIVITY` | Conductividad térmica [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Calor específico [J/(kg·K)] | number | `1012` | J/(kg·K) |  |

### temperature_dependent_2d

Ley constitutiva: `NewtonianTemperatureDependent2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `TEMPERATURE_TABLE` | Tabla de viscosidad [K, Pa·s] | string | `"293.15,1e-3; 373.15,2.8e-4"` |  |  |
| `CONDUCTIVITY` | Conductividad térmica [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Calor específico [J/(kg·K)] | number | `1012` | J/(kg·K) |  |

### solid_thermal

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `CONDUCTIVITY` | Conductividad [W/(m·K)] | number | `0.6` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Calor específico [J/(kg·K)] | number | `4184` | J/(kg·K) |  |
<!-- END GENERATED: problemtype-conjugateHeatTransfer -->
