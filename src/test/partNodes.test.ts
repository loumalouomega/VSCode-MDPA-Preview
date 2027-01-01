import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { withPartNodes, withReadableNames, writeMdpa, writeMdpaTs } from "../parser/writers/mdpaWriter";

const SOURCE = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
5 9 9 9
End Nodes
Begin Elements Element3D4N
7 0 1 2 3 4
End Elements
Begin Conditions SurfaceCondition3D3N
7 0 4 3 1
End Conditions
Begin SubModelPart Outer
  Begin SubModelPartElements
  7
  End SubModelPartElements
  Begin SubModelPart Fixed
    Begin SubModelPartConditions
    7
    End SubModelPartConditions
  End SubModelPart
End SubModelPart
Begin SubModelPart Listed
  Begin SubModelPartNodes
  5
  End SubModelPartNodes
  Begin SubModelPartElements
  7
  End SubModelPartElements
End SubModelPart
`;

test("a part that lists cells but no nodes is written with the nodes of its cells", () => {
  const model = parseMdpa(SOURCE);
  const back = parseMdpa(writeMdpa(model));
  const [outer, listed] = back.subModelParts;
  assert.deepEqual([...outer.nodeIds], [1, 2, 3, 4]);
  assert.deepEqual([...outer.children[0].nodeIds], [1, 3, 4], "an element and a condition may share an id");
  assert.deepEqual([...listed.nodeIds], [5], "a part with its own node list keeps it");
  assert.equal(writeMdpa(model), writeMdpaTs(withPartNodes(model)));
});

test("an .mdpa source keeps its parts as written, and a complete model is not copied", () => {
  const model = parseMdpa(SOURCE);
  assert.equal(parseMdpa(writeMdpa(model, { sourceText: SOURCE })).subModelParts[0].nodeIds.length, 0);
  const complete = withPartNodes(model);
  assert.equal(withPartNodes(complete), complete);
});

test("part names with spaces are written the way Kratos can read them", () => {
  const model = parseMdpa(SOURCE);
  model.subModelParts[0].name = "Outer part";
  model.subModelParts[1].name = "Outer_part";
  const named = withReadableNames(model);
  assert.deepEqual(named.subModelParts.map((p) => [p.name, p.children[0]?.path]), [["Outer_part_2", "Outer_part_2/Fixed"], ["Outer_part", undefined]]);
  assert.match(writeMdpa(model), /Begin SubModelPart Outer_part_2\n/);
});
