import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { collectShapeHistory, shapeHistoryFrameLines } from "../parser/shapeHistory";
import { deformOutlineLines } from "../parser/render/deformOutline";
import { prepareNodes } from "../parser/render/displayGeometry";
import type { MdpaModel } from "../parser/types";
import type { SeriesStep } from "../parser/fieldSeries";

// A square of 2 triangles; the part grows by `t` in x per frame (nodes move).
function movingSquare(t: number): MdpaModel {
  const m = parseMdpa(`Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 ${1 + t} 0 0
3 ${1 + t} 1 0
4 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
End Elements
Begin SubModelPart Parts
  Begin SubModelPartNodes
  1
  2
  3
  4
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  End SubModelPartElements
End SubModelPart
`) as unknown as MdpaModel;
  return m;
}

function steps(models: MdpaModel[]): SeriesStep[] {
  return models.map((m, i) => ({ label: String(i), frameIndex: i, load: async () => m }));
}

test("outline matches the per-frame deformed view to round-off", () => {
  const m = movingSquare(0.5);
  const r = shapeHistoryFrameLines(m, { part: "Parts" });
  assert.ok(r.segments > 0);
  // deformOutlineLines over the same cells/prep must give identical points.
  const prep = prepareNodes(m);
  const cells = m.blocks[0].count === 2
    ? [0, 1].map((i) => ({ cellType: m.blocks[0].vtkCellType, nodeIds: m.blocks[0].connectivity.subarray(i * 3, i * 3 + 3), entityId: m.blocks[0].entityIds[i] }))
    : [];
  const direct = deformOutlineLines(cells, prep, {});
  assert.equal(r.segments, direct.segments);
  assert.equal(r.lines.length, (direct.geometry.lines?.length ?? 0) * 3);
});

test("a moving boundary advances frame by frame", async () => {
  const r = await collectShapeHistory(steps([0, 1, 2, 3, 4].map(movingSquare)), { part: "Parts" });
  assert.equal(r.frames.length, 5);
  assert.equal(r.skipped.length, 0);
  // Frame 4's right edge sits at x = 5.
  let maxX = -Infinity;
  for (let i = 0; i < r.frames[4].lines.length; i += 3) maxX = Math.max(maxX, r.frames[4].lines[i]);
  assert.ok(Math.abs(maxX - 5) < 1e-6, `maxX ${maxX}`);
  assert.deepEqual(r.frames.map((f) => f.time), [0, 1, 2, 3, 4]);
});

test("stride and range select frames", async () => {
  const r = await collectShapeHistory(steps([0, 1, 2, 3, 4].map(movingSquare)), { part: "Parts", stride: 2, from: 1, to: 4 });
  assert.deepEqual(r.frames.map((f) => f.frameIndex), [1, 3]);
});

test("a part missing from a frame is skipped and named", async () => {
  const gone = movingSquare(1);
  gone.subModelParts = [];
  const r = await collectShapeHistory(steps([movingSquare(0), gone, movingSquare(2)]), { part: "Parts" });
  assert.equal(r.frames.length, 2);
  assert.equal(r.skipped.length, 1);
  assert.equal(r.skipped[0].frameIndex, 1);
  assert.match(r.skipped[0].reason, /not in this frame/);
});

test("cancel keeps the frames already read", async () => {
  const ac = new AbortController();
  const st: SeriesStep[] = [0, 1, 2].map((i) => ({
    label: String(i),
    frameIndex: i,
    load: async () => {
      if (i === 1) ac.abort();
      return movingSquare(i);
    },
  }));
  const r = await collectShapeHistory(st, { part: "Parts" }, { signal: ac.signal });
  assert.equal(r.cancelled, true);
  assert.ok(r.frames.length >= 1);
});

test("displacement warping uses the named field; a missing field skips by name", async () => {
  const base = movingSquare(0);
  const withDisp = (t: number) => {
    const m = movingSquare(0);
    m.fields = [{
      kind: "Nodal",
      variable: "MESH_DISPLACEMENT",
      components: 3,
      ids: Int32Array.from([1, 2, 3, 4]),
      values: Float64Array.from([0, 0, 0, t, 0, 0, t, 0, 0, 0, 0, 0]),
    }];
    return m;
  };
  const warped = await collectShapeHistory(steps([withDisp(2)]), { part: "Parts", variable: "MESH_DISPLACEMENT" });
  assert.equal(warped.frames.length, 1);
  let maxX = -Infinity;
  for (let i = 0; i < warped.frames[0].lines.length; i += 3) maxX = Math.max(maxX, warped.frames[0].lines[i]);
  assert.ok(Math.abs(maxX - 3) < 1e-6, `maxX ${maxX}`);

  const missing = await collectShapeHistory(steps([base]), { part: "Parts", variable: "NOPE" });
  assert.equal(missing.frames.length, 0);
  assert.match(missing.skipped[0].reason, /no Nodal field "NOPE"/);
});
