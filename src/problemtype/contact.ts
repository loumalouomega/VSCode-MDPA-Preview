// Structural contact authoring (roadmap item 55). Pure, import-free besides
// types: used by the generator, the sidebar, the case-file parser and tests.
//
// The Kratos key names come from the pinned ContactStructuralMechanicsApplication
// sources and its tests, not from a run: `solver_settings.contact_settings.mortar_type`
// reroutes the structural solver to `contact_structural_mechanics_*_solver`
// (`python_solvers_wrapper_structural.py`), and the contact process lives in
// `processes.contact_process_list` (`alm_contact_process`, `penalty_contact_process`,
// `mesh_tying_process`; see the application README's "Formulations at a glance").
// Only settings the user sets are written — the processes
// `ValidateAndAssignDefaults` the rest — so the generated document stays small
// and stays valid across Kratos versions. MPC contact, self contact, axisymmetric
// mortar types, eigenvalue/harmonic and the MPI variant are refused or out of
// scope (see `contactRefusals`); a solver run has not verified any of it yet.

import type { CaseState, ContactPairState, ContactState, JsonObject, JsonValue } from "./types";

/** Built-ins that author contact pairs. */
export const CONTACT_PROBLEMTYPES: readonly string[] = ["structural"];

/**
 * A shipped Python port of a supported built-in (`structural_py`, the id
 * convention `pyRuntime.ts` maps back to its built-in) behaves identically:
 * `applyContact` runs at `generateCase` level, outside the port's hooks, so the
 * port needs no copy of it.
 */
export function supportsContact(problemtypeId: string): boolean {
  return CONTACT_PROBLEMTYPES.includes(problemtypeId.replace(/_py$/, ""));
}

/** The formulations a pair may take, in the card's order. */
export const CONTACT_FORMULATIONS: readonly ContactPairState["formulation"][] = [
  "tie",
  "frictionless",
  "frictional",
  "penalty",
];

/** Kratos' `contact_settings.mortar_type` for one formulation (and friction choice). */
export function mortarTypeOf(pair: Pick<ContactPairState, "formulation" | "frictionCoefficient">): string {
  switch (pair.formulation) {
    case "tie":
      return "ScalarMeshTying";
    case "frictionless":
      return "ALMContactFrictionless";
    case "frictional":
      return "ALMContactFrictional";
    case "penalty":
      return (pair.frictionCoefficient ?? 0) > 0 ? "PenaltyContactFrictional" : "PenaltyContactFrictionless";
  }
}

/** Kratos' `contact_settings.mortar_type` for one group, its friction class included. */
export function mortarTypeOfGroup(key: ContactGroupKey, pairs: ContactPairState[]): string {
  const frictional = key.formulation === "frictional" || (key.formulation === "penalty" && pairs.some((p) => (p.frictionCoefficient ?? 0) > 0));
  if (key.formulation === "tie") return "ScalarMeshTying";
  if (key.formulation === "frictionless") return "ALMContactFrictionless";
  if (key.formulation === "frictional") return "ALMContactFrictional";
  return frictional ? "PenaltyContactFrictional" : "PenaltyContactFrictionless";
}

/** The Kratos contact process of one formulation, as its test cases spell it. */
function processModuleOf(formulation: ContactPairState["formulation"]): { pythonModule: string; processName: string } {
  switch (formulation) {
    case "tie":
      return { pythonModule: "mesh_tying_process", processName: "MeshTyingProcess" };
    case "frictionless":
    case "frictional":
      return { pythonModule: "alm_contact_process", processName: "ALMContactProcess" };
    case "penalty":
      return { pythonModule: "penalty_contact_process", processName: "PenaltyContactProcess" };
  }
}

/** Analyses whose Kratos strategy has no contact counterpart. */
const CONTACT_LESS_ANALYSES = ["eigen_value", "harmonic_analysis"];

const isObject = (v: JsonValue | undefined): v is JsonObject => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Reasons a case cannot take contact (empty = it can). Solver-type and MPI
 * conflicts name the alternative, like `parallelRefusals`' serial-only rule.
 * There is no pair-count cap: Kratos' processes index the pairs of one entry
 * "0".."9" and upstream's own comment says to add another entry beyond that,
 * which `applyContact` does.
 */
export function contactRefusals(
  problemtypeId: string,
  contact: ContactState | undefined,
  opts: { solverType?: JsonValue; parallel?: boolean } = {}
): string[] {
  if (!contact || contact.pairs.length === 0) return [];
  if (!supportsContact(problemtypeId)) {
    return [`Contact is not available for the "${problemtypeId}" problemtype (supported: ${CONTACT_PROBLEMTYPES.join(", ")}).`];
  }
  const out: string[] = [];
  const solverType = String(opts.solverType ?? "static");
  if (CONTACT_LESS_ANALYSES.includes(solverType)) {
    out.push(`The "${solverType}" analysis has no contact solver; use a Static or Dynamic analysis for a contact case.`);
  }
  if (opts.parallel) {
    out.push(`Contact cases have no distributed (MPI/Trilinos) strategy; turn the MPI variant off to author contact.`);
  }
  contact.pairs.forEach((p, i) => {
    if (!p.slave || !p.master) {
      out.push(`Contact pair ${i + 1}: pick both a slave and a master SubModelPart.`);
    }
  });
  return out;
}

/**
 * The process-level settings one contact process entry carries. Pairs that
 * differ in any of them cannot share an entry (Kratos' process validates one
 * scalar per key), so they group apart.
 */
interface ContactGroupKey {
  formulation: ContactPairState["formulation"];
  searchFactor?: number;
  tieVariable?: string;
  staticCondensation?: boolean;
}

function groupKeyOf(pair: ContactPairState): ContactGroupKey {
  const key: ContactGroupKey = { formulation: pair.formulation };
  if (pair.searchFactor !== undefined) key.searchFactor = pair.searchFactor;
  if (pair.formulation === "tie") {
    if (pair.tieVariable !== undefined) key.tieVariable = pair.tieVariable;
    if (pair.staticCondensation) key.staticCondensation = true;
  }
  return key;
}

/** Kratos' contact processes index the pairs of one entry "0".."9"; beyond that, another entry. */
const PAIRS_PER_ENTRY = 10;

/**
 * Builds the contact process entries of one group: the group's pairs chunked
 * into entries of at most `PAIRS_PER_ENTRY`, each entry indexing its pairs
 * "0".."9", the slave sides under `contact_model_part`/`mesh_tying_model_part`
 * and the master sides under `assume_master_slave` (the shape Kratos' own test
 * cases and its recursive-check comment use). The friction class is the
 * group's: a penalty group with any coefficient above 0 is `Frictional`
 * throughout, the unset coefficients written as 0, the way Kratos' penalty
 * frictional test case writes a 0.01 coefficient.
 */
function processEntry(
  key: ContactGroupKey,
  pairs: ContactPairState[],
  modelPartName: string,
  dotted: (path: string) => string
): JsonObject[] {
  const { pythonModule, processName } = processModuleOf(key.formulation);
  // A frictional ALM group is frictional by definition (its mortar_type says so);
  // a penalty group becomes frictional when any pair carries a coefficient above 0.
  const frictional = key.formulation === "frictional" || (key.formulation === "penalty" && pairs.some((p) => (p.frictionCoefficient ?? 0) > 0));
  const entries: JsonObject[] = [];
  for (let offset = 0; offset < pairs.length; offset += PAIRS_PER_ENTRY) {
    const chunk = pairs.slice(offset, offset + PAIRS_PER_ENTRY);
    const indexed = (select: (p: ContactPairState) => string): JsonObject => {
      const out: JsonObject = {};
      chunk.forEach((p, i) => {
        out[String(i)] = [dotted(select(p))];
      });
      return out;
    };
    const parameters: JsonObject = {
      model_part_name: modelPartName,
      ...(key.formulation === "tie" ? { mesh_tying_model_part: indexed((p) => p.slave) } : { contact_model_part: indexed((p) => p.slave) }),
      assume_master_slave: indexed((p) => p.master),
    };
    if (frictional) {
      const coefficients: JsonObject = {};
      chunk.forEach((p, i) => {
        coefficients[String(i)] = p.frictionCoefficient ?? 0;
      });
      parameters.friction_coefficients = coefficients;
      parameters.contact_type = "Frictional";
    } else if (key.formulation !== "tie") {
      parameters.contact_type = "Frictionless";
    } else {
      // `variable_name` defaults to DISPLACEMENT; write it only when the user names another.
      if (key.tieVariable && key.tieVariable !== "DISPLACEMENT") parameters.variable_name = key.tieVariable;
      if (key.staticCondensation) parameters.consider_static_condensation = true;
    }
    if (key.searchFactor !== undefined) {
      parameters.search_parameters = { search_factor: key.searchFactor };
    }
    entries.push({
      python_module: pythonModule,
      kratos_module: "KratosMultiphysics.ContactStructuralMechanicsApplication",
      help:
        key.formulation === "tie"
          ? "This process ties the slave surface to the master one (mesh tying)"
          : "This process computes the contact between different surfaces",
      process_name: processName,
      Parameters: parameters,
    });
  }
  return entries;
}

/**
 * Applies contact to a built solver document. A state without `contact` (or
 * with no pairs) returns the document untouched, so a case nobody authored
 * contact on is byte-identical. Reads `model_part_name` from the document's
 * own `solver_settings`, so it works on any structural document.
 */
export function applyContact(document: JsonObject, state: CaseState): { document: JsonObject; warnings: string[] } {
  const contact = state.contact;
  if (!contact || contact.pairs.length === 0) return { document, warnings: [] };
  const solver = isObject(document.solver_settings) ? document.solver_settings : {};
  const modelPartName = String(solver.model_part_name ?? "Structure");
  const dotted = (path: string): string => `${modelPartName}.${path.split("/").join(".")}`;
  const warnings: string[] = [];

  // Pairs that share the formulation and every process-level setting group into
  // one list of entries; groups with process-level differences split apart.
  const groups: { key: ContactGroupKey; pairs: ContactPairState[] }[] = [];
  for (const pair of contact.pairs) {
    const key = groupKeyOf(pair);
    const group = groups.find((g) => JSON.stringify(g.key) === JSON.stringify(key));
    if (group) group.pairs.push(pair);
    else groups.push({ key, pairs: [pair] });
  }

  const solverSettings: JsonObject = { ...solver, contact_settings: { mortar_type: mortarTypeOfGroup(groups[0].key, groups[0].pairs) } };
  const processes = isObject(document.processes) ? { ...document.processes } : {};
  processes.contact_process_list = groups.flatMap((g) => processEntry(g.key, g.pairs, modelPartName, dotted));
  if (groups.length > 1) {
    warnings.push(
      `The case mixes contact formulations or settings (${groups.map((g) => g.key.formulation).join(", ")}); ` +
        `Kratos' solver takes its convergence and output settings from the first (${groups[0].key.formulation}).`
    );
  }
  return { document: { ...document, solver_settings: solverSettings, processes }, warnings };
}

/** The nodal contact results Kratos publishes for the mortar formulations. */
export const CONTACT_RESULT_VARIABLES: readonly string[] = [
  "AUGMENTED_NORMAL_CONTACT_PRESSURE",
  "WEIGHTED_GAP",
  "LAGRANGE_MULTIPLIER_CONTACT_PRESSURE",
];

/** The extra friction-only result. */
export const CONTACT_FRICTION_VARIABLE = "WEIGHTED_SLIP";
