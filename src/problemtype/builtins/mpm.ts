import { monitoredMainScript } from "../mainKratosTemplate";
/**
 * Built-in MPM problemtype (MPMApplication, roadmap item 69 increment 1).
 * Mirrors the pinned application's own test cases
 * (`gravity_tests/dynamic_gravity_application_test`) and GiDInterface's MPM
 * app: a standard ProjectParameters document, the body mesh read into
 * `Initial_MPM_Material` and the background grid into `Background_Grid`
 * (two split files, `<stem>_Body.mdpa` / `<stem>_Grid.mdpa`), material
 * points generated solver-side from the body elements
 * (`MATERIAL_POINTS_PER_ELEMENT`), gravity as its own process list, and
 * boundary conditions on the grid (displacement, conforming slip, particle
 * loads, particle/coupling Dirichlet, coupling Neumann), with axisymmetric
 * and UP (mixed pressure) formulation modes gated by law `when` rules.
 */

import {
  defineProblemtype,
  asBool,
  asNum,
  asStr,
  dottedModelPart,
  fieldDefault,
  resolveProcessTemplate,
} from "../api";
import { buildMaterials } from "../generate";
import { JsonObject, JsonValue, MaterialLawSpec } from "../types";
import { linearSolverFields, linearSolverSettings } from "./common";

const BODY_CONDITION = "body";
const GRID_CONDITION = "grid";
const DISPLACEMENT_CONDITION = "displacement";
const SLIP_CONDITION = "slipBoundary";
const LOAD_CONDITION = "particleLoad";
const COUPLING_DIRICHLET_CONDITION = "couplingDirichlet";
const COUPLING_NEUMANN_CONDITION = "couplingNeumann";
const PARTICLE_DIRICHLET_CONDITION = "particleDirichlet";
/** Conditions whose processes target the Background_Grid root, not MPM_Material. */
const GRID_ROOT_CONDITIONS = new Set([
  DISPLACEMENT_CONDITION,
  SLIP_CONDITION,
  LOAD_CONDITION,
  COUPLING_DIRICHLET_CONDITION,
  COUPLING_NEUMANN_CONDITION,
  PARTICLE_DIRICHLET_CONDITION,
]);
const DYNAMIC = { field: "solverType", equals: "Dynamic" };
const IMPLICIT_DYNAMIC = [
  { field: "solverType", equals: "Dynamic" },
  { field: "timeIntegrationMethod", equals: "implicit" },
] as const;

const elasticVars = (withThickness: boolean, points: number): MaterialLawSpec["variables"] => [
  ...(withThickness
    ? [{ id: "THICKNESS", label: "Thickness [m]", type: "number" as const, default: 1, unit: "m" }]
    : []),
  {
    id: "MATERIAL_POINTS_PER_ELEMENT",
    label: "Material points per element",
    type: "int" as const,
    default: points,
    min: 1,
    help: "Material points the solver generates inside each body element (must be a perfect square in 2D, a perfect cube in 3D).",
  },
  { id: "DENSITY", label: "Density [kg/m³]", type: "number" as const, default: 7850, unit: "kg/m³" },
  { id: "YOUNG_MODULUS", label: "Young modulus [Pa]", type: "number" as const, default: 2.069e11, unit: "Pa" },
  { id: "POISSON_RATIO", label: "Poisson ratio", type: "number" as const, default: 0.29 },
];

const NOT_AXISYM_NOT_UP = [
  { field: "axisymmetric", equals: false },
  { field: "pressureDofs", equals: false },
] as const;

const AXISYM_NOT_UP = [
  { field: "axisymmetric", equals: true },
  { field: "pressureDofs", equals: false },
] as const;

const UP_NOT_AXISYM = [
  { field: "pressureDofs", equals: true },
  { field: "axisymmetric", equals: false },
] as const;

/**
 * Mohr-Coulomb variables (Hencky MC laws, roadmap item 69 increments 5-6):
 * GiDInterface's Sand material defaults; angles in degrees. With `softening`,
 * the residual parameters default to the peaks (no softening until lowered)
 * and the exponential shape beta to GiD's 1.0.
 */
const mohrCoulombVars = (withThickness: boolean, points: number, softening: boolean): MaterialLawSpec["variables"] => [
  ...(withThickness
    ? [{ id: "THICKNESS", label: "Thickness [m]", type: "number" as const, default: 1, unit: "m" }]
    : []),
  {
    id: "MATERIAL_POINTS_PER_ELEMENT",
    label: "Material points per element",
    type: "int" as const,
    default: points,
    min: 1,
    help: "Material points the solver generates inside each body element (must be a perfect square in 2D, a perfect cube in 3D).",
  },
  { id: "DENSITY", label: "Density [kg/m³]", type: "number" as const, default: 2300, unit: "kg/m³" },
  { id: "YOUNG_MODULUS", label: "Young modulus [Pa]", type: "number" as const, default: 6e6, unit: "Pa" },
  { id: "POISSON_RATIO", label: "Poisson ratio", type: "number" as const, default: 0.3 },
  { id: "COHESION", label: "Cohesion [Pa]", type: "number" as const, default: 0, unit: "Pa", min: 0 },
  { id: "INTERNAL_FRICTION_ANGLE", label: "Internal friction angle [°]", type: "number" as const, default: 30, unit: "°", min: 0 },
  { id: "INTERNAL_DILATANCY_ANGLE", label: "Internal dilatancy angle [°]", type: "number" as const, default: 0, unit: "°" },
  ...(softening
    ? [
        { id: "COHESION_RESIDUAL", label: "Residual cohesion [Pa]", type: "number" as const, default: 0, unit: "Pa", min: 0 },
        { id: "INTERNAL_FRICTION_ANGLE_RESIDUAL", label: "Residual friction angle [°]", type: "number" as const, default: 30, unit: "°", min: 0 },
        { id: "INTERNAL_DILATANCY_ANGLE_RESIDUAL", label: "Residual dilatancy angle [°]", type: "number" as const, default: 0, unit: "°" },
        { id: "SHAPE_FUNCTION_BETA", label: "Exponential softening beta", type: "number" as const, default: 1, min: 0 },
      ]
    : []),
];

const borjaCamClayVars = (withThickness: boolean, points: number): MaterialLawSpec["variables"] => [
  ...(withThickness
    ? [{ id: "THICKNESS", label: "Thickness [m]", type: "number" as const, default: 1, unit: "m" }]
    : []),
  {
    id: "MATERIAL_POINTS_PER_ELEMENT",
    label: "Material points per element",
    type: "int" as const,
    default: points,
    min: 1,
    help: "Material points the solver generates inside each body element (must be a perfect square in 2D, a perfect cube in 3D).",
  },
  { id: "DENSITY", label: "Density [kg/m³]", type: "number" as const, default: 7850, unit: "kg/m³" },
  {
    id: "PRE_CONSOLIDATION_STRESS",
    label: "Preconsolidation pressure [Pa]",
    type: "number" as const,
    default: -90000,
    unit: "Pa",
    help: "Historically maximum effective overburden stress; must be negative (compression).",
  },
  { id: "OVER_CONSOLIDATION_RATIO", label: "Over-consolidation ratio (OCR)", type: "number" as const, default: 1, min: 0 },
  { id: "SWELLING_SLOPE", label: "Slope of swelling line", type: "number" as const, default: 0.018, min: 0 },
  { id: "NORMAL_COMPRESSION_SLOPE", label: "Slope of normal consolidation line", type: "number" as const, default: 0.13, min: 0 },
  { id: "CRITICAL_STATE_LINE", label: "Slope of critical state line", type: "number" as const, default: 1.05, min: 0 },
  { id: "INITIAL_SHEAR_MODULUS", label: "Initial shear modulus [Pa]", type: "number" as const, default: 5.4e6, unit: "Pa", min: 0 },
  { id: "ALPHA_SHEAR", label: "Volumetric-deviatoric coupling constant", type: "number" as const, default: 0 },
];

const MPM_LAWS: MaterialLawSpec[] = [
  {
    id: "linearElasticPlaneStrain2D",
    name: "LinearElasticIsotropicPlaneStrain2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Linear elastic",
    when: [...NOT_AXISYM_NOT_UP],
    variables: elasticVars(true, 4),
  },
  {
    id: "linearElasticPlaneStress2D",
    name: "LinearElasticIsotropicPlaneStress2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Linear elastic",
    when: [...NOT_AXISYM_NOT_UP],
    variables: elasticVars(true, 4),
  },
  {
    id: "linearElastic3D",
    name: "LinearElasticIsotropic3DLaw",
    domainSize: 3,
    application: "MPMApplication",
    group: "Linear elastic",
    when: [{ field: "pressureDofs", equals: false }],
    variables: elasticVars(false, 8),
  },
  {
    id: "linearElasticAxisym2D",
    name: "LinearElasticIsotropicAxisym2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Linear elastic",
    when: [
      { field: "axisymmetric", equals: true },
      { field: "pressureDofs", equals: false },
    ],
    variables: elasticVars(true, 4),
  },
  {
    id: "hyperelasticUpPlaneStrain2D",
    name: "HyperElasticNeoHookeanPlaneStrainUP2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "UP (mixed pressure)",
    when: [
      { field: "pressureDofs", equals: true },
      { field: "axisymmetric", equals: false },
    ],
    variables: elasticVars(true, 4),
  },
  {
    id: "hyperelasticUp3D",
    name: "HyperElasticNeoHookeanUP3DLaw",
    domainSize: 3,
    application: "MPMApplication",
    group: "UP (mixed pressure)",
    when: [{ field: "pressureDofs", equals: true }],
    variables: elasticVars(false, 8),
  },
  {
    id: "hyperelasticPlaneStrain2D",
    name: "HyperElasticNeoHookeanPlaneStrain2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Hyperelastic",
    when: [...NOT_AXISYM_NOT_UP],
    variables: elasticVars(true, 4),
  },
  {
    id: "hyperelasticAxisym2D",
    name: "HyperElasticNeoHookeanAxisym2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Hyperelastic",
    when: [
      { field: "axisymmetric", equals: true },
      { field: "pressureDofs", equals: false },
    ],
    variables: elasticVars(true, 4),
  },
  {
    id: "hyperelastic3D",
    name: "HyperElasticNeoHookean3DLaw",
    domainSize: 3,
    application: "MPMApplication",
    group: "Hyperelastic",
    when: [{ field: "pressureDofs", equals: false }],
    variables: elasticVars(false, 8),
  },
  {
    id: "henckyBorjaCamClayPlaneStrain2D",
    name: "HenckyBorjaCamClayPlasticPlaneStrain2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Modified Cam-Clay",
    when: [...NOT_AXISYM_NOT_UP],
    variables: borjaCamClayVars(true, 4),
  },
  {
    id: "henckyBorjaCamClayAxisym2D",
    name: "HenckyBorjaCamClayPlasticAxisym2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Modified Cam-Clay",
    when: [...AXISYM_NOT_UP],
    variables: borjaCamClayVars(true, 4),
  },
  {
    id: "henckyBorjaCamClay3D",
    name: "HenckyBorjaCamClayPlastic3DLaw",
    domainSize: 3,
    application: "MPMApplication",
    group: "Modified Cam-Clay",
    when: [{ field: "pressureDofs", equals: false }],
    variables: borjaCamClayVars(false, 8),
  },
  {
    id: "dispNewtonianFluidPlaneStrain2D",
    name: "DispNewtonianFluidPlaneStrain2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Fluid",
    when: [...NOT_AXISYM_NOT_UP],
    variables: [
      { id: "THICKNESS", label: "Thickness [m]", type: "number", default: 1, unit: "m" },
      {
        id: "MATERIAL_POINTS_PER_ELEMENT",
        label: "Material points per element",
        type: "int",
        default: 4,
        min: 1,
        help: "Material points the solver generates inside each body element (must be a perfect square in 2D, a perfect cube in 3D).",
      },
      { id: "DENSITY", label: "Density [kg/m³]", type: "number", default: 1000, unit: "kg/m³" },
      { id: "BULK_MODULUS", label: "Bulk modulus [Pa]", type: "number", default: 2e6, unit: "Pa" },
      { id: "DYNAMIC_VISCOSITY", label: "Dynamic viscosity [Pa·s]", type: "number", default: 0.0015, unit: "Pa·s" },
    ],
  },
  {
    id: "henckyMcPlaneStrain2D",
    name: "HenckyMCPlasticPlaneStrain2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Mohr-Coulomb (plastic)",
    when: [...NOT_AXISYM_NOT_UP],
    variables: mohrCoulombVars(true, 4, false),
  },
  {
    id: "henckyMcAxisym2D",
    name: "HenckyMCPlasticAxisym2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Mohr-Coulomb (plastic)",
    when: [...AXISYM_NOT_UP],
    variables: mohrCoulombVars(true, 4, false),
  },
  {
    id: "henckyMc3D",
    name: "HenckyMCPlastic3DLaw",
    domainSize: 3,
    application: "MPMApplication",
    group: "Mohr-Coulomb (plastic)",
    when: [{ field: "pressureDofs", equals: false }],
    variables: mohrCoulombVars(false, 8, false),
  },
  {
    id: "henckyMcUpPlaneStrain2D",
    name: "HenckyMCPlasticPlaneStrainUP2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Mohr-Coulomb (plastic)",
    when: [...UP_NOT_AXISYM],
    variables: mohrCoulombVars(true, 4, false),
  },
  {
    id: "henckyMcUp3D",
    name: "HenckyMCPlasticUP3DLaw",
    domainSize: 3,
    application: "MPMApplication",
    group: "Mohr-Coulomb (plastic)",
    when: [{ field: "pressureDofs", equals: true }],
    variables: mohrCoulombVars(false, 8, false),
  },
  {
    id: "henckyMcSofteningPlaneStrain2D",
    name: "HenckyMCStrainSofteningPlasticPlaneStrain2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Mohr-Coulomb (strain softening)",
    when: [...NOT_AXISYM_NOT_UP],
    variables: mohrCoulombVars(true, 4, true),
  },
  {
    id: "henckyMcSofteningAxisym2D",
    name: "HenckyMCStrainSofteningPlasticAxisym2DLaw",
    domainSize: 2,
    application: "MPMApplication",
    group: "Mohr-Coulomb (strain softening)",
    when: [...AXISYM_NOT_UP],
    variables: mohrCoulombVars(true, 4, true),
  },
  {
    id: "henckyMcSoftening3D",
    name: "HenckyMCStrainSofteningPlastic3DLaw",
    domainSize: 3,
    application: "MPMApplication",
    group: "Mohr-Coulomb (strain softening)",
    when: [{ field: "pressureDofs", equals: false }],
    variables: mohrCoulombVars(false, 8, true),
  },
];

export const mpm = defineProblemtype(
  {
    id: "mpm",
    name: "MPM (material point)",
    description: "Material point method: a body discretised into material points over a background grid (MPMApplication)",
    icon: "ptMpm",
    family: "solid",
    analysisStage: "KratosMultiphysics.MPMApplication.mpm_analysis",
    applications: ["MPMApplication"],
    // The body file is read into Initial_<model_part_name>; materials carry
    // that prefix (see materialsDocument below).
    modelPartName: "MPM_Material",
    materialsFileName: "MpmMaterials.json",
    domainSizes: [2, 3],
    sections: [
      {
        id: "problem",
        label: "Problem data",
        groups: [
          { id: "solver", label: "Solver", icon: "ptSolver" },
          { id: "time", label: "Time", icon: "ptTime" },
          { id: "gravity", label: "Gravity", icon: "ptGravity" },
          { id: "convergence", label: "Convergence", icon: "ptSolver", collapsed: true },
          { id: "linear", label: "Linear solver", icon: "ptSolver", collapsed: true },
        ],
        fields: [
          {
            id: "solverType",
            label: "Solution type",
            type: "enum",
            default: "Dynamic",
            group: "solver",
            options: [{ value: "Dynamic" }, { value: "Static" }, { value: "Quasi-static" }],
          },
          {
            id: "timeIntegrationMethod",
            label: "Time integration (dynamic)",
            type: "enum",
            default: "implicit",
            group: "solver",
            visibleWhen: DYNAMIC,
            options: [{ value: "implicit" }, { value: "explicit" }],
          },
          {
            id: "analysisType",
            label: "Linearity",
            type: "enum",
            default: "non_linear",
            group: "solver",
            options: [{ value: "linear" }, { value: "non_linear" }],
          },
          {
            id: "schemeType",
            label: "Scheme (implicit dynamic)",
            type: "enum",
            default: "bossak",
            group: "solver",
            visibleWhen: [...IMPLICIT_DYNAMIC],
            options: [{ value: "bossak" }, { value: "newmark" }],
          },
          {
            id: "axisymmetric",
            label: "Axisymmetric (2D)",
            type: "bool",
            default: false,
            group: "solver",
            help: "Revolve the 2D problem about an axis (body elements are the Axisymmetry names; assign the axisymmetric law).",
          },
          { id: "pressureDofs", label: "Pressure dofs (UP)", type: "bool", default: false, group: "solver", help: "Mixed pressure formulation: assign a UP law." },
          {
            id: "stabilization",
            label: "Pressure stabilization",
            type: "enum",
            default: "ppp",
            group: "solver",
            visibleWhen: { field: "pressureDofs", equals: true },
            options: [{ value: "ppp" }, { value: "none" }],
          },
          { id: "startTime", label: "Start time [s]", type: "number", default: 0, group: "time", unit: "s" },
          { id: "endTime", label: "End time [s]", type: "number", default: 1.0, group: "time", unit: "s" },
          {
            id: "timeStep",
            label: "Time step [s]",
            type: "number",
            default: 0.01,
            group: "time",
            unit: "s",
            min: 0,
            visibleWhen: DYNAMIC,
          },
          { id: "gravityEnabled", label: "Gravity", type: "bool", default: true, group: "gravity" },
          { id: "gravityModulus", label: "Gravity modulus [m/s²]", type: "number", default: 9.81, group: "gravity", unit: "m/s²", visibleWhen: { field: "gravityEnabled", equals: true } },
          { id: "gravityDirection", label: "Gravity direction", type: "vector3", default: [0, -1, 0], group: "gravity", visibleWhen: { field: "gravityEnabled", equals: true } },
          {
            id: "convergenceCriterion",
            label: "Convergence criterion",
            type: "enum",
            default: "residual_criterion",
            group: "convergence",
            options: [{ value: "residual_criterion" }, { value: "displacement_criterion" }],
          },
          { id: "displacementRelativeTolerance", label: "Displacement relative tolerance", type: "number", default: 1e-4, group: "convergence", min: 0 },
          { id: "displacementAbsoluteTolerance", label: "Displacement absolute tolerance", type: "number", default: 1e-9, group: "convergence", min: 0 },
          { id: "residualRelativeTolerance", label: "Residual relative tolerance", type: "number", default: 1e-4, group: "convergence", min: 0 },
          { id: "residualAbsoluteTolerance", label: "Residual absolute tolerance", type: "number", default: 1e-9, group: "convergence", min: 0 },
          { id: "maxIteration", label: "Max iterations", type: "int", default: 20, group: "convergence", min: 1 },
          ...linearSolverFields("linear"),
          { id: "echoLevel", label: "Echo level", type: "int", default: 1, min: 0, max: 3, advanced: true },
        ],
      },
    ],
    partsCondition: BODY_CONDITION,
    splitMeshFiles: [
      {
        id: "bodyMesh",
        label: "Body",
        tag: "_Body",
        conditionIds: [BODY_CONDITION],
        dropUnnamedBlocks: true,
      },
      {
        id: "gridMesh",
        label: "Grid",
        tag: "_Grid",
        conditionIds: [
          GRID_CONDITION,
          DISPLACEMENT_CONDITION,
          SLIP_CONDITION,
          LOAD_CONDITION,
          COUPLING_DIRICHLET_CONDITION,
          COUPLING_NEUMANN_CONDITION,
          PARTICLE_DIRICHLET_CONDITION,
        ],
        dropUnnamedBlocks: true,
        blockNames: {
          elements: {
            "2D3N": "Element2D3N",
            "2D4N": "Element2D4N",
            "3D4N": "Element3D4N",
            "3D8N": "Element3D8N",
          },
        },
      },
    ],
    conditions: [
      {
        id: BODY_CONDITION,
        label: "Body",
        list: "list_other_processes",
        target: "volume",
        fields: [],
        processTemplate: {},
        noProcess: true,
        help: "Marks a SubModelPart as the material body (its elements carry the MPMUpdatedLagrangian* names GiD meshes); assign a material to it. The solver generates the material points inside its elements. Written to the <stem>_Body.mdpa file.",
      },
      {
        id: GRID_CONDITION,
        label: "Grid",
        list: "list_other_processes",
        target: "volume",
        fields: [],
        processTemplate: {},
        noProcess: true,
        help: "Marks a SubModelPart as the background grid. Written to the <stem>_Grid.mdpa file.",
      },
      {
        id: DISPLACEMENT_CONDITION,
        label: "Displacement (grid)",
        list: "constraints_process_list",
        target: "nodes",
        category: "constraints",
        icon: "ptConstraint",
        fields: [
          { id: "value", label: "Value [m]", type: "vector3", default: [0, 0, 0], unit: "m" },
          { id: "fixedX", label: "Fix X", type: "bool", default: true },
          { id: "fixedY", label: "Fix Y", type: "bool", default: true },
          { id: "fixedZ", label: "Fix Z", type: "bool", default: true },
        ],
        processTemplate: {
          python_module: "assign_vector_variable_process",
          kratos_module: "KratosMultiphysics",
          Parameters: {
            model_part_name: "$path",
            variable_name: "DISPLACEMENT",
            constrained: [true, true, true],
            value: "$field:value",
            interval: [0.0, "End"],
          },
        },
        help: "Prescribed displacement on background-grid nodes (the grid root is Background_Grid, substituted by the generator).",
      },
      {
        id: SLIP_CONDITION,
        label: "Slip boundary (grid)",
        list: "list_other_processes",
        target: "any",
        fields: [
          { id: "frictionCoefficient", label: "Friction coefficient", type: "number", default: 0, min: 0 },
          { id: "tangentialPenaltyCoefficient", label: "Tangential penalty coefficient", type: "number", default: 0, min: 0 },
          { id: "flipNormal", label: "Flip normal", type: "bool", default: false, advanced: true },
        ],
        processTemplate: {
          python_module: "apply_mpm_slip_boundary_process",
          kratos_module: "KratosMultiphysics.MPMApplication",
          process_name: "ApplyMPMSlipBoundaryProcess",
          Parameters: {
            model_part_name: "$path",
            friction_coefficient: "$field:frictionCoefficient",
            tangential_penalty_coefficient: "$field:tangentialPenaltyCoefficient",
            option: "",
          },
        },
        help: "Conforming slip boundary on a grid part (frictionless while both coefficients are 0).",
      },
      {
        id: LOAD_CONDITION,
        label: "Particle load",
        list: "loads_process_list",
        target: "any",
        category: "loads",
        icon: "ptLoad",
        fields: [
          { id: "modulus", label: "Modulus", type: "number", default: 800, min: 0 },
          { id: "direction", label: "Direction", type: "vector3", default: [0, -1, 0] },
        ],
        processTemplate: {
          python_module: "apply_mpm_particle_neumann_condition_process",
          kratos_module: "KratosMultiphysics.MPMApplication",
          Parameters: {
            model_part_name: "$path",
            variable_name: "POINT_LOAD",
            modulus: "$field:modulus",
            direction: "$field:direction",
          },
        },
        help: "A force applied to the material points of a grid part (points, lines or surfaces).",
      },
      {
        id: COUPLING_DIRICHLET_CONDITION,
        label: "Coupling Dirichlet (interface)",
        list: "constraints_process_list",
        target: "any",
        category: "constraints",
        icon: "ptConstraint",
        fields: [
          {
            id: "impositionType",
            label: "Imposition",
            type: "enum",
            default: "penalty",
            options: [{ value: "penalty" }, { value: "lagrange" }, { value: "perturbed_lagrange" }],
          },
          { id: "penaltyCoefficient", label: "Penalty coefficient", type: "number", default: 0, min: 0, help: "Must be greater than zero for penalty and perturbed-Lagrange imposition." },
          {
            id: "constrained",
            label: "Constrained",
            type: "enum",
            default: "fixed",
            options: [{ value: "fixed" }, { value: "contact" }, { value: "slip" }, { value: "contact_slip" }],
          },
          { id: "materialPointsPerCondition", label: "Material points per condition", type: "int", default: 1, min: 1, help: "1-5 for line conditions, 1/3/6/12 for triangles, 1/4/9/16 for quadrilaterals." },
          { id: "isEqualDistributed", label: "Equal distribution (2D)", type: "bool", default: false, advanced: true },
        ],
        processTemplate: {
          python_module: "apply_mpm_coupling_interface_dirichlet_condition_process",
          kratos_module: "KratosMultiphysics.MPMApplication",
          Parameters: {
            model_part_name: "$path",
            material_points_per_condition: "$field:materialPointsPerCondition",
            imposition_type: "$field:impositionType",
            penalty_coefficient: "$field:penaltyCoefficient",
            constrained: "$field:constrained",
            is_equal_distributed: "$field:isEqualDistributed",
          },
        },
        help: "Couples a grid interface part to a body's material points: the solver generates material point conditions from the grid part's conditions and resolves them as MPM_Material.<part>, exchanging displacement through the coupling interface.",
      },
      {
        id: COUPLING_NEUMANN_CONDITION,
        label: "Coupling Neumann (interface)",
        list: "loads_process_list",
        target: "any",
        category: "loads",
        icon: "ptLoad",
        fields: [
          { id: "materialPointsPerCondition", label: "Material points per condition", type: "int", default: 1, min: 1, help: "1-5 for line conditions, 1/3/6/12 for triangles, 1/4/9/16 for quadrilaterals." },
        ],
        processTemplate: {
          python_module: "apply_mpm_coupling_interface_neumann_condition_process",
          kratos_module: "KratosMultiphysics.MPMApplication",
          Parameters: {
            model_part_name: "$path",
            material_points_per_condition: "$field:materialPointsPerCondition",
            variable_name: "POINT_LOAD",
          },
        },
        help: "Couples a grid interface part to a body's material points through a force (contact force) applied at the interface.",
      },
      {
        id: PARTICLE_DIRICHLET_CONDITION,
        label: "Particle Dirichlet (grid)",
        list: "constraints_process_list",
        target: "any",
        category: "constraints",
        icon: "ptConstraint",
        fields: [
          { id: "value", label: "Value [m]", type: "vector3", default: [0, 0, 0], unit: "m" },
          {
            id: "impositionType",
            label: "Imposition",
            type: "enum",
            default: "penalty",
            options: [{ value: "penalty" }, { value: "lagrange" }, { value: "perturbed_lagrange" }],
          },
          { id: "penaltyCoefficient", label: "Penalty coefficient", type: "number", default: 0, min: 0, help: "Must be greater than zero for penalty and perturbed-Lagrange imposition." },
          {
            id: "constrained",
            label: "Constrained",
            type: "enum",
            default: "fixed",
            options: [{ value: "fixed" }, { value: "contact" }, { value: "slip" }, { value: "contact_slip" }],
          },
          { id: "materialPointsPerCondition", label: "Material points per condition", type: "int", default: 1, min: 1, help: "1-5 for line conditions, 1/3/6/12 for triangles, 1/4/9/16 for quadrilaterals." },
          { id: "isEqualDistributed", label: "Equal distribution (2D)", type: "bool", default: false, advanced: true },
        ],
        processTemplate: {
          python_module: "apply_mpm_particle_dirichlet_condition_process",
          kratos_module: "KratosMultiphysics.MPMApplication",
          Parameters: {
            model_part_name: "$path",
            material_points_per_condition: "$field:materialPointsPerCondition",
            imposition_type: "$field:impositionType",
            penalty_coefficient: "$field:penaltyCoefficient",
            constrained: "$field:constrained",
            value: "$field:value",
            interval: [0.0, "End"],
            is_equal_distributed: "$field:isEqualDistributed",
          },
        },
        help: "Imposes the value on the material points inside this grid part's elements (constrained \"slip\" is the particle-based slip boundary).",
      },
    ],
    materialLaws: MPM_LAWS,
    output: { nodalDefaults: ["DISPLACEMENT", "VELOCITY"] },
  },
  {
    mainScript: () => monitoredMainScript("mpm"),
    solverSettings: (v, ctx) => {
      const solverType = asStr(v.solverType, "Dynamic");
      const implicit = solverType === "Dynamic" && asStr(v.timeIntegrationMethod, "implicit") === "implicit";
      const settings: JsonObject = {
        solver_type: solverType,
        model_part_name: "MPM_Material",
        domain_size: ctx.domainSize,
        echo_level: asNum(v.echoLevel, 1),
        analysis_type: asStr(v.analysisType, "non_linear"),
        model_import_settings: { input_type: "mdpa", input_filename: `${ctx.mdpaStem}_Body` },
        grid_model_import_settings: { input_type: "mdpa", input_filename: `${ctx.mdpaStem}_Grid` },
        material_import_settings: { materials_filename: ctx.materialsFileName },
        convergence_criterion: asStr(v.convergenceCriterion, "residual_criterion"),
        displacement_relative_tolerance: asNum(v.displacementRelativeTolerance, 1e-4),
        displacement_absolute_tolerance: asNum(v.displacementAbsoluteTolerance, 1e-9),
        residual_relative_tolerance: asNum(v.residualRelativeTolerance, 1e-4),
        residual_absolute_tolerance: asNum(v.residualAbsoluteTolerance, 1e-9),
        max_iteration: asNum(v.maxIteration, 20),
        pressure_dofs: asBool(v.pressureDofs, false),
        axis_symmetric_flag: asBool(v.axisymmetric, false),
        auxiliary_variables_list: ["NORMAL", "NODAL_AREA"],
      };
      if (asBool(v.pressureDofs, false)) {
        settings.stabilization = asStr(v.stabilization, "ppp");
      }
      if (solverType === "Dynamic") {
        settings.time_integration_method = asStr(v.timeIntegrationMethod, "implicit");
        settings.time_stepping = { time_step: asNum(v.timeStep, 0.01) };
      }
      if (implicit) {
        settings.scheme_type = asStr(v.schemeType, "bossak");
      }
      const linear = linearSolverSettings(v);
      if (linear) settings.linear_solver_settings = linear;
      return settings;
    },
    buildProcess: (cond, a, ctx) => {
      if (!GRID_ROOT_CONDITIONS.has(cond.id)) return undefined;
      const proc = resolveProcessTemplate(cond, a, ctx);
      const params = { ...((proc.Parameters as JsonObject | undefined) ?? {}) };
      params.model_part_name = dottedModelPart("Background_Grid", a.smpPath);
      if (cond.id === DISPLACEMENT_CONDITION) {
        params.constrained = [
          asBool(a.values.fixedX ?? true, true),
          asBool(a.values.fixedY ?? true, true),
          asBool(a.values.fixedZ ?? true, true),
        ];
      }
      if (cond.id === SLIP_CONDITION) {
        params.option = asBool(a.values.flipNormal, false) ? "flip_normal" : "";
      }
      return { ...proc, Parameters: params };
    },
    postProcess: (doc, ctx) => {
      const v = ctx.values;
      let next: JsonObject = doc;
      if (asBool(v.gravityEnabled, true)) {
        const direction = (v.gravityDirection as JsonValue[] | undefined) ?? [0, -1, 0];
        const processes = { ...((doc.processes as JsonObject | undefined) ?? {}) };
        processes.gravity = [
          {
            python_module: "assign_gravity_to_material_point_process",
            kratos_module: "KratosMultiphysics.MPMApplication",
            process_name: "AssignGravityToMaterialPointProcess",
            Parameters: {
              model_part_name: "MPM_Material",
              variable_name: "MP_VOLUME_ACCELERATION",
              modulus: asNum(v.gravityModulus, 9.81),
              direction: [asNum(direction[0], 0), asNum(direction[1], -1), asNum(direction[2], 0)],
            },
          },
        ];
        next = { ...doc, processes };
      }
      // The generic VTK output writes the model part's element primitive and
      // rejects MPM's material-point element (cell type 42 on Kratos 10.4.4).
      // MPMApplication ships mpm_vtk_output_process for material-point geometry,
      // writing the background grid once and the material points per step under
      // the same output path.
      const outputs = next.output_processes as JsonObject | undefined;
      const vtkList = outputs && Array.isArray(outputs.vtk_output) ? (outputs.vtk_output as JsonObject[]) : undefined;
      if (outputs && vtkList) {
        const allowed = [
          "model_part_name",
          "output_control_type",
          "output_interval",
          "file_format",
          "output_precision",
          "output_sub_model_parts",
          "output_path",
          "save_output_files_in_folder",
          "write_ids",
          "entity_type",
          "custom_name_prefix",
          "custom_name_postfix",
          "element_flags",
          "condition_flags",
          "gauss_point_variables_in_elements",
        ];
        next = {
          ...next,
          output_processes: {
            ...outputs,
            vtk_output: vtkList.map((entry) => {
              if (!entry || entry.python_module !== "vtk_output_process") return entry;
              const old = (entry.Parameters as JsonObject | undefined) ?? {};
              const parameters: JsonObject = {};
              for (const key of allowed) if (old[key] !== undefined) parameters[key] = old[key];
              parameters.model_part_name = "MPM_Material";
              return {
                python_module: "mpm_vtk_output_process",
                kratos_module: "KratosMultiphysics.MPMApplication",
                process_name: "MPMVtkOutputProcess",
                Parameters: parameters,
              };
            }),
          },
        };
      }
      return next;
    },
    // The body file is read into Initial_MPM_Material (mpm_solver.py), so the
    // materials' model-part names carry that root; buildMaterials writes
    // MPM_Material.<part> from the declaration's modelPartName.
    materialsDocument: (ctx) => {
      const doc = buildMaterials(ctx, { materials: ctx.materials }, mpm, []);
      const properties = (doc.properties as JsonObject[] | undefined) ?? [];
      for (const p of properties) {
        const name = p.model_part_name;
        if (typeof name === "string" && name.startsWith("MPM_Material.")) {
          p.model_part_name = `Initial_${name}`;
        }
      }
      return doc;
    },
    validate: (ctx) => {
      const problems: string[] = [];
      const need = (conditionId: string, label: string, hint: string): void => {
        const assigned = ctx.assignments.filter((a) => a.conditionId === conditionId);
        if (assigned.length === 0) problems.push(`Assign at least one part as ${label} (${hint}).`);
        for (const a of assigned) {
          if (!ctx.subModelParts.includes(a.smpPath)) problems.push(`${label} part "${a.smpPath}" is not in this mesh.`);
        }
      };
      need(BODY_CONDITION, "Body", "the material body the solver discretises into material points");
      need(GRID_CONDITION, "Grid", "the background grid mesh");
      if (asBool(ctx.values.axisymmetric, false) && ctx.domainSize === 3) {
        problems.push("Axisymmetric mode is a 2D formulation: it cannot be combined with a 3D mesh.");
      }
      if (asBool(ctx.values.axisymmetric, false) && asBool(ctx.values.pressureDofs, false)) {
        problems.push("Axisymmetric UP (pressure dofs) has no registered law in this increment: turn off Pressure dofs or Axisymmetric.");
      }
      for (const [conditionId, label] of [
        [DISPLACEMENT_CONDITION, "Displacement"],
        [SLIP_CONDITION, "Slip boundary"],
        [LOAD_CONDITION, "Particle load"],
        [PARTICLE_DIRICHLET_CONDITION, "Particle Dirichlet"],
      ] as const) {
        for (const a of ctx.assignments.filter((x) => x.conditionId === conditionId)) {
          if (!ctx.subModelParts.includes(a.smpPath)) {
            problems.push(`${label} part "${a.smpPath}" is not in this mesh.`);
          }
        }
      }
      for (const m of ctx.materials) {
        if (!ctx.assignments.some((a) => a.conditionId === BODY_CONDITION && a.smpPath === m.smpPath)) {
          problems.push(`"${m.smpPath}": a material is assigned but the part is not assigned as Body.`);
        }
        if (m.lawId.startsWith("henckyBorjaCamClay")) {
          const pre = asNum(m.values.PRE_CONSOLIDATION_STRESS ?? -90000, -90000);
          if (!(pre < 0)) problems.push(`"${m.smpPath}": PRE_CONSOLIDATION_STRESS must be negative (the solver requires compression).`);
          for (const [id, label, dflt] of [
            ["OVER_CONSOLIDATION_RATIO", "OVER_CONSOLIDATION_RATIO", 1],
            ["SWELLING_SLOPE", "SWELLING_SLOPE", 0.018],
            ["NORMAL_COMPRESSION_SLOPE", "NORMAL_COMPRESSION_SLOPE", 0.13],
            ["CRITICAL_STATE_LINE", "CRITICAL_STATE_LINE", 1.05],
            ["INITIAL_SHEAR_MODULUS", "INITIAL_SHEAR_MODULUS", 5.4e6],
          ] as const) {
            if (!(asNum(m.values[id] ?? dflt, dflt) > 0)) problems.push(`"${m.smpPath}": ${label} must be greater than zero.`);
          }
        }
      }
      for (const a of ctx.assignments.filter((x) => x.conditionId === BODY_CONDITION)) {
        if (!ctx.materials.some((m) => m.smpPath === a.smpPath)) {
          problems.push(`"${a.smpPath}": assigned as Body but has no material.`);
        }
      }
      // Coupling and particle-boundary processes attach to conditions on the
      // grid part; the solver generates material point conditions under the
      // same submodelpart name in MPM_Material at initialization.
      const dirichlet = mpm.decl.conditions.find((c) => c.id === COUPLING_DIRICHLET_CONDITION);
      const dflt = (id: string): JsonValue | undefined => {
        const f = dirichlet?.fields.find((x) => x.id === id);
        return f ? fieldDefault(f) : undefined;
      };
      for (const a of ctx.assignments) {
        const isCoupling = a.conditionId === COUPLING_DIRICHLET_CONDITION || a.conditionId === COUPLING_NEUMANN_CONDITION;
        const isDirichlet = a.conditionId === COUPLING_DIRICHLET_CONDITION || a.conditionId === PARTICLE_DIRICHLET_CONDITION;
        if (!isCoupling && !isDirichlet) continue;
        if (!ctx.subModelParts.includes(a.smpPath)) {
          problems.push(`${isCoupling ? "Coupling" : "Particle Dirichlet"} part "${a.smpPath}" is not in this mesh.`);
        }
        if (isDirichlet) {
          const imposition = asStr(a.values.impositionType ?? dflt("impositionType"), "penalty");
          const penalty = asNum(a.values.penaltyCoefficient ?? dflt("penaltyCoefficient"), 0);
          const perCondition = asNum(a.values.materialPointsPerCondition ?? dflt("materialPointsPerCondition"), 1);
          if (imposition !== "lagrange" && !(penalty > 0)) {
            problems.push(
              `${isCoupling ? "Coupling Dirichlet" : "Particle Dirichlet"} on "${a.smpPath}": imposition "${imposition}" needs a penalty coefficient greater than zero (lagrange imposes without one).`
            );
          }
          if (!(perCondition >= 1)) {
            problems.push(
              `${isCoupling ? "Coupling Dirichlet" : "Particle Dirichlet"} on "${a.smpPath}": material points per condition must be at least 1 (the solver has no automatic choice for line/surface conditions).`
            );
          }
        }
      }
      return problems;
    },
  }
);
