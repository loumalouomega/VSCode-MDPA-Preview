import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { emitContactLayers } from "../problemtype/emitContactLayer";
import { generateCase } from "../problemtype/generate";
import { planCaseMesh } from "../problemtype/caseMesh";
import { defaultCaseState } from "../problemtype/api";
import { convectionDiffusion } from "../problemtype/builtins/convectionDiffusion";
import type { CaseState } from "../problemtype/types";

// Two unit cubes sharing the x=1 face (nodes 2,3,6,7), tet-decomposed around
// centres 9 (A) and 14 (B); the shared quad splits into tris (2,3,7),(3,6,7)
// on both sides. Plus a disjoint tet part "Far".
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
10 2 0 0
11 2 1 0
12 2 0 1
13 2 1 1
14 1.5 0.5 0.5
20 5 5 5
21 6 5 5
22 6 6 5
23 6 6 6
End Nodes
Begin Elements Element3D4N
1 0 9 1 8 5
2 0 9 3 2 7
3 0 9 1 2 6
4 0 9 4 3 8
5 0 9 5 6 1
6 0 9 7 6 3
101 0 14 10 13 12
102 0 14 3 2 7
103 0 14 10 2 6
104 0 14 11 3 13
105 0 14 12 6 10
106 0 14 7 6 3
201 0 20 21 22 23
End Elements
Begin SubModelPart A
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
Begin SubModelPart B
  Begin SubModelPartNodes
  2
  3
  6
  7
  10
  11
  12
  13
  14
  End SubModelPartNodes
  Begin SubModelPartElements
  101
  102
  103
  104
  105
  106
  End SubModelPartElements
End SubModelPart
Begin SubModelPart Far
  Begin SubModelPartNodes
  20
  21
  22
  23
  End SubModelPartNodes
  Begin SubModelPartElements
  201
  End SubModelPartElements
End SubModelPart
`;

const REQUEST = { smpPath: "A", partnerPath: "B", thickness: 0.001, resistance: 0.0001, domainSize: 3 as const };

test("thin layer fills the shared face with t/R conductivity cells", () => {
  const model = parseMdpa(MDPA);
  const { model: out, layers } = emitContactLayers(model, [REQUEST]);
  assert.equal(layers.length, 1);
  assert.equal(layers[0].path, "AContactLayer");
  assert.equal(layers[0].faces, 2);
  assert.equal(layers[0].cells, 6);
  assert.ok(Math.abs(layers[0].conductivity - 10) < 1e-12);

  // Four interface nodes duplicated, moved +t in x (into B).
  assert.equal(out.nodeCount, model.nodeCount + 4);
  const copyIds = new Set(layers.flatMap(() => []));
  void copyIds;
  const layer = out.subModelParts.find((p) => p.name === "AContactLayer")!;
  assert.ok(layer);
  assert.equal(layer.elementIds.length, 6);
  const layerBlock = out.blocks.find((b) => [...b.entityIds].some((id) => layer.elementIds.includes(id)))!;
  assert.equal(layerBlock.name, "Element3D4N");

  // B's interface elements now reference the moved copies (x = 1.001); A's are untouched.
  const index = new Map<number, number>();
  out.nodeIds.forEach((id, i) => index.set(id, i));
  const bTet = out.blocks[0].connectivity;
  void bTet;
  let aUntouched = true;
  const aBlock = out.blocks[0];
  for (let c = 0; c < 6; c++) {
    for (let k = 0; k < 4; k++) {
      if (aBlock.connectivity[c * 4 + k] > 14 && aBlock.entityIds[c] <= 6) aUntouched = false;
    }
  }
  assert.ok(aUntouched);
  const copied = new Set<number>();
  for (let c = 0; c < layerBlock.count; c++) {
    for (let k = 0; k < 4; k++) {
      const id = layerBlock.connectivity[c * 4 + k];
      if (id > 23) copied.add(id);
    }
  }
  assert.equal(copied.size, 4);
  for (const id of copied) {
    const i = index.get(id)!;
    assert.ok(Math.abs(out.coords[i * 3] - 1.001) < 1e-6, `copy ${id} at x=${out.coords[i * 3]}`);
  }

  // Layer volume = shared area (1) * thickness.
  let volume = 0;
  const pos = (id: number): [number, number, number] => {
    const i = index.get(id)!;
    return [out.coords[i * 3], out.coords[i * 3 + 1], out.coords[i * 3 + 2]];
  };
  for (let c = 0; c < layerBlock.count; c++) {
    const [a, b, cc, d] = [0, 1, 2, 3].map((k) => pos(layerBlock.connectivity[c * 4 + k]));
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
    const w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    volume += Math.abs(
      (u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0])) / 6
    );
  }
  assert.ok(Math.abs(volume - 0.001) < 1e-6, `layer volume ${volume}`);
});

test("refusals name the pair", () => {
  const model = parseMdpa(MDPA);
  assert.throws(() => emitContactLayers(model, [{ ...REQUEST, partnerPath: "Nope" }]), /not in this mesh/);
  assert.throws(() => emitContactLayers(model, [{ ...REQUEST, partnerPath: "Far" }]), /share no coincident faces/);
  assert.throws(() => emitContactLayers(model, [{ ...REQUEST, resistance: 0 }]), /resistance must be greater than zero/);
  assert.throws(() => emitContactLayers(model, [{ ...REQUEST, thickness: -1 }]), /thickness must be greater than zero/);
});

function thermalState(): CaseState {
  const state = defaultCaseState(convectionDiffusion.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "A", values: {} },
    { conditionId: "parts", smpPath: "B", values: {} },
    { conditionId: "contactResistance", smpPath: "A", values: { partnerPart: "B", thickness: 0.001, resistance: 0.0001 } },
  ];
  state.materials = [
    { smpPath: "A", lawId: "thermal", values: { DENSITY: 1000, CONDUCTIVITY: 50, SPECIFIC_HEAT: 4184 } },
    { smpPath: "B", lawId: "thermal", values: { DENSITY: 1000, CONDUCTIVITY: 50, SPECIFIC_HEAT: 4184 } },
  ];
  return state;
}

test("generation emits the layer in the case mesh and its k=t/R material row", async () => {
  const model = parseMdpa(MDPA);
  const state = thermalState();
  const plan = planCaseMesh(convectionDiffusion, model, state, "case", false);
  assert.ok(plan.caseModel.subModelParts.some((p) => p.name === "AContactLayer"));

  const out = await generateCase(convectionDiffusion, plan.caseModel, state, "case");
  const mats = JSON.parse(out.materials) as {
    properties: { model_part_name: string; Material: { Variables: Record<string, unknown> } }[];
  };
  const layer = mats.properties.find((p) => p.model_part_name.endsWith("AContactLayer"));
  assert.ok(layer, "layer material row written");
  assert.ok(Math.abs((layer!.Material.Variables.CONDUCTIVITY as number) - 10) < 1e-12);
  assert.equal(mats.properties.length, 3);
});
