import { test } from "node:test";
import assert from "node:assert/strict";
import {
  transformFieldModel,
  transformFieldModelTs,
  type TransformFieldParams,
} from "../parser/transformFieldHost";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmTransformField;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmTransformField not built",
};

function near(a: number, b: number, where: string, tol = 1e-11): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

type TransformResult =
  | { model: MdpaModel; result: Exclude<ReturnType<typeof transformFieldModel>, { problem: string }>["result"] }
  | { problem: string };

function snapshot(model: MdpaModel): string {
  return JSON.stringify({
    nodeCount: model.nodeCount,
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => ({
      kind: b.kind,
      name: b.name,
      vtkCellType: b.vtkCellType,
      count: b.count,
      stride: b.stride,
      entityIds: Array.from(b.entityIds),
      connectivity: Array.from(b.connectivity),
    })),
    fields: model.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
      dimensions: f.dimensions,
      numericType: f.numericType,
      provenance: f.provenance,
    })),
    diagnostics: model.diagnostics,
  });
}

function check(
  model: MdpaModel,
  params: TransformFieldParams
): TransformResult {
  const before = snapshot(model);
  const got = transformFieldModel(model, params);
  const want = transformFieldModelTs(model, params);
  if ("problem" in got || "problem" in want) {
    assert.deepStrictEqual(got, want);
  } else {
    assert.deepStrictEqual(got.result, want.result);
    assert.equal(got.model.fields.length, want.model.fields.length);
    assert.deepStrictEqual(
      got.model.fields.map((f) => ({
        kind: f.kind,
        variable: f.variable,
        components: f.components,
        numericType: f.numericType,
        dimensions: f.dimensions,
        provenance: f.provenance,
        ids: Array.from(f.ids),
      })),
      want.model.fields.map((f) => ({
        kind: f.kind,
        variable: f.variable,
        components: f.components,
        numericType: f.numericType,
        dimensions: f.dimensions,
        provenance: f.provenance,
        ids: Array.from(f.ids),
      }))
    );
    for (let fi = 0; fi < want.model.fields.length; fi++) {
      const g: Float64Array = got.model.fields[fi].values;
      const w: Float64Array = want.model.fields[fi].values;
      assert.equal(g.length, w.length);
      for (let i = 0; i < w.length; i++) {
        near(g[i], w[i], `field ${want.model.fields[fi].variable}[${i}]`);
      }
    }
    assert.deepEqual(got.model.diagnostics, []);
  }
  assert.equal(snapshot(model), before, "input mutated");
  return got as TransformResult;
}

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number,
  stride: number,
  connectivity: number[],
  entityIds: number[]
): EntityBlock {
  return {
    kind,
    name,
    vtkCellType,
    count: entityIds.length,
    stride,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
  };
}

function makeModel(
  coords: number[],
  fields: FieldData[],
  opts: { nodeIds?: number[]; blocks?: EntityBlock[]; nodeCount?: number } = {}
): MdpaModel {
  const n = opts.nodeCount ?? coords.length / 3;
  return {
    nodeCount: n,
    nodeIds: Int32Array.from(
      opts.nodeIds ?? Array.from({ length: n }, (_, i) => i + 1)
    ),
    coords: Float32Array.from(coords),
    blocks: opts.blocks ?? [],
    subModelParts: [],
    meta: [],
    fields,
    diagnostics: [{ line: 1, message: "source" }],
    is3D: true,
    bounds: { min: [-2, -2, -2], max: [3, 3, 3] },
  };
}

const COORDS = [
  1.5, 0, 0.2,
  0, 1.5, -0.3,
  -1.5, 0, 0.4,
  0, -1.5, -0.5,
  2, 1, 0.6,
  0.5, -0.75, 1.1,
  1.5, 0, 0.2, // duplicate point on the axis for rLen fallback
];

function nodalField(
  variable: string,
  components: number,
  values: number[],
  extra: Partial<FieldData> = {}
): FieldData {
  const rows = values.length / components;
  return {
    kind: "Nodal",
    variable,
    components,
    ids: Int32Array.from({ length: rows }, (_, i) => i + 1),
    values: Float64Array.from(values),
    ...extra,
  };
}

test("transformField WASM matches TS for vector frames, tensor layouts/shears, metadata replacement and gaps", opts, () => {
  const vec3 = nodalField("U", 3, [
    1, 2, 3,
    -1, 0.5, 2,
    0, 0, 0,
    4, -2, 1,
    0.5, 0.25, -0.75,
    3, 1, 2,
    2, 2, 2,
  ], {
    numericType: "integer",
    dimensions: {
      exponents: [1, 0, -1, 0, 0, 0, 0],
      reference: "gauge",
      convertedFrom: { variable: "U_old", density: 2 },
    },
    provenance: "original",
  });
  const vec2 = {
    ...nodalField("V2", 2, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]),
    ids: Int32Array.from([1, 2, 3, 4, 5, 6, 7]),
  };
  const tensor6 = nodalField("S6", 6, [
    100, 50, 10, 5, 2, 1,
    -20, 30, 40, 1, -2, 3,
    0, 0, 0, 0, 0, 0,
    8, 9, 10, 11, 12, 13,
    1, 2, 3, 4, 5, 6,
    -1, -2, -3, -4, -5, -6,
    7, 8, 9, 10, 11, 12,
  ]);
  const full9 = nodalField("FULL", 9, Array.from({ length: 7 }, (_, i) =>
    Array.from({ length: 9 }, (_, k) => (i + 1) * (k + 1) * 0.5 - i)
  ).flat());
  const full4 = nodalField("PLANE", 4, Array.from({ length: 7 }, (_, i) =>
    [i + 1, i * 0.5, i + 2, -i * 0.25]
  ).flat());
  const custom7 = nodalField("CUSTOM", 7, Array.from({ length: 7 }, (_, i) =>
    [1 + i, 2 + i, 3 + i, 4 + i, 5 + i, 6 + i, 7 + i]
  ).flat());
  const model = makeModel(COORDS, [vec3, vec2, tensor6, full9, full4, custom7]);

  // Vector frames: cartesian tilted/custom z and cylindrical tilted/ref-axis.
  check(model, {
    variable: "U",
    frame: {
      type: "cartesian",
      origin: [1, -2, 0.5],
      xAxis: [1, 1, 0],
      yAxis: [0, 1, 1],
      zAxis: [0.2, -0.1, 1],
      name: "rot",
    },
  });
  check(model, {
    variable: "U",
    frame: {
      type: "cylindrical",
      origin: [0.2, -0.1, 0.5],
      axis: [1, 2, 3],
      reference: [0, 0, 1],
      name: "cyl",
    },
  });
  check(model, {
    variable: "U",
    output: "U_custom",
    frame: {
      type: "cylindrical",
      axis: [0, 0, 1],
      name: "  ",
    },
  });
  check(model, {
    variable: "V2",
    frame: {
      type: "cartesian",
      xAxis: [0, 1, 0],
      yAxis: [0, 0, 1],
      name: "rot2",
    },
  });
  check(model, {
    variable: "V2",
    frame: { type: "cylindrical", axis: [0, 1, 0] },
  });

  // Tensor layouts/shears: explicit, full3x3, full2x2 and sparse custom.
  check(model, {
    variable: "S6",
    layout: { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 },
    frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0], name: "g" },
  });
  check(model, {
    variable: "S6",
    layout: { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 },
    shear: "engineering",
    frame: {
      type: "cylindrical",
      axis: [0, 1, 0],
      origin: [0, 0, 0],
      name: "cyl",
    },
  });
  check(model, {
    variable: "FULL",
    layout: "full3x3",
    frame: { type: "cylindrical", axis: [0, 0, 1], name: "cyl" },
  });
  check(model, {
    variable: "PLANE",
    layout: "full2x2",
    frame: { type: "cartesian", xAxis: [0, 1, 0], yAxis: [0, 0, 1], name: "g" },
  });
  check(model, {
    variable: "CUSTOM",
    layout: { xx: 6, yy: 5, zz: 4, xy: 3, yz: 2, xz: 1 },
    shear: "engineering",
    frame: { type: "cylindrical", axis: [1, 0, 0], name: "cyl" },
  });

  // Existing output field is replaced rather than duplicated.
  const replaced = check(model, {
    variable: "U",
    output: "S6",
    frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] },
  });
  if (!("problem" in replaced)) {
    assert.equal(
      replaced.model.fields.filter((f) => f.variable === "S6").length,
      1
    );
  }

  // Gaps: missing node in cylindrical frame, non-finite component, and
  // absent position on the axis fallback.
  const gapField: FieldData = {
    kind: "Nodal",
    variable: "GAP",
    components: 3,
    ids: Int32Array.from([1, 2, 999, 4, 5, 6, 7]),
    values: Float64Array.from([
      1, 2, 3,
      Number.NaN, 1, 2,
      4, 5, 6,
      1, 2, 3,
      0, 0, 0,
      1, 1, 1,
      9, 9, 9,
    ]),
  };
  const gapModel = makeModel(COORDS, [gapField]);
  check(gapModel, {
    variable: "GAP",
    frame: { type: "cylindrical", axis: [0, 0, 1], name: "c" },
  });
  const tensorGap: FieldData = {
    kind: "Nodal",
    variable: "TG",
    components: 6,
    ids: Int32Array.from([1, 2, 999]),
    values: Float64Array.from([
      1, 2, 3, 4, 5, 6,
      1, 2, 3, Number.NaN, 5, 6,
      1, 2, 3, 4, 5, 6,
    ]),
  };
  check(makeModel(COORDS, [tensorGap]), {
    variable: "TG",
    layout: { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 },
    frame: { type: "cylindrical", axis: [0, 0, 1] },
  });
});

test("transformField WASM matches TS for Elemental/Geometries/Conditional centroids and duplicate ids", opts, () => {
  const blocks = [
    block("Elements", "ElemA", 10, 4, [1, 2, 3, 4, 1, 2, 99, 5], [10, 11]),
    block("Geometries", "Geom", 1, 1, [5, 6], [12, 13]),
    block("Conditions", "Cond", 5, 3, [2, 3, 4, 4, 5, 6], [20, 21]),
    block("Elements", "ElemB", 5, 3, [1, 999, 3, 2, 4, 6], [11, 14]),
  ];
  const model = makeModel(
    COORDS,
    [
      {
        kind: "Elemental",
        variable: "E",
        components: 3,
        ids: Int32Array.from([10, 11, 12, 13, 14, 20, 99]),
        values: Float64Array.from([
          1, 2, 3,
          4, 5, 6,
          7, 8, 9,
          10, 11, 12,
          13, 14, 15,
          16, 17, 18,
          19, 20, 21,
        ]),
      },
      {
        kind: "Conditional",
        variable: "C",
        components: 6,
        ids: Int32Array.from([20, 21, 99]),
        values: Float64Array.from([
          10, 20, 30, 1, 2, 3,
          40, 50, 60, 4, 5, 6,
          70, 80, 90, 7, 8, 9,
        ]),
      },
    ],
    { blocks }
  );
  const e = check(model, {
    variable: "E",
    kind: "Elemental",
    frame: { type: "cylindrical", axis: [1, 0, 0], name: "cyl" },
  });
  if (!("problem" in e)) {
    assert.equal(e.result.transformed, 5);
    assert.equal(e.result.gaps, 2);
  }
  const c = check(model, {
    variable: "C",
    kind: "Conditional",
    layout: { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 },
    frame: { type: "cylindrical", origin: [1, 0, 0], axis: [0, 1, 0], name: "cyl" },
  });
  if (!("problem" in c)) {
    assert.equal(c.result.transformed, 2);
    assert.equal(c.result.gaps, 1);
  }

  // Duplicate node id: last row wins for Nodal positions; duplicate field id
  // still produces one output row per field row.
  const duplicateNode = makeModel(
    [0, 0, 0, 1, 0, 0, 9, 9, 9],
    [
      {
        kind: "Nodal",
        variable: "D",
        components: 3,
        ids: Int32Array.from([1, 2, 2]),
        values: Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]),
      },
    ],
    { nodeIds: [1, 2, 2] }
  );
  check(duplicateNode, {
    variable: "D",
    frame: { type: "cylindrical", origin: [0, 0, 0], axis: [0, 0, 1], name: "c" },
  });
});

test("transformField WASM matches TS errors, ambiguous fields, invalid layouts and empty-row ordering", opts, () => {
  const base = makeModel(COORDS, [
    nodalField("U", 3, Array(21).fill(1)),
    nodalField("S6", 6, Array(42).fill(1)),
    {
      kind: "Elemental",
      variable: "U",
      components: 3,
      ids: Int32Array.from([1]),
      values: Float64Array.from([1, 2, 3]),
    },
    nodalField("ONE", 1, [1, 2, 3, 1, 2, 3, 1]),
  ]);
  const cases: TransformFieldParams[] = [
    { variable: "", frame: { type: "cartesian", xAxis: [1, 9e-13, 644242, 293031], yAxis: [1, 0, 0] } as never },
    { variable: "NOPE", frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] } },
    { variable: "U", frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [2, 0, 0] } },
    { variable: "U", frame: { type: "cartesian", xAxis: [0, 0, 0], yAxis: [0, 1, 0] } },
    {
      variable: "U",
      frame: {
        type: "cylindrical",
        axis: [1, 2, 3],
        reference: [2, 4, 6],
      },
    },
    {
      variable: "U",
      frame: { type: "cylindrical", axis: [0, 0, 0] },
    },
    { variable: "U", frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0], zAxis: [0, 0, 0] } },
    { variable: "S6", frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] } },
    { variable: "U", frame: { type: "ball", xAxis: [1, 0, 0], yAxis: [0, 1, 0] } as never },
    { variable: "ONE", frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] } },
    {
      variable: "S6",
      layout: "full3x3",
      frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] },
    },
    {
      variable: "U",
      layout: { xx: 0, yy: 1, xy: 2, xz: 5 },
      frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] },
    },
    {
      variable: "S6",
      layout: { xx: 0, yy: 1, xy: 6 },
      frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] },
    },
  ];
  for (const params of cases) check(base, params);

  // An ambiguous variable resolves once kind is supplied.
  check(base, {
    variable: "U",
    kind: "Elemental",
    frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] },
  });
  // A zero-row field never runs the layout check (no rows to process).
  const emptyField = makeModel(COORDS, [
    {
      kind: "Nodal",
      variable: "EMPTY",
      components: 6,
      ids: new Int32Array(0),
      values: new Float64Array(0),
    },
  ]);
  check(emptyField, {
    variable: "EMPTY",
    layout: "full3x3",
    frame: { type: "cartesian", xAxis: [1, 0, 0], yAxis: [0, 1, 0] },
  });
  // All cylindrical positions missing: gaps skip tensorFromTuple entirely, so
  // a bad layout index is never raised.
  const missing = makeModel(COORDS, [
    {
      kind: "Nodal",
      variable: "M",
      components: 3,
      ids: Int32Array.from([999, 998]),
      values: Float64Array.from([1, 2, 3, 4, 5, 6]),
    },
  ]);
  check(missing, {
    variable: "M",
    layout: { xx: 0, yy: 1, xy: 2, xz: 5 },
    frame: { type: "cylindrical", axis: [0, 0, 1] },
  });
  // Missing positions with a valid layout still produce NaN gaps.
  check(missing, {
    variable: "M",
    layout: { xx: 0, yy: 1, zz: 2, xy: 2 },
    frame: { type: "cylindrical", axis: [0, 0, 1] },
  });
});
