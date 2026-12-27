import assert from "node:assert/strict";
import test from "node:test";
import { parseMdpa } from "../parser/mdpaParser";
import { caseSupports, freeMotions } from "../parser/freeMotions";
import { BUILTIN_PROBLEMTYPES } from "../problemtype/builtins";
import type { CaseState } from "../problemtype/types";

// A unit cube block with the bottom face, one bottom edge and every node as parts.
const corners = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const part = (name: string, ids: number[]) => `Begin SubModelPart ${name}\nBegin SubModelPartNodes\n${ids.join("\n")}\nEnd SubModelPartNodes\nEnd SubModelPart`;
const cube = parseMdpa(`Begin Nodes
${corners.map((c, i) => `${i + 1} ${c.join(" ")}`).join("\n")}
End Nodes
Begin Elements Element3D8N
1 0 1 2 3 4 5 6 7 8
End Elements
${part("Bottom", [1, 2, 3, 4])}
${part("Edge", [1, 2])}
${part("All", [1, 2, 3, 4, 5, 6, 7, 8])}
`);

const motions = (...supports: Parameters<typeof freeMotions>[1]) =>
  freeMotions(cube, supports).bodies[0].motions.map((m) => m.description);

test("a block held only vertically slides twice and turns once", () => {
  const free = motions({ part: "Bottom", directions: ["z"] });
  assert.equal(free.length, 3);
  assert.equal(free[0], "slides along x");
  assert.equal(free[1], "slides along y");
  assert.match(free[2], /^turns about z/);
});

test("a block held along one edge swings about that edge only", () => {
  const result = freeMotions(cube, [{ part: "Edge" }]);
  const [swing, ...rest] = result.bodies[0].motions;
  assert.equal(rest.length, 0);
  assert.equal(swing.kind, "turn");
  assert.ok(Math.abs(Math.abs(swing.direction[0]) - 1) < 1e-9);
  assert.ok(Math.abs(swing.point![1]) < 1e-9 && Math.abs(swing.point![2]) < 1e-9);
  // The held edge does not move in the animation field.
  assert.ok(result.fields[0].values.slice(0, 6).every((v) => Math.abs(v) < 1e-12));
});

test("a held block moves nowhere, a free one six ways, and a missing part is reported", () => {
  assert.deepEqual(motions({ part: "All" }), []);
  const free = freeMotions(cube, [{ part: "Nope" }]);
  assert.equal(free.bodies[0].motions.length, 6);
  assert.deepEqual(free.unread, ["Nope"]);
});

test("caseSupports reads the displacement constraints, leaving null components free", () => {
  const decl = BUILTIN_PROBLEMTYPES.find((p) => p.decl.id === "structural")!.decl;
  const state = {
    problemtypeId: "structural",
    assignments: [
      { smpPath: "Base", conditionId: "displacement", values: { value: [null, null, 0] } },
      { smpPath: "Fixed", conditionId: "displacement", values: {} },
      { smpPath: "Off", conditionId: "displacement", values: { constrained: false } },
      { smpPath: "Disabled", conditionId: "displacement", values: {}, enabled: false },
    ],
  } as unknown as CaseState;
  assert.deepEqual(caseSupports(decl, state), [
    { part: "Base", directions: ["z"] },
    { part: "Fixed", directions: ["x", "y", "z"] },
  ]);
});
