# Tipo de problema: Shallow Water

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/shallowWater). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-shallowWater -->
**Aguas someras** (`shallowWater`) — Flujos 2D de aguas someras con superficie libre: estabilizado, Boussinesq y ondas lineales (ShallowWaterApplication)

- Etapa de análisis: `KratosMultiphysics.ShallowWaterApplication.shallow_water_analysis`
- Model part raíz: `main_model_part`
- Archivo de materiales: `TopographyMaterials.json`
- Tamaños de dominio: 2

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `solver` | Tipo de solución | enum | `"stabilized_shallow_water_solver"` |  | stabilized_shallow_water_solver, boussinesq_solver, wave_solver |
| `scheme` | Esquema | enum | `"bdf"` |  | bdf, Adams-Moulton, cn |
| `timeIntegrationOrder` | Orden de integración | int | `2` |  |  |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `adaptiveStep` | Paso temporal automático (CFL) | bool | `false` |  |  |
| `timeStep` | Paso temporal | number | `0.01` | s |  |
| `cflNumber` | Número CFL | number | `1` |  |  |
| `minDeltaTime` | Paso temporal mín. | number | `0.0001` |  |  |
| `maxDeltaTime` | Paso temporal máx. | number | `1` |  |  |
| `maxIterations` | Iter. máx. | int | `10` |  |  |
| `stabilizationFactor` | Factor de estabilización | number | `0.01` |  |  |
| `shockCapturing` | Captura de choques | enum | `"residual_viscosity"` |  | residual_viscosity, gradient_jump, flux_correction |
| `shockCapturingFactor` | Factor de captura de choques | number | `0.5` |  |  |
| `gravity` | Gravedad | number | `9.81` | m/s² |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

## Condiciones

### Dominio de agua (`parts`)

Lista: `list_other_processes`

### Nivel de agua inicial (`initialWaterLevel`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `variable` | Variable | enum | `"HEIGHT"` |  | HEIGHT, FREE_SURFACE_ELEVATION |
| `value` | Valor [m] | number | `1` |  |  |
| `setMinimumHeight` | Fijar una altura mínima | bool | `false` |  |  |
| `minimumHeight` | Altura mínima [m] | number | `0.001` |  |  |

### Perturbación inicial (`initialPerturbation`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `variable` | Variable | enum | `"HEIGHT"` |  | HEIGHT, FREE_SURFACE_ELEVATION |
| `maximumPerturbation` | Valor máximo [m] | number | `1` |  |  |
| `distanceOfInfluence` | Distancia de influencia [m] | number | `1` |  |  |
| `defaultValue` | Valor por defecto [m] | number | `0` |  |  |
| `sourceCoordinates` | Punto fuente | vector3 | `[0,0,0]` |  |  |

### Caudal impuesto (`imposedFlowRate`)

Lista: `boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | q [m²/s] | vector3 | `[0,0,0]` |  |  |

### Velocidad impuesta (`imposedVelocity`)

Lista: `boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | v [m/s] | vector3 | `[0,0,0]` |  |  |

### Superficie libre impuesta (`imposedFreeSurface`)

Lista: `boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Elevación [m] | number | `0` |  |  |

### Pared de deslizamiento (`slip`)

Lista: `boundary_conditions_process_list`

### Topografía (`topography`)

Lista: `topography_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Expresión z(x,y) | string | `"0.0"` |  |  |

## Leyes de material

### manning

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MANNING` | Coeficiente de Manning | number | `0.01` |  |  |
<!-- END GENERATED: problemtype-shallowWater -->
