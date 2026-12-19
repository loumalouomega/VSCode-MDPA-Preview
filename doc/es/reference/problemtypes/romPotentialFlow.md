# Tipo de problema: ROM · Potential Flow

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/romPotentialFlow). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-romPotentialFlow -->
**ROM · Flujo potencial** (`romPotentialFlow`) — Modelo de orden reducido (ROM POD-Galerkin y HROM) de Flujo potencial, entrenado sobre valores muestreados del caso (RomApplication)

- Etapa de análisis: `KratosMultiphysics.CompressiblePotentialFlowApplication.potential_flow_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `formulation` | Formulación | enum | `"incompressible"` |  | incompressible, compressible |
| `maxIterations` | Iter. máx. | int | `10` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Iter. máx. | int | `200` |  |  |
| `linearTolerance` | Tolerancia | number | `1e-7` |  |  |
| `preconditioner` | Precondicionador | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |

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

### Dominio fluido (`parts`)

Lista: `list_other_processes`

### Campo lejano (`farField`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `angleOfAttack` | Ángulo de ataque [rad] | number | `0` |  |  |
| `machInfinity` | Mach ∞ | number | `0.03` |  |  |
| `speedOfSound` | Velocidad del sonido [m/s] | number | `340` |  |  |

### Cuerpo / estela (2D) (`body2d`)

Lista: `list_other_processes`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `epsilon` | Estela ε | number | `1e-9` |  |  |

### Wake trailing edge (3D) (`wake3d`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `shedLength` | Shed wake length | number | `5` |  |  |
| `shedElementSize` | Shed wake element size | number | `0.25` |  |  |
| `shedGrowFactor` | Shed wake grow factor | number | `1.05` |  |  |
| `wakeOffset` | Wake offset ε | number | `0.0001` |  |  |

### Wake upper surface (`wakeUpper`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Wake lower surface (`wakeLower`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Wake root points (`wakeRoot`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Wake tip points (`wakeTip`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

## Leyes de material

Ninguno.
<!-- END GENERATED: problemtype-romPotentialFlow -->
