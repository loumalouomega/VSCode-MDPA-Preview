import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { splitMultiInterface } from "../parser/splitMultiInterface";

function eightOctantCube() {
  const nodes: string[] = [];
  const nid = (ix: number, iy: number, iz: number) => 1 + ix + iy * 3 + iz * 9;
  for (let iz = 0; iz <= 2; iz++) {
    for (let iy = 0; iy <= 2; iy++) {
      for (let ix = 0; ix <= 2; ix++) {
        nodes.push(`${nid(ix, iy, iz)} ${ix} ${iy} ${iz}`);
      }
    }
  }
  const elements: string[] = [];
  const parts: string[] = [];
  let eid = 1;
  for (let iz = 0; iz < 2; iz++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let ix = 0; ix < 2; ix++) {
        const c = [
          nid(ix, iy, iz),
          nid(ix + 1, iy, iz),
          nid(ix + 1, iy + 1, iz),
          nid(ix, iy + 1, iz),
          nid(ix, iy, iz + 1),
          nid(ix + 1, iy, iz + 1),
          nid(ix + 1, iy + 1, iz + 1),
          nid(ix, iy + 1, iz + 1),
        ];
        elements.push(`${eid} 0 ${c.join(" ")}`);
        parts.push(
          `Begin SubModelPart P${eid}\nBegin SubModelPartNodes\n${c.join("\n")}\nEnd SubModelPartNodes\n` +
            `Begin SubModelPartElements\n${eid}\nEnd SubModelPartElements\nEnd SubModelPart`
        );
        eid++;
      }
    }
  }
  return parseMdpa(
    `Begin Nodes\n${nodes.join("\n")}\nEnd Nodes\n` +
      `Begin Elements Element3D8N\n${elements.join("\n")}\nEnd Elements\n` +
      parts.join("\n")
  );
}

test("8-part cube gets 8 nodes at its centre, 12 interfaces of area 1, and preserves original IDs (item 138)", () => {
  const model = eightOctantCube();
  const res = splitMultiInterface(model, { parts: "all" });

  // Count nodes sitting at the cube centre (1, 1, 1).
  let centreCount = 0;
  for (let i = 0; i < res.model.nodeCount; i++) {
    const x = res.model.coords[i * 3];
    const y = res.model.coords[i * 3 + 1];
    const z = res.model.coords[i * 3 + 2];
    if (x === 1 && y === 1 && z === 1) centreCount++;
  }
  assert.equal(centreCount, 8, "centre node must have 8 distinct copies (one per octant)");

  // 8 octants in a 2x2x2 grid share exactly 12 unit faces.
  assert.equal(res.interfaces.length, 12);
  for (const iface of res.interfaces) {
    assert.equal(iface.facetCount, 1);
    assert.ok(Math.abs(iface.area - 1.0) < 1e-9, `${iface.name} area ${iface.area} != 1`);
    assert.ok(res.model.subModelParts.some((p) => p.name === iface.name));
  }
  assert.equal(res.cohesiveCells, 12);

  // Original element IDs 1..8 are preserved intact.
  const origIds = Array.from(res.model.blocks[0].entityIds);
  assert.deepEqual(origIds, [1, 2, 3, 4, 5, 6, 7, 8]);

  // Original outer corner node IDs are untouched (never duplicated).
  const cornerIds = [1, 3, 7, 9, 19, 21, 25, 27];
  const allNodeIds = new Set(res.model.nodeIds);
  for (const cid of cornerIds) assert.ok(allNodeIds.has(cid));
});

test("splitMultiInterface refuses overlapping parts and disjoint parts", () => {
  const overlap = parseMdpa(`Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
End Nodes
Begin Elements Element2D4N
1 0 1 2 3 4
End Elements
Begin SubModelPart A
Begin SubModelPartElements
1
End SubModelPartElements
End SubModelPart
Begin SubModelPart B
Begin SubModelPartElements
1
End SubModelPartElements
End SubModelPart
`);
  assert.throws(() => splitMultiInterface(overlap, { parts: ["A", "B"] }), /overlap/i);

  const disjoint = parseMdpa(`Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 5 0 0
6 6 0 0
7 6 1 0
8 5 1 0
End Nodes
Begin Elements Element2D4N
1 0 1 2 3 4
2 0 5 6 7 8
End Elements
Begin SubModelPart A
Begin SubModelPartElements
1
End SubModelPartElements
End SubModelPart
Begin SubModelPart B
Begin SubModelPartElements
2
End SubModelPartElements
End SubModelPart
`);
  assert.throws(() => splitMultiInterface(disjoint, { parts: ["A", "B"] }), /No shared faces/i);
});

test("splitMultiInterface splits 2D surface quads along their shared edge", () => {
  const model = parseMdpa(`Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 2 0 0
6 2 1 0
End Nodes
Begin Elements Element2D4N
1 0 1 2 3 4
2 0 2 5 6 3
End Elements
Begin SubModelPart Left
Begin SubModelPartNodes
1
2
3
4
End SubModelPartNodes
Begin SubModelPartElements
1
End SubModelPartElements
End SubModelPart
Begin SubModelPart Right
Begin SubModelPartNodes
2
5
6
3
End SubModelPartNodes
Begin SubModelPartElements
2
End SubModelPartElements
End SubModelPart
`);
  const res = splitMultiInterface(model, { parts: ["Left", "Right"] });
  assert.equal(res.duplicatedNodes, 2);
  assert.equal(res.interfaces.length, 1);
  assert.equal(res.interfaces[0].name, "Interface_Left_Right");
  assert.ok(Math.abs(res.interfaces[0].area - 1.0) < 1e-9);
  assert.equal(res.cohesiveCells, 1);
});
