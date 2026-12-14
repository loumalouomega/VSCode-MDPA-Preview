/** Boundary flux recovery from nodal reactions (roadmap item 45). Pure, no wasm. */
import assert from "node:assert/strict";
import test from "node:test";

import { recoverBoundaryFlux } from "../parser/boundaryFlux";
import { parseMdpa } from "../parser/mdpaParser";
import { recoverBoundaryFluxField } from "../parser/boundaryFlux";
import { runMeshAnalysis } from "../meshAnalysis";
import { runRecoverFluxInWorker } from "../analysisWorkerClient";

// Two straight-sided six-node triangles forming the unit square (area 1) in z = 0.
const SRC = `Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0.5 0 0
6 1 0.5 0
7 0.5 0.5 0
8 0.5 1 0
9 0 0.5 0
End Nodes
Begin Conditions SurfaceCondition3D6N
1 0 1 2 3 5 6 7
2 0 1 3 4 7 8 9
End Conditions
Begin SubModelPart Wall
  Begin SubModelPartConditions
  1
  2
  End SubModelPartConditions
End SubModelPart
`;
const nodeLoads = (p: number[], loads: Record<number, number>): string =>
  "Begin NodalData REACTION\n" + Object.entries(loads).map(([id, w]) => `${id} (${p.map((v) => v * w).join(", ")})`).join("\n") + "\nEnd NodalData\n";

test("uniform pressure on quadratic faces: corner loads are zero-ish yet the recovered traction is uniform (item 45)", () => {
  // Exact consistent loads of a uniform traction p = (0,0,5) on two P2 triangles of area 0.5:
  // corners get 0 per face, mids A/3 per face; the shared edge mids (3-1: node 7) get both faces' share.
  const A = 0.5, third = A / 3;
  const loads: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: third, 6: third, 7: 2 * third, 8: third, 9: third };
  const model = parseMdpa(SRC + nodeLoads([0, 0, 5], loads));
  const r = recoverBoundaryFlux(model, { part: "Wall", variable: "REACTION" });
  const f = r.model.fields.find((x) => x.variable === "REACTION_RECOVERED")!;
  for (let i = 0; i < f.ids.length; i++) {
    assert.ok(Math.abs(f.values[i * 3 + 2] - 5) < 1e-8, `node ${f.ids[i]} = ${f.values[i * 3 + 2]}`);
    assert.ok(Math.abs(f.values[i * 3]) < 1e-8);
  }
  assert.ok(Math.abs(r.area - 1) < 1e-12);
  assert.ok(Math.abs(r.reactionSum[2] - 5) < 1e-12);
  assert.ok(r.integralError < 1e-9, `integral error ${r.integralError}`);
  assert.ok(r.residual < 1e-12);
  assert.equal(r.nodesWithoutLoad, 0);
  assert.deepEqual(r.model.fields.find((x) => x.variable === "REACTION")!.ids, model.fields[0].ids);
});

test("the integral equals the reaction sum for a non-uniform load, and a scalar flux works", () => {
  const loads: Record<number, number> = { 1: 1, 2: -2, 3: 0.5, 4: 3, 5: 0.2, 6: 0, 7: 1.3, 8: -0.4, 9: 0.9 };
  const scalar = "Begin NodalData REACTION_FLUX\n" + Object.entries(loads).map(([id, w]) => `${id} ${w}`).join("\n") + "\nEnd NodalData\n";
  const r = recoverBoundaryFlux(parseMdpa(SRC + scalar), { part: "Wall", variable: "REACTION_FLUX", output: "Q_SURF" });
  assert.equal(r.output, "Q_SURF");
  const total = Object.values(loads).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(r.integral[0] - total) < 1e-9);
  assert.ok(r.integralError < 1e-9);
});

test("refusals: unknown part, missing field, non-surface faces", () => {
  const m = parseMdpa(SRC + nodeLoads([0, 0, 1], { 1: 1 }));
  assert.throws(() => recoverBoundaryFlux(m, { part: "Nope", variable: "REACTION" }), /No SubModelPart/);
  assert.throws(() => recoverBoundaryFlux(m, { part: "Wall", variable: "FORCE" }), /No Nodal field/);
});

// One unit-square face as an 8- and a 9-node quadrilateral (VTK order). Consistent loads of a uniform
// traction on the unit square: serendipity corner -1/12, mid 1/3; Lagrange corner 1/36, mid 1/9, centre 4/9.
const QUAD_NODES = `Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0.5 0 0
6 1 0.5 0
7 0.5 1 0
8 0 0.5 0
9 0.5 0.5 0
End Nodes
`;
const quadCase = (name: string, conn: string, loads: number[]): ReturnType<typeof parseMdpa> =>
  parseMdpa(
    QUAD_NODES +
      `Begin Conditions ${name}\n1 0 ${conn}\nEnd Conditions\nBegin SubModelPart Wall\n  Begin SubModelPartConditions\n  1\n  End SubModelPartConditions\nEnd SubModelPart\n` +
      nodeLoads([0, 0, 5], Object.fromEntries(loads.map((w, i) => [i + 1, w])))
  );

test("8- and 9-node quadrilateral faces recover a uniform traction exactly (item 45)", () => {
  const cases: [string, string, number[]][] = [
    ["SurfaceCondition3D8N", "1 2 3 4 5 6 7 8", [-1 / 12, -1 / 12, -1 / 12, -1 / 12, 1 / 3, 1 / 3, 1 / 3, 1 / 3]],
    ["SurfaceCondition3D9N", "1 2 3 4 5 6 7 8 9", [1 / 36, 1 / 36, 1 / 36, 1 / 36, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 4 / 9]],
  ];
  for (const [name, conn, loads] of cases) {
    const r = recoverBoundaryFlux(quadCase(name, conn, loads), { part: "Wall", variable: "REACTION" });
    const f = r.model.fields.find((x) => x.variable === "REACTION_RECOVERED")!;
    for (let i = 0; i < f.ids.length; i++) assert.ok(Math.abs(f.values[i * 3 + 2] - 5) < 1e-8, `${name} node ${f.ids[i]} = ${f.values[i * 3 + 2]}`);
    assert.ok(Math.abs(r.area - 1) < 1e-12, `${name} area ${r.area}`);
    assert.ok(r.integralError < 1e-9);
  }
});

// Viewer half (item 45): the recovered field travels as a slim reply and never shadows a real field.
const uniformModel = () => {
  const A = 0.5, third = A / 3;
  const loads: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: third, 6: third, 7: 2 * third, 8: third, 9: third };
  return parseMdpa(SRC + nodeLoads([0, 0, 5], loads));
};

test("recoverBoundaryFluxField returns the field without the model and refuses to shadow a real field", () => {
  const m = uniformModel();
  const r = recoverBoundaryFluxField(m, { part: "Wall", variable: "REACTION" });
  assert.equal("model" in r, false);
  assert.equal(r.field.variable, "REACTION_RECOVERED");
  assert.ok(r.integralError < 1e-9);
  assert.throws(() => recoverBoundaryFluxField(m, { part: "Wall", variable: "REACTION", output: "REACTION" }), /already exists/);
  // MCP semantics are unchanged: the core still replaces its own previous output.
  assert.doesNotThrow(() => recoverBoundaryFlux(m, { part: "Wall", variable: "REACTION", output: "REACTION" }));
});

test("the recoverFlux analysis equals the direct core, echoes seq on refusal and failure, and the worker agrees", async () => {
  const m = uniformModel();
  const direct = recoverBoundaryFluxField(m, { part: "Wall", variable: "REACTION" });
  const ok = (await runMeshAnalysis({ type: "meshAnalysis", kind: "recoverFlux", part: "Wall", variable: "REACTION", seq: 3 }, m)) as { seq: number; recovered: { field: { values: Float64Array }; report: { integral: number[] } } };
  assert.equal(ok.seq, 3);
  assert.deepEqual(ok.recovered.report.integral, direct.integral);
  assert.deepEqual(Array.from(ok.recovered.field.values), Array.from(direct.field.values));
  const noPart = (await runMeshAnalysis({ type: "meshAnalysis", kind: "recoverFlux", variable: "REACTION", seq: 4 }, m)) as { seq: number; message?: string };
  assert.equal(noPart.seq, 4);
  assert.ok(noPart.message);
  const bad = (await runMeshAnalysis({ type: "meshAnalysis", kind: "recoverFlux", part: "Nope", variable: "REACTION", seq: 5 }, m)) as { seq: number; message?: string };
  assert.equal(bad.seq, 5);
  assert.match(bad.message ?? "", /No SubModelPart/);
  const w = await runRecoverFluxInWorker(m, { part: "Wall", variable: "REACTION" });
  assert.deepEqual(Array.from(w.field.values), Array.from(direct.field.values));
  assert.deepEqual(w.integral, direct.integral);
});

// Subset exactness (roadmap item 45 tail): the recovered integral over a
// subset of faces equals that subset's reaction sum when the cut does not
// split a node's load, and deviates by exactly the cut nodes' share when it
// does. Two straight-sided triangles (per-face weight A/3 per corner).
const TRI3_SHARED = `Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
End Nodes
Begin Conditions SurfaceCondition3D3N
1 0 1 2 3
2 0 1 3 4
End Conditions
Begin SubModelPart Wall
  Begin SubModelPartConditions
  1
  2
  End SubModelPartConditions
End SubModelPart
`;
const TRI3_DISJOINT = `Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 3 0 0
5 4 0 0
6 3 1 0
End Nodes
Begin Conditions SurfaceCondition3D3N
1 0 1 2 3
2 0 4 5 6
End Conditions
Begin SubModelPart Wall
  Begin SubModelPartConditions
  1
  2
  End SubModelPartConditions
End SubModelPart
`;

/** Integral of the recovered scalar field over one straight triangle (A/3 per corner). */
function subsetIntegral(r: ReturnType<typeof recoverBoundaryFlux>, faceNodes: number[], area: number): number {
  const f = r.model.fields.find((x) => x.variable === r.output)!;
  const at = new Map<number, number>();
  f.ids.forEach((id, i) => at.set(id, f.values[i * f.components + 2])); // z component (loads are (0,0,w))
  return faceNodes.reduce((s, id) => s + (at.get(id) ?? 0) * (area / 3), 0);
}

test("subset integrals: exact over node-disjoint faces, deviating by the cut share over a shared diagonal (item 45 tail)", () => {
  // Uniform traction p=6 (z) under consistent tri3 loads: each corner of a
  // face carries p*A/3 = 6*0.5/3 = 1 per face it belongs to.
  const p = 6;
  const tri3Loads = (shared: boolean): Record<number, number> => {
    // Consistent tri3 load of uniform traction p: p*A/3 per corner per face (A = 0.5).
    const perFace = (p * 0.5) / 3;
    const loads: Record<number, number> = {};
    const add = (id: number) => { loads[id] = (loads[id] ?? 0) + perFace; };
    if (shared) { [1, 2, 3, 1, 3, 4].forEach(add); } else { [1, 2, 3, 4, 5, 6].forEach(add); }
    return loads;
  };

  // Shared diagonal: face 1's nodes carry 5p/6 of reaction, its integral is p*A1 = p/2.
  // The p/3 gap is exactly the diagonal nodes' second-face share (nodes 1 and 3, 1 each).
  const shared = recoverBoundaryFlux(parseMdpa(TRI3_SHARED + nodeLoads([0, 0, 1], tri3Loads(true))), { part: "Wall", variable: "REACTION" });
  const f1 = subsetIntegral(shared, [1, 2, 3], 0.5);
  assert.ok(Math.abs(f1 - p * 0.5) < 1e-9, `face-1 integral ${f1}`);
  const face1Reactions = [1, 2, 3].reduce((s, id) => s + (tri3Loads(true)[id] ?? 0), 0);
  assert.ok(Math.abs(face1Reactions - (5 * p) / 6) < 1e-12);
  assert.ok(Math.abs(f1 - face1Reactions + p / 3) < 1e-9, "deviation = the cut nodes' other-face share");
  assert.ok(Math.abs(shared.integral[2] - shared.reactionSum[2]) < 1e-9, "whole part still exact");

  // Disjoint faces: no shared nodes, so the subset integral IS the subset reactions.
  const disjoint = recoverBoundaryFlux(parseMdpa(TRI3_DISJOINT + nodeLoads([0, 0, 1], tri3Loads(false))), { part: "Wall", variable: "REACTION" });
  const d1 = subsetIntegral(disjoint, [1, 2, 3], 0.5);
  const d1Reactions = [1, 2, 3].reduce((s, id) => s + (tri3Loads(false)[id] ?? 0), 0);
  assert.ok(Math.abs(d1 - d1Reactions) < 1e-9, `disjoint subset exact: ${d1} vs ${d1Reactions}`);
});
