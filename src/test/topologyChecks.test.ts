import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { topologyChecks } from "../parser/topologyChecks";

// Two triangles sharing a diagonal around a centre node, plus one reversed copy.
const flat = `Begin Nodes
1 0 0 0
2 2 0 0
3 2 2 0
4 0 2 0
5 1 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 5
2 0 2 3 5
3 0 3 4 5
4 0 1 2 4
5 0 5 2 1
End Elements
Begin Conditions LineCondition2D2N
1 0 1 2
2 0 2 3
End Conditions
`;

// Two tetrahedra sharing a face; every outer face but one has a condition.
const solid = `Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
5 1 1 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
2 0 2 3 4 5
End Elements
Begin Conditions SurfaceCondition3D3N
1 0 1 2 3
2 0 1 2 4
3 0 1 3 4
4 0 2 3 5
5 0 2 4 5
End Conditions
`;

const run = (text: string, fixed?: number[]) =>
  Object.fromEntries(topologyChecks(parseMdpa(text), fixed && new Set(fixed)).map((c) => [c.key, c]));

test("a reversed copy of an element is a duplicate; conditions on element sides are not", () => {
  const r = run(flat);
  assert.deepEqual(r.duplicates.elements, [1, 5]);
  assert.deepEqual(r.duplicates.conditions, []);
});

// Four triangles around a centre node and one ear whose three nodes are all outside.
const ear = flat
  .replace("5 1 1 0\n", "5 1 1 0\n6 3 1 0\n")
  .replace("4 0 1 2 4\n5 0 5 2 1\n", "4 0 4 1 5\n5 0 2 6 3\n");

test("elements held entirely by the boundary, or by the case supports when given", () => {
  assert.deepEqual(run(ear).allBoundary.elements, [5]);
  assert.deepEqual(run(ear, [2, 3, 5]).allBoundary.elements, [2]);
});

test("a solid with one bare outer face is the only one listed; a flat mesh lists none", () => {
  assert.deepEqual(run(solid).unskinned.elements, [2]);
  assert.deepEqual(run(solid).duplicates.elements, []);
  assert.deepEqual(run(flat).unskinned.elements, []);
});
