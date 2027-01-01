import { test } from "node:test";
import assert from "node:assert/strict";
import { hotSpots, hotSpotsAcross } from "../parser/hotspots";
import { parseMdpa } from "../parser/mdpaParser";

/** A unit square of 2n² triangles carrying `f` at the nodes. */
function square(n: number, f: (x: number, y: number) => number) {
  let nodes = "", elements = "", data = "", e = 0;
  const id = (i: number, j: number) => j * (n + 1) + i + 1;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      nodes += `${id(i, j)} ${i / n} ${j / n} 0\n`;
      data += `${id(i, j)} 0 ${f(i / n, j / n)}\n`;
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      elements += `${++e} 0 ${id(i, j)} ${id(i + 1, j)} ${id(i + 1, j + 1)}\n`;
      elements += `${++e} 0 ${id(i, j)} ${id(i + 1, j + 1)} ${id(i, j + 1)}\n`;
    }
  return parseMdpa(
    `Begin Nodes\n${nodes}End Nodes\nBegin Elements Element2D3N\n${elements}End Elements\n` +
      `Begin NodalData S\n${data}End NodalData\nBegin SubModelPart Corner\nBegin SubModelPartNodes\n1\nEnd SubModelPartNodes\nEnd SubModelPart\n`
  );
}
const bump = (x: number, y: number, cx: number, cy: number) => Math.exp(-40 * ((x - cx) ** 2 + (y - cy) ** 2));
const two = (x: number, y: number) => 10 * bump(x, y, 0.25, 0.25) + 6 * bump(x, y, 0.75, 0.75);

test("separate peaks are ranked, and distance or a shallow dip joins them", () => {
  const r = hotSpots(square(20, two), { variable: "S" });
  assert.deepEqual(r.hotSpots.map((s) => [s.position[0], s.position[1]]), [[0.25, 0.25], [0.75, 0.75]]);
  assert.equal(hotSpots(square(20, two), { variable: "S", distance: 1 }).hotSpots.length, 1);
  assert.equal(hotSpots(square(20, two), { variable: "S", drop: 0.9 }).hotSpots.length, 1);
});

test("a peak that keeps rising on finer meshes is marked, a settling one is not", () => {
  // Unbounded at the corner (0, 0); smooth and finite at (0.75, 0.75).
  const f = (x: number, y: number) => Math.max(Math.hypot(x, y), 1e-3) ** -0.4 + 3 * bump(x, y, 0.75, 0.75);
  const at = (n: number) => square(n, (x, y) => f(x || (y ? 0 : 0.5 / n), y));
  const r = hotSpotsAcross(at(8), [at(16), at(32)], { variable: "S" });
  const corner = r.hotSpots.find((s) => s.nodeId === 1)!;
  const smooth = r.hotSpots.find((s) => s.position[0] === 0.75)!;
  assert.equal(corner.stillGrowing, true);
  assert.deepEqual(corner.subModelParts, ["Corner"]);
  assert.ok(!smooth.stillGrowing);
  assert.equal(hotSpots(at(8), { variable: "S" }).hotSpots[0].stillGrowing, undefined);
});

test("a stress is ranked by its von Mises value, a vector by its length", () => {
  const model = square(20, two), count = model.nodeCount;
  const like = (variable: string, components: number, row: (i: number) => number[]) =>
    ({ kind: "Nodal" as const, variable, components, ids: model.nodeIds, values: Float64Array.from(Array.from({ length: count }, (_, i) => row(i)).flat()) });
  const at = (i: number): [number, number] => [model.coords[3 * i], model.coords[3 * i + 1]];
  // Even pressure does not yield anything: the long tuple at (0.25, 0.25) must not win.
  const stress = like("RECOVERED_STRESS", 6, (i) => { const p = 10 * bump(...at(i), 0.25, 0.25); return [p, p, p, 3 * bump(...at(i), 0.75, 0.75), 0, 0]; });
  const top = hotSpots({ ...model, fields: [stress] }, { variable: "RECOVERED_STRESS", limit: 1 }).hotSpots[0];
  assert.deepEqual([top.position[0], top.position[1]], [0.75, 0.75]);
  assert.ok(Math.abs(top.value - 3 * Math.sqrt(3)) < 1e-6);
  const moved = like("DISPLACEMENT", 3, (i) => [3 * bump(...at(i), 0.25, 0.25), 4 * bump(...at(i), 0.25, 0.25), 0]);
  assert.ok(Math.abs(hotSpots({ ...model, fields: [moved] }, { variable: "DISPLACEMENT" }).hotSpots[0].value - 5) < 1e-6);
});
