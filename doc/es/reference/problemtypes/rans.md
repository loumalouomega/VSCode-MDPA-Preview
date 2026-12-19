# Tipo de problema: Turbulent Flow (RANS)

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/rans). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-rans -->
**Flujo turbulento (RANS)** (`rans`) — Navier-Stokes incompresible con un modelo de turbulencia de dos ecuaciones (k-epsilon, k-omega, k-omega SST) y una función de pared (RANSApplication)

- Etapa de análisis: `KratosMultiphysics.RANSApplication.rans_analysis`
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
| `gravityValue` | Gravedad | number | `0` | m/s² |  |
| `gravityDirection` | Dirección | vector3 | `[0,-1,0]` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Calcular reacciones | bool | `false` |  |  |
| `flowSolver` | Solver de flujo | enum | `"monolithic"` |  | monolithic, fractional_step |
| `turbulenceModel` | Modelo de turbulencia | enum | `"k_epsilon"` |  | k_epsilon, k_omega, k_omega_sst |
| `elementType` | Elemento de flujo | enum | `"vms"` |  | vms, qsvms |
| `oss` | Subescalas ortogonales | bool | `false` |  |  |
| `dynamicTau` | Tau dinámico | number | `0.01` |  |  |
| `scheme` | Esquema temporal | enum | `"steady"` |  | steady, bdf2, bossak |
| `bossakAlpha` | Alfa de Bossak | number | `-0.3` |  |  |
| `stabilization` | Estabilización de turbulencia | enum | `"algebraic_flux_corrected"` |  | algebraic_flux_corrected, residual_based_flux_corrected, non_linear_cross_wind_dissipation |
| `wallFrictionMethod` | Velocidad de fricción de pared | enum | `"velocity_based"` |  | velocity_based, turbulent_kinetic_energy_based |
| `freestreamSpeed` | Velocidad de corriente libre [m/s] | number | `1` |  |  |
| `turbulenceIntensity` | Intensidad de turbulencia | number | `0.01` |  |  |
| `turbulenceLength` | Escala de longitud de turbulencia [m] | number | `0.01` |  |  |
| `maxIterations` | Iteraciones máx. de flujo | int | `20` |  |  |
| `velocityTolerance` | Tolerancia de velocidad | number | `0.001` |  |  |
| `pressureTolerance` | Tolerancia de presión | number | `0.001` |  |  |
| `maxVelocityIterations` | Iteraciones máx. de velocidad | int | `20` |  |  |
| `maxPressureIterations` | Iteraciones máx. de presión | int | `1` |  |  |
| `turbulenceTolerance` | Tolerancia de turbulencia | number | `0.001` |  |  |
| `turbulenceIterations` | Iteraciones de turbulencia por paso | int | `3` |  |  |
| `couplingIterations` | Iteraciones de acoplamiento | int | `1` |  |  |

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

### Pared (función de pared) (`ransWall`)

Lista: `constraints_process_list`

## Leyes de material

### rans_newtonian_3d

Ley constitutiva: `RansNewtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1.204` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.00001825` | Pa·s |  |

### rans_newtonian_2d

Ley constitutiva: `RansNewtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1.204` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.00001825` | Pa·s |  |

### rans_wall

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `WALL_SMOOTHNESS_BETA` | Constante de suavidad de pared B | number | `5.2` |  |  |
<!-- END GENERATED: problemtype-rans -->
