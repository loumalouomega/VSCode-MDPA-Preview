import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { structural } from "../problemtype/builtins/structural";
import { convectionDiffusion } from "../problemtype/builtins/convectionDiffusion";
import { defaultCaseState } from "../problemtype/api";
import { conditionGlyphs, previewConditionField } from "../parser/conditionGlyphs";
import type { CaseState } from "../problemtype/types";

const SQUARE = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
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
`;
const model = parseMdpa(SQUARE) as unknown as import("../parser/types").MdpaModel;

function state(decl: typeof structural.decl, extra: Partial<CaseState> = {}): CaseState {
  return { ...defaultCaseState(decl), ...extra };
}

test("fixed constraints draw support markers; unfixed draw none", () => {
  const s = state(structural.decl, {
    assignments: [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "displacement", smpPath: "Parts", values: { value: [0, 0, 0], constrained: true } },
    ],
  });
  const g = conditionGlyphs(model, structural.decl, s);
  assert.equal(g.supports.length, 4 * 3);
  const unfixed = state(structural.decl, {
    assignments: [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "initialVelocity", smpPath: "Parts", values: { value: [1, 0, 0], constrained: false } },
    ],
  });
  assert.equal(conditionGlyphs(model, structural.decl, unfixed).supports.length, 0);
});

test("vector loads draw arrows scaled by modulus; zero direction is named", () => {
  const s = state(structural.decl, {
    assignments: [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "pointLoad", smpPath: "Parts", values: { modulus: 100, direction: [0, 0, -1] } },
    ],
  });
  const g = conditionGlyphs(model, structural.decl, s);
  assert.equal(g.arrowMagnitudes.length, 4);
  assert.ok(Math.abs(g.arrowMagnitudes[0] - 100) < 1e-9);
  assert.ok(Math.abs(g.arrowVectors[2] + 100) < 1e-9);

  const s2 = state(structural.decl, {
    assignments: [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "pointLoad", smpPath: "Parts", values: { modulus: 100, direction: [0, 0, 0] } },
    ],
  });
  const g2 = conditionGlyphs(model, structural.decl, s2);
  assert.equal(g2.arrowMagnitudes.length, 0);
  assert.ok(g2.notes.some((n) => n.includes("direction is zero")));
});

test("surface pressure arrows follow face normals and scale with the value", () => {
  const s = state(structural.decl, {
    assignments: [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "surfacePressure", smpPath: "Parts", values: { value: 1000 } },
    ],
  });
  const g = conditionGlyphs(model, structural.decl, s);
  assert.equal(g.arrowMagnitudes.length, 2);
  assert.ok(Math.abs(g.arrowMagnitudes[0] - 1000) < 1e-9);
});

test("an empty part is named and draws nothing", () => {
  const s = state(structural.decl, {
    assignments: [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "displacement", smpPath: "Nowhere", values: { value: [0, 0, 0], constrained: true } },
    ],
  });
  const g = conditionGlyphs(model, structural.decl, s);
  assert.equal(g.supports.length, 0);
  assert.ok(g.notes.some((n) => n.includes("Nowhere") && n.includes("no nodes")));
});

test("preview of a hydrostatic expression reproduces the linear gradient", () => {
  const s = state(convectionDiffusion.decl, {
    assignments: [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "temperature", smpPath: "Parts", values: { value: "300 + 10*y" } },
    ],
  });
  const r = previewConditionField(model, convectionDiffusion.decl, s, s.assignments[1], 0);
  assert.ok("field" in r);
  const f = r.field;
  assert.equal(f.kind, "Nodal");
  const byId = new Map<number, number>();
  for (let i = 0; i < f.ids.length; i++) byId.set(f.ids[i], f.values[i]);
  assert.ok(Math.abs(byId.get(1)! - 300) < 1e-9); // y=0
  assert.ok(Math.abs(byId.get(3)! - 310) < 1e-9); // y=1
});

test("preview of a constant and of a time table", () => {
  const s = state(convectionDiffusion.decl, {
    assignments: [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "temperature", smpPath: "Parts", values: { value: 350 } },
    ],
  });
  const c = previewConditionField(model, convectionDiffusion.decl, s, s.assignments[1], 0);
  assert.ok("field" in c && [...c.field.values].every((v) => v === 350));

  const s2 = state(convectionDiffusion.decl, {
    assignments: [
      { conditionId: "parts", smpPath: "Parts", values: {} },
      { conditionId: "temperature", smpPath: "Parts", values: { value: { table: "0,300; 10,400" } } },
    ],
  });
  const tb = previewConditionField(model, convectionDiffusion.decl, s2, s2.assignments[1], 5);
  assert.ok("field" in tb && [...tb.field.values].every((v) => Math.abs(v - 350) < 1e-9));
});

test("preview names an unknown part instead of inventing values", () => {
  const s = state(convectionDiffusion.decl, {
    assignments: [{ conditionId: "temperature", smpPath: "Nowhere", values: { value: 300 } }],
  });
  const r = previewConditionField(model, convectionDiffusion.decl, s, s.assignments[0], 0);
  assert.ok("problem" in r && r.problem.includes("Nowhere"));
});

test("a remote force draws its point, spokes to the face and the force there", () => {
  const s = state(structural.decl, {
    assignments: [{ conditionId: "remoteLoad", smpPath: "Parts", values: { point: [0, 0, 2], force: [0, 0, -5], moment: [0, 0, 1] } }],
  });
  const g = conditionGlyphs(model, structural.decl, s);
  assert.deepEqual([...g.remotePoints], [0, 0, 2]);
  assert.equal(g.links.length, 2 * 6, "one segment to each face");
  assert.deepEqual([...g.links.slice(0, 3)], [0, 0, 2]);
  assert.deepEqual([...g.arrowPoints], [0, 0, 2]);
  assert.equal(g.arrowMagnitudes[0], 5);
});

test("a remote force on a part without faces says so and draws nothing", () => {
  const s = state(structural.decl, {
    assignments: [{ conditionId: "remoteLoad", smpPath: "Nowhere", values: { point: [0, 0, 2], force: [0, 0, -5], moment: [0, 0, 0] } }],
  });
  const g = conditionGlyphs(model, structural.decl, s);
  assert.equal(g.remotePoints.length, 0);
  assert.equal(g.links.length, 0);
  assert.match(g.notes[0], /no faces/);
});

test("roller glyphs mark the blocked axis without contributing load arrows", () => {
  const s = state(structural.decl, { assignments: [
    { conditionId: "rollerXY", smpPath: "Parts", values: { angle: 30 } },
  ] });
  const g = conditionGlyphs(model, structural.decl, s);
  assert.equal(g.supports.length, 12);
  assert.equal(g.links.length, 24);
  assert.equal(g.arrowPoints.length, 0);
  assert.ok(Math.abs((g.links[3] - g.links[0]) / (g.links[4] - g.links[1]) + Math.tan(Math.PI / 6)) < 1e-6);
  s.assignments[0].values = { mode: "radial" };
  const invalid = conditionGlyphs(model, structural.decl, s);
  assert.equal(invalid.links.length, 0);
  assert.match(invalid.notes.join(" "), /cylinder axis/);
});
