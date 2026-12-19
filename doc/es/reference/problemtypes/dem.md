# Tipo de problema: DEM (particles)

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/dem). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-dem -->
**DEM (partículas)** (`dem`) — Partículas de elementos discretos sobre paredes FEM rígidas: esferas sembradas, inyectores, gravedad y relaciones de contacto (DEMApplication)

- Etapa de análisis: `KratosMultiphysics.DEMApplication.DEM_analysis_stage`
- Model part raíz: `SpheresPart`
- Archivo de materiales: `MaterialsDEM.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `gravity` | Gravedad [m/s²] | vector3 | `[0,0,-9.81]` | m/s² |  |
| `rotationOption` | Movimiento rotacional | bool | `true` |  |  |
| `translationalScheme` | Integración traslacional | enum | `"Symplectic_Euler"` |  | Symplectic_Euler, Forward_Euler, Taylor_Scheme, Velocity_Verlet, Newmark_Beta_Method |
| `rotationalScheme` | Integración rotacional | enum | `"Direct_Integration"` |  | Direct_Integration, Runge_Kutta, Quaternion_Integration |
| `globalDamping` | Amortiguamiento global | number | `0` |  |  |
| `virtualMassCoefficient` | Coeficiente de masa virtual | number | `1` |  |  |
| `rollingFrictionOption` | Modelo de fricción de rodado | bool | `false` |  |  |
| `cleanIndentationsOption` | Limpiar indentaciones | bool | `false` |  |  |
| `removeBallsInitiallyTouchingWalls` | Eliminar bolas que tocan paredes inicialmente | bool | `false` |  |  |
| `maxTimeStep` | Paso temporal [s] | number | `0.0001` | s |  |
| `finalTime` | Tiempo final [s] | number | `1` | s |  |
| `neighbourSearchFrequency` | Frecuencia de búsqueda de vecinos | int | `50` |  |  |
| `outputTimeStep` | Paso temporal de salida [s] | number | `0` | s |  |
| `graphExportFreq` | Frecuencia de exportación de gráfico [s] | number | `0.001` | s |  |
| `searchTolerance` | Tolerancia de búsqueda | number | `0` |  |  |
| `contactLaw` | Ley constitutiva de contacto | enum | `"linearViscousCoulomb"` |  | linearViscousCoulomb, linearSimpleCoulomb, hertzViscousCoulomb |
| `staticFriction` | Fricción estática | number | `0.5` |  |  |
| `dynamicFriction` | Fricción dinámica | number | `0.4` |  |  |
| `frictionDecay` | Decaimiento de fricción | number | `500` |  |  |
| `restitution` | Coeficiente de restitución | number | `0.2` |  |  |
| `rollingFriction` | Fricción de rodado | number | `0.01` |  |  |
| `rollingFrictionWithWalls` | Fricción de rodado con paredes | number | `0.01` |  |  |
| `severityOfWear` | Severidad de desgaste (esfera–pared) | number | `0.001` |  |  |
| `impactWearSeverity` | Severidad de desgaste por impacto (esfera–pared) | number | `0.001` |  |  |
| `brinellHardness` | Dureza Brinell (esfera–pared) | number | `200` |  |  |
| `outputFileType` | Tipo de archivo de resultados | enum | `"Binary"` |  | Binary, ASCII |
| `multifile` | Archivos de resultados | enum | `"multiple_files"` |  | multiple_files, single_file |
| `postVelocity` | Publicar velocidad | bool | `true` |  |  |
| `postDisplacement` | Publicar desplazamiento | bool | `false` |  |  |
| `postRadius` | Publicar radio | bool | `false` |  |  |
| `postAngularVelocity` | Publicar velocidad angular | bool | `false` |  |  |
| `postElasticForces` | Publicar fuerzas elásticas | bool | `false` |  |  |
| `postContactForces` | Publicar fuerzas de contacto | bool | `false` |  |  |
| `postRigidElementForces` | Publicar fuerzas de elemento rígido | bool | `false` |  |  |
| `postTotalForces` | Publicar fuerzas totales | bool | `false` |  |  |
| `postBoundingBox` | Publicar caja envolvente | bool | `false` |  |  |
| `postLocalContactForce` | Publicar fuerza de contacto local | bool | `false` |  |  |
| `postStressStrain` | Publicar tensión/deformación | bool | `false` |  |  |
| `postTangentialElasticForces` | Publicar fuerzas elásticas tangenciales | bool | `false` |  |  |
| `postShearStress` | Publicar tensión cortante | bool | `false` |  |  |
| `postPressure` | Publicar presión | bool | `false` |  |  |
| `postNonDimensionalVolumeWear` | Publicar desgaste volumétrico | bool | `false` |  |  |
| `postParticleMoment` | Publicar momento de partícula | bool | `false` |  |  |
| `postEulerAngles` | Publicar ángulos de Euler | bool | `false` |  |  |
| `postRollingResistanceMoment` | Publicar momento de resistencia al rodado | bool | `false` |  |  |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

## Condiciones

### Partículas (`particles`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Pared (`wall`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Cúmulos (`clusters`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Entrada (`inlet`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `velocity` | Velocidad [m/s] | vector3 | `[0,-1,0]` | m/s |  |
| `radius` | Radio de partícula [m] | number | `0.05` | m |  |
| `particleCount` | Número de partículas | number | `1000` |  |  |
| `startTime` | Tiempo inicial [s] | number | `0` | s |  |
| `stopTime` | Tiempo de parada [s] | number | `1` | s |  |
| `maxRandDeviationAngle` | Ángulo máx. de desviación aleatoria [°] | number | `0` |  |  |
| `imposedMassFlow` | Flujo másico impuesto | bool | `false` |  |  |
| `distribution` | Distribución de probabilidad | enum | `"normal"` |  | normal, lognormal |
| `standardDeviation` | Desviación estándar | number | `0` |  |  |
| `denseInlet` | Entrada densa | bool | `false` |  |  |
| `rigidBodyMotion` | Movimiento de cuerpo rígido | bool | `false` |  |  |
| `clusterShape` | Inyectar cúmulos | enum | `""` |  | , singlespherecluster3D, beadcluster3D, capsulecluster3D, soybean3cluster3D, tetrahedral3D, linecluster3D, custom |
| `clusterFile` | Archivo de cúmulo (.clu) | string | `""` |  |  |

## Leyes de material

### sphereMaterial

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `PARTICLE_DENSITY` | Densidad de partícula [kg/m³] | number | `2500` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `1000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.2` |  |  |
| `PARTICLE_SPHERICITY` | Esfericidad de partícula | number | `1` |  |  |

### clusterMaterial

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `PARTICLE_DENSITY` | Densidad de partícula [kg/m³] | number | `2500` | kg/m³ |  |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `1000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.2` |  |  |
| `PARTICLE_SPHERICITY` | Esfericidad de partícula | number | `1` |  |  |
| `clusterShape` | Forma del cúmulo | enum | `"beadcluster3D"` |  | singlespherecluster3D, beadcluster3D, capsulecluster3D, soybean3cluster3D, tetrahedral3D, linecluster3D, custom |
| `clusterFile` | Archivo de cúmulo (.clu) | string | `""` |  |  |
| `breakableCluster` | Cúmulo rompible | bool | `false` |  |  |

### wallMaterial

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `100000000000000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.25` |  |  |
| `COMPUTE_WEAR` | Calcular desgaste | bool | `false` |  |  |
<!-- END GENERATED: problemtype-dem -->
