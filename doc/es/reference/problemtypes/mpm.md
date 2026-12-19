# Tipo de problema: MPM (material point)

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/mpm). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-mpm -->
**MPM (punto material)** (`mpm`) — Método de puntos materiales: un cuerpo discretizado en puntos materiales sobre una retícula de fondo (MPMApplication)

- Etapa de análisis: `KratosMultiphysics.MPMApplication.mpm_analysis`
- Model part raíz: `MPM_Material`
- Archivo de materiales: `MpmMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `solverType` | Tipo de solución | enum | `"Dynamic"` |  | Dynamic, Static, Quasi-static |
| `timeIntegrationMethod` | Integración temporal (dinámica) | enum | `"implicit"` |  | implicit, explicit |
| `analysisType` | Linealidad | enum | `"non_linear"` |  | linear, non_linear |
| `schemeType` | Esquema (dinámico implícito) | enum | `"bossak"` |  | bossak, newmark |
| `axisymmetric` | Axisimétrico (2D) | bool | `false` |  |  |
| `pressureDofs` | GDL de presión (UP) | bool | `false` |  |  |
| `stabilization` | Estabilización de presión | enum | `"ppp"` |  | ppp, none |
| `startTime` | Tiempo inicial [s] | number | `0` | s |  |
| `endTime` | Tiempo final [s] | number | `1` | s |  |
| `timeStep` | Paso temporal [s] | number | `0.01` | s |  |
| `gravityEnabled` | Gravedad | bool | `true` |  |  |
| `gravityModulus` | Módulo de gravedad [m/s²] | number | `9.81` | m/s² |  |
| `gravityDirection` | Dirección de la gravedad | vector3 | `[0,-1,0]` |  |  |
| `convergenceCriterion` | Criterio de convergencia | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion |
| `displacementRelativeTolerance` | Tolerancia relativa de desplazamiento | number | `0.0001` |  |  |
| `displacementAbsoluteTolerance` | Tolerancia absoluta de desplazamiento | number | `1e-9` |  |  |
| `residualRelativeTolerance` | Tolerancia relativa residual | number | `0.0001` |  |  |
| `residualAbsoluteTolerance` | Tolerancia absoluta residual | number | `1e-9` |  |  |
| `maxIteration` | Iter. máx. | int | `20` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

## Condiciones

### Cuerpo (`body`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Retícula (`grid`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Desplazamiento (retícula) (`displacement`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m] | vector3 | `[0,0,0]` | m |  |
| `fixedX` | Fijar X | bool | `true` |  |  |
| `fixedY` | Fijar Y | bool | `true` |  |  |
| `fixedZ` | Fijar Z | bool | `true` |  |  |

### Frontera de deslizamiento (retícula) (`slipBoundary`)

Lista: `list_other_processes`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `frictionCoefficient` | Coeficiente de fricción | number | `0` |  |  |
| `tangentialPenaltyCoefficient` | Coeficiente de penalización tangencial | number | `0` |  |  |
| `flipNormal` | Voltear normal | bool | `false` |  |  |

### Carga de partícula (`particleLoad`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `modulus` | Módulo | number | `800` |  |  |
| `direction` | Dirección | vector3 | `[0,-1,0]` |  |  |

### Dirichlet de acoplamiento (interfaz) (`couplingDirichlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `impositionType` | Imposición | enum | `"penalty"` |  | penalty, lagrange, perturbed_lagrange |
| `penaltyCoefficient` | Coeficiente de penalización | number | `0` |  |  |
| `constrained` | Restringido | enum | `"fixed"` |  | fixed, contact, slip, contact_slip |
| `materialPointsPerCondition` | Puntos materiales por condición | int | `1` |  |  |
| `isEqualDistributed` | Distribución igual (2D) | bool | `false` |  |  |

### Neumann de acoplamiento (interfaz) (`couplingNeumann`)

Lista: `loads_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `materialPointsPerCondition` | Puntos materiales por condición | int | `1` |  |  |

### Dirichlet de partícula (retícula) (`particleDirichlet`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [m] | vector3 | `[0,0,0]` | m |  |
| `impositionType` | Imposición | enum | `"penalty"` |  | penalty, lagrange, perturbed_lagrange |
| `penaltyCoefficient` | Coeficiente de penalización | number | `0` |  |  |
| `constrained` | Restringido | enum | `"fixed"` |  | fixed, contact, slip, contact_slip |
| `materialPointsPerCondition` | Puntos materiales por condición | int | `1` |  |  |
| `isEqualDistributed` | Distribución igual (2D) | bool | `false` |  |  |

## Leyes de material

### linearElasticPlaneStrain2D

Ley constitutiva: `LinearElasticIsotropicPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### linearElasticPlaneStress2D

Ley constitutiva: `LinearElasticIsotropicPlaneStress2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### linearElastic3D

Ley constitutiva: `LinearElasticIsotropic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `8` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### linearElasticAxisym2D

Ley constitutiva: `LinearElasticIsotropicAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelasticUpPlaneStrain2D

Ley constitutiva: `HyperElasticNeoHookeanPlaneStrainUP2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelasticUp3D

Ley constitutiva: `HyperElasticNeoHookeanUP3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `8` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelasticPlaneStrain2D

Ley constitutiva: `HyperElasticNeoHookeanPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelasticAxisym2D

Ley constitutiva: `HyperElasticNeoHookeanAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### hyperelastic3D

Ley constitutiva: `HyperElasticNeoHookean3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `8` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `206900000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.29` |  |  |

### henckyBorjaCamClayPlaneStrain2D

Ley constitutiva: `HenckyBorjaCamClayPlasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `PRE_CONSOLIDATION_STRESS` | Preconsolidation pressure [Pa] | number | `-90000` | Pa |  |
| `OVER_CONSOLIDATION_RATIO` | Over-consolidation ratio (OCR) | number | `1` |  |  |
| `SWELLING_SLOPE` | Slope of swelling line | number | `0.018` |  |  |
| `NORMAL_COMPRESSION_SLOPE` | Slope of normal consolidation line | number | `0.13` |  |  |
| `CRITICAL_STATE_LINE` | Slope of critical state line | number | `1.05` |  |  |
| `INITIAL_SHEAR_MODULUS` | Initial shear modulus [Pa] | number | `5400000` | Pa |  |
| `ALPHA_SHEAR` | Volumetric-deviatoric coupling constant | number | `0` |  |  |

### henckyBorjaCamClayAxisym2D

Ley constitutiva: `HenckyBorjaCamClayPlasticAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `PRE_CONSOLIDATION_STRESS` | Preconsolidation pressure [Pa] | number | `-90000` | Pa |  |
| `OVER_CONSOLIDATION_RATIO` | Over-consolidation ratio (OCR) | number | `1` |  |  |
| `SWELLING_SLOPE` | Slope of swelling line | number | `0.018` |  |  |
| `NORMAL_COMPRESSION_SLOPE` | Slope of normal consolidation line | number | `0.13` |  |  |
| `CRITICAL_STATE_LINE` | Slope of critical state line | number | `1.05` |  |  |
| `INITIAL_SHEAR_MODULUS` | Initial shear modulus [Pa] | number | `5400000` | Pa |  |
| `ALPHA_SHEAR` | Volumetric-deviatoric coupling constant | number | `0` |  |  |

### henckyBorjaCamClay3D

Ley constitutiva: `HenckyBorjaCamClayPlastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `8` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `7850` | kg/m³ |  |
| `PRE_CONSOLIDATION_STRESS` | Preconsolidation pressure [Pa] | number | `-90000` | Pa |  |
| `OVER_CONSOLIDATION_RATIO` | Over-consolidation ratio (OCR) | number | `1` |  |  |
| `SWELLING_SLOPE` | Slope of swelling line | number | `0.018` |  |  |
| `NORMAL_COMPRESSION_SLOPE` | Slope of normal consolidation line | number | `0.13` |  |  |
| `CRITICAL_STATE_LINE` | Slope of critical state line | number | `1.05` |  |  |
| `INITIAL_SHEAR_MODULUS` | Initial shear modulus [Pa] | number | `5400000` | Pa |  |
| `ALPHA_SHEAR` | Volumetric-deviatoric coupling constant | number | `0` |  |  |

### dispNewtonianFluidPlaneStrain2D

Ley constitutiva: `DispNewtonianFluidPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `BULK_MODULUS` | Módulo volumétrico [Pa] | number | `2000000` | Pa |  |
| `DYNAMIC_VISCOSITY` | Viscosidad dinámica [Pa·s] | number | `0.0015` | Pa·s |  |

### henckyMcPlaneStrain2D

Ley constitutiva: `HenckyMCPlasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesión [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Ángulo de fricción interna [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Ángulo de dilatancia interna [°] | number | `0` | ° |  |

### henckyMcAxisym2D

Ley constitutiva: `HenckyMCPlasticAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesión [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Ángulo de fricción interna [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Ángulo de dilatancia interna [°] | number | `0` | ° |  |

### henckyMc3D

Ley constitutiva: `HenckyMCPlastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `8` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesión [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Ángulo de fricción interna [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Ángulo de dilatancia interna [°] | number | `0` | ° |  |

### henckyMcUpPlaneStrain2D

Ley constitutiva: `HenckyMCPlasticPlaneStrainUP2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesión [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Ángulo de fricción interna [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Ángulo de dilatancia interna [°] | number | `0` | ° |  |

### henckyMcUp3D

Ley constitutiva: `HenckyMCPlasticUP3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `8` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesión [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Ángulo de fricción interna [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Ángulo de dilatancia interna [°] | number | `0` | ° |  |

### henckyMcSofteningPlaneStrain2D

Ley constitutiva: `HenckyMCStrainSofteningPlasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesión [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Ángulo de fricción interna [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Ángulo de dilatancia interna [°] | number | `0` | ° |  |
| `COHESION_RESIDUAL` | Cohesión residual [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE_RESIDUAL` | Ángulo de fricción residual [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE_RESIDUAL` | Ángulo de dilatancia residual [°] | number | `0` | ° |  |
| `SHAPE_FUNCTION_BETA` | Beta de ablandamiento exponencial | number | `1` |  |  |

### henckyMcSofteningAxisym2D

Ley constitutiva: `HenckyMCStrainSofteningPlasticAxisym2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `THICKNESS` | Grosor [m] | number | `1` | m |  |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `4` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesión [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Ángulo de fricción interna [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Ángulo de dilatancia interna [°] | number | `0` | ° |  |
| `COHESION_RESIDUAL` | Cohesión residual [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE_RESIDUAL` | Ángulo de fricción residual [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE_RESIDUAL` | Ángulo de dilatancia residual [°] | number | `0` | ° |  |
| `SHAPE_FUNCTION_BETA` | Beta de ablandamiento exponencial | number | `1` |  |  |

### henckyMcSoftening3D

Ley constitutiva: `HenckyMCStrainSofteningPlastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `MATERIAL_POINTS_PER_ELEMENT` | Puntos materiales por elemento | int | `8` |  |  |
| `DENSITY` | Densidad [kg/m³] | number | `2300` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `6000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
| `COHESION` | Cohesión [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE` | Ángulo de fricción interna [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE` | Ángulo de dilatancia interna [°] | number | `0` | ° |  |
| `COHESION_RESIDUAL` | Cohesión residual [Pa] | number | `0` | Pa |  |
| `INTERNAL_FRICTION_ANGLE_RESIDUAL` | Ángulo de fricción residual [°] | number | `30` | ° |  |
| `INTERNAL_DILATANCY_ANGLE_RESIDUAL` | Ángulo de dilatancia residual [°] | number | `0` | ° |  |
| `SHAPE_FUNCTION_BETA` | Beta de ablandamiento exponencial | number | `1` |  |  |
<!-- END GENERATED: problemtype-mpm -->
