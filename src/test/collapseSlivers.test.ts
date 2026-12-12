import test from "node:test";
import assert from "node:assert/strict";
import type { MdpaModel } from "../parser/types";
import { collapseSlivers } from "../parser/collapseSlivers";
import { computeMeshQuality, worstOrder } from "../parser/meshQuality";
import { applyOp } from "../parser/operations";

const TRI = 5;

/** Triangles over explicit nodes: nodes[i] has id i+1; every triangle is one row of one block. */
function triModel(nodes: number[][], tris: number[][]): MdpaModel {
  const coords = new Float32Array(nodes.length * 3);
  nodes.forEach((n, i) => coords.set([n[0], n[1], n[2] ?? 0], i * 3));
  const ids = tris.map((_, i) => i + 1);
  return {
    nodeCount: nodes.length,
    nodeIds: Int32Array.from(nodes.map((_, i) => i + 1)),
    coords,
    blocks: [{
      kind: "Elements", name: "Element2D3N", vtkCellType: TRI, count: tris.length, stride: 3,
      entityIds: Int32Array.from(ids), propertyIds: new Int32Array(tris.length),
      connectivity: Int32Array.from(tris.flat()),
    }],
    subModelParts: [{
      name: "All", path: "All", nodeIds: Int32Array.from(nodes.map((_, i) => i + 1)),
      elementIds: Int32Array.from(ids), conditionIds: new Int32Array(0), geometryIds: new Int32Array(0),
      constraintIds: new Int32Array(0), children: [],
    }],
    meta: [],
    fields: [{ kind: "Elemental", variable: "TAG", components: 1, ids: Int32Array.from(ids), values: Float64Array.from(ids.map((i) => i * 10)) }],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  } as unknown as MdpaModel;
}

/** Five roomy right triangles (area 0.02 each) far from the action: they set the median. */
function bigTriangles(firstNode: number): { nodes: number[][]; tris: number[][] } {
  const nodes: number[][] = [];
  const tris: number[][] = [];
  for (let k = 0; k < 5; k++) {
    const ox = 10 + k * 5;
    nodes.push([ox, 10], [ox + 0.2, 10], [ox, 10.2]);
    tris.push([firstNode + k * 3, firstNode + k * 3 + 1, firstNode + k * 3 + 2]);
  }
  return { nodes, tris };
}

const area = (m: MdpaModel, row: number): number => {
  const b = m.blocks[0];
  const idx = new Map<number, number>();
  for (let i = 0; i < m.nodeCount; i++) idx.set(m.nodeIds[i], i);
  const p = [0, 1, 2].map((k) => idx.get(b.connectivity[row * 3 + k])!);
  const c = (i: number, a: number): number => m.coords[i * 3 + a];
  return Math.abs((c(p[1], 0) - c(p[0], 0)) * (c(p[2], 1) - c(p[0], 1)) - (c(p[2], 0) - c(p[0], 0)) * (c(p[1], 1) - c(p[0], 1))) / 2;
};

// P(1) Q(2) E(3): E sits 1e-4 above Q, so P-Q-E is a sliver whose shortest edge is Q-E.
const SLIVER = [[0, 0], [1, 0], [1, 0.0001]];

test("a planted sliver is collapsed, parts and fields follow, and a rerun is a no-op", () => {
  const big = bigTriangles(4);
  const m = triModel([...SLIVER, ...big.nodes], [[1, 2, 3], ...big.tris]);
  const r = collapseSlivers(m, { fraction: 0.05 });
  assert.ok(!("problem" in r));
  const out = r as Exclude<typeof r, { problem: string }>;
  assert.equal(out.collapsed, 1);
  assert.equal(out.refused, 0);
  assert.equal(out.model.nodeCount, m.nodeCount - 1);
  assert.equal(out.model.blocks[0].count, 5);
  for (let i = 0; i < 5; i++) assert.ok(area(out.model, i) > 0.01, "every survivor is a healthy triangle");
  const part = Array.from(out.model.subModelParts[0].nodeIds);
  assert.ok(!part.includes(3));
  assert.equal(part.filter((id) => id === 2).length, 1);
  const tag = out.model.fields.find((f) => f.variable === "TAG")!;
  assert.deepEqual(Array.from(tag.ids), [2, 3, 4, 5, 6]);
  const again = collapseSlivers(out.model, { fraction: 0.05 }) as { collapsed: number };
  assert.equal(again.collapsed, 0);
});

test("a collapse that would fold a neighbour is refused and counted", () => {
  const big = bigTriangles(6);
  // Triangle E R S straddles y = 5e-5, between Q (y = 0) and E (y = 1e-4):
  // moving E onto Q would turn it inside out.
  const m = triModel(
    [...SLIVER, [-50, 0.00005], [50, 0.00005], ...big.nodes],
    [[1, 2, 3], [3, 4, 5], ...big.tris]
  );
  const r = collapseSlivers(m, { fraction: 0.05 }) as { collapsed: number; refused: number; refusedIds: { reason: string }[] };
  assert.equal(r.collapsed, 0);
  assert.equal(r.refused, 1);
  assert.match(r.refusedIds[0].reason, /fold|invert/);
});

test("collapseSlivers is an op with a stated message, and refuses a bad fraction", () => {
  const big = bigTriangles(4);
  const m = triModel([...SLIVER, ...big.nodes], [[1, 2, 3], ...big.tris]);
  const out = applyOp(m, { op: "collapseSlivers", fraction: 0.05 });
  assert.ok(!out.noop);
  assert.match(out.message ?? "", /Collapsed 1 sliver/);
  const bad = applyOp(m, { op: "collapseSlivers", fraction: -1 });
  assert.ok(bad.noop);
});

test("worstOrder lists bad elements worst-first for either direction of 'better'", () => {
  const nodes = [[0, 0], [60, 0], [0, 1], [0, 0], [100, 0], [0, 1]];
  const m = triModel(nodes, [[1, 2, 3], [4, 5, 6]]);
  const er = computeMeshQuality(m).metrics.find((x) => x.key === "edgeRatio")!;
  assert.deepEqual(worstOrder(er), [2, 1]);
  assert.equal(er.badEntityValues.length, er.badEntityIds.length);
  assert.deepEqual(worstOrder({ badEntityIds: [7, 8, 9], badEntityValues: [20, 5, 5], higherIsBetter: true }), [8, 9, 7]);
});
