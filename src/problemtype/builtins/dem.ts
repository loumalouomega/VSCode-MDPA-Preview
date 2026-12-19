import { demMainKratosPy } from "../mainKratosTemplate";
/**
 * Built-in DEM problemtype (DEMApplication, roadmap item 69 increment 2).
 * Mirrors GiDInterface's DEM app and the pinned application's own test cases
 * (`DEM3D_chung_ooi_tests/test1_data`): a flat ProjectParametersDEM.json, the
 * DEM materials schema (deduplicated materials, pair relations and an
 * assignation table — not the per-SubModelPart properties shape), and the
 * split mesh files the stage reads (`<problem_name>DEM.mdpa` for the
 * particles, `<problem_name>DEM_FEM_boundary.mdpa` for the rigid walls,
 * `<problem_name>DEM_Inlet.mdpa` for the particle injectors,
 * `<problem_name>DEM_Clusters.mdpa` for pre-placed clusters).
 * Inlet clusters and bonded/damage particles are a later increment.
 */

import { defineProblemtype, asBool, asNum, asStr, dottedModelPart, fieldDefault } from "../api";
import { validateMaterialAssignment } from "../materialCatalog";
import { GenContext, JsonObject, JsonValue, MaterialAssignment, MaterialLawSpec } from "../types";
import {
  DEM_CLUSTER_CUSTOM,
  DEM_CLUSTER_LAW,
  DEM_CLUSTER_SHAPES,
  demClusterBaseName,
  demClusterShape,
} from "./demClusters";

const SPHERE_LAW = "sphereMaterial";
const CLUSTER_LAW = DEM_CLUSTER_LAW;
const WALL_LAW = "wallMaterial";
const PARTICLES_CONDITION = "particles";
const CLUSTERS_CONDITION = "clusters";
const WALL_CONDITION = "wall";
const INLET_CONDITION = "inlet";

const SPHERE_MATERIAL: MaterialLawSpec = {
  id: SPHERE_LAW,
  // No constitutive-law block: DEM reads plain Variables (density, elastic
  // constants) per material, see the pinned MaterialsDEM.json shape.
  name: "",
  group: "DEM materials",
  variables: [
    { id: "PARTICLE_DENSITY", label: "Particle density [kg/m³]", type: "number", default: 2500, unit: "kg/m³" },
    { id: "YOUNG_MODULUS", label: "Young modulus [Pa]", type: "number", default: 1e9, unit: "Pa" },
    { id: "POISSON_RATIO", label: "Poisson ratio", type: "number", default: 0.2 },
    { id: "PARTICLE_SPHERICITY", label: "Particle sphericity", type: "number", default: 1 },
  ],
};

const CLUSTER_MATERIAL: MaterialLawSpec = {
  id: CLUSTER_LAW,
  name: "",
  group: "DEM materials",
  variables: [
    { id: "PARTICLE_DENSITY", label: "Particle density [kg/m³]", type: "number", default: 2500, unit: "kg/m³" },
    { id: "YOUNG_MODULUS", label: "Young modulus [Pa]", type: "number", default: 1e9, unit: "Pa" },
    { id: "POISSON_RATIO", label: "Poisson ratio", type: "number", default: 0.2 },
    { id: "PARTICLE_SPHERICITY", label: "Particle sphericity", type: "number", default: 1 },
    {
      id: "clusterShape",
      label: "Cluster shape",
      type: "enum",
      default: "beadcluster3D",
      options: [
        ...DEM_CLUSTER_SHAPES.map((s) => ({ value: s.id, label: s.label })),
        { value: DEM_CLUSTER_CUSTOM, label: "Custom file (.clu)" },
      ],
      help: "The built-in shape written beside the case as <shape>.clu, or a custom .clu file of your own (copied beside the case under its file name).",
    },
    {
      id: "clusterFile",
      label: "Cluster file (.clu)",
      type: "string",
      default: "",
      visibleWhen: { field: "clusterShape", equals: DEM_CLUSTER_CUSTOM },
      help: "Path to your .clu file (relative to the mesh folder or absolute); copied beside the case under its file name.",
    },
    { id: "breakableCluster", label: "Breakable cluster", type: "bool", default: false },
  ],
};

const WALL_MATERIAL: MaterialLawSpec = {
  id: WALL_LAW,
  name: "",
  group: "DEM materials",
  variables: [
    { id: "YOUNG_MODULUS", label: "Young modulus [Pa]", type: "number", default: 1e20, unit: "Pa" },
    { id: "POISSON_RATIO", label: "Poisson ratio", type: "number", default: 0.25 },
    { id: "COMPUTE_WEAR", label: "Compute wear", type: "bool", default: false },
  ],
};

/** The discontinuum contact law a form choice names, per dimension (registered names, DEM_application.cpp). */
function contactLawName(ctx: GenContext): string {
  const choice = asStr(ctx.values.contactLaw, "linearViscousCoulomb");
  const base =
    choice === "hertzViscousCoulomb"
      ? "DEM_D_Hertz_viscous_Coulomb"
      : choice === "linearSimpleCoulomb"
        ? "DEM_D_Linear_Simple_Coulomb"
        : "DEM_D_Linear_viscous_Coulomb";
  return ctx.domainSize === 2 && base !== "DEM_D_Linear_Simple_Coulomb" ? `${base}2D` : base;
}

interface DemMaterial {
  id: number;
  name: string;
  sphere: boolean;
  variables: JsonObject;
}

/**
 * The DEM materials document: deduplicated materials (one row per distinct
 * name+values), a contact relation for every sphere–sphere pair (including
 * self) and every sphere–wall pair, and the assignation table naming the
 * model part each material lands on. Refusals name the part.
 */
function demMaterialsDocument(ctx: GenContext): JsonObject {
  const problems: string[] = [];
  const sphereParts = new Set(ctx.assignments.filter((a) => a.conditionId === PARTICLES_CONDITION).map((a) => a.smpPath));
  const clusterParts = new Set(ctx.assignments.filter((a) => a.conditionId === CLUSTERS_CONDITION).map((a) => a.smpPath));
  const inletParts = new Set(ctx.assignments.filter((a) => a.conditionId === INLET_CONDITION).map((a) => a.smpPath));
  const wallParts = new Set(ctx.assignments.filter((a) => a.conditionId === WALL_CONDITION).map((a) => a.smpPath));
  const materials: DemMaterial[] = [];
  const byKey = new Map<string, DemMaterial>();
  const byPart = new Map<string, MaterialAssignment>();
  const assignation: JsonValue[] = [];

  for (const m of ctx.materials) {
    const law =
      m.lawId === SPHERE_LAW ? SPHERE_MATERIAL : m.lawId === CLUSTER_LAW ? CLUSTER_MATERIAL : m.lawId === WALL_LAW ? WALL_MATERIAL : undefined;
    if (!law) {
      problems.push(`"${m.smpPath}": material law "${m.lawId}" is not a DEM material law.`);
      continue;
    }
    const cluster = m.lawId === CLUSTER_LAW;
    const sphere = m.lawId === SPHERE_LAW || cluster;
    if (cluster && !clusterParts.has(m.smpPath)) {
      problems.push(`"${m.smpPath}": a cluster material is assigned but the part is not assigned as Clusters.`);
    }
    if (m.lawId === SPHERE_LAW && !sphereParts.has(m.smpPath) && !inletParts.has(m.smpPath)) {
      problems.push(`"${m.smpPath}": a sphere material is assigned but the part is not assigned as Particles or as an Inlet.`);
    }
    if (!sphere && !wallParts.has(m.smpPath)) {
      problems.push(`"${m.smpPath}": a wall material is assigned but the part is not assigned as a Wall.`);
    }
    if (byPart.has(m.smpPath)) {
      problems.push(`"${m.smpPath}": more than one DEM material is assigned to the same part.`);
    }
    byPart.set(m.smpPath, m);
    for (const issue of validateMaterialAssignment(law, m.values, m.preset)) {
      if (issue.severity === "error") problems.push(`"${m.smpPath}": ${issue.message}`);
    }
    const variables: JsonObject = {};
    for (const f of law.variables) {
      if (cluster && (f.id === "clusterShape" || f.id === "clusterFile" || f.id === "breakableCluster")) continue;
      variables[f.id] = m.values[f.id] !== undefined ? m.values[f.id] : fieldDefault(f);
    }
    if (cluster) {
      const shapeId = asStr(m.values.clusterShape, "beadcluster3D");
      const shape = demClusterShape(shapeId);
      const customFile = shapeId === DEM_CLUSTER_CUSTOM ? asStr(m.values.clusterFile, "") : "";
      const customName = customFile ? demClusterBaseName(customFile) : "";
      if (shapeId === DEM_CLUSTER_CUSTOM && !customName) {
        problems.push(`"${m.smpPath}": cluster shape is Custom but no cluster file is named.`);
      } else if (!shape && shapeId !== DEM_CLUSTER_CUSTOM) {
        problems.push(`"${m.smpPath}": cluster shape "${shapeId}" is not in the built-in library.`);
      } else {
        variables.CLUSTER_FILE_NAME = shape ? shape.fileName : customName;
        variables.BREAKABLE_CLUSTER = asBool(m.values.breakableCluster, false);
        variables.DEM_CONTINUUM_CONSTITUTIVE_LAW_NAME = ctx.domainSize === 2 ? "DEM_KDEM2D" : "DEM_KDEM";
      }
    }
    const presetName = m.preset?.name?.trim() ?? "";
    const key = `${m.lawId}|${presetName}|${JSON.stringify(variables)}`;
    let mat = byKey.get(key);
    if (!mat) {
      mat = { id: materials.length + 1, name: presetName || `mat${materials.length + 1}`, sphere, variables };
      materials.push(mat);
      byKey.set(key, mat);
    }
    // Inlet rows carry the integer material id (the pinned shape); the stage
    // resolves names and ids alike.
    const isInlet = sphere && inletParts.has(m.smpPath);
    assignation.push([
      dottedModelPart(isInlet ? "DEMInletPart" : cluster ? "ClusterPart" : sphere ? "SpheresPart" : "RigidFacePart", m.smpPath),
      isInlet ? mat.id : mat.name,
    ]);
  }
  for (const part of sphereParts) {
    if (!byPart.has(part)) problems.push(`"${part}": assigned as Particles but has no sphere material.`);
  }
  for (const part of clusterParts) {
    if (!byPart.has(part)) problems.push(`"${part}": assigned as Clusters but has no cluster material.`);
  }
  for (const part of inletParts) {
    if (!byPart.has(part)) problems.push(`"${part}": assigned as an Inlet but has no sphere material.`);
  }
  for (const part of wallParts) {
    if (!byPart.has(part)) problems.push(`"${part}": assigned as a Wall but has no wall material.`);
  }
  if (problems.length > 0) {
    throw new Error(`The DEM materials cannot be written, so no case files were written:\n- ${problems.join("\n- ")}`);
  }

  const relationVariables = (withWall: boolean): JsonObject => ({
    COEFFICIENT_OF_RESTITUTION: asNum(ctx.values.restitution, 0.2),
    STATIC_FRICTION: asNum(ctx.values.staticFriction, 0.5),
    DYNAMIC_FRICTION: asNum(ctx.values.dynamicFriction, 0.4),
    FRICTION_DECAY: asNum(ctx.values.frictionDecay, 500),
    ROLLING_FRICTION: asNum(ctx.values.rollingFriction, 0.01),
    ROLLING_FRICTION_WITH_WALLS: asNum(ctx.values.rollingFrictionWithWalls, 0.01),
    ...(withWall
      ? {
          SEVERITY_OF_WEAR: asNum(ctx.values.severityOfWear, 0.001),
          IMPACT_WEAR_SEVERITY: asNum(ctx.values.impactWearSeverity, 0.001),
          BRINELL_HARDNESS: asNum(ctx.values.brinellHardness, 200),
        }
      : {}),
    DEM_DISCONTINUUM_CONSTITUTIVE_LAW_NAME: contactLawName(ctx),
    DEM_ROLLING_FRICTION_MODEL_NAME: "DEMRollingFrictionModelConstantTorque",
  });
  const sphereMats = materials.filter((m) => m.sphere);
  const wallMats = materials.filter((m) => !m.sphere);
  const relations: JsonObject[] = [];
  const relation = (a: DemMaterial, b: DemMaterial, withWall: boolean): void => {
    relations.push({
      material_names_list: [a.name, b.name],
      material_ids_list: [a.id, b.id],
      Variables: relationVariables(withWall),
    });
  };
  for (let i = 0; i < sphereMats.length; i++) {
    for (let j = i; j < sphereMats.length; j++) relation(sphereMats[i], sphereMats[j], false);
  }
  for (const s of sphereMats) {
    for (const w of wallMats) relation(s, w, true);
  }

  return {
    materials: materials.map((m) => ({ material_name: m.name, material_id: m.id, Variables: m.variables })),
    material_relations: relations,
    material_assignation_table: assignation,
  };
}

/** The flat DEM solver document (GiDInterface's DEM writer / the pinned tests' shape). */
function demProjectParameters(ctx: GenContext): JsonObject {
  const v = ctx.values;
  const gravity = (v.gravity as JsonValue[] | undefined) ?? [0, 0, -9.81];
  const maxTimeStep = asNum(v.maxTimeStep, 1e-4);
  const outputTimeStep = asNum(v.outputTimeStep, 0);
  const post = (id: string, dflt: boolean): boolean => asBool(v[id], dflt);
  return {
    Dimension: ctx.domainSize,
    PeriodicDomainOption: false,
    BoundingBoxOption: false,
    AutomaticBoundingBoxOption: false,
    BoundingBoxEnlargementFactor: 1.0,
    dem_inlet_option: ctx.assignments.some((a) => a.conditionId === INLET_CONDITION),
    GravityX: asNum(gravity[0], 0),
    GravityY: asNum(gravity[1], 0),
    GravityZ: asNum(gravity[2], -9.81),
    RotationOption: asBool(v.rotationOption, true),
    CleanIndentationsOption: asBool(v.cleanIndentationsOption, false),
    solver_settings: {
      RemoveBallsInitiallyTouchingWalls: asBool(v.removeBallsInitiallyTouchingWalls, false),
      strategy: "sphere_strategy",
      material_import_settings: { materials_filename: ctx.materialsFileName },
    },
    VirtualMassCoefficient: asNum(v.virtualMassCoefficient, 1),
    RollingFrictionOption: asBool(v.rollingFrictionOption, false),
    GlobalDamping: asNum(v.globalDamping, 0),
    ContactMeshOption: false,
    OutputFileType: asStr(v.outputFileType, "Binary"),
    Multifile: asStr(v.multifile, "multiple_files"),
    ElementType: ctx.domainSize === 3 ? "SphericPartDEMElement3D" : "CylinderPartDEMElement2D",
    TranslationalIntegrationScheme: asStr(v.translationalScheme, "Symplectic_Euler"),
    RotationalIntegrationScheme: asStr(v.rotationalScheme, "Direct_Integration"),
    MaxTimeStep: maxTimeStep,
    FinalTime: asNum(v.finalTime, 1),
    NeighbourSearchFrequency: asNum(v.neighbourSearchFrequency, 50),
    SearchTolerance: asNum(v.searchTolerance, 0),
    GraphExportFreq: asNum(v.graphExportFreq, 1e-3),
    VelTrapGraphExportFreq: 1e-3,
    OutputTimeStep: outputTimeStep > 0 ? outputTimeStep : maxTimeStep,
    PostBoundingBox: post("postBoundingBox", false),
    PostLocalContactForce: post("postLocalContactForce", false),
    PostDisplacement: post("postDisplacement", false),
    PostRadius: post("postRadius", false),
    PostVelocity: post("postVelocity", true),
    PostAngularVelocity: post("postAngularVelocity", false),
    PostElasticForces: post("postElasticForces", false),
    PostContactForces: post("postContactForces", false),
    PostRigidElementForces: post("postRigidElementForces", false),
    PostTotalForces: post("postTotalForces", false),
    PostStressStrainOption: post("postStressStrain", false),
    PostTangentialElasticForces: post("postTangentialElasticForces", false),
    PostShearStress: post("postShearStress", false),
    PostPressure: post("postPressure", false),
    PostNonDimensionalVolumeWear: post("postNonDimensionalVolumeWear", false),
    PostParticleMoment: post("postParticleMoment", false),
    PostEulerAngles: post("postEulerAngles", false),
    PostRollingResistanceMoment: post("postRollingResistanceMoment", false),
    echo_level: asNum(v.echoLevel, 1),
    problem_name: ctx.mdpaStem,
  };
}

export const dem = defineProblemtype(
  {
    id: "dem",
    name: "DEM (particles)",
    description: "Discrete element particles over rigid FEM walls: seeded spheres, injectors, gravity and contact relations (DEMApplication)",
    icon: "ptDem",
    family: "solid",
    analysisStage: "KratosMultiphysics.DEMApplication.DEM_analysis_stage",
    applications: ["DEMApplication"],
    modelPartName: "SpheresPart",
    materialsFileName: "MaterialsDEM.json",
    primaryDocumentName: "ProjectParametersDEM.json",
    domainSizes: [2, 3],
    sections: [
      {
        id: "problem",
        label: "Problem data",
        groups: [
          { id: "gravity", label: "Gravity", icon: "ptGravity" },
          { id: "physics", label: "Physics", icon: "ptSolver" },
          { id: "time", label: "Time", icon: "ptTime" },
          { id: "contact", label: "Contact", icon: "ptConstraint" },
          { id: "output", label: "Output", icon: "ptSolver", collapsed: true },
        ],
        fields: [
          { id: "gravity", label: "Gravity [m/s²]", type: "vector3", default: [0, 0, -9.81], group: "gravity", unit: "m/s²" },
          { id: "rotationOption", label: "Rotational motion", type: "bool", default: true, group: "physics", help: "Integrate particle rotation (torques and angular velocity)." },
          { id: "translationalScheme", label: "Translational integration", type: "enum", default: "Symplectic_Euler", group: "physics", options: [{ value: "Symplectic_Euler" }, { value: "Forward_Euler" }, { value: "Taylor_Scheme" }, { value: "Velocity_Verlet" }, { value: "Newmark_Beta_Method" }] },
          { id: "rotationalScheme", label: "Rotational integration", type: "enum", default: "Direct_Integration", group: "physics", options: [{ value: "Direct_Integration" }, { value: "Runge_Kutta" }, { value: "Quaternion_Integration" }] },
          { id: "globalDamping", label: "Global damping", type: "number", default: 0, group: "physics" },
          { id: "virtualMassCoefficient", label: "Virtual mass coefficient", type: "number", default: 1, group: "physics" },
          { id: "rollingFrictionOption", label: "Rolling friction model", type: "bool", default: false, group: "physics" },
          { id: "cleanIndentationsOption", label: "Clean indentations", type: "bool", default: false, group: "physics", advanced: true },
          { id: "removeBallsInitiallyTouchingWalls", label: "Remove balls initially touching walls", type: "bool", default: false, group: "physics", advanced: true },
          { id: "maxTimeStep", label: "Time step [s]", type: "number", default: 1e-4, group: "time", unit: "s", min: 0 },
          { id: "finalTime", label: "End time [s]", type: "number", default: 1, group: "time", unit: "s", min: 0 },
          { id: "neighbourSearchFrequency", label: "Neighbour search frequency", type: "int", default: 50, group: "time", min: 1 },
          { id: "outputTimeStep", label: "Output time step [s]", type: "number", default: 0, group: "time", unit: "s", min: 0, help: "0 writes the time step itself." },
          { id: "graphExportFreq", label: "Graph export frequency [s]", type: "number", default: 1e-3, group: "time", unit: "s", min: 0, advanced: true },
          { id: "searchTolerance", label: "Search tolerance", type: "number", default: 0, group: "time", advanced: true },
          {
            id: "contactLaw",
            label: "Contact constitutive law",
            type: "enum",
            default: "linearViscousCoulomb",
            group: "contact",
            options: [
              { value: "linearViscousCoulomb", label: "Linear viscous Coulomb" },
              { value: "linearSimpleCoulomb", label: "Linear simple Coulomb" },
              { value: "hertzViscousCoulomb", label: "Hertz viscous Coulomb" },
            ],
            help: "One relation law for every material pair in this increment; per-pair laws are a later increment.",
          },
          { id: "staticFriction", label: "Static friction", type: "number", default: 0.5, group: "contact" },
          { id: "dynamicFriction", label: "Dynamic friction", type: "number", default: 0.4, group: "contact" },
          { id: "frictionDecay", label: "Friction decay", type: "number", default: 500, group: "contact" },
          { id: "restitution", label: "Coefficient of restitution", type: "number", default: 0.2, group: "contact" },
          { id: "rollingFriction", label: "Rolling friction", type: "number", default: 0.01, group: "contact" },
          { id: "rollingFrictionWithWalls", label: "Rolling friction with walls", type: "number", default: 0.01, group: "contact" },
          { id: "severityOfWear", label: "Wear severity (sphere–wall)", type: "number", default: 0.001, group: "contact", advanced: true },
          { id: "impactWearSeverity", label: "Impact wear severity (sphere–wall)", type: "number", default: 0.001, group: "contact", advanced: true },
          { id: "brinellHardness", label: "Brinell hardness (sphere–wall)", type: "number", default: 200, group: "contact", advanced: true },
          { id: "outputFileType", label: "Result file type", type: "enum", default: "Binary", group: "output", options: [{ value: "Binary" }, { value: "ASCII" }] },
          { id: "multifile", label: "Result files", type: "enum", default: "multiple_files", group: "output", options: [{ value: "multiple_files", label: "One file per step" }, { value: "single_file", label: "Single file" }] },
          { id: "postVelocity", label: "Post velocity", type: "bool", default: true, group: "output" },
          { id: "postDisplacement", label: "Post displacement", type: "bool", default: false, group: "output" },
          { id: "postRadius", label: "Post radius", type: "bool", default: false, group: "output" },
          { id: "postAngularVelocity", label: "Post angular velocity", type: "bool", default: false, group: "output" },
          { id: "postElasticForces", label: "Post elastic forces", type: "bool", default: false, group: "output" },
          { id: "postContactForces", label: "Post contact forces", type: "bool", default: false, group: "output" },
          { id: "postRigidElementForces", label: "Post rigid element forces", type: "bool", default: false, group: "output" },
          { id: "postTotalForces", label: "Post total forces", type: "bool", default: false, group: "output", advanced: true },
          { id: "postBoundingBox", label: "Post bounding box", type: "bool", default: false, group: "output", advanced: true },
          { id: "postLocalContactForce", label: "Post local contact force", type: "bool", default: false, group: "output", advanced: true },
          { id: "postStressStrain", label: "Post stress/strain", type: "bool", default: false, group: "output", advanced: true },
          { id: "postTangentialElasticForces", label: "Post tangential elastic forces", type: "bool", default: false, group: "output", advanced: true },
          { id: "postShearStress", label: "Post shear stress", type: "bool", default: false, group: "output", advanced: true },
          { id: "postPressure", label: "Post pressure", type: "bool", default: false, group: "output", advanced: true },
          { id: "postNonDimensionalVolumeWear", label: "Post volume wear", type: "bool", default: false, group: "output", advanced: true },
          { id: "postParticleMoment", label: "Post particle moment", type: "bool", default: false, group: "output", advanced: true },
          { id: "postEulerAngles", label: "Post Euler angles", type: "bool", default: false, group: "output", advanced: true },
          { id: "postRollingResistanceMoment", label: "Post rolling resistance moment", type: "bool", default: false, group: "output", advanced: true },
          { id: "echoLevel", label: "Echo level", type: "int", default: 1, min: 0, max: 3, advanced: true },
        ],
      },
    ],
    partsCondition: PARTICLES_CONDITION,
    splitMeshFiles: [
      {
        id: "particlesMesh",
        label: "Particles",
        tag: "DEM",
        conditionIds: [PARTICLES_CONDITION],
        blockNames: {
          elements: { "2D1N": "CylinderParticle2D", "3D1N": "SphericParticle3D" },
        },
        dropUnnamedBlocks: true,
        nodalRadiusFromElemental: true,
      },
      {
        id: "clustersMesh",
        label: "Clusters",
        tag: "DEM_Clusters",
        conditionIds: [CLUSTERS_CONDITION],
        blockNames: {
          elements: { "2D1N": "Cluster3D", "3D1N": "Cluster3D" },
        },
        dropUnnamedBlocks: true,
      },
      {
        id: "inletMesh",
        label: "Inlet",
        tag: "DEM_Inlet",
        conditionIds: [INLET_CONDITION],
        dropUnnamedBlocks: true,
        keepListedNodes: true,
        smpData: [
          { key: "RIGID_BODY_MOTION", field: "rigidBodyMotion", format: "bool01" },
          { key: "IDENTIFIER", value: "$partName" },
          {
            key: "INJECTOR_ELEMENT_TYPE",
            valueByDim: { 2: "CylinderParticle2D", 3: "SphericParticle3D" },
          },
          { key: "ELEMENT_TYPE", value: "Cluster3D", when: { field: "clusterShape", notEmpty: true } },
          {
            key: "ELEMENT_TYPE",
            valueByDim: { 2: "CylinderParticle2D", 3: "SphericParticle3D" },
          },
          { key: "CONTAINS_CLUSTERS", value: 1, when: { field: "clusterShape", notEmpty: true } },
          { key: "CONTAINS_CLUSTERS", value: 0 },
          { key: "CLUSTER_FILE_NAME", field: "clusterFile", format: "basename", when: { field: "clusterShape", equals: DEM_CLUSTER_CUSTOM } },
          { key: "CLUSTER_FILE_NAME", field: "clusterShape", suffix: ".clu", when: { field: "clusterShape", notEmpty: true } },
          { key: "VELOCITY", field: "velocity", format: "vector3bracket" },
          { key: "MAX_RAND_DEVIATION_ANGLE", field: "maxRandDeviationAngle" },
          { key: "INLET_NUMBER_OF_PARTICLES", field: "particleCount" },
          { key: "IMPOSED_MASS_FLOW_OPTION", field: "imposedMassFlow", format: "bool01" },
          { key: "INLET_START_TIME", field: "startTime" },
          { key: "INLET_STOP_TIME", field: "stopTime" },
          { key: "RADIUS", field: "radius" },
          { key: "PROBABILITY_DISTRIBUTION", field: "distribution" },
          { key: "STANDARD_DEVIATION", field: "standardDeviation" },
          { key: "DENSE_INLET", field: "denseInlet", format: "bool01" },
        ],
      },
      {
        id: "wallsMesh",
        label: "Walls",
        tag: "DEM_FEM_boundary",
        conditionIds: [WALL_CONDITION],
        flipElementsToConditions: true,
        dropUnnamedBlocks: true,
        blockNames: {
          conditions: {
            "2D2N": "RigidEdge2D2N",
            "3D1N": "RigidFace3D1N",
            "3D2N": "RigidFace3D2N",
            "3D3N": "RigidFace3D3N",
            "3D4N": "RigidFace3D4N",
          },
        },
      },
    ],
    conditions: [
      {
        id: PARTICLES_CONDITION,
        label: "Particles",
        list: "list_other_processes",
        target: "volume",
        fields: [],
        processTemplate: {},
        noProcess: true,
        help: "Marks a SubModelPart holding the DEM spheres (seed it with the particle seeding operation); assign a sphere material to it. Written to the <stem>DEM.mdpa file.",
      },
      {
        id: WALL_CONDITION,
        label: "Wall",
        list: "list_other_processes",
        target: "surface",
        fields: [],
        processTemplate: {},
        noProcess: true,
        help: "Marks a surface SubModelPart as a rigid FEM wall; assign a wall material to it. Written to the <stem>DEM_FEM_boundary.mdpa file as RigidFace conditions.",
      },
      {
        id: CLUSTERS_CONDITION,
        label: "Clusters",
        list: "list_other_processes",
        target: "any",
        fields: [],
        processTemplate: {},
        noProcess: true,
        help: "Marks a SubModelPart holding pre-placed cluster elements (one node each); assign a cluster material (shape) to it. Written to the <stem>DEM_Clusters.mdpa file. Inlet-injected clusters are a later increment.",
      },
      {
        id: INLET_CONDITION,
        label: "Inlet",
        list: "list_other_processes",
        target: "any",
        fields: [
          { id: "velocity", label: "Velocity [m/s]", type: "vector3", default: [0, -1, 0], unit: "m/s" },
          { id: "radius", label: "Particle radius [m]", type: "number", default: 0.05, unit: "m", min: 0 },
          { id: "particleCount", label: "Number of particles", type: "number", default: 1000, min: 0 },
          { id: "startTime", label: "Start time [s]", type: "number", default: 0, unit: "s", min: 0 },
          { id: "stopTime", label: "Stop time [s]", type: "number", default: 1, unit: "s", min: 0 },
          { id: "maxRandDeviationAngle", label: "Max. random deviation angle [°]", type: "number", default: 0, min: 0 },
          { id: "imposedMassFlow", label: "Imposed mass flow", type: "bool", default: false, advanced: true },
          {
            id: "distribution",
            label: "Probability distribution",
            type: "enum",
            default: "normal",
            options: [{ value: "normal" }, { value: "lognormal" }],
            advanced: true,
          },
          { id: "standardDeviation", label: "Standard deviation", type: "number", default: 0, min: 0, advanced: true },
          { id: "denseInlet", label: "Dense inlet", type: "bool", default: false, advanced: true },
          { id: "rigidBodyMotion", label: "Rigid body motion", type: "bool", default: false, advanced: true },
          {
            id: "clusterShape",
            label: "Inject clusters",
            type: "enum",
            default: "",
            options: [
              { value: "", label: "None (spheres)" },
              ...DEM_CLUSTER_SHAPES.map((s) => ({ value: s.id, label: s.label })),
              { value: DEM_CLUSTER_CUSTOM, label: "Custom file (.clu)" },
            ],
            help: "Inject this cluster shape instead of single spheres; the .clu is written beside the case.",
          },
          {
            id: "clusterFile",
            label: "Cluster file (.clu)",
            type: "string",
            default: "",
            visibleWhen: { field: "clusterShape", equals: DEM_CLUSTER_CUSTOM },
            help: "Path to your .clu file (relative to the mesh folder or absolute); copied beside the case under its file name.",
          },
        ],
        processTemplate: {},
        noProcess: true,
        help: "Marks a part as a particle injector (one node per injector); assign a sphere material to it. Written to the <stem>DEM_Inlet.mdpa file with its injection settings. Moving inlets are a later increment.",
      },
    ],
    materialLaws: [SPHERE_MATERIAL, CLUSTER_MATERIAL, WALL_MATERIAL],
    output: { nodalDefaults: ["DISPLACEMENT", "VELOCITY", "RADIUS"] },
  },
  {
    mainScript: () => demMainKratosPy("ProjectParametersDEM.json"),
    // The flat DEM document replaces the assembled one wholesale.
    solverSettings: () => ({}),
    postProcess: (_doc, ctx) => demProjectParameters(ctx),
    materialsDocument: (ctx) => demMaterialsDocument(ctx),
    // One .clu per distinct cluster shape in use (pre-placed cluster
    // materials and cluster inlets), written verbatim from the built-in
    // library and hashed like every extra file.
    extraFiles: (ctx) => {
      const seen = new Set<string>();
      const files: { name: string; content: string }[] = [];
      const emit = (shapeId: string): void => {
        const shape = demClusterShape(shapeId);
        if (shape && !seen.has(shape.fileName)) {
          seen.add(shape.fileName);
          files.push({ name: shape.fileName, content: shape.content });
        }
      };
      for (const m of ctx.materials) {
        if (m.lawId !== CLUSTER_LAW) continue;
        emit(asStr(m.values.clusterShape, "beadcluster3D"));
      }
      for (const a of ctx.assignments) {
        if (a.conditionId !== INLET_CONDITION) continue;
        const shapeId = asStr(a.values.clusterShape, "");
        if (shapeId) emit(shapeId);
      }
      return files;
    },
    validate: (ctx) => {
      const problems: string[] = [];
      const particles = ctx.assignments.filter((a) => a.conditionId === PARTICLES_CONDITION);
      if (particles.length === 0) {
        problems.push("Assign at least one part as Particles and give it a sphere material (seed the part with the particle seeding operation first).");
      }
      for (const a of particles) {
        if (!ctx.subModelParts.includes(a.smpPath)) {
          problems.push(`Particles part "${a.smpPath}" is not in this mesh.`);
        }
      }
      for (const a of ctx.assignments.filter((x) => x.conditionId === WALL_CONDITION)) {
        if (!ctx.subModelParts.includes(a.smpPath)) {
          problems.push(`Wall part "${a.smpPath}" is not in this mesh.`);
        }
      }
      for (const a of ctx.assignments.filter((x) => x.conditionId === INLET_CONDITION)) {
        if (!ctx.subModelParts.includes(a.smpPath)) {
          problems.push(`Inlet part "${a.smpPath}" is not in this mesh.`);
        }
      }
      for (const a of ctx.assignments.filter((x) => x.conditionId === CLUSTERS_CONDITION)) {
        if (!ctx.subModelParts.includes(a.smpPath)) {
          problems.push(`Clusters part "${a.smpPath}" is not in this mesh.`);
        }
      }
      return problems;
    },
  }
);
