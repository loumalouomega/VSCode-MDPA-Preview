import { test } from "node:test";
import assert from "node:assert/strict";
import { sectionProperties } from "../problemtype/beamSection";

const near = (a: number, b: number, rel = 1e-9) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${a} != ${b}`);

test("section properties match the textbook values", () => {
  const rect = sectionProperties({ sectionShape: "rectangle", sectionWidth: 0.1, sectionHeight: 0.2 })!;
  near(rect.CROSS_AREA, 0.02);
  near(rect.I33, (0.1 * 0.2 ** 3) / 12);
  near(rect.I22, (0.2 * 0.1 ** 3) / 12);
  // Timoshenko's table: k = 0.229 for a 2:1 rectangle, 0.1406 for a square.
  near(rect.TORSIONAL_INERTIA, 0.229 * 0.2 * 0.1 ** 3, 0.01);
  near(sectionProperties({ sectionShape: "rectangle", sectionWidth: 1, sectionHeight: 1 })!.TORSIONAL_INERTIA, 0.1406, 0.01);
  const circle = sectionProperties({ sectionShape: "circle", sectionDiameter: 0.1 })!;
  near(circle.TORSIONAL_INERTIA, (Math.PI * 0.1 ** 4) / 32);
  const pipe = sectionProperties({ sectionShape: "pipe", sectionDiameter: 0.1, sectionWall: 0.01 })!;
  near(pipe.I22, (Math.PI * (0.1 ** 4 - 0.08 ** 4)) / 64);
  const ellipse = sectionProperties({ sectionShape: "ellipse", sectionWidth: 0.1, sectionHeight: 0.1 })!;
  near(ellipse.TORSIONAL_INERTIA, circle.TORSIONAL_INERTIA);
  near(sectionProperties({ sectionShape: "box", sectionWidth: 0.1, sectionHeight: 0.1, sectionWall: 0.001 })!.TORSIONAL_INERTIA, 0.099 ** 3 * 0.001);
  assert.equal(sectionProperties({ CROSS_AREA: 1 }), undefined);
});

test("a wall thicker than the section allows is refused", () => {
  assert.throws(() => sectionProperties({ sectionShape: "pipe", sectionDiameter: 0.1, sectionWall: 0.05 }), /does not fit/);
  assert.throws(() => sectionProperties({ sectionShape: "rectangle", sectionWidth: 0, sectionHeight: 1 }), /positive number/);
});

test("sectionProfilePolygon returns true outer and inner contours for beam shapes (item 129)", async () => {
  const { sectionProfilePolygon } = await import("../problemtype/beamSection");
  assert.equal(sectionProfilePolygon({ sectionShape: "custom" }), undefined);
  const rect = sectionProfilePolygon({ sectionShape: "rectangle", sectionWidth: 0.2, sectionHeight: 0.4 })!;
  assert.equal(rect.outer.length, 4);
  assert.equal(rect.inner, undefined);
  const pipe = sectionProfilePolygon({ sectionShape: "pipe", sectionDiameter: 0.1, sectionWall: 0.01 }, 16)!;
  assert.equal(pipe.outer.length, 16);
  assert.equal(pipe.inner?.length, 16);
  const box = sectionProfilePolygon({ sectionShape: "box", sectionWidth: 0.2, sectionHeight: 0.1, sectionWall: 0.01 })!;
  assert.equal(box.outer.length, 4);
  assert.equal(box.inner?.length, 4);
});

test("CAD-Preview handoff sections populate structural beam fields without typing (item 129)", async () => {
  const { parseHandoff, handoffSectionToFields } = await import("../problemtype/handoff");
  const { suggestHandoffAssignments, applyHandoffSuggestions } = await import("../problemtype/handoffSuggestions");
  const { structural } = await import("../problemtype/builtins/structural");
  const { defaultCaseState } = await import("../problemtype/api");
  const { parseMdpa } = await import("../parser/mdpaParser");

  const manifest = parseHandoff(JSON.stringify({
    version: 1,
    kind: "cad-preview-handoff",
    source: { path: "frame.step", format: "step", sha256: "abc" },
    replay: { fingerprint: "fp" },
    unit: { unit: "m", scaleFactor: 1 },
    mesh: { nodeCount: 2, elementCount: 1 },
    outputs: [],
    parts: [{ name: "BeamCol", status: "resolved", groups: [] }],
    sections: [
      { part: "BeamCol", shape: "box", width: 0.2, height: 0.3, wall: 0.01 },
    ],
    coverage: { emptyParts: [], unresolvedParts: [], unassignedSurfaceCount: 0, unassignedSurfaceTags: [], overlaps: [] },
    notes: [],
  }))!;
  assert.equal(manifest.sections?.length, 1);
  assert.deepEqual(handoffSectionToFields(manifest.sections![0]), {
    sectionShape: "box",
    sectionWidth: 0.2,
    sectionHeight: 0.3,
    sectionWall: 0.01,
  });

  const model = parseMdpa(`Begin Nodes
1 0 0 0
2 1 0 0
End Nodes
Begin Elements Element3D2N
1 0 1 2
End Elements
Begin SubModelPart BeamCol
Begin SubModelPartNodes
1
2
End SubModelPartNodes
Begin SubModelPartElements
1
End SubModelPartElements
End SubModelPart
`);
  const state = defaultCaseState(structural.decl);
  const report = suggestHandoffAssignments(manifest, structural.decl, model, state);
  const secSuggestion = report.suggestions.find((s) => s.kind === "material" && s.part === "BeamCol");
  assert.ok(secSuggestion && secSuggestion.kind === "material");
  assert.equal(secSuggestion.values.sectionShape, "box");
  assert.equal(secSuggestion.values.sectionWidth, 0.2);
  assert.equal(secSuggestion.values.sectionHeight, 0.3);
  assert.equal(secSuggestion.values.sectionWall, 0.01);

  const applied = applyHandoffSuggestions(state, structural.decl, report);
  assert.equal(applied.state.materials.length, 1);
  assert.equal(applied.state.materials[0].values.sectionShape, "box");
});
