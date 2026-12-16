import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { collectShapeHistory, shapeHistoryFrameLines } from "../parser/shapeHistory";
import { deformOutlineLines } from "../parser/render/deformOutline";
import { prepareNodes } from "../parser/render/displayGeometry";
import { computeIsoSurfaceTs } from "../parser/isoSurface";
import { shapeHistoryToCsv } from "../parser/analysisExport";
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

// --- Isovalue form (roadmap item 83 remainder) -------------------------------

/** The moving square with a nodal scalar P: 0 on the left edge, `right` on the right. */
function squareWithP(t: number, right = 1): MdpaModel {
  const m = movingSquare(t);
  m.fields = [{
    kind: "Nodal",
    variable: "P",
    components: 1,
    ids: Int32Array.from([1, 2, 3, 4]),
    values: Float64Array.from([0, right, right, 0]),
  }];
  return m;
}

const ISO_HALF = { iso: { field: "P", value: 0.5 } } as const;

test("isovalue outline at five frames matches the analytic crossings", async () => {
  const r = await collectShapeHistory(steps([0, 1, 2, 3, 4].map((t) => squareWithP(t))), { ...ISO_HALF });
  assert.equal(r.frames.length, 5);
  assert.equal(r.skipped.length, 0);
  assert.deepEqual(r.iso, { field: "P", value: 0.5 });
  r.frames.forEach((f, t) => {
    assert.ok(f.segments > 0, `frame ${t}`);
    // P is 0 on the left edge and 1 on the right, so P = 0.5 sits at mid-x.
    const midX = (1 + t) / 2;
    for (let i = 0; i < f.lines.length; i += 3) {
      assert.ok(Math.abs(f.lines[i] - midX) < 1e-6, `frame ${t} x=${f.lines[i]} want ${midX}`);
    }
  });
});

test("isovalue segments equal the per-frame contour lines to round-off", () => {
  const m = squareWithP(0.5);
  const r = shapeHistoryFrameLines(m, { ...ISO_HALF });
  const contour = computeIsoSurfaceTs(m, m.fields[0], 0.5);
  assert.equal(contour.is2D, true);
  const segKeys = (lines: Float32Array): string[] => {
    const keys: string[] = [];
    for (let i = 0; i < lines.length; i += 6) {
      const a = [lines[i], lines[i + 1], lines[i + 2]];
      const b = [lines[i + 3], lines[i + 4], lines[i + 5]];
      const ordered = a.join(",") <= b.join(",") ? [a, b] : [b, a];
      keys.push(ordered.map((p) => p.join(",")).join(">"));
    }
    return keys.sort();
  };
  const expected = new Float32Array(contour.lines.length * 3);
  for (let i = 0; i < contour.lines.length; i++) {
    const p = contour.lines[i] * 3;
    expected[i * 3] = contour.points[p];
    expected[i * 3 + 1] = contour.points[p + 1];
    expected[i * 3 + 2] = contour.points[p + 2];
  }
  assert.deepEqual(segKeys(r.lines), segKeys(expected));
});

test("a level a frame never reaches is skipped and named; a missing field likewise", async () => {
  const low = squareWithP(1, 0.4);
  const r = await collectShapeHistory(steps([squareWithP(0), low, squareWithP(2)]), { ...ISO_HALF });
  assert.equal(r.frames.length, 2);
  assert.equal(r.skipped.length, 1);
  assert.equal(r.skipped[0].frameIndex, 1);
  assert.match(r.skipped[0].reason, /"P" never reaches 0\.5 in this frame/);

  const bare = movingSquare(0);
  const missing = await collectShapeHistory(steps([bare]), { ...ISO_HALF });
  assert.equal(missing.frames.length, 0);
  assert.match(missing.skipped[0].reason, /no Nodal field "P" in this frame/);
});

test("a cell field is refused by name; a bad component likewise", async () => {
  const m = squareWithP(0);
  m.fields = [{
    kind: "Elemental",
    variable: "P",
    components: 1,
    ids: Int32Array.from([1, 2]),
    values: Float64Array.from([0, 1]),
  }];
  assert.throws(() => shapeHistoryFrameLines(m, { ...ISO_HALF }), /piecewise constant and has no level set/);
  const r = await collectShapeHistory(steps([squareWithP(0)]), { iso: { field: "P", component: 9, value: 0.5 } });
  assert.equal(r.frames.length, 0);
  assert.match(r.skipped[0].reason, /"P" has no component 9/);
});

test("a vector component contours that component, not the magnitude", () => {
  const m = squareWithP(1);
  m.fields = [{
    kind: "Nodal",
    variable: "V",
    components: 3,
    ids: Int32Array.from([1, 2, 3, 4]),
    // X = 5 everywhere, Y = P's ramp, Z = 0: Y = 0.5 crosses at mid-x, |V| never reaches 0.5.
    values: Float64Array.from([5, 0, 0, 5, 1, 0, 5, 1, 0, 5, 0, 0]),
  }];
  const byY = shapeHistoryFrameLines(m, { iso: { field: "V", component: 1, value: 0.5 } });
  assert.ok(byY.segments > 0);
  for (let i = 0; i < byY.lines.length; i += 3) assert.ok(Math.abs(byY.lines[i] - 1) < 1e-6, `x=${byY.lines[i]}`);
  // The magnitude is >= 5 everywhere, so the same level is never reached.
  assert.throws(() => shapeHistoryFrameLines(m, { iso: { field: "V", value: 0.5 } }), /never reaches/);
});

test("isovalue spec validation: both/neither forms and a non-finite level refuse by name", async () => {
  await assert.rejects(collectShapeHistory(steps([squareWithP(0)]), {}), /needs a SubModelPart path or an isovalue/);
  await assert.rejects(
    collectShapeHistory(steps([squareWithP(0)]), { part: "Parts", iso: { field: "P", value: 0.5 } }),
    /not both/
  );
  await assert.rejects(
    collectShapeHistory(steps([squareWithP(0)]), { iso: { field: "P", value: NaN } }),
    /finite number/
  );
});

test("isovalue cancel keeps the frames already read, and the segment budget truncates", async () => {
  const ac = new AbortController();
  const st: SeriesStep[] = [0, 1, 2].map((i) => ({
    label: String(i),
    frameIndex: i,
    load: async () => {
      if (i === 1) ac.abort();
      return squareWithP(i);
    },
  }));
  const r = await collectShapeHistory(st, { ...ISO_HALF }, { signal: ac.signal });
  assert.equal(r.cancelled, true);
  assert.ok(r.frames.length >= 1);

  const capped = shapeHistoryFrameLines(squareWithP(1), { ...ISO_HALF, maxSegments: 1 });
  assert.ok(capped.segments <= 1);
  assert.equal(capped.truncated, true);
});

/** One tetrahedron; P = y + z on its nodes, so P = 0.5 is a planar quad of 2 triangles. */
function tetWithP(): MdpaModel {
  const m = parseMdpa(`Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
End Elements
`) as unknown as MdpaModel;
  m.fields = [{
    kind: "Nodal",
    variable: "P",
    components: 1,
    ids: Int32Array.from([1, 2, 3, 4]),
    values: Float64Array.from([0, 0, 1, 1]),
  }];
  return m;
}

test("3D isovalue: the planar quad's boundary edges only (shared diagonal excluded)", () => {
  const r = shapeHistoryFrameLines(tetWithP(), { ...ISO_HALF });
  assert.equal(r.segments, 4);
  for (let i = 0; i < r.lines.length; i += 3) {
    const y = r.lines[i + 1];
    const z = r.lines[i + 2];
    assert.ok(Math.abs(y + z - 0.5) < 1e-6, `y+z=${y + z}`);
  }
});

test("3D isovalue on warped coordinates contours the deformed shape", () => {
  const m = tetWithP();
  m.fields.push({
    kind: "Nodal",
    variable: "MESH_DISPLACEMENT",
    components: 3,
    ids: Int32Array.from([1, 2, 3, 4]),
    values: Float64Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
  });
  const r = shapeHistoryFrameLines(m, { ...ISO_HALF, variable: "MESH_DISPLACEMENT" });
  assert.equal(r.segments, 4);
  for (let i = 0; i < r.lines.length; i += 3) {
    assert.ok(Math.abs(r.lines[i + 1] + r.lines[i + 2] - 1.5) < 1e-6, `y+z=${r.lines[i + 1] + r.lines[i + 2]}`);
  }
});

test("isovalue CSV carries the form on its header row", async () => {
  const r = await collectShapeHistory(steps([squareWithP(0), squareWithP(1, 0.4)]), { ...ISO_HALF });
  const csv = shapeHistoryToCsv(r);
  const lines = csv.trim().split("\n");
  assert.equal(lines[0], 'mode,isovalue,field,P,component,mag,iso,0.5,variable,,scale,1');
  assert.match(lines[2], /^0,0,0,\d+,drawn,$/);
  assert.match(lines[3], /^1,1,,,skipped,"""P"" never reaches/);
});
