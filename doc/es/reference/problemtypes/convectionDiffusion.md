# Tipo de problema: Convection-Diffusion (thermal)

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/convectionDiffusion). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-convectionDiffusion -->
**Convección-difusión (térmico)** (`convectionDiffusion`) — Transferencia de calor transitoria / estacionaria (ConvectionDiffusionApplication)

- Etapa de análisis: `KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis`
- Model part raíz: `ThermalModelPart`
- Archivo de materiales: `ConvectionDiffusionMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `solverType` | Análisis | enum | `"transient"` |  | transient, stationary |
| `analysisType` | Linealidad | enum | `"linear"` |  | linear, non_linear |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.1` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `convergenceCriterion` | Criterio de convergencia | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `residualRelTol` | Tol. rel. residual | number | `0.00001` |  |  |
| `residualAbsTol` | Tol. abs. residual | number | `1e-7` |  |  |
| `temperatureRelTol` | Tol. rel. de temperatura | number | `0.00001` |  |  |
| `temperatureAbsTol` | Tol. abs. de temperatura | number | `1e-7` |  |  |
| `maxIteration` | Iter. máx. | int | `10` |  |  |
| `lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `1` |  |  |
| `computeReactions` | Calcular reacciones | bool | `false` |  |  |

## Condiciones

### Cuerpo térmico (`parts`)

Lista: `list_other_processes`

### Resistencia de contacto (`contactResistance`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `partnerPart` | Parte compañera | smp |  |  |  |
| `thickness` | Grosor de capa [m] | number | `0.001` | m |  |
| `resistance` | Resistencia de contacto [K·m²/W] | number | `0.0001` | K·m²/W |  |

### Temperatura inicial (`initialTemperature`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [K] | number | `293.15` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Temperatura fija (`temperature`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Temperatura [K] | number | `293.15` |  |  |

### Flujo de calor (volumen) (`heatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Flujo de calor [W/m³] | number | `0` |  |  |

### Flujo de calor por cara (`faceHeatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [W/m²] | number | `0` |  |  |

### Cara térmica (radiación / convección) (`thermalFace`)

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

### thermal

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `CONDUCTIVITY` | Conductividad [W/(m·K)] | number | `0.6` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Calor específico [J/(kg·K)] | number | `4184` | J/(kg·K) |  |
<!-- END GENERATED: problemtype-convectionDiffusion -->
