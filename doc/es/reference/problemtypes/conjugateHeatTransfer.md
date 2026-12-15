# Tipo de problema: Conjugate Heat Transfer

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-conjugateHeatTransfer -->
**Conjugate Heat Transfer** (`conjugateHeatTransfer`) — Heat exchange between a convecting fluid and a conducting solid across a shared interface (ConvectionDiffusion)

- Etapa de análisis: `KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Fluid and coupling

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `strategy` | Strategy | enum | `"monolithic"` |  | monolithic, fractional_step, stokes |
| `elementType` | Element | enum | `"qsvms"` |  | qsvms, dvms, fic, vms, weakly_compressible, axisymmetric, p2p1 |
| `timeIntegrated` | Element integrates in time | bool | `false` |  |  |
| `ficBeta` | FIC beta | number | `0.8` |  |  |
| `soundVelocity` | Speed of sound | number | `1000000000000` | m/s |  |
| `nonNewtonian` | Non-Newtonian (Herschel-Bulkley) | bool | `false` |  |  |
| `powerLawK` | Consistency index K | number | `0.000001` |  |  |
| `powerLawN` | Power-law index n | number | `1` |  |  |
| `yieldStress` | Yield stress | number | `0` | Pa |  |
| `regularization` | Regularization coefficient | number | `100` |  |  |
| `forceSteadyState` | Force steady state | bool | `false` |  |  |
| `timeOrder` | Time order | int | `2` |  |  |
| `useSlipConditions` | Slip conditions on the skin | bool | `true` |  |  |
| `considerPeriodic` | Periodic boundaries | bool | `false` |  |  |
| `timeScheme` | Time scheme | enum | `"bossak"` |  | bdf2, bossak |
| `bossakAlpha` | Bossak alpha | number | `-0.3` |  |  |
| `oss` | Orthogonal subscales | bool | `false` |  |  |
| `dynamicTau` | Dynamic tau | number | `1` |  |  |
| `timeStepMode` | Paso temporal | enum | `"fixed"` |  | fixed, adaptive |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.01` | s |  |
| `courantTarget` | Target Courant number | number | `1` |  |  |
| `minDeltaTime` | Min. time step | number | `0.0001` |  |  |
| `maxDeltaTime` | Max. time step | number | `0.1` |  |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `maxIterations` | Max iterations | int | `10` |  |  |
| `relVelTol` | Rel. velocity tol. | number | `0.001` |  |  |
| `absVelTol` | Abs. velocity tol. | number | `0.00001` |  |  |
| `relPresTol` | Rel. pressure tol. | number | `0.001` |  |  |
| `absPresTol` | Abs. pressure tol. | number | `0.00001` |  |  |
| `velocityTolerance` | Velocity tolerance | number | `0.001` |  |  |
| `maxVelocityIterations` | Max velocity iterations | int | `4` |  |  |
| `predictorCorrector` | Predictor-corrector | bool | `false` |  |  |
| `pressureTolerance` | Pressure tolerance | number | `0.001` |  |  |
| `maxPressureIterations` | Max pressure iterations | int | `4` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Max iterations | int | `200` |  |  |
| `linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |
| `computeReactions` | Compute reactions | bool | `false` |  |  |
| `gravityVector` | Gravedad | vector3 | `[0,-9.81,0]` | m/s² |  |
| `ambientTemperature` | Ambient temperature | number | `293.15` | K |  |
| `chtMaxIteration` | Max. coupling iterations | int | `10` |  |  |
| `chtTolerance` | Temperature relative tolerance | number | `0.00001` |  |  |

### Fluid thermal

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `t_analysisType` | Linearity | enum | `"linear"` |  | linear, non_linear |
| `t_convergenceCriterion` | Convergence criterion | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `t_residualRelTol` | Residual rel. tol. | number | `0.00001` |  |  |
| `t_residualAbsTol` | Residual abs. tol. | number | `1e-7` |  |  |
| `t_temperatureRelTol` | Temperature rel. tol. | number | `0.00001` |  |  |
| `t_temperatureAbsTol` | Temperature abs. tol. | number | `1e-7` |  |  |
| `t_maxIteration` | Max iterations | int | `10` |  |  |
| `t_lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `t_linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `t_linearMaxIteration` | Max iterations | int | `200` |  |  |
| `t_linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `t_preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `t_computeReactions` | Compute reactions | bool | `false` |  |  |
| `t_bodyHeat` | Volume heat source [W/m³] | number | `0` |  |  |

### Solid

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `s_analysisType` | Linearity | enum | `"linear"` |  | linear, non_linear |
| `s_convergenceCriterion` | Convergence criterion | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `s_residualRelTol` | Residual rel. tol. | number | `0.00001` |  |  |
| `s_residualAbsTol` | Residual abs. tol. | number | `1e-7` |  |  |
| `s_temperatureRelTol` | Temperature rel. tol. | number | `0.00001` |  |  |
| `s_temperatureAbsTol` | Temperature abs. tol. | number | `1e-7` |  |  |
| `s_maxIteration` | Max iterations | int | `10` |  |  |
| `s_lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `s_linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `s_linearMaxIteration` | Max iterations | int | `200` |  |  |
| `s_linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `s_preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `s_computeReactions` | Compute reactions | bool | `false` |  |  |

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

### Thermal · Contact resistance (`t_contactResistance`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `partnerPart` | Partner part | smp |  |  |  |
| `thickness` | Layer thickness [m] | number | `0.001` | m |  |
| `resistance` | Contact resistance [K·m²/W] | number | `0.0001` | K·m²/W |  |

### Thermal · Initial temperature (`t_initialTemperature`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [K] | number | `293.15` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Thermal · Fixed temperature (`t_temperature`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Temperature [K] | number | `293.15` |  |  |

### Thermal · Heat flux (volume) (`t_heatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Heat flux [W/m³] | number | `0` |  |  |

### Thermal · Face heat flux (`t_faceHeatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [W/m²] | number | `0` |  |  |

### Thermal · Thermal face (radiation / convection) (`t_thermalFace`)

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

### Fluid thermal interface (`fluidThermalInterface`)

Lista: `constraints_process_list`

### Solid body (`s_parts`)

Lista: `solid_list_other_processes`

### Contact resistance (`s_contactResistance`)

Lista: `solid_list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `partnerPart` | Partner part | smp |  |  |  |
| `thickness` | Layer thickness [m] | number | `0.001` | m |  |
| `resistance` | Contact resistance [K·m²/W] | number | `0.0001` | K·m²/W |  |

### Temperatura inicial (`s_initialTemperature`)

Lista: `solid_initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [K] | number | `293.15` |  |  |
| `constrained` | Fixed | bool | `false` |  |  |

### Fixed temperature (`s_temperature`)

Lista: `solid_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Temperature [K] | number | `293.15` |  |  |

### Heat flux (volume) (`s_heatFlux`)

Lista: `solid_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Heat flux [W/m³] | number | `0` |  |  |

### Face heat flux (`s_faceHeatFlux`)

Lista: `solid_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [W/m²] | number | `0` |  |  |

### Thermal face (radiation / convection) (`s_thermalFace`)

Lista: `solid_constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `ambientTemperature` | Ambient temperature [K] | number | `273.15` |  |  |
| `addRadiation` | Add ambient radiation | bool | `false` |  |  |
| `emissivity` | Emissivity | number | `0` |  |  |
| `addConvection` | Add ambient convection | bool | `false` |  |  |
| `convectionCoefficient` | Convection coefficient [W/(m²·K)] | number | `0` |  |  |
| `stillAir` | Still-air correlations (update coefficient per step) | bool | `false` |  |  |
| `gravity` | Gravity [m/s²] | vector3 | `[0,-9.81,0]` |  |  |

### Solid thermal interface (`solidThermalInterface`)

Lista: `solid_constraints_process_list`

## Leyes de material

### newtonian_3d

Ley constitutiva: `Newtonian3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.001` | Pa·s |  |
| `CONDUCTIVITY` | Thermal conductivity [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Specific heat [J/(kg·K)] | number | `1012` | J/(kg·K) |  |

### newtonian_2d

Ley constitutiva: `Newtonian2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.001` | Pa·s |  |
| `CONDUCTIVITY` | Thermal conductivity [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Specific heat [J/(kg·K)] | number | `1012` | J/(kg·K) |  |

### temperature_dependent_3d

Ley constitutiva: `NewtonianTemperatureDependent3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `TEMPERATURE_TABLE` | Viscosity table [K, Pa·s] | string | `"293.15,1e-3; 373.15,2.8e-4"` |  |  |
| `CONDUCTIVITY` | Thermal conductivity [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Specific heat [J/(kg·K)] | number | `1012` | J/(kg·K) |  |

### temperature_dependent_2d

Ley constitutiva: `NewtonianTemperatureDependent2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `TEMPERATURE_TABLE` | Viscosity table [K, Pa·s] | string | `"293.15,1e-3; 373.15,2.8e-4"` |  |  |
| `CONDUCTIVITY` | Thermal conductivity [W/(m·K)] | number | `0.024` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Specific heat [J/(kg·K)] | number | `1012` | J/(kg·K) |  |

### solid_thermal

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `CONDUCTIVITY` | Conductivity [W/(m·K)] | number | `0.6` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Specific heat [J/(kg·K)] | number | `4184` | J/(kg·K) |  |
<!-- END GENERATED: problemtype-conjugateHeatTransfer -->
