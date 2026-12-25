/**
 * Built-in Thermo-Mechanical (two-way) problemtype: conduction on the shared
 * mesh drives thermal strain in the structure, and the structure's motion
 * feeds the thermal solve (roadmap item 68, two-way half). The solver is
 * `CoupledThermoMechanicalSolver` (`solver_type: "ThermoMechanicallyCoupled"`
 * under `convection_diffusion_analysis`): it imports the one mdpa into the
 * structural model part `"Structure"` and clones it into `"ThermalModelPart"`
 * with shared nodes, so `TEMPERATURE` lives on the structural nodes the
 * thermal laws read; the structural `time_stepping` owns the clock and each
 * step solves thermal first, then structural. Mirrors the upstream test
 * JSONs (`applications/ConvectionDiffusionApplication/tests/
 * thermo_mechanical_tests/`, Kratos `a6c9f51d`; probe recorded in AGENTS.md),
 * not the solver defaults.
 *
 * Composed from the Structural Mechanics and Convection-Diffusion built-ins:
 * the structural fields/conditions take an `s_` prefix, the thermal ones `t_`,
 * and the nested settings come from THEIR hooks. Unlike FSI/COSIM/CHT there is
 * no mesh slicing and no interface pairing (`sharedMesh`): both solvers read
 * the same adapted case mesh and there is no modeler entry — the clone is the
 * solver's own. The structural side keeps only the Thermal laws: a plain
 * elastic law silently decouples the thermal strain, so Generate refuses it
 * by name (as it refuses eigenvalue/harmonic analyses and a thermal material
 * without positive density/conductivity/specific heat).
 *
 * Not solver-verified in this repository: the shape follows the upstream
 * test JSONs, and the closed-form acceptance runs are in the roadmap's
 * Verification queue.
 */

import { defineProblemtype, asNum, asStr } from "../api";
import type {
  Assignment,
  ConditionSpec,
  FieldGroupSpec,
  FieldSpec,
  GenContext,
  JsonObject,
  ProblemtypeDeclaration,
} from "../types";
import { structural, STRUCTURAL_ELEMENT_NAMES } from "./structural";
import { convectionDiffusion } from "./convectionDiffusion";
import { prefixFields, prefixLawRules, unprefixValues } from "./common";

const S = "s_";
const T = "t_";
const STRUCT_MODEL_PART = "Structure";
const THERMAL_MODEL_PART = "ThermalModelPart";
const STRUCT_PARTS = `${S}parts`;
const THERMAL_PARTS = `${T}parts`;

/** Fields the top-level problem section owns once (the structural clock). */
const SHARED_TIME = ["startTime", "timeStep", "endTime", "echoLevel", "timeStepTable"];

const STRUCT_SECTION = structural.decl.sections[0];
const THERMAL_SECTION = convectionDiffusion.decl.sections[0];

const structFields: FieldSpec[] = prefixFields(
  STRUCT_SECTION.fields.filter((f) => !SHARED_TIME.includes(f.id) && f.id !== "loadSteps" && f.group !== "time"),
  S
);
/** Upstream test shape: stationary, non-linear thermal (the CD defaults are transient/linear). */
const thermalFields: FieldSpec[] = prefixFields(
  THERMAL_SECTION.fields.filter((f) => !SHARED_TIME.includes(f.id) && f.id !== "loadSteps" && f.group !== "time"),
  T
).map((f) =>
  f.id === `${T}solverType`
    ? { ...f, default: "stationary" }
    : f.id === `${T}analysisType`
      ? { ...f, default: "non_linear" }
      : f
);

const regroup = (groups: FieldGroupSpec[] | undefined, prefix: string, owner: string): FieldGroupSpec[] =>
  (groups ?? [])
    .filter((g) => g.id !== "time")
    .map((g) => ({ ...g, id: prefix + g.id, label: `${owner} · ${g.label}` }));

// The one-way structural "Temperature" condition stays out: the thermal
// domain owns TEMPERATURE (initial/fixed), and the coupled solver merges the
// variable onto the shared nodes itself.
const structConditions: ConditionSpec[] = structural.decl.conditions
  .filter((c) => c.id !== "temperature")
  .map((c) => ({
    ...c,
    id: S + c.id,
    label: c.id === "parts" ? "Structure body" : c.label,
    // The load-emission rules read the formulation field, which carries the prefix here.
    ...(c.emit?.formulationField ? { emit: { ...c.emit, formulationField: S + c.emit.formulationField } } : {}),
  }));
const thermalConditions: ConditionSpec[] = convectionDiffusion.decl.conditions.map((c) => ({
  ...c,
  id: T + c.id,
  label: c.id === "parts" ? "Thermal body" : c.label,
}));

const structConditionIds = structConditions.map((c) => c.id);
const thermalConditionIds = thermalConditions.map((c) => c.id);

const decl: ProblemtypeDeclaration = {
  ...structural.decl,
  id: "thermoMechanical",
  name: "Thermo-Mechanical",
  description:
    "Two-way thermo-mechanical coupling on one shared mesh: conduction (ConvectionDiffusionApplication) drives thermal strain in the structure (StructuralMechanicsApplication, ThermoMechanicallyCoupled)",
  icon: "ptThermal",
  family: "coupled",
  analysisStage: "KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis",
  applications: ["StructuralMechanicsApplication", "ConvectionDiffusionApplication"],
  modelPartName: STRUCT_MODEL_PART,
  materialsFileName: "StructuralMaterials.json",
  partsCondition: STRUCT_PARTS,
  sharedMesh: true,
  // One shared mesh, adapted once under the structural naming (the thermal
  // part is cloned from it by the solver, so element names are the structure's).
  meshNaming: {
    elements: { field: `${S}elementBase`, names: STRUCTURAL_ELEMENT_NAMES },
    conditions: { 2: "LineLoadCondition", 3: "SurfaceLoadCondition" },
  },
  domains: [
    {
      id: "structure",
      label: "Structure",
      modelPartName: STRUCT_MODEL_PART,
      mdpaSuffix: "Structural",
      materialsFileName: "StructuralMaterials.json",
      partsCondition: STRUCT_PARTS,
      conditionIds: structConditionIds,
      meshNaming: {
        elements: { field: `${S}elementBase`, names: STRUCTURAL_ELEMENT_NAMES },
        conditions: { 2: "LineLoadCondition", 3: "SurfaceLoadCondition" },
      },
    },
    {
      id: "thermal",
      label: "Thermal",
      modelPartName: THERMAL_MODEL_PART,
      mdpaSuffix: "Thermal",
      materialsFileName: "ConvectionDiffusionMaterials.json",
      partsCondition: THERMAL_PARTS,
      conditionIds: thermalConditionIds,
      meshNaming: convectionDiffusion.decl.meshNaming,
    },
  ],
  sections: [
    {
      id: "problem",
      label: "Problem data",
      icon: "ptTime",
      groups: [{ id: "time", label: "Time", icon: "ptTime" }],
      fields: [
        { id: "startTime", label: "Start time", type: "number", default: 0, group: "time", unit: "s" },
        { id: "timeStep", label: "Time step", type: "number", default: 0.1, group: "time", min: 0, unit: "s" },
        { id: "endTime", label: "End time", type: "number", default: 1.0, group: "time", unit: "s" },
        { id: "echoLevel", label: "Echo level", type: "int", default: 1, min: 0, max: 3, advanced: true },
      ],
    },
    {
      id: "structure",
      label: "Structure",
      icon: "ptStructural",
      groups: regroup(STRUCT_SECTION.groups, S, "Structure"),
      fields: structFields,
    },
    {
      id: "thermal",
      label: "Thermal",
      icon: "ptThermal",
      groups: regroup(THERMAL_SECTION.groups, T, "Thermal"),
      fields: thermalFields,
    },
  ],
  conditions: [...structConditions, ...thermalConditions],
  // Ids prefixed so the two domains cannot collide; the structural `when`
  // rules read the prefixed formulation field.
  materialLaws: [
    ...prefixLawRules(structural.decl.materialLaws, S).map((l) => ({ ...l, id: S + l.id, domain: "structure" })),
    ...convectionDiffusion.decl.materialLaws.map((l) => ({ ...l, id: T + l.id, domain: "thermal" })),
  ],
  output: { nodalDefaults: ["DISPLACEMENT", "TEMPERATURE"], gaussDefaults: ["VON_MISES_STRESS"] },
};

const own = (cond: ConditionSpec, prefix: string, base: ConditionSpec[]): ConditionSpec =>
  base.find((c) => c.id === cond.id.slice(prefix.length)) ?? cond;
const stripPrefix = (assignments: Assignment[], prefix: string): Assignment[] =>
  assignments.map((a) => ({ ...a, conditionId: a.conditionId.startsWith(prefix) ? a.conditionId.slice(prefix.length) : a.conditionId }));

/** The Thermal laws of the structural side (their names carry the coupling). */
const THERMAL_LAW_NAME = /^Thermal/;

export const thermoMechanical = defineProblemtype(decl, {
  buildProcess: (cond, a, ctx) =>
    cond.id.startsWith(S)
      ? structural.buildProcess(own(cond, S, structural.decl.conditions), a, ctx)
      : cond.id.startsWith(T)
        ? convectionDiffusion.buildProcess(own(cond, T, convectionDiffusion.decl.conditions), a, ctx)
        : undefined,
  solverSettings: async (v, ctx) => {
    const structCtx = ctx.domains!.structure;
    const thermalCtx = ctx.domains!.thermal;
    // One clock (the structural solver owns it upstream); both nested
    // settings take the top-level time/echo values.
    const time = {
      startTime: asNum(v.startTime, 0),
      timeStep: asNum(v.timeStep, 0.1),
      endTime: asNum(v.endTime, 1),
      echoLevel: asNum(v.echoLevel, 1),
    };
    const structSettings = (await structural.solverSettings(
      { ...unprefixValues(v, S), ...time },
      { ...structCtx, assignments: stripPrefix(structCtx.assignments, S) }
    )) as JsonObject;
    const thermalSettings = (await convectionDiffusion.solverSettings(
      { ...unprefixValues(v, T), ...time },
      { ...thermalCtx, assignments: stripPrefix(thermalCtx.assignments, T) }
    )) as JsonObject;
    // The upstream test JSONs carry no element_replace_settings: the thermal
    // solver's defaults name EulerianConvDiff/ThermalFace, which is exactly
    // what its clone creates (and what a stationary solve replaces itself).
    delete thermalSettings.element_replace_settings;
    return {
      solver_type: "ThermoMechanicallyCoupled",
      domain_size: ctx.domainSize,
      echo_level: time.echoLevel,
      structural_solver_settings: structSettings,
      thermal_solver_settings: thermalSettings,
    };
  },
  postProcess: async (pp, ctx) =>
    ctx.domains?.thermal ? convectionDiffusion.postProcess(pp, { ...ctx.domains.thermal, domains: ctx.domains }) : pp,
  extraFiles: async (ctx) => (ctx.domains?.thermal ? convectionDiffusion.extraFiles(ctx.domains.thermal, {}) : []),
  validate: (ctx: GenContext) => {
    const problems: string[] = [];
    const structCtx = ctx.domains?.structure;
    const thermalCtx = ctx.domains?.thermal;
    const lawOf = (lawId: string) => decl.materialLaws.find((l) => l.id === lawId);
    // A non-thermal structural law carries no THERMAL_EXPANSION_COEFFICIENT
    // and silently decouples the thermal strain (the upstream base test's
    // plain LinearElasticPlaneStrain2DLaw does exactly that), so refuse it.
    for (const m of structCtx?.materials ?? []) {
      const law = lawOf(m.lawId);
      if (!law || !THERMAL_LAW_NAME.test(law.name)) {
        problems.push(
          `Material on "${m.smpPath}": the thermo-mechanical problemtype needs a Thermal constitutive law — "${m.lawId}" carries no THERMAL_EXPANSION_COEFFICIENT, so the temperature would never reach the strain. Assign a Thermal law (ThermalElasticIsotropic3D / ThermalLinearPlaneStrain / ThermalLinearPlaneStress) or use the Structural problemtype.`
        );
        continue;
      }
      const alpha = m.values.THERMAL_EXPANSION_COEFFICIENT;
      if (typeof alpha === "number" && alpha < 0) {
        problems.push(`Thermal law on "${m.smpPath}": THERMAL_EXPANSION_COEFFICIENT ${alpha} is negative — the thermal laws refuse a negative value.`);
      }
    }
    const solverType = asStr(ctx.values[`${S}solverType`], "static");
    if (solverType === "eigen_value" || solverType === "harmonic_analysis") {
      problems.push(
        `Thermo-mechanical: a thermal strain has no meaning in an ${solverType === "eigen_value" ? "eigenvalue" : "harmonic"} linearization — use a static or dynamic structural analysis, or drop the thermal law.`
      );
    }
    for (const m of thermalCtx?.materials ?? []) {
      for (const variable of ["DENSITY", "CONDUCTIVITY", "SPECIFIC_HEAT"]) {
        const value = m.values[variable];
        if (typeof value === "number" && !(value > 0)) {
          problems.push(`Thermal material on "${m.smpPath}": ${variable} ${value} is not positive — the thermal solver needs a positive ${variable.toLowerCase().replace("_", " ")}.`);
        }
      }
    }
    return problems;
  },
});
