# Tipo de problema: Convection-Diffusion (thermal)

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-convectionDiffusion -->
**Convection-Diffusion (thermal)** (`convectionDiffusion`) — Transient / stationary heat transfer (ConvectionDiffusionApplication)

- Etapa de análisis: `KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis`
- Model part raíz: `ThermalModelPart`
- Archivo de materiales: `ConvectionDiffusionMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `solverType` | Analysis | enum | `"transient"` |  | transient, stationary |
| `analysisType` | Linearity | enum | `"linear"` |  | linear, non_linear |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.1` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `convergenceCriterion` | Convergence criterion | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `residualRelTol` | Residual rel. tol. | number | `0.00001` |  |  |
| `residualAbsTol` | Residual abs. tol. | number | `1e-7` |  |  |
| `temperatureRelTol` | Temperature rel. tol. | number | `0.00001` |  |  |
| `temperatureAbsTol` | Temperature abs. tol. | number | `1e-7` |  |  |
| `maxIteration` | Max iterations | int | `10` |  |  |
| `lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Max iterations | int | `200` |  |  |
| `linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `1` |  |  |
| `computeReactions` | Compute reactions | bool | `false` |  |  |

## Condiciones

### Thermal body (`parts`)

Lista: `list_other_processes`

### Contact resistance (`contactResistance`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `partnerPart` | Partner part | smp |  |  |  |
| `thickness` | Layer thickness [m] | number | `0.001` | m |  |
| `resistance` | Contact resistance [K·m²/W] | number | `0.0001` | K·m²/W |  |

### Temperatura inicial (`initialTemperature`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [K] | number | `293.15` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Fixed temperature (`temperature`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Temperature [K] | number | `293.15` |  |  |

### Heat flux (volume) (`heatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Heat flux [W/m³] | number | `0` |  |  |

### Face heat flux (`faceHeatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [W/m²] | number | `0` |  |  |

### Thermal face (radiation / convection) (`thermalFace`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `ambientTemperature` | Ambient temperature [K] | number | `273.15` |  |  |
| `addRadiation` | Add ambient radiation | bool | `false` |  |  |
| `emissivity` | Emissivity | number | `0` |  |  |
| `addConvection` | Add ambient convection | bool | `false` |  |  |
| `convectionCoefficient` | Convection coefficient [W/(m²·K)] | number | `0` |  |  |
| `stillAir` | Still-air correlations (update coefficient per step) | bool | `false` |  |  |
| `gravity` | Gravity [m/s²] | vector3 | `[0,-9.81,0]` |  |  |

## Leyes de material

### thermal

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `CONDUCTIVITY` | Conductivity [W/(m·K)] | number | `0.6` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Specific heat [J/(kg·K)] | number | `4184` | J/(kg·K) |  |
<!-- END GENERATED: problemtype-convectionDiffusion -->
