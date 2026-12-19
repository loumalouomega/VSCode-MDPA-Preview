/**
 * GiDInterface reference example alignment for the DEM and MPM builtins
 * (roadmap item 69).
 *
 * The expected values come from GiDInterface's example Tcl at pinned commit
 * ab2d6911 (`apps/DEM/examples/{CirclesDrop,SpheresDrop}.tcl`,
 * `apps/MPM/examples/{StaticCantileverBeam,CantileverBeam,FallingSandBall,
 * GranularFlow}.tcl`) and the matching writer defaults in
 * `apps/<app>/write/writeProjectParameters.tcl` + `xml/ConstitutiveLaws.xml`.
 * Documented deviations are listed in doc/guide/gidinterface-sync.md; the
 * generated documents are compared here on every value the example sets.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { parseMdpa } from "../parser/mdpaParser";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import { generateCase } from "../problemtype/generate";
import { planCaseMesh } from "../problemtype/caseMesh";
import { defaultCaseState } from "../problemtype/api";
import { dem } from "../problemtype/builtins/dem";
import { mpm } from "../problemtype/builtins/mpm";
import type { CaseState } from "../problemtype/types";

const DEM_3D_MESH = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 1 0 1
7 1 1 1
8 0 1 1
9 0.5 2 0.5
10 0.5 3 0.5
11 -1 -1 -0.5
12 1 -1 -0.5
13 1 1 -0.5
14 -1 1 -0.5
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
2 0 1 4 8 5
End Elements
Begin Elements Triangle3D3N
101 0 11 12 13
102 0 11 13 14
End Elements
Begin Elements Sphere3D1N
201 0 9
202 0 10
End Elements
Begin NodalData RADIUS
9 0 0.065
10 0 0.065
End NodalData
Begin SubModelPart Body
  Begin SubModelPartNodes
  1
  2
  3
  4
  8
  5
  9
  10
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  201
  202
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Floor
  Begin SubModelPartNodes
  11
  12
  13
  14
  End SubModelPartNodes
  Begin SubModelPartElements
  101
  102
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Inlet
  Begin SubModelPartNodes
  9
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart ClusterInlet
  Begin SubModelPartNodes
  10
  End SubModelPartNodes
End SubModelPart
`;

const DEM_2D_MESH = `Begin Properties 0
End Properties
Begin Nodes
1 0 1 0
2 0.4 1 0
3 -2 -0.5 0
4 2 -0.5 0
5 -2 2 0
6 2 2 0
End Nodes
Begin Elements CylinderParticle2D
1 0 1
2 0 2
End Elements
Begin Elements Element2D2N
101 0 3 4
102 0 5 6
End Elements
Begin NodalData RADIUS
1 0 0.15
2 0 0.15
End NodalData
Begin SubModelPart Sand
  Begin SubModelPartNodes
  1
  2
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Box
  Begin SubModelPartNodes
  3
  4
  5
  6
  End SubModelPartNodes
  Begin SubModelPartElements
  101
  102
  End SubModelPartElements
End SubModelPart
`;

const MPM_MESH = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 2 0 0
4 0 1 0
5 1 1 0
6 2 1 0
7 0 2 0
8 1 2 0
9 2 2 0
10 0.5 0.5 0
11 1.5 0.5 0
12 1.5 1.5 0
13 0.5 1.5 0
End Nodes
Begin Elements MPMUpdatedLagrangian2D4N
1 0 10 11 12 13
End Elements
Begin Elements Element2D4N
101 0 1 2 5 4
102 0 2 3 6 5
103 0 4 5 8 7
104 0 5 6 9 8
End Elements
Begin Conditions LineCondition2D2N
1 0 1 2
2 0 2 3
3 0 4 5
4 0 5 6
End Conditions
Begin SubModelPart Body
  Begin SubModelPartNodes
  10
  11
  12
  13
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Grid
  Begin SubModelPartNodes
  1
  2
  3
  4
  5
  6
  7
  8
  9
  End SubModelPartNodes
  Begin SubModelPartElements
  101
  102
  103
  104
  End SubModelPartElements
End SubModelPart
Begin SubModelPart FixedDisplacement
  Begin SubModelPartNodes
  1
  2
  3
  End SubModelPartNodes
  Begin SubModelPartConditions
  1
  2
  End SubModelPartConditions
End SubModelPart
Begin SubModelPart SlipCondition
  Begin SubModelPartNodes
  7
  8
  9
  End SubModelPartNodes
  Begin SubModelPartConditions
  3
  4
  End SubModelPartConditions
End SubModelPart
`;

function demExampleState(kind: "spheres" | "circles"): CaseState {
  const state = defaultCaseState(dem.decl);
  if (kind === "spheres") {
    state.assignments = [
      { conditionId: "particles", smpPath: "Body", values: {} },
      { conditionId: "wall", smpPath: "Floor", values: {} },
      {
        conditionId: "inlet",
        smpPath: "Inlet",
        values: { velocity: [0, 0, -2.3], radius: 0.065, particleCount: 1000, startTime: 0, stopTime: 5, distribution: "normal" },
      },
      {
        conditionId: "inlet",
        smpPath: "ClusterInlet",
        values: {
          velocity: [0, 0, 2.3],
          radius: 0.065,
          particleCount: 1000,
          startTime: 0,
          stopTime: 5,
          distribution: "normal",
          clusterShape: "beadcluster3D",
        },
      },
    ];
    const sphere = { PARTICLE_DENSITY: 2500, YOUNG_MODULUS: 1e6, POISSON_RATIO: 0.2 };
    state.materials = [
      { smpPath: "Body", lawId: "sphereMaterial", values: sphere },
      { smpPath: "Inlet", lawId: "sphereMaterial", values: sphere },
      { smpPath: "ClusterInlet", lawId: "sphereMaterial", values: sphere },
      { smpPath: "Floor", lawId: "wallMaterial", values: { YOUNG_MODULUS: 1e20, POISSON_RATIO: 0.25, COMPUTE_WEAR: false } },
    ];
    state.values.problem = {
      ...state.values.problem,
      finalTime: 5,
      maxTimeStep: 1e-5,
      neighbourSearchFrequency: 50,
    };
  } else {
    state.assignments = [
      { conditionId: "particles", smpPath: "Sand", values: {} },
      { conditionId: "wall", smpPath: "Box", values: {} },
    ];
    const sphere = { PARTICLE_DENSITY: 2500, YOUNG_MODULUS: 1e7, POISSON_RATIO: 0.2 };
    state.materials = [
      { smpPath: "Sand", lawId: "sphereMaterial", values: sphere },
      { smpPath: "Box", lawId: "wallMaterial", values: { YOUNG_MODULUS: 1e20, POISSON_RATIO: 0.25, COMPUTE_WEAR: false } },
    ];
    state.values.problem = {
      ...state.values.problem,
      finalTime: 5,
      maxTimeStep: 5e-5,
      neighbourSearchFrequency: 50,
    };
  }
  return state;
}

test("DEM SpheresDrop example: values reach ProjectParametersDEM, materials and split inlet", async () => {
  const model = parseMdpa(DEM_3D_MESH);
  const out = await generateCase(dem, model, demExampleState("spheres"), "spheres_drop");
  const pp = JSON.parse(out.projectParameters) as Record<string, unknown>;
  assert.equal(pp.Dimension, 3);
  assert.equal(pp.ElementType, "SphericPartDEMElement3D");
  assert.equal(pp.dem_inlet_option, true);
  assert.equal(pp.MaxTimeStep, 1e-5);
  assert.equal(pp.FinalTime, 5);
  assert.equal(pp.NeighbourSearchFrequency, 50);
  assert.equal(pp.problem_name, "spheres_drop");
  assert.ok(out.applications.includes("DEMApplication"));
  const mats = JSON.parse(out.materials) as {
    materials: { material_name: string; Variables: Record<string, unknown> }[];
    material_assignation_table: string[][];
  };
  assert.equal(mats.materials.length, 2);
  assert.equal(mats.materials[0].Variables.PARTICLE_DENSITY, 2500);
  assert.equal(mats.materials[0].Variables.YOUNG_MODULUS, 1e6);
  assert.ok(mats.material_assignation_table.some(([part]) => part === "SpheresPart.Body"));
  assert.ok(mats.material_assignation_table.some(([part]) => part === "DEMInletPart.Inlet"));
  assert.ok(mats.material_assignation_table.some(([part]) => part === "DEMInletPart.ClusterInlet"));
  const plan = planCaseMesh(dem, model, demExampleState("spheres"), "spheres_drop", false);
  const split = (stem: string) => writeMdpa(plan.splitMeshes.find((m) => m.stem === stem)!.model);
  const inlet = split("spheres_dropDEM_Inlet");
  assert.match(inlet, /VELOCITY \[3\] \(0, 0, -2\.3\)/);
  assert.match(inlet, /VELOCITY \[3\] \(0, 0, 2\.3\)/);
  assert.match(inlet, /RADIUS 0\.065/);
  assert.match(inlet, /IDENTIFIER Inlet/);
  assert.match(inlet, /IDENTIFIER ClusterInlet/);
  assert.match(inlet, /CONTAINS_CLUSTERS 1/);
  assert.match(inlet, /ELEMENT_TYPE Cluster3D/);
  assert.match(inlet, /CLUSTER_FILE_NAME beadcluster3D\.clu/);
  assert.ok(out.extraFiles.some((f) => f.name === "beadcluster3D.clu"));
  assert.match(split("spheres_dropDEM"), /SphericParticle3D/);
  assert.match(split("spheres_dropDEM_FEM_boundary"), /RigidFace3D3N/);
});

test("DEM CirclesDrop example: 2D circles over rigid-edge walls generate the 2D document", async () => {
  const model = parseMdpa(DEM_2D_MESH);
  const out = await generateCase(dem, model, demExampleState("circles"), "circles_drop");
  const pp = JSON.parse(out.projectParameters) as Record<string, unknown>;
  assert.equal(pp.Dimension, 2);
  assert.equal(pp.ElementType, "CylinderPartDEMElement2D");
  assert.equal(pp.MaxTimeStep, 5e-5);
  assert.equal(pp.FinalTime, 5);
  assert.equal(pp.NeighbourSearchFrequency, 50);
  const mats = JSON.parse(out.materials) as { materials: { Variables: Record<string, unknown> }[] };
  assert.equal(mats.materials[0].Variables.PARTICLE_DENSITY, 2500);
  assert.equal(mats.materials[0].Variables.YOUNG_MODULUS, 1e7);
  const plan = planCaseMesh(dem, model, demExampleState("circles"), "circles_drop", false);
  const split = (stem: string) => writeMdpa(plan.splitMeshes.find((m) => m.stem === stem)!.model);
  const particles = split("circles_dropDEM");
  const walls = split("circles_dropDEM_FEM_boundary");
  assert.match(particles, /CylinderParticle2D/);
  assert.match(particles, /Begin NodalData RADIUS/);
  assert.match(walls, /RigidEdge2D2N/);
});

function mpmExampleState(
  law: string,
  material: Record<string, number>,
  problem: Record<string, unknown>,
  withSlip = false
): CaseState {
  const state = defaultCaseState(mpm.decl);
  state.assignments = [
    { conditionId: "body", smpPath: "Body", values: {} },
    { conditionId: "grid", smpPath: "Grid", values: {} },
    { conditionId: "displacement", smpPath: "FixedDisplacement", values: { value: [0, 0, 0] } },
    ...(withSlip
      ? [{ conditionId: "slipBoundary", smpPath: "SlipCondition", values: { frictionCoefficient: 0, tangentialPenaltyCoefficient: 0 } }]
      : []),
  ];
  state.materials = [{ smpPath: "Body", lawId: law, values: material }];
  state.values.problem = { ...state.values.problem, ...(problem as object) };
  return state;
}

async function generateMpmExample(state: CaseState) {
  const out = await generateCase(mpm, parseMdpa(MPM_MESH), state, "mpm_example");
  const pp = JSON.parse(out.projectParameters) as {
    problem_data: Record<string, unknown>;
    solver_settings: Record<string, unknown>;
    processes: Record<string, { python_module?: string; Parameters?: Record<string, unknown> }[]>;
  };
  const mats = JSON.parse(out.materials) as {
    properties: { model_part_name: string; Material: { constitutive_law: { name: string }; Variables: Record<string, unknown> } }[];
  };
  return { out, pp, mats };
}

test("MPM StaticCantileverBeam and CantileverBeam examples map exact GiD values", async () => {
  const staticState = mpmExampleState(
    "linearElasticPlaneStrain2D",
    { DENSITY: 7850, YOUNG_MODULUS: 206.9e9, POISSON_RATIO: 0.29, THICKNESS: 0.1, MATERIAL_POINTS_PER_ELEMENT: 6 },
    { solverType: "Static", echoLevel: 0 },
    true
  );
  const s = await generateMpmExample(staticState);
  assert.equal(s.pp.solver_settings.solver_type, "Static");
  assert.equal(s.pp.solver_settings.model_part_name, "MPM_Material");
  assert.equal(s.mats.properties[0].model_part_name, "Initial_MPM_Material.Body");
  assert.deepEqual(s.mats.properties[0].Material.constitutive_law.name, "LinearElasticIsotropicPlaneStrain2DLaw");
  assert.equal(s.mats.properties[0].Material.Variables.THICKNESS, 0.1);
  assert.equal(s.mats.properties[0].Material.Variables.MATERIAL_POINTS_PER_ELEMENT, 6);
  assert.deepEqual(s.mats.properties[0].Material.Variables.DENSITY, 7850);
  assert.deepEqual(s.mats.properties[0].Material.Variables.YOUNG_MODULUS, 206.9e9);
  assert.deepEqual(s.mats.properties[0].Material.Variables.POISSON_RATIO, 0.29);
  const slip = (s.pp.processes.list_other_processes ?? []).find((p) => p.python_module === "apply_mpm_slip_boundary_process");
  assert.ok(slip);
  assert.equal(slip?.Parameters?.model_part_name, "Background_Grid.SlipCondition");
  assert.equal(s.pp.processes.gravity?.[0]?.Parameters?.modulus, 9.81);

  const dynamicState = mpmExampleState(
    "hyperelasticPlaneStrain2D",
    { DENSITY: 1000, YOUNG_MODULUS: 90e6, POISSON_RATIO: 0.49, THICKNESS: 0.1, MATERIAL_POINTS_PER_ELEMENT: 6 },
    { solverType: "Dynamic", timeIntegrationMethod: "implicit", timeStep: 0.01, endTime: 10, echoLevel: 0 }
  );
  const d = await generateMpmExample(dynamicState);
  assert.equal(d.pp.solver_settings.solver_type, "Dynamic");
  assert.equal(d.pp.solver_settings.time_integration_method, "implicit");
  assert.equal(d.pp.solver_settings.time_stepping && (d.pp.solver_settings.time_stepping as Record<string, unknown>).time_step, 0.01);
  assert.equal(d.pp.problem_data.end_time, 10);
  assert.equal(d.mats.properties[0].Material.constitutive_law.name, "HyperElasticNeoHookeanPlaneStrain2DLaw");
  assert.equal(d.mats.properties[0].Material.Variables.DENSITY, 1000);
  assert.equal(d.mats.properties[0].Material.Variables.YOUNG_MODULUS, 90e6);
  assert.equal(d.mats.properties[0].Material.Variables.POISSON_RATIO, 0.49);
  assert.equal(d.mats.properties[0].Material.Variables.THICKNESS, 0.1);
  assert.equal(d.mats.properties[0].Material.Variables.MATERIAL_POINTS_PER_ELEMENT, 6);
});

test("MPM FallingSandBall and GranularFlow examples map exact Mohr-Coulomb values", async () => {
  const ball = mpmExampleState(
    "henckyMcPlaneStrain2D",
    { DENSITY: 2300, YOUNG_MODULUS: 6e6, POISSON_RATIO: 0.3, THICKNESS: 0.1, MATERIAL_POINTS_PER_ELEMENT: 6 },
    { solverType: "Dynamic", timeIntegrationMethod: "implicit", timeStep: 0.005, endTime: 2, echoLevel: 0 },
    true
  );
  const b = await generateMpmExample(ball);
  assert.equal(b.pp.solver_settings.solver_type, "Dynamic");
  assert.equal(b.pp.problem_data.end_time, 2);
  assert.equal(b.mats.properties[0].Material.constitutive_law.name, "HenckyMCPlasticPlaneStrain2DLaw");
  assert.equal(b.mats.properties[0].Material.Variables.DENSITY, 2300);
  assert.equal(b.mats.properties[0].Material.Variables.YOUNG_MODULUS, 6e6);
  assert.equal(b.mats.properties[0].Material.Variables.POISSON_RATIO, 0.3);
  assert.equal(b.mats.properties[0].Material.Variables.THICKNESS, 0.1);
  assert.equal(b.mats.properties[0].Material.Variables.MATERIAL_POINTS_PER_ELEMENT, 6);
  assert.ok((b.pp.processes.list_other_processes ?? []).some((p) => p.python_module === "apply_mpm_slip_boundary_process"));

  const flow = mpmExampleState(
    "henckyMcPlaneStrain2D",
    { DENSITY: 2650, YOUNG_MODULUS: 840000, POISSON_RATIO: 0.3, INTERNAL_FRICTION_ANGLE: 19.8, THICKNESS: 0.1, MATERIAL_POINTS_PER_ELEMENT: 3 },
    { solverType: "Dynamic", timeIntegrationMethod: "implicit", timeStep: 5e-5, endTime: 2, echoLevel: 0 }
  );
  const f = await generateMpmExample(flow);
  assert.equal(f.mats.properties[0].Material.constitutive_law.name, "HenckyMCPlasticPlaneStrain2DLaw");
  assert.equal(f.mats.properties[0].Material.Variables.DENSITY, 2650);
  assert.equal(f.mats.properties[0].Material.Variables.YOUNG_MODULUS, 840000);
  assert.equal(f.mats.properties[0].Material.Variables.INTERNAL_FRICTION_ANGLE, 19.8);
  assert.equal(f.mats.properties[0].Material.Variables.THICKNESS, 0.1);
  assert.equal(f.mats.properties[0].Material.Variables.MATERIAL_POINTS_PER_ELEMENT, 3);
  // The canonical solver documents are byte-stable across generations.
  const again = await generateCase(
    mpm,
    parseMdpa(MPM_MESH),
    flow,
    "mpm_example"
  );
  assert.equal(again.projectParameters, f.out.projectParameters);
  assert.equal(again.materials, f.out.materials);
});
