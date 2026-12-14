import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import { seedParticles } from "../parser/particleSeed";
import { generateCase } from "../problemtype/generate";
import { planCaseMesh } from "../problemtype/caseMesh";
import { defaultCaseState } from "../problemtype/api";
import { dem } from "../problemtype/builtins/dem";
import type { CaseState } from "../problemtype/types";

// Unit cube of tets (a seeding body) plus a two-triangle floor part.
const MDPA = `Begin Properties 0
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
9 0.5 0.5 0.5
10 -1 -1 -0.5
11 1 -1 -0.5
12 1 1 -0.5
13 -1 1 -0.5
14 0.5 2 0.5
15 0.2 0.2 0.2
16 0.6 0.2 0.2
End Nodes
Begin Elements Element3D4N
1 0 9 1 8 5
2 0 9 3 2 7
3 0 9 1 2 6
4 0 9 4 3 8
5 0 9 5 6 1
6 0 9 7 6 3
End Elements
Begin Elements Triangle3D3N
101 0 10 11 12
102 0 10 12 13
End Elements
Begin Elements Sphere3D1N
201 0 15
202 0 16
End Elements
Begin NodalData CHARACTERISTIC_LENGTH
15 0 0.4
16 0 0.4
End NodalData
Begin SubModelPart Body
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
  1
  2
  3
  4
  5
  6
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Floor
  Begin SubModelPartNodes
  10
  11
  12
  13
  End SubModelPartNodes
  Begin SubModelPartElements
  101
  102
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Inlet1
  Begin SubModelPartNodes
  14
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Clusters
  Begin SubModelPartNodes
  15
  16
  End SubModelPartNodes
  Begin SubModelPartElements
  201
  202
  End SubModelPartElements
End SubModelPart
`;

function seededModel() {
  const model = parseMdpa(MDPA);
  const seeded = seedParticles(model, { part: "Body", count: 6, radius: 0.08, seed: 7 });
  assert.ok("model" in seeded);
  return seeded.model;
}

function demState(): CaseState {
  const state = defaultCaseState(dem.decl);
  state.assignments = [
    { conditionId: "particles", smpPath: "Body", values: {} },
    { conditionId: "wall", smpPath: "Floor", values: {} },
  ];
  state.materials = [
    { smpPath: "Body", lawId: "sphereMaterial", values: { PARTICLE_DENSITY: 2800, YOUNG_MODULUS: 4.8e10, POISSON_RATIO: 0.2 } },
    { smpPath: "Floor", lawId: "wallMaterial", values: { YOUNG_MODULUS: 1e20, POISSON_RATIO: 0.25, COMPUTE_WEAR: false } },
  ];
  return state;
}

test("split files: spheres renamed with nodal RADIUS, walls flipped to conditions", () => {
  const plan = planCaseMesh(dem, seededModel(), demState(), "case", false);
  assert.deepEqual(plan.splitMeshes.map((m) => m.stem), ["caseDEM", "caseDEM_FEM_boundary"]);

  const spheres = plan.splitMeshes[0].model;
  assert.equal(spheres.blocks.length, 1);
  assert.equal(spheres.blocks[0].name, "SphericParticle3D");
  assert.equal(spheres.blocks[0].kind, "Elements");
  assert.equal(spheres.blocks[0].count, 6);
  // Only the sphere nodes survive (the background tets are dropped).
  assert.equal(spheres.nodeCount, 6);
  const radius = spheres.fields.find((f) => f.variable === "RADIUS")!;
  assert.equal(radius.kind, "Nodal");
  assert.equal(radius.ids.length, 6);
  assert.ok([...radius.values].every((v) => v === 0.08));
  assert.equal(spheres.fields.some((f) => f.kind === "Elemental"), false);

  const walls = plan.splitMeshes[1].model;
  assert.equal(walls.blocks.length, 1);
  assert.equal(walls.blocks[0].name, "RigidFace3D3N");
  assert.equal(walls.blocks[0].kind, "Conditions");
  assert.equal(walls.blocks[0].count, 2);
  const floor = walls.subModelParts.find((p) => p.name === "Floor")!;
  assert.deepEqual([...floor.conditionIds], [101, 102]);
  assert.deepEqual([...floor.elementIds], []);

  // No wall assignment: the walls file is skipped entirely.
  const noWall = demState();
  noWall.assignments = noWall.assignments.filter((a) => a.conditionId !== "wall");
  noWall.materials = noWall.materials.filter((m) => m.lawId !== "wallMaterial");
  const plan2 = planCaseMesh(dem, seededModel(), noWall, "case", false);
  assert.deepEqual(plan2.splitMeshes.map((m) => m.stem), ["caseDEM"]);
});

test("generated documents match the pinned DEM shape", async () => {
  const out = await generateCase(dem, seededModel(), demState(), "case");
  assert.equal(out.primaryDocumentName, "ProjectParametersDEM.json");
  assert.equal(out.materialsFileName, "MaterialsDEM.json");
  const pp = JSON.parse(out.projectParameters) as Record<string, unknown>;
  assert.equal(pp.Dimension, 3);
  assert.equal(pp.GravityZ, -9.81);
  assert.equal(pp.dem_inlet_option, false);
  assert.deepEqual(pp.solver_settings, {
    RemoveBallsInitiallyTouchingWalls: false,
    strategy: "sphere_strategy",
    material_import_settings: { materials_filename: "MaterialsDEM.json" },
  });
  assert.equal(pp.ElementType, "SphericPartDEMElement3D");
  assert.equal(pp.problem_name, "case");
  assert.equal(pp.PostVelocity, true);
  assert.ok(out.applications.includes("DEMApplication"));
  assert.match(out.mainScript, /DEM_analysis_stage/);
  assert.match(out.mainScript, /ProjectParametersDEM\.json/);

  const mats = JSON.parse(out.materials) as {
    materials: { material_name: string; material_id: number; Variables: Record<string, unknown> }[];
    material_relations: { material_names_list: string[]; Variables: Record<string, unknown> }[];
    material_assignation_table: string[][];
  };
  assert.deepEqual(mats.materials.map((m) => m.material_name), ["mat1", "mat2"]);
  assert.equal(mats.materials[0].Variables.PARTICLE_DENSITY, 2800);
  assert.equal(mats.materials[1].Variables.YOUNG_MODULUS, 1e20);
  assert.equal(mats.material_relations.length, 2);
  assert.deepEqual(mats.material_relations[0].material_names_list, ["mat1", "mat1"]);
  assert.equal(mats.material_relations[0].Variables.DEM_DISCONTINUUM_CONSTITUTIVE_LAW_NAME, "DEM_D_Linear_viscous_Coulomb");
  assert.equal("SEVERITY_OF_WEAR" in mats.material_relations[0].Variables, false);
  assert.deepEqual(mats.material_relations[1].material_names_list, ["mat1", "mat2"]);
  assert.equal(mats.material_relations[1].Variables.SEVERITY_OF_WEAR, 0.001);
  assert.deepEqual(mats.material_assignation_table, [
    ["SpheresPart.Body", "mat1"],
    ["RigidFacePart.Floor", "mat2"],
  ]);
});

function demStateWithInlet(): CaseState {
  const state = demState();
  state.assignments = [
    ...state.assignments,
    {
      conditionId: "inlet",
      smpPath: "Inlet1",
      values: {
        velocity: [0.1, -1, 0],
        radius: 0.5,
        particleCount: 1000,
        startTime: 0,
        stopTime: 0.001,
        distribution: "normal",
      },
    },
  ];
  // Same values as the Body material: the injector shares the sphere material,
  // and its assignation row carries the integer material id (the pinned shape).
  state.materials = [
    ...state.materials,
    { smpPath: "Inlet1", lawId: "sphereMaterial", values: { PARTICLE_DENSITY: 2800, YOUNG_MODULUS: 4.8e10, POISSON_RATIO: 0.2 } },
  ];
  return state;
}

test("inlet split file stamps injector data and keeps the bare node", () => {
  const plan = planCaseMesh(dem, seededModel(), demStateWithInlet(), "case", false);
  assert.deepEqual(plan.splitMeshes.map((m) => m.stem), ["caseDEM", "caseDEM_Inlet", "caseDEM_FEM_boundary"]);
  const inlet = plan.splitMeshes.find((m) => m.stem === "caseDEM_Inlet")!.model;
  assert.equal(inlet.blocks.length, 0);
  // The injector node survives although no block references it.
  assert.equal(inlet.nodeCount, 1);
  assert.deepEqual([...inlet.nodeIds], [14]);
  const part = inlet.subModelParts.find((p) => p.name === "Inlet1")!;
  assert.deepEqual(
    (part.data ?? []).map((d) => [d.key, d.value]),
    [
      ["RIGID_BODY_MOTION", "0"],
      ["IDENTIFIER", "Inlet1"],
      ["INJECTOR_ELEMENT_TYPE", "SphericParticle3D"],
      ["ELEMENT_TYPE", "SphericParticle3D"],
      ["CONTAINS_CLUSTERS", "0"],
      ["VELOCITY", "[3] (0.1, -1, 0)"],
      ["MAX_RAND_DEVIATION_ANGLE", "0"],
      ["INLET_NUMBER_OF_PARTICLES", "1000"],
      ["IMPOSED_MASS_FLOW_OPTION", "0"],
      ["INLET_START_TIME", "0"],
      ["INLET_STOP_TIME", "0.001"],
      ["RADIUS", "0.5"],
      ["PROBABILITY_DISTRIBUTION", "normal"],
      ["STANDARD_DEVIATION", "0"],
      ["DENSE_INLET", "0"],
    ]
  );

  // The written file carries the data block, and it round-trips.
  const text = writeMdpa(inlet);
  assert.match(text, /Begin SubModelPart Inlet1\n {2}Begin SubModelPartData\n(?: {4}.+\n)+ {2}End SubModelPartData\n/);
  assert.match(text, /\n {4}IDENTIFIER Inlet1\n/);
  const back = parseMdpa(text);
  assert.deepEqual(back.subModelParts.find((p) => p.name === "Inlet1")!.data, part.data);
});

test("cluster inlet stamps cluster data and emits the .clu", () => {
  const state = demStateWithInlet();
  state.assignments = state.assignments.map((a) =>
    a.conditionId === "inlet" ? { ...a, values: { ...a.values, clusterShape: "beadcluster3D" } } : a
  );
  const plan = planCaseMesh(dem, seededModel(), state, "case", false);
  const inlet = plan.splitMeshes.find((m) => m.stem === "caseDEM_Inlet")!.model;
  const part = inlet.subModelParts.find((p) => p.name === "Inlet1")!;
  const data = new Map((part.data ?? []).map((d) => [d.key, d.value]));
  assert.equal(data.get("CONTAINS_CLUSTERS"), "1");
  assert.equal(data.get("ELEMENT_TYPE"), "Cluster3D");
  assert.equal(data.get("CLUSTER_FILE_NAME"), "beadcluster3D.clu");
  assert.equal(data.get("INJECTOR_ELEMENT_TYPE"), "SphericParticle3D");
  // Exactly one ELEMENT_TYPE / CONTAINS_CLUSTERS line each (first-match wins).
  assert.equal((part.data ?? []).filter((d) => d.key === "ELEMENT_TYPE").length, 1);
  assert.equal((part.data ?? []).filter((d) => d.key === "CONTAINS_CLUSTERS").length, 1);
});

test("cluster inlet emits the .clu extra file", async () => {
  const state = demStateWithInlet();
  state.assignments = state.assignments.map((a) =>
    a.conditionId === "inlet" ? { ...a, values: { ...a.values, clusterShape: "beadcluster3D" } } : a
  );
  const out = await generateCase(dem, seededModel(), state, "case");
  const clu = out.extraFiles.find((f) => f.name === "beadcluster3D.clu")!;
  assert.ok(clu, "inlet cluster .clu emitted");
  assert.match(clu.content, /Begin centers_and_radii/);
  // And a plain inlet emits no .clu.
  const plain = await generateCase(dem, seededModel(), demStateWithInlet(), "case");
  assert.equal(plain.extraFiles.some((f) => f.name.endsWith(".clu")), false);
});

test("generated documents with an inlet match the pinned shape", async () => {
  const out = await generateCase(dem, seededModel(), demStateWithInlet(), "case");
  const pp = JSON.parse(out.projectParameters) as Record<string, unknown>;
  assert.equal(pp.dem_inlet_option, true);
  const mats = JSON.parse(out.materials) as {
    materials: { material_name: string }[];
    material_assignation_table: (string | number)[][];
  };
  assert.deepEqual(mats.materials.map((m) => m.material_name), ["mat1", "mat2"]);
  assert.deepEqual(mats.material_assignation_table, [
    ["SpheresPart.Body", "mat1"],
    ["RigidFacePart.Floor", "mat2"],
    ["DEMInletPart.Inlet1", 1],
  ]);
});

test("custom cluster file: basename in materials/inlet data and a referenced extra file (increment 5)", async () => {
  const { materializeExtraFileRefs } = await import("../problemtype/preparation");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");

  const state = demStateWithClusters();
  state.materials = state.materials.map((m) =>
    m.lawId === "clusterMaterial"
      ? { ...m, values: { ...m.values, clusterShape: "custom", clusterFile: "shapes/mine.clu" } }
      : m
  );
  const out = await generateCase(dem, seededModel(), state, "case");
  const mats = JSON.parse(out.materials) as { materials: { Variables: Record<string, unknown> }[] };
  const clusterMat = mats.materials.find((m) => m.Variables.CLUSTER_FILE_NAME === "mine.clu");
  assert.ok(clusterMat, "custom file name (basename) in the materials row");
  assert.deepEqual(out.extraFileRefs, [{ name: "mine.clu", sourcePath: "shapes/mine.clu" }]);
  assert.equal(out.extraFiles.some((f) => f.name === "mine.clu"), false, "not embedded: the caller materializes it");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clu-refs-"));
  try {
    fs.mkdirSync(path.join(dir, "shapes"));
    fs.writeFileSync(path.join(dir, "shapes", "mine.clu"), "Name\nmine\n");
    materializeExtraFileRefs(out, dir);
    assert.equal(out.extraFiles.find((f) => f.name === "mine.clu")?.content, "Name\nmine\n");
    // A missing referenced file throws naming the path.
    const missing = await generateCase(dem, seededModel(), state, "case");
    assert.throws(() => materializeExtraFileRefs(missing, path.join(dir, "elsewhere")), /shapes\/mine\.clu/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // Custom inlet: SMP data carries the basename, first-match over the library line.
  const inletState = demStateWithInlet();
  inletState.assignments = inletState.assignments.map((a) =>
    a.conditionId === "inlet" ? { ...a, values: { ...a.values, clusterShape: "custom", clusterFile: "deep/dir/rock.clu" } } : a
  );
  const plan = planCaseMesh(dem, seededModel(), inletState, "case", false);
  const inlet = plan.splitMeshes.find((m) => m.stem === "caseDEM_Inlet")!.model;
  const part = inlet.subModelParts.find((p) => p.name === "Inlet1")!;
  const data = new Map((part.data ?? []).map((d) => [d.key, d.value]));
  assert.equal(data.get("CLUSTER_FILE_NAME"), "rock.clu");
  assert.equal(data.get("CONTAINS_CLUSTERS"), "1");
  assert.equal(data.get("ELEMENT_TYPE"), "Cluster3D");
});

test("SubModelPartData parses and round-trips", () => {
  const text = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
End Nodes
Begin SubModelPart Spray
  Begin SubModelPartData
    IDENTIFIER Spray
    VELOCITY [3] (0.1, -1.0, 0.0)
    RADIUS 0.5
  End SubModelPartData
  Begin SubModelPartNodes
  1
  End SubModelPartNodes
End SubModelPart
`;
  const model = parseMdpa(text);
  assert.deepEqual(model.subModelParts[0].data, [
    { key: "IDENTIFIER", value: "Spray" },
    { key: "VELOCITY", value: "[3] (0.1, -1.0, 0.0)" },
    { key: "RADIUS", value: "0.5" },
  ]);
  const out = writeMdpa(model);
  assert.deepEqual(parseMdpa(out).subModelParts[0].data, model.subModelParts[0].data);
});

function demStateWithClusters(): CaseState {
  const state = demState();
  state.assignments = [...state.assignments, { conditionId: "clusters", smpPath: "Clusters", values: {} }];
  state.materials = [
    ...state.materials,
    {
      smpPath: "Clusters",
      lawId: "clusterMaterial",
      values: { PARTICLE_DENSITY: 2500, YOUNG_MODULUS: 1e9, POISSON_RATIO: 0.2, clusterShape: "beadcluster3D", breakableCluster: false },
    },
  ];
  return state;
}

test("clusters split file renames elements and keeps cluster fields", () => {
  const plan = planCaseMesh(dem, seededModel(), demStateWithClusters(), "case", false);
  assert.deepEqual(plan.splitMeshes.map((m) => m.stem), ["caseDEM", "caseDEM_Clusters", "caseDEM_FEM_boundary"]);
  const clusters = plan.splitMeshes.find((m) => m.stem === "caseDEM_Clusters")!.model;
  assert.equal(clusters.blocks.length, 1);
  assert.equal(clusters.blocks[0].name, "Cluster3D");
  assert.equal(clusters.blocks[0].count, 2);
  const cl = clusters.fields.find((f) => f.variable === "CHARACTERISTIC_LENGTH")!;
  assert.equal(cl.kind, "Nodal");
  assert.equal(cl.ids.length, 2);
});

test("generated cluster documents and the .clu extra file match the pinned shape", async () => {
  const out = await generateCase(dem, seededModel(), demStateWithClusters(), "case");
  const mats = JSON.parse(out.materials) as {
    materials: { material_name: string; Variables: Record<string, unknown> }[];
    material_relations: { material_names_list: string[] }[];
    material_assignation_table: (string | number)[][];
  };
  const clusterMat = mats.materials.find((m) => m.Variables.CLUSTER_FILE_NAME === "beadcluster3D.clu")!;
  assert.ok(clusterMat, "cluster material row exists");
  assert.equal(clusterMat.Variables.BREAKABLE_CLUSTER, false);
  assert.equal(clusterMat.Variables.DEM_CONTINUUM_CONSTITUTIVE_LAW_NAME, "DEM_KDEM");
  assert.equal("clusterShape" in clusterMat.Variables, false);
  assert.deepEqual(mats.material_assignation_table[mats.material_assignation_table.length - 1], ["ClusterPart.Clusters", clusterMat.material_name]);
  // Cluster materials take part in relations like sphere materials.
  assert.ok(mats.material_relations.some((r) => r.material_names_list[0] === clusterMat.material_name && r.material_names_list[1] === clusterMat.material_name));

  const clu = out.extraFiles.find((f) => f.name === "beadcluster3D.clu")!;
  assert.ok(clu, "the .clu extra file is emitted");
  assert.match(clu.content, /Begin centers_and_radii\n-0\.4 0\.0 0\.0 0\.1/);

  const wrongPart = demStateWithClusters();
  wrongPart.materials = [{ smpPath: "Body", lawId: "clusterMaterial", values: {} }];
  await assert.rejects(generateCase(dem, seededModel(), wrongPart, "case"), /not assigned as Clusters/);
});

test("wide nodal fields are written with their size bracket", () => {
  const model = parseMdpa(`Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
End Nodes
Begin NodalData ORIENTATION
1 0 [4](1.0, 2.0, 3.0, 4.0)
End NodalData
`);
  const field = model.fields.find((f) => f.variable === "ORIENTATION")!;
  assert.equal(field.components, 4);
  const text = writeMdpa(model);
  assert.match(text, /\[4\] \(1,2,3,4\)/);
  assert.equal(parseMdpa(text).fields[0].components, 4);
});

test("refusals name the problem", async () => {
  const noParticles = demState();
  noParticles.assignments = noParticles.assignments.filter((a) => a.conditionId !== "particles");
  noParticles.materials = noParticles.materials.filter((m) => m.lawId !== "sphereMaterial");
  await assert.rejects(generateCase(dem, seededModel(), noParticles, "case"), /Assign at least one part as Particles/);

  const wrongPart = demState();
  wrongPart.materials = [{ smpPath: "Floor", lawId: "sphereMaterial", values: {} }];
  await assert.rejects(generateCase(dem, seededModel(), wrongPart, "case"), /not assigned as Particles/);

  // Unseeded body: no RADIUS anywhere, the split plan refuses.
  const unseeded = parseMdpa(MDPA);
  assert.throws(() => planCaseMesh(dem, unseeded, demState(), "case", false), /no RADIUS/);

  // An inlet without a sphere material is refused by name.
  const noInletMat = demStateWithInlet();
  noInletMat.materials = noInletMat.materials.filter((m) => m.smpPath !== "Inlet1");
  await assert.rejects(generateCase(dem, seededModel(), noInletMat, "case"), /Inlet.*no sphere material/);
});
