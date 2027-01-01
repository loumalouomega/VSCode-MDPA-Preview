import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa, parseMdpaTs } from "../parser/mdpaParser";
import { writeMdpa, writeMdpaTs } from "../parser/writers/mdpaWriter";
import { linearToQuadratic } from "../parser/linearToQuadratic";
import { buildSampledGeometryModel } from "../parser/partialGeometry";
import type { MdpaModel } from "../parser/types";

const CORNERS: Record<string, { name: string; at: number[][]; kratosEdges: number[][] }> = {
  hexahedron: {
    name: "Element3D8N",
    at: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
    // Kratos's Hexahedra3D20: the bottom, the uprights, the top.
    kratosEdges: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 5], [2, 6], [3, 7], [4, 5], [5, 6], [6, 7], [7, 4]],
  },
  prism: {
    name: "Element3D6N",
    at: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]],
    kratosEdges: [[0, 1], [1, 2], [2, 0], [0, 3], [1, 4], [2, 5], [3, 4], [4, 5], [5, 3]],
  },
};
const linear = (c: { name: string; at: number[][] }): MdpaModel =>
  parseMdpa(`Begin Nodes\n${c.at.map((p, i) => `${i + 1} ${p.join(" ")}`).join("\n")}\nEnd Nodes\nBegin Elements ${c.name}\n1 0 ${c.at.map((_, i) => i + 1).join(" ")}\nEnd Elements\n`);
const place = (m: MdpaModel, id: number): number[] => {
  const i = m.nodeIds.indexOf(id);
  return [...m.coords.subarray(3 * i, 3 * i + 3)];
};

for (const [what, c] of Object.entries(CORNERS)) {
  test(`a ${what} made quadratic is written with its edge nodes where Kratos expects them`, () => {
    const model = linearToQuadratic(linear(c)).model;
    const expected = [...c.at, ...c.kratosEdges.map(([a, b]) => c.at[a].map((v, k) => (v + c.at[b][k]) / 2))];
    for (const text of [writeMdpa(model), writeMdpaTs(model)]) {
      const row = /Begin Elements \S+\n\s*1 0 ([\d ]+)/.exec(text)![1].trim().split(/\s+/).map(Number);
      assert.deepEqual(row.map((id) => place(model, id)), expected);
      for (const read of [parseMdpa, parseMdpaTs]) {
        assert.deepEqual([...read(text).blocks[0].connectivity], [...model.blocks[0].connectivity], "and reads back in the order of the other formats");
      }
    }
  });
}

test("a 27-node hexahedron follows the numbering of Kratos's own VTK output", () => {
  const ids = Array.from({ length: 27 }, (_, i) => i + 1);
  const text = `Begin Nodes\n${ids.map((i) => `${i} ${i} 0 0`).join("\n")}\nEnd Nodes\nBegin Elements Element3D27N\n1 0 ${ids.join(" ")}\nEnd Elements\n`;
  const model = parseMdpa(text);
  assert.deepEqual([...model.blocks[0].connectivity].map((id) => id - 1), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 16, 17, 18, 19, 12, 13, 14, 15, 24, 22, 21, 23, 20, 25, 26]);
  const partial = buildSampledGeometryModel(model.nodeIds, model.coords, model.blocks.map((b) => ({ ...b, connectivity: Int32Array.from(ids) })), 10);
  assert.deepEqual(partial && [...partial.blocks[0].connectivity], [...model.blocks[0].connectivity], "and so does an early preview");
  assert.match(writeMdpa(model), new RegExp(`1 0 ${ids.join(" ")}\\n`));
});

test("elements whose order is the same in both are not touched", () => {
  const model = parseMdpa("Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\n4 0 0 1\nEnd Nodes\nBegin Elements Element3D4N\n1 0 1 2 3 4\nEnd Elements\n");
  const curved = linearToQuadratic(model).model;
  assert.deepEqual([...parseMdpa(writeMdpa(curved)).blocks[0].connectivity], [...curved.blocks[0].connectivity]);
});
