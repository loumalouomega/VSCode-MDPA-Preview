# Multi-Stage Analyses

A multi-stage case runs an ordered list of stages on **one shared model**: a later stage continues from the state the previous one left. It uses Kratos' own `SequentialOrchestrator`, so there are no restart files to chain by hand.

Stages are available for the **structural**, **fluid** and **convection-diffusion** problemtypes (and their Python ports). Turn on **multi-stage analysis** in the **Stages** card of the Problemtype sidebar; a case needs at least two stages.

## What a stage can change

| Setting | Blank means |
|---|---|
| **name** | `stage_<n>` |
| **solver** — structural: static / dynamic; convection-diffusion: transient / stationary; fluid: monolithic / fractional step / Stokes | the case's |
| **linearity** (fluid: time scheme) | the case's |
| **start / end time** | the case's |
| **conditions active in this stage** (condition ids) | every assignment is active |

The mesh, the materials and the SubModelPart assignments are shared by all stages. The Parts condition is always active. Headless workflows can also give a stage its own output cadence (`output: { controlType, interval }`).

Time is not reset for you: a stage that should continue the clock needs its start time set to the previous stage's end time.

## In the case file

```json
"stages": [
  { "label": "settle", "endTime": 0.3 },
  { "label": "run", "startTime": 0.3, "endTime": 0.6, "solverType": "fractional_step" }
],
"stageCheckpoints": false
```

`solverType` and `analysisType` take the values of the table above; for the fluid, `solverType` is the solver strategy and `analysisType` the time scheme.

## What Generate writes

- `ProjectParameters.json` becomes an orchestrator project file: `orchestrator` (the execution list) and `stages`. The first stage imports the mdpa; every stage reads the shared model part.
- `kkss_multistage_stages.py` wraps the real analysis stage once per stage, adding the convergence records (each with its `stage` name) and the graceful stop.
- `MainKratos.py` runs the orchestrator. Before the first stage it builds every stage once on the empty model, because Kratos cannot add nodal variables after the mesh is read.

## Results

Each stage writes its own `vtk_output_<name>/` folder, since step numbering restarts in every stage. **Open results**, **Pack results** and result conversion use the **last** stage's folder. The Kratos Runs view lists one row per stage (`Stage <name> — N files`); clicking a stage row opens that stage's latest results. The Kratos Runs convergence row starts with the stage name. `case_compare` reports each side's ordered stage list and whether they match.

**Stop** finalizes the running stage and does not start the following ones.

**checkpoint between stages** makes the orchestrator save the project after each stage under `checkpoints/`.

## Refused combinations

Generate writes nothing and says why for: eigenvalue and harmonic analyses, the Restart options, contact pairs, the MPI variant, a single stage, an unknown condition id, a solver value the problemtype does not have, an empty condition list, and an end time that is not after the start time.

## What has been run

Fluid cases were run against a local Kratos build: two monolithic stages, monolithic ↔ fractional step, monolithic → Stokes, a stage with its inlet inactive, checkpoints and the graceful stop. Structural and convection-diffusion stages are verified through `scripts/verify-thermal/run.mjs`: a linear then non-linear structural sequence writes both folders with stage-labelled convergence records and matching tip displacement, a transient heat-up split across two convection-diffusion stages matches a single-stage reference frame for frame, and an assigned SubModelPart removed from the mesh is refused by the ordinary preflight assignment check.
