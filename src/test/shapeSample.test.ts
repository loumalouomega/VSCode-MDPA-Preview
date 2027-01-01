import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { linearToQuadratic } from "../parser/linearToQuadratic";
import { sampleByShape } from "../parser/shapeSample";
import { sampleAsSolved } from "../parser/shapeSampleHost";
import { sampleNodalFieldAt } from "../parser/meshCompareHost";
import type { FieldData, MdpaModel } from "../parser/types";

const CELLS: Record<string, { name: string; at: number[][]; quadratic: boolean }> = {
  triangle: { name: "Element2D3N", at: [[0, 0, 0], [2, 0.3, 0], [0.4, 1.5, 0]], quadratic: true },
  quadrilateral: { name: "Element2D4N", at: [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]], quadratic: true },
  tetrahedron: { name: "Element3D4N", at: [[0, 0, 0], [1, 0.1, 0], [0.2, 1, 0], [0, 0.3, 1]], quadratic: true },
  pyramid: { name: "Element3D5N", at: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, 1]], quadratic: false },
  prism: { name: "Element3D6N", at: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 2], [1, 0, 2], [0, 1, 2]], quadratic: true },
  hexahedron: { name: "Element3D8N", at: [[0, 0, 0], [1, 0, 0], [1, 2, 0], [0, 2, 0], [0, 0, 1], [1, 0, 1], [1, 2, 1], [0, 2, 1]], quadratic: true },
};
const meshOf = (name: string, nodes: number[][], rows: number[][]): MdpaModel =>
  parseMdpa(`Begin Nodes\n${nodes.map((p, i) => `${i + 1} ${p.join(" ")}`).join("\n")}\nEnd Nodes\nBegin Elements ${name}\n${rows.map((r, i) => `${i + 1} 0 ${r.join(" ")}`).join("\n")}\nEnd Elements\n`);
const fieldOf = (m: MdpaModel, f: (x: number, y: number, z: number) => number[]): FieldData => {
  const rows = Array.from({ length: m.nodeCount }, (_, i) => f(m.coords[3 * i], m.coords[3 * i + 1], m.coords[3 * i + 2]));
  return { kind: "Nodal", variable: "DISPLACEMENT", components: rows[0].length, ids: m.nodeIds, values: Float64Array.from(rows.flat()) };
};
const inside = (at: number[][]): number[] => at[0].map((_, k) => at.reduce((s, p, i) => s + (p[k] * (i + 1)) / ((at.length * (at.length + 1)) / 2), 0));

for (const [what, c] of Object.entries(CELLS)) {
  test(`a ${what} gives back a linear field, and a quadratic one when its edges have middles`, () => {
    const model = meshOf(c.name, c.at, [c.at.map((_, i) => i + 1)]);
    const linear = (x: number, y: number, z: number): number[] => [1 + 2 * x - y + 3 * z, x - z, y];
    const curved = (x: number, y: number, z: number): number[] => [x * x - x * y + 2 * y * y, z * z + y * z + 1, x * z];
    const p = inside(c.at), points = Float64Array.from([...p, ...c.at[0], ...c.at[2]]);
    const expect = (got: Float64Array, f: typeof linear): void => {
      [p, c.at[0], c.at[2]].flatMap((q) => f(q[0], q[1], q[2])).forEach((v, i) => assert.ok(Math.abs(got[i] - v) < 1e-6, `value ${i}: ${got[i]} is not ${v}`));
    };
    const plain = sampleByShape(model, fieldOf(model, linear), points);
    assert.deepEqual([...plain.covered], [1, 1, 1]);
    assert.equal(plain.beside, 0);
    expect(plain.values, linear);
    if (!c.quadratic) return;
    const fine = linearToQuadratic(model).model;
    expect(sampleByShape(fine, fieldOf(fine, curved), points).values, curved);
  });
}

test("inside a square the field is what the solver has, not two flat triangles", async () => {
  const model = meshOf("Element2D4N", [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [[1, 2, 3, 4]]);
  const field = fieldOf(model, (x, y) => [x * y]), middle = Float64Array.from([0.5, 0.5, 0]);
  assert.ok(Math.abs(sampleByShape(model, field, middle).values[0] - 0.25) < 1e-9);
  assert.equal((await sampleNodalFieldAt(model, field, middle)).values[0], 0.5);
  assert.ok(Math.abs((await sampleAsSolved(model, field, middle)).values[0] - 0.25) < 1e-9);
});

test("a node just outside takes the nearest element's value and is counted; a far one has none", () => {
  const model = meshOf("Element2D4N", [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [2, 0, 0], [2, 1, 0]], [[1, 2, 3, 4], [2, 5, 6, 3]]);
  const r = sampleByShape(model, fieldOf(model, (x, y) => [x + 10 * y]), Float64Array.from([1.5, 1.05, 0, 1.5, 1.5, 0, 0.5, 0.5, 0.04]));
  assert.deepEqual([...r.covered], [1, 0, 1]);
  assert.ok(Math.abs(r.values[0] - 12) < 1e-6);
  assert.ok(Number.isNaN(r.values[1]));
  assert.ok(Math.abs(r.values[2] - 5.5) < 1e-6);
  assert.equal(r.beside, 2);
  assert.ok(Math.abs(r.furthest - 0.05) < 1e-6);
});

test("on straight tetrahedra the fast sampler is used, and only the nodes outside go to the nearest element", async () => {
  const c = CELLS.tetrahedron, model = meshOf(c.name, c.at, [[1, 2, 3, 4]]);
  const field = fieldOf(model, (x, y, z) => [x + 2 * y - z, y]), p = inside(c.at);
  const points = Float64Array.from([...p, 0.3, 0.3, -0.03, 5, 5, 5]);
  const fast = await sampleAsSolved(model, field, points), slow = sampleByShape(model, field, points);
  assert.deepEqual([...fast.covered], [1, 1, 0]);
  assert.equal(fast.beside, 1);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(fast.values[i] - slow.values[i]) < 1e-9);
  assert.ok(Math.abs(fast.values[2] - (0.3 + 0.6 + 0.03)) < 1e-6);
});
