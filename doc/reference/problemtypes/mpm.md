# Problemtype: MPM (material point)

Generated from the built-in `ProblemtypeDeclaration`; run `npm run docs:reference` after changing it.

<!-- BEGIN GENERATED: problemtype-mpm -->
**MPM (material point)** (`mpm`) — Material point method: a body discretised into material points over a background grid (MPMApplication)

- Analysis stage: `KratosMultiphysics.MPMApplication.mpm_analysis`
- Root model part: `MPM_Material`
- Materials file: `MpmMaterials.json`
- Domain sizes: 2, 3

## Sections

### Problem data

| Field | Label | Type | Default | Unit | Choices |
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
| `gravityEnabled` | Gravity | bool | `true` |  |  |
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
| `echoLevel` | Echo level | int | `1` |  |  |

## Conditions

### Body (`body`)

List: `list_other_processes` — marks a SubModelPart, emits no process

### Grid (`grid`)

List: `list_other_processes` — marks a SubModelPart, emits no process

### Displacement (grid) (`displacement`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m] | vector3 | `[0,0,0]` | m |  |
| `fixedX` | Fix X | bool | `true` |  |  |
| `fixedY` | Fix Y | bool | `true` |  |  |
| `fixedZ` | Fix Z | bool | `true` |  |  |

### Slip boundary (grid) (`slipBoundary`)

List: `list_other_processes`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `frictionCoefficient` | Friction coefficient | number | `0` |  |  |
| `tangentialPenaltyCoefficient` | Tangential penalty coefficient | number | `0` |  |  |
| `flipNormal` | Flip normal | bool | `false` |  |  |

### Particle load (`particleLoad`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Modulus | number | `800` |  |  |
| `direction` | Direction | vector3 | `[0,-1,0]` |  |  |

### Coupling Dirichlet (interface) (`couplingDirichlet`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `impositionType` | Imposition | enum | `"penalty"` |  | penalty, lagrange, perturbed_lagrange |
| `penaltyCoefficient` | Penalty coefficient | number | `0` |  |  |
| `constrained` | Constrained | enum | `"fixed"` |  | fixed, contact, slip, contact_slip |
| `materialPointsPerCondition` | Material points per condition | int | `1` |  |  |
| `isEqualDistributed` | Equal distribution (2D) | bool | `false` |  |  |

### Coupling Neumann (interface) (`couplingNeumann`)

List: `loads_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `materialPointsPerCondition` | Material points per condition | int | `1` |  |  |

### Particle Dirichlet (grid) (`particleDirichlet`)

List: `constraints_process_list`

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Value [m] | vector3 | `[0,0,0]` | m |  |
| `impositionType` | Imposition | enum | `"penalty"` |  | penalty, lagrange, perturbed_lagrange |
| `penaltyCoefficient` | Penalty coefficient | number | `0` |  |  |
| `constrained` | Constrained | enum | `"fixed"` |  | fixed, contact, slip, contact_slip |
| `materialPointsPerCondition` | Material points per condition | int | `1` |  |  |
| `isEqualDistributed` | Equal distribution (2D) | bool | `false` |  |  |

## Material laws

### linearElasticPlaneStrain2D

Constitutive law: `LinearElasticIsotropicPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### linearElasticPlaneStress2D

Constitutive law: `LinearElasticIsotropicPlaneStress2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### linearElastic3D

Constitutive law: `LinearElasticIsotropic3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### linearElasticAxisym2D

Constitutive law: `LinearElasticIsotropicAxisym2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### hyperelasticUpPlaneStrain2D

Constitutive law: `HyperElasticNeoHookeanPlaneStrainUP2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### hyperelasticUp3D

Constitutive law: `HyperElasticNeoHookeanUP3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### hyperelasticPlaneStrain2D

Constitutive law: `HyperElasticNeoHookeanPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### hyperelasticAxisym2D

Constitutive law: `HyperElasticNeoHookeanAxisym2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### hyperelastic3D

Constitutive law: `HyperElasticNeoHookean3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.29` |  |  |

### henckyBorjaCamClayPlaneStrain2D

Constitutive law: `HenckyBorjaCamClayPlasticPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `PRE_CONSOLIDATION_STRESS` | Preconsolidation pressure [Pa] | number | `-90000` | Pa |  |
| `OVER_CONSOLIDATION_RATIO` | Over-consolidation ratio (OCR) | number | `1` |  |  |
| `SWELLING_SLOPE` | Slope of swelling line | number | `0.018` |  |  |
| `NORMAL_COMPRESSION_SLOPE` | Slope of normal consolidation line | number | `0.13` |  |  |
| `CRITICAL_STATE_LINE` | Slope of critical state line | number | `1.05` |  |  |
| `INITIAL_SHEAR_MODULUS` | Initial shear modulus [Pa] | number | `5400000` | Pa |  |
| `ALPHA_SHEAR` | Volumetric-deviatoric coupling constant | number | `0` |  |  |

### henckyBorjaCamClayAxisym2D

Constitutive law: `HenckyBorjaCamClayPlasticAxisym2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `PRE_CONSOLIDATION_STRESS` | Preconsolidation pressure [Pa] | number | `-90000` | Pa |  |
| `OVER_CONSOLIDATION_RATIO` | Over-consolidation ratio (OCR) | number | `1` |  |  |
| `SWELLING_SLOPE` | Slope of swelling line | number | `0.018` |  |  |
| `NORMAL_COMPRESSION_SLOPE` | Slope of normal consolidation line | number | `0.13` |  |  |
| `CRITICAL_STATE_LINE` | Slope of critical state line | number | `1.05` |  |  |
| `INITIAL_SHEAR_MODULUS` | Initial shear modulus [Pa] | number | `5400000` | Pa |  |
| `ALPHA_SHEAR` | Volumetric-deviatoric coupling constant | number | `0` |  |  |

### henckyBorjaCamClay3D

Constitutive law: `HenckyBorjaCamClayPlastic3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `7850` | kg/m³ |  |
| `PRE_CONSOLIDATION_STRESS` | Preconsolidation pressure [Pa] | number | `-90000` | Pa |  |
| `OVER_CONSOLIDATION_RATIO` | Over-consolidation ratio (OCR) | number | `1` |  |  |
| `SWELLING_SLOPE` | Slope of swelling line | number | `0.018` |  |  |
| `NORMAL_COMPRESSION_SLOPE` | Slope of normal consolidation line | number | `0.13` |  |  |
| `CRITICAL_STATE_LINE` | Slope of critical state line | number | `1.05` |  |  |
| `INITIAL_SHEAR_MODULUS` | Initial shear modulus [Pa] | number | `5400000` | Pa |  |
| `ALPHA_SHEAR` | Volumetric-deviatoric coupling constant | number | `0` |  |  |

### dispNewtonianFluidPlaneStrain2D

Constitutive law: `DispNewtonianFluidPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `1000` | kg/m³ |  |
| `BULK_MODULUS` | Bulk modulus [Pa] | number | `2000000` | Pa |  |
| `DYNAMIC_VISCOSITY` | Dynamic viscosity [Pa·s] | number | `0.0015` | Pa·s |  |

### henckyMcPlaneStrain2D

Constitutive law: `HenckyMCPlasticPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMcAxisym2D

Constitutive law: `HenckyMCPlasticAxisym2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMc3D

Constitutive law: `HenckyMCPlastic3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMcUpPlaneStrain2D

Constitutive law: `HenckyMCPlasticPlaneStrainUP2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMcUp3D

Constitutive law: `HenckyMCPlasticUP3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |

### henckyMcSofteningPlaneStrain2D

Constitutive law: `HenckyMCStrainSofteningPlasticPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |
| `COHESION_RESIDUAL` | Residual cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE_RESIDUAL` | Residual friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE_RESIDUAL` | Residual dilatancy angle [°] | number | `0` | ° |  |
| `SHAPE_FUNCTION_BETA` | Exponential softening beta | number | `1` |  |  |

### henckyMcSofteningAxisym2D

Constitutive law: `HenckyMCStrainSofteningPlasticAxisym2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Thickness [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `4` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |
| `COHESION_RESIDUAL` | Residual cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE_RESIDUAL` | Residual friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE_RESIDUAL` | Residual dilatancy angle [°] | number | `0` | ° |  |
| `SHAPE_FUNCTION_BETA` | Exponential softening beta | number | `1` |  |  |

### henckyMcSoftening3D

Constitutive law: `HenckyMCStrainSofteningPlastic3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Material points per element | int | `8` |  |  |
| `DENSITY` | Density [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `COHESION` | Cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Internal friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Internal dilatancy angle [°] | number | `0` | ° |  |
| `COHESION_RESIDUAL` | Residual cohesion [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE_RESIDUAL` | Residual friction angle [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE_RESIDUAL` | Residual dilatancy angle [°] | number | `0` | ° |  |
| `SHAPE_FUNCTION_BETA` | Exponential softening beta | number | `1` |  |  |
<!-- END GENERATED: problemtype-mpm -->
