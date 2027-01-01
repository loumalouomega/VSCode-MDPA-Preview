import { test } from "node:test";
import * as assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { surfaceEnclosesVolume } from "../parser/skinCover";

const NODES = ["0 0 0", "1 0 0", "1 1 0", "0 1 0", "0 0 1", "1 0 1", "1 1 1", "0 1 1"];
const FACES = ["1 4 3 2", "5 6 7 8", "1 2 6 5", "2 3 7 6", "3 4 8 7", "4 1 5 8"];
/** A unit cube of one hexahedron with the given blocks of quadrilaterals. */
function cube(blocks: Record<string, string[]>, volume = true) {
  const faces = Object.entries(blocks).map(([name, cells]) => `Begin Conditions ${name}\n${cells.map((c, i) => `${i + 1} 0 ${c}`).join("\n")}\nEnd Conditions\n`).join("");
  return parseMdpa(`Begin Properties 0\nEnd Properties\nBegin Nodes\n${NODES.map((n, i) => `${i + 1} ${n}`).join("\n")}\nEnd Nodes\n${volume ? "Begin Elements Element3D8N\n1 0 1 2 3 4 5 6 7 8\nEnd Elements\n" : ""}${faces}`);
}

test("a complete skin encloses the volume, in one block or several", () => {
  assert.equal(surfaceEnclosesVolume(cube({ SurfaceCondition3D4N: FACES })), true);
  assert.equal(surfaceEnclosesVolume(cube({ SurfaceCondition3D4N: FACES.slice(0, 2), SurfaceLoadCondition3D4N: FACES.slice(2) })), true);
  const triangles = FACES.flatMap((f) => { const [a, b, c, d] = f.split(" "); return [`${a} ${b} ${c}`, `${a} ${c} ${d}`]; });
  assert.equal(surfaceEnclosesVolume(cube({ SurfaceCondition3D3N: triangles })), true);
});

test("conditions on part of the surface, lines and points leave the body in view", () => {
  assert.equal(surfaceEnclosesVolume(cube({ SurfaceLoadCondition3D4N: ["2 3 7 6"] })), false);
  // Five faces reach every side but leave one open.
  assert.equal(surfaceEnclosesVolume(cube({ SurfaceLoadCondition3D4N: FACES.slice(0, 5) })), false);
  assert.equal(surfaceEnclosesVolume(cube({ PointLoadCondition3D1N: ["7"] })), false);
  assert.equal(surfaceEnclosesVolume(cube({ LineLoadCondition3D2N: ["1 2"] })), false);
  assert.equal(surfaceEnclosesVolume(cube({})), false);
  assert.equal(surfaceEnclosesVolume(cube({ SurfaceCondition3D4N: FACES }, false)), false);
});

test("a closed surface around a cavity does not enclose the body", () => {
  const model = cube({ SurfaceCondition3D4N: FACES });
  // The same closed skin, but the body reaches further on one side.
  const body = parseMdpa(`Begin Properties 0\nEnd Properties\nBegin Nodes\n${NODES.map((n, i) => `${i + 1} ${n}`).join("\n")}\n9 4 0 0\nEnd Nodes\nBegin Elements Element3D4N\n1 0 1 9 3 5\nEnd Elements\nBegin Conditions SurfaceCondition3D4N\n${FACES.map((c, i) => `${i + 1} 0 ${c}`).join("\n")}\nEnd Conditions\n`);
  assert.equal(surfaceEnclosesVolume(model), true);
  assert.equal(surfaceEnclosesVolume(body), false);
});
