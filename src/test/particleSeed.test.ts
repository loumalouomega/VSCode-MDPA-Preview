import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { seedParticles } from "../parser/particleSeed";
import { sphereCellCount } from "../parser/sphereElements";
import type { MdpaModel } from "../parser/types";

// Unit cube of 5 tets (shared centre node) — a volume part to fill.
const CUBE = `Begin Properties 0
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
End Nodes
Begin Elements Element3D4N
1 0 9 1 8 5
2 0 9 3 2 7
3 0 9 1 2 6
4 0 9 4 3 8
5 0 9 5 6 1
6 0 9 7 6 3
End Elements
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
`;
const model = parseMdpa(CUBE) as unknown as MdpaModel;

test("seeding places contained, non-overlapping spheres deterministically", () => {
  const r1 = seedParticles(model, { part: "Body", count: 20, radius: 0.08, seed: 7 });
  assert.ok("model" in r1);
  assert.equal(r1.result.placed, 20);
  assert.equal(sphereCellCount(r1.model), 20);
  const r2 = seedParticles(model, { part: "Body", count: 20, radius: 0.08, seed: 7 });
  assert.ok("model" in r2);
  assert.deepEqual([...r2.model.coords], [...r1.model.coords]);
  // Containment in the unit cube and pairwise distance.
  const placed = r1.model.coords.subarray(model.coords.length);
  for (let i = 0; i < placed.length; i += 3) {
    assert.ok(placed[i] >= 0 && placed[i] <= 1 && placed[i + 1] >= 0 && placed[i + 1] <= 1 && placed[i + 2] >= 0 && placed[i + 2] <= 1);
  }
  for (let i = 0; i < placed.length; i += 3)
    for (let j = i + 3; j < placed.length; j += 3) {
      const d = Math.hypot(placed[i] - placed[j], placed[i + 1] - placed[j + 1], placed[i + 2] - placed[j + 2]);
      assert.ok(d >= 0.16 - 1e-12, `overlap ${d}`);
    }
  const radius = r1.model.fields.find((f) => f.variable === "RADIUS")!;
  assert.equal(radius.kind, "Elemental");
  assert.ok([...radius.values].every((v) => v === 0.08));
});

test("radius field is sampled; refusals name the problem", () => {
  const withField = {
    ...model,
    fields: [{ kind: "Nodal" as const, variable: "RAD", components: 1, ids: Int32Array.from(model.nodeIds), values: Float64Array.from(Array.from({ length: model.nodeIds.length }, () => 0.05)) }],
  };
  const r = seedParticles(withField, { part: "Body", count: 5, radiusField: "RAD", seed: 1 });
  assert.ok("model" in r && r.result.placed === 5);
  assert.ok("problem" in seedParticles(model, { part: "Nope", count: 1, radius: 0.1 }));
  assert.ok("problem" in seedParticles(model, { part: "Body", count: 0, radius: 0.1 }));
  // A radius larger than the part still places its centre inside it (stated contract).
  const big = seedParticles(model, { part: "Body", count: 3, radius: 5, maxAttempts: 100 });
  assert.ok("model" in big && big.result.placed === 1);
});
