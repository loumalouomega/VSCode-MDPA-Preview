# Tipo de problema: Embedded Fluid

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/embeddedFluid). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-embeddedFluid -->
**Fluido embebido** (`embeddedFluid`) — Navier-Stokes monolítico en una malla no conforme con un cuerpo embebido dado por un campo de distancia (FluidDynamicsApplication)

- Etapa de análisis: `KratosMultiphysics.FluidDynamicsApplication.fluid_dynamics_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `considerPeriodic` | Fronteras periódicas | bool | `false` |  |  |
| `dynamicTau` | Tau dinámico | number | `0.01` |  |  |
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
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Calcular reacciones | bool | `false` |  |  |
| `timeOrder` | Orden temporal | int | `2` |  |  |
| `embeddedFormulation` | Elemento embebido | enum | `"embedded_navier_stokes"` |  | embedded_navier_stokes, embedded_weakly_compressible_navier_stokes, embedded_ausas_navier_stokes, embedded_weakly_compressible_navier_stokes_discontinuous |
| `isSlip` | Frontera embebida de deslizamiento | bool | `false` |  |  |
| `penaltyCoefficient` | Coeficiente de penalización | number | `10` |  |  |
| `slipLength` | Longitud de deslizamiento [m] | number | `0.001` |  |  |
| `distanceMode` | Campo de distancia | enum | `"from_mdpa"` |  | from_mdpa, from_GiD_file |
| `distanceConvention` | Distance sign | enum | `"negativeInBody"` |  | negativeInBody, negativeInFluid |
| `distanceFile` | Archivo de distancia | string | `""` |  |  |
| `correctDistance` | Corregir la distancia en cada paso | bool | `false` |  |  |
| `computeDrag` | Calcular arrastre embebido | bool | `false` |  |  |
| `writeDragFile` | Escribir archivo de arrastre | bool | `true` |  |  |
| `printDrag` | Imprimir arrastre en pantalla | bool | `false` |  |  |
| `meshAdaptivity` | Adaptatividad de malla | bool | `false` |  |  |
| `adaptInitialStep` | Primer paso de remallado | int | `1` |  |  |
| `adaptStepFrequency` | Frecuencia de paso de remallado | int | `0` |  |  |
| `adaptInitialRemeshing` | Remallado inicial | bool | `false` |  |  |
| `anisotropicRatio` | Razón anisótropa | number | `0.01` |  |  |
| `boundaryLayerRatio` | Razón de tamaño mínimo de capa límite | number | `2` |  |  |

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

### newtonian_3d_weakly_compressible

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.001` | Pa·s |  |
| `SOUND_VELOCITY` | Velocidad del sonido [m/s] | number | `1500` | m/s |  |
<!-- END GENERATED: problemtype-embeddedFluid -->
