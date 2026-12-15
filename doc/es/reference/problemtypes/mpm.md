# Tipo de problema: MPM (material point)

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-mpm -->
**MPM (material point)** (`mpm`) — Material point method: a body discretised into material points over a background grid (MPMApplication)

- Etapa de análisis: `KratosMultiphysics.MPMApplication.mpm_analysis`
- Model part raíz: `MPM_Material`
- Archivo de materiales: `MpmMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `solverType` | Solution type | enum | `"Dynamic"` |  | Dynamic, Static, Quasi-static |
| `timeIntegrationMethod` | Time integration (dynamic) | enum | `"implicit"` |  | implicit, explicit |
| `analysisType` | Linearity | enum | `"non_linear"` |  | linear, non_linear |
| `schemeType` | Scheme (implicit dynamic) | enum | `"bossak"` |  | bossak, newmark |
| `axisymmetric` | Axisymmetric (2D) | bool | `false` |  |  |
| `pressureDofs` | Pressure dofs (UP) | bool | `false` |  |  |
| `stabilization` | Pressure stabilization | enum | `"ppp"` |  | ppp, none |
| `startTime` | Start time [s] | number | `0` | s |  |
| `endTime` | End time [s] | number | `1` | s |  |
| `timeStep` | Time step [s] | number | `0.01` | s |  |
| `gravityEnabled` | Gravedad | bool | `true` |  |  |
| `gravityModulus` | Gravity modulus [m/s²] | number | `9.81` | m/s² |  |
| `gravityDirection` | Gravity direction | vector3 | `[0,-1,0]` |  |  |
| `convergenceCriterion` | Convergence criterion | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion |
| `displacementRelativeTolerance` | Displacement relative tolerance | number | `0.0001` |  |  |
| `displacementAbsoluteTolerance` | Displacement absolute tolerance | number | `1e-9` |  |  |
| `residualRelativeTolerance` | Residual relative tolerance | number | `0.0001` |  |  |
| `residualAbsoluteTolerance` | Residual absolute tolerance | number | `1e-9` |  |  |
| `maxIteration` | Max iterations | int | `20` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Max iterations | int | `200` |  |  |
| `linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

## Condiciones

### Cuerpo (`body`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Grid (`grid`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Displacement (grid) (`displacement`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m] | vector3 | `[0,0,0]` | m |  |
| `fixedX` | Fix X | bool | `true` |  |  |
| `fixedY` | Fix Y | bool | `true` |  |  |
| `fixedZ` | Fix Z | bool | `true` |  |  |

### Slip boundary (grid) (`slipBoundary`)

Lista: `list_other_processes`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `frictionCoefficient` | Friction coefficient | number | `0` |  |  |
| `tangentialPenaltyCoefficient` | Tangential penalty coefficient | number | `0` |  |  |
| `flipNormal` | Flip normal | bool | `false` |  |  |

### Particle load (`particleLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus | number | `800` |  |  |
| `direction` | Direction | vector3 | `[0,-1,0]` |  |  |

### Coupling Dirichlet (interface) (`couplingDirichlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m] | vector3 | `[0,0,0]` | m |  |
| `impositionType` | Imposition | enum | `"penalty"` |  | penalty, lagrange, perturbed_lagrange |
| `penaltyCoefficient` | Penalty coefficient | number | `0` |  |  |
| `constrained` | Constrained | enum | `"fixed"` |  | fixed, contact, slip, contact_slip |
| `materialPointsPerCondition` | Material points per condition | int | `0` |  |  |
| `isEqualDistributed` | Equal distribution (2D) | bool | `false` |  |  |

### Coupling Neumann (interface) (`couplingNeumann`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus | number | `800` |  |  |
| `direction` | Direction | vector3 | `[0,-1,0]` |  |  |
| `materialPointsPerCondition` | Material points per condition | int | `0` |  |  |

### Particle Dirichlet (grid) (`particleDirichlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m] | vector3 | `[0,0,0]` | m |  |
| `impositionType` | Imposition | enum | `"penalty"` |  | penalty, lagrange, perturbed_lagrange |
| `penaltyCoefficient` | Penalty coefficient | number | `0` |  |  |
| `constrained` | Constrained | enum | `"fixed"` |  | fixed, contact, slip, contact_slip |
| `materialPointsPerCondition` | Material points per condition | int | `0` |  |  |
| `isEqualDistributed` | Equal distribution (2D) | bool | `false` |  |  |

## Leyes de material

### linearElasticPlaneStrain2D

Ley constitutiva: `LinearElasticIsotropicPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### linearElasticPlaneStress2D

Ley constitutiva: `LinearElasticIsotropicPlaneStress2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### linearElastic3D

Ley constitutiva: `LinearElasticIsotropic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### linearElasticAxisym2D

Ley constitutiva: `LinearElasticIsotropicAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelasticUpPlaneStrain2D

Ley constitutiva: `HyperElasticNeoHookeanPlaneStrainUP2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelasticUp3D

Ley constitutiva: `HyperElasticNeoHookeanUP3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelasticPlaneStrain2D

Ley constitutiva: `HyperElasticNeoHookeanPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelasticAxisym2D

Ley constitutiva: `HyperElasticNeoHookeanAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelastic3D

Ley constitutiva: `HyperElasticNeoHookean3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### dispNewtonianFluidPlaneStrain2D

Ley constitutiva: `DispNewtonianFluidPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `BULK_MODULUS` | Bulk modulus [Pa] | number | `2000000` | Pa |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.0015` | Pa·s |  |

### henckyMcPlaneStrain2D

Ley constitutiva: `HenckyMCPlasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMcAxisym2D

Ley constitutiva: `HenckyMCPlasticAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMc3D

Ley constitutiva: `HenckyMCPlastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMcUpPlaneStrain2D

Ley constitutiva: `HenckyMCPlasticPlaneStrainUP2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMcUp3D

Ley constitutiva: `HenckyMCPlasticUP3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMcSofteningPlaneStrain2D

Ley constitutiva: `HenckyMCStrainSofteningPlasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |
| `COHESION_RESIDUAL` | Residual cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE_RESIDUAL` | Residual friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE_RESIDUAL` | Residual dilatancy angle [°] | number | `0` | ° |  |
| `SHAPE_FUNCTION_BETA` | Exponential softening beta | number | `1` |  |  |

### henckyMcSofteningAxisym2D

Ley constitutiva: `HenckyMCStrainSofteningPlasticAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |
| `COHESION_RESIDUAL` | Residual cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE_RESIDUAL` | Residual friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE_RESIDUAL` | Residual dilatancy angle [°] | number | `0` | ° |  |
| `SHAPE_FUNCTION_BETA` | Exponential softening beta | number | `1` |  |  |

### henckyMcSoftening3D

Ley constitutiva: `HenckyMCStrainSofteningPlastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |
| `COHESION_RESIDUAL` | Residual cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE_RESIDUAL` | Residual friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE_RESIDUAL` | Residual dilatancy angle [°] | number | `0` | ° |  |
| `SHAPE_FUNCTION_BETA` | Exponential softening beta | number | `1` |  |  |
<!-- END GENERATED: problemtype-mpm -->
