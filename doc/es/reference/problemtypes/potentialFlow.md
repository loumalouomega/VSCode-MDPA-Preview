# Tipo de problema: Potential Flow

> Esta página es una traducción al español de la [versión en inglés](/reference/problemtypes/potentialFlow). El texto en inglés es la fuente de registro.

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-potentialFlow -->
**Flujo potencial** (`potentialFlow`) — Flujo potencial incompresible / compresible alrededor de cuerpos (CompressiblePotentialFlowApplication)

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
<!-- END GENERATED: problemtype-potentialFlow -->
