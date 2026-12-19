import { test } from "node:test";
import assert from "node:assert/strict";
import { cellLabelPoints, cellLabelText } from "../parser/render/cellLabels";
import { buildMembershipIndex } from "../parser/smpMembership";
import type { EntityBlock, SubModelPart } from "../parser/types";

const prep: any = {
  coords: new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0, 5, 5, 5]),
  index: new Map([[10, 0], [11, 1], [12, 2], [13, 3]]),
};
const el: EntityBlock = { kind: "Elements", name: "T", count: 1, stride: 3, entityIds: Int32Array.from([48211]), propertyIds: Int32Array.from([7]), connectivity: Int32Array.from([10, 11, 12]) };
const co: EntityBlock = { kind: "Conditions", name: "L", count: 2, stride: 2, entityIds: Int32Array.from([1, 2]), connectivity: Int32Array.from([10, 11, 11, 99]) };

test("centroids are per kind, in block order, NaN for an unresolved corner", () => {
  const e = cellLabelPoints([co, el], "Elements", prep);
  assert.equal(e.xyz.length, 3);
  assert.ok(Math.abs(e.xyz[0] - 2 / 3) < 1e-6);
  const c = cellLabelPoints([co, el], "Conditions", prep);
  assert.equal(c.xyz[0], 1);
  assert.ok(Number.isNaN(c.xyz[3]));
});
test("label text per source", () => {
  const parts: SubModelPart[] = [{ name: "P", path: "P", nodeIds: new Int32Array(), elementIds: Int32Array.from([48211]), conditionIds: new Int32Array(), geometryIds: new Int32Array(), children: [] } as any];
  const blocks = [co, el];
  const pts = cellLabelPoints(blocks, "Elements", prep);
  const ctx = { blocks, kind: "Elements" as const, membership: buildMembershipIndex(parts), fieldText: (id: number) => (id === 48211 ? "1.5" : undefined) };
  assert.equal(cellLabelText("id", pts, 0, ctx), "48211");
  assert.equal(cellLabelText("propertyId", pts, 0, ctx), "7");
  assert.equal(cellLabelText("smp", pts, 0, ctx), "P");
  assert.equal(cellLabelText("field", pts, 0, ctx), "1.5");
  const cpts = cellLabelPoints(blocks, "Conditions", prep);
  assert.equal(cellLabelText("propertyId", cpts, 0, { ...ctx, kind: "Conditions" }), "");
});

import { createCellLabelPointBuilder } from "../parser/render/cellLabels";
import { prepareNodes } from "../parser/render/displayGeometry";
import type { MdpaModel } from "../parser/types";

test("the incremental centroid builder advances within a budget and matches one-shot output", () => {
  // Contiguous node ids exercise the dense lookup fast path; 200 cells let a
  // tiny budget (0 ms) split the work across several frames deterministically.
  const nodeIds = Int32Array.from({ length: 101 }, (_, i) => i + 1);
  const coords = new Float32Array(101 * 3);
  for (let i = 0; i < 101; i++) {
    coords[i * 3] = i % 11;
    coords[i * 3 + 1] = Math.floor(i / 11) % 10;
    coords[i * 3 + 2] = Math.floor(i / 110);
  }
  const model = { nodeCount: 101, nodeIds, coords } as MdpaModel;
  const prep = prepareNodes(model);
  assert.ok(prep.lookup, "small contiguous ids get a lookup table");
  const COUNT = 3000;
  const conn = new Int32Array(COUNT * 4);
  for (let c = 0; c < COUNT; c++) {
    conn[c * 4] = (c % 100) + 1;
    conn[c * 4 + 1] = (c % 100) + 2;
    conn[c * 4 + 2] = ((c + 7) % 100) + 1;
    conn[c * 4 + 3] = ((c + 13) % 100) + 1;
  }
  const blocks = [{ kind: "Elements", name: "quads", count: COUNT, stride: 4, entityIds: Int32Array.from({ length: COUNT }, (_, i) => i + 1), connectivity: conn, propertyIds: new Int32Array(COUNT) }] as any;
  const oneShot = cellLabelPoints(blocks, "Elements", prep);
  const builder = createCellLabelPointBuilder(blocks, "Elements", prep);
  let ticks = 0;
  while (!builder.advance(0, () => ticks++ * 1000)) ticks++;
  assert.ok(ticks > 1, `zero budget split the build over ${ticks} ticks`);
  assert.deepEqual([...builder.pts.xyz], [...oneShot.xyz]);
  assert.deepEqual([...builder.pts.block], [...oneShot.block]);
  assert.deepEqual([...builder.pts.cell], [...oneShot.cell]);
  assert.equal(builder.advance(10), true);
});
