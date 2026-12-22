# Tipo de problema: Free Surface

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/freeSurface). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-freeSurface -->
**Superficie libre** (`freeSurface`) — Flujo por level set basado en aristas con superficie libre (FreeSurfaceApplication)

- Etapa de análisis: `KratosMultiphysics.FreeSurfaceApplication.free_surface_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `density` | Densidad | number | `1000` | kg/m³ |  |
| `gravity` | Gravedad | vector3 | `[0,-9.81,0]` | m/s² |  |
| `viscosity` | Viscosidad | number | `0.000001` | m²/s |  |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `maxSafetyFactor` | Factor de seguridad máx. | number | `0.1` |  |  |
| `maxTimeStepSize` | Tamaño máx. de paso temporal | number | `0.01` | s |  |
| `initialSteps` | Pasos temporales iniciales | int | `10` |  |  |
| `initialTimeStepSize` | Tamaño del paso temporal inicial | number | `0.00001` | s |  |
| `reductionOnFailure` | Reducción ante fallo | number | `0.3` |  |  |
| `redistanceFrequency` | Frecuencia de re-distancia | number | `5` |  |  |
| `extrapolationLayers` | Capas de extrapolación | number | `5` |  |  |
| `useMassCorrection` | Corrección de masa | bool | `false` |  |  |
| `wallLawY` | Y de la ley de pared | number | `0` |  |  |
| `stabdtPressureFactor` | Factor de estabilización de presión | number | `1` |  |  |
| `stabdtConvectionFactor` | Factor de estabilización de convección | number | `0.01` |  |  |
| `tau2Factor` | Factor Tau2 | number | `1` |  |  |
| `assumeConstantPressure` | Suponer presión constante | bool | `false` |  |  |
| `echoLevel` | Nivel de eco | int | `0` |  |  |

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

### Distancia inicial (superficie libre) (`initialDistance`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m] | number | `0` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

## Leyes de material

Ninguno.
<!-- END GENERATED: problemtype-freeSurface -->
