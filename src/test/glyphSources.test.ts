/**
 * Unit glyph sources (roadmap items 12, 59): every side and cap winds outward,
 * and every source spans exactly the unit box it claims.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { unitBoxX, unitCylinderX, unitIBeamX } from "../parser/render/glyphSources";
import type { DisplayGeometry } from "../parser/render/types";

function newell(points: Float32Array, face: number[]): [number, number, number] {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < face.length; i++) {
    const a = face[i] * 3;
    const b = face[(i + 1) % face.length] * 3;
    nx += (points[a + 1] - points[b + 1]) * (points[a + 2] + points[b + 2]);
    ny += (points[a + 2] - points[b + 2]) * (points[a] + points[b]);
    nz += (points[a] - points[b]) * (points[a + 1] + points[b + 1]);
  }
  return [nx, ny, nz];
}

function checkOutward(g: DisplayGeometry, name: string, expected?: (face: number[], index: number) => [number, number, number]): void {
  assert.ok(g.points.length > 0 && g.polys && g.polys.length > 0, `${name} is non-empty`);
  // Bounds: unit shapes centred on the origin.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < g.points.length; i += 3) {
    minX = Math.min(minX, g.points[i]);
    maxX = Math.max(maxX, g.points[i]);
    minY = Math.min(minY, g.points[i + 1]);
    maxY = Math.max(maxY, g.points[i + 1]);
    minZ = Math.min(minZ, g.points[i + 2]);
    maxZ = Math.max(maxZ, g.points[i + 2]);
  }
  assert.ok(Math.abs(minX + 0.5) < 1e-12 && Math.abs(maxX - 0.5) < 1e-12, `${name} spans x in [-0.5, 0.5]`);
  assert.ok(Math.abs(minY + 0.5) < 1e-12 && Math.abs(maxY - 0.5) < 1e-12, `${name} spans y in [-0.5, 0.5]`);
  assert.ok(Math.abs(minZ + 0.5) < 1e-12 && Math.abs(maxZ - 0.5) < 1e-12, `${name} spans z in [-0.5, 0.5]`);
  // Every face's Newell normal points outward: away from the origin for convex
  // shapes, or along the caller-given outward direction (concave outlines have
  // faces whose centroid sits on the material side of the origin).
  const polys = g.polys!;
  let faces = 0;
  for (let i = 0; i < polys.length;) {
    const n = polys[i++];
    const face = Array.from(polys.slice(i, i + n));
    i += n;
    const [nx, ny, nz] = newell(g.points, face);
    let ox: number;
    let oy: number;
    let oz: number;
    if (expected) {
      [ox, oy, oz] = expected(face, faces);
    } else {
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (const v of face) {
        cx += g.points[v * 3];
        cy += g.points[v * 3 + 1];
        cz += g.points[v * 3 + 2];
      }
      ox = cx / face.length;
      oy = cy / face.length;
      oz = cz / face.length;
    }
    const dot = nx * ox + ny * oy + nz * oz;
    assert.ok(dot > 0, `${name} face ${faces + 1} winds inward (dot ${dot})`);
    faces++;
  }
  assert.ok(faces > 0, `${name} has faces`);
}

test("the unit cylinder winds outward and spans the unit box", () => {
  checkOutward(unitCylinderX(12), "unitCylinderX");
});

test("the unit box winds outward and spans the unit box", () => {
  checkOutward(unitBoxX(), "unitBoxX");
});

test("the unit I-beam winds outward and spans the unit box", () => {
  // The concave outline's reflex faces sit on the material side of the
  // origin, so outward is checked per edge (left of travel for the clockwise
  // outline), not against the centroid. The two caps close the prism.
  const outline: Array<[number, number]> = [
    [-0.5, 0.5], [0.5, 0.5], [0.5, 0.38], [0.05, 0.38],
    [0.05, -0.38], [0.5, -0.38], [0.5, -0.5], [-0.5, -0.5],
    [-0.5, -0.38], [-0.05, -0.38], [-0.05, 0.38], [-0.5, 0.38],
  ];
  const m = outline.length;
  checkOutward(unitIBeamX(), "unitIBeamX", (_face, index) => {
    if (index < m) {
      const [z0, y0] = outline[index];
      const [z1, y1] = outline[(index + 1) % m];
      const dz = z1 - z0;
      const dy = y1 - y0;
      const len = Math.hypot(dz, dy);
      // Left of travel in the (z, y) plane: (oz, oy) = (−dy, dz).
      return [0, dz / len, -dy / len];
    }
    return index === m ? [-1, 0, 0] : [1, 0, 0];
  });
});
