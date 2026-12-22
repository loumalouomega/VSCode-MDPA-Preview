# Problemtype: GeoMechanics (U-Pw)

Generated from the built-in `ProblemtypeDeclaration`; run `npm run docs:reference` after changing it.

<!-- BEGIN GENERATED: problemtype-geomechanics -->
**GeoMechanics (U-Pw)** (`geomechanics`) — Soil consolidation, seepage and staged excavation (GeoMechanicsApplication)

- Analysis stage: `KratosMultiphysics.GeoMechanicsApplication.geomechanics_analysis`
- Root model part: `PorousDomain`
- Materials file: `MaterialParameters.json`
- Domain sizes: 2, 3

## Sections

### Problem data

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `formulation` | Analysis and element | enum | `"UPwSmallStrainFICElement"` |  | UPwSmallStrainFICElement, UPwSmallStrainElement, SmallStrainUPwDiffOrderElement, SteadyStatePwElement |
| `initialStage` | Initial stress | enum | `"gravity"` |  | k0, gravity, none |
| `selfWeight` | Self weight in loading | bool | `true` |  |  |
| `gravity` | Gravity | vector3 | `[0,-9.81,0]` | m/s² |  |
| `endTime` | Loading time | number | `100000` | s |  |
| `timeStep` | Time step | number | `1000` | s |  |
| `excavationTime` | Excavation time | number | `100000` | s |  |
| `outputInterval` | Output every N steps | int | `10` |  |  |
| `increaseFactor` | Step growth factor | number | `1` |  |  |
| `theta` | Theta (pressure) | number | `0.5` |  |  |
| `tolerance` | Tolerance | number | `0.0001` |  |  |
| `maxIterations` | Max iterations | int | `15` |  |  |
| `echoLevel` | Echo level | int | `1` |  |  |

## Conditions

### Soil (`parts`)

List: `list_other_processes` — marks a SubModelPart, emits no process

### Fixed displacement (`displacement`)

List: `constraints_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `fixX` | Fix X | bool | `true` |  |  |
| `fixY` | Fix Y | bool | `true` |  |  |
| `fixZ` | Fix Z | bool | `true` |  |  |

### Water pressure (uniform) (`waterPressure`)

List: `constraints_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Water pressure [Pa] | number | `0` | Pa |  |

### Hydrostatic water pressure (`hydrostatic`)

List: `constraints_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `level` | Water level (vertical coordinate) | number | `0` |  |  |
| `specificWeight` | Unit weight of water [N/m³] | number | `9810` | N/m³ |  |

### Phreatic line (`phreaticLine`)

List: `constraints_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `firstPoint` | First point | vector3 | `[0,0,0]` |  |  |
| `secondPoint` | Second point | vector3 | `[1,0,0]` |  |  |
| `specificWeight` | Unit weight of water [N/m³] | number | `9810` | N/m³ |  |

### Line load (2D) (`lineLoad`)

List: `loads_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Load [N/m] | vector3 | `[0,-1000,0]` |  |  |

### Surface load (3D) (`surfaceLoad`)

List: `loads_process_list` — marks a SubModelPart, emits no process

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `value` | Load [N/m²] | vector3 | `[0,0,-1000]` |  |  |

### Excavated soil (`excavation`)

List: `list_other_processes` — marks a SubModelPart, emits no process

## Material laws

### geoElastic2D

Constitutive law: `GeoLinearElasticPlaneStrain2DLaw`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `GEO_DRAINAGE_TYPE` | Drainage | enum | `"FULLY_COUPLED"` |  | FULLY_COUPLED, DRAINED, UNDRAINED |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `20000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `DENSITY_SOLID` | Solid density [kg/m³] | number | `2650` | kg/m³ |  |
| `DENSITY_WATER` | Water density [kg/m³] | number | `1000` | kg/m³ |  |
| `POROSITY` | Porosity | number | `0.3` |  |  |
| `BULK_MODULUS_SOLID` | Solid bulk modulus [Pa] | number | `1000000000000` | Pa |  |
| `BULK_MODULUS_FLUID` | Water bulk modulus [Pa] | number | `2000000000` | Pa |  |
| `PERMEABILITY_XX` | Permeability xx [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_YY` | Permeability yy [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_XY` | Permeability xy [m²] | number | `0` | m² |  |
| `DYNAMIC_VISCOSITY` | Water viscosity [Pa·s] | number | `0.001` | Pa·s |  |
| `K0_NC` | K0 (at rest) | number | `0.5` |  |  |
| `K0_MAIN_DIRECTION` | K0 vertical axis (0 x, 1 y, 2 z) | int | `1` |  |  |

### geoElastic3D

Constitutive law: `GeoIncrementalLinearElastic3DLaw`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `GEO_DRAINAGE_TYPE` | Drainage | enum | `"FULLY_COUPLED"` |  | FULLY_COUPLED, DRAINED, UNDRAINED |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `20000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `DENSITY_SOLID` | Solid density [kg/m³] | number | `2650` | kg/m³ |  |
| `DENSITY_WATER` | Water density [kg/m³] | number | `1000` | kg/m³ |  |
| `POROSITY` | Porosity | number | `0.3` |  |  |
| `BULK_MODULUS_SOLID` | Solid bulk modulus [Pa] | number | `1000000000000` | Pa |  |
| `BULK_MODULUS_FLUID` | Water bulk modulus [Pa] | number | `2000000000` | Pa |  |
| `PERMEABILITY_XX` | Permeability xx [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_YY` | Permeability yy [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_ZZ` | Permeability zz [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_XY` | Permeability xy [m²] | number | `0` | m² |  |
| `PERMEABILITY_YZ` | Permeability yz [m²] | number | `0` | m² |  |
| `PERMEABILITY_ZX` | Permeability zx [m²] | number | `0` | m² |  |
| `DYNAMIC_VISCOSITY` | Water viscosity [Pa·s] | number | `0.001` | Pa·s |  |
| `K0_NC` | K0 (at rest) | number | `0.5` |  |  |
| `K0_MAIN_DIRECTION` | K0 vertical axis (0 x, 1 y, 2 z) | int | `2` |  |  |

### geoMohr2D

Constitutive law: `GeoMohrCoulombLawPlaneStrain`, 2D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `GEO_DRAINAGE_TYPE` | Drainage | enum | `"FULLY_COUPLED"` |  | FULLY_COUPLED, DRAINED, UNDRAINED |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `20000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `DENSITY_SOLID` | Solid density [kg/m³] | number | `2650` | kg/m³ |  |
| `DENSITY_WATER` | Water density [kg/m³] | number | `1000` | kg/m³ |  |
| `POROSITY` | Porosity | number | `0.3` |  |  |
| `BULK_MODULUS_SOLID` | Solid bulk modulus [Pa] | number | `1000000000000` | Pa |  |
| `BULK_MODULUS_FLUID` | Water bulk modulus [Pa] | number | `2000000000` | Pa |  |
| `PERMEABILITY_XX` | Permeability xx [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_YY` | Permeability yy [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_XY` | Permeability xy [m²] | number | `0` | m² |  |
| `DYNAMIC_VISCOSITY` | Water viscosity [Pa·s] | number | `0.001` | Pa·s |  |
| `K0_NC` | K0 (at rest) | number | `0.5` |  |  |
| `K0_MAIN_DIRECTION` | K0 vertical axis (0 x, 1 y, 2 z) | int | `1` |  |  |
| `GEO_COHESION` | Cohesion [Pa] | number | `2000` | Pa |  |
| `GEO_FRICTION_ANGLE` | Friction angle [deg] | number | `30` |  |  |
| `GEO_DILATANCY_ANGLE` | Dilatancy angle [deg] | number | `0` |  |  |
| `GEO_ENABLE_TENSION_CUT_OFF` | Tension cut-off | bool | `true` |  |  |
| `GEO_TENSILE_STRENGTH` | Tensile strength [Pa] | number | `0` | Pa |  |

### geoMohr3D

Constitutive law: `GeoMohrCoulombLaw3D`, 3D only

| Field | Label | Type | Default | Unit | Choices |
| --- | --- | --- | --- | --- | --- |
| `GEO_DRAINAGE_TYPE` | Drainage | enum | `"FULLY_COUPLED"` |  | FULLY_COUPLED, DRAINED, UNDRAINED |
| `YOUNG_MODULUS` | Young modulus [Pa] | number | `20000000` | Pa |  |
| `POISSON_RATIO` | Poisson ratio | number | `0.3` |  |  |
| `DENSITY_SOLID` | Solid density [kg/m³] | number | `2650` | kg/m³ |  |
| `DENSITY_WATER` | Water density [kg/m³] | number | `1000` | kg/m³ |  |
| `POROSITY` | Porosity | number | `0.3` |  |  |
| `BULK_MODULUS_SOLID` | Solid bulk modulus [Pa] | number | `1000000000000` | Pa |  |
| `BULK_MODULUS_FLUID` | Water bulk modulus [Pa] | number | `2000000000` | Pa |  |
| `PERMEABILITY_XX` | Permeability xx [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_YY` | Permeability yy [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_ZZ` | Permeability zz [m²] | number | `1e-12` | m² |  |
| `PERMEABILITY_XY` | Permeability xy [m²] | number | `0` | m² |  |
| `PERMEABILITY_YZ` | Permeability yz [m²] | number | `0` | m² |  |
| `PERMEABILITY_ZX` | Permeability zx [m²] | number | `0` | m² |  |
| `DYNAMIC_VISCOSITY` | Water viscosity [Pa·s] | number | `0.001` | Pa·s |  |
| `K0_NC` | K0 (at rest) | number | `0.5` |  |  |
| `K0_MAIN_DIRECTION` | K0 vertical axis (0 x, 1 y, 2 z) | int | `2` |  |  |
| `GEO_COHESION` | Cohesion [Pa] | number | `2000` | Pa |  |
| `GEO_FRICTION_ANGLE` | Friction angle [deg] | number | `30` |  |  |
| `GEO_DILATANCY_ANGLE` | Dilatancy angle [deg] | number | `0` |  |  |
| `GEO_ENABLE_TENSION_CUT_OFF` | Tension cut-off | bool | `true` |  |  |
| `GEO_TENSILE_STRENGTH` | Tensile strength [Pa] | number | `0` | Pa |  |
<!-- END GENERATED: problemtype-geomechanics -->
