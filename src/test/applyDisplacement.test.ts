import { test } from "node:test";
import assert from "node:assert/strict";

import { parseMdpa } from "../parser/mdpaParser";
import type { MdpaModel } from "../parser/types";
import { applyDisplacementModel } from "../parser/applyDisplacement";
import {
  applyOp,
  opRecordFromMessage,
  parseOpsJson,
  replayOps,
  serializeOps,
  type OpRecord,
} from "../parser/operations";

// Two triangles sharing an edge: node 3 is the interior peak of a tent.
// A +z displacement of node 3 keeps every cell valid; a -2 z displacement
// folds triangle 2 flat (zero, caught) and -3 inverts it (named).
const SRC = `Begin Nodes
1 0.0 0.0 0.0
2 2.0 0.0 0.0
3 1.0 0.0 1.0
4 1.0 2.0 0.0
End Nodes

Begin Elements Element2D3N
1 0 1 2 3
2 0 2 4 3
End Elements
`;

function withVector(model: MdpaModel, values: number[]): MdpaModel {
  return {
    ...model,
    fields: [
      {
        kind: "Nodal",
        variable: "DISPLACEMENT",
        components: 3,
        ids: Int32Array.from(model.nodeIds),
        values: Float64Array.from(values),
      },
    ],
  };
}

function coordsOf(model: MdpaModel, id: number): [number, number, number] {
  const i = [...model.nodeIds].indexOf(id);
  return [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]];
}

test("applyDisplacement moves every node by scale times the field", () => {
  const m = withVector(parseMdpa(SRC), [
    0.5, 0, 0.25,
    -0.5, 0, 0.25,
    0, 0, 0.5,
    0, 1, -0.5,
  ]);
  const r = applyDisplacementModel(m, { variable: "DISPLACEMENT", scale: 2 });
  assert.ok(!("problem" in r));
  assert.deepEqual(coordsOf(r.model, 1), [0 + 1, 0, 0 + 0.5]);
  assert.deepEqual(coordsOf(r.model, 3), [1, 0, 1 + 1]);
  assert.deepEqual(coordsOf(r.model, 4), [1, 4, 0 - 1]);
  // Ids, blocks and fields survive untouched.
  assert.deepEqual([...r.model.nodeIds], [...m.nodeIds]);
  assert.equal(r.model.blocks.length, m.blocks.length);
  assert.equal(r.model.fields.length, 1);
  assert.equal(r.result.moved, 4);
});

test("applying a field then its negative restores the coordinates to round-off", () => {
  const m = withVector(parseMdpa(SRC), [0.5, -0.25, 0.125, 1, 2, -3, 0, 0.5, 0, -1, -1, 0.75]);
  const once = applyDisplacementModel(m, { variable: "DISPLACEMENT", scale: 1 });
  assert.ok(!("problem" in once));
  const negated: MdpaModel = {
    ...once.model,
    fields: once.model.fields.map((f) => ({ ...f, values: Float64Array.from(f.values.map((v) => -v)) })),
  };
  const back = applyDisplacementModel(negated, { variable: "DISPLACEMENT", scale: 1 });
  assert.ok(!("problem" in back));
  for (let i = 0; i < m.nodeCount * 3; i++) {
    assert.ok(Math.abs(back.model.coords[i] - m.coords[i]) < 1e-12, `coord ${i} differs`);
  }
});

test("a scale large enough to invert a cell names it", () => {
  // Node 3 at z=1, triangle 2 spans z=0: scale -3 on a pure -z unit field
  // pushes node 3 to z=-2, folding triangle 1 flat and inverting triangle 2.
  const m = withVector(parseMdpa(SRC), [0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0]);
  const out = applyOp(m, { op: "applyDisplacement", variable: "DISPLACEMENT", scale: 3 });
  assert.ok(!out.noop);
  assert.match(out.message ?? "", /fold|invert/i);
  // The move still applies (reported, never silent); the message names it.
  assert.equal(coordsOf(out.model, 3)[2], 1 - 3);
});

test("a node without a value refuses with the count, never folds to zero", () => {
  const base = parseMdpa(SRC);
  const partial: MdpaModel = {
    ...base,
    fields: [
      {
        kind: "Nodal",
        variable: "DISPLACEMENT",
        components: 3,
        ids: Int32Array.from([1, 2]),
        values: Float64Array.from([0, 0, 1, 0, 0, 1]),
      },
    ],
  };
  const r = applyDisplacementModel(partial, { variable: "DISPLACEMENT" });
  assert.ok("problem" in r);
  assert.match((r as { problem: string }).problem, /2 node\(s\)/);
  const out = applyOp(partial, { op: "applyDisplacement", variable: "DISPLACEMENT" });
  assert.equal(out.noop, true);
  assert.match(out.message ?? "", /2 node\(s\)/);
});

test("an unknown field or a non-vector field is refused by name", () => {
  const m = parseMdpa(SRC);
  assert.match((applyDisplacementModel(m, { variable: "NOPE" }) as { problem: string }).problem, /NOPE/);
  const scalar: MdpaModel = {
    ...m,
    fields: [{ kind: "Nodal", variable: "TEMP", components: 1, ids: Int32Array.from([1]), values: Float64Array.from([300]) }],
  };
  assert.match(
    (applyDisplacementModel(scalar, { variable: "TEMP" }) as { problem: string }).problem,
    /1 component/
  );
});

test("applyDisplacement round-trips through recipes, messages and validation", () => {
  const ops: OpRecord[] = [{ op: "applyDisplacement", variable: "DISPLACEMENT", scale: 2 }];
  const back = parseOpsJson(serializeOps(ops, "test"));
  assert.deepEqual(back.operations, ops);
  assert.deepEqual(opRecordFromMessage({ op: "applyDisplacement", variable: "DISPLACEMENT", scale: 2 }), ops[0]);
  // Scale defaults to 1 when the message omits it.
  assert.deepEqual(opRecordFromMessage({ op: "applyDisplacement", variable: "DISPLACEMENT" }), {
    op: "applyDisplacement",
    variable: "DISPLACEMENT",
  });
  assert.equal(opRecordFromMessage({ op: "applyDisplacement", variable: "DISPLACEMENT", scale: "x" }), undefined);
  assert.equal(opRecordFromMessage({ op: "applyDisplacement", variable: "" }), undefined);
  // A malformed recipe entry is skipped with a warning, never applied.
  const bad = parseOpsJson(JSON.stringify({ version: 1, operations: [{ op: "applyDisplacement", scale: 2 }] }));
  assert.ok(bad.warnings.length > 0 && bad.operations.length === 0);
  assert.deepEqual(back.operations, ops);
});

test("applyDisplacement replays in an op list (undo math holds)", () => {
  const m = withVector(parseMdpa(SRC), [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
  const out = replayOps(m, [{ op: "applyDisplacement", variable: "DISPLACEMENT", scale: 0.5 }]);
  assert.deepEqual(coordsOf(out.model, 2), [2 + 0.5, 0, 0]);
});
