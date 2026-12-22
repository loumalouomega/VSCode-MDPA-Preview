# Tipo de problema: GeoMechanics (U-Pw)

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/geomechanics). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-geomechanics -->
**GeoMecánica (U-Pw)** (`geomechanics`) — Consolidación de suelos, filtración y excavación por fases (GeoMechanicsApplication)

- Etapa de análisis: `KratosMultiphysics.GeoMechanicsApplication.geomechanics_analysis`
- Model part raíz: `PorousDomain`
- Archivo de materiales: `MaterialParameters.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `formulation` | Analysis and element | enum | `"UPwSmallStrainFICElement"` |  | UPwSmallStrainFICElement, UPwSmallStrainElement, SmallStrainUPwDiffOrderElement, SteadyStatePwElement |
| `initialStage` | Initial stress | enum | `"gravity"` |  | k0, gravity, none |
| `selfWeight` | Self weight in loading | bool | `true` |  |  |
| `gravity` | Gravedad | vector3 | `[0,-9.81,0]` | m/s² |  |
| `endTime` | Loading time | number | `100000` | s |  |
| `timeStep` | Paso temporal | number | `1000` | s |  |
| `excavationTime` | Excavation time | number | `100000` | s |  |
| `outputInterval` | Output every N steps | int | `10` |  |  |
| `increaseFactor` | Step growth factor | number | `1` |  |  |
| `theta` | Theta (pressure) | number | `0.5` |  |  |
| `tolerance` | Tolerancia | number | `0.0001` |  |  |
| `maxIterations` | Iter. máx. | int | `15` |  |  |
| `echoLevel` | Nivel de eco | int | `1` |  |  |

## Condiciones

### Soil (`parts`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

### Desplazamiento fijo (`displacement`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `fixX` | Fijar X | bool | `true` |  |  |
| `fixY` | Fijar Y | bool | `true` |  |  |
| `fixZ` | Fijar Z | bool | `true` |  |  |

### Water pressure (uniform) (`waterPressure`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Water pressure [Pa] | number | `0` | Pa |  |

### Hydrostatic water pressure (`hydrostatic`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `level` | Water level (vertical coordinate) | number | `0` |  |  |
| `specificWeight` | Unit weight of water [N/m³] | number | `9810` | N/m³ |  |

### Phreatic line (`phreaticLine`)

Lista: `constraints_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `firstPoint` | First point | vector3 | `[0,0,0]` |  |  |
| `secondPoint` | Second point | vector3 | `[1,0,0]` |  |  |
| `specificWeight` | Unit weight of water [N/m³] | number | `9810` | N/m³ |  |

### Line load (2D) (`lineLoad`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Load [N/m] | vector3 | `[0,-1000,0]` |  |  |

### Surface load (3D) (`surfaceLoad`)

Lista: `loads_process_list` — marca un SubModelPart, no emite ningún proceso

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `value` | Load [N/m²] | vector3 | `[0,0,-1000]` |  |  |

### Excavated soil (`excavation`)

Lista: `list_other_processes` — marca un SubModelPart, no emite ningún proceso

## Leyes de material

### geoElastic2D

Ley constitutiva: `GeoLinearElasticPlaneStrain2DLaw`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `GEO_DRAINAGE_TYPE` | Drainage | enum | `"FULLY_COUPLED"` |  | FULLY_COUPLED, DRAINED, UNDRAINED |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `20000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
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

Ley constitutiva: `GeoIncrementalLinearElastic3DLaw`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `GEO_DRAINAGE_TYPE` | Drainage | enum | `"FULLY_COUPLED"` |  | FULLY_COUPLED, DRAINED, UNDRAINED |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `20000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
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

Ley constitutiva: `GeoMohrCoulombLawPlaneStrain`, 2D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `GEO_DRAINAGE_TYPE` | Drainage | enum | `"FULLY_COUPLED"` |  | FULLY_COUPLED, DRAINED, UNDRAINED |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `20000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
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
| `GEO_COHESION` | Cohesión [Pa] | number | `2000` | Pa |  |
| `GEO_FRICTION_ANGLE` | Friction angle [deg] | number | `30` |  |  |
| `GEO_DILATANCY_ANGLE` | Dilatancy angle [deg] | number | `0` |  |  |
| `GEO_ENABLE_TENSION_CUT_OFF` | Tension cut-off | bool | `true` |  |  |
| `GEO_TENSILE_STRENGTH` | Tensile strength [Pa] | number | `0` | Pa |  |

### geoMohr3D

Ley constitutiva: `GeoMohrCoulombLaw3D`, 3D solo

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `GEO_DRAINAGE_TYPE` | Drainage | enum | `"FULLY_COUPLED"` |  | FULLY_COUPLED, DRAINED, UNDRAINED |
| `YOUNG_MODULUS` | Módulo de Young [Pa] | number | `20000000` | Pa |  |
| `POISSON_RATIO` | Coeficiente de Poisson | number | `0.3` |  |  |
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
| `GEO_COHESION` | Cohesión [Pa] | number | `2000` | Pa |  |
| `GEO_FRICTION_ANGLE` | Friction angle [deg] | number | `30` |  |  |
| `GEO_DILATANCY_ANGLE` | Dilatancy angle [deg] | number | `0` |  |  |
| `GEO_ENABLE_TENSION_CUT_OFF` | Tension cut-off | bool | `true` |  |  |
| `GEO_TENSILE_STRENGTH` | Tensile strength [Pa] | number | `0` | Pa |  |
<!-- END GENERATED: problemtype-geomechanics -->
