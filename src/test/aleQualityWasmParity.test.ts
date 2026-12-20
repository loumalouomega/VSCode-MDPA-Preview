import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aleQualitySeries,
  aleQualitySeriesTs,
  type AleSeries,
} from "../parser/aleQualityHost";
import { parseMdpa } from "../parser/mdpaParser";
import type { SeriesStep } from "../parser/fieldSeries";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmAleQuality;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmAleQuality not built",
};

function near(a: number | undefined, b: number | undefined, where: string, tol = 1e-12): void {
  if (a === undefined || b === undefined) {
    assert.equal(a, b, where);
    return;
  }
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function compareSeries(got: AleSeries, want: AleSeries, label: string): void {
  assert.equal(got.variable, want.variable, `${label}: variable`);
  assert.equal(got.cancelled, want.cancelled, `${label}: cancelled`);
  assert.equal(got.worstFrame, want.worstFrame, `${label}: worstFrame`);
  assert.equal(got.referenceLabel, want.referenceLabel, `${label}: referenceLabel`);
  assert.equal(got.frames.length, want.frames.length, `${label}: frames length`);
  for (let i = 0; i < want.frames.length; i++) {
    const g = got.frames[i];
    const w = want.frames[i];
    assert.deepStrictEqual(Object.keys(g).sort(), Object.keys(w).sort(), `${label}: frame[${i}] keys`);
    assert.equal(g.label, w.label, `${label}: frame[${i}].label`);
    assert.equal(g.frameIndex, w.frameIndex, `${label}: frame[${i}].frameIndex`);
    assert.equal(g.error, w.error, `${label}: frame[${i}].error`);
    assert.equal(g.elements, w.elements, `${label}: frame[${i}].elements`);
    assert.equal(g.inverted, w.inverted, `${label}: frame[${i}].inverted`);
    assert.deepStrictEqual(g.invertedIds, w.invertedIds, `${label}: frame[${i}].invertedIds`);
    assert.equal(g.worstElementId, w.worstElementId, `${label}: frame[${i}].worstElementId`);
    near(g.minMeasureRatio, w.minMeasureRatio, `${label}: frame[${i}].minMeasureRatio`);
    near(g.minShapeRatio, w.minShapeRatio, `${label}: frame[${i}].minShapeRatio`);
  }
}

async function check(
  steps: SeriesStep[],
  label: string,
  options: {
    variable?: string;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number, label: string) => void;
  } = {}
): Promise<AleSeries> {
  const got = await aleQualitySeries(steps, options);
  const want = await aleQualitySeriesTs(steps, options);
  compareSeries(got, want, label);
  return got;
}

const TRIS = `Begin Nodes
1 0 0 0
2 1 0 0
3 0.5 1 0
4 0.5 -1 0
End Nodes
Begin Elements Element2D3N
10 1 1 2 3
11 1 2 1 4
End Elements
`;

const TET = `Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
End Nodes
Begin Elements Element3D4N
7 1 1 2 3 4
End Elements
`;

function withField(
  src: string,
  variable: string,
  d: Record<number, number[]>,
  components = 3
): MdpaModel {
  const m = parseMdpa(src);
  const ids = Array.from(m.nodeIds);
  return {
    ...m,
    fields: [{
      kind: "Nodal",
      variable,
      components,
      ids: Int32Array.from(ids),
      values: Float64Array.from(ids.flatMap((id) => d[id] ?? Array(components).fill(0))),
    }],
  };
}

function seriesFrom(
  src: string,
  frames: Record<number, number[]>[],
  variable = "MESH_DISPLACEMENT"
): SeriesStep[] {
  return frames.map((d, i) => ({
    label: `t${i}`,
    frameIndex: i,
    load: async () => withField(src, variable, d),
  }));
}

function customModel(
  blocks: EntityBlock[],
  nodeIds: number[],
  coords: number[],
  field: FieldData | null
): MdpaModel {
  return {
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(coords),
    blocks,
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    fields: field ? [field] : [],
  };
}

function elemBlock(
  entityIds: number[],
  connectivity: number[],
  vtkCellType: number | undefined,
  stride: number,
  count = entityIds.length
): EntityBlock {
  return {
    kind: "Elements",
    name: "Cells",
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count,
    stride,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
  };
}

function unitBoxModel(
  block: EntityBlock,
  override?: { nodeIds?: number[]; fieldComponents?: number; values?: number[] }
): MdpaModel {
  const nodeIds = override?.nodeIds ?? [1, 2, 3, 4, 5, 6, 7, 8];
  const coords = [
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
  ];
  const components = override?.fieldComponents ?? 3;
  const values = override?.values ?? Array.from({ length: nodeIds.length * components }, () => 0);
  const field: FieldData = {
    kind: "Nodal",
    variable: "MESH_DISPLACEMENT",
    components,
    ids: Int32Array.from(Array.from({ length: nodeIds.length }, (_, i) => i + 1)),
    values: Float64Array.from(values),
  };
  return customModel([block], nodeIds, coords, field);
}

test("ALE quality WASM matches TS for folded triangles, translated/flipped tets, missing fields, topology changes and custom variables", opts, async () => {
  const tris = seriesFrom(TRIS, [
    {},
    { 3: [0, -0.2, 0] },
    { 3: [0, -1.5, 0] },
    { 3: [0, -1.2, 0] },
  ]);
  const folded = await check(tris, "folded triangles");
  assert.deepStrictEqual(folded.frames.map((f) => f.inverted), [0, 0, 1, 1]);
  assert.deepStrictEqual(folded.frames[2].invertedIds, [10]);
  assert.equal(folded.frames[2].worstElementId, 10);
  assert.equal(folded.worstFrame, 2);
  assert.equal(folded.referenceLabel, "t0");

  const tet = seriesFrom(TET, [
    {},
    { 1: [5, 5, 5], 2: [5, 5, 5], 3: [5, 5, 5], 4: [5, 5, 5] },
  ]);
  const moved = await check(tet, "translated tet");
  assert.ok(Math.abs(moved.frames[1].minShapeRatio! - 1) < 1e-9);
  assert.equal(moved.frames[1].inverted, 0);

  const flipped = await check(
    seriesFrom(TET, [{}, { 4: [0, 0, -2] }]),
    "flipped tet"
  );
  assert.equal(flipped.frames[1].inverted, 1);
  assert.deepStrictEqual(flipped.frames[1].invertedIds, [7]);

  // Missing field, too few components, load errors and changed topology.
  const badField = seriesFrom(TRIS, [{}, {}]);
  badField.push({ label: "missing", frameIndex: 2, load: async () => parseMdpa(TRIS) });
  badField.push({
    label: "scalar-field",
    frameIndex: 3,
    load: async () => withField(TRIS, "MESH_DISPLACEMENT", {}, 1),
  });
  badField.push({
    label: "load-error",
    frameIndex: 4,
    load: async () => { throw new Error("boom " + 4); },
  });
  badField.push({ label: "other-shape", frameIndex: 5, load: async () => withField(TET, "MESH_DISPLACEMENT", {}) });
  const bad = await check(badField, "missing/topology/load errors");
  assert.match(bad.frames[2].error!, /MESH_DISPLACEMENT/);
  assert.match(bad.frames[3].error!, /No nodal vector field/);
  assert.match(bad.frames[4].error!, /boom 4/);
  assert.match(bad.frames[5].error!, /topology changed/);

  // Custom variable name, and components=2 uses zero z displacement.
  const custom = seriesFrom(TRIS, [{}, { 3: [0, -2] }], "DISP");
  const customOut = await check(custom, "custom variable", { variable: "DISP" });
  assert.equal(customOut.variable, "DISP");
  assert.equal(customOut.frames.length, 2);

  // First frames fail before a usable reference appears; referenceLabel is the
  // first successful frame and progress reports the frame count.
  const late = [
    { label: "e0", frameIndex: 0, load: async () => parseMdpa(TRIS) },
    ...seriesFrom(TRIS, [{}, { 3: [0, -0.2, 0] }]).map((s, i) => ({
      ...s,
      label: `ok${i}`,
      frameIndex: i + 1,
    })),
  ];
  const progress: Array<[number, number, string]> = [];
  const progressWant: Array<[number, number, string]> = [];
  const gotProgress = await aleQualitySeries(late, {
    onProgress: (done, total, label) => progress.push([done, total, label]),
  });
  const wantProgress = await aleQualitySeriesTs(late, {
    onProgress: (done, total, label) => progressWant.push([done, total, label]),
  });
  compareSeries(gotProgress, wantProgress, "late reference");
  assert.equal(gotProgress.referenceLabel, "ok0");
  assert.equal(progress.length, 4);
  assert.deepStrictEqual(progress, progressWant);
});

test("ALE quality WASM matches TS across every linear/quadratic decomposition, mixed volume/surface scopes and malformed connectivity", opts, async () => {
  const types = [5, 22, 9, 23, 28, 10, 24, 12, 25, 29, 13, 26, 14, 27];
  for (const vtkType of types) {
    const corners = [5, 22].includes(vtkType) ? 3 : [9, 23, 28].includes(vtkType) ? 4 : [10, 24].includes(vtkType) ? 4 : [14, 27].includes(vtkType) ? 5 : [13, 26].includes(vtkType) ? 6 : 8;
    // Two cells, with a non-zero displacement on some nodes.
    const ids = [11, 12];
    const conn: number[] = [];
    for (let c = 0; c < 2; c++) {
      for (let k = 0; k < corners; k++) conn.push(((c + k) % 8) + 1);
    }
    const block = elemBlock(ids, conn, vtkType, corners);
    const values = Array.from({ length: 8 * 3 }, (_, i) => (i % 5 === 0 ? 0.1 : 0));
    const m0 = unitBoxModel(block, { values });
    const m1 = unitBoxModel(block, { values: values.map((v, i) => v + (i % 7) * 0.001) });
    await check(
      [
        { label: "t0", frameIndex: 0, load: async () => m0 },
        { label: "t1", frameIndex: 1, load: async () => m1 },
      ],
      `type ${vtkType}`
    );
  }

  // A volume block makes the frame volume-only (surface blocks are skipped).
  const tetBlock = elemBlock([1], [1, 2, 4, 5], 10, 4);
  const triBlock = elemBlock([2], [1, 2, 3], 5, 3);
  const mixedBlocks = [triBlock, tetBlock];
  const mixed = customModel(
    mixedBlocks,
    [1, 2, 3, 4, 5, 6, 7, 8],
    [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1],
    {
      kind: "Nodal", variable: "MESH_DISPLACEMENT", components: 3,
      ids: Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8]),
      values: Float64Array.from(Array(24).fill(0)),
    }
  );
  await check(
    [
      { label: "t0", frameIndex: 0, load: async () => mixed },
      { label: "t1", frameIndex: 1, load: async () => mixed },
    ],
    "mixed volume/surface"
  );

  // A polyhedron block counts as a volume presence but has no decomposition pieces.
  const poly = customModel(
    [elemBlock([9], [1, 2, 3, 4], 42, 4), triBlock],
    [1, 2, 3, 4],
    [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
    {
      kind: "Nodal", variable: "MESH_DISPLACEMENT", components: 3,
      ids: Int32Array.from([1, 2, 3, 4]),
      values: Float64Array.from(Array(12).fill(0)),
    }
  );
  const polyResult = await check(
    [{ label: "p", frameIndex: 0, load: async () => poly }],
    "polyhedron volume scope"
  );
  assert.match(polyResult.frames[0].error!, /no volume or planar surface/);

  // Duplicate node ids (last wins), duplicate displacement rows (last wins),
  // missing connectivity nodes and short entity id arrays (undefined -> 0).
  const dupNodes = customModel(
    [elemBlock([5, 6], [1, 2, 3, 4, 1, 99, 3, 4], 10, 4)],
    [1, 2, 3, 4, 1],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 2, 2, 2],
    {
      kind: "Nodal", variable: "MESH_DISPLACEMENT", components: 3,
      ids: Int32Array.from([1, 2, 3, 4, 2, 1]),
      values: Float64Array.from([0.1, 0, 0, 0.2, 0.1, 0, 0, 0, 0, 0, 0, 0, 0.3, 0.4, 0, -0.2, 0, 0]),
    }
  );
  await check(
    [
      { label: "d0", frameIndex: 0, load: async () => dupNodes },
      { label: "d1", frameIndex: 1, load: async () => dupNodes },
    ],
    "duplicate/missing ids"
  );

  // Truncated connectivity and short entity-id arrays fall back safely.
  const malformed = customModel(
    [elemBlock([7], [1, 2], 10, 4, 2)],
    [1, 2, 3, 4],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    {
      kind: "Nodal", variable: "MESH_DISPLACEMENT", components: 3,
      ids: Int32Array.from([1, 2, 3, 4]),
      values: Float64Array.from(Array(12).fill(0)),
    }
  );
  await check([{ label: "m0", frameIndex: 0, load: async () => malformed }], "truncated connectivity");
});

test("ALE quality WASM matches TS for abort, cancellation, empty series and input immutability", opts, async () => {
  const steps = seriesFrom(TRIS, [{}, { 3: [0, -0.2, 0] }]);
  const controller = new AbortController();
  controller.abort();
  const aborted = await check(steps, "pre-aborted", { signal: controller.signal });
  assert.equal(aborted.cancelled, true);
  assert.deepStrictEqual(aborted.frames, []);

  const cancelledSteps: SeriesStep[] = [
    { label: "c0", frameIndex: 0, load: async () => { throw new Error("cancelled"); } },
    ...steps,
  ];
  const controller2 = new AbortController();
  controller2.abort();
  const cancelled = await check(cancelledSteps, "cancelled load", { signal: controller2.signal });
  assert.equal(cancelled.cancelled, true);
  assert.deepStrictEqual(cancelled.frames, []);

  const empty = await check([], "empty series");
  assert.equal(empty.frames.length, 0);
  assert.equal(empty.cancelled, false);
  assert.equal(empty.worstFrame, undefined);

  // Input models and their arrays are not mutated by measurement.
  const m = withField(TRIS, "MESH_DISPLACEMENT", { 3: [0, -0.2, 0] });
  const before = JSON.stringify({
    nodeIds: Array.from(m.nodeIds),
    coords: Array.from(m.coords),
    blocks: m.blocks.map((b) => ({
      ids: Array.from(b.entityIds),
      conn: Array.from(b.connectivity),
    })),
    fields: m.fields.map((f) => ({ ids: Array.from(f.ids), values: Array.from(f.values) })),
  });
  await aleQualitySeries([{ label: "x", frameIndex: 0, load: async () => m }]);
  assert.equal(
    JSON.stringify({
      nodeIds: Array.from(m.nodeIds),
      coords: Array.from(m.coords),
      blocks: m.blocks.map((b) => ({
        ids: Array.from(b.entityIds),
        conn: Array.from(b.connectivity),
      })),
      fields: m.fields.map((f) => ({ ids: Array.from(f.ids), values: Array.from(f.values) })),
    }),
    before
  );
});
