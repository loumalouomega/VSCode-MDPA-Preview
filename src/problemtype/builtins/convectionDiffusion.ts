import type { ConditionSpec } from "../types";
import { monitoredMainScript } from "../mainKratosTemplate";
/**
 * Built-in Convection-Diffusion (thermal) problemtype. Output shapes mirror
 * GiDInterface's ConvectionDiffusion app
 * (apps/ConvectionDiffusion/write/writeProjectParameters.tcl): stationary and
 * transient strategies, the non-linear iteration parameters, imposed
 * temperature, initial temperature, heat fluxes and the thermal-face process.
 */

import { defineProblemtype, asBool, asNum, asStr, dottedModelPart, fieldDefault } from "../api";
import { buildMaterials } from "../generate";
import { CONTACT_LAYER_CONDITION, contactLayerPath } from "../emitContactLayer";
import { STILL_AIR_MODULE, STILL_AIR_PROCESS, stillAirProcessPy } from "../stillAirDriver";
import { JsonObject, JsonValue } from "../types";
import {
  INITIAL,
  linearSolverFields,
  linearSolverSettings,
  scalarConstraint,
} from "./common";

const NONLINEAR = { field: "analysisType", equals: "non_linear" };
const RESIDUAL = { field: "convergenceCriterion", oneOf: ["residual_criterion", "and_criterion", "or_criterion"] as JsonValue[] };
const TEMPERATURE = { field: "convergenceCriterion", oneOf: ["displacement_criterion", "and_criterion", "or_criterion"] as JsonValue[] };

/** A nodal value that is never fixed: it is a load, not an unknown. */
function faceHeatFlux(): ConditionSpec {
  const spec = scalarConstraint("FACE_HEAT_FLUX", { id: "faceHeatFlux", label: "Face heat flux", unit: "W/m²", target: "surface", category: "loads", icon: "ptLoad" });
  return {
    ...spec,
    fields: spec.fields.filter((f) => f.id !== "constrained"),
    processTemplate: { ...spec.processTemplate!, Parameters: { ...(spec.processTemplate!.Parameters as JsonObject), constrained: false } },
  };
}

export const convectionDiffusion = defineProblemtype(
  {
    id: "convectionDiffusion",
    name: "Convection-Diffusion (thermal)",
    description: "Transient / stationary heat transfer (ConvectionDiffusionApplication)",
    icon: "ptThermal",
    family: "thermal",
    analysisStage:
      "KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis",
    modelPartName: "ThermalModelPart",
    materialsFileName: "ConvectionDiffusionMaterials.json",
    domainSizes: [2, 3],
    sections: [
      {
        id: "problem",
        label: "Problem data",
        groups: [
          { id: "analysis", label: "Analysis", icon: "ptSolver" },
          { id: "time", label: "Time", icon: "ptTime" },
          { id: "nonlinear", label: "Non-linear iteration", icon: "ptSolver" },
          { id: "linear", label: "Linear solver", icon: "ptSolver", collapsed: true },
        ],
        fields: [
          {
            id: "solverType",
            label: "Analysis",
            type: "enum",
            default: "transient",
            group: "analysis",
            options: [
              { value: "transient", label: "Transient" },
              { value: "stationary", label: "Stationary" },
            ],
          },
          {
            id: "analysisType",
            label: "Linearity",
            type: "enum",
            default: "linear",
            group: "analysis",
            options: [
              { value: "linear", label: "Linear" },
              { value: "non_linear", label: "Non-linear" },
            ],
          },
          { id: "startTime", label: "Start time", type: "number", default: 0, group: "time", unit: "s" },
          { id: "timeStep", label: "Time step", type: "number", default: 0.1, group: "time", min: 0, unit: "s" },
          { id: "endTime", label: "End time", type: "number", default: 1.0, group: "time", unit: "s" },
          {
            id: "convergenceCriterion",
            label: "Convergence criterion",
            type: "enum",
            default: "residual_criterion",
            group: "nonlinear",
            visibleWhen: NONLINEAR,
            options: [
              { value: "residual_criterion", label: "Residual" },
              { value: "displacement_criterion", label: "Temperature" },
              { value: "and_criterion", label: "Residual and temperature" },
              { value: "or_criterion", label: "Residual or temperature" },
            ],
          },
          { id: "residualRelTol", label: "Residual rel. tol.", type: "number", default: 1e-5, min: 0, group: "nonlinear", visibleWhen: [NONLINEAR, RESIDUAL] },
          { id: "residualAbsTol", label: "Residual abs. tol.", type: "number", default: 1e-7, min: 0, group: "nonlinear", visibleWhen: [NONLINEAR, RESIDUAL] },
          { id: "temperatureRelTol", label: "Temperature rel. tol.", type: "number", default: 1e-5, min: 0, group: "nonlinear", visibleWhen: [NONLINEAR, TEMPERATURE] },
          { id: "temperatureAbsTol", label: "Temperature abs. tol.", type: "number", default: 1e-7, min: 0, group: "nonlinear", visibleWhen: [NONLINEAR, TEMPERATURE] },
          { id: "maxIteration", label: "Max iterations", type: "int", default: 10, min: 1, group: "nonlinear", visibleWhen: NONLINEAR },
          { id: "lineSearch", label: "Line search", type: "bool", default: false, group: "nonlinear", visibleWhen: NONLINEAR },
          ...linearSolverFields("linear"),
          { id: "echoLevel", label: "Echo level", type: "int", default: 1, min: 0, max: 3, advanced: true },
          { id: "computeReactions", label: "Compute reactions", type: "bool", default: false, advanced: true },
        ],
      },
    ],
    partsCondition: "parts",
    // The solver's element_replace_settings swap generic names for
    // EulerianConvDiff*/ThermalFace* at import time.
    meshNaming: {
      elements: "Element",
      conditions: { 2: "LineCondition", 3: "SurfaceCondition" },
    },
    conditions: [
      {
        id: "parts",
        label: "Thermal body",
        list: "list_other_processes",
        target: "volume",
        fields: [],
        processTemplate: {},
        help: "Marks a SubModelPart as computing domain; assign a material to it.",
      },
      {
        id: "contactResistance",
        label: "Contact resistance",
        list: "list_other_processes",
        target: "volume",
        fields: [
          { id: "partnerPart", label: "Partner part", type: "smp", help: "The touching part this part contacts (conforming shared faces)." },
          { id: "thickness", label: "Layer thickness [m]", type: "number", default: 0.001, unit: "m", min: 0 },
          { id: "resistance", label: "Contact resistance [K·m²/W]", type: "number", default: 0.0001, unit: "K·m²/W", min: 0 },
        ],
        processTemplate: {},
        noProcess: true,
        help: "Puts a thin layer between this part and the partner with equivalent conductivity k = thickness / resistance (former roadmap item 109); the layer's material row is written for you and its own nodes are tied to both parts by TEMPERATURE equality constraints.",
      },
      scalarConstraint("TEMPERATURE", {
        id: "initialTemperature",
        label: "Initial temperature",
        unit: "K",
        dflt: 293.15,
        category: "initial",
        list: "initial_conditions_process_list",
        icon: "ptInitial",
        interval: INITIAL,
        fixed: false,
      }),
      {
        id: "temperature",
        label: "Fixed temperature",
        list: "constraints_process_list",
        target: "any",
        category: "constraints",
        icon: "ptConstraint",
        // The nodal process: a double, a function of x/y/z/t or a CSV table.
        fields: [{ id: "value", label: "Temperature [K]", type: "number", default: 293.15, temporal: true, table: true }],
        processTemplate: {
          python_module: "assign_scalar_variable_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignScalarVariableProcess",
          Parameters: {
            model_part_name: "$path",
            variable_name: "TEMPERATURE",
            constrained: true,
            value: "$field:value",
            interval: [0.0, "End"],
          },
        },
      },
      {
        id: "heatFlux",
        label: "Heat flux (volume)",
        // GiD writes every thermal condition into constraints_process_list;
        // "loads" is only the sidebar branch it is filed under.
        list: "constraints_process_list",
        target: "volume",
        category: "loads",
        icon: "ptLoad",
        fields: [{ id: "value", label: "Heat flux [W/m³]", type: "number", default: 0, temporal: true, table: true }],
        processTemplate: {
          python_module: "assign_scalar_variable_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignScalarVariableProcess",
          Parameters: {
            model_part_name: "$path",
            variable_name: "HEAT_FLUX",
            constrained: false,
            value: "$field:value",
            interval: [0.0, "End"],
          },
        },
      },
      // Written on the nodes, where ThermalFace reads it (faceFlux.ts).
      faceHeatFlux(),
      {
        id: "thermalFace",
        label: "Thermal face (radiation / convection)",
        list: "constraints_process_list",
        target: "surface",
        category: "loads",
        icon: "ptLoad",
        help: "Exchange with the ambient on a boundary: radiation and/or convection.",
        fields: [
          { id: "ambientTemperature", label: "Ambient temperature [K]", type: "number", default: 273.15 },
          { id: "addRadiation", label: "Add ambient radiation", type: "bool", default: false },
          {
            id: "emissivity",
            label: "Emissivity",
            type: "number",
            default: 0.0,
            min: 0,
            max: 1,
            visibleWhen: { field: "addRadiation", equals: true },
          },
          { id: "addConvection", label: "Add ambient convection", type: "bool", default: false },
          {
            id: "convectionCoefficient",
            label: "Convection coefficient [W/(m²·K)]",
            type: "number",
            default: 0.0,
            min: 0,
            visibleWhen: { field: "addConvection", equals: true },
          },
          { id: "stillAir", label: "Still-air correlations (update coefficient per step)", type: "bool", default: false, visibleWhen: { field: "addConvection", equals: true } },
          {
            id: "gravity",
            label: "Gravity [m/s²]",
            type: "vector3",
            default: [0, -9.81, 0],
            visibleWhen: [{ field: "addConvection", equals: true }, { field: "stillAir", equals: true }],
          },
        ],
        processTemplate: {
          python_module: "apply_thermal_face_process",
          kratos_module: "KratosMultiphysics.ConvectionDiffusionApplication",
          process_name: "ApplyThermalFaceProcess",
          Parameters: {
            model_part_name: "$path",
            ambient_temperature: "$field:ambientTemperature",
            add_ambient_radiation: "$field:addRadiation",
            emissivity: "$field:emissivity",
            add_ambient_convection: "$field:addConvection",
            convection_coefficient: "$field:convectionCoefficient",
          },
        },
      },
    ],
    materialLaws: [
      {
        id: "thermal",
        // Thermal materials carry variables only; no constitutive law block.
        name: "",
        variables: [
          { id: "DENSITY", label: "Density [kg/m³]", type: "number", default: 1000, unit: "kg/m³" },
          {
            id: "CONDUCTIVITY",
            label: "Conductivity [W/(m·K)]",
            type: "number",
            default: 0.6,
            unit: "W/(m·K)",
          },
          { id: "SPECIFIC_HEAT", label: "Specific heat [J/(kg·K)]", type: "number", default: 4184, unit: "J/(kg·K)" },
        ],
      },
    ],
    output: { nodalDefaults: ["TEMPERATURE"] },
  },
  {
    mainScript: () => monitoredMainScript("convectionDiffusion"),
    solverSettings: (v, ctx) => {
      const nonLinear = asStr(v.analysisType, "linear") === "non_linear";
      const settings: JsonObject = {
        solver_type: asStr(v.solverType, "transient"),
        analysis_type: nonLinear ? "non_linear" : "linear",
        model_part_name: ctx.modelPartName,
        domain_size: ctx.domainSize,
        model_import_settings: { input_type: "mdpa", input_filename: ctx.mdpaStem },
        material_import_settings: { materials_filename: ctx.materialsFileName },
        echo_level: asNum(v.echoLevel, 1),
        // Derived from the assignments, like the fluid solver's skin_parts.
        problem_domain_sub_model_part_list: ctx.partsModelParts,
        processes_sub_model_part_list: ctx.skinModelParts,
        time_stepping: { time_step: asNum(v.timeStep, 0.1) },
      };
      if (asBool(v.computeReactions, false)) settings.compute_reactions = true;
      if (nonLinear) {
        const criterion = asStr(v.convergenceCriterion, "residual_criterion");
        settings.convergence_criterion = criterion;
        if (criterion !== "displacement_criterion") {
          settings.residual_relative_tolerance = asNum(v.residualRelTol, 1e-5);
          settings.residual_absolute_tolerance = asNum(v.residualAbsTol, 1e-7);
        }
        if (criterion !== "residual_criterion") {
          settings.solution_relative_tolerance = asNum(v.temperatureRelTol, 1e-5);
          settings.solution_absolute_tolerance = asNum(v.temperatureAbsTol, 1e-7);
        }
        settings.max_iteration = asNum(v.maxIteration, 10);
        settings.line_search = asBool(v.lineSearch, false);
      }
      const linear = linearSolverSettings(v);
      if (linear) settings.linear_solver_settings = linear;
      if (v.solverType === "stationary") {
        settings.element_replace_settings = { element_name: "LaplacianElement", condition_name: "ThermalFace" };
      }
      return settings;
    },
    // Still-air (roadmap item 108): register the generated driver process per
    // still-air thermal-face assignment and write its module beside the case.
    postProcess: (projectParameters, ctx) => {
      const entries = ctx.assignments
        .filter((a) => a.conditionId === "thermalFace" && a.values.stillAir === true)
        .map((a) => ({
          python_module: STILL_AIR_MODULE,
          process_name: STILL_AIR_PROCESS,
          Parameters: {
            model_part_name: dottedModelPart(ctx.modelPartName, a.smpPath),
            ambient_temperature: asNum(a.values.ambientTemperature, 273.15),
            gravity: (Array.isArray(a.values.gravity) ? a.values.gravity : [0, -9.81, 0]) as JsonValue,
          },
        }));
      if (entries.length === 0) return projectParameters;
      const processes = (projectParameters.processes ?? {}) as JsonObject;
      const other = (processes.list_other_processes as JsonValue[] | undefined) ?? [];
      return { ...projectParameters, processes: { ...processes, list_other_processes: [...other, ...entries] } };
    },
    extraFiles: async (ctx) =>
      ctx.assignments.some((a) => a.conditionId === "thermalFace" && a.values.stillAir === true)
        ? [{ name: `${STILL_AIR_MODULE}.py`, content: stillAirProcessPy() }]
        : [],
    // Contact layers (roadmap item 109): the standard materials document plus
    // one row per emitted layer with conductivity k = t / R. The layer path
    // and values are recomputed from the assignments (the emission in
    // caseMesh.ts uses the same sibling convention and field defaults).
    materialsDocument: (ctx, warnings) => {
      const layers = ctx.assignments.filter((a) => a.conditionId === CONTACT_LAYER_CONDITION);
      const doc = buildMaterials(ctx, { materials: ctx.materials }, convectionDiffusion, warnings ?? []);
      if (layers.length === 0) return doc;
      const cond = convectionDiffusion.decl.conditions.find((c) => c.id === CONTACT_LAYER_CONDITION);
      const fieldDefaultOf = (id: string): JsonValue | undefined => {
        const f = cond?.fields.find((x) => x.id === id);
        return f ? fieldDefault(f) : undefined;
      };
      const thermalLaw = convectionDiffusion.decl.materialLaws.find((l) => l.id === "thermal");
      const properties = (doc.properties as JsonObject[] | undefined) ?? [];
      let nextId = properties.reduce((m, p) => Math.max(m, typeof p.properties_id === "number" ? p.properties_id : 0), 0);
      for (const a of layers) {
        const thickness = a.values.thickness ?? fieldDefaultOf("thickness");
        const resistance = a.values.resistance ?? fieldDefaultOf("resistance");
        const t = typeof thickness === "number" ? thickness : Number.NaN;
        const r = typeof resistance === "number" ? resistance : Number.NaN;
        if (!(t > 0) || !(r > 0)) continue; // the emission already refused these
        const variables: JsonObject = {};
        for (const f of thermalLaw?.variables ?? []) variables[f.id] = fieldDefault(f);
        variables.CONDUCTIVITY = t / r;
        properties.push({
          model_part_name: dottedModelPart(ctx.modelPartName, contactLayerPath(a.smpPath)),
          properties_id: ++nextId,
          Material: { Variables: variables, Tables: {} },
        });
      }
      return { ...doc, properties };
    },
    validate: (ctx) => {
      const problems: string[] = [];
      for (const a of ctx.assignments) {
        if (a.conditionId === "thermalFace" && a.values.stillAir === true && a.values.addConvection !== true) {
          problems.push(`Still air on "${a.smpPath}": enable "Add ambient convection" first — the correlations update the convection coefficient.`);
        }
      }
      return problems;
    },
  }
);
