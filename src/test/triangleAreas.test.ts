import { test } from "node:test";
import assert from "node:assert/strict";
import { signedDoubleAreas } from "kkss-common/node";
import { triangleAreas } from "../sections/triangleAreas";
import { mesh } from "../sections/analysis";
import { profile, signed, type Point } from "../sections/profile";

test("Common preserves section [z,y] winding, zero and translated areas", () => {
  const points: Point[] = [[0,0],[4,0],[0,2],[999999,999999],[1e6,999999],[1e6,1e6]];
  const tris: [number,number,number][] = [[0,1,2],[2,1,0],[1,1,1],[3,4,5]];
  const areas = triangleAreas(points, tris, signedDoubleAreas);
  assert.deepEqual(Array.from(areas!), tris.map(ids => signed(ids.map(i => points[i]))));
  assert.equal(triangleAreas(points, tris, () => { throw new Error("trap"); }), undefined);
  assert.equal(triangleAreas([[0,0],[1e-160,0],[0,1e-160]], [[0,1,2]], signedDoubleAreas), undefined);
});

test("large sections batch once and preserve each cell's signed area", () => {
  const section = { ...profile("Rectangle", 100, 100), size: 1.35 };
  let calls = 0;
  const { points, cells } = mesh(section, (xy, offsets) => {
    calls++;
    return signedDoubleAreas(xy, offsets);
  });
  assert.equal(calls, 1);
  assert.ok(cells.length > 10000);
  for (const cell of cells) {
    assert.equal(cell.area, signed(cell.ids.map(id => points[id])));
  }
});
