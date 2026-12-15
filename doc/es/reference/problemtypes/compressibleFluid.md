# Tipo de problema: Compressible Fluid

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-compressibleFluid -->
**Compressible Fluid** (`compressibleFluid`) — Explicit compressible Navier-Stokes with shock capturing, 2D (FluidDynamicsApplication)

- Etapa de análisis: `KratosMultiphysics.FluidDynamicsApplication.fluid_dynamics_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `timeScheme` | Time scheme | enum | `"RK4"` |  | RK4, RK3-TVD, bfecc, forward_euler |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `timeStepMode` | Paso temporal | enum | `"adaptive"` |  | fixed, adaptive |
| `timeStep` | Paso temporal | number | `0.0001` | s |  |
| `courantTarget` | Target Courant number | number | `0.5` |  |  |
| `minDeltaTime` | Min. time step | number | `1e-8` |  |  |
| `maxDeltaTime` | Max. time step | number | `0.001` |  |  |
| `shockCapturing` | Shock capturing | enum | `"physics_based"` |  | none, physics_based, entropy_based |
| `useOss` | Orthogonal subscales | bool | `false` |  |  |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Compute reactions | bool | `false` |  |  |

## Condiciones

### Fluid body (`parts`)

Lista: `list_other_processes`

### Initial momentum (`initialMomentum`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [kg/(m²·s)] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Initial density (`initialDensity`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [kg/m³] | number | `1.225` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Initial total energy (`initialEnergy`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [J/m³] | number | `0` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Slip wall (`slip`)

Lista: `constraints_process_list`

### No-slip wall (`noSlip`)

Lista: `constraints_process_list`

### Prescribed density (`densityBC`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [kg/m³] | number | `1.225` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Prescribed energy (`energyBC`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [J/m³] | number | `0` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Prescribed momentum (`momentumConstraints`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [kg/(m²·s)] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

## Leyes de material

### newtonian_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1.225` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.00002` | Pa·s |  |
| `CONDUCTIVITY` | Conductivity [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Specific heat [J/(kg·K)] | number | `722.14` | J/(kg·K) |  |
| `HEAT_CAPACITY_RATIO` | Heat capacity ratio | number | `1.4` |  |  |
<!-- END GENERATED: problemtype-compressibleFluid -->
