import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { computeFlowMeshScorecard } from "../parser/flowMeshScorecard";

function makeFlowFixture(opts: { wakeSize: number; withBody?: boolean; withYPlus?: boolean }) {
  // Body: 1 x 1 x 0.25 plate centred near origin (length 1.0, thinnest 0.25).
  // Wall surface triangles on z=0 spanning [0,1]x[0,1] split into 10x10 quads (0.1 -> tweak via limits)
  // Actually let's use simple explicit cells with known spacing:
  const lines: string[] = [];
  const nodes: string[] = [];
  const wallConds: string[] = [];
  const volElems: string[] = [];
  let nid = 1;
  const addNode = (x: number, y: number, z: number) => {
    nodes.push(`${nid} ${x} ${y} ${z}`);
    return nid++;
  };

  // Wall: 4 quads spanning x=[0,1], y=[0,1], z=0..0.25
  const b1 = addNode(0, 0, 0);
  const b2 = addNode(0.5, 0, 0);
  const b3 = addNode(1, 0, 0);
  const b4 = addNode(0, 0.5, 0);
  const b5 = addNode(0.5, 0.5, 0);
  const b6 = addNode(1, 0.5, 0);
  const b7 = addNode(0, 1, 0);
  const b8 = addNode(0.5, 1, 0);
  const b9 = addNode(1, 1, 0);
  wallConds.push(
    `1 0 ${b1} ${b2} ${b5} ${b4}`,
    `2 0 ${b2} ${b3} ${b6} ${b5}`,
    `3 0 ${b4} ${b5} ${b8} ${b7}`,
    `4 0 ${b5} ${b6} ${b9} ${b8}`
  );

  // One thin wall-adjacent hex layer (height 0.1) in near-field.
  const t1 = addNode(0, 0, 0.1);
  const t2 = addNode(0.5, 0, 0.1);
  const t3 = addNode(0.5, 0.5, 0.1);
  const t4 = addNode(0, 0.5, 0.1);
  volElems.push(`1 0 ${b1} ${b2} ${b5} ${b4} ${t1} ${t2} ${t3} ${t4}`);

  // One wake hex downstream of body (x=1.5 .. 1.5+wakeSize).
  const w = opts.wakeSize;
  const w1 = addNode(1.5, 0, 0);
  const w2 = addNode(1.5 + w, 0, 0);
  const w3 = addNode(1.5 + w, w, 0);
  const w4 = addNode(1.5, w, 0);
  const w5 = addNode(1.5, 0, w);
  const w6 = addNode(1.5 + w, 0, w);
  const w7 = addNode(1.5 + w, w, w);
  const w8 = addNode(1.5, w, w);
  volElems.push(`2 0 ${w1} ${w2} ${w3} ${w4} ${w5} ${w6} ${w7} ${w8}`);

  lines.push(
    `Begin Nodes`, ...nodes, `End Nodes`,
    `Begin Conditions SurfaceCondition3D4N`, ...wallConds, `End Conditions`,
    `Begin Elements Element3D8N`, ...volElems, `End Elements`
  );
  if (opts.withBody !== false) {
    lines.push(
      `Begin SubModelPart Body`,
      `Begin SubModelPartNodes`, ...[b1, b2, b3, b4, b5, b6, b7, b8, b9].map(String), `End SubModelPartNodes`,
      `Begin SubModelPartConditions`, "1", "2", "3", "4", `End SubModelPartConditions`,
      `End SubModelPart`
    );
  }
  if (opts.withYPlus) {
    lines.push(
      `Begin ConditionalData Y_PLUS`,
      `1 2.0`,
      `2 15.0`,
      `3 100.0`,
      `4 400.0`,
      `End ConditionalData`
    );
  }
  return parseMdpa(lines.join("\n"));
}

test("coarse wake fails only on wake row and refining clears it (item 160)", () => {
  const limits = {
    wallSizeFraction: 1.0,
    minCellsAcrossThin: 1,
    growthP99: 2.0,
    nearFieldSizeFraction: 1.0,
    wakeSizeFraction: 0.25,
  };
  const coarse = computeFlowMeshScorecard(makeFlowFixture({ wakeSize: 0.3 }), {
    bodyPart: "Body",
    flowDirection: [1, 0, 0],
    limits,
  });
  assert.equal(coarse.passed, false);
  const failed = coarse.rows.filter((r) => r.status === "fail").map((r) => r.id);
  assert.deepEqual(failed, ["wakeSize"]);

  const fine = computeFlowMeshScorecard(makeFlowFixture({ wakeSize: 0.1 }), {
    bodyPart: "Body",
    flowDirection: [1, 0, 0],
    limits,
  });
  assert.equal(fine.passed, true);
  assert.equal(fine.rows.find((r) => r.id === "wakeSize")?.status, "pass");
});

test("missing body and missing y+ report not_checked", () => {
  const res = computeFlowMeshScorecard(makeFlowFixture({ wakeSize: 0.1, withBody: false }));
  assert.equal(res.rows.find((r) => r.id === "wallCellSize")?.status, "not_checked");
  assert.equal(res.rows.find((r) => r.id === "wakeSize")?.status, "not_checked");
  assert.equal(res.rows.find((r) => r.id === "yPlusBands")?.status, "not_checked");
});

test("y+ bands split equal-area wall cells across <5, 5-30, 30-300, >300", () => {
  const res = computeFlowMeshScorecard(makeFlowFixture({ wakeSize: 0.1, withYPlus: true }), {
    bodyPart: "Body",
    limits: { wallSizeFraction: 1, minCellsAcrossThin: 1, nearFieldSizeFraction: 1, wakeSizeFraction: 1 },
  });
  assert.ok(res.yPlusBands);
  assert.equal(res.yPlusBands!.location, "cellCentre");
  assert.equal(res.yPlusBands!.below5, 0.25);
  assert.equal(res.yPlusBands!.from5to30, 0.25);
  assert.equal(res.yPlusBands!.from30to300, 0.25);
  assert.equal(res.yPlusBands!.above300, 0.25);
});
