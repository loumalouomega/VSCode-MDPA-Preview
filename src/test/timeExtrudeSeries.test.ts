import { test } from "node:test";
import assert from "node:assert/strict";
import { collectTimeExtrudeSeries } from "../parser/timeExtrudeSeries";
import type { MdpaModel } from "../parser/types";

function model(): MdpaModel {
  return {
    nodeCount: 4,
    nodeIds: Int32Array.from([1, 2, 3, 4]),
    coords: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]),
    blocks: [
      {
        kind: "Elements",
        name: "Quad",
        vtkCellType: 9,
        count: 1,
        stride: 4,
        entityIds: Int32Array.from([1]),
        propertyIds: undefined,
        connectivity: Int32Array.from([1, 2, 3, 4]),
      },
    ],
    subModelParts: [],
    meta: [],
    fields: [
      { kind: "Nodal", variable: "T", components: 1, ids: Int32Array.from([1, 2, 3, 4]), values: Float64Array.from([0, 0, 0, 0]) },
    ],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  };
}

test("collectTimeExtrudeSeries stacks two frames", async () => {
  const m = model();
  const steps = [0, 1].map((i) => ({
    label: String(i),
    frameIndex: i,
    load: async () => m,
  }));
  const r = await collectTimeExtrudeSeries(steps, { scale: 2 });
  assert.equal(r.frameCount, 2);
  assert.ok(r.model.blocks[0].name === "Hexahedra3D8");
  assert.equal(r.model.blocks[0].count, 1);
});

test("collectTimeExtrudeSeries refuses a single frame", async () => {
  const m = model();
  await assert.rejects(() => collectTimeExtrudeSeries([{ label: "0", frameIndex: 0, load: async () => m }], { scale: 1 }), /at least 2/);
});
