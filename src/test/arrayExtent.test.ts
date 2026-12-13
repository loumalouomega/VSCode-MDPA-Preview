import { test } from "node:test";
import assert from "node:assert/strict";
import { maxOf, minOf } from "../parser/arrayExtent";
import { reduceValues } from "../parser/globalReduce";
import { linearToQuadratic } from "../parser/linearToQuadratic";
import type { MdpaModel } from "../parser/types";

test("minOf/maxOf match Math.min/Math.max", () => {
  const cases: number[][] = [[], [3], [1, -2, 5], [0, -0], [-0, 0], [1, NaN, 2], [Infinity, -Infinity]];
  for (const c of cases) {
    assert.ok(Object.is(minOf(c), Math.min(...c)), `min ${c}`);
    assert.ok(Object.is(maxOf(c), Math.max(...c)), `max ${c}`);
  }
  assert.equal(maxOf(new Int32Array([4, 9, 2])), 9);
});

test("mesh-sized arrays do not overflow the call stack", () => {
  const big = Float64Array.from({ length: 1_000_000 }, (_, i) => i - 500_000);
  assert.equal(minOf(big), -500_000);
  assert.equal(maxOf(big), 499_999);
  assert.equal(reduceValues(big, "maxAbs"), 500_000);
  assert.equal(reduceValues(big, "min"), -500_000);
});

test("linearToQuadratic handles more nodes than a spread can hold", () => {
  // 400k disjoint line cells: before arrayExtent, Math.max(...nodeIds) threw RangeError.
  const n = 400_000;
  const model: MdpaModel = {
    nodeCount: 2 * n,
    nodeIds: Int32Array.from({ length: 2 * n }, (_, i) => i + 1),
    coords: new Float32Array(6 * n),
    blocks: [{
      kind: "Elements", name: "Line2D2", vtkCellType: 3, count: n, stride: 2,
      entityIds: Int32Array.from({ length: n }, (_, i) => i + 1),
      propertyIds: undefined,
      connectivity: Int32Array.from({ length: 2 * n }, (_, i) => i + 1),
    }],
    subModelParts: [], meta: [], fields: [], diagnostics: [], is3D: true,
    bounds: { min: [0, 0, 0], max: [0, 0, 0] },
  };
  const r = linearToQuadratic(model);
  assert.equal(r.addedNodes, n);
  assert.equal(r.addedNodeIds[0], 2 * n + 1);
});
