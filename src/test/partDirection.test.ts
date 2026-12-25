import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { partDirection } from "../parser/partDirection";

// A wedge of one tetrahedron whose slanted face is inclined 30° to the x-z plane.
const h = Math.tan(Math.PI / 6);
const MDPA = `Begin Nodes
1 0.0 0.0 0.0
2 1.0 ${h} 0.0
3 0.0 0.0 1.0
4 0.0 1.0 0.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
End Elements

Begin SubModelPart Slope
  Begin SubModelPartNodes
  1
  2
  3
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Ridge
  Begin SubModelPartNodes
  1
  2
  End SubModelPartNodes
End SubModelPart
Begin SubModelPart Corner
  Begin SubModelPartNodes
  1
  2
  3
  4
  End SubModelPartNodes
End SubModelPart
`;

test("a face inclined 30 degrees gives its outward unit normal", () => {
  const r = partDirection(parseMdpa(MDPA), "Slope", "normal");
  assert.ok("direction" in r, JSON.stringify(r));
  const expected = [0.5, -Math.cos(Math.PI / 6), 0];
  r.direction.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-5, `${r.direction}`));
});

test("a straight edge gives its line; a bent or curved part is refused with its spread", () => {
  const model = parseMdpa(MDPA);
  const edge = partDirection(model, "Ridge", "edge");
  assert.ok("direction" in edge);
  assert.ok(Math.abs(edge.direction[0] - Math.cos(Math.PI / 6)) < 1e-5 && Math.abs(edge.direction[1] - 0.5) < 1e-5);
  assert.match((partDirection(model, "Corner", "normal") as { reason: string }).reason, /not flat/);
  assert.match((partDirection(model, "Slope", "edge") as { reason: string }).reason, /not a straight edge/);
  assert.match((partDirection(model, "Gone", "edge") as { reason: string }).reason, /not in this mesh/);
});
