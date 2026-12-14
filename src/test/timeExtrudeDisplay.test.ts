import * as assert from "node:assert/strict";
import { test } from "node:test";
import { timeExtrudeExpand, type TimeExtrudeFrame } from "../parser/render/timeExtrudeDisplay";
import type { MdpaModel } from "../parser/types";

function makePlanarTriFrame(t: number): TimeExtrudeFrame {
  const nodeIds = Int32Array.from([1, 2, 3, 4]);
  const coords = Float32Array.from([
    0, 0, 0,
    1, 0, 0,
    1, 1, 0,
    0, 1, 0,
  ]);
  // Linear-in-time field: u(x,y,t) = 2 * t + x
  const vals = Float64Array.from([
    2 * t + 0,
    2 * t + 1,
    2 * t + 1,
    2 * t + 0,
  ]);
  const model: MdpaModel = {
    nodeIds,
    coords,
    nodeCount: 4,
    blocks: [
      {
        kind: "Elements",
        name: "Element2D3N",
        entityIds: Int32Array.from([1, 2]),
        propertyIds: Int32Array.from([1, 1]),
        connectivity: Int32Array.from([1, 2, 3, 1, 3, 4]),
        count: 2,
        stride: 3,
      },
    ],
    subModelParts: [],
    meta: [],
    is3D: false,
    fields: [
      {
        kind: "Nodal",
        variable: "TEMP",
        components: 1,
        ids: nodeIds,
        values: vals,
      },
    ],
    constraints: [],
    diagnostics: [],
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  };
  return { time: t, label: `t=${t}`, model };
}

test("timeExtrudeExpand stacks planar frames into wedges and preserves linear-in-time field", () => {
  const frames = [0, 0.5, 1.0, 1.5].map(makePlanarTriFrame);
  const res = timeExtrudeExpand(frames, { scale: 2 });
  assert.equal(res.frameCount, 4);
  assert.equal(res.model.nodeCount, 16);
  assert.equal(res.model.blocks[0].name, "Prism3D6");
  assert.equal(res.model.blocks[0].count, 6); // 2 tris * 3 intervals
  assert.equal(res.model.blocks[0].stride, 6);

  const temp = res.model.fields.find((f) => f.variable === "TEMP")!;
  assert.ok(temp);
  // Along z = 2 * t, TEMP = 2 * t + x = z + x to round-off
  for (let i = 0; i < res.model.nodeCount; i++) {
    const x = res.model.coords[i * 3 + 0];
    const z = res.model.coords[i * 3 + 2];
    assert.ok(Math.abs(temp.values[i] - (z + x)) < 1e-6);
  }

  // Picking reports source frame and entity
  const pickedNode = res.sourceNode(res.model.nodeIds[9]); // frame 2, node 2
  assert.equal(pickedNode.frameIndex, 2);
  assert.equal(pickedNode.time, 1.0);
  assert.equal(pickedNode.sourceId, 2);

  const pickedEnt = res.sourceEntity(res.model.blocks[0].entityIds[4]); // layer 2, elem 1
  assert.equal(pickedEnt.frameIndex, 2);
  assert.equal(pickedEnt.sourceId, 1);
});

test("timeExtrudeExpand refuses changed node count naming the frame", () => {
  const frames = [makePlanarTriFrame(0), makePlanarTriFrame(1)];
  frames[1].model = { ...frames[1].model, nodeCount: 5 };
  assert.throws(
    () => timeExtrudeExpand(frames, { scale: 1 }),
    /Frame 1.*changed nodeCount/
  );
});
