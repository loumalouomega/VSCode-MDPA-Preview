# Tipo de problema: Embedded Fluid

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-embeddedFluid -->
**Embedded Fluid** (`embeddedFluid`) — Monolithic Navier-Stokes on a non-conforming mesh with an embedded body given by a distance field (FluidDynamicsApplication)

- Etapa de análisis: `KratosMultiphysics.FluidDynamicsApplication.fluid_dynamics_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `considerPeriodic` | Periodic boundaries | bool | `false` |  |  |
| `dynamicTau` | Dynamic tau | number | `0.01` |  |  |
| `timeStepMode` | Paso temporal | enum | `"fixed"` |  | fixed, adaptive |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.01` | s |  |
| `courantTarget` | Target Courant number | number | `1` |  |  |
| `minDeltaTime` | Min. time step | number | `0.0001` |  |  |
| `maxDeltaTime` | Max. time step | number | `0.1` |  |  |
| `refVelocity` | Reference velocity (estimate only) | number | `1` |  |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `maxIterations` | Max iterations | int | `10` |  |  |
| `relVelTol` | Rel. velocity tol. | number | `0.001` |  |  |
| `absVelTol` | Abs. velocity tol. | number | `0.00001` |  |  |
| `relPresTol` | Rel. pressure tol. | number | `0.001` |  |  |
| `absPresTol` | Abs. pressure tol. | number | `0.00001` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Max iterations | int | `200` |  |  |
| `linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Compute reactions | bool | `false` |  |  |
| `timeOrder` | Time order | int | `2` |  |  |
| `embeddedFormulation` | Embedded element | enum | `"embedded_navier_stokes"` |  | embedded_navier_stokes, embedded_weakly_compressible_navier_stokes, embedded_ausas_navier_stokes, embedded_weakly_compressible_navier_stokes_discontinuous |
| `isSlip` | Slip embedded boundary | bool | `false` |  |  |
| `penaltyCoefficient` | Penalty coefficient | number | `10` |  |  |
| `slipLength` | Slip length [m] | number | `0.001` |  |  |
| `distanceMode` | Distance field | enum | `"from_mdpa"` |  | from_mdpa, from_GiD_file |
| `distanceFile` | Distance file | string | `""` |  |  |
| `correctDistance` | Correct distance at each step | bool | `false` |  |  |
| `computeDrag` | Compute embedded drag | bool | `false` |  |  |
| `writeDragFile` | Write drag file | bool | `true` |  |  |
| `printDrag` | Print drag to screen | bool | `false` |  |  |
| `meshAdaptivity` | Mesh adaptivity | bool | `false` |  |  |
| `adaptInitialStep` | First remeshing step | int | `1` |  |  |
| `adaptStepFrequency` | Remeshing step frequency | int | `0` |  |  |
| `adaptInitialRemeshing` | Initial remeshing | bool | `false` |  |  |
| `anisotropicRatio` | Anisotropic ratio | number | `0.01` |  |  |
| `boundaryLayerRatio` | BL minimum size ratio | number | `2` |  |  |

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

### Temperatura inicial (`initialTemperature`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [K] | number | `293.15` |  |  |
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

### Wall law (`wallLaw`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `wallModel` | Wall model | enum | `"navier_slip"` |  | navier_slip, linear_log |
| `slipLength` | Slip length [m] | number | `0.001` |  |  |
| `yWall` | Wall distance [m] | number | `0.001` |  |  |

### Custom velocity constraints (`velocityConstraints`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m/s] | vector3 | `[0,0,0]` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Custom pressure constraints (`pressureConstraints`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [Pa] | number | `0` |  |  |
| `constrained` | Fixed | bool | `true` |  |  |

### Frontera periódica (`periodic`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `master` | Master boundary | smp | `""` |  |  |
| `translation` | Translation direction | vector3 | `[1,0,0]` |  |  |
| `magnitude` | Translation distance [m] | number | `1` |  |  |

### Forces and moments on a body (`flowForces`)

Lista: `auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `referencePoint` | Moment reference point | vector3 | `[0,0,0]` |  |  |
| `writeMoments` | Write moments | bool | `true` |  |  |
| `printToScreen` | Print to screen | bool | `false` |  |  |

### Aerodynamic coefficients (`aerodynamicCoefficients`)

Lista: `auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `referenceArea` | Reference area [m²] | number | `1` |  |  |
| `referenceChord` | Reference chord [m] | number | `1` |  |  |
| `dynamicPressure` | Dynamic pressure [Pa] | number | `1` |  |  |
| `referencePoint` | Moment reference point | vector3 | `[0,0,0]` |  |  |
| `printToScreen` | Print to screen | bool | `false` |  |  |

### Pressure coefficient (`pressureCoefficient`)

Lista: `auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `freestreamDensity` | Free-stream density [kg/m³] | number | `1.204` |  |  |
| `freestreamVelocity` | Free-stream speed [m/s] | number | `1` |  |  |
| `freestreamPressure` | Free-stream pressure [Pa] | number | `0` |  |  |

### Wall y+ (`yPlus`)

Lista: `auxiliar_process_list`

### Integration-point statistics (`integrationStats`)

Lista: `auxiliar_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `statisticType` | Statistic | enum | `"average"` |  | average, variance, third_order_moment |
| `variable` | Variable(s) | string | `"VELOCITY"` |  |  |
| `tags` | Tags | string | `""` |  |  |
| `outputFile` | Output file | string | `"statistics"` |  |  |
| `startTime` | Start time [s] | number | `0` |  |  |

## Leyes de material

### newtonian_3d

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.001` | Pa·s |  |

### newtonian_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.001` | Pa·s |  |

### temperature_dependent_3d

Ley constitutiva: `NewtonianTemperatureDependent3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `TEMPERATURE_TABLE` | Viscosity table [K, Pa·s] | string | `"293.15,1e-3; 373.15,2.8e-4"` |  |  |

### temperature_dependent_2d

Ley constitutiva: `NewtonianTemperatureDependent2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `TEMPERATURE_TABLE` | Viscosity table [K, Pa·s] | string | `"293.15,1e-3; 373.15,2.8e-4"` |  |  |

### newtonian_3d_weakly_compressible

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.001` | Pa·s |  |
| `SOUND_VELOCITY` | Speed of sound [m/s] | number | `1500` | m/s |  |
<!-- END GENERATED: problemtype-embeddedFluid -->
