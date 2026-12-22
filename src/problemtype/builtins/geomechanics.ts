/**
 * Built-in GeoMechanics problemtype (GeoMechanicsApplication, roadmap item 117):
 * coupled U-Pw consolidation and steady seepage of a porous soil, with an
 * optional initial-stress stage (self weight or the K0 procedure) and an
 * optional excavation stage. The documents mirror the application's own staged
 * test cases: one ProjectParameters file per stage, run one after another over
 * one shared model by the generated driver (`run_multiple_stages`' loop).
 *
 * Solver-verified against Kratos 10.4.4 by scripts/verify-geomechanics/run.mjs.
 * The application offers no Modified Cam-Clay law of its own, so none is listed.
 */

import { defineProblemtype, asBool, asNum, asStr, dottedModelPart } from "../api";
import { STOP_REQUESTED_PY } from "../mainKratosTemplate";
import type { Assignment, ConditionSpec, GenContext, JsonObject, JsonValue, MaterialLawSpec } from "../types";

const GEO = "KratosMultiphysics.GeoMechanicsApplication";
const PARTS = "parts";
const DISPLACEMENT = "displacement";
const WATER_PRESSURE = "waterPressure";
const HYDROSTATIC = "hydrostatic";
const PHREATIC = "phreaticLine";
const LINE_LOAD = "lineLoad";
const SURFACE_LOAD = "surfaceLoad";
const EXCAVATION = "excavation";

const SEEPAGE = "SteadyStatePwElement";
const DIFF_ORDER = "SmallStrainUPwDiffOrderElement";

const isSeepage = (v: Record<string, JsonValue>): boolean => asStr(v.formulation, "") === SEEPAGE;
const CONSOLIDATION = { field: "formulation", oneOf: ["UPwSmallStrainFICElement", "UPwSmallStrainElement", DIFF_ORDER] };

const process = (module: string, name: string, parameters: JsonObject): JsonObject => ({
  python_module: module,
  kratos_module: GEO,
  process_name: name,
  Parameters: parameters,
});

const scalarTable = (part: string, variable: string, extra: JsonObject): JsonObject =>
  process("apply_scalar_constraint_table_process", "ApplyScalarConstraintTableProcess", {
    model_part_name: part,
    variable_name: variable,
    is_fixed: true,
    table: 0,
    ...extra,
  });

const vectorTable = (part: string, variable: string, value: number[], active: boolean[], fixed?: boolean[]): JsonObject =>
  process("apply_vector_constraint_table_process", "ApplyVectorConstraintTableProcess", {
    model_part_name: part,
    variable_name: variable,
    active,
    ...(fixed ? { is_fixed: fixed } : {}),
    value,
    table: [0, 0, 0],
  });

const vec = (v: JsonValue | undefined, dflt: number[]): number[] =>
  Array.isArray(v) && v.length === 3 ? v.map((x) => asNum(x, 0)) : dflt;

/** The index of the gravity component: the "vertical" axis of the case. */
const gravityOf = (ctx: GenContext): { vector: number[]; direction: number } => {
  const vector = vec(ctx.values.gravity, ctx.domainSize === 2 ? [0, -9.81, 0] : [0, 0, -9.81]);
  const direction = vector.reduce((best, x, i) => (Math.abs(x) > Math.abs(vector[best]) ? i : best), ctx.domainSize === 2 ? 1 : 2);
  return { vector, direction };
};

/** The process one assignment stands for (undefined for parts and excavation). */
export function geoProcess(a: Assignment, ctx: GenContext): JsonObject | undefined {
  const part = dottedModelPart(ctx.modelPartName, a.smpPath);
  const v = a.values;
  const { direction } = gravityOf(ctx);
  const specific = asNum(v.specificWeight, 9810);
  switch (a.conditionId) {
    case DISPLACEMENT: {
      const fixed = [asBool(v.fixX, true), asBool(v.fixY, true), asBool(v.fixZ, true)];
      return vectorTable(part, "DISPLACEMENT", [0, 0, 0], fixed, fixed);
    }
    case WATER_PRESSURE:
      return scalarTable(part, "WATER_PRESSURE", { value: asNum(v.value, 0) });
    case HYDROSTATIC:
      return scalarTable(part, "WATER_PRESSURE", {
        fluid_pressure_type: "Hydrostatic",
        gravity_direction: direction,
        reference_coordinate: asNum(v.level, 0),
        specific_weight: specific,
        pressure_tension_cut_off: 0,
      });
    case PHREATIC:
      return scalarTable(part, "WATER_PRESSURE", {
        fluid_pressure_type: "Phreatic_Line",
        gravity_direction: direction,
        out_of_plane_direction: direction === 2 ? 1 : 2,
        first_reference_coordinate: vec(v.firstPoint, [0, 0, 0]),
        second_reference_coordinate: vec(v.secondPoint, [1, 0, 0]),
        specific_weight: specific,
        pressure_tension_cut_off: 0,
      });
    case LINE_LOAD:
    case SURFACE_LOAD: {
      const value = vec(v.value, [0, 0, 0]);
      return vectorTable(part, a.conditionId === LINE_LOAD ? "LINE_LOAD" : "SURFACE_LOAD", value, value.map((x) => x !== 0));
    }
    default:
      return undefined;
  }
}

/** The stage documents, in order. A seepage case is one stage. */
export function geoStages(ctx: GenContext): { name: string; document: JsonObject }[] {
  const v = ctx.values;
  const seepage = isSeepage(v);
  const { vector, direction } = gravityOf(ctx);
  const selfWeight = !seepage && asBool(v.selfWeight, true);
  const initial = seepage ? "none" : asStr(v.initialStage, "gravity");
  const excavated = ctx.assignments.filter((a) => a.conditionId === EXCAVATION);
  const endTime = asNum(v.endTime, 1e5);
  const timeStep = asNum(v.timeStep, endTime / 100);

  const names = [
    ...(initial !== "none" ? ["initial"] : []),
    seepage ? "seepage" : "loading",
    ...(!seepage && excavated.length ? ["excavation"] : []),
  ];

  let clock = initial !== "none" ? -1 : 0;
  return names.map((name, index) => {
    const first = index === 0;
    const start = clock;
    const length = name === "initial" ? 1 : name === "excavation" ? asNum(v.excavationTime, endTime) : endTime;
    clock = start + length;
    const step = name === "initial" ? 1 : name === "excavation" ? asNum(v.excavationTime, endTime) / Math.max(1, Math.round(endTime / timeStep)) : timeStep;

    const constraints: JsonValue[] = [];
    const loads: JsonValue[] = [];
    const other: JsonValue[] = [];
    for (const a of ctx.assignments) {
      const p = geoProcess(a, ctx);
      if (!p) continue;
      if (a.conditionId === LINE_LOAD || a.conditionId === SURFACE_LOAD) {
        // Loads belong to the loading stages, not to the initial stress state.
        if (name !== "initial" && !seepage) loads.push(p);
      } else if (seepage && a.conditionId === DISPLACEMENT) {
        continue;
      } else {
        constraints.push(p);
      }
    }
    if (selfWeight || (name === "initial" && !seepage)) {
      for (const part of ctx.partsModelParts) {
        loads.push(vectorTable(part, "VOLUME_ACCELERATION", vector, vector.map((_, i) => i === direction)));
      }
    }
    if (name === "initial" && initial === "k0") {
      for (const part of ctx.partsModelParts) other.push(process("apply_k0_procedure_process", "ApplyK0ProcedureProcess", { model_part_name: part }));
    }
    if (name === "excavation") {
      for (const a of excavated) {
        other.push(process("apply_excavation_process", "ApplyExcavationProcess", {
          model_part_name: dottedModelPart(ctx.modelPartName, a.smpPath),
          deactivate_soil_part: true,
        }));
      }
    }

    const soil = ctx.assignments.filter((a) => a.conditionId === PARTS).map((a) => a.smpPath.split("/").join("."));
    const solver: JsonObject = {
      solver_type: seepage ? "Pw" : "U_Pw",
      model_part_name: ctx.modelPartName,
      domain_size: ctx.domainSize,
      model_import_settings: first ? { input_type: "mdpa", input_filename: ctx.mdpaStem } : { input_type: "use_input_model_part" },
      material_import_settings: { materials_filename: ctx.materialsFileName },
      time_stepping: { time_step: step },
      buffer_size: 2,
      echo_level: asNum(v.echoLevel, 1),
      clear_storage: false,
      compute_reactions: true,
      move_mesh_flag: false,
      reform_dofs_at_each_step: name === "excavation",
      block_builder: true,
      solution_type: seepage ? "Steady_State_Groundwater_Flow" : "Quasi-Static",
      scheme_type: seepage ? "Backward_Euler" : "Newmark",
      newmark_beta: 0.25,
      newmark_gamma: 0.5,
      newmark_theta: asNum(v.theta, 0.5),
      strategy_type: "newton_raphson",
      convergence_criterion: seepage ? "water_pressure_criterion" : "displacement_criterion",
      displacement_relative_tolerance: asNum(v.tolerance, 1e-4),
      displacement_absolute_tolerance: 1e-9,
      water_pressure_relative_tolerance: asNum(v.tolerance, 1e-4),
      water_pressure_absolute_tolerance: 1e-9,
      residual_relative_tolerance: asNum(v.tolerance, 1e-4),
      residual_absolute_tolerance: 1e-9,
      min_iterations: 6,
      max_iterations: asNum(v.maxIterations, 15),
      number_cycles: 10,
      reduction_factor: 0.5,
      increase_factor: asNum(v.increaseFactor, 1),
      desired_iterations: 4,
      linear_solver_settings:
        name === "excavation"
          ? { solver_type: "amgcl", smoother_type: "ilu0", krylov_type: "gmres", coarsening_type: "aggregation", max_iteration: 500, tolerance: 1e-8, verbosity: 0, scaling: false }
          : { solver_type: "LinearSolversApplication.sparse_lu" },
      problem_domain_sub_model_part_list: soil,
      body_domain_sub_model_part_list: soil,
    };
    if (!seepage) {
      solver.reset_totals = !first && initial !== "none" && index === 1;
      solver.rotation_dofs = false;
    }

    const document: JsonObject = {
      problem_data: {
        problem_name: `${ctx.mdpaStem}_${name}`,
        start_time: start,
        end_time: clock,
        echo_level: 1,
        parallel_type: "OpenMP",
        number_of_threads: 1,
      },
      solver_settings: solver,
      output_processes: {
        vtk_output: [
          {
            python_module: "vtk_output_process",
            kratos_module: "KratosMultiphysics",
            process_name: "VtkOutputProcess",
            Parameters: {
              model_part_name: `${ctx.modelPartName}.porous_computational_model_part`,
              output_control_type: "step",
              output_interval: name === "initial" ? 1 : asNum(v.outputInterval, 10),
              file_format: "ascii",
              output_sub_model_parts: false,
              // Kratos clears the folder when a stage's output starts, so the earlier stages get their own;
              // the last one keeps `vtk_output`, which "Open results" reads.
              output_path: index === names.length - 1 ? "vtk_output" : `vtk_output_${name}`,
              custom_name_prefix: "",
              save_output_files_in_folder: true,
              nodal_solution_step_data_variables: (seepage ? ["WATER_PRESSURE"] : ["DISPLACEMENT", "TOTAL_DISPLACEMENT", "WATER_PRESSURE"]),
              gauss_point_variables_extrapolated_to_nodes: seepage ? [] : ["CAUCHY_STRESS_TENSOR"],
            },
          },
        ],
      },
      processes: {
        constraints_process_list: constraints,
        loads_process_list: loads,
        list_other_processes: other,
      },
    };
    return { name, document };
  });
}

const stageFile = (i: number): string => (i === 0 ? "ProjectParameters.json" : `ProjectParameters_stage${i + 1}.json`);

export function geoMainScript(ctx: GenContext): string {
  const files = geoStages(ctx).map((_, i) => `"${stageFile(i)}"`).join(", ");
  return `import os
import sys

import KratosMultiphysics
from ${GEO}.geomechanics_analysis import GeoMechanicsAnalysis

${STOP_REQUESTED_PY}

class Analysis(GeoMechanicsAnalysis):
    def KeepAdvancingSolutionLoop(self):
        return not StopRequested() and super().KeepAdvancingSolutionLoop()


if __name__ == "__main__":
    model = KratosMultiphysics.Model()
    for file_name in [${files}]:
        if StopRequested():
            break
        with open(file_name, "r") as parameter_file:
            parameters = KratosMultiphysics.Parameters(parameter_file.read())
        KratosMultiphysics.Logger.PrintInfo("GeoMechanics", "Running " + file_name)
        Analysis(model, parameters).Run()
    sys.stdout.flush()
`;
}

const soilVars = (threeD: boolean, mohr: boolean): MaterialLawSpec["variables"] => [
  {
    id: "GEO_DRAINAGE_TYPE",
    label: "Drainage",
    type: "enum",
    default: "FULLY_COUPLED",
    options: [
      { value: "FULLY_COUPLED", label: "Fully coupled" },
      { value: "DRAINED", label: "Drained" },
      { value: "UNDRAINED", label: "Undrained" },
    ],
  },
  { id: "YOUNG_MODULUS", label: "Young modulus [Pa]", type: "number", default: 2e7, unit: "Pa" },
  { id: "POISSON_RATIO", label: "Poisson ratio", type: "number", default: 0.3 },
  { id: "DENSITY_SOLID", label: "Solid density [kg/m³]", type: "number", default: 2650, unit: "kg/m³" },
  { id: "DENSITY_WATER", label: "Water density [kg/m³]", type: "number", default: 1000, unit: "kg/m³" },
  { id: "POROSITY", label: "Porosity", type: "number", default: 0.3 },
  { id: "BULK_MODULUS_SOLID", label: "Solid bulk modulus [Pa]", type: "number", default: 1e12, unit: "Pa" },
  { id: "BULK_MODULUS_FLUID", label: "Water bulk modulus [Pa]", type: "number", default: 2e9, unit: "Pa" },
  { id: "PERMEABILITY_XX", label: "Permeability xx [m²]", type: "number", default: 1e-12, unit: "m²" },
  { id: "PERMEABILITY_YY", label: "Permeability yy [m²]", type: "number", default: 1e-12, unit: "m²" },
  ...(threeD ? [{ id: "PERMEABILITY_ZZ", label: "Permeability zz [m²]", type: "number" as const, default: 1e-12, unit: "m²" }] : []),
  { id: "PERMEABILITY_XY", label: "Permeability xy [m²]", type: "number", default: 0, unit: "m²" },
  ...(threeD
    ? [
        { id: "PERMEABILITY_YZ", label: "Permeability yz [m²]", type: "number" as const, default: 0, unit: "m²" },
        { id: "PERMEABILITY_ZX", label: "Permeability zx [m²]", type: "number" as const, default: 0, unit: "m²" },
      ]
    : []),
  { id: "DYNAMIC_VISCOSITY", label: "Water viscosity [Pa·s]", type: "number", default: 1e-3, unit: "Pa·s" },
  { id: "K0_NC", label: "K0 (at rest)", type: "number", default: 0.5, help: "Used by the K0 initial stage." },
  { id: "K0_MAIN_DIRECTION", label: "K0 vertical axis (0 x, 1 y, 2 z)", type: "int", default: threeD ? 2 : 1 },
  ...(mohr
    ? [
        { id: "GEO_COHESION", label: "Cohesion [Pa]", type: "number" as const, default: 2000, unit: "Pa" },
        { id: "GEO_FRICTION_ANGLE", label: "Friction angle [deg]", type: "number" as const, default: 30 },
        { id: "GEO_DILATANCY_ANGLE", label: "Dilatancy angle [deg]", type: "number" as const, default: 0 },
        { id: "GEO_ENABLE_TENSION_CUT_OFF", label: "Tension cut-off", type: "bool" as const, default: true },
        { id: "GEO_TENSILE_STRENGTH", label: "Tensile strength [Pa]", type: "number" as const, default: 0, unit: "Pa" },
      ]
    : []),
];

const marker = (id: string, label: string, target: ConditionSpec["target"], fields: ConditionSpec["fields"], help: string, category: ConditionSpec["category"]): ConditionSpec => ({
  id,
  label,
  list: category === "loads" ? "loads_process_list" : category === "constraints" ? "constraints_process_list" : "list_other_processes",
  target,
  category,
  help,
  fields,
  processTemplate: {},
});

export const geomechanics = defineProblemtype(
  {
    id: "geomechanics",
    name: "GeoMechanics (U-Pw)",
    description: "Soil consolidation, seepage and staged excavation (GeoMechanicsApplication)",
    icon: "ptStructural",
    family: "solid",
    modelPartName: "PorousDomain",
    analysisStage: `${GEO}.geomechanics_analysis`,
    materialsFileName: "MaterialParameters.json",
    partsCondition: PARTS,
    caseMeshOrientBoundary: true,
    domainSizes: [2, 3],
    meshNaming: {
      elements: "$field:formulation",
      conditions: {
        field: "formulation",
        names: {
          UPwSmallStrainFICElement: "UPwFaceLoadCondition{dim}D{nodes}N",
          UPwSmallStrainElement: "UPwFaceLoadCondition{dim}D{nodes}N",
          [DIFF_ORDER]: { 2: { 3: "LineLoadDiffOrderCondition2D3N" }, 3: { 6: "SurfaceLoadDiffOrderCondition3D6N", 8: "SurfaceLoadDiffOrderCondition3D8N" } },
          // The Pw solver has no displacement DOFs; a zero-flux condition is inert there.
          [SEEPAGE]: "PwNormalFluxCondition{dim}D{nodes}N",
        },
      },
    },
    sections: [
      {
        id: "problem",
        label: "Problem data",
        groups: [
          { id: "analysis", label: "Analysis", icon: "ptSolver" },
          { id: "time", label: "Time", icon: "ptTime" },
          { id: "solver", label: "Solver", icon: "ptSolver", collapsed: true },
        ],
        fields: [
          {
            id: "formulation",
            label: "Analysis and element",
            type: "enum",
            default: "UPwSmallStrainFICElement",
            group: "analysis",
            options: [
              { value: "UPwSmallStrainFICElement", label: "Consolidation, linear stabilised (FIC)" },
              { value: "UPwSmallStrainElement", label: "Consolidation, equal order" },
              { value: DIFF_ORDER, label: "Consolidation, quadratic (different order)" },
              { value: SEEPAGE, label: "Steady seepage (water pressure only)" },
            ],
          },
          { id: "initialStage", label: "Initial stress", type: "enum", default: "gravity", group: "analysis", visibleWhen: CONSOLIDATION, options: [
            { value: "k0", label: "K0 procedure (Mohr-Coulomb soil)" },
            { value: "gravity", label: "Self weight" },
            { value: "none", label: "None" },
          ] },
          { id: "selfWeight", label: "Self weight in loading", type: "bool", default: true, group: "analysis", visibleWhen: CONSOLIDATION },
          { id: "gravity", label: "Gravity", type: "vector3", default: [0, -9.81, 0], group: "analysis", unit: "m/s²", help: "Its largest component is the vertical axis; use (0, 0, -9.81) for a 3D mesh with Z up." },
          { id: "endTime", label: "Loading time", type: "number", default: 1e5, min: 0, group: "time", unit: "s" },
          { id: "timeStep", label: "Time step", type: "number", default: 1000, min: 0, group: "time", unit: "s" },
          { id: "excavationTime", label: "Excavation time", type: "number", default: 1e5, min: 0, group: "time", unit: "s", visibleWhen: CONSOLIDATION },
          { id: "outputInterval", label: "Output every N steps", type: "int", default: 10, min: 1, group: "time" },
          { id: "increaseFactor", label: "Step growth factor", type: "number", default: 1, min: 1, group: "solver", help: "Above 1 the solver enlarges the time step when it converges quickly; results are then written on step counts that may not line up with times." },
          { id: "theta", label: "Theta (pressure)", type: "number", default: 0.5, min: 0, max: 1, group: "solver" },
          { id: "tolerance", label: "Tolerance", type: "number", default: 1e-4, min: 0, group: "solver" },
          { id: "maxIterations", label: "Max iterations", type: "int", default: 15, min: 1, group: "solver" },
          { id: "echoLevel", label: "Echo level", type: "int", default: 1, min: 0, max: 3, advanced: true },
        ],
      },
    ],
    materialLaws: [
      { id: "geoElastic2D", name: "GeoLinearElasticPlaneStrain2DLaw", domainSize: 2, variables: soilVars(false, false) },
      { id: "geoElastic3D", name: "GeoIncrementalLinearElastic3DLaw", domainSize: 3, variables: soilVars(true, false) },
      { id: "geoMohr2D", name: "GeoMohrCoulombLawPlaneStrain", domainSize: 2, variables: soilVars(false, true) },
      { id: "geoMohr3D", name: "GeoMohrCoulombLaw3D", domainSize: 3, variables: soilVars(true, true) },
    ],
    conditions: [
      marker(PARTS, "Soil", "volume", [], "The porous soil.", "other"),
      marker(DISPLACEMENT, "Fixed displacement", "nodes", [
        { id: "fixX", label: "Fix X", type: "bool", default: true },
        { id: "fixY", label: "Fix Y", type: "bool", default: true },
        { id: "fixZ", label: "Fix Z", type: "bool", default: true },
      ], "Supports.", "constraints"),
      marker(WATER_PRESSURE, "Water pressure (uniform)", "nodes", [
        { id: "value", label: "Water pressure [Pa]", type: "number", default: 0, unit: "Pa", help: "Kratos pore pressures are negative in compression." },
      ], "A drained boundary is zero water pressure.", "constraints"),
      marker(HYDROSTATIC, "Hydrostatic water pressure", "nodes", [
        { id: "level", label: "Water level (vertical coordinate)", type: "number", default: 0 },
        { id: "specificWeight", label: "Unit weight of water [N/m³]", type: "number", default: 9810, unit: "N/m³" },
      ], "Pressure growing linearly below the water level.", "constraints"),
      marker(PHREATIC, "Phreatic line", "nodes", [
        { id: "firstPoint", label: "First point", type: "vector3", default: [0, 0, 0] },
        { id: "secondPoint", label: "Second point", type: "vector3", default: [1, 0, 0] },
        { id: "specificWeight", label: "Unit weight of water [N/m³]", type: "number", default: 9810, unit: "N/m³" },
      ], "Pressure from the depth below a straight water table.", "constraints"),
      marker(LINE_LOAD, "Line load (2D)", "surface", [{ id: "value", label: "Load [N/m]", type: "vector3", default: [0, -1000, 0] }], "On 2D boundary lines.", "loads"),
      marker(SURFACE_LOAD, "Surface load (3D)", "surface", [{ id: "value", label: "Load [N/m²]", type: "vector3", default: [0, 0, -1000] }], "On 3D boundary faces.", "loads"),
      marker(EXCAVATION, "Excavated soil", "volume", [], "Removed in an extra excavation stage after loading.", "other"),
    ].map((c) => ({ ...c, noProcess: true })),
    output: { nodalDefaults: ["DISPLACEMENT", "WATER_PRESSURE"] },
  },
  {
    solverSettings: (_v, ctx) => geoStages(ctx)[0].document.solver_settings as JsonObject,
    postProcess: (_pp, ctx) => geoStages(ctx)[0].document,
    mainScript: (ctx) => geoMainScript(ctx),
    extraFiles: (ctx) =>
      geoStages(ctx).slice(1).map((s, i) => ({ name: stageFile(i + 1), content: JSON.stringify(s.document, null, 4) + "\n" })),
    validate: (ctx) => {
      const problems: string[] = [];
      const has = (id: string) => ctx.assignments.some((a) => a.conditionId === id);
      const water = has(WATER_PRESSURE) || has(HYDROSTATIC) || has(PHREATIC);
      if (!water) problems.push("No water-pressure boundary condition: assign a drained (uniform zero), hydrostatic or phreatic condition.");
      if (!isSeepage(ctx.values) && !has(DISPLACEMENT)) problems.push("No fixed displacement: the soil is unsupported.");
      if (has(LINE_LOAD) && ctx.domainSize === 3) problems.push("A line load is for 2D meshes; use a surface load in 3D.");
      if (has(SURFACE_LOAD) && ctx.domainSize === 2) problems.push("A surface load is for 3D meshes; use a line load in 2D.");
      // Measured on 10.4.4: the K0 procedure drops the shear stiffness of a linear
      // elastic law, leaving a structurally singular system.
      if (!isSeepage(ctx.values) && asStr(ctx.values.initialStage, "gravity") === "k0" && ctx.materials.some((m) => m.lawId.startsWith("geoElastic"))) {
        problems.push("The K0 procedure needs a Mohr-Coulomb soil; choose Self weight for a linear elastic one.");
      }
      if (!ctx.values.gravity || vec(ctx.values.gravity, [0, 0, 0]).every((x) => x === 0)) problems.push("Gravity is zero; give its direction (it also sets the vertical axis).");
      return problems;
    },
  }
);
