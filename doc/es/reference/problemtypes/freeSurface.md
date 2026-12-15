# Tipo de problema: Free Surface

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-freeSurface -->
**Free Surface** (`freeSurface`) — Edge-based level-set flow with a free surface (FreeSurfaceApplication)

- Etapa de análisis: `KratosMultiphysics.FreeSurfaceApplication.free_surface_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `density` | Densidad | number | `1000` | kg/m³ |  |
| `viscosity` | Viscosidad | number | `0.000001` | m²/s |  |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `maxSafetyFactor` | Max. safety factor | number | `0.1` |  |  |
| `maxTimeStepSize` | Max. time step size | number | `0.01` | s |  |
| `initialSteps` | Initial time steps | int | `10` |  |  |
| `initialTimeStepSize` | Initial time step size | number | `0.00001` | s |  |
| `reductionOnFailure` | Reduction on failure | number | `0.3` |  |  |
| `redistanceFrequency` | Redistance frequency | number | `5` |  |  |
| `extrapolationLayers` | Extrapolation layers | number | `5` |  |  |
| `useMassCorrection` | Mass correction | bool | `false` |  |  |
| `wallLawY` | Wall law y | number | `0` |  |  |
| `stabdtPressureFactor` | Pressure stabilization factor | number | `1` |  |  |
| `stabdtConvectionFactor` | Convection stabilization factor | number | `0.01` |  |  |
| `tau2Factor` | Tau2 factor | number | `1` |  |  |
| `assumeConstantPressure` | Assume constant pressure | bool | `false` |  |  |
| `echoLevel` | Nivel de eco | int | `0` |  |  |

## Condiciones

### Fluid body (`parts`)

Lista: `list_other_processes`

### Velocidad inicial (`initialVelocity`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Initial pressure (`initialPressure`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [Pa] | number | `0` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Inlet velocity (`inlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | \|v\| [m/s] | number | `1` |  |  |
| `modulusExpression` | \|v\| expression | string | `""` |  |  |
| `intervalStart` | Active from [s] | number | `0` |  |  |
| `intervalEnd` | Active until [s] | string | `"End"` |  |  |
| `direction` | Direction | enum | `"automatic_inwards_normal"` |  | automatic_inwards_normal, automatic_outwards_normal, x, y, z |

### Outlet pressure (`outlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Pressure [Pa] | number | `0` |  |  |
| `hydrostatic` | Add hydrostatic contribution | bool | `false` |  |  |
| `hTop` | Top height [m] | number | `0` |  |  |

### Slip wall (`slip`)

Lista: `constraints_process_list`

### No-slip wall (`noSlip`)

Lista: `constraints_process_list`

### Initial distance (free surface) (`initialDistance`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m] | number | `0` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

## Leyes de material

Ninguno.
<!-- END GENERATED: problemtype-freeSurface -->
