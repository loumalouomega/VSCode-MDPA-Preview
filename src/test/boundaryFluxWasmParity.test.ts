import { test } from "node:test";
import assert from "node:assert/strict";
import { recoverBoundaryFlux, recoverBoundaryFluxField } from "../parser/boundaryFluxHost";
import {
  recoverBoundaryFluxTs,
  type RecoverFluxResult,
} from "../parser/boundaryFlux";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import type { MdpaModel } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmBoundaryFlux;
const opts = { skip: available ? false : "mdpa-core WASM with WasmBoundaryFlux not built" };

function near(a: number, b: number, label: string, tol = 1e-8): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function compareFlux(got: RecoverFluxResult, want: RecoverFluxResult, label: string): void {
  assert.equal(got.output, want.output, `${label} output`);
  assert.equal(got.faces, want.faces, `${label} faces`);
  assert.equal(got.nodes, want.nodes, `${label} nodes`);
  near(got.area, want.area, `${label} area`, 1e-10);
  assert.equal(got.reactionSum.length, want.reactionSum.length, `${label} reactionSum length`);
  for (let k = 0; k < want.reactionSum.length; k++) {
    near(got.reactionSum[k], want.reactionSum[k], `${label} reactionSum[${k}]`);
    near(got.integral[k], want.integral[k], `${label} integral[${k}]`);
  }
  near(got.integralError, want.integralError, `${label} integralError`);
  assert.equal(got.iterations, want.iterations, `${label} iterations`);
  near(got.residual, want.residual, `${label} residual`);
  assert.equal(got.range.length, want.range.length, `${label} range length`);
  for (let k = 0; k < want.range.length; k++) {
    near(got.range[k].min, want.range[k].min, `${label} range[${k}].min`);
    near(got.range[k].max, want.range[k].max, `${label} range[${k}].max`);
  }
  assert.equal(got.nodesWithoutLoad, want.nodesWithoutLoad, `${label} nodesWithoutLoad`);
  assert.equal(got.message, want.message, `${label} message`);
  assert.equal(got.model.fields.length, want.model.fields.length, `${label} field count`);
  for (let i = 0; i < want.model.fields.length; i++) {
    const g = got.model.fields[i];
    const w = want.model.fields[i];
    assert.equal(g.kind, w.kind, `${label} field ${i} kind`);
    assert.equal(g.variable, w.variable, `${label} field ${i} variable`);
    assert.equal(g.components, w.components, `${label} field ${i} components`);
    assert.deepEqual(g.ids, w.ids, `${label} field ${i} ids`);
    assert.equal(g.values.length, w.values.length, `${label} field ${i} values length`);
    for (let j = 0; j < w.values.length; j++) {
      near(g.values[j], w.values[j], `${label} field ${w.variable}[${j}]`);
    }
  }
}

function check(model: MdpaModel, params: { part: string; variable: string; output?: string }, label: string): void {
  const before = JSON.stringify(model);
  const got = recoverBoundaryFlux(model, params);
  const want = recoverBoundaryFluxTs(model, params);
  compareFlux(got, want, label);
  assert.equal(JSON.stringify(model), before, `${label}: input mutated`);
}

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
const quadCase = (name: string, conn: string, loads: number[]): MdpaModel =>
  parseMdpaTs(
    QUAD_NODES +
      `Begin Conditions ${name}\n1 0 ${conn}\nEnd Conditions\nBegin SubModelPart Wall\n  Begin SubModelPartConditions\n  1\n  End SubModelPartConditions\nEnd SubModelPart\n` +
      nodeLoads([0, 0, 5], Object.fromEntries(loads.map((w, i) => [i + 1, w])))
  );

test("boundary flux WASM matches TS for triangle6, scalar and custom output fields", opts, () => {
  const A = 0.5, third = A / 3;
  const loads: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: third, 6: third, 7: 2 * third, 8: third, 9: third };
  const m = parseMdpaTs(SRC + nodeLoads([0, 0, 5], loads));
  check(m, { part: "Wall", variable: "REACTION" }, "tri6 uniform");
  const scalar = "Begin NodalData REACTION_FLUX\n" + Object.entries(loads).map(([id, w]) => `${id} ${w}`).join("\n") + "\nEnd NodalData\n";
  check(parseMdpaTs(SRC + scalar), { part: "Wall", variable: "REACTION_FLUX", output: "Q_SURF" }, "tri6 scalar custom");
  // Existing output field is replaced; input model is not mutated.
  const existing = parseMdpaTs(SRC + scalar);
  existing.fields.push({ kind: "Nodal", variable: "Q_SURF", components: 1, ids: Int32Array.of(1), values: Float64Array.of(99) });
  check(existing, { part: "Wall", variable: "REACTION_FLUX", output: "Q_SURF" }, "replace output");
});

test("boundary flux WASM matches TS for tri3/tri6/quad4/quad8/quad9 and missing load rows", opts, () => {
  const tri3 = parseMdpaTs(`Begin Nodes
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
Begin NodalData REACTION
1 (1, 2, 3)
2 (-1, 0.5, 2)
4 (0.25, 1, -3)
End NodalData
`);
  check(tri3, { part: "Wall", variable: "REACTION" }, "tri3 missing load rows");
  const q4 = quadCase("SurfaceCondition3D4N", "1 2 3 4", [1, -2, 3, 0.5]);
  check(q4, { part: "Wall", variable: "REACTION" }, "quad4");
  const cases: [string, string, number[]][] = [
    ["SurfaceCondition3D8N", "1 2 3 4 5 6 7 8", [-1 / 12, -1 / 12, -1 / 12, -1 / 12, 1 / 3, 1 / 3, 1 / 3, 1 / 3]],
    ["SurfaceCondition3D9N", "1 2 3 4 5 6 7 8 9", [1 / 36, 1 / 36, 1 / 36, 1 / 36, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 4 / 9]],
  ];
  for (const [name, conn, loads] of cases) check(quadCase(name, conn, loads), { part: "Wall", variable: "REACTION" }, name);
});

test("boundary flux WASM matches TS errors and recoverBoundaryFluxField behavior", opts, () => {
  const m = parseMdpaTs(SRC + nodeLoads([0, 0, 1], { 1: 1 }));
  const checkThrow = (model: MdpaModel, params: { part: string; variable: string; output?: string; refuseExisting?: boolean }, re: RegExp) => {
    assert.throws(() => recoverBoundaryFlux(model, params), re);
    assert.throws(() => recoverBoundaryFluxTs(model, params), re);
  };
  checkThrow(m, { part: "Nope", variable: "REACTION" }, /No SubModelPart "Nope"/);
  checkThrow(m, { part: "Wall", variable: "FORCE" }, /No Nodal field "FORCE"/);
  checkThrow(m, { part: "Wall", variable: "REACTION", output: "REACTION", refuseExisting: true }, /already exists/);
  const unsupported = parseMdpaTs(`Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
End Nodes
Begin Conditions SurfaceCondition3D3N
1 0 1 2 3
End Conditions
Begin Conditions LineCondition3D2N
2 0 1 2
End Conditions
Begin SubModelPart Wall
  Begin SubModelPartConditions
  1
  2
  End SubModelPartConditions
End SubModelPart
Begin NodalData REACTION
1 1
2 2
3 3
End NodalData
`);
  checkThrow(unsupported, { part: "Wall", variable: "REACTION" }, /Boundary flux recovery handles.*LineCondition3D2N/);
  const empty = parseMdpaTs(`Begin Nodes
1 0 0 0
End Nodes
Begin SubModelPart Wall
End SubModelPart
Begin NodalData REACTION
1 1
End NodalData
`);
  checkThrow(empty, { part: "Wall", variable: "REACTION" }, /has no surface Conditions/);
  // Viewer helper returns the recovered field only and refuses to shadow a real Nodal field.
  const ref = recoverBoundaryFluxField(m, { part: "Wall", variable: "REACTION" });
  assert.equal("model" in ref, false);
  assert.equal(ref.field.variable, "REACTION_RECOVERED");
  assert.throws(() => recoverBoundaryFluxField(m, { part: "Wall", variable: "REACTION", output: "REACTION" }), /already exists/);
});
