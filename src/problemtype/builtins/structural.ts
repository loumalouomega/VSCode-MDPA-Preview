import { beamDriver } from "../sections/driver";
/**
 * Built-in Structural Mechanics problemtype. Output shapes mirror what
 * GiDInterface's Structural app writes (apps/Structural/write/writeProjectParameters.tcl):
 * solution types Static / Dynamic / eigen_value, the Newmark and Bossak
 * schemes, the nonlinear-iteration parameters of apps/Structural/xml/Strategies.xml
 * and the nodal conditions / loads of NodalConditions.xml and Conditions.xml.
 * The element set is a superset of GiD's: it adds the app's newer and
 * specialist families (mixed and Q1P0 solids, MITC and CS-DSG3 shells, curved
 * beams, the legacy trusses, the membrane, and the discrete point/line/surface
 * mass, spring and bushing elements).
 *
 * Keys that equal Kratos' own default are only written when they matter (the
 * nonlinear parameters only for a non-linear analysis, the linear solver only
 * when one is chosen), so a plain linear case still produces the same lean
 * document it always did.
 */

import { SECTION_FIELDS, typedSectionField } from "../beamSection";
import { defineProblemtype, asNum, asStr, asBool, dottedModelPart, resolveProcessTemplate } from "../api";
import { structuralMainKratosPy } from "../mainKratosTemplate";
import { stepTableTimeStepping } from "../stepTable";
import { isTableValue, parseTableText } from "../caseTables";
import { Assignment, ConditionSpec, FieldSpec, GenContext, JsonObject, JsonValue, MeshNamingEntry, VisibleRule } from "../types";
import { siblingPathFor } from "../emitLoadConditions";
import {
  INITIAL,
  broadcastConstrained,
  linearSolverFields,
  linearSolverSettings,
  scalarConstraint,
  scalarOnConditions,
  vectorByDirection,
  vectorConstraint,
  vectorLoadOnConditions,
} from "./common";

/**
 * The element formulations a case can choose: the families the app registers
 * (GiD's Elements.xml names the same ones) with the DOF flags each switches on
 * in `solver_settings`. One formulation is chosen per case — `meshNaming`
 * renames every element block to that family's name for its shape, and a shape
 * the family does not register is refused rather than renamed into a type
 * Kratos never defined.
 */
type FormulationKind = "solid" | "axisym" | "shell" | "membrane" | "beam" | "truss" | "discrete";

interface FormulationSpec {
  value: string;
  label: string;
  kind: FormulationKind;
  rotation?: boolean;
  strain?: boolean;
  volumetricStrain?: boolean;
}

const FORMULATIONS: FormulationSpec[] = [
  { value: "SmallDisplacementElement", label: "Solid small displacements", kind: "solid" },
  { value: "SmallDisplacementBbarElement", label: "Solid small displacements B-bar", kind: "solid" },
  { value: "SmallDisplacementMixedVolumetricStrainElement", label: "Solid small displacements mixed u-εvol", kind: "solid", volumetricStrain: true },
  { value: "SmallDisplacementMixedVolumetricStrainOssElement", label: "Solid small displacements mixed u-εvol (OSS)", kind: "solid", volumetricStrain: true },
  { value: "SmallDisplacementMixedVolumetricStrainOssNonLinearElement", label: "Solid small displacements mixed u-εvol (OSS, non-linear)", kind: "solid", volumetricStrain: true },
  { value: "SmallDisplacementMixedStrainElement", label: "Solid small displacements mixed u-ε", kind: "solid", strain: true },
  { value: "TotalLagrangianElement", label: "Solid total Lagrangian", kind: "solid" },
  { value: "UpdatedLagrangianElement", label: "Solid updated Lagrangian", kind: "solid" },
  { value: "TotalLagrangianMixedVolumetricStrainElement", label: "Solid total Lagrangian mixed u-εvol", kind: "solid", volumetricStrain: true },
  { value: "TotalLagrangianQ1P0MixedElement", label: "Solid total Lagrangian Q1P0", kind: "solid" },
  { value: "AxisymSmallDisplacementElement", label: "Axisymmetric small displacements", kind: "axisym" },
  { value: "AxisymTotalLagrangianElement", label: "Axisymmetric total Lagrangian", kind: "axisym" },
  { value: "AxisymUpdatedLagrangianElement", label: "Axisymmetric updated Lagrangian", kind: "axisym" },
  { value: "SolidShellElementSprism", label: "Solid-shell (SPRISM 3D6N)", kind: "solid" },
  { value: "NonLinearTimoshenkoBeamElement", label: "Beam large displacements (nonlinear Timoshenko, recent Kratos required)", kind: "beam", rotation: true },
  { value: "LinearTimoshenkoBeamElement", label: "Beam small displacements (Timoshenko)", kind: "beam", rotation: true },
  { value: "LinearTimoshenkoCurvedBeamElement", label: "Beam small displacements (curved Timoshenko)", kind: "beam", rotation: true },
  { value: "CrBeamElement", label: "Beam large displacements (corotational)", kind: "beam", rotation: true },
  { value: "CrLinearBeamElement", label: "Beam small displacements (corotational)", kind: "beam", rotation: true },
  { value: "LinearTrussElement", label: "Truss small displacements", kind: "truss" },
  { value: "TotalLagrangianTrussElement", label: "Truss large displacements", kind: "truss" },
  { value: "TrussElement", label: "Truss large displacements (legacy)", kind: "truss" },
  { value: "TrussLinearElement", label: "Truss small displacements (legacy)", kind: "truss" },
  { value: "CableElement", label: "Cable", kind: "truss" },
  { value: "ShellThinElementCorotational", label: "Shell thin corotational", kind: "shell", rotation: true },
  { value: "ShellThickElementCorotational", label: "Shell thick corotational", kind: "shell", rotation: true },
  { value: "ShellThinElement", label: "Shell thin", kind: "shell", rotation: true },
  { value: "MITCThickShellElement", label: "Shell thick (MITC)", kind: "shell", rotation: true },
  { value: "MITCThickShellCorotationalElement", label: "Shell thick corotational (MITC)", kind: "shell", rotation: true },
  { value: "CSDSG3ThickShellLinearElement", label: "Shell thick CS-DSG3", kind: "shell", rotation: true },
  { value: "CSDSG3ThickShellCorotationalElement", label: "Shell thick corotational CS-DSG3", kind: "shell", rotation: true },
  { value: "MembraneElement", label: "Membrane", kind: "membrane" },
  { value: "NodalConcentratedElement", label: "Point mass", kind: "discrete" },
  { value: "NodalConcentratedDampedElement", label: "Point mass (damped)", kind: "discrete" },
  { value: "LineMassElement", label: "Line mass", kind: "discrete" },
  { value: "SurfaceMassElement", label: "Surface mass", kind: "discrete" },
  { value: "BushingElement", label: "Bushing", kind: "discrete", rotation: true },
  { value: "SpringDamperElement", label: "Spring / damper", kind: "discrete", rotation: true },
];

/** The values of the given kinds — the pairing rules of the material laws. */
const ofKind = (...kinds: FormulationKind[]): string[] =>
  FORMULATIONS.filter((f) => kinds.includes(f.kind)).map((f) => f.value);

/** Formulations carrying ROTATION dofs (rigid-link rotation rows, item 95). */
export const STRUCTURAL_ROTATION_FORMULATIONS: ReadonlySet<string> = new Set(
  FORMULATIONS.filter((f) => f.rotation === true).map((f) => f.value)
);

/** Shell formulations: always a 3D element family, even on a flat z = 0 sheet. */
export const STRUCTURAL_SHELL_FORMULATIONS: ReadonlySet<string> = new Set(
  FORMULATIONS.filter((f) => f.kind === "shell").map((f) => f.value)
);

/** A `when` rule offering a law only while the chosen formulation is one of `values`. */
const forFormulations = (...values: string[]): VisibleRule => ({ field: "elementBase", oneOf: values });

/**
 * Which shell element takes which law family, checked by solving a plate with
 * each pair: the first group condenses the thickness itself and takes plane
 * stress laws; the second takes a shell (8-strain) cross-section law.
 */
export const PLANE_STRESS_SHELLS = ["ShellThinElement", "ShellThinElementCorotational", "ShellThickElementCorotational"];
const SECTION_SHELLS = ["MITCThickShellElement", "MITCThickShellCorotationalElement", "CSDSG3ThickShellLinearElement", "CSDSG3ThickShellCorotationalElement"];

/** An exact-name `{dim: {nodes: name}}` table for a family whose names are `<value>{dim}D{nodes}N`. */
const shapesOf = (value: string, dim2: number[], dim3: number[]): MeshNamingEntry => {
  const table: { [dim: number]: { [nodes: number]: string } } = {};
  for (const [dim, nodes] of [[2, dim2], [3, dim3]] as [number, number[]][]) {
    if (nodes.length === 0) continue;
    table[dim] = {};
    for (const n of nodes) table[dim][n] = `${value}${dim}D${n}N`;
  }
  return table;
};

// The shapes each family registers as elements (SolidMechanicsApplication's
// registration list). The legacy truss and the cable are the exception: each
// registers one 3D2N element, which Kratos also accepts in a 2D mesh (the
// solver adds the Z dofs either way), so both dimensions map to that name.
// Exported so the coupled types name their structural domain's blocks the same
// way (their `elementBase` field carries the `s_` prefix).
const SOLID_2D = [3, 4, 6, 8, 9, 10, 15];
const SOLID_3D = [4, 5, 6, 8, 10, 13, 15, 20, 27];
const AXISYM_2D = [3, 4, 6, 8, 9];
export const STRUCTURAL_ELEMENT_NAMES: { [value: string]: MeshNamingEntry } = {
  SmallDisplacementElement: shapesOf("SmallDisplacementElement", SOLID_2D, SOLID_3D),
  SmallDisplacementBbarElement: shapesOf("SmallDisplacementBbarElement", [4], [8]),
  SmallDisplacementMixedVolumetricStrainElement: shapesOf("SmallDisplacementMixedVolumetricStrainElement", [3, 4], [4, 8]),
  SmallDisplacementMixedVolumetricStrainOssElement: shapesOf("SmallDisplacementMixedVolumetricStrainOssElement", [3, 4], [4, 8]),
  SmallDisplacementMixedVolumetricStrainOssNonLinearElement: shapesOf("SmallDisplacementMixedVolumetricStrainOssNonLinearElement", [3, 4], [4, 8]),
  SmallDisplacementMixedStrainElement: shapesOf("SmallDisplacementMixedStrainElement", [3, 4], [4, 8]),
  TotalLagrangianElement: shapesOf("TotalLagrangianElement", SOLID_2D, SOLID_3D),
  UpdatedLagrangianElement: shapesOf("UpdatedLagrangianElement", SOLID_2D, SOLID_3D),
  TotalLagrangianMixedVolumetricStrainElement: shapesOf("TotalLagrangianMixedVolumetricStrainElement", [3], [4]),
  TotalLagrangianQ1P0MixedElement: shapesOf("TotalLagrangianQ1P0MixedElement", [3, 4], [4, 8, 10, 20]),
  AxisymSmallDisplacementElement: shapesOf("AxisymSmallDisplacementElement", AXISYM_2D, []),
  AxisymTotalLagrangianElement: shapesOf("AxisymTotalLagrangianElement", AXISYM_2D, []),
  AxisymUpdatedLagrangianElement: shapesOf("AxisymUpdatedLagrangianElement", AXISYM_2D, []),
  SolidShellElementSprism: shapesOf("SolidShellElementSprism", [], [6]),
  NonLinearTimoshenkoBeamElement: shapesOf("NonLinearTimoshenkoBeamElement", [2], [2]),
  LinearTimoshenkoBeamElement: shapesOf("LinearTimoshenkoBeamElement", [2, 3], [2]),
  LinearTimoshenkoCurvedBeamElement: shapesOf("LinearTimoshenkoCurvedBeamElement", [3], [3]),
  CrBeamElement: shapesOf("CrBeamElement", [2], [2]),
  CrLinearBeamElement: shapesOf("CrLinearBeamElement", [2], [2]),
  LinearTrussElement: shapesOf("LinearTrussElement", [2, 3], [2, 3]),
  TotalLagrangianTrussElement: shapesOf("TotalLagrangianTrussElement", [2], [2]),
  TrussElement: { 2: { 2: "TrussElement3D2N" }, 3: { 2: "TrussElement3D2N" } },
  TrussLinearElement: { 2: { 2: "TrussLinearElement3D2N" }, 3: { 2: "TrussLinearElement3D2N" } },
  CableElement: { 2: { 2: "CableElement3D2N" }, 3: { 2: "CableElement3D2N" } },
  ShellThinElementCorotational: shapesOf("ShellThinElementCorotational", [], [3, 4]),
  ShellThickElementCorotational: shapesOf("ShellThickElementCorotational", [], [3, 4]),
  ShellThinElement: shapesOf("ShellThinElement", [], [3]),
  MITCThickShellElement: shapesOf("MITCThickShellElement", [], [4]),
  MITCThickShellCorotationalElement: shapesOf("MITCThickShellCorotationalElement", [], [4]),
  CSDSG3ThickShellLinearElement: shapesOf("CSDSG3ThickShellLinearElement", [], [3]),
  CSDSG3ThickShellCorotationalElement: shapesOf("CSDSG3ThickShellCorotationalElement", [], [3]),
  MembraneElement: shapesOf("MembraneElement", [2], [3, 4]),
  NodalConcentratedElement: shapesOf("NodalConcentratedElement", [1], [1]),
  NodalConcentratedDampedElement: shapesOf("NodalConcentratedDampedElement", [1], [1]),
  LineMassElement: shapesOf("LineMassElement", [], [2]),
  SurfaceMassElement: shapesOf("SurfaceMassElement", [], [3, 4]),
  BushingElement: shapesOf("BushingElement", [], [2]),
  SpringDamperElement: { 2: { 2: "SpringDamperElement2D" }, 3: { 2: "SpringDamperElement3D" } },
};

const NONLINEAR = { field: "analysisType", equals: "non_linear" };
const DYNAMIC = { field: "solverType", equals: "dynamic" };
const EIGEN = { field: "solverType", equals: "eigen_value" };
const HARMONIC = { field: "solverType", equals: "harmonic_analysis" };
const MODAL = { field: "harmonicType", equals: "modal" };
const DIRECT = { field: "harmonicType", equals: "direct" };
const IMPLICIT = { field: "timeIntegration", equals: "implicit" };
const EXPLICIT = { field: "timeIntegration", equals: "explicit" };
const NOT_EIGEN = { field: "solverType", oneOf: ["static", "dynamic"] as JsonValue[] };
const STATIC_DYNAMIC_HARMONIC = { field: "solverType", oneOf: ["static", "dynamic", "harmonic_analysis"] as JsonValue[] };
// Modal harmonic base excitation reads its damping off the material Properties, so
// the same Rayleigh α/β fields (and the helper group) also serve harmonic analysis.
const RAYLEIGH_DAMPING = { field: "solverType", oneOf: ["dynamic", "harmonic_analysis"] as JsonValue[] };
const RESIDUAL = { field: "convergenceCriterion", oneOf: ["residual_criterion", "and_criterion", "or_criterion"] as JsonValue[] };
const DISPLACEMENT = { field: "convergenceCriterion", oneOf: ["displacement_criterion", "and_criterion", "or_criterion"] as JsonValue[] };

const DENSITY = { id: "DENSITY", label: "Density [kg/m³]", type: "number" as const, default: 7850, unit: "kg/m³" };
const YOUNG = { id: "YOUNG_MODULUS", label: "Young modulus [Pa]", type: "number" as const, default: 2.1e11, unit: "Pa" };
const POISSON = { id: "POISSON_RATIO", label: "Poisson ratio", type: "number" as const, default: 0.29 };
const ELASTIC = [DENSITY, YOUNG, POISSON];
// Thermal laws (ConstitutiveLawsApplication, roadmap item 68): the law's own
// Check() requires THERMAL_EXPANSION_COEFFICIENT >= 0 and REFERENCE_TEMPERATURE
// in the material properties, and interpolates nodal TEMPERATURE at the Gauss
// points. Probe recorded in doc/roadmap.md item 68.
const THERMAL_EXPANSION = { id: "THERMAL_EXPANSION_COEFFICIENT", label: "Thermal expansion [1/K]", type: "number" as const, default: 1.2e-5, unit: "1/K" };
const REFERENCE_TEMPERATURE = { id: "REFERENCE_TEMPERATURE", label: "Reference temperature [K]", type: "number" as const, default: 293.15, unit: "K" };
const THERMAL = [THERMAL_EXPANSION, REFERENCE_TEMPERATURE];
const THICKNESS = { id: "THICKNESS", label: "Thickness [m]", type: "number" as const, default: 1.0, unit: "m" };
const CROSS_AREA = { id: "CROSS_AREA", label: "Cross area [m²]", type: "number" as const, default: 1.0, unit: "m²" };
const I22 = { id: "I22", label: "Bending inertia I22 [m⁴]", type: "number" as const, default: 1.0, unit: "m⁴" };
const I33 = { id: "I33", label: "Bending inertia I33 [m⁴]", type: "number" as const, default: 1.0, unit: "m⁴" };
const shearArea = (axis: string): FieldSpec => ({
  id: "AREA_EFFECTIVE_" + axis, type: "number", label: "Effective shear area " + axis + " [m²]", unit: "m²", default: 0,
  help: "Timoshenko only. Use Section Designer, or enter an effective area. Zero uses 5/6 A for rectangles or 0.9 A for circles."
});
const TORSIONAL_INERTIA = { id: "TORSIONAL_INERTIA", label: "Torsional inertia [m⁴]", type: "number" as const, default: 1.0, unit: "m⁴" };
const PRESTRESS = { id: "TRUSS_PRESTRESS_PK2", label: "Prestress [Pa]", type: "number" as const, default: 0, unit: "Pa" };
const NODAL_MASS = { id: "NODAL_MASS", label: "Point mass [kg]", type: "number" as const, default: 1.0, unit: "kg" };
/** A nodal stiffness/damping constant, one value per spatial direction (and moment). */
const nodalConstant = (id: string, label: string, unit?: string): FieldSpec => ({ id, label, type: "vector3", unit });

// Nonlinear solid response (ConstitutiveLawsApplication): GiD's curated set —
// the hyperelastic laws, the small/finite-strain plasticity and damage
// factories with their VonMises yield surface and plastic potential, the J2,
// plastic-damage and viscous laws.
const YIELD_STRESS = { id: "YIELD_STRESS", label: "Yield stress [Pa]", type: "number" as const, default: 1.0e6, unit: "Pa" };
const FRACTURE_ENERGY = { id: "FRACTURE_ENERGY", label: "Fracture energy [J/m²]", type: "number" as const, default: 100, unit: "J/m²" };
const HARDENING_CURVE = { id: "HARDENING_CURVE", label: "Hardening curve", type: "int" as const, default: 0 };
const MAXIMUM_STRESS_POSITION = { id: "MAXIMUM_STRESS_POSITION", label: "Peak stress position", type: "number" as const, default: 0.3 };
const MAXIMUM_STRESS = { id: "MAXIMUM_STRESS", label: "Peak stress [Pa]", type: "number" as const, default: 2.0e6, unit: "Pa" };
const KINEMATIC_HARDENING_TYPE = { id: "KINEMATIC_HARDENING_TYPE", label: "Kinematic hardening type", type: "int" as const, default: 0 };
const KINEMATIC_PLASTICITY_PARAMETERS = {
  id: "KINEMATIC_PLASTICITY_PARAMETERS", label: "Kinematic hardening parameters",
  type: "vector3" as const, default: [1.0e9, 0.0, 0.0],
};
const SOFTENING_TYPE = { id: "SOFTENING_TYPE", label: "Softening type", type: "int" as const, default: 0 };
const REFERENCE_HARDENING_MODULUS = { id: "REFERENCE_HARDENING_MODULUS", label: "Reference hardening modulus", type: "number" as const, default: 1.0 };
const ISOTROPIC_HARDENING_MODULUS = { id: "ISOTROPIC_HARDENING_MODULUS", label: "Isotropic hardening modulus", type: "number" as const, default: 0.12924 };
const INFINITY_HARDENING_MODULUS = { id: "INFINITY_HARDENING_MODULUS", label: "Saturation hardening modulus", type: "number" as const, default: 0.0 };
const HARDENING_EXPONENT = { id: "HARDENING_EXPONENT", label: "Hardening exponent", type: "number" as const, default: 1.0 };
const VISCOUS_PARAMETER = { id: "VISCOUS_PARAMETER", label: "Viscous parameter", type: "number" as const, default: 0.15 };
const DELAY_TIME = { id: "DELAY_TIME", label: "Delay time [s]", type: "number" as const, default: 100, unit: "s" };
const PLASTIC = [DENSITY, YOUNG, POISSON, YIELD_STRESS, FRACTURE_ENERGY, HARDENING_CURVE, MAXIMUM_STRESS_POSITION, MAXIMUM_STRESS];
const KINEMATIC = [...PLASTIC, KINEMATIC_HARDENING_TYPE, KINEMATIC_PLASTICITY_PARAMETERS];
const DAMAGE = [DENSITY, YOUNG, POISSON, YIELD_STRESS, FRACTURE_ENERGY, SOFTENING_TYPE];
const J2 = [DENSITY, YOUNG, POISSON, { ...YIELD_STRESS, default: 5.5e6 }, REFERENCE_HARDENING_MODULUS, ISOTROPIC_HARDENING_MODULUS, INFINITY_HARDENING_MODULUS, HARDENING_EXPONENT];
/** A factory row's fixed block keys: the VonMises yield surface and plastic potential GiD curates. */
const vonMises = (law_type: string) => ({ law_type, yield_surface: "VonMises", plastic_potential: "VonMises" });

const asVec3 = (v: JsonValue | undefined, dflt = [0, 0, 0]): number[] =>
  Array.isArray(v) && v.length === 3 ? (v as number[]) : dflt;

const norm3 = (v: number[]): number => Math.hypot(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);

/** Fields of the moving-load condition, shared with the generate-time direction check. */
const MOVING_LOAD_FIELDS: FieldSpec[] = [
  { id: "modulus", label: "Modulus [N]", type: "number", default: 0 },
  { id: "direction", label: "Direction", type: "vector3", default: [0, 0, -1] },
  // `SetMovingLoadProcess` documents velocity as "a double or a function of
  // time, written as a string"; its `load` vector is composed here from the
  // numeric modulus and direction, so only the velocity takes a function.
  { id: "velocity", label: "Velocity [m/s]", type: "number", default: 1, temporal: true },
  { id: "motionDirection", label: "Motion direction", type: "vector3", default: [1, 0, 0] },
  { id: "origin", label: "Origin [m]", type: "vector3", default: [0, 0, 0] },
  {
    id: "motionType",
    label: "Motion type",
    type: "enum",
    default: "base",
    options: [{ value: "base", label: "Base" }, { value: "total", label: "Total" }],
  },
];

/** A moving-load field value with the field default merged (assignments need not carry it). */
const movingValue = (a: Assignment, id: string): JsonValue =>
  a.values[id] ?? MOVING_LOAD_FIELDS.find((f) => f.id === id)?.default ?? null;

/**
 * Sibling suffix per load condition, shared with the `emit` specs: the
 * harmonic direct lists name the emitted siblings, not the assigned parts.
 */
const LOAD_SIBLING: Record<string, string> = { pointLoad: "PointLoad", imaginaryPointLoad: "ImaginaryPointLoad" };

/** Dotted model-part name of the sibling a load assignment's conditions were emitted into. */
const loadSibling = (ctx: GenContext, conditionId: string, smpPath: string): string =>
  dottedModelPart(ctx.modelPartName, siblingPathFor(smpPath, LOAD_SIBLING[conditionId]));

/**
 * The `SetMovingLoadProcess` entry for one moving-load assignment: the load is
 * the modulus along the normalized load direction (Kratos normalizes the
 * direction the same way), travelling along the motion direction from the
 * origin at the given velocity. It addresses the emitted sibling part, which
 * holds the `MovingLoadCondition` entities.
 */
function movingLoadProcess(cond: ConditionSpec, a: Assignment, ctx: GenContext): JsonObject {
  const modulus = asNum(movingValue(a, "modulus"), 0);
  const direction = asVec3(movingValue(a, "direction"), [0, 0, -1]);
  const n = norm3(direction);
  const unit = n < 1e-12 ? [0, 0, 0] : direction.map((x) => (x ?? 0) / n);
  return {
    python_module: "set_moving_load_process",
    kratos_module: "KratosMultiphysics.StructuralMechanicsApplication",
    process_name: "SetMovingLoadProcess",
    Parameters: {
      model_part_name: dottedModelPart(ctx.modelPartName, siblingPathFor(a.smpPath, cond.emit!.sibling)),
      variable_name: "POINT_LOAD",
      load: unit.map((x) => modulus * x),
      direction: asVec3(movingValue(a, "motionDirection"), [1, 0, 0]),
      // A function velocity passes through (Kratos takes "a double or a
      // function of time"); a number keeps the numeric form.
      velocity: (movingValue(a, "velocity") ?? 1) as JsonValue,
      origin: asVec3(movingValue(a, "origin")),
      motion_type: asStr(movingValue(a, "motionType"), "base"),
    },
  };
}

export const structural = defineProblemtype(
  {
    id: "structural",
    name: "Structural Mechanics",
    description: "Static / dynamic / eigenvalue / harmonic solid, beam, truss, shell, membrane and mass/spring mechanics (StructuralMechanicsApplication)",
    icon: "ptStructural",
    family: "solid",
    analysisStage:
      "KratosMultiphysics.StructuralMechanicsApplication.structural_mechanics_analysis",
    // The eigensolvers and the direct harmonic complex solve live in
    // LinearSolversApplication; the driver requires it for those analyses.
    applications: [
      { application: "LinearSolversApplication", when: { field: "solverType", equals: "eigen_value" } },
      {
        application: "LinearSolversApplication",
        when: [
          { field: "solverType", equals: "harmonic_analysis" },
          { field: "harmonicType", equals: "direct" },
        ],
      },
    ],
    modelPartName: "Structure",
    materialsFileName: "StructuralMaterials.json",
    domainSizes: [2, 3],
    sections: [
      {
        id: "problem",
        label: "Problem data",
        groups: [
          { id: "analysis", label: "Analysis", icon: "ptSolver" },
          { id: "time", label: "Time", icon: "ptTime" },
          { id: "nonlinear", label: "Non-linear iteration", icon: "ptSolver" },
          { id: "dynamic", label: "Dynamic damping", icon: "ptTime" },
          { id: "eigen", label: "Eigenvalue solver", icon: "ptSolver" },
          { id: "harmonic", label: "Harmonic analysis", icon: "ptSolver" },
          { id: "linear", label: "Linear solver", icon: "ptSolver", collapsed: true },
        ],
        fields: [
          {
            id: "solverType",
            label: "Analysis",
            type: "enum",
            default: "static",
            group: "analysis",
            options: [
              { value: "static", label: "Static" },
              { value: "dynamic", label: "Dynamic" },
              { value: "eigen_value", label: "Eigenvalues" },
              { value: "harmonic_analysis", label: "Harmonic" },
            ],
          },
          {
            id: "analysisType",
            label: "Linearity",
            type: "enum",
            default: "linear",
            group: "analysis",
            visibleWhen: STATIC_DYNAMIC_HARMONIC,
            options: [
              { value: "linear", label: "Linear" },
              { value: "non_linear", label: "Non-linear" },
            ],
          },
          {
            // Feeds meshNaming: the mdpa elements are renamed to this base
            // (structural has no solver-side element replacement).
            id: "elementBase",
            label: "Element formulation",
            type: "enum",
            default: "SmallDisplacementElement",
            group: "analysis",
            options: FORMULATIONS.map(({ value, label }) => ({ value, label })),
          },
          {
            id: "schemeType",
            label: "Scheme",
            type: "enum",
            default: "bossak",
            group: "analysis",
            visibleWhen: [DYNAMIC, IMPLICIT],
            options: [
              { value: "newmark", label: "Newmark" },
              { value: "bossak", label: "Bossak" },
            ],
            help: "Bossak damps high-frequency accelerations; Newmark does not.",
          },
          {
            id: "timeIntegration",
            label: "Time integration",
            type: "enum",
            default: "implicit",
            group: "analysis",
            visibleWhen: DYNAMIC,
            options: [
              { value: "implicit", label: "Implicit" },
              { value: "explicit", label: "Explicit" },
            ],
            help: "Explicit advances with central differences and no system solve; the step must resolve the shortest wave transit.",
          },
          {
            id: "explicitScheme",
            label: "Explicit scheme",
            type: "enum",
            default: "central_differences",
            group: "analysis",
            visibleWhen: [DYNAMIC, EXPLICIT],
            options: [
              { value: "central_differences", label: "Central differences" },
              { value: "multi_stage", label: "Multi-stage" },
            ],
          },
          {
            id: "harmonicType",
            label: "Harmonic analysis",
            type: "enum",
            default: "modal",
            group: "harmonic",
            visibleWhen: HARMONIC,
            options: [
              { value: "modal", label: "Modal (superposition)" },
              { value: "direct", label: "Direct (complex solve)" },
            ],
            help: "Modal superposes the eigenmodes for the steady-state response; direct solves the complex system at each frequency and needs a real load list.",
          },
          {
            id: "harmonicDamping",
            label: "Use effective material damping",
            type: "bool",
            default: false,
            group: "harmonic",
            visibleWhen: [HARMONIC, MODAL],
          },
          {
            id: "harmonicAssembleDamping",
            label: "Assemble damping matrix",
            type: "bool",
            default: false,
            group: "harmonic",
            visibleWhen: [HARMONIC, DIRECT],
          },
          { id: "startTime", label: "Start time", type: "number", default: 0, group: "time", unit: "s" },
          { id: "timeStep", label: "Time step", type: "number", default: 0.1, group: "time", min: 0, unit: "s" },
          { id: "endTime", label: "End time", type: "number", default: 1.0, group: "time", unit: "s" },
          {
            id: "timeStepTable",
            label: "Time-step table",
            type: "number",
            default: 0,
            group: "time",
            visibleWhen: [DYNAMIC],
            table: true,
            solverTable: true,
            unit: "s",
            help: "Pairs of time and step (t,dt; …), written as the solver's time_step_table: the step shrinks (or grows) as the run passes each time. Replaces the fixed time step above while set — use that for a constant step. Rows must strictly increase in t with dt > 0.",
          },
          {
            id: "loadSteps",
            label: "Load steps",
            type: "int",
            default: 0,
            min: 0,
            group: "nonlinear",
            visibleWhen: [NONLINEAR, { field: "solverType", equals: "static" }],
            help: "Raise every load and prescribed movement from zero to its full value in this many equal steps, instead of all at once. 0 or 1 applies them at once.",
          },
          {
            id: "convergenceCriterion",
            label: "Convergence criterion",
            type: "enum",
            default: "residual_criterion",
            group: "nonlinear",
            visibleWhen: [NONLINEAR, NOT_EIGEN],
            options: [
              { value: "residual_criterion", label: "Residual" },
              { value: "displacement_criterion", label: "Displacement" },
              { value: "and_criterion", label: "Residual and displacement" },
              { value: "or_criterion", label: "Residual or displacement" },
            ],
          },
          { id: "residualRelTol", label: "Residual rel. tol.", type: "number", default: 1e-4, min: 0, group: "nonlinear", visibleWhen: [NONLINEAR, RESIDUAL] },
          { id: "residualAbsTol", label: "Residual abs. tol.", type: "number", default: 1e-9, min: 0, group: "nonlinear", visibleWhen: [NONLINEAR, RESIDUAL] },
          { id: "displacementRelTol", label: "Displacement rel. tol.", type: "number", default: 1e-4, min: 0, group: "nonlinear", visibleWhen: [NONLINEAR, DISPLACEMENT] },
          { id: "displacementAbsTol", label: "Displacement abs. tol.", type: "number", default: 1e-9, min: 0, group: "nonlinear", visibleWhen: [NONLINEAR, DISPLACEMENT] },
          { id: "maxIteration", label: "Max iterations", type: "int", default: 10, min: 1, group: "nonlinear", visibleWhen: NONLINEAR },
          { id: "lineSearch", label: "Line search", type: "bool", default: false, group: "nonlinear", visibleWhen: NONLINEAR },
          { id: "useOldStiffness", label: "Use old stiffness in first iteration", type: "bool", default: false, group: "nonlinear", visibleWhen: NONLINEAR },
          { id: "rayleighAlpha", label: "Rayleigh α (mass)", type: "number", default: 0, min: 0, group: "dynamic", visibleWhen: RAYLEIGH_DAMPING },
          { id: "rayleighBeta", label: "Rayleigh β (stiffness)", type: "number", default: 0, min: 0, group: "dynamic", visibleWhen: RAYLEIGH_DAMPING },
          { id: "eigenCount", label: "Number of eigenvalues", type: "int", default: 5, min: 1, group: "eigen", visibleWhen: EIGEN },
          { id: "eigenMaxIteration", label: "Max iterations", type: "int", default: 1000, min: 1, group: "eigen", visibleWhen: EIGEN },
          { id: "eigenTolerance", label: "Tolerance", type: "number", default: 1e-6, min: 0, group: "eigen", visibleWhen: EIGEN },
          {
            id: "eigenSolver",
            label: "Eigensolver",
            type: "enum",
            default: "eigen_eigensystem",
            group: "eigen",
            visibleWhen: EIGEN,
            options: [
              { value: "eigen_eigensystem", label: "Eigensystem (Spectra shift-invert)" },
              { value: "spectra_sym_g_eigs_shift", label: "Spectra shift-invert" },
              { value: "dense_eigensolver", label: "Dense" },
              { value: "power_iteration_eigenvalue_solver", label: "Power iteration" },
              { value: "power_iteration_highest_eigenvalue_solver", label: "Power iteration (highest)" },
            ],
            help: "All but the dense solver need LinearSolversApplication, which the driver then requires.",
          },
          { id: "eigenShift", label: "Shift σ (ω² units)", type: "number", default: 1000000, min: 0, group: "eigen", visibleWhen: { field: "eigenSolver", equals: "spectra_sym_g_eigs_shift" }, help: "Shift-invert shift for the Spectra shift solver, in eigenvalue (ω²) units. Keep it well below the first elastic eigenvalue; a free-free body needs σ > 0 because its stiffness is singular at σ = 0." },
          { id: "eigenModalDecomposition", label: "Compute modal decomposition", type: "bool", default: false, group: "eigen", visibleWhen: EIGEN },
          { id: "eigenNormalizeEigenvectors", label: "Normalize eigenvectors with mass matrix", type: "bool", default: false, group: "eigen", visibleWhen: EIGEN },
          ...linearSolverFields("linear").map((f) => ({ ...f, visibleWhen: f.visibleWhen ? [NOT_EIGEN, f.visibleWhen as never] : NOT_EIGEN })),
          { id: "echoLevel", label: "Echo level", type: "int", default: 1, min: 0, max: 3, advanced: true },
        ],
      },
    ],
    partsCondition: "parts",
    meshNaming: {
      elements: { field: "elementBase", names: STRUCTURAL_ELEMENT_NAMES },
      conditions: { 2: "LineLoadCondition", 3: "SurfaceLoadCondition" },
    },
    conditions: [
      {
        id: "parts",
        label: "Body / Parts",
        list: "list_other_processes",
        target: "volume",
        fields: [],
        processTemplate: {},
        help: "Marks a SubModelPart as computing domain; assign a material to it.",
      },
      vectorConstraint("DISPLACEMENT", { id: "displacement", label: "Displacement", unit: "m", icon: "ptConstraint" }),
      vectorConstraint("ROTATION", {
        id: "rotation",
        label: "Rotation",
        unit: "rad",
        icon: "ptConstraint",
        help: "Rotational DOFs: beam elements.",
      }),
      scalarConstraint("PRESSURE", {
        id: "pressure",
        label: "Pressure",
        unit: "Pa",
        icon: "ptConstraint",
        help: "Nodal pressure for mixed (u-p) formulations.",
      }),
      scalarConstraint("VOLUMETRIC_STRAIN", {
        id: "volumetricStrain",
        label: "Volumetric strain",
        icon: "ptConstraint",
        help: "For the mixed u-εvol formulation.",
      }),
      vectorConstraint("VELOCITY", {
        id: "initialVelocity",
        label: "Initial velocity",
        unit: "m/s",
        category: "initial",
        icon: "ptInitial",
        interval: INITIAL,
        fixed: false,
        help: "Dynamic analysis: velocity at the first step only.",
      }),
      vectorConstraint("ACCELERATION", {
        id: "initialAcceleration",
        label: "Initial acceleration",
        unit: "m/s²",
        category: "initial",
        icon: "ptInitial",
        interval: INITIAL,
        fixed: false,
        help: "Dynamic analysis: acceleration at the first step only.",
      }),
      vectorConstraint("ANGULAR_VELOCITY", {
        id: "angularVelocity",
        label: "Angular velocity",
        unit: "rad/s",
        category: "initial",
        icon: "ptInitial",
        interval: INITIAL,
        fixed: false,
      }),
      vectorConstraint("ANGULAR_ACCELERATION", {
        id: "angularAcceleration",
        label: "Angular acceleration",
        unit: "rad/s²",
        category: "initial",
        icon: "ptInitial",
        interval: INITIAL,
        fixed: false,
      }),
      scalarConstraint("TEMPERATURE", {
        id: "temperature",
        label: "Temperature",
        unit: "K",
        dflt: 293.15,
        category: "initial",
        icon: "ptInitial",
        interval: INITIAL,
        fixed: false,
        help: "Nodal temperature for the thermal laws (roadmap item 68): a constant, or from field of a thermal result. Read at the Gauss points; the law adds α·(T − T_ref) thermal strain.",
      }),
      {
        id: "spring",
        label: "Spring",
        list: "loads_process_list",
        target: "nodes",
        category: "loads",
        icon: "ptLoad",
        noProcess: true,
        fields: [
          { id: "stiffness", label: "Stiffness [N/m]", type: "vector3", default: [0, 0, 1000] },
          { id: "damping", label: "Damping ratio", type: "vector3", default: [0, 0, 0] },
          { id: "rotationalStiffness", label: "Rotational stiffness [N·m/rad]", type: "vector3", default: [0, 0, 0] },
          { id: "rotationalDamping", label: "Rotational damping ratio", type: "vector3", default: [0, 0, 0] },
          { id: "partnerPart", label: "Partner part (blank = ground)", type: "smp" },
        ],
        processTemplate: {},
        help: "SpringDamper elements from this part's nodes to the partner part's nodes (by order), or to a fixed ground node when no partner is named (roadmap item 95). Emitted into the case mesh as a sibling part.",
      },
      {
        id: "pointMass",
        label: "Point mass",
        list: "loads_process_list",
        target: "nodes",
        category: "loads",
        icon: "ptLoad",
        noProcess: true,
        fields: [
          { id: "mass", label: "Mass per node [kg]", type: "number", default: 1, unit: "kg" },
          { id: "inertia", label: "Rotational inertia [kg·m²]", type: "number", default: 0, unit: "kg·m²" },
        ],
        processTemplate: {},
        help: "NodalConcentrated elements on this part's nodes with NODAL_MASS (roadmap item 95). Emitted into the case mesh as a sibling part.",
      },
      {
        id: "rigidLink",
        label: "Rigid link",
        list: "constraints_process_list",
        target: "nodes",
        category: "constraints",
        icon: "ptConstraint",
        noProcess: true,
        fields: [{ id: "masterPart", label: "Master part", type: "smp" }],
        processTemplate: {},
        help: "Each node of this part follows the master part's node (same order) through LinearMasterSlaveConstraint rows — displacement, plus rotation when the formulation carries ROTATION dofs (roadmap item 95). The master part must differ from this part.",
      },
      {
        id: "cyclicLink",
        label: "Cyclic symmetry",
        list: "constraints_process_list",
        target: "nodes",
        category: "constraints",
        icon: "ptConstraint",
        noProcess: true,
        fields: [
          { id: "masterPart", label: "Master part", type: "smp" },
          {
            id: "axis",
            label: "Rotation axis",
            type: "enum",
            default: "z",
            options: [
              { value: "x", label: "X" },
              { value: "y", label: "Y" },
              { value: "z", label: "Z" },
            ],
          },
          { id: "angle", label: "Sector angle [deg]", type: "number", default: 90, unit: "°" },
          { id: "tolerance", label: "Pairing tolerance [m]", type: "number", default: 0, unit: "m" },
        ],
        processTemplate: {},
        help: "Ties this cut face to the master cut rotated by the sector angle about the axis (360/count for equal sectors): u_slave = R·u_master through LinearMasterSlaveConstraint rows (roadmap item 99). Nodes pair by rotated position; an unmatched node refuses the link. Pair with the Sector repeat view to see the full ring.",
      },
      {
        id: "centrifugal",
        label: "Centrifugal load",
        list: "loads_process_list",
        target: "volume",
        category: "loads",
        icon: "ptGravity",
        fields: [
          {
            id: "axis",
            label: "Rotation axis",
            type: "enum",
            default: "z",
            options: [
              { value: "x", label: "X" },
              { value: "y", label: "Y" },
              { value: "z", label: "Z" },
            ],
          },
          { id: "omega", label: "Angular velocity [rad/s]", type: "number", default: 0, unit: "rad/s" },
        ],
        processTemplate: {
          python_module: "assign_vector_variable_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignVectorVariableProcess",
          Parameters: {
            model_part_name: "$path",
            variable_name: "VOLUME_ACCELERATION",
            interval: [0, "End"],
            constrained: [false, false, false],
            value: [0, 0, 0],
          },
        },
        help: "Rotating-frame body acceleration ω²·r about the chosen axis through the origin (roadmap item 98): written as per-component Kratos functions of x/y/z on VOLUME_ACCELERATION.",
      },
      {
        id: "baseExcitation",
        label: "Base excitation (shake table)",
        list: "loads_process_list",
        target: "nodes",
        category: "loads",
        icon: "ptLoad",
        noProcess: true,
        fields: [
          {
            id: "axis",
            label: "Shaking axis",
            type: "enum",
            default: "z",
            options: [
              { value: "x", label: "X" },
              { value: "y", label: "Y" },
              { value: "z", label: "Z" },
            ],
          },
          { id: "amplitude", label: "Amplitude", type: "number", default: 0.5, min: 0 },
          {
            id: "amplitudeUnit",
            label: "Amplitude unit",
            type: "enum",
            default: "g",
            options: [
              { value: "g", label: "g" },
              { value: "ms2", label: "m/s²" },
            ],
          },
          { id: "frequencyMin", label: "Frequency min [Hz]", type: "number", default: 0, min: 0 },
          { id: "frequencyMax", label: "Frequency max [Hz]", type: "number", default: 50, min: 0 },
          { id: "frequencyPoints", label: "Frequency points", type: "int", default: 51, min: 2 },
          { id: "density", label: "Density override [kg/m³] (0 = Properties)", type: "number", default: 0, min: 0 },
        ],
        processTemplate: {},
        help: "Equivalent inertial load −m·a on this (support) part for a harmonic sweep (roadmap item 110): per-node lumped masses × amplitude written as POINT_LOAD NodalData on an emitted sibling, and the frequency range becomes the sweep's time stepping (modal harmonic reads TIME as frequency). Needs harmonic analysis and a density (Properties or the override).",
      },
      vectorByDirection("VOLUME_ACCELERATION", {
        id: "selfWeight",
        label: "Self weight",
        unit: "m/s²",
        dflt: 9.81,
        icon: "ptGravity",
      }),
      vectorLoadOnConditions("POINT_LOAD", {
        id: "pointLoad",
        label: "Point load",
        unit: "N",
        target: "nodes",
        icon: "ptLoad",
        emit: {
          sibling: LOAD_SIBLING.pointLoad,
          source: "nodes",
          family: "point",
          formulationField: "elementBase",
          axisymmetricPoint: "AxisymPointLoadCondition2D1N",
        },
      }),
      vectorLoadOnConditions("POINT_MOMENT", {
        id: "pointMoment",
        label: "Point moment",
        unit: "N·m",
        target: "nodes",
        icon: "ptLoad",
        help: "3D only.",
        emit: { sibling: "PointMoment", source: "nodes", family: "moment" },
      }),
      vectorLoadOnConditions("POINT_LOAD_IMAGINARY", {
        id: "imaginaryPointLoad",
        label: "Imaginary point load",
        unit: "N",
        target: "nodes",
        icon: "ptLoad",
        help: "Direct harmonic analysis: the imaginary part of a point load.",
        emit: {
          sibling: LOAD_SIBLING.imaginaryPointLoad,
          source: "nodes",
          family: "point",
          formulationField: "elementBase",
          pointName: "ImaginaryPointLoadCondition",
        },
      }),
      {
        id: "movingLoad",
        label: "Moving load",
        list: "loads_process_list",
        target: "surface",
        category: "loads",
        icon: "ptLoad",
        help: "A load travelling along the part's line entities (bridge traffic): the lines are re-emitted as MovingLoadCondition blocks in a sibling part.",
        fields: MOVING_LOAD_FIELDS,
        processTemplate: {
          python_module: "set_moving_load_process",
          kratos_module: "KratosMultiphysics.StructuralMechanicsApplication",
          process_name: "SetMovingLoadProcess",
          Parameters: { model_part_name: "$path", variable_name: "POINT_LOAD" },
        },
        emit: { sibling: "MovingLoad", source: "lines", family: "moving" },
      },
      vectorLoadOnConditions("LINE_LOAD", {
        id: "lineLoad",
        label: "Line load",
        unit: "N/m",
        target: "surface",
        icon: "ptLoad",
        totalMode: true,
      }),
      vectorLoadOnConditions("SURFACE_LOAD", {
        id: "surfaceLoad",
        label: "Surface load",
        unit: "N/m²",
        target: "surface",
        icon: "ptLoad",
        help: "3D only.",
        totalMode: true,
      }),
      {
        id: "remoteLoad",
        label: "Remote force and moment",
        list: "loads_process_list",
        target: "surface",
        category: "loads",
        icon: "ptLoad",
        help: "A force and moment acting at a point, spread over the face as a linearly varying load with the same resultant. The face stays free to deform. 3D only.",
        fields: [
          { id: "point", label: "Point", type: "vector3", default: [0, 0, 0] },
          { id: "force", label: "Force [N]", type: "vector3", default: [0, 0, 0] },
          { id: "moment", label: "Moment [N·m]", type: "vector3", default: [0, 0, 0] },
        ],
        processTemplate: {
          python_module: "assign_vector_variable_to_conditions_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignVectorVariableToConditionsProcess",
          Parameters: { model_part_name: "$path", variable_name: "SURFACE_LOAD", interval: [0.0, "End"] },
        },
      },
      {
        id: "bearingLoad",
        label: "Bearing load",
        list: "loads_process_list",
        target: "surface",
        category: "loads",
        icon: "ptLoad",
        help: "A force a bearing or pin puts on a cylinder: a pressure with a cosine distribution over the loaded half. The cylinder's axis and radius are fitted from the part. 3D only.",
        fields: [
          { id: "force", label: "Force [N]", type: "vector3", default: [0, 0, 0] },
          { id: "seat", label: "Cylinder", type: "enum", default: "hole", options: [{ value: "hole", label: "Hole (bearing or pin inside)" }, { value: "shaft", label: "Shaft (bearing around)" }] },
        ],
        processTemplate: {
          python_module: "assign_vector_variable_to_conditions_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignVectorVariableToConditionsProcess",
          Parameters: { model_part_name: "$path", variable_name: "SURFACE_LOAD", interval: [0.0, "End"] },
        },
      },
      {
        id: "gearLoad",
        label: "Gear load",
        list: "loads_process_list",
        target: "surface",
        category: "loads",
        icon: "ptLoad",
        help: "The force and torque a gear puts on the shaft surface it is assigned to. 3D only.",
        fields: [
          { id: "diameter", label: "Pitch diameter [m]", type: "number", default: 0.1 },
          { id: "torque", label: "Torque on the shaft [N·m]", type: "number", default: 0 },
          { id: "pressureAngle", label: "Pressure angle [deg]", type: "number", default: 20 },
          { id: "meshDirection", label: "Direction from the axis to the mesh point", type: "vector3", default: [0, 1, 0] },
        ],
        processTemplate: {
          python_module: "assign_vector_variable_to_conditions_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignVectorVariableToConditionsProcess",
          Parameters: { model_part_name: "$path", variable_name: "SURFACE_LOAD", interval: [0.0, "End"] },
        },
      },
      {
        id: "beltLoad",
        label: "Belt load",
        list: "loads_process_list",
        target: "surface",
        category: "loads",
        icon: "ptLoad",
        help: "The force and torque a belt puts on the shaft surface its pulley is assigned to. A positive torque sense turns the shaft about the axis, counted along its largest global component. 3D only.",
        fields: [
          { id: "diameter", label: "This pulley's diameter [m]", type: "number", default: 0.1 },
          { id: "otherDiameter", label: "Other pulley's diameter [m]", type: "number", default: 0.1 },
          { id: "centreDistance", label: "Centre distance [m]", type: "number", default: 0.5 },
          { id: "towards", label: "Direction to the other pulley", type: "vector3", default: [0, 1, 0] },
          { id: "tightTension", label: "Tight side tension [N]", type: "number", default: 0 },
          { id: "slackTension", label: "Slack side tension [N]", type: "number", default: 0 },
          { id: "torqueSense", label: "Torque sense", type: "enum", default: "positive", options: [{ value: "positive", label: "Positive" }, { value: "negative", label: "Negative" }] },
        ],
        processTemplate: {
          python_module: "assign_vector_variable_to_conditions_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignVectorVariableToConditionsProcess",
          Parameters: { model_part_name: "$path", variable_name: "SURFACE_LOAD", interval: [0.0, "End"] },
        },
      },
      scalarOnConditions("POSITIVE_FACE_PRESSURE", {
        id: "surfacePressure",
        label: "Surface pressure",
        unit: "Pa",
        icon: "ptLoad",
        help: "Pressure on boundary faces (3D) or lines (2D).",
      }),
    ],
    materialLaws: [
      // The constitutive law must fit the element family that reads it: a beam
      // calls a beam law with beam kinematics, a truss a 1D law, a shell and a
      // membrane their own plane response. `when` offers a law only for the
      // formulations it fits, and Generate refuses an assignment left on one of
      // another family, so a section force is never computed from a law that
      // means something else.
      { id: "linear_elastic_3d", name: "LinearElastic3DLaw", domainSize: 3, group: "Elastic",
        when: forFormulations(...ofKind("solid")), variables: ELASTIC },
      { id: "linear_elastic_plane_strain", name: "LinearElasticPlaneStrain2DLaw", domainSize: 2, group: "Elastic",
        when: forFormulations(...ofKind("solid")), variables: [...ELASTIC, THICKNESS] },
      { id: "linear_elastic_plane_stress", name: "LinearElasticPlaneStress2DLaw", domainSize: 2, group: "Elastic",
        when: forFormulations(...ofKind("solid"), ...PLANE_STRESS_SHELLS), variables: [...ELASTIC, THICKNESS] },
      { id: "linear_elastic_axisym", name: "LinearElasticAxisym2DLaw", domainSize: 2, group: "Elastic",
        when: forFormulations(...ofKind("axisym")), variables: ELASTIC },
      { id: "thermal_elastic_3d", name: "ThermalElasticIsotropic3D", domainSize: 3, group: "Thermal",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: [...ELASTIC, ...THERMAL] },
      { id: "thermal_plane_strain", name: "ThermalLinearPlaneStrain", domainSize: 2, group: "Thermal",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: [...ELASTIC, THICKNESS, ...THERMAL] },
      { id: "thermal_plane_stress", name: "ThermalLinearPlaneStress", domainSize: 2, group: "Thermal",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid"), ...PLANE_STRESS_SHELLS), variables: [...ELASTIC, THICKNESS, ...THERMAL] },
      { id: "beam_2d", name: "BeamConstitutiveLaw", domainSize: 2, group: "Beam",
        when: forFormulations(...ofKind("beam")), variables: [...ELASTIC, ...SECTION_FIELDS, shearArea("Y"), ...[CROSS_AREA, I33].map(typedSectionField)] },
      { id: "beam_3d", name: "BeamConstitutiveLaw", domainSize: 3, group: "Beam",
        when: forFormulations(...ofKind("beam")), variables: [...ELASTIC, ...SECTION_FIELDS, shearArea("Y"), shearArea("Z"), ...[CROSS_AREA, TORSIONAL_INERTIA, I22, I33].map(typedSectionField)] },
      { id: "truss", name: "TrussConstitutiveLaw", group: "Truss & cable",
        when: forFormulations(...ofKind("truss")), variables: [DENSITY, YOUNG, ...SECTION_FIELDS, typedSectionField(CROSS_AREA), PRESTRESS] },
      { id: "shell", name: "ReissnerMindlinShellElasticConstitutiveLaw", domainSize: 3, group: "Shell",
        when: forFormulations(...SECTION_SHELLS), variables: [...ELASTIC, THICKNESS] },
      { id: "membrane", name: "LinearElasticPlaneStress2DLaw", group: "Membrane",
        when: forFormulations(...ofKind("membrane")), variables: [...ELASTIC, THICKNESS] },
      { id: "laminate", name: "ThicknessIntegratedCompositeConstitutiveLaw", group: "Composite",
        application: "ConstitutiveLawsApplication",
        when: forFormulations(...SECTION_SHELLS), variables: [DENSITY, { id: "plies", label: "Plies: thickness,angle,E1,E2,nu12,G12 per row (; separated)", type: "string", default: "0.001,0,135000000000,10000000000,0.3,5000000000" }],
        laminate: { pliesField: "plies" } },
      { id: "hyperelastic_3d", name: "HyperElastic3DLaw", domainSize: 3, group: "Hyperelastic",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: ELASTIC },
      { id: "hyperelastic_plane_strain", name: "HyperElasticPlaneStrain2DLaw", domainSize: 2, group: "Hyperelastic",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: ELASTIC },
      { id: "kirchhoff_3d", name: "KirchhoffSaintVenant3DLaw", domainSize: 3, group: "Hyperelastic",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: ELASTIC },
      { id: "kirchhoff_plane_strain", name: "KirchhoffSaintVenantPlaneStrain2DLaw", domainSize: 2, group: "Hyperelastic",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: ELASTIC },
      { id: "kirchhoff_plane_stress", name: "KirchhoffSaintVenantPlaneStress2DLaw", domainSize: 2, group: "Hyperelastic",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid"), ...PLANE_STRESS_SHELLS), variables: [...ELASTIC, THICKNESS] },
      { id: "plasticity_iso_3d", name: "SmallStrainIsotropicPlasticityFactory", domainSize: 3, group: "Plasticity",
        application: "ConstitutiveLawsApplication", parameters: vonMises("3D"),
        when: forFormulations(...ofKind("solid")), variables: PLASTIC },
      { id: "plasticity_iso_plane_strain", name: "SmallStrainIsotropicPlasticityFactory", domainSize: 2, group: "Plasticity",
        application: "ConstitutiveLawsApplication", parameters: vonMises("PlaneStrain"),
        when: forFormulations(...ofKind("solid")), variables: PLASTIC },
      { id: "plasticity_iso_plane_stress", name: "SmallStrainIsotropicPlasticityFactory", domainSize: 2, group: "Plasticity",
        application: "ConstitutiveLawsApplication", parameters: vonMises("PlaneStress"),
        when: forFormulations(...ofKind("solid"), ...PLANE_STRESS_SHELLS), variables: [...PLASTIC, THICKNESS] },
      { id: "plasticity_kin_3d", name: "SmallStrainKinematicPlasticityFactory", domainSize: 3, group: "Plasticity",
        application: "ConstitutiveLawsApplication", parameters: vonMises("3D"),
        when: forFormulations(...ofKind("solid")), variables: KINEMATIC },
      { id: "plasticity_kin_plane_stress", name: "SmallStrainKinematicPlasticityFactory", domainSize: 2, group: "Plasticity",
        application: "ConstitutiveLawsApplication", parameters: vonMises("PlaneStress"),
        when: forFormulations(...ofKind("solid")), variables: [...KINEMATIC, THICKNESS] },
      { id: "plasticity_finite_iso_3d", name: "FiniteStrainIsotropicPlasticity3DVonMisesVonMises", domainSize: 3, group: "Plasticity",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: PLASTIC },
      { id: "plasticity_finite_iso_plane_stress", name: "FiniteStrainIsotropicPlasticityPlaneStressVonMisesVonMises", domainSize: 2, group: "Plasticity",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid"), ...PLANE_STRESS_SHELLS), variables: [...PLASTIC, THICKNESS] },
      { id: "plasticity_finite_kin_3d", name: "FiniteStrainKinematicPlasticity3DVonMisesVonMises", domainSize: 3, group: "Plasticity",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: KINEMATIC },
      { id: "plasticity_finite_kin_plane_stress", name: "FiniteStrainKinematicPlasticityPlaneStressVonMisesVonMises", domainSize: 2, group: "Plasticity",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid"), ...PLANE_STRESS_SHELLS), variables: [...KINEMATIC, THICKNESS] },
      { id: "plasticity_j2_3d", name: "SmallStrainJ2Plasticity3DLaw", domainSize: 3, group: "Plasticity",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: J2 },
      { id: "plasticity_j2_plane_strain", name: "SmallStrainJ2PlasticityPlaneStrain2DLaw", domainSize: 2, group: "Plasticity",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")), variables: J2 },
      { id: "damage_iso_3d", name: "SmallStrainIsotropicDamageFactory", domainSize: 3, group: "Damage",
        application: "ConstitutiveLawsApplication", parameters: vonMises("3D"),
        when: forFormulations(...ofKind("solid")), variables: DAMAGE },
      { id: "damage_iso_plane_strain", name: "SmallStrainIsotropicDamageFactory", domainSize: 2, group: "Damage",
        application: "ConstitutiveLawsApplication", parameters: vonMises("PlaneStrain"),
        when: forFormulations(...ofKind("solid")), variables: DAMAGE },
      { id: "damage_iso_plane_stress", name: "SmallStrainIsotropicDamageFactory", domainSize: 2, group: "Damage",
        application: "ConstitutiveLawsApplication", parameters: vonMises("PlaneStress"),
        when: forFormulations(...ofKind("solid")), variables: [...DAMAGE, THICKNESS] },
      { id: "damage_plastic_3d", name: "AssociativePlasticDamageModel3DVonMises", domainSize: 3, group: "Damage",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")),
        variables: [DENSITY, YOUNG, POISSON, YIELD_STRESS, FRACTURE_ENERGY, HARDENING_CURVE] },
      { id: "viscous_maxwell_3d", name: "ViscousGeneralizedMaxwell3D", domainSize: 3, group: "Viscous",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")),
        variables: [DENSITY, YOUNG, POISSON, VISCOUS_PARAMETER, DELAY_TIME] },
      { id: "viscous_kelvin_3d", name: "ViscousGeneralizedKelvin3D", domainSize: 3, group: "Viscous",
        application: "ConstitutiveLawsApplication", when: forFormulations(...ofKind("solid")),
        variables: [DENSITY, YOUNG, POISSON, { ...DELAY_TIME, default: 1.0 }] },
      // Discrete elements carry no constitutive response: these laws are their
      // properties (Kratos reads them off the material), so `name` stays empty.
      { id: "point_mass", name: "", group: "Discrete",
        when: forFormulations("NodalConcentratedElement", "NodalConcentratedDampedElement"),
        variables: [
          NODAL_MASS,
          nodalConstant("NODAL_INERTIA", "Rotational inertia [kg·m²]", "kg·m²"),
          nodalConstant("NODAL_DISPLACEMENT_STIFFNESS", "Spring stiffness [N/m]", "N/m"),
          nodalConstant("NODAL_DAMPING_RATIO", "Damper coefficient [N·s/m]", "N·s/m"),
        ] },
      { id: "spring", name: "", group: "Discrete",
        when: forFormulations("SpringDamperElement"),
        variables: [
          nodalConstant("NODAL_DISPLACEMENT_STIFFNESS", "Translational stiffness [N/m]", "N/m"),
          nodalConstant("NODAL_ROTATIONAL_STIFFNESS", "Rotational stiffness [N·m/rad]", "N·m/rad"),
          nodalConstant("NODAL_DAMPING_RATIO", "Translational damper [N·s/m]", "N·s/m"),
          nodalConstant("NODAL_ROTATIONAL_DAMPING_RATIO", "Rotational damper [N·m·s/rad]", "N·m·s/rad"),
        ] },
      { id: "bushing", name: "", group: "Discrete", domainSize: 3,
        when: forFormulations("BushingElement"),
        variables: [
          nodalConstant("NODAL_DISPLACEMENT_STIFFNESS", "Translational stiffness [N/m]", "N/m"),
          nodalConstant("NODAL_ROTATIONAL_STIFFNESS", "Rotational stiffness [N·m/rad]", "N·m/rad"),
        ] },
      { id: "line_mass", name: "", group: "Discrete", domainSize: 3,
        when: forFormulations("LineMassElement"), variables: [DENSITY, CROSS_AREA] },
      { id: "surface_mass", name: "", group: "Discrete", domainSize: 3,
        when: forFormulations("SurfaceMassElement"), variables: [DENSITY, THICKNESS] },
    ],
    output: { nodalDefaults: ["DISPLACEMENT", "REACTION"], gaussDefaults: ["VON_MISES_STRESS"] },
  },
  {
    mainScript: (ctx) => beamDriver(structuralMainKratosPy(ctx), ctx),
    solverSettings: (v, ctx) => {
      const type = asStr(v.solverType, "static");
      const dynamic = type === "dynamic";
      const eigen = type === "eigen_value";
      const harmonic = type === "harmonic_analysis";
      const harmonicType = asStr(v.harmonicType, "modal");
      const explicit = dynamic && asStr(v.timeIntegration, "implicit") === "explicit";
      const form = FORMULATIONS.find((f) => f.value === v.elementBase);
      const settings: JsonObject = {
        solver_type: eigen ? "eigen_value" : harmonic ? "harmonic_analysis" : dynamic ? "Dynamic" : "Static",
        model_part_name: ctx.modelPartName,
        domain_size: ctx.domainSize,
        echo_level: asNum(v.echoLevel, 1),
        model_import_settings: { input_type: "mdpa", input_filename: ctx.mdpaStem },
        material_import_settings: { materials_filename: ctx.materialsFileName },
        time_stepping: stepTableTimeStepping(v.timeStepTable, asNum(v.timeStep, 0.1)),
        // SpringDamperElement checks ROTATION DOFs on every node it touches,
        // even when only translational stiffness is set.
        rotation_dofs: form?.rotation === true || ctx.assignments.some((a) => a.conditionId === "spring"),
      };
      if (form?.strain) settings.strain_dofs = true;
      if (form?.volumetricStrain) settings.volumetric_strain_dofs = true;
      if (eigen) {
        // Per-solver keys: Kratos validates eigensolver_settings against each
        // solver's defaults and rejects unknown keys outright. The dense
        // solver accepts only solver_type/echo_level; the shift solver
        // rejects tolerance but takes the shift; the iterative solvers take
        // the full set. (Verified against LinearSolversApplication 10.4.3.)
        const eigenSolver = asStr(v.eigenSolver, "eigen_eigensystem");
        settings.eigensolver_settings =
          eigenSolver === "dense_eigensolver"
            ? { solver_type: eigenSolver, echo_level: 1 }
            : eigenSolver === "spectra_sym_g_eigs_shift"
              ? {
                  solver_type: eigenSolver,
                  max_iteration: asNum(v.eigenMaxIteration, 1000),
                  number_of_eigenvalues: asNum(v.eigenCount, 5),
                  echo_level: 1,
                  shift: asNum(v.eigenShift, 1000000),
                }
              : {
                  solver_type: eigenSolver,
                  max_iteration: asNum(v.eigenMaxIteration, 1000),
                  tolerance: asNum(v.eigenTolerance, 1e-6),
                  number_of_eigenvalues: asNum(v.eigenCount, 5),
                  echo_level: 1,
                };
        settings.compute_modal_decomposition = asBool(v.eigenModalDecomposition, false);
        settings.normalize_eigenvectors_with_mass_matrix = asBool(v.eigenNormalizeEigenvectors, false);
        settings.builder_and_solver_settings = { use_block_builder: false };
        return settings;
      }
      if (harmonic) {
        settings.harmonic_analysis_type = harmonicType;
        if (harmonicType === "modal") {
          settings.modal_harmonic_analysis_settings = {
            use_effective_material_damping: asBool(v.harmonicDamping, false),
          };
        } else {
          settings.direct_harmonic_analysis_settings = {
            assemble_damping_matrix: asBool(v.harmonicAssembleDamping, false),
            real_load_sub_model_part_list: ctx.assignments
              .filter((a) => a.conditionId === "pointLoad")
              .map((a) => loadSibling(ctx, a.conditionId, a.smpPath)),
            imaginary_load_sub_model_part_list: ctx.assignments
              .filter((a) => a.conditionId === "imaginaryPointLoad")
              .map((a) => loadSibling(ctx, a.conditionId, a.smpPath)),
            complex_linear_solver_settings: { solver_type: "pardiso_lu_complex" },
          };
        }
        return settings;
      }
      const nonLinear = v.elementBase === "NonLinearTimoshenkoBeamElement" || asStr(v.analysisType, "linear") === "non_linear";
      settings.analysis_type = nonLinear ? "non_linear" : "linear";
      if (dynamic) {
        settings.time_integration_method = explicit ? "explicit" : "implicit";
        settings.scheme_type = explicit
          ? asStr(v.explicitScheme, "central_differences")
          : asStr(v.schemeType, "bossak");
        settings.rayleigh_alpha = asNum(v.rayleighAlpha, 0);
        settings.rayleigh_beta = asNum(v.rayleighBeta, 0);
      }
      if (nonLinear) {
        const criterion = asStr(v.convergenceCriterion, "residual_criterion");
        settings.convergence_criterion = criterion;
        if (criterion !== "displacement_criterion") {
          settings.residual_relative_tolerance = asNum(v.residualRelTol, 1e-4);
          settings.residual_absolute_tolerance = asNum(v.residualAbsTol, 1e-9);
        }
        if (criterion !== "residual_criterion") {
          settings.displacement_relative_tolerance = asNum(v.displacementRelTol, 1e-4);
          settings.displacement_absolute_tolerance = asNum(v.displacementAbsTol, 1e-9);
        }
        settings.max_iteration = asNum(v.maxIteration, 10);
        settings.line_search = asBool(v.lineSearch, false);
        settings.use_old_stiffness_in_first_iteration = asBool(v.useOldStiffness, false);
      }
      const linear = linearSolverSettings(v);
      if (linear) settings.linear_solver_settings = linear;
      return settings;
    },
    materialProperties: (ctx, assignment, variables) => {
      // The modal harmonic strategy reads its damping from the model part's
      // Properties (SYSTEM_DAMPING_RATIO, RAYLEIGH_ALPHA/BETA), not from the
      // solver settings — the problem's Rayleigh fields land here, and a
      // per-material SYSTEM_DAMPING_RATIO value passes through for the
      // effective-material-damping route.
      const ra = asNum(ctx.values.rayleighAlpha, 0);
      const rb = asNum(ctx.values.rayleighBeta, 0);
      // Both keys together: the modal strategy reads the pair only when the
      // properties object carries RAYLEIGH_ALPHA *and* RAYLEIGH_BETA.
      if (ra > 0 || rb > 0) {
        variables.RAYLEIGH_ALPHA = Number.isFinite(ra) && ra > 0 ? ra : 0;
        variables.RAYLEIGH_BETA = Number.isFinite(rb) && rb > 0 ? rb : 0;
      }
      const sd = assignment.values.SYSTEM_DAMPING_RATIO;
      if (typeof sd === "number" && Number.isFinite(sd)) variables.SYSTEM_DAMPING_RATIO = sd;
    },
    postProcess: (pp, ctx) => {
      // Discrete element constants (roadmap item 95): Kratos reads
      // NODAL_DISPLACEMENT_STIFFNESS / NODAL_MASS off each element's data, not
      // its Properties, so assign them to the emitted siblings through the
      // element processes the solver runs before assembly.
      const processLists = pp.processes as JsonObject | undefined;
      const other = processLists && Array.isArray(processLists.list_other_processes)
        ? (processLists.list_other_processes as JsonValue[])
        : undefined;
      const assignElements = (smpPath: string, variable: string, value: JsonValue, vector: boolean): void => {
        if (!other || !ctx.subModelParts.includes(smpPath)) return;
        other.push({
          python_module: vector ? "assign_vector_variable_to_elements_process" : "assign_scalar_variable_to_elements_process",
          kratos_module: "KratosMultiphysics",
          process_name: vector ? "AssignVectorVariableToElementProcess" : "AssignScalarVariableToElementsProcess",
          Parameters: {
            model_part_name: dottedModelPart(ctx.modelPartName, smpPath),
            variable_name: variable,
            value,
            interval: [0, "End"],
          },
        });
      };
      for (const a of ctx.assignments) {
        if (a.conditionId === "spring") {
          const sibling = siblingPathFor(a.smpPath, "Spring");
          const stiffness = asVec3(a.values.stiffness);
          if (stiffness.some((v) => v !== 0)) assignElements(sibling, "NODAL_DISPLACEMENT_STIFFNESS", stiffness, true);
          const damping = asVec3(a.values.damping);
          if (damping.some((v) => v !== 0)) assignElements(sibling, "NODAL_DAMPING_RATIO", damping, true);
          const rotational = asVec3(a.values.rotationalStiffness);
          if (rotational.some((v) => v !== 0)) assignElements(sibling, "NODAL_ROTATIONAL_STIFFNESS", rotational, true);
          const rotationalDamping = asVec3(a.values.rotationalDamping);
          if (rotationalDamping.some((v) => v !== 0)) assignElements(sibling, "NODAL_ROTATIONAL_DAMPING_RATIO", rotationalDamping, true);
        } else if (a.conditionId === "pointMass") {
          const sibling = siblingPathFor(a.smpPath, "PointMass");
          const mass = asNum(a.values.mass, 0);
          if (mass !== undefined && mass > 0) assignElements(sibling, "NODAL_MASS", mass, false);
        }
      }
      // Base-excitation sweep (roadmap item 110): the harmonic strategies read
      // TIME as the excitation ANGULAR frequency (the modal factor is
      // lambda - TIME^2 against eigenvalues lambda = omega^2), so the
      // condition's frequency range in Hz becomes omega = 2*pi*f in the time
      // stepping (problem_data + solver time_stepping).
      const baseEx = ctx.assignments.find((a) => a.conditionId === "baseExcitation");
      if (baseEx) {
        const fMin = asNum(baseEx.values.frequencyMin, 0);
        const fMax = asNum(baseEx.values.frequencyMax, 50);
        const points = Math.max(2, Math.round(asNum(baseEx.values.frequencyPoints, 51)));
        const wMin = 2 * Math.PI * fMin;
        const wMax = 2 * Math.PI * fMax;
        const dt = (wMax - wMin) / (points - 1);
        const problemData = (pp.problem_data ?? {}) as JsonObject;
        const solverSettings = (pp.solver_settings ?? {}) as JsonObject;
        return {
          ...pp,
          // Kratos advances the stage clock before solving each step: with
          // start_time = wMin the first solved frequency would be wMin + dt
          // and the sweep would drop its lowest point (and the static end).
          // Starting one step early lands the first solved step on wMin and
          // the last on wMax, giving exactly `points` frames.
          problem_data: { ...problemData, start_time: wMin - dt, end_time: wMax },
          solver_settings: { ...solverSettings, time_stepping: { time_step: dt } },
        };
      }
      if (ctx.values.solverType !== "eigen_value") return pp;
      // GiD drops the regular output for an eigenvalue run and instead
      // post-processes the modes (the .post.res frequencies are what it plots).
      delete pp.output_processes;
      const processes = pp.processes as JsonObject;
      (processes.list_other_processes as JsonValue[]).push({
        python_module: "postprocess_eigenvalues_process",
        kratos_module: "KratosMultiphysics.StructuralMechanicsApplication",
        help: "This process postprocces the eigen values for GiD",
        process_name: "PostProcessEigenvaluesProcess",
        Parameters: {
          result_file_name: ctx.mdpaStem,
          animation_steps: 20,
          file_format: "gid",
          label_type: "frequency",
        },
      });
      return pp;
    },
    // Every Assign*VariableProcess on nodes needs the per-component broadcast
    // of its single "Fixed" checkbox; emitted loads address their sibling part;
    // everything else uses its template.
    buildProcess: (cond, a, ctx) => {
      if (cond.id === "movingLoad") return movingLoadProcess(cond, a, ctx);
      if (cond.id === "centrifugal") {
        // ω²·r about the chosen axis through the origin, as per-component
        // Kratos functions on VOLUME_ACCELERATION (roadmap item 98).
        const axis = asStr(a.values.axis, "z");
        const omega = asNum(a.values.omega, 0);
        const w2 = omega * omega;
        const perp = axis === "x" ? ["y", "z"] : axis === "y" ? ["x", "z"] : ["x", "y"];
        const value = [0, 1, 2].map((i) => {
          const comp = "xyz"[i];
          return perp.includes(comp) ? `${w2}*${comp}` : 0;
        });
        return {
          python_module: "assign_vector_variable_process",
          kratos_module: "KratosMultiphysics",
          process_name: "AssignVectorVariableProcess",
          Parameters: {
            model_part_name: dottedModelPart(ctx.modelPartName, a.smpPath),
            variable_name: "VOLUME_ACCELERATION",
            interval: [0, "End"],
            constrained: [false, false, false],
            value,
          },
        } as JsonObject;
      }
      if (cond.emit !== undefined) {
        const resolved = resolveProcessTemplate(cond, a, ctx) as { Parameters: JsonObject };
        resolved.Parameters.model_part_name = dottedModelPart(
          ctx.modelPartName,
          siblingPathFor(a.smpPath, cond.emit.sibling)
        );
        return resolved;
      }
      return broadcastConstrained(cond, a, ctx);
    },
    // A moving load with no direction to point or move along would reach
    // Kratos as a zero vector (or NaN); refuse it at generate time instead.
    validate: (ctx) => {
      const problems: string[] = [];
      for (const a of ctx.assignments) {
        if (a.conditionId !== "movingLoad") continue;
        for (const [id, what] of [["direction", "load direction"], ["motionDirection", "motion direction"]] as const) {
          if (norm3(asVec3(movingValue(a, id))) < 1e-12) {
            problems.push(`Moving load on "${a.smpPath}": the ${what} is zero — give it a direction.`);
          }
        }
      }
      // The direct strategy refuses an empty real list; the modal one reads
      // the regular processes, so only direct is gated here.
      if (asStr(ctx.values.solverType, "static") === "harmonic_analysis" && asStr(ctx.values.harmonicType, "modal") === "direct") {
        if (!ctx.assignments.some((a) => a.conditionId === "pointLoad")) {
          problems.push(`Direct harmonic analysis assembles its real load from point loads, so assign at least one "Point load".`);
        }
      }
      // Thermal laws (roadmap item 68): the pinned law's Check refuses a
      // missing TEMPERATURE variable and a negative expansion coefficient;
      // refuse both here, by name, before the solver would.
      const thermalMaterials = ctx.materials.filter((m) => m.lawId.startsWith("thermal_"));
      if (thermalMaterials.length > 0) {
        const solverType = asStr(ctx.values.solverType, "static");
        if (solverType === "eigen_value" || solverType === "harmonic_analysis") {
          problems.push(`Thermal laws: a thermal strain has no meaning in an ${solverType === "eigen_value" ? "eigenvalue" : "harmonic"} linearization — use a static or dynamic analysis, or drop the thermal law.`);
        }
        if (!ctx.assignments.some((a) => a.conditionId === "temperature")) {
          for (const m of thermalMaterials) {
            problems.push(`Thermal law on "${m.smpPath}": the law reads the nodal TEMPERATURE field, so assign a "Temperature" condition first (a constant, or from field).`);
          }
        }
        for (const m of thermalMaterials) {
          const alpha = m.values.THERMAL_EXPANSION_COEFFICIENT;
          if (typeof alpha === "number" && alpha < 0) {
            problems.push(`Thermal law on "${m.smpPath}": THERMAL_EXPANSION_COEFFICIENT ${alpha} is negative — the thermal laws refuse a negative value.`);
          }
        }
      }
      // Discrete conditions (roadmap item 95): values the emission would refuse.
      for (const a of ctx.assignments) {
        if (a.conditionId === "spring") {
          const k = asVec3(a.values.stiffness);
          if (!k || norm3(k) < 1e-12) problems.push(`Spring on "${a.smpPath}": give a non-zero stiffness vector.`);
        } else if (a.conditionId === "pointMass") {
          const m = asNum(a.values.mass, 0);
          if (!(m > 0)) problems.push(`Point mass on "${a.smpPath}": the mass must be positive.`);
        } else if (a.conditionId === "rigidLink") {
          const master = asStr(a.values.masterPart, "");
          if (!master) problems.push(`Rigid link on "${a.smpPath}": name the master part.`);
          else if (master === a.smpPath) problems.push(`Rigid link on "${a.smpPath}": the master is the slave part itself — a node cannot be its own master.`);
        } else if (a.conditionId === "cyclicLink") {
          const master = asStr(a.values.masterPart, "");
          if (!master) problems.push(`Cyclic symmetry on "${a.smpPath}": name the master part.`);
          else if (master === a.smpPath) problems.push(`Cyclic symmetry on "${a.smpPath}": the master is the slave part itself — a node cannot be its own master.`);
          const angle = asNum(a.values.angle, 0);
          if (!(angle !== 0 && Math.abs(angle) < 360)) problems.push(`Cyclic symmetry on "${a.smpPath}": give a sector angle in degrees, not 0 or a full turn.`);
        } else if (a.conditionId === "centrifugal") {
          // Any finite omega is authorable (0 is a no-op load, stated by the value itself).
        } else if (a.conditionId === "baseExcitation") {
          const amp = asNum(a.values.amplitude, -1);
          if (!(amp >= 0)) problems.push(`Base excitation on "${a.smpPath}": give a non-negative amplitude.`);
          const fMin = asNum(a.values.frequencyMin, 0);
          const fMax = asNum(a.values.frequencyMax, 0);
          const points = Math.round(asNum(a.values.frequencyPoints, 0));
          if (!(fMax > fMin) || !(points >= 2)) {
            problems.push(`Base excitation on "${a.smpPath}": give a frequency range with at least two points (max > min ≥ 0).`);
          }
          // A multi_stage case validates here at the base state; the harmonic
          // requirement is then enforced per stage (the stage that activates
          // this condition must be the harmonic one).
          const solverType = asStr(ctx.values.solverType, "static");
          if (solverType !== "harmonic_analysis" && solverType !== "multi_stage") {
            problems.push(`Base excitation on "${a.smpPath}": the sweep needs a harmonic analysis — the modal strategy reads TIME as the excitation frequency.`);
          }
          const tSlot = ctx.values.timeStepTable;
          let tableConflict = false;
          if (isTableValue(tSlot as never)) {
            try { tableConflict = parseTableText(tSlot as never).length > 0; } catch { tableConflict = true; }
          } else if (typeof tSlot === "string" && tSlot.trim() !== "") tableConflict = true;
          if (tableConflict) {
            problems.push(`Base excitation on "${a.smpPath}": the frequency points own the time stepping — clear the dynamic time-step table first.`);
          }
          const ra = asNum(ctx.values.rayleighAlpha, 0);
          const rb = asNum(ctx.values.rayleighBeta, 0);
          if (!(ra > 0) && !(rb > 0)) {
            problems.push(`Base excitation on "${a.smpPath}": no damping is set (Rayleigh α/β are both 0) — modal peaks are unbounded; set damping (the α/β helper) first.`);
          }
        }
      }
      return problems;
    },
  }
);
