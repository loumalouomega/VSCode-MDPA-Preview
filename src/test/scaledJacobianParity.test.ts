// Roadmap item 63: CAD-Preview's quality gate reads meshio++'s
// `quality:scaled_jacobian`; this extension computes the metric itself. The two
// must report the same number for the same mesh, so the native definition is
// pinned against the kernel here (the same kernel version both ship).
import { test } from "node:test";
import * as assert from "node:assert/strict";
import { loadMeshio } from "../parser/meshio";
import { modelToMeshio } from "../parser/meshioConvert";
import { parseMdpa } from "../parser/mdpaParser";
import { computeSolverMetricsTs } from "../parser/elementMetricsCore";

const R3 = Math.sqrt(3) / 2;
const SHAPES: [string, string, number[][]][] = [
  ["hexahedron", "Element3D8N", [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
  ["tetrahedron", "Element3D4N", [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]],
  ["wedge", "Element3D6N", [[0, 0, 0], [0.5, R3, 0], [1, 0, 0], [0, 0, 1], [0.5, R3, 1], [1, 0, 1]]],
  ["pyramid", "Element3D5N", [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, Math.SQRT1_2]]],
  ["quadrilateral", "Element2D4N", [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]],
];

function model(type: string, points: number[][], order = points.map((_, i) => i + 1)) {
  return parseMdpa(
    `Begin Nodes\n${points.map((p, i) => `${i + 1} ${p.join(" ")}`).join("\n")}\nEnd Nodes\nBegin Elements ${type}\n1 0 ${order.join(" ")}\nEnd Elements\n`
  );
}

/** Deterministic distortion, large enough to invert some cells. */
function distort(points: number[][], planar: boolean, random: () => number): number[][] {
  return points.map((p) => p.map((v, k) => (planar && k === 2 ? v : v + random() * 0.8)));
}

test("scaled Jacobian equals meshio++'s for every volume shape and quads", async () => {
  // Not on MeshioModule: the extension never calls it, only this parity check.
  const { attachQuality } = (await loadMeshio()) as unknown as {
    attachQuality(mesh: unknown): { cell_data: Record<string, ArrayLike<number>[]> };
  };
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (const [name, type, points] of SHAPES) {
    for (let t = 0; t < 100; t++) {
      const p = t === 0 ? points : distort(points, type.includes("2D"), random);
      const parsed = model(type, p);
      const ours = computeSolverMetricsTs(parsed, ["scaledJacobian"])[0].min;
      const theirs = Number(attachQuality(modelToMeshio(parsed, [], { dim: 3 })).cell_data["quality:scaled_jacobian"][0][0]);
      assert.ok(Math.abs(ours - theirs) < 1e-6, `${name} #${t}: ${ours} vs ${theirs}`);
    }
  }
});

test("a pyramid's scaled Jacobian does not depend on where its base numbering starts", () => {
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const base = SHAPES[3][2];
  for (let t = 0; t < 50; t++) {
    const p = distort(base, false, random);
    const values = [[1, 2, 3, 4, 5], [2, 3, 4, 1, 5], [3, 4, 1, 2, 5], [4, 1, 2, 3, 5]].map(
      (order) => computeSolverMetricsTs(model("Element3D5N", p, order), ["scaledJacobian"])[0].min
    );
    assert.ok(Math.max(...values) - Math.min(...values) < 1e-9, `#${t}: ${values.join(", ")}`);
  }
});
