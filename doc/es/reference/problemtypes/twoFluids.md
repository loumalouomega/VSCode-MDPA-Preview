# Tipo de problema: Two Fluids

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-twoFluids -->
**Two Fluids** (`twoFluids`) — Two immiscible incompressible fluids separated by a level-set interface (FluidDynamicsApplication)

- Etapa de análisis: `KratosMultiphysics.FluidDynamicsApplication.fluid_dynamics_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `considerPeriodic` | Periodic boundaries | bool | `false` |  |  |
| `timeStepMode` | Paso temporal | enum | `"fixed"` |  | fixed, adaptive |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.01` | s |  |
| `courantTarget` | Target Courant number | number | `1` |  |  |
| `minDeltaTime` | Min. time step | number | `0.0001` |  |  |
| `maxDeltaTime` | Max. time step | number | `0.1` |  |  |
| `refVelocity` | Reference velocity (estimate only) | number | `1` |  |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `relVelTol` | Rel. velocity tol. | number | `0.001` |  |  |
| `absVelTol` | Abs. velocity tol. | number | `0.00001` |  |  |
| `relPresTol` | Rel. pressure tol. | number | `0.001` |  |  |
| `absPresTol` | Abs. pressure tol. | number | `0.00001` |  |  |
| `gravityValue` | Gravedad | number | `0` | m/s² |  |
| `gravityDirection` | Direction | vector3 | `[0,-1,0]` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Max iterations | int | `200` |  |  |
| `linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Compute reactions | bool | `false` |  |  |
| `maxIterations` | Maximum iterations | int | `7` |  |  |
| `timeOrder` | Time order | int | `2` |  |  |
| `dynamicTau` | Dynamic tau | number | `1` |  |  |
| `surfaceTension` | Surface tension | bool | `false` |  |  |
| `massSource` | Mass source | bool | `false` |  |  |
| `momentumCorrection` | Momentum correction | bool | `false` |  |  |
| `accelerationLimitation` | Acceleration limitation | bool | `true` |  |  |
| `distanceMode` | Distance field | enum | `"from_mdpa"` |  | from_mdpa, from_GiD_file |
| `distanceFile` | Distance file | string | `""` |  |  |
| `levelsetMaxCfl` | Interface CFL | number | `1` |  |  |
| `levelsetSubsteps` | Interface sub-steps | int | `0` |  |  |
| `eulerianErrorCompensation` | Eulerian error compensation | bool | `false` |  |  |
| `distanceReinitialization` | Re-initialization | enum | `"variational"` |  | none, variational, parallel |
| `redistanceLayers` | Parallel re-distance layers | int | `25` |  |  |
| `distanceSmoothing` | Distance smoothing | bool | `false` |  |  |
| `distanceSmoothingCoefficient` | Smoothing coefficient | number | `1` |  |  |
| `distanceThreshold` | Distance threshold | number | `0.00001` |  |  |
| `avoidAlmostEmpty` | Avoid almost empty elements | bool | `false` |  |  |
| `deactivateFullNegative` | Deactivate full negative elements | bool | `false` |  |  |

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

### Wall y+ (`yPlus`)

Lista: `auxiliar_process_list`

### Two-fluids inlet (`twoFluidsInlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `interfaceNormal` | Interface normal | vector3 | `[0,0,1]` |  |  |
| `pointOnInterface` | Point on the interface | vector3 | `[0,0,0]` |  |  |
| `transitionRadius` | Transition radius [m] | number | `0.05` |  |  |
| `modulus1` | Fluid 1 speed | string | `"1.0"` |  |  |
| `modulus2` | Fluid 2 speed | string | `"0.0"` |  |  |
| `direction` | Direction | vector3 | `[1,0,0]` |  |  |

### Mass conservation check (`massConservationCheck`)

Lista: `auxiliar_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `perform` | Correct the interface | bool | `true` |  |  |
| `frequency` | Correction every [steps] | int | `20` |  |  |
| `log` | Write a log file | bool | `true` |  |  |

## Leyes de material

### phase_1_3d

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.001` | Pa·s |  |
| `SURFACE_TENSION_COEFFICIENT` | Surface tension coefficient [N/m] | number | `0` | N/m |  |

### phase_1_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.001` | Pa·s |  |
| `SURFACE_TENSION_COEFFICIENT` | Surface tension coefficient [N/m] | number | `0` | N/m |  |

### phase_2_3d

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.000018` | Pa·s |  |
| `SURFACE_TENSION_COEFFICIENT` | Surface tension coefficient [N/m] | number | `0` | N/m |  |

### phase_2_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.000018` | Pa·s |  |
| `SURFACE_TENSION_COEFFICIENT` | Surface tension coefficient [N/m] | number | `0` | N/m |  |
<!-- END GENERATED: problemtype-twoFluids -->
