# Tipo de problema: DEM (particles)

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-dem -->
**DEM (particles)** (`dem`) — Discrete element particles over rigid FEM walls: seeded spheres, injectors, gravity and contact relations (DEMApplication)

- Etapa de análisis: `KratosMultiphysics.DEMApplication.DEM_analysis_stage`
- Model part raíz: `SpheresPart`
- Archivo de materiales: `MaterialsDEM.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `gravity` | Gravity [m/s²] | vector3 | `[0,0,-9.81]` | m/s² |  |
| `rotationOption` | Rotational motion | bool | `true` |  |  |
| `translationalScheme` | Translational integration | enum | `"Symplectic_Euler"` |  | Symplectic_Euler, Forward_Euler, Taylor_Scheme, Velocity_Verlet, Newmark_Beta_Method |
| `rotationalScheme` | Rotational integration | enum | `"Direct_Integration"` |  | Direct_Integration, Runge_Kutta, Quaternion_Integration |
| `globalDamping` | Global damping | number | `0` |  |  |
| `virtualMassCoefficient` | Virtual mass coefficient | number | `1` |  |  |
| `rollingFrictionOption` | Rolling friction model | bool | `false` |  |  |
| `cleanIndentationsOption` | Clean indentations | bool | `false` |  |  |
| `removeBallsInitiallyTouchingWalls` | Remove balls initially touching walls | bool | `false` |  |  |
| `maxTimeStep` | Time step [s] | number | `0.0001` | s |  |
| `finalTime` | End time [s] | number | `1` | s |  |
| `neighbourSearchFrequency` | Neighbour search frequency | int | `50` |  |  |
| `outputTimeStep` | Output time step [s] | number | `0` | s |  |
| `graphExportFreq` | Graph export frequency [s] | number | `0.001` | s |  |
| `searchTolerance` | Search tolerance | number | `0` |  |  |
| `contactLaw` | Contact constitutive law | enum | `"linearViscousCoulomb"` |  | linearViscousCoulomb, linearSimpleCoulomb, hertzViscousCoulomb |
| `staticFriction` | Static friction | number | `0.5` |  |  |
| `dynamicFriction` | Dynamic friction | number | `0.4` |  |  |
| `frictionDecay` | Friction decay | number | `500` |  |  |
| `restitution` | Coefficient of restitution | number | `0.2` |  |  |
| `rollingFriction` | Rolling friction | number | `0.01` |  |  |
| `rollingFrictionWithWalls` | Rolling friction with walls | number | `0.01` |  |  |
| `severityOfWear` | Wear severity (sphere–wall) | number | `0.001` |  |  |
| `impactWearSeverity` | Impact wear severity (sphere–wall) | number | `0.001` |  |  |
| `brinellHardness` | Brinell hardness (sphere–wall) | number | `200` |  |  |
| `outputFileType` | Result file type | enum | `"Binary"` |  | Binary, ASCII |
| `multifile` | Result files | enum | `"multiple_files"` |  | multiple_files, single_file |
| `postVelocity` | Post velocity | bool | `true` |  |  |
| `postDisplacement` | Post displacement | bool | `false` |  |  |
| `postRadius` | Post radius | bool | `false` |  |  |
| `postAngularVelocity` | Post angular velocity | bool | `false` |  |  |
| `postElasticForces` | Post elastic forces | bool | `false` |  |  |
| `postContactForces` | Post contact forces | bool | `false` |  |  |
| `postRigidElementForces` | Post rigid element forces | bool | `false` |  |  |
| `postTotalForces` | Post total forces | bool | `false` |  |  |
| `postBoundingBox` | Post bounding box | bool | `false` |  |  |
| `postLocalContactForce` | Post local contact force | bool | `false` |  |  |
| `postStressStrain` | Post stress/strain | bool | `false` |  |  |
| `postTangentialElasticForces` | Post tangential elastic forces | bool | `false` |  |  |
| `postShearStress` | Post shear stress | bool | `false` |  |  |
| `postPressure` | Post pressure | bool | `false` |  |  |
| `postNonDimensionalVolumeWear` | Post volume wear | bool | `false` |  |  |
| `postParticleMoment` | Post particle moment | bool | `false` |  |  |
| `postEulerAngles` | Post Euler angles | bool | `false` |  |  |
| `postRollingResistanceMoment` | Post rolling resistance moment | bool | `false` |  |  |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

## Condiciones

### Particles (`particles`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Pared (`wall`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Clusters (`clusters`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Entrada (`inlet`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `velocity` | Velocity [m/s] | vector3 | `[0,-1,0]` | m/s |  |
| `radius` | Particle radius [m] | number | `0.05` | m |  |
| `particleCount` | Number of particles | number | `1000` |  |  |
| `startTime` | Start time [s] | number | `0` | s |  |
| `stopTime` | Stop time [s] | number | `1` | s |  |
| `maxRandDeviationAngle` | Max. random deviation angle [°] | number | `0` |  |  |
| `imposedMassFlow` | Imposed mass flow | bool | `false` |  |  |
| `distribution` | Probability distribution | enum | `"normal"` |  | normal, lognormal |
| `standardDeviation` | Standard deviation | number | `0` |  |  |
| `denseInlet` | Dense inlet | bool | `false` |  |  |
| `rigidBodyMotion` | Rigid body motion | bool | `false` |  |  |
| `clusterShape` | Inject clusters | enum | `""` |  | , singlespherecluster3D, beadcluster3D, capsulecluster3D, soybean3cluster3D, tetrahedral3D, linecluster3D, custom |
| `clusterFile` | Cluster file (.clu) | string | `""` |  |  |

## Leyes de material

### sphereMaterial

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `PARTICLE_DENSITY` | Particle density [kg/m³] | number | `2500` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `1000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.2` |  |  |
| `PARTICLE_SPHERICITY` | Particle sphericity | number | `1` |  |  |

### clusterMaterial

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `PARTICLE_DENSITY` | Particle density [kg/m³] | number | `2500` | kg/m³ |  |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `1000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.2` |  |  |
| `PARTICLE_SPHERICITY` | Particle sphericity | number | `1` |  |  |
| `clusterShape` | Cluster shape | enum | `"beadcluster3D"` |  | singlespherecluster3D, beadcluster3D, capsulecluster3D, soybean3cluster3D, tetrahedral3D, linecluster3D, custom |
| `clusterFile` | Cluster file (.clu) | string | `""` |  |  |
| `breakableCluster` | Breakable cluster | bool | `false` |  |  |

### wallMaterial

Ley constitutiva: —

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `100000000000000000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.25` |  |  |
| `COMPUTE_WEAR` | Compute wear | bool | `false` |  |  |
<!-- END GENERATED: problemtype-dem -->
