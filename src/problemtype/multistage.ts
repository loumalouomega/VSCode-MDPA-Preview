// Multi-stage analyses (roadmap item 57). Pure, import-free besides types: the
// generator, the sidebar, the case-file parser and tests share one rulebook.
//
// The Kratos mechanism (fluid stages run against a local build):
// `kratos/python_scripts/orchestrators/{orchestrator,sequential_orchestrator}.py`
// and `project.py` run an ordered list of stages through ONE shared `Model`
// (`Project`), so a later stage continues from the previous one's state; the
// real-physics example is StructuralMechanicsApplication's load-combination
// stages test, whose shape this module mirrors:
//   - stage 1's `stage_preprocess.modelers` imports the mdpa once
//     (`ImportMDPAModeler`), later stages carry no modelers;
//   - every stage's `solver_settings.model_import_settings` is
//     `{"input_type": "use_input_model_part"}` — the solver reads the model
//     part the orchestrator already holds, never the mdpa again;
//   - `problem_data` (start/end) and `processes` are per stage;
//   - `stage_checkpoints` pickles between stages so an interrupted run can be
//     resumed — a different mechanism from item 29's `.rest` restarts, which
//     is why the two are refused together.
//
// Only the structural, fluid and convection-diffusion built-ins author stages;
// the eigenvalue/harmonic, contact (item 55) and MPI (item 32) flows are
// refused with stages, each by name. Structural and convection-diffusion stages
// have not been run — that acceptance run stays in the roadmap item.

import type { CaseState, JsonValue, StageState } from "./types";

/** Built-ins that author stages. */
export const MULTISTAGE_PROBLEMTYPES: readonly string[] = ["structural", "fluid", "convectionDiffusion"];

export function supportsStages(problemtypeId: string): boolean {
  return MULTISTAGE_PROBLEMTYPES.includes(problemtypeId.replace(/_py$/, ""));
}

/**
 * What a stage may switch. The two keys of `StageState` stand for different
 * `problem`-section fields per problemtype: the fluid has no solver/analysis
 * type, its equivalents are the solver strategy and the time scheme.
 */
export interface StageChoice {
  key: "solverType" | "analysisType";
  /** The `problem`-section field the choice overrides. */
  field: string;
  options: readonly string[];
}

const LINEARITY: StageChoice = { key: "analysisType", field: "analysisType", options: ["linear", "non_linear"] };

const STAGE_CHOICES: Record<string, readonly StageChoice[]> = {
  // Eigenvalue and harmonic stages compose on the shared model part: the
  // modal harmonic strategy reads its eigenmodes from ProcessInfo/node
  // values, which an eigen_value stage fills on the same model part (the
  // shake-table workflow, roadmap item 110).
  structural: [{ key: "solverType", field: "solverType", options: ["static", "dynamic", "eigen_value", "harmonic_analysis"] }, LINEARITY],
  fluid: [
    { key: "solverType", field: "strategy", options: ["monolithic", "fractional_step", "stokes"] },
    { key: "analysisType", field: "timeScheme", options: ["bdf2", "bossak"] },
  ],
  convectionDiffusion: [{ key: "solverType", field: "solverType", options: ["transient", "stationary"] }, LINEARITY],
};

export function stageChoices(problemtypeId: string): readonly StageChoice[] {
  return STAGE_CHOICES[problemtypeId.replace(/_py$/, "")] ?? [];
}

/**
 * The eigen pre-stage a single-stage modal harmonic case is composed of
 * (roadmap item 110 follow-up): Kratos's ModalHarmonicAnalysisStrategy never
 * computes eigenmodes itself — it reads `EIGENVALUE_VECTOR` and the per-node
 * `EIGENVECTOR_MATRIX` from the shared model part, so a modal harmonic run
 * without a preceding eigenvalue run on the same part solves zero modes and
 * returns an all-zero response. Returns the two stages (and the eigen count
 * to run at least) when the case is structural modal harmonic without
 * user-authored stages; undefined otherwise.
 */
export function synthesizedModalStages(
  decl: { id: string; conditions: readonly { id: string; category?: string }[] },
  state: CaseState
): { stages: StageState[]; eigenCount: number } | undefined {
  if (decl.id.replace(/_py$/, "") !== "structural") return undefined;
  if ((state.stages?.length ?? 0) >= 2) return undefined;
  const problem = state.values["problem"] ?? {};
  const solverType = typeof problem["solverType"] === "string" ? problem["solverType"] : "static";
  const harmonicType = typeof problem["harmonicType"] === "string" ? problem["harmonicType"] : "modal";
  if (solverType !== "harmonic_analysis" || harmonicType !== "modal") return undefined;
  const eigenCountRaw = typeof problem["eigenCount"] === "number" ? problem["eigenCount"] : 5;
  // The eigen stage runs with constraints only: loads (base excitation,
  // point loads) are the harmonic stage's business, and several of them
  // refuse under a non-harmonic solver type at per-stage validation.
  const eigenConditions = decl.conditions
    .filter((c) => c.category === "constraints")
    .map((c) => c.id);
  return {
    stages: [
      { label: "eigen", solverType: "eigen_value", ...(eigenConditions.length ? { activeConditions: eigenConditions } : {}) },
      { label: "harmonic", solverType: "harmonic_analysis" },
    ],
    eigenCount: Math.max(20, Math.round(eigenCountRaw)),
  };
}

/** The module path stage `index` (0-based) names as its `analysis_stage`. */
export function stageModule(index: number): string {
  return `${MULTISTAGE_WRAPPER_MODULE}.stage_${index + 1}`;
}

/** The orchestrator registry entry the project file names. */
export const SEQUENTIAL_ORCHESTRATOR = "Orchestrators.KratosMultiphysics.SequentialOrchestrator";

/** The wrapper module the generated driver imports each stage's class from. */
export const MULTISTAGE_WRAPPER_MODULE = "kkss_multistage_stages";

/** The default stage label, slugified; a duplicate or empty label falls back here. */
export function stageLabel(stage: StageState, index: number, taken: Set<string>): string {
  const raw = (stage.label ?? "").trim();
  const slug = raw.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "stage_$1");
  let name = slug.length > 0 ? slug : `stage_${index + 1}`;
  let n = 2;
  while (taken.has(name)) name = `${slug.length > 0 ? slug : `stage_${index + 1}`}_${n++}`;
  taken.add(name);
  return name;
}

const isObject = (v: JsonValue | undefined): boolean => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Reasons a case cannot take stages (empty = it can). Each names the option or
 * the stage, in the generator's "no case files were written" shape. The
 * eigenvalue/harmonic flows have no per-stage wrapper here and the other case
 * options (restart, contact, MPI) combine with nothing the orchestrator has
 * been run against — every refusal names its alternative.
 */
export function multistageRefusals(
  decl: { id: string; conditions: { id: string }[]; partsCondition?: string; domains?: { partsCondition: string }[] },
  state: CaseState
): string[] {
  const stages = state.stages;
  if (!stages || stages.length === 0) return [];
  if (!supportsStages(decl.id)) {
    return [`Stages are not available for the "${decl.id}" problemtype (supported: ${MULTISTAGE_PROBLEMTYPES.join(", ")}).`];
  }
  const out: string[] = [];
  const solverType = String((state.values["problem"] ?? {})["solverType"] ?? "static");
  if (solverType === "eigen_value" || solverType === "harmonic_analysis") {
    out.push(`The "${solverType}" analysis takes no stages; author a single-stage case for it.`);
  }
  if (state.restart) out.push("Stages and the restart options cannot combine yet: the orchestrator checkpoints its stages with its own pickles, not the .rest files item 29 writes. Turn the Restart card off to author stages.");
  if (state.contact && state.contact.pairs.length > 0) out.push("Stages and contact cannot combine yet: the contact solvers have not been run through the orchestrator. Author the contact case without stages.");
  if (state.parallel) out.push("Stages and the MPI variant cannot combine yet: the orchestrator's checkpointing is not distributed. Turn the Parallel card off to author stages.");
  if (stages.length < 2) {
    out.push(`A multi-stage analysis needs at least two stages (this one declares ${stages.length}); a single-stage case is the ordinary form.`);
  }
  const known = new Set(decl.conditions.map((c) => c.id));
  const partsId = decl.partsCondition ?? decl.domains?.[0]?.partsCondition;
  const taken = new Set<string>();
  stages.forEach((stage, i) => {
    const label = stageLabel(stage, i, taken);
    if (stage.endTime !== undefined && stage.endTime <= (stage.startTime ?? 0)) {
      out.push(`Stage "${label}": the end time (${stage.endTime}) must be after the start time (${stage.startTime ?? 0}).`);
    }
    for (const choice of stageChoices(decl.id)) {
      const value = stage[choice.key];
      if (value !== undefined && !choice.options.includes(value)) {
        out.push(`Stage "${label}": ${choice.key} "${value}" is not one of ${choice.options.join(", ")}.`);
      }
    }
    for (const id of stage.activeConditions ?? []) {
      if (!known.has(id)) out.push(`Stage "${label}" activates unknown condition "${id}".`);
    }
    if (stage.activeConditions !== undefined && stage.activeConditions.length === 0) {
      out.push(`Stage "${label}" activates no condition; drop the empty list instead.`);
    }
  });
  return out;
}

/**
 * The condition ids of one stage's active assignments: the parts pseudo-
 * conditions are always active (they mark the computing domain and emit no
 * process); every other condition is active unless the stage's
 * `activeConditions` list excludes it. Returns undefined when every
 * assignment is active, so the generator can skip filtering.
 */
export function stageAssignments(
  state: CaseState,
  stage: StageState,
  partsConditions: readonly string[]
): { filter: (conditionId: string) => boolean } | undefined {
  const active = stage.activeConditions;
  if (active === undefined) return undefined;
  const set = new Set([...active, ...partsConditions]);
  return { filter: (conditionId: string): boolean => set.has(conditionId) };
}

/** The flattened-value overlay one stage applies to the case's problem section. */
export function stageValueOverlay(
  problemtypeId: string,
  stage: StageState,
  caseValues: Record<string, Record<string, JsonValue>>
): Record<string, Record<string, JsonValue>> {
  const out: Record<string, Record<string, JsonValue>> = {};
  for (const [sid, vals] of Object.entries(caseValues)) out[sid] = { ...vals };
  // The solver settings of every supported problemtype live in `problem`.
  const problem = (out["problem"] ??= {});
  for (const choice of stageChoices(problemtypeId)) {
    const value = stage[choice.key];
    if (value !== undefined) problem[choice.field] = value;
  }
  if (stage.startTime !== undefined) problem["startTime"] = stage.startTime;
  if (stage.endTime !== undefined) problem["endTime"] = stage.endTime;
  return out;
}

/** Per-stage output settings, or undefined to inherit the case's. */
export function stageOutput(state: CaseState, stage: StageState): { controlType: "step" | "time"; interval: number } {
  return stage.output ?? { controlType: state.output.controlType, interval: state.output.interval };
}

/**
 * The stage's output folder, relative to the run folder: each stage writes its
 * own `vtk_output_<label>`, because every stage's step counter restarts and
 * one folder would collide file names across stages.
 */
export function stageOutputFolder(label: string): string {
  return `vtk_output_${label}`;
}

/** Applies the stage overlay and assignment filter to a shallow state copy. */
export function stageState(state: CaseState, stage: StageState, partsConditions: readonly string[]): CaseState {
  const filter = stageAssignments(state, stage, partsConditions);
  return {
    ...state,
    values: stageValueOverlay(state.problemtypeId, stage, state.values),
    ...(filter ? { assignments: state.assignments.filter((a) => filter.filter(a.conditionId)) } : {}),
    ...(stage.output ? { output: { ...state.output, controlType: stage.output.controlType, interval: stage.output.interval } } : {}),
  };
}
