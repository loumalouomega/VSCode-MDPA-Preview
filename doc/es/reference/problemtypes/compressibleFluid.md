# Tipo de problema: Compressible Fluid

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/compressibleFluid). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-compressibleFluid -->
**Fluido compresible** (`compressibleFluid`) — Navier-Stokes compresible explícito con captura de choques, 2D (FluidDynamicsApplication)

- Etapa de análisis: `KratosMultiphysics.FluidDynamicsApplication.fluid_dynamics_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `timeScheme` | Esquema temporal | enum | `"RK4"` |  | RK4, RK3-TVD, bfecc, forward_euler |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `timeStepMode` | Paso temporal | enum | `"adaptive"` |  | fixed, adaptive |
| `timeStep` | Paso temporal | number | `0.0001` | s |  |
| `courantTarget` | Número de Courant objetivo | number | `0.5` |  |  |
| `minDeltaTime` | Paso temporal mín. | number | `1e-8` |  |  |
| `maxDeltaTime` | Paso temporal máx. | number | `0.001` |  |  |
| `shockCapturing` | Captura de choques | enum | `"physics_based"` |  | none, physics_based, entropy_based |
| `useOss` | Subescalas ortogonales | bool | `false` |  |  |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Calcular reacciones | bool | `false` |  |  |

## Condiciones

### Cuerpo fluido (`parts`)

Lista: `list_other_processes`

### Momento inicial (`initialMomentum`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [kg/(m²·s)] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Densidad inicial (`initialDensity`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [kg/m³] | number | `1.225` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Energía total inicial (`initialEnergy`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [J/m³] | number | `0` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Pared de deslizamiento (`slip`)

Lista: `constraints_process_list`

### Pared sin deslizamiento (`noSlip`)

Lista: `constraints_process_list`

### Densidad prescrita (`densityBC`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [kg/m³] | number | `1.225` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Energía prescrita (`energyBC`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [J/m³] | number | `0` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

### Momento prescrito (`momentumConstraints`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [kg/(m²·s)] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fijo | bool | `true` |  |  |

## Leyes de material

### newtonian_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1.225` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.00002` | Pa·s |  |
| `CONDUCTIVITY` | Conductividad [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Calor específico [J/(kg·K)] | number | `722.14` | J/(kg·K) |  |
| `HEAT_CAPACITY_RATIO` | Razón de calores específicos | number | `1.4` |  |  |
<!-- END GENERATED: problemtype-compressibleFluid -->
