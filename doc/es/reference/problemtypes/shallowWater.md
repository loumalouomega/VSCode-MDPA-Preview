# Tipo de problema: Shallow Water

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-shallowWater -->
**Shallow Water** (`shallowWater`) — 2D free-surface shallow-water flows: stabilized, Boussinesq and linear waves (ShallowWaterApplication)

- Etapa de análisis: `KratosMultiphysics.ShallowWaterApplication.shallow_water_analysis`
- Model part raíz: `main_model_part`
- Archivo de materiales: `TopographyMaterials.json`
- Tamaños de dominio: 2

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `solver` | Solution type | enum | `"stabilized_shallow_water_solver"` |  | stabilized_shallow_water_solver, boussinesq_solver, wave_solver |
| `scheme` | Scheme | enum | `"bdf"` |  | bdf, Adams-Moulton, cn |
| `timeIntegrationOrder` | Integration order | int | `2` |  |  |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `adaptiveStep` | Automatic time step (CFL) | bool | `false` |  |  |
| `timeStep` | Paso temporal | number | `0.01` | s |  |
| `cflNumber` | CFL number | number | `1` |  |  |
| `minDeltaTime` | Min. time step | number | `0.0001` |  |  |
| `maxDeltaTime` | Max. time step | number | `1` |  |  |
| `maxIterations` | Max iterations | int | `10` |  |  |
| `stabilizationFactor` | Stabilization factor | number | `0.01` |  |  |
| `shockCapturing` | Shock capturing | enum | `"residual_viscosity"` |  | residual_viscosity, gradient_jump, flux_correction |
| `shockCapturingFactor` | Shock capturing factor | number | `0.5` |  |  |
| `gravity` | Gravedad | number | `9.81` | m/s² |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Max iterations | int | `200` |  |  |
| `linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

## Condiciones

### Water domain (`parts`)

Lista: `list_other_processes`

### Initial water level (`initialWaterLevel`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `variable` | Variable | enum | `"HEIGHT"` |  | HEIGHT, FREE_SURFACE_ELEVATION |
| `value` | Value [m] | number | `1` |  |  |
| `setMinimumHeight` | Set a minimum height | bool | `false` |  |  |
| `minimumHeight` | Minimum height [m] | number | `0.001` |  |  |

### Initial perturbation (`initialPerturbation`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `variable` | Variable | enum | `"HEIGHT"` |  | HEIGHT, FREE_SURFACE_ELEVATION |
| `maximumPerturbation` | Maximum value [m] | number | `1` |  |  |
| `distanceOfInfluence` | Distance of influence [m] | number | `1` |  |  |
| `defaultValue` | Default value [m] | number | `0` |  |  |
| `sourceCoordinates` | Source point | vector3 | `[0,0,0]` |  |  |

### Imposed flow rate (`imposedFlowRate`)

Lista: `boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | q [m²/s] | vector3 | `[0,0,0]` |  |  |

### Imposed velocity (`imposedVelocity`)

Lista: `boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | v [m/s] | vector3 | `[0,0,0]` |  |  |

### Imposed free surface (`imposedFreeSurface`)

Lista: `boundary_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Elevation [m] | number | `0` |  |  |

### Slip wall (`slip`)

Lista: `boundary_conditions_process_list`

### Topography (`topography`)

Lista: `topography_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | z(x,y) expression | string | `"0.0"` |  |  |

## Leyes de material

### manning

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MANNING` | Manning coefficient | number | `0.01` |  |  |
<!-- END GENERATED: problemtype-shallowWater -->
