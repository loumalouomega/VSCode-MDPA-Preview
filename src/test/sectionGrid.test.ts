import { test } from "node:test";
import assert from "node:assert/strict";
import { mesh } from "../sections/analysis";
import { concrete, inside, loops, rectangle, steel, type Point, type Section } from "../sections/profile";

// Independent exhaustive check on unsplit contours. A grid centre exactly
// on a boundary can also be present as a boundary node, so avoid coincidences.
function checkGrid(section: Section) {
  const { points } = mesh(section);
  const rings = section.regions.flatMap(loops);
  const xs = rings.flat().map(p => p[0]), ys = rings.flat().map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), h = section.size;
  let kept = 0, rejected = 0;
  for (let i = 0; i < (Math.max(...ys) - y0) / h; i++) {
    for (let j = 0; j < (Math.max(...xs) - x0) / h; j++) {
      const x = x0 + (j + 0.5) * h, y = y0 + (i + 0.5) * h;
      const p: Point = [x, y];
      const solid = section.regions.some(r => inside(p, r.outline) && !r.holes?.some(hole => inside(p, hole)));
      const near = rings.some(ring => ring.some(([u, v], k) => {
        const [w, z] = ring[(k + 1) % ring.length];
        const dx = w - u, dy = z - v;
        const t = Math.max(0, Math.min(1, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(x - u - t * dx, y - v - t * dy) < 0.18 * h;
      }));
      if (solid && near) rejected++;
      if (solid && !near) kept++;
      assert.equal(points.some(([a, b]) => a === x && b === y), solid && !near, String(p));
    }
  }
  assert.ok(kept > 0 && rejected > 0);
}

test("grid clearance agrees with exhaustive distances at holes and bonded interfaces", () => {
  const inner: Point[] = [[-14, -7], [11, -9], [15, 6], [-8, 10]];
  const shell = { material: 0, outline: rectangle(47, 33, 2, -1), holes: [inner] };
  for (const size of [1.73, 3.2]) {
    const section: Section = {
      version: 1, name: "Skew core", materials: [steel, concrete], size, regions: [shell],
    };
    checkGrid(section);
    section.regions.push({ material: 1, outline: inner });
    checkGrid(section);
  }
});
