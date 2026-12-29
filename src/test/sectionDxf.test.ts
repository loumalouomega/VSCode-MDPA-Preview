import { test } from "node:test";
import assert from "node:assert/strict";
import { readDxf, writeDxf } from "../sections/dxf";
import { inside, rectangle, type Point } from "../sections/profile";
import { mesh } from "../sections/analysis";

function drawing(...rings: [string, Point[]][]) {
  const lines: (string | number)[] = [0, "SECTION", 2, "ENTITIES"];
  for (const [layer, ring] of rings) {
    lines.push(0, "LWPOLYLINE", 8, layer, 90, ring.length, 70, 1);
    for (const [x, y] of ring) lines.push(10, x, 20, y);
  }
  return [...lines, 0, "ENDSEC", 0, "EOF"].join("\r\n");
}

test("hole before shell, reversed winding and repeated closing vertex", () => {
  const shell = rectangle(100, 80).reverse(), hole = rectangle(60, 40);
  const section = readDxf(drawing(["wall", hole], ["wall", [...shell, shell[0]]]));
  assert.deepEqual(section.regions, [{ outline: shell, holes: [hole], material: 0 }]);
  assert.deepEqual(readDxf(writeDxf(section)).regions, section.regions);
});

test("nested islands share their layer material across a bonded infill", () => {
  const outer = rectangle(100, 100), core = rectangle(60, 60), island = rectangle(30, 30), voidRing = rectangle(10, 10);
  const section = readDxf(drawing(["skin", voidRing], ["skin", island], ["skin", core],
    ["fill", island], ["fill", core], ["skin", outer]));
  assert.deepEqual(section.materials.map(m => m.name), ["skin", "fill"]);
  assert.deepEqual(section.regions, [
    { outline: island, holes: [voidRing], material: 0 },
    { outline: outer, holes: [core], material: 0 },
    { outline: core, holes: [island], material: 1 },
  ]);
  const { cells } = mesh({ ...section, size: 5 });
  for (const [material, expected] of [7200, 2700].entries()) {
    const area = cells.filter(c => c.m === material).reduce((sum, c) => sum + c.area, 0);
    assert.ok(Math.abs(area - expected) < 1e-6);
  }
});

test("reject ambiguous boundaries within a layer and disconnected material", () => {
  const outer = rectangle(100, 100);
  for (const ring of [outer, rectangle(40, 40, 30), rectangle(40, 40, 40)]) {
    assert.throws(() => readDxf(drawing(["A", outer], ["A", ring])), /cross or touch/);
  }
  assert.throws(() => readDxf(drawing(["A", outer], ["A", rectangle(10, 10, 100)])), /connected/);
});

test("containment uses half-open edges in both winding directions", () => {
  const ring = rectangle(2, 2, 1, 1);
  for (const loop of [ring, [...ring].reverse()]) {
    assert.equal(inside([-Number.EPSILON, 1], loop), false);
    assert.equal(inside([-0, 1], loop), true);
    assert.equal(inside([1, 0], loop), true);
    assert.equal(inside([2, 1], loop), false);
    assert.equal(inside([1, 2], loop), false);
  }
});
