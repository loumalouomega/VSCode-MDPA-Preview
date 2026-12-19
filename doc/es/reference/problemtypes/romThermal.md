# Tipo de problema: ROM · Convection-diffusion

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/romThermal). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-romThermal -->
**ROM · Convección-difusión** (`romThermal`) — Modelo de orden reducido (ROM POD-Galerkin y HROM) de Convección-Difusión (térmico), entrenado sobre valores muestreados del caso (RomApplication)

- Etapa de análisis: `KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis`
- Model part raíz: `ThermalModelPart`
- Archivo de materiales: `ConvectionDiffusionMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `solverType` | Análisis | enum | `"transient"` |  | transient, stationary |
| `analysisType` | Linealidad | enum | `"linear"` |  | linear, non_linear |
| `startTime` | Tiempo inicial | number | `0` | s |  |
| `timeStep` | Paso temporal | number | `0.1` | s |  |
| `endTime` | Tiempo final | number | `1` | s |  |
| `convergenceCriterion` | Criterio de convergencia | enum | `"residual_criterion"` |  | residual_criterion, displacement_criterion, and_criterion, or_criterion |
| `residualRelTol` | Tol. rel. residual | number | `0.00001` |  |  |
| `residualAbsTol` | Tol. abs. residual | number | `1e-7` |  |  |
| `temperatureRelTol` | Tol. rel. de temperatura | number | `0.00001` |  |  |
| `temperatureAbsTol` | Tol. abs. de temperatura | number | `1e-7` |  |  |
| `maxIteration` | Iter. máx. | int | `10` |  |  |
| `lineSearch` | Búsqueda lineal | bool | `false` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `1` |  |  |
| `computeReactions` | Calcular reacciones | bool | `false` |  |  |

### Modelo de orden reducido

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `romTrainStages` | Entrenar | enum | `"ROM_HROM"` |  | ROM, ROM_HROM |
| `romTestStages` | Prueba | enum | `"none"` |  | none, ROM, ROM_HROM |
| `romProjection` | Proyección | enum | `"galerkin"` |  | galerkin, lspg, petrov_galerkin |
| `romAssembling` | Ensamblaje | enum | `"global"` |  | global, elemental |
| `typeOfDecoder` | Decodificador | enum | `"linear"` |  | linear, ann_enhanced, rbf_enhanced |
| `decoderModesFrom` | Modos desde | int | `3` |  |  |
| `decoderModesTo` | Modos hasta | int | `10` |  |  |
| `decoderRetrainIfExists` | Reentrenar si existe una red | bool | `false` |  |  |
| `annLayersSize` | Tamaño de capas ANN | stringList | `["50","50"]` |  |  |
| `annBatchSize` | Tamaño de lote ANN | int | `2` |  |  |
| `annEpochs` | Épocas ANN | int | `200` |  |  |
| `annGradientRegularisation` | Regularización de gradiente ANN | number | `1` |  |  |
| `romSvdTolerance` | Tolerancia de truncamiento SVD | number | `0.00001` |  |  |
| `romNodalUnknowns` | Incógnitas nodales | stringList | `[]` |  |  |
| `romSnapshotsControl` | Instantáneas cada | enum | `"step"` |  | step, time |
| `romSnapshotsInterval` | Intervalo de instantáneas | number | `1` |  |  |
| `romPrintSingularValues` | Escribir valores singulares | bool | `true` |  |  |
| `romMonotonicity` | Preserva la monotonicidad | bool | `false` |  |  |
| `lspgTrainPetrovGalerkin` | Entrenar la base Petrov–Galerkin | bool | `false` |  |  |
| `lspgBasisStrategy` | Estrategia de base | enum | `"residuals"` |  | residuals, jacobian, reactions |
| `lspgIncludePhi` | Incluir Φ | bool | `false` |  |  |
| `lspgSvdTolerance` | Tolerancia de truncamiento SVD | number | `1e-12` |  |  |
| `lspgSolvingTechnique` | Técnica de resolución | enum | `"normal_equations"` |  | normal_equations, qr_decomposition |
| `hromSelectionTolerance` | Tolerancia de selección de elemento | number | `0.000001` |  |  |
| `hromConstraintSumWeights` | Restringir la suma de pesos | bool | `true` |  |  |
| `hromVisualization` | Escribir model part de visualización HROM | bool | `true` |  |  |
| `hromIncludeElements` | Incluir siempre los elementos de | smpList |  |  |  |
| `hromIncludeConditions` | Incluir siempre las condiciones de | smpList |  |  |  |
| `hromMinimumCondition` | Conservar una condición por parte | bool | `false` |  |  |
| `hromConditionParents` | Incluir padres de condiciones | bool | `false` |  |  |
| `romSaveVtk` | Escribir salida VTK por corrida | bool | `true` |  |  |

### Muestreo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `sampleMethod` | Método | enum | `"lhs"` |  | lhs, halton, random, grid |
| `sampleTrain` | Muestras de entrenamiento | int | `6` |  |  |
| `sampleTest` | Muestras de prueba | int | `3` |  |  |
| `sampleSeed` | Semilla | int | `1` |  |  |

## Condiciones

### Cuerpo térmico (`parts`)

Lista: `list_other_processes`

### Resistencia de contacto (`contactResistance`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `partnerPart` | Parte compañera | smp |  |  |  |
| `thickness` | Grosor de capa [m] | number | `0.001` | m |  |
| `resistance` | Resistencia de contacto [K·m²/W] | number | `0.0001` | K·m²/W |  |

### Temperatura inicial (`initialTemperature`)

Lista: `initial_conditions_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [K] | number | `293.15` |  |  |
| `constrained` | Fijo | bool | `false` |  |  |

### Temperatura fija (`temperature`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Temperatura [K] | number | `293.15` |  |  |

### Flujo de calor (volumen) (`heatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Flujo de calor [W/m³] | number | `0` |  |  |

### Flujo de calor por cara (`faceHeatFlux`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Valor [W/m²] | number | `0` |  |  |

### Cara térmica (radiación / convección) (`thermalFace`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `ambientTemperature` | Temperatura ambiente [K] | number | `273.15` |  |  |
| `addRadiation` | Agregar radiación ambiente | bool | `false` |  |  |
| `emissivity` | Emisividad | number | `0` |  |  |
| `addConvection` | Agregar convección ambiente | bool | `false` |  |  |
| `convectionCoefficient` | Coeficiente de convección [W/(m²·K)] | number | `0` |  |  |
| `stillAir` | Correlaciones de aire quieto (actualizar el coeficiente por paso) | bool | `false` |  |  |
| `gravity` | Gravedad [m/s²] | vector3 | `[0,-9.81,0]` |  |  |

## Leyes de material

### thermal

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `DENSITY` | Densidad [kg/m³] | number | `1000` | kg/m³ |  |
| `CONDUCTIVITY` | Conductividad [W/(m·K)] | number | `0.6` | W/(m·K) |  |
| `SPECIFIC_HEAT` | Calor específico [J/(kg·K)] | number | `4184` | J/(kg·K) |  |
<!-- END GENERATED: problemtype-romThermal -->
