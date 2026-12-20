import { test } from "node:test";
import assert from "node:assert/strict";
import {
  limitCheckModel,
  limitCheckModelTs,
  type LimitCheckParams,
} from "../parser/limitCheckHost";
import type { EntityBlock, FieldData, MdpaModel, SubModelPart } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmLimitCheck;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmLimitCheck not built",
};

function near(a: number, b: number, where: string, tol = 1e-11): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function snapshot(model: MdpaModel): string {
  return JSON.stringify({
    nodeCount: model.nodeCount,
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => ({
      kind: b.kind,
      name: b.name,
      vtk: b.vtkCellType,
      count: b.count,
      stride: b.stride,
      ids: Array.from(b.entityIds),
      propertyIds: b.propertyIds ? Array.from(b.propertyIds) : undefined,
      conn: Array.from(b.connectivity),
    })),
    parts: model.subModelParts,
    fields: model.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      numericType: f.numericType,
      dimensions: f.dimensions,
      provenance: f.provenance,
    })),
    diagnostics: model.diagnostics,
  });
}

function check(
  model: MdpaModel,
  params: LimitCheckParams
): ReturnType<typeof limitCheckModel> {
  const before = snapshot(model);
  const got = limitCheckModel(model, params);
  const want = limitCheckModelTs(model, params);
  if ("problem" in got || "problem" in want) {
    assert.deepStrictEqual(got, want);
  } else {
    assert.equal(got.result.safetyField, want.result.safetyField);
    assert.equal(got.result.utilisationField, want.result.utilisationField);
    assert.equal(got.result.kind, want.result.kind);
    assert.equal(got.result.measure, want.result.measure);
    assert.equal(got.result.cap, want.result.cap);
    assert.equal(got.result.computed, want.result.computed);
    assert.equal(got.result.capped, want.result.capped);
    assert.equal(got.result.gaps, want.result.gaps);
    assert.equal(got.result.exceeding, want.result.exceeding);
    assert.equal(got.result.provenance, want.result.provenance);
    assert.equal(got.result.summary, want.result.summary);
    assert.equal(got.result.minSafetyFactor === undefined, want.result.minSafetyFactor === undefined);
    if (got.result.minSafetyFactor !== undefined) {
      near(got.result.minSafetyFactor, want.result.minSafetyFactor!, "minSafetyFactor");
    }
    assert.equal(got.result.maxUtilisation === undefined, want.result.maxUtilisation === undefined);
    if (got.result.maxUtilisation !== undefined) {
      near(got.result.maxUtilisation, want.result.maxUtilisation!, "maxUtilisation");
    }
    assert.equal(got.model.fields.length, want.model.fields.length);
    for (let fi = 0; fi < want.model.fields.length; fi++) {
      const g: FieldData = got.model.fields[fi];
      const w: FieldData = want.model.fields[fi];
      assert.equal(g.kind, w.kind);
      assert.equal(g.variable, w.variable);
      assert.equal(g.components, w.components);
      assert.equal(g.numericType, w.numericType);
      assert.deepStrictEqual(g.dimensions, w.dimensions);
      assert.equal(g.provenance, w.provenance);
      assert.deepStrictEqual(Array.from(g.ids), Array.from(w.ids));
      assert.equal(g.values.length, w.values.length);
      for (let i = 0; i < w.values.length; i++) {
        near(g.values[i], w.values[i], `${w.variable}[${i}]`);
      }
    }
    assert.deepEqual(got.model.diagnostics, []);
  }
  assert.equal(snapshot(model), before, "input mutated");
  return got;
}

function part(
  name: string,
  path: string,
  ids: {
    nodes?: number[];
    elements?: number[];
    conditions?: number[];
    geometries?: number[];
  } = {},
  children: SubModelPart[] = []
): SubModelPart {
  return {
    name,
    path,
    nodeIds: Int32Array.from(ids.nodes ?? []),
    elementIds: Int32Array.from(ids.elements ?? []),
    conditionIds: Int32Array.from(ids.conditions ?? []),
    geometryIds: Int32Array.from(ids.geometries ?? []),
    constraintIds: Int32Array.from([]),
    children,
  };
}

function block(
  kind: EntityBlock["kind"],
  stride: number,
  connectivity: number[],
  entityIds: number[],
  propertyIds?: number[]
): EntityBlock {
  return {
    kind,
    name: "Cells",
    count: entityIds.length,
    stride,
    entityIds: Int32Array.from(entityIds),
    ...(propertyIds ? { propertyIds: Int32Array.from(propertyIds) } : {}),
    connectivity: Int32Array.from(connectivity),
  };
}

function model(
  coords: number[],
  fields: FieldData[],
  opts: {
    blocks?: EntityBlock[];
    parts?: SubModelPart[];
    nodeIds?: number[];
    nodeCount?: number;
  } = {}
): MdpaModel {
  const n = opts.nodeCount ?? coords.length / 3;
  return {
    nodeCount: n,
    nodeIds: Int32Array.from(
      opts.nodeIds ?? Array.from({ length: n }, (_, i) => i + 1)
    ),
    coords: Float32Array.from(coords),
    blocks: opts.blocks ?? [],
    subModelParts: opts.parts ?? [],
    meta: [],
    fields,
    diagnostics: [{ line: 1, message: "source" }],
    is3D: true,
    bounds: { min: [-1, -1, -1], max: [1, 1, 1] },
  };
}

const VOIGT = { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 } as const;

test("limitCheck WASM matches TS for part/property allowables, measures, layouts, gaps and metadata", opts, () => {
  const coords = [
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    2, 0, 0, 2, 1, 0,
  ];
  const elemIds = [1, 2, 3, 4, 5, 6];
  const elemStress = Float64Array.from([
    200e6, 0, 0, 0, 0, 0, // elem 1
    10e6, 0, 0, 0, 0, 0, // elem 2
    0, 0, 0, 0, 0, 0, // elem 3 zero -> gap
    100e6, 50e6, 10e6, 5e6, 2e6, 1e6, // elem 4
    Number.NaN, 0, 0, 0, 0, 0, // elem 5 nonfinite -> gap
    -100e6, 20e6, -30e6, 4e6, -2e6, 3e6, // elem 6
  ]);
  const elemField: FieldData = {
    kind: "Elemental",
    variable: "STRESS",
    components: 6,
    ids: Int32Array.from(elemIds),
    values: elemStress,
    numericType: "integer",
    dimensions: { exponents: [1, -1, -2, 0, 0, 0, 0], reference: "gauge" },
    provenance: "source",
  };
  const blocks = [
    block("Elements", 4, [1, 2, 3, 4, 2, 5, 6, 3], [1, 2, 3], [1, 2, 3]),
    block("Conditions", 3, [1, 2, 3, 2, 5, 6], [4, 5], [2, 3]),
    block("Geometries", 1, [1, 2, 3, 4, 5, 6], [7, 8, 9], [1, 2, 2]),
  ];
  const parts = [
    part(
      "Root",
      "Root",
      {
        nodes: [1, 2, 3, 4],
        elements: [1, 4],
        conditions: [4],
        geometries: [8],
      },
      [part("Child", "Root/Child", { nodes: [2, 3], elements: [2] })]
    ),
    part("Tip", "Tip", {
      nodes: [2, 5, 6, 3],
      elements: [2, 6],
      conditions: [5],
      geometries: [9],
    }),
    part("Duplicate", "Root", { elements: [100] }),
  ];
  const elemModel = model(coords, [elemField], { blocks, parts });

  check(elemModel, {
    variable: "STRESS",
    layout: VOIGT,
    allowables: { Root: 250e6, Tip: 250e6, "Root/Child": 300e6 },
    cap: 15,
  });
  check(elemModel, {
    variable: "STRESS",
    layout: VOIGT,
    allowables: { Root: 250e6 },
    propertiesAllowables: { "1": 220e6, "2": 180e6, "3": 1e9 },
    measure: "tresca",
  });
  check(elemModel, {
    variable: "STRESS",
    layout: VOIGT,
    allowables: { Tip: 100e6 },
    propertiesAllowables: { "2": 150e6 },
    measure: "principalMax",
    shear: "engineering",
    cap: 0.5,
    safetyField: "SF_CUSTOM",
    utilisationField: "UTIL_CUSTOM",
  });
  // Replace an existing output field.
  const replaced = model(
    coords,
    [
      elemField,
      {
        kind: "Elemental",
        variable: "SAFETY_FACTOR",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([1]),
      },
    ],
    { blocks, parts }
  );
  check(replaced, {
    variable: "STRESS",
    layout: VOIGT,
    propertiesAllowables: { "1": 250e6 },
  });

  // Nodal field: properties rules propagate to nodes through block connectivity.
  const nodalCoords = coords;
  const nodalModel = model(
    nodalCoords,
    [
      {
        kind: "Nodal",
        variable: "SN",
        components: 6,
        ids: Int32Array.from([1, 2, 3, 4, 5, 6]),
        values: Float64Array.from([
          100e6, 20e6, 10e6, 2e6, 1e6, 0.5e6,
          50e6, 0, 0, 0, 0, 0,
          -50e6, 10e6, -20e6, 1e6, 0, 0,
          0, 0, 0, 0, 0, 0,
          120e6, 10e6, 5e6, 1e6, 0, 0,
          30e6, 0, 0, 0, 0, 0,
        ]),
        dimensions: { exponents: [1, -1, -2, 0, 0, 0, 0] },
      },
    ],
    {
      blocks: [
        block("Elements", 4, [1, 2, 3, 4, 2, 5, 6, 3], [1, 2], [1, 2]),
        block("Conditions", 3, [2, 5, 6], [3], [2]),
        block("Geometries", 1, [4, 5], [4, 5], [1]),
      ],
      parts: [part("Left", "Left", { nodes: [1, 2, 3] })],
    }
  );
  check(nodalModel, {
    variable: "SN",
    layout: VOIGT,
    allowables: { Left: 200e6 },
    propertiesAllowables: { "1": 150e6, "2": 250e6 },
    cap: 10,
  });
  check(nodalModel, {
    variable: "SN",
    layout: VOIGT,
    propertiesAllowables: { "1": 150e6, "2": 250e6 },
    measure: "tresca",
  });

  // Conditional field + Geometry blocks, full layouts and sparse custom layout.
  const condField: FieldData = {
    kind: "Conditional",
    variable: "C",
    components: 9,
    ids: Int32Array.from([4, 5]),
    values: Float64Array.from([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
      9, 8, 7, 6, 5, 4, 3, 2, 1,
    ]),
  };
  const condModel = model(coords, [condField], {
    blocks: [block("Conditions", 3, [1, 2, 3, 2, 5, 6], [4, 5], [9, 8])],
  });
  check(condModel, {
    variable: "C",
    layout: "full3x3",
    propertiesAllowables: { "8": 100, "9": 200 },
    allowables: { Missing: 1 },
  });
  const planeField: FieldData = {
    kind: "Conditional",
    variable: "P",
    components: 4,
    ids: Int32Array.from([4, 5]),
    values: Float64Array.from([10, 20, 30, 1, 40, 50, 60, 2]),
  };
  check(model(coords, [planeField], { blocks: [block("Conditions", 3, [1, 2, 3, 2, 5, 6], [4, 5], [1, 1])] }), {
    variable: "P",
    layout: "full2x2",
    propertiesAllowables: { "1": 1000 },
    measure: "principalMax",
  });
  const sparseField: FieldData = {
    kind: "Conditional",
    variable: "SP",
    components: 4,
    ids: Int32Array.from([4, 5]),
    values: Float64Array.from([10, 20, 30, 40, 50, 60, 70, 80]),
  };
  check(model(coords, [sparseField], { blocks: [block("Conditions", 3, [1, 2, 3, 2, 5, 6], [4, 5], [1, 1])] }), {
    variable: "SP",
    layout: { xx: 0, yy: 1, xy: 2, xz: 3 },
    propertiesAllowables: { "1": 500 },
  });
});

test("limitCheck WASM matches TS for validation refusals, layout errors and allowed-row ordering", opts, () => {
  const coords = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
  const field: FieldData = {
    kind: "Elemental",
    variable: "S",
    components: 6,
    ids: Int32Array.from([1, 2]),
    values: Float64Array.from([
      100, 50, 10, 5, 2, 1,
      20, 10, 5, 1, 0.5, 0.25,
    ]),
  };
  const base = model(coords, [
    field,
    { ...field, kind: "Nodal", variable: "S" },
  ], {
    blocks: [block("Elements", 4, [1, 2, 3, 4], [1, 2], [1, 1])],
    parts: [part("All", "All", { elements: [1, 2], nodes: [1, 2, 3, 4] })],
  });
  const cases: LimitCheckParams[] = [
    { variable: "", layout: VOIGT, allowables: { All: 100 } },
    { variable: "S", layout: VOIGT, allowables: { All: 100 }, measure: "nope" as never },
    { variable: "S", layout: { xx: 0 } as never, allowables: { All: 100 } },
    { variable: "S", layout: VOIGT, allowables: { All: 100 }, cap: 0 },
    { variable: "S", layout: VOIGT, allowables: { All: 100 }, cap: Number.NaN },
    { variable: "S", layout: VOIGT, allowables: { All: 100 }, cap: -1 },
    {
      variable: "S",
      layout: VOIGT,
      allowables: { All: 100 },
      safetyField: "X",
      utilisationField: "X",
    },
    { variable: "S", layout: VOIGT },
    { variable: "S", layout: VOIGT, allowables: { All: -1 } },
    { variable: "S", layout: VOIGT, allowables: { All: Number.NaN } },
    { variable: "S", layout: VOIGT, propertiesAllowables: { "-1": 100 } },
    { variable: "S", layout: VOIGT, propertiesAllowables: { "x": 100 } },
    { variable: "S", layout: VOIGT, propertiesAllowables: { "1": 0 } },
    { variable: "NOPE", layout: VOIGT, allowables: { All: 100 } },
    { variable: "S", layout: VOIGT, allowables: { All: 100 }, cap: 15, shear: "bad" as never },
  ];
  for (const params of cases) check(base, params);
  // Resolve ambiguous variable by kind.
  check(base, {
    variable: "S",
    kind: "Nodal",
    layout: VOIGT,
    allowables: { All: 100 },
  });

  // Explicit layout index beyond field width and full layout width mismatch are
  // raised by the kernel on the first ALLOWED row.
  check(base, {
    variable: "S",
    kind: "Elemental",
    layout: { xx: 0, yy: 1, xy: 2, xz: 9 },
    allowables: { All: 100 },
  });
  check(base, {
    variable: "S",
    kind: "Elemental",
    layout: "full3x3",
    allowables: { All: 100 },
  });
  check(base, {
    variable: "S",
    kind: "Elemental",
    layout: "full2x2",
    allowables: { All: 100 },
  });
  // If no rows carry an allowable, layout errors are never reached; all rows
  // become NaN gaps, and min/max result keys are omitted.
  const noAllow = check(base, {
    variable: "S",
    kind: "Elemental",
    layout: { xx: 0, yy: 1, xy: 2, xz: 9 },
    allowables: { Missing: 100 },
  });
  if (!("problem" in noAllow)) {
    assert.equal(noAllow.result.gaps, 2);
    assert.equal(noAllow.result.computed, 0);
    assert.equal("minSafetyFactor" in noAllow.result, false);
    assert.equal("maxUtilisation" in noAllow.result, false);
    assert.match(noAllow.result.summary, /min SF —, max util —/);
  }
  // Zero-row field: bad layout also succeeds with no rows to process.
  const empty = model(coords, [
    {
      kind: "Elemental",
      variable: "E",
      components: 6,
      ids: new Int32Array(0),
      values: new Float64Array(0),
    },
  ], { parts: [part("All", "All", { elements: [1] })] });
  check(empty, {
    variable: "E",
    layout: "full3x3",
    allowables: { All: 100 },
  });
  // Nonfinite tensor values on an allowed row still hit the layout error first.
  const nanRow: FieldData = {
    ...field,
    values: Float64Array.from(Array(12).fill(Number.NaN)),
  };
  check(
    model(coords, [nanRow], {
      blocks: [block("Elements", 4, [1, 2, 3, 4], [1, 2], [1, 1])],
      parts: [part("All", "All", { elements: [1, 2] })],
    }),
    {
      variable: "S",
      layout: { xx: 0, yy: 1, xy: 2, xz: 9 },
      allowables: { All: 100 },
    }
  );
});
