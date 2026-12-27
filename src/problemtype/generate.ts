import { portalDriver } from "./sections/portalDriver";
import { materialJson, parametersJson } from "./materialJson";
/**
 * The case generator: assembles the GiD-shaped ProjectParameters.json,
 * the materials file and MainKratos.py from a ProblemtypeRuntime, the parsed
 * MdpaModel (for the SubModelPart list / domain size) and the user's CaseState.
 *
 * Pure module: no vscode / DOM / vtk.js imports so it stays Node-testable.
 */

import { FACE_FLUX_MODULE, faceFluxProcessPy, isolateFaceFlux } from "./faceFlux";
import { PLANE_STRESS_SHELLS } from "./builtins/structural";
import { beamLaw } from "./sections/assignment";
import { writeSection } from "./beamSection";
import { applyLoadSteps, singleStepForLaminate } from "./loadSteps";
import { enabledState, switchedOffNote } from "./enabled";
import { applyRestart, restartRefusals } from "./restart";
import { applyParallel, MPI_APPLICATIONS, parallelRefusals } from "./parallel";
import { applyContact, contactRefusals } from "./contact";
import {
  MULTISTAGE_WRAPPER_MODULE,
  SEQUENTIAL_ORCHESTRATOR,
  multistageRefusals,
  stageLabel,
  stageOutputFolder, stageModule,
  stageState,
  supportsStages,
  synthesizedModalStages,
} from "./multistage";
import { multistageMainKratosPy, multistageWrapperPy, stageClassOf, CONVERGENCE_ADAPTERS } from "./mainKratosTemplate";
import { MdpaModel, SubModelPart } from "../parser/types";
import {
  Assignment,
  CaseState,
  DomainContext,
  DomainSpec,
  GenContext,
  GeneratedCase,
  JsonObject,
  JsonValue,
  ProblemtypeDeclaration,
  ProblemtypeRuntime,
} from "./types";
import { asNum, dottedModelPart, fieldDefault, flattenValues } from "./api";
import { validateMaterialAssignment } from "./materialCatalog";
import { parseTableText as parseTableData } from "./materialTables";
import { validateFluidTimeStepping } from "./timeStepEstimate";
import { adviseElementSize } from "./sizeAdvice";
import { DEM_CLUSTER_CUSTOM, DEM_CLUSTER_LAW, demClusterBaseName } from "./builtins/demClusters";
import { STRUCTURAL_SHELL_FORMULATIONS } from "./builtins/structural";
import { stepTableProblems } from "./stepTable";
import { collectionProblems, resolveCollections } from "./collections";
import { applicationCheckPy, declaredPythonModules, requiredApplications } from "./applications";
import { isFieldVisible } from "./layout";
import { interfacePairProblems, contactPairProblems } from "./interfaceCheck";
import { resolveStateExpressions } from "./caseExpressions";
import { caseEndTime, resolveStateTables } from "./caseTables";
import { collectFieldSources, isFieldSourcedAssignment } from "./fieldSource";
import { computePartMeasures } from "../parser/partMeasuresHost";
import { parsePlyRows, plyZCoordinates } from "../parser/laminate";
import { applyRemoteLoad, faceQuadrature, isRemoteLoad } from "./remoteLoad";
import { applyCylinderLoad, cylinderLoadKind } from "./cylinderLoad";
import { applyTotalLoad, isTotalLoad, LoadMeasure } from "./totalLoad";
import { periodicPairProblems } from "./periodicCheck";
import { DEFAULT_PRIMARY_DOCUMENT, DEFAULT_DRIVER_SCRIPT } from "./documentNames";
import type { MonitorDefinition } from "./monitors";
import { buildLiveMonitorConfig, LIVE_MONITORS_CONFIG, LIVE_MONITORS_MODULE } from "./liveMonitors";
import { LIVE_MONITOR_PY } from "./liveMonitorPy";
import { applyAdditionalSettings } from "./additionalSettings";
import {
  CONSTRAINT_REPAIR_MODULE,
  constraintRepairBlocks,
  constraintRepairProcessEntry,
  constraintRepairProcessPy,
} from "./constraintsDriver";

/** Flattens the SubModelPart tree into slash-separated paths (depth-first). */
export function subModelPartPaths(parts: SubModelPart[]): string[] {
  const out: string[] = [];
  const walk = (p: SubModelPart): void => {
    out.push(p.path);
    p.children.forEach(walk);
  };
  parts.forEach(walk);
  return out;
}

/** Picks the case's domain size: the mesh's, clamped to what the problemtype supports. */
export function resolveDomainSize(
  runtime: ProblemtypeRuntime,
  model: MdpaModel,
  warnings: string[],
  formulation?: JsonValue
): 2 | 3 {
  // A flat z = 0 sheet is two-dimensional by coordinates, but a shell
  // formulation still lives in three dimensions: its elements carry u, v, w
  // and rotations about all axes. Structural-derived problemtypes
  // (optimization, romStructural, their Python ports) inherit the same
  // elementBase field and shell formulations, so this is not limited to the
  // structural built-in's id.
  const shell = typeof formulation === "string" && STRUCTURAL_SHELL_FORMULATIONS.has(formulation);
  const meshSize: 2 | 3 = model.is3D || shell ? 3 : 2;
  if (runtime.decl.domainSizes.includes(meshSize)) return meshSize;
  const fallback = runtime.decl.domainSizes[0];
  warnings.push(
    `Problemtype "${runtime.decl.id}" does not support domain size ${meshSize}; using ${fallback}.`
  );
  return fallback;
}

/** The domain that owns a condition, when the problemtype declares domains. */
export function domainOfCondition(decl: ProblemtypeDeclaration, conditionId: string): DomainSpec | undefined {
  return decl.domains?.find((d) => d.conditionIds.includes(conditionId));
}

/** The domain a material law belongs to (declared on the law, else the first domain with materials). */
export function domainOfLaw(decl: ProblemtypeDeclaration, lawId: string): DomainSpec | undefined {
  const law = decl.materialLaws.find((l) => l.id === lawId);
  return decl.domains?.find((d) => d.id === law?.domain);
}

/** Ids of every Parts-style pseudo-condition (one per domain, or the single `partsCondition`). */
export function partsConditionIds(decl: Pick<ProblemtypeDeclaration, "partsCondition" | "domains">): string[] {
  if (decl.domains && decl.domains.length > 0) return decl.domains.map((d) => d.partsCondition);
  return decl.partsCondition !== undefined ? [decl.partsCondition] : [];
}

/**
 * Problems that make a coupled case ungeneratable, named so the user can fix
 * them: a domain with no computing part, a required condition (the FSI
 * interface, say) with no assignment. Shared by Generate (which throws) and
 * `case_validate` (which lists them), so the two cannot disagree. Empty for a
 * problemtype without domains.
 */
export function domainProblems(
  decl: ProblemtypeDeclaration,
  assignments: Pick<Assignment, "conditionId" | "smpPath">[]
): string[] {
  const out: string[] = [];
  for (const d of decl.domains ?? []) {
    const has = (conditionId: string): boolean => assignments.some((a) => a.conditionId === conditionId);
    if (!has(d.partsCondition)) {
      out.push(`Domain "${d.label}" has no computing part: assign at least one SubModelPart as "${decl.conditions.find((c) => c.id === d.partsCondition)?.label ?? d.partsCondition}".`);
    }
    for (const r of d.required ?? []) {
      if (!has(r.conditionId)) out.push(`Domain "${d.label}": ${r.message}`);
    }
  }
  return out;
}

/** Builds the plain-data hook context from model + state. */
export function buildGenContext(
  runtime: ProblemtypeRuntime,
  model: MdpaModel,
  state: CaseState,
  mdpaStem: string,
  warnings: string[]
): GenContext {
  const decl = runtime.decl;
  const paths = subModelPartPaths(model.subModelParts);
  const known = new Set(paths);
  for (const a of [...state.assignments, ...state.materials]) {
    if (!known.has(a.smpPath)) {
      warnings.push(`SubModelPart "${a.smpPath}" is not in the mesh.`);
    }
  }
  const values = flattenValues(decl, state);
  const domainSize = resolveDomainSize(runtime, model, warnings, values.elementBase);
  const partIds = new Set(partsConditionIds(decl));
  const modelPartOf = (conditionId: string): string => domainOfCondition(decl, conditionId)?.modelPartName ?? decl.modelPartName;
  const dotted = (a: Assignment): string => dottedModelPart(modelPartOf(a.conditionId), a.smpPath);
  const partsModelParts = state.assignments.filter((a) => partIds.has(a.conditionId)).map(dotted);
  const skinModelParts = state.assignments.filter((a) => !partIds.has(a.conditionId)).map(dotted);
  const repair = constraintRepairBlocks(model.constraints);
  const ctx: GenContext = {
    mdpaStem,
    domainSize,
    modelPartName: decl.modelPartName,
    materialsFileName: decl.materialsFileName,
    values,
    assignments: state.assignments,
    materials: state.materials,
    partsModelParts,
    skinModelParts,
    subModelParts: paths,
    output: state.output,
    ...(repair ? { constraintRepair: repair } : {}),
  };
  if (decl.collections && decl.collections.length > 0) {
    ctx.collections = resolveCollections(decl, state, decl.modelPartName);
  }
  // Measures are computed only when a load asks for a total force.
  if (state.assignments.some(isTotalLoad)) ctx.partMeasures = computePartMeasures(model).parts;
  const remote = state.assignments.filter((a) => isRemoteLoad(a.conditionId) || cylinderLoadKind(a.conditionId));
  if (remote.length) ctx.remoteFaces = Object.fromEntries(remote.map((a) => [a.smpPath, faceQuadrature(model, a.smpPath)]));
  if (decl.domains && decl.domains.length > 0) {
    const domains: Record<string, DomainContext> = {};
    for (const d of decl.domains) {
      const own = state.assignments.filter((a) => d.conditionIds.includes(a.conditionId));
      domains[d.id] = {
        // A shared-mesh problemtype (roadmap item 68) reads the one case mesh
        // in every domain; the per-domain stems name files only when sliced.
        mdpaStem: decl.sharedMesh ? mdpaStem : `${mdpaStem}_${d.mdpaSuffix}`,
        domainSize,
        modelPartName: d.modelPartName,
        materialsFileName: d.materialsFileName ?? decl.materialsFileName,
        values,
        assignments: own,
        materials: state.materials.filter((m) => domainOfLaw(decl, m.lawId)?.id === d.id),
        partsModelParts: own.filter((a) => a.conditionId === d.partsCondition).map((a) => dottedModelPart(d.modelPartName, a.smpPath)),
        skinModelParts: own.filter((a) => a.conditionId !== d.partsCondition).map((a) => dottedModelPart(d.modelPartName, a.smpPath)),
        subModelParts: paths,
        ...(ctx.partMeasures ? { partMeasures: ctx.partMeasures } : {}),
        ...(ctx.remoteFaces ? { remoteFaces: ctx.remoteFaces } : {}),
      };
    }
    ctx.domains = domains;
  }
  return ctx;
}

/** The GiD-style vtk_output_process entry (output_path is always "vtk_output"). */
export function vtkOutputProcess(ctx: GenContext, state: CaseState, gauss: string[]): JsonObject {
  // The pinned Kratos composite shell law segfaults when the VTK output
  // extrapolates VON_MISES_STRESS through its generalized CalculateValue; keep
  // the nodal solution fields and omit that default for laminate cases.
  const laminate = ctx.materials.some((m) => m.lawId === "laminate");
  const extrapolated = laminate || String(ctx.values.elementBase).includes("Timoshenko") ? gauss.filter((v) => v !== "VON_MISES_STRESS") : gauss;
  return {
    python_module: "vtk_output_process",
    kratos_module: "KratosMultiphysics",
    process_name: "VtkOutputProcess",
    help: "This process writes postprocessing files for Paraview",
    Parameters: {
      model_part_name: ctx.modelPartName,
      output_control_type: state.output.controlType,
      output_interval: state.output.interval,
      file_format: state.output.format,
      output_precision: 7,
      output_sub_model_parts: false,
      output_path: "vtk_output",
      save_output_files_in_folder: true,
      nodal_solution_step_data_variables: [...state.output.nodalVariables],
      nodal_data_value_variables: [],
      element_data_value_variables: [],
      condition_data_value_variables: [],
      gauss_point_variables_extrapolated_to_nodes: [...extrapolated],
      ...(state.output.gaussInElements?.length
        ? {
            gauss_point_variables_in_elements: state.output.gaussInElements.filter(
              (v) => !(laminate && v === "VON_MISES_STRESS")
            ),
          }
        : {}),
    },
  };
}

/**
 * Builds the materials-file document from the case's material assignments.
 *
 * Refuses rather than degrades. A material whose law the problemtype does not
 * declare, or whose density is zero or negative, used to be written out (or
 * silently dropped) and left for Kratos to fail on with a missing property. The
 * checks are the ones the sidebar row and `case_validate` already show, so
 * Generate can never disagree with them. Warnings still collect, and a
 * problemtype with no material laws legitimately produces an empty file.
 */

export { parseTableData };
export function buildMaterials(
  ctx: GenContext | DomainContext,
  state: Pick<CaseState, "materials">,
  runtime: ProblemtypeRuntime,
  warnings: string[],
  fileLabel?: string
): JsonObject {
  const properties: JsonValue[] = [];
  const problems: string[] = [];
  state.materials.forEach((m, i) => {
    const law = runtime.decl.materialLaws.find((l) => l.id === m.lawId);
    if (!law) {
      problems.push(
        `"${m.smpPath}": material law "${m.lawId}" is not declared by problemtype "${runtime.decl.id}".`
      );
      return;
    }
    // A law's `when` rules say which setup it was written for (a formulation's
    // constitutive-law set). An assignment left on a law the setup excludes
    // must be fixed, not written out under another meaning.
    if (law.when !== undefined && !isFieldVisible({ visibleWhen: law.when }, ctx.values)) {
      problems.push(
        `"${m.smpPath}": material law "${law.name || law.id}" is not available for the current setup — its "when" rules do not hold for the case values.`
      );
      return;
    }
    // A law restricted to one mesh dimension (`plane-strain` laws, the 2D beam
    // law) means nothing on a mesh of the other size.
    // A plane stress law is also what a thin shell takes, in a 3D case.
    const onShell = law.id.endsWith("plane_stress") && PLANE_STRESS_SHELLS.includes(String(ctx.values.elementBase ?? ""));
    if (law.domainSize !== undefined && law.domainSize !== ctx.domainSize && !onShell) {
      problems.push(
        `"${m.smpPath}": material law "${law.name || law.id}" is written for a ${law.domainSize}D mesh, but this case is ${ctx.domainSize}D.`
      );
      return;
    }
    const label = `${m.smpPath} (${law.name || law.id})`;
    for (const issue of validateMaterialAssignment(law, m.values, m.preset)) {
      const message = `${label}: ${issue.message}`;
      if (issue.severity === "error") problems.push(message);
      else warnings.push(message);
    }
    const tableFields = new Set((law.tables ?? []).map((t) => t.dataField));
    if (law.laminate) tableFields.add(law.laminate.pliesField);
    const variables: JsonObject = {};
    for (const v of law.variables) {
      if (tableFields.has(v.id)) continue;
      variables[v.id] = m.values[v.id] !== undefined ? m.values[v.id] : fieldDefault(v);
    }
    let lawName = law.name;
    try {
      writeSection(variables, m.values);
      if (law.name === "BeamConstitutiveLaw" && (law.id === "beam_2d" || law.id === "beam_3d")) {
        lawName = beamLaw(String(ctx.values.elementBase), ctx.domainSize, variables, m.values, ctx.values.solverType !== "static");
        if (ctx.values.portal && m.smpPath === "Braces") {
          lawName = "TrussConstitutiveLaw";
          for (const key of Object.keys(variables)) {
            if (!["DENSITY", "YOUNG_MODULUS", "POISSON_RATIO", "CROSS_AREA"].includes(key)) delete variables[key];
          }
        }
      }
    } catch (err) {
      problems.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
    runtime.materialProperties?.(ctx, m, variables);
    const tables: JsonObject = {};
    for (const t of law.tables ?? []) {
      try {
        tables[t.id] = { input_variable: t.inputVariable, output_variable: t.outputVariable, data: parseTableData(m.values[t.dataField]) };
      } catch (err) {
        problems.push(`${label}: table "${t.id}" is not "input,output; …" pairs of numbers (${err instanceof Error ? err.message : String(err)}).`);
      }
    }
    if (problems.length > 0 && !(tables[tables ? Object.keys(tables)[0] ?? "" : ""] === undefined && (law.tables ?? []).length === 0)) {
      // A failed table already recorded its problem above; the material is
      // still written so one bad table does not hide the other findings.
    }
    const material: JsonObject = { Variables: variables, Tables: tables };
    if (law.name.length > 0) {
      material.constitutive_law = { name: lawName, ...(law.parameters ?? {}) };
    }
    // Laminate (roadmap item 96): layer vectors + one sub-property per ply.
    let laminateSubProperties: JsonValue[] | undefined;
    if (law.laminate) {
      const raw = m.values[law.laminate.pliesField];
      try {
        const plies = parsePlyRows(typeof raw === "string" ? raw : "");
        const { z, total } = plyZCoordinates(plies);
        variables.THICKNESS = total;
        const cl = (material.constitutive_law ?? {}) as JsonObject;
        cl.z_layer_coordinate_vector = z;
        cl.Euler_angle_layer_vector = plies.map((p) => p.angleDeg);
        cl.thickness_layer_vector = plies.map((p) => p.thickness);
        material.constitutive_law = cl;
        const density = typeof variables.DENSITY === "number" && variables.DENSITY > 0 ? variables.DENSITY : 7850;
        // CSDSG3ThickShellElement reads POISSON_RATIO off the top-level
        // property for its shear reduction factor; the plies carry their own.
        if (typeof variables.POISSON_RATIO !== "number") variables.POISSON_RATIO = plies[0].nu12;
        laminateSubProperties = plies.map((p, k) => ({
          properties_id: (i + 1) * 100 + (k + 1),
          Material: {
            constitutive_law: { name: "GenericAnisotropicPlaneStress2DLaw" },
            Variables: {
              ORTHOTROPIC_ELASTIC_CONSTANTS: [p.E1, p.E2, p.E3, p.nu12, p.nu23, p.nu13],
              SHEAR_MODULUS_XY: p.G12,
              SHEAR_MODULUS_YZ: p.G23,
              SHEAR_MODULUS_XZ: p.G13,
              EULER_ANGLES: [0, 0, 0],
              ISOTROPIC_ANISOTROPIC_YIELD_RATIO: [1, 1, 1, 1, 1, 1],
            },
            Tables: {},
          },
          // GenericAnisotropicPlaneStress2DLaw delegates to the isotropic law
          // in its first sub-property (the mapper cancels its elastic constants,
          // so they only need to be a valid plane-stress material).
          sub_properties: [
            {
              properties_id: (i + 1) * 10000 + (k + 1) * 100 + 1,
              Material: {
                constitutive_law: { name: "LinearElasticPlaneStress2DLaw" },
                Variables: {
                  DENSITY: density,
                  YOUNG_MODULUS: p.E1,
                  POISSON_RATIO: p.nu12,
                },
                Tables: {},
              },
            },
          ],
        }));
      } catch (err) {
        problems.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    properties.push({
      model_part_name: dottedModelPart(ctx.modelPartName, m.smpPath),
      properties_id: i + 1,
      Material: material,
      ...(laminateSubProperties ? { sub_properties: laminateSubProperties } : {}),
    });
  });
  if (problems.length > 0) {
    throw new Error(
      `The case has material problems, so no materials file was written:\n- ${problems.join("\n- ")}`
    );
  }
  // Kratos' ReadMaterialsUtility assigns properties per SubModelPart, so the
  // ids here do not need to match any property ids already in the mdpa.
  // Problemtypes without material laws (e.g. potential flow) legitimately
  // produce an empty file — no warning then.
  if (properties.length === 0 && runtime.decl.materialLaws.length > 0) {
    warnings.push(`No materials assigned — the materials file${fileLabel ? ` ${fileLabel}` : ""} will be empty.`);
  }
  return { properties };
}

/** The primary document and driver names a problemtype gets when its declaration names none. */
export { DEFAULT_PRIMARY_DOCUMENT, DEFAULT_DRIVER_SCRIPT } from "./documentNames";

/**
 * The process entries of one solver document, grouped by the list each condition
 * names. The Parts pseudo-condition and any condition that only marks a
 * SubModelPart for the hooks emit none. Shared by generateCase and by a composed
 * problemtype that writes its own participant documents.
 */
export async function buildProcesses(
  runtime: ProblemtypeRuntime,
  ctx: GenContext,
  state: CaseState,
  warnings: string[],
  loadMeasures?: LoadMeasure[]
): Promise<Record<string, JsonValue[]>> {
  const decl = runtime.decl;
  // The three GiD-standard lists are always present; conditions may target
  // additional custom lists (e.g. ShallowWater's boundary_conditions_process_list).
  const processes: Record<string, JsonValue[]> = {
    constraints_process_list: [],
    loads_process_list: [],
    list_other_processes: [],
  };
  for (const c of decl.conditions) {
    if (!(c.list in processes)) processes[c.list] = [];
  }
  const partIds = new Set(partsConditionIds(decl));
  for (const a of state.assignments) {
    const cond = decl.conditions.find((c) => c.id === a.conditionId);
    if (!cond) {
      warnings.push(`Unknown condition "${a.conditionId}" on "${a.smpPath}" — skipped.`);
      continue;
    }
    // The Parts pseudo-condition names the domain; it emits no process entry,
    // and neither does a condition that only marks a SubModelPart for the hooks.
    if (partIds.has(cond.id) || cond.noProcess) continue;
    // An initial condition sampled from a field lives in the case mesh's
    // NodalData (roadmap item 58), not in a process: the values vary per node,
    // which no Assign process can express. The marker is validated when the
    // sources are resolved; here it only suppresses the constant process.
    if (isFieldSourcedAssignment(cond, a.values)) continue;
    // A coupled problemtype builds each condition against ITS domain's model part.
    const owner = domainOfCondition(decl, cond.id);
    let process = await runtime.buildProcess(cond, a, owner && ctx.domains ? { ...ctx.domains[owner.id], domains: ctx.domains } : ctx);
    if (isRemoteLoad(cond.id)) process = applyRemoteLoad(process, a, ctx.remoteFaces?.[a.smpPath]);
    const cylinder = cylinderLoadKind(cond.id);
    if (cylinder) process = applyCylinderLoad(cylinder, process, a, ctx.remoteFaces?.[a.smpPath], warnings);
    if (isTotalLoad(a)) {
      const applied = applyTotalLoad(process, a, ctx.partMeasures);
      process = applied.process;
      loadMeasures?.push(applied.record);
    }
    processes[cond.list].push(process);
  }
  return processes;
}

/**
 * One solver document: problem data, solver settings, the processes from
 * buildProcesses, vtk output, then the problemtype's postProcess. generateCase
 * uses it for the primary document; a composed problemtype uses it for each
 * participant's own document.
 */
export async function buildSolverDocument(
  runtime: ProblemtypeRuntime,
  ctx: GenContext,
  state: CaseState,
  processes: Record<string, JsonValue[]>
): Promise<JsonObject> {
  const decl = runtime.decl;
  const values = ctx.values;
  const structural = decl.id.replace(/_py$/, "") === "structural";
  const docProcesses: Record<string, JsonValue[]> =
    structural && ctx.constraintRepair
      ? {
          ...processes,
          list_other_processes: [
            ...(processes.list_other_processes ?? []),
            constraintRepairProcessEntry(ctx.modelPartName, ctx.constraintRepair),
          ],
        }
      : processes;
  const document: JsonObject = {
    analysis_stage: decl.analysisStage,
    problem_data: {
      problem_name: ctx.mdpaStem,
      parallel_type: "OpenMP",
      echo_level: asNum(values.echoLevel, 1),
      start_time: asNum(values.startTime, 0),
      end_time: asNum(values.endTime, 1),
    },
    solver_settings: await runtime.solverSettings(values, ctx),
    processes: docProcesses,
    output_processes: state.outputProcesses ?? {
      gid_output: [],
      vtk_output: [vtkOutputProcess(ctx, state, decl.output.gaussDefaults ?? [])],
    },
  };
  return runtime.postProcess(document, ctx);
}

/** Generates the whole case: the primary document, the materials and the driver script. */
/**
 * True when the problemtype offers pressure-fixing outlet conditions
 * (`apply_outlet_process`) and the case assigns none of them.
 */
function leavesPressureOpen(decl: ProblemtypeRuntime["decl"], assignments: Assignment[]): boolean {
  if (decl.analysisStage.includes("FreeSurfaceApplication")) return false;
  const outlets = new Set(
    decl.conditions
      .filter((c) => (c.processTemplate as { python_module?: string }).python_module === "apply_outlet_process")
      .map((c) => c.id)
  );
  return outlets.size > 0 && !assignments.some((a) => outlets.has(a.conditionId));
}

export async function generateCase(
  runtime: ProblemtypeRuntime,
  model: MdpaModel,
  state: CaseState,
  mdpaStem: string,
  options: { monitors?: readonly MonitorDefinition[] } = {}
): Promise<GeneratedCase> {
  const warnings: string[] = [];
  const decl = runtime.decl;
  const off = switchedOffNote(state);
  if (off) warnings.push(off);
  state = enabledState(state);
  // Unit-suffixed values and case parameters become plain numbers here, before any
  // document is built; a mismatch is a warning, a bad expression a refusal.
  const resolvedState = resolveStateExpressions(decl, state);
  warnings.push(...resolvedState.warnings);
  // Time tables become Kratos `{name: "csv_table", …}` value objects beside a
  // generated CSV file (roadmap item 56); refusals name the row.
  const tablesState = resolveStateTables(decl, resolvedState.state, mdpaStem, caseEndTime(decl, resolvedState.state.values));
  warnings.push(...tablesState.warnings);
  state = tablesState.state;
  // Field-source markers are validated here (a marker off an initial condition,
  // a malformed spec or a coupled case refuses); the per-node sampling itself
  // runs in the caller, which owns fs and the case mesh file (fieldSourceResolve).
  collectFieldSources(decl, state);
  const ctx = buildGenContext(runtime, model, state, mdpaStem, warnings);
  if (decl.id === "structural" && state.values.problem?.portal) ctx.values.portal = state.values.problem.portal;
  const values = ctx.values;
  const loadMeasures: LoadMeasure[] = [];
  // Option-level contact refusals gate the pair checks: a wrong problemtype,
  // analysis or parallelism is the user's first problem to fix, not the pair's
  // parts (the same reason restartRefusals run before applyRestart).
  const contactIssues = contactRefusals(decl.id, state.contact, { solverType: values.solverType, parallel: state.parallel !== undefined });
  if (contactIssues.length > 0) {
    throw new Error(`The contact options cannot be applied, so no case files were written:\n- ${contactIssues.join("\n- ")}`);
  }
  const stageIssues = multistageRefusals(decl, state);
  if (stageIssues.length > 0) {
    throw new Error(`The stage options cannot be applied, so no case files were written:\n- ${stageIssues.join("\n- ")}`);
  }
  // A single-stage modal harmonic case is composed into eigen + harmonic
  // stages on the shared model part (see synthesizedModalStages): without a
  // preceding eigenvalue run the modal strategy has no modes to superpose.
  const synthesized = synthesizedModalStages(decl, state);
  const effectiveState = synthesized
    ? {
        ...state,
        stages: synthesized.stages,
        values: {
          ...state.values,
          // The modal strategy's weights assume mass-normalized modes
          // (modal mass 1); the eigen stage must emit them that way.
          problem: { ...(state.values["problem"] ?? {}), eigenCount: synthesized.eigenCount, eigenNormalizeEigenvectors: true },
        },
      }
    : state;
  if (synthesized) {
    warnings.push(`Modal harmonic analysis composes an eigen_value pre-stage ("eigen", ${synthesized.eigenCount} mass-normalized eigenvalues) on the shared model part, so the modal strategy receives its eigenmodes.`);
  }
  const isMultistage = (effectiveState.stages?.length ?? 0) >= 2 && supportsStages(decl.id);
  const processes = await buildProcesses(runtime, ctx, state, warnings, loadMeasures);
  // Collection problems come first and gate the hook: a validate hook may then
  // assume every ref resolves and every entry has a known type.
  const collectionIssues = collectionProblems(decl, state, ctx.subModelParts).map((p) => p.message);
  const contactPairs = contactPairProblems(model, state.contact, ctx.domainSize);
  const missing = [
    ...domainProblems(decl, state.assignments),
    ...interfacePairProblems(decl, model, state.assignments, ctx.domainSize),
    ...contactPairs.filter((p) => p.severity === "error").map((p) => p.message),
    ...periodicPairProblems(model, state.assignments),
    ...collectionIssues,
    ...(collectionIssues.length === 0 ? await runtime.validate(ctx) : []),
  ];
  if (missing.length > 0) {
    throw new Error(`The case is incomplete, so no case files were written:\n- ${missing.join("\n- ")}`);
  }
  // Contact pair problems that do not refuse (nodes-only sides, far-apart sides)
  // ride the warnings, so the sidebar and case_validate report them either way.
  warnings.push(...contactPairs.filter((p) => p.severity !== "error").map((p) => p.message));
  if (!decl.domains && decl.partsCondition !== undefined && ctx.partsModelParts.length === 0) {
    warnings.push("No SubModelPart assigned as Parts/body — solver settings may be incomplete.");
  }
  // An incompressible flow with no boundary fixing the pressure is defined only up
  // to a constant: Kratos writes NaN fields and still exits 0.
  // The free-surface solver sets the pressure on the surface itself.
  if (leavesPressureOpen(decl, state.assignments)) {
    warnings.push(
      "No condition fixes the pressure. A closed flow domain has no unique pressure and the solver can return NaN fields: " +
        "assign an outlet (a single node is enough, value 0) to set the reference."
    );
  }
  // Fixed/adaptive time-stepping values are solver settings Kratos reads
  // directly, so a bad combination is refused here rather than left for the
  // solver (same rule as buildMaterials). Any problemtype carrying the fluid
  // time-stepping fields gets the check, not just decl id "fluid".
  if ("timeStepMode" in values) {
    const problems: string[] = [];
    for (const issue of validateFluidTimeStepping(values as Record<string, unknown>)) {
      if (issue.severity === "error") problems.push(issue.message);
      else warnings.push(issue.message);
    }
    if (problems.length > 0) {
      throw new Error(
        `The case has time-stepping problems, so no case files were written:\n- ${problems.join("\n- ")}`
      );
    }
  }
  // A structural time-step table replaces the fixed step (roadmap item 103):
  // a row that does not parse refuses here, naming the row, like the
  // boundary time tables do.
  if ("timeStepTable" in values) {
    const problems = stepTableProblems("Time-step table", values.timeStepTable);
    if (problems.length > 0) {
      throw new Error(
        `The case has time-stepping problems, so no case files were written:\n- ${problems.join("\n- ")}`
      );
    }
  }

  const restartIssues = [...restartRefusals(decl.id, state.restart), ...parallelRefusals(decl.id, state.parallel)];
  if (restartIssues.length > 0) {
    throw new Error(`The restart or parallel options cannot be applied, so no case files were written:\n- ${restartIssues.join("\n- ")}`);
  }
  const parallelApplied = applyParallel(
    applyRestart(await buildSolverDocument(runtime, ctx, state, processes), state, ctx.modelPartName),
    state
  );
  warnings.push(...parallelApplied.warnings);
  const contactApplied = applyContact(parallelApplied.document, state);
  warnings.push(...contactApplied.warnings);
  let projectParameters = isMultistage ? contactApplied.document : applyLoadSteps(contactApplied.document, values, warnings);
  // Multi-stage cases write a project file (the orchestrator's shape) instead
  // of a single solver document (roadmap item 57); the branch runs after the
  // base gates, so the shared state is validated first. The wrapper module the
  // per-stage analysis classes come from joins the extra files below.
  const multistageFiles: { name: string; content: string }[] = [];
  if (isMultistage) {
    projectParameters = await buildMultistagePrimary(runtime, model, effectiveState, ctx, mdpaStem, warnings, loadMeasures, multistageFiles);
  }

  // One materials document per domain (a coupled case) or the single one.
  const extraFiles: { name: string; content: string }[] = [];
  if (!isMultistage && isolateFaceFlux(projectParameters, warnings)) extraFiles.push({ name: `${FACE_FLUX_MODULE}.py`, content: faceFluxProcessPy() });
  let materials: JsonObject;
  let materialsFileName = decl.materialsFileName;
  let materialsText: string;
  if (decl.domains && ctx.domains) {
    const withFiles = decl.domains.filter((d) => d.materialsFileName !== undefined);
    const docs = withFiles.map((d) => {
      const dctx = ctx.domains![d.id];
      const doc = buildMaterials(dctx, { materials: dctx.materials }, runtime, warnings, d.materialsFileName);
      return { name: d.materialsFileName as string, doc };
    });
    materials = docs[0]?.doc ?? { properties: [] };
    materialsFileName = docs[0]?.name ?? decl.materialsFileName;
    materialsText = materialJson(materials, runtime);
    for (const d of docs.slice(1)) extraFiles.push({ name: d.name, content: materialJson(d.doc, runtime) });
  } else {
    // A problemtype whose materials schema is not the per-SubModelPart
    // properties shape (DEM, roadmap item 69) builds its own document.
    materials = (await runtime.materialsDocument?.(ctx, warnings)) ?? buildMaterials(ctx, state, runtime, warnings);
    if (!isMultistage && state.materials.some((m) => runtime.decl.materialLaws.find((l) => l.id === m.lawId)?.laminate)) {
      singleStepForLaminate(projectParameters, values, warnings);
    }
    materialsText = materialJson(materials, runtime);
  }
  extraFiles.push(...(await runtime.extraFiles(ctx, materials)));
  if (decl.id.replace(/_py$/, "") === "structural" && ctx.constraintRepair) {
    extraFiles.push({ name: `${CONSTRAINT_REPAIR_MODULE}.py`, content: constraintRepairProcessPy() });
  }
  // The table CSVs are ordinary case inputs beside the documents (item 56):
  // written, hashed into the preparation record, and regenerated inside an
  // isolated run's own workspace.
  extraFiles.push(...tablesState.tables);
  // The per-stage analysis-stage wrapper of a multi-stage case (item 57).
  extraFiles.push(...multistageFiles);
  // Solver-live monitors (roadmap item 17): the config and the small Python
  // module the driver imports only when the config exists. Monitors created
  // after generation are picked up on the next Generate/Run.
  const liveMonitors = options.monitors && options.monitors.length > 0 ? buildLiveMonitorConfig(options.monitors) : undefined;
  if (liveMonitors?.config) {
    extraFiles.push({ name: LIVE_MONITORS_CONFIG, content: JSON.stringify(liveMonitors.config, null, 2) + "\n" });
    extraFiles.push({ name: `${LIVE_MONITORS_MODULE}.py`, content: LIVE_MONITOR_PY });
  }
  // Roadmap item 80: the patch is merged last, after every hook and before the
  // application scan, so an added linear solver or process is checked too.
  const withAdditional = applyAdditionalSettings(decl, state, projectParameters, extraFiles);
  if (withAdditional.problems.length > 0) {
    throw new Error(
      `The additional solver settings cannot be applied, so no case files were written:\n- ${withAdditional.problems.map((p) => p.message).join("\n- ")}`
    );
  }
  const finalParameters = withAdditional.primary as JsonObject;
  if (ctx.values.portal) (finalParameters.solver_settings as JsonObject).move_mesh_flag = false;
  const finalExtraFiles = withAdditional.extraFiles;
  const collectionValues = Object.values(state.collections ?? {}).flatMap((entries) => entries.map((e) => e.values));
  const applications = requiredApplications(
    decl,
    values,
    [
      finalParameters,
      ...finalExtraFiles.filter((f) => f.name.toLowerCase().endsWith(".json")).map((f) => parseJsonOrNull(f.content)),
    ],
    state.materials,
    // Collection entry values, for `when` rules over entry fields (item 77).
    collectionValues
  );
  const pythonModules = declaredPythonModules(decl.pythonDependencies, values, collectionValues);
  if (state.parallel) applications.push(...MPI_APPLICATIONS.filter((a) => !applications.includes(a)));
  applications.sort();
  // The prelude checks the applications before the driver reads or writes anything.
  const mpiPrelude = state.parallel ? "import KratosMultiphysics.mpi  # distributed data communicator (MPI variant)\n" : "";
  const driverScript = isMultistage ? multistageMainKratosPy(decl.primaryDocumentName ?? DEFAULT_PRIMARY_DOCUMENT) : await runtime.mainScript(ctx);
  const mainScript = applicationCheckPy(applications) + mpiPrelude + portalDriver(driverScript, ctx);

  // Physics-based size advice (roadmap item 33): computed from the same
  // inputs case_validate reports; published into the handoff manifest by
  // the caller, never into the case files themselves.
  const recommendedSize = adviseElementSize(decl.id, values, state.materials, model.bounds.min, model.bounds.max);

  // Custom cluster files (roadmap item 69 tails): referenced by path, copied
  // beside the case by the caller before preparation hashing.
  const extraFileRefs: { name: string; sourcePath: string }[] = [];
  const seenRefs = new Set<string>();
  const addRef = (sourcePath: unknown): void => {
    if (typeof sourcePath !== "string" || !sourcePath.trim()) return;
    const name = demClusterBaseName(sourcePath.trim());
    if (!name || seenRefs.has(name)) return;
    seenRefs.add(name);
    extraFileRefs.push({ name, sourcePath: sourcePath.trim() });
  };
  for (const m of state.materials) {
    if (m.lawId === DEM_CLUSTER_LAW && m.values.clusterShape === DEM_CLUSTER_CUSTOM) addRef(m.values.clusterFile);
  }
  for (const a of state.assignments) {
    if (a.conditionId === "inlet" && a.values.clusterShape === DEM_CLUSTER_CUSTOM) addRef(a.values.clusterFile);
  }

  return {
    projectParameters: parametersJson(finalParameters),
    materials: materialsText,
    materialsFileName,
    mainScript,
    extraFiles: finalExtraFiles,
    warnings,
    primaryDocumentName: decl.primaryDocumentName ?? DEFAULT_PRIMARY_DOCUMENT,
    driverScriptName: decl.driverScriptName ?? DEFAULT_DRIVER_SCRIPT,
    applications,
    ...(loadMeasures.length > 0 ? { loadMeasures } : {}),
    ...(withAdditional.report ? { additionalSettings: withAdditional.report } : {}),
    ...(recommendedSize ? { recommendedSize } : {}),
    ...(extraFileRefs.length > 0 ? { extraFileRefs } : {}),
    ...(pythonModules.length > 0 ? { pythonModules } : {}),
  };
}

function parseJsonOrNull(text: string): JsonValue {
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return null;
  }
}

const isDocObject = (v: JsonValue | undefined): v is JsonObject => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Builds the primary document of a multi-stage case: the orchestrator project
 * file (roadmap item 57). Each stage's `stage_settings` is built through the
 * problemtype's own hooks with the stage's value overlay and only its active
 * assignments' processes, so every per-stage validation runs; stage 1 imports
 * the case mdpa through `ImportMDPAModeler` and every stage reads the shared
 * model part (`use_input_model_part`), writes its own `vtk_output_<label>`
 * folder, and names the generated wrapper class as its analysis stage. The
 * wrapper module itself is returned through `files` (an extraFile beside the
 * case, like the table CSVs).
 */
async function buildMultistagePrimary(
  runtime: ProblemtypeRuntime,
  model: MdpaModel,
  state: CaseState,
  ctx: GenContext,
  mdpaStem: string,
  warnings: string[],
  loadMeasures: LoadMeasure[],
  files: { name: string; content: string }[]
): Promise<JsonObject> {
  const decl = runtime.decl;
  const partsIds = partsConditionIds(decl);
  const taken = new Set<string>();
  const labels: string[] = [];
  const stageSettings: Record<string, JsonObject> = {};
  for (const [i, stage] of (state.stages ?? []).entries()) {
    const label = stageLabel(stage, i, taken);
    labels.push(label);
    const stageWarnings: string[] = [];
    const stageCtx = buildGenContext(runtime, model, stageState(state, stage, partsIds), mdpaStem, stageWarnings);
    // Every hook's own validation runs per stage: a stage may switch the
    // analysis type, so its solver settings are validated with its values.
    const stageProblems = await runtime.validate(stageCtx);
    if (stageProblems.length > 0) {
      throw new Error(`Stage "${label}" is incomplete, so no case files were written:\n- ${stageProblems.join("\n- ")}`);
    }
    const stageProcesses = await buildProcesses(runtime, stageCtx, stageState(state, stage, partsIds), stageWarnings, loadMeasures);
    const doc = await buildSolverDocument(runtime, stageCtx, stageState(state, stage, partsIds), stageProcesses);
    warnings.push(...stageWarnings.map((w) => `Stage "${label}": ${w}`));
    // The orchestrator imports this whole string as a module and instantiates
    // the class named by its CamelCased tail; the solver reads the shared model
    // part, and the stage writes its own output folder.
    doc.analysis_stage = stageModule(i);
    if (isDocObject(doc.solver_settings)) {
      doc.solver_settings = { ...doc.solver_settings, model_import_settings: { input_type: "use_input_model_part" } };
    }
    if (isDocObject(doc.output_processes) && Array.isArray(doc.output_processes.vtk_output)) {
      doc.output_processes = {
        ...doc.output_processes,
        vtk_output: (doc.output_processes.vtk_output as JsonObject[]).map((entry) =>
          isDocObject(entry.Parameters) ? { ...entry, Parameters: { ...entry.Parameters, output_path: stageOutputFolder(label) } } : entry
        ),
      };
    }
    stageSettings[label] = doc;
  }
  if (ctx.partsModelParts.length === 0) {
    warnings.push("No SubModelPart assigned as Parts/body — the stages' solver settings may be incomplete.");
  }
  // The project: the orchestrator block, stage 1 importing the mdpa (the later
  // stages continue on the shared Model), and one stage_settings per stage.
  const project: JsonObject = {
    orchestrator: {
      name: SEQUENTIAL_ORCHESTRATOR,
      settings: {
        echo_level: 0,
        execution_list: labels,
        load_from_checkpoint: null,
        stage_checkpoints: state.stageCheckpoints === true,
        stage_checkpoints_folder: "checkpoints",
      },
    },
    stages: Object.fromEntries(
      labels.map((label, i) => {
        const entry: JsonObject = { stage_settings: stageSettings[label] };
        if (i === 0) {
          entry.stage_preprocess = {
            modelers: [
              {
                name: "KratosMultiphysics.modelers.import_mdpa_modeler.ImportMDPAModeler",
                Parameters: { input_filename: mdpaStem, model_part_name: ctx.modelPartName },
              },
            ],
          };
        }
        return [label, entry];
      })
    ),
  };
  // The wrapper module: one class per stage, each carrying the convergence
  // adapter and the cooperative stop of the problemtype's monitored driver.
  const adapter = CONVERGENCE_ADAPTERS[decl.id] ?? "kkss.structural-convergence";
  files.push({
    name: `${MULTISTAGE_WRAPPER_MODULE}.py`,
    content: multistageWrapperPy({
      analysisStage: decl.analysisStage,
      stageClass: stageClassOf(decl.analysisStage.split(".").pop() ?? ""),
      adapter,
      labels,
    }),
  });
  return project;
}
