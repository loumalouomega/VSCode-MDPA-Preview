# Tipo de problema: Potential Flow

Generado desde la `ProblemtypeDeclaration` incorporada; ejecute `npm run docs:reference` tras cambiarla.

<!-- BEGIN GENERATED: problemtype-potentialFlow -->
**Potential Flow** (`potentialFlow`) — Incompressible / compressible potential flow around bodies (CompressiblePotentialFlowApplication)

- Etapa de análisis: `KratosMultiphysics.CompressiblePotentialFlowApplication.potential_flow_analysis`
- Model part raíz: `FluidModelPart`
- Archivo de materiales: `FluidMaterials.json`
- Tamaños de dominio: 2, 3

## Secciones

### Datos del problema

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `formulation` | Formulación | enum | `"incompressible"` |  | incompressible, compressible |
| `maxIterations` | Max iterations | int | `10` |  |  |
| `linearSolver` | Solver | enum | `"automatic"` |  | automatic, LinearSolversApplication.sparse_lu, cg, bicgstab |
| `linearMaxIteration` | Max iterations | int | `200` |  |  |
| `linearTolerance` | Tolerance | number | `1e-7` |  |  |
| `preconditioner` | Preconditioner | enum | `"none"` |  | none, diagonal, ilu, ilu0 |
| `echoLevel` | Nivel de eco | int | `0` |  |  |

## Condiciones

### Fluid domain (`parts`)

Lista: `list_other_processes`

### Far field (`farField`)

Lista: `constraints_process_list`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `angleOfAttack` | Angle of attack [rad] | number | `0` |  |  |
| `machInfinity` | Mach ∞ | number | `0.03` |  |  |
| `speedOfSound` | Speed of sound [m/s] | number | `340` |  |  |

### Body / wake (2D) (`body2d`)

Lista: `list_other_processes`

| Campo | Etiqueta | Tipo | Predeterminado | Unidad | Elecciones |
| --- | --- | --- | --- | --- | --- |
| `epsilon` | Wake ε | number | `1e-9` |  |  |

## Leyes de material

Ninguno.
<!-- END GENERATED: problemtype-potentialFlow -->
