# Tipo de problema: Two Fluids

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/twoFluids). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-twoFluids -->
**Dos fluidos** (`twoFluids`) — Dos fluidos incompresibles inmiscibles separados por una interfaz level set (FluidDynamicsApplication)

- Etapa de análisis: `KratosMultiphysics.FluidDynamicsApplication.fluid_dynamics_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `considerPeriodic` | Fronteras periódicas | bool | `false` |  |  |
| `timeStepMode` | Paso temporal | enum | `"fixed"` |  | fixed, adaptive |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.01` | s |  |
| `courantTarget` | Número de Courant objetivo | number | `1` |  |  |
| `minDeltaTime` | Paso temporal mín. | number | `0.0001` |  |  |
| `maxDeltaTime` | Paso temporal máx. | number | `0.1` |  |  |
| `refVelocity` | Velocidad de referencia (solo estimación) | number | `1` |  |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `relVelTol` | Tol. rel. de velocidad | number | `0.001` |  |  |
| `absVelTol` | Tol. abs. de velocidad | number | `0.00001` |  |  |
| `relPresTol` | Tol. rel. de presión | number | `0.001` |  |  |
| `absPresTol` | Tol. abs. de presión | number | `0.00001` |  |  |
| `gravityValue` | Gravedad | number | `0` | m/s² |  |
| `gravityDirection` | Dirección | vector3 | `[0,-1,0]` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Calcular reacciones | bool | `false` |  |  |
| `maxIterations` | Iteraciones máximas | int | `7` |  |  |
| `timeOrder` | Orden temporal | int | `2` |  |  |
| `dynamicTau` | Tau dinámico | number | `1` |  |  |
| `surfaceTension` | Tensión superficial | bool | `false` |  |  |
| `massSource` | Fuente de masa | bool | `false` |  |  |
| `momentumCorrection` | Corrección de momento | bool | `false` |  |  |
| `accelerationLimitation` | Limitación de aceleración | bool | `true` |  |  |
| `distanceMode` | Campo de distancia | enum | `"from_mdpa"` |  | from_mdpa, from_GiD_file |
| `distanceFile` | Archivo de distancia | string | `""` |  |  |
| `levelsetMaxCfl` | CFL de interfaz | number | `1` |  |  |
| `levelsetSubsteps` | Subpasos de interfaz | int | `0` |  |  |
| `eulerianErrorCompensation` | Compensación de error euleriana | bool | `false` |  |  |
| `distanceReinitialization` | Reinicialización | enum | `"variational"` |  | none, variational, parallel |
| `redistanceLayers` | Capas paralelas de re-distancia | int | `25` |  |  |
| `distanceSmoothing` | Suavizado de distancia | bool | `false` |  |  |
| `distanceSmoothingCoefficient` | Coeficiente de suavizado | number | `1` |  |  |
| `distanceThreshold` | Umbral de distancia | number | `0.00001` |  |  |
| `avoidAlmostEmpty` | Evitar elementos casi vacíos | bool | `false` |  |  |
| `deactivateFullNegative` | Desactivar elementos totalmente negativos | bool | `false` |  |  |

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

### Y+ de pared (`yPlus`)

Lista: `auxiliar_process_list`

### Entrada de dos fluidos (`twoFluidsInlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `interfaceNormal` | Normal de interfaz | vector3 | `[0,0,1]` |  |  |
| `pointOnInterface` | Punto en la interfaz | vector3 | `[0,0,0]` |  |  |
| `transitionRadius` | Radio de transición [m] | number | `0.05` |  |  |
| `modulus1` | Velocidad del fluido 1 | string | `"1.0"` |  |  |
| `modulus2` | Velocidad del fluido 2 | string | `"0.0"` |  |  |
| `direction` | Dirección | vector3 | `[1,0,0]` |  |  |

### Comprobación de conservación de masa (`massConservationCheck`)

Lista: `auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `perform` | Corregir la interfaz | bool | `true` |  |  |
| `frequency` | Corrección cada [pasos] | int | `20` |  |  |
| `log` | Escribir un archivo de log | bool | `true` |  |  |

## Leyes de material

### phase_1_3d

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.001` | Pa·s |  |
| `SURFACE_TENSION_COEFFICIENT` | Coeficiente de tensión superficial [N/m] | number | `0` | N/m |  |

### phase_1_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.001` | Pa·s |  |
| `SURFACE_TENSION_COEFFICIENT` | Coeficiente de tensión superficial [N/m] | number | `0` | N/m |  |

### phase_2_3d

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.000018` | Pa·s |  |
| `SURFACE_TENSION_COEFFICIENT` | Coeficiente de tensión superficial [N/m] | number | `0` | N/m |  |

### phase_2_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.000018` | Pa·s |  |
| `SURFACE_TENSION_COEFFICIENT` | Coeficiente de tensión superficial [N/m] | number | `0` | N/m |  |
<!-- END GENERATED: problemtype-twoFluids -->
