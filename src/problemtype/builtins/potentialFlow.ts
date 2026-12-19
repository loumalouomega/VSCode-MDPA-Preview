import { monitoredMainScript } from "../mainKratosTemplate";
/**
 * Built-in Potential Flow problemtype (CompressiblePotentialFlowApplication).
 * Mirrors GiDInterface's PotentialFluid app, which reuses the Fluid solver
 * dict minus time stepping: the solver replaces the generic mdpa elements with
 * potential-flow elements per formulation.element_type. No materials — the
 * free-stream state rides on the far-field process.
 *
 * Differences from GiDInterface kept on purpose: the far field is written with
 * `apply_far_field_and_wake_process` (the process the installed Kratos ships;
 * GiD still names the older `apply_far_field_process`).
 *
 * The 3D wake (roadmap item *Finite wing lift against lifting-line theory*)
 * is offered through assignments on the trailing-edge / upper / lower / root /
 * tip parts; `postProcess` injects `define_wake` + `wake_parameters` into the
 * far-field process (the operation the Python process instantiates). Two
 * empirical requirements, verified against Kratos 10.4.3: the shed wake
 * surface must sit an epsilon BELOW the trailing-edge plane
 * (`wake_translation_direction: [0,0,-eps]`, z up) — otherwise the distance
 * calculator marks the below-trailing-edge elements WAKE instead of KUTTA and
 * no circulation forms — and the wing parts must be skin parts, which the
 * generator does automatically for every non-domain assignment. Note the
 * pinned solver's wake-condition fulfillment on non-conforming shed surfaces
 * is imperfect (its own checker reports violations; upstream validates only
 * element marking) — generation is correct-by-construction, lift accuracy on
 * unstructured meshes remains upstream's gap.
 */

import { defineProblemtype, asNum, asStr, dottedModelPart } from "../api";
import { JsonObject, JsonValue } from "../types";
import { linearSolverFields, linearSolverSettings } from "./common";

export const potentialFlow = defineProblemtype(
  {
    id: "potentialFlow",
    name: "Potential Flow",
    description:
      "Incompressible / compressible potential flow around bodies (CompressiblePotentialFlowApplication)",
    icon: "ptPotentialFlow",
    family: "fluid",
    analysisStage:
      "KratosMultiphysics.CompressiblePotentialFlowApplication.potential_flow_analysis",
    modelPartName: "FluidModelPart",
    materialsFileName: "FluidMaterials.json",
    domainSizes: [2, 3],
    sections: [
      {
        id: "problem",
        label: "Problem data",
        groups: [
          { id: "formulation", label: "Formulation", icon: "ptSolver" },
          { id: "convergence", label: "Convergence", icon: "ptSolver" },
          { id: "linear", label: "Linear solver", icon: "ptSolver", collapsed: true },
        ],
        fields: [
          {
            id: "formulation",
            label: "Formulation",
            type: "enum",
            default: "incompressible",
            group: "formulation",
            options: [
              { value: "incompressible", label: "Incompressible" },
              { value: "compressible", label: "Compressible" },
            ],
          },
          { id: "maxIterations", label: "Max iterations", type: "int", default: 10, min: 1, group: "convergence" },
          ...linearSolverFields("linear"),
          { id: "echoLevel", label: "Echo level", type: "int", default: 0, min: 0, max: 3, advanced: true },
        ],
      },
    ],
    partsCondition: "parts",
    meshNaming: {
      elements: "Element",
      conditions: { 2: "LineCondition", 3: "SurfaceCondition" },
    },
    conditions: [
      {
        id: "parts",
        label: "Fluid domain",
        list: "list_other_processes",
        target: "volume",
        fields: [],
        processTemplate: {},
        help: "Marks a SubModelPart as the flow domain.",
      },
      {
        id: "farField",
        label: "Far field",
        list: "constraints_process_list",
        target: "surface",
        category: "constraints",
        icon: "ptConstraint",
        fields: [
          { id: "angleOfAttack", label: "Angle of attack [rad]", type: "number", default: 0.0 },
          { id: "machInfinity", label: "Mach ∞", type: "number", default: 0.03 },
          { id: "speedOfSound", label: "Speed of sound [m/s]", type: "number", default: 340.0 },
        ],
        processTemplate: {
          python_module: "apply_far_field_and_wake_process",
          kratos_module: "KratosMultiphysics.CompressiblePotentialFlowApplication",
          process_name: "ApplyFarFieldAndWakeProcess",
          Parameters: {
            model_part_name: "$path",
            angle_of_attack: "$field:angleOfAttack",
            mach_infinity: "$field:machInfinity",
            speed_of_sound: "$field:speedOfSound",
          },
        },
      },
      {
        id: "body2d",
        label: "Body / wake (2D)",
        list: "list_other_processes",
        target: "surface",
        category: "other",
        icon: "ptSolver",
        fields: [{ id: "epsilon", label: "Wake ε", type: "number", default: 1e-9 }],
        processTemplate: {
          python_module: "define_wake_process_2d",
          kratos_module: "KratosMultiphysics.CompressiblePotentialFlowApplication",
          process_name: "DefineWakeProcess2D",
          Parameters: {
            model_part_name: "$path",
            epsilon: "$field:epsilon",
          },
        },
        help: "The body boundary whose trailing edge sheds the wake (2D cases).",
      },
      {
        id: "wake3d",
        label: "Wake trailing edge (3D)",
        list: "list_other_processes",
        target: "any",
        category: "other",
        icon: "ptSolver",
        fields: [
          { id: "shedLength", label: "Shed wake length", type: "number", default: 5 },
          { id: "shedElementSize", label: "Shed wake element size", type: "number", default: 0.25 },
          { id: "shedGrowFactor", label: "Shed wake grow factor", type: "number", default: 1.05 },
          { id: "wakeOffset", label: "Wake offset ε", type: "number", default: 0.0001, advanced: true },
        ],
        processTemplate: {},
        noProcess: true,
        help: "Trailing-edge line/points part shedding the 3D wake. Carries no process of its own: generation injects define_wake into the far-field process. The shed surface is offset eps below the trailing-edge plane (z up) so the elements below the trailing edge classify as Kutta, not wake.",
      },
      {
        id: "wakeUpper",
        label: "Wake upper surface",
        list: "list_other_processes",
        target: "surface",
        category: "other",
        icon: "ptSolver",
        fields: [],
        processTemplate: {},
        noProcess: true,
        help: "Wing upper surface part for the 3D wake operation (also a skin part).",
      },
      {
        id: "wakeLower",
        label: "Wake lower surface",
        list: "list_other_processes",
        target: "surface",
        category: "other",
        icon: "ptSolver",
        fields: [],
        processTemplate: {},
        noProcess: true,
        help: "Wing lower surface part for the 3D wake operation (also a skin part).",
      },
      {
        id: "wakeRoot",
        label: "Wake root points",
        list: "list_other_processes",
        target: "any",
        category: "other",
        icon: "ptSolver",
        fields: [],
        processTemplate: {},
        noProcess: true,
        help: "Root points/cap part for the 3D wake operation (optional).",
      },
      {
        id: "wakeTip",
        label: "Wake tip points",
        list: "list_other_processes",
        target: "any",
        category: "other",
        icon: "ptSolver",
        fields: [],
        processTemplate: {},
        noProcess: true,
        help: "Tip points/cap part for the 3D wake operation (optional).",
      },
    ],
    materialLaws: [],
    output: { nodalDefaults: ["VELOCITY_POTENTIAL", "AUXILIARY_VELOCITY_POTENTIAL"] },
  },
  {
    mainScript: () => monitoredMainScript("potentialFlow"),
    solverSettings: (v, ctx) => {
      const settings: JsonObject = {
        model_part_name: ctx.modelPartName,
        domain_size: ctx.domainSize,
        solver_type: "potential_flow",
        model_import_settings: { input_type: "mdpa", input_filename: ctx.mdpaStem },
        // The solver's own default is an empty filename; write it explicitly
        // because RomManager reads this setting before the solver defaults run.
        material_import_settings: { materials_filename: "" },
        formulation: { element_type: asStr(v.formulation, "incompressible") },
        maximum_iterations: asNum(v.maxIterations, 10),
        echo_level: asNum(v.echoLevel, 0),
        volume_model_part_name: ctx.partsModelParts[0] ?? ctx.modelPartName,
        skin_parts: ctx.skinModelParts,
        no_skin_parts: [],
      };
      const linear = linearSolverSettings(v);
      if (linear) settings.linear_solver_settings = linear;
      return settings;
    },
    postProcess: (pp, ctx) => {
      const wakes = ctx.assignments.filter((a) => a.conditionId === "wake3d");
      if (wakes.length === 0) return pp;
      if (wakes.length > 1) {
        throw new Error("Potential Flow: only one 3D wake (trailing-edge part) is supported per case.");
      }
      const wake = wakes[0];
      if (!ctx.assignments.some((a) => a.conditionId === "farField")) {
        throw new Error("Potential Flow: the 3D wake needs a Far field assignment — its process carries the wake operation.");
      }
      const processes = (pp.processes ?? {}) as JsonObject;
      const constraints = (processes.constraints_process_list as JsonValue[] | undefined) ?? [];
      const proc = constraints.find(
        (p): p is JsonObject =>
          typeof p === "object" && p !== null && !Array.isArray(p) && p["python_module"] === "apply_far_field_and_wake_process"
      );
      if (!proc) {
        throw new Error("Potential Flow: far-field process not found in the generated document; cannot attach the 3D wake.");
      }
      const params = (proc["Parameters"] ?? {}) as JsonObject;
      const partOf = (conditionId: string): string | undefined => {
        const a = ctx.assignments.find((x) => x.conditionId === conditionId);
        return a ? dottedModelPart(ctx.modelPartName, a.smpPath) : undefined;
      };
      const upper = partOf("wakeUpper");
      const lower = partOf("wakeLower");
      const root = partOf("wakeRoot");
      const tip = partOf("wakeTip");
      const offset = asNum(wake.values?.["wakeOffset"], 0.0001);
      params["define_wake"] = true;
      params["wake_type"] =
        "Operations.KratosMultiphysics.CompressiblePotentialFlowApplication.Define3DWakeOperation";
      params["wake_parameters"] = {
        body_model_part_name: ctx.partsModelParts[0] ?? ctx.modelPartName,
        trailing_edge_model_part_name: dottedModelPart(ctx.modelPartName, wake.smpPath),
        ...(upper ? { upper_surface_model_part_name: upper } : {}),
        ...(lower ? { lower_surface_model_part_name: lower } : {}),
        ...(root ? { root_points_model_part_name: root } : {}),
        ...(tip ? { tip_points_model_part_name: tip } : {}),
        // Epsilon below the trailing-edge plane (z up): without it the
        // below-trailing-edge elements classify as WAKE, never KUTTA, and
        // no circulation (hence no lift) forms. See the header comment.
        wake_translation_direction: [0, 0, -offset],
        shed_wake_length: asNum(wake.values?.["shedLength"], 5),
        shed_wake_element_size: asNum(wake.values?.["shedElementSize"], 0.25),
        shed_wake_grow_factor: asNum(wake.values?.["shedGrowFactor"], 1.05),
      };
      proc["Parameters"] = params;
      return pp;
    },
  }
);
