import { test } from "node:test";
import assert from "node:assert/strict";
import {
  beamLocalAxes,
  beamLocalAxesTs,
  buildBeamDrawing,
  buildBeamDrawingTs,
  type BeamAxesOptions,
  type BeamDrawing,
  type BeamDrawingOptions,
  type BeamLocalAxesResult,
} from "../parser/render/sectionsHost";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import type { PropertySet, PropertyValue } from "../parser/propertiesParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() &&
  !!loadMdpaWasm()?.WasmBeamDrawing &&
  !!loadMdpaWasm()?.WasmBeamLocalAxes;
const opts = {
  skip: available ? false : "mdpa-core WASM with beam section kernels not built",
};

function equalNumber(a: number, b: number, where: string, tol = 1e-12): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function snapshot(m: MdpaModel): string {
  return JSON.stringify({
    nodeCount: m.nodeCount,
    nodeIds: Array.from(m.nodeIds),
    coords: Array.from(m.coords),
    blocks: m.blocks.map((b) => ({
      kind: b.kind,
      vtk: b.vtkCellType,
      count: b.count,
      stride: b.stride,
      ids: b.entityIds ? Array.from(b.entityIds) : undefined,
      conn: b.connectivity ? Array.from(b.connectivity) : undefined,
      props: b.propertyIds ? Array.from(b.propertyIds) : undefined,
    })),
    fields: m.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
    })),
    properties: m.properties,
  });
}

function prop(id: number, vars: Record<string, PropertyValue>): PropertySet {
  return { id, variables: vars, tables: [] };
}
const num = (value: number): PropertyValue => ({ kind: "number", value });
const str = (value: string): PropertyValue => ({ kind: "string", value });

function block(
  kind: EntityBlock["kind"],
  vtkCellType: number | undefined,
  entityIds: number[],
  connectivity: number[],
  stride = 2,
  count = entityIds.length,
  propertyIds?: number[]
): EntityBlock {
  return {
    kind,
    name: "beams",
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count,
    stride,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
    ...(propertyIds ? { propertyIds: Int32Array.from(propertyIds) } : {}),
  };
}

function field(
  kind: FieldData["kind"],
  variable: string,
  ids: number[],
  values: number[],
  components = 1
): FieldData {
  return {
    kind,
    variable,
    components,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
  };
}

function model(opts: {
  blocks: EntityBlock[];
  fields?: FieldData[];
  properties?: PropertySet[];
  nodeCount?: number;
  nodeIds?: number[];
  coords?: number[];
}): MdpaModel {
  const nodeCount = opts.nodeCount ?? 8;
  const coords = opts.coords ?? Array.from({ length: nodeCount * 3 }, (_, i) => i * 0.5);
  return {
    nodeCount,
    nodeIds: Int32Array.from(opts.nodeIds ?? Array.from({ length: nodeCount }, (_, i) => i + 1)),
    coords: Float32Array.from(coords),
    blocks: opts.blocks,
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    fields: opts.fields ?? [],
    ...(opts.properties ? { properties: opts.properties } : {}),
  };
}

function compareDrawing(got: BeamDrawing, want: BeamDrawing, label: string): void {
  assert.equal(got.profiles.length, want.profiles.length, `${label}: profiles length`);
  assert.equal(got.equivalent, want.equivalent, `${label}: equivalent`);
  assert.equal(got.skipped, want.skipped, `${label}: skipped`);
  assert.equal(got.centers.length, want.centers.length, `${label}: centers length`);
  assert.equal(got.axes.length, want.axes.length, `${label}: axes length`);
  for (let i = 0; i < want.centers.length; i++) {
    equalNumber(got.centers[i], want.centers[i], `${label}: center[${i}]`);
  }
  for (let i = 0; i < want.axes.length; i++) {
    equalNumber(got.axes[i], want.axes[i], `${label}: axis[${i}]`);
  }
  for (let i = 0; i < want.profiles.length; i++) {
    const g = got.profiles[i];
    const w = want.profiles[i];
    assert.equal(g.shape, w.shape, `${label}: profile[${i}].shape`);
    assert.equal(g.equivalent, w.equivalent, `${label}: profile[${i}].equivalent`);
    equalNumber(g.h, w.h, `${label}: profile[${i}].h`);
    equalNumber(g.w, w.w, `${label}: profile[${i}].w`);
  }
}

function checkDrawing(
  m: MdpaModel,
  options: BeamDrawingOptions,
  label: string
): BeamDrawing {
  const before = snapshot(m);
  const got = buildBeamDrawing(m, options);
  const want = buildBeamDrawingTs(m, options);
  compareDrawing(got, want, label);
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

function compareAxes(got: BeamLocalAxesResult, want: BeamLocalAxesResult, label: string): void {
  assert.equal(got.order.length, want.order.length, `${label}: order length`);
  assert.equal(got.unresolvable, want.unresolvable, `${label}: unresolvable`);
  assert.equal(got.x.length, want.x.length, `${label}: x length`);
  assert.equal(got.y.length, want.y.length, `${label}: y length`);
  assert.equal(got.z.length, want.z.length, `${label}: z length`);
  for (let i = 0; i < want.order.length; i++) {
    assert.equal(got.order[i].block, want.order[i].block, `${label}: order[${i}].block`);
    assert.equal(got.order[i].index, want.order[i].index, `${label}: order[${i}].index`);
  }
  for (let i = 0; i < want.x.length; i++) {
    equalNumber(got.x[i], want.x[i], `${label}: x[${i}]`, 1e-6);
    equalNumber(got.y[i], want.y[i], `${label}: y[${i}]`, 1e-6);
    equalNumber(got.z[i], want.z[i], `${label}: z[${i}]`, 1e-6);
  }
}

function checkAxes(
  m: MdpaModel,
  options: BeamAxesOptions,
  label: string
): BeamLocalAxesResult {
  const before = snapshot(m);
  const got = beamLocalAxes(m, options);
  const want = beamLocalAxesTs(m, options);
  compareAxes(got, want, label);
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

// Rect 0.1 x 0.1 (area 0.01)
const RECT_I = 8.333333333333334e-6;
// I-beam matching sections.test.ts MESH (area 0.0038)
const I_AREA = 0.0038;
const I_I22 = 1.6816666666666667e-6;
const I_I33 = 2.2926666666666666e-5;

test("buildBeamDrawing WASM matches TS for profiles, property precedence, fallback diameters, filtering and immutability", opts, () => {
  const properties = [
    prop(1, {
      CROSS_AREA: num(0.01),
      I22: num(RECT_I),
      I33: num(RECT_I),
      SECTION_TYPE: str(" RECT "),
    }),
    prop(2, {
      CROSS_AREA: num(I_AREA),
      I22: num(I_I22),
      I33: num(I_I33),
      SECTION_TYPE: str("i-beam"),
    }),
    prop(3, { CROSS_AREA: num(0.04), SECTION_TYPE: str("I") }),
    prop(4, {
      CROSS_AREA: num(-1),
      I22: num(RECT_I),
      I33: num(RECT_I),
      SECTION_TYPE: str("BOX"),
    }),
    prop(6, {
      CROSS_AREA: num(0.01),
      I22: num(1e-3),
      I33: num(1e-3),
      SECTION_TYPE: str("RECT"),
    }),
    prop(7, {
      CROSS_AREA: num(I_AREA),
      I22: num(-1),
      I33: num(1),
      SECTION_TYPE: str("H"),
    }),
    prop(8, {
      CROSS_AREA: num(0.01),
      I22: num(RECT_I),
      I33: num(RECT_I),
      SECTION_TYPE: str("custom"),
    }),
    // Duplicate property id: inertias/shape from the first set, CROSS_AREA
    // from the later set that declares it.
    prop(9, {
      I22: num(RECT_I),
      I33: num(RECT_I),
      SECTION_TYPE: str("RECTANGLE"),
    }),
    prop(9, { CROSS_AREA: num(0.01) }),
    // Property shape with area from the Elemental CROSS_AREA field.
    prop(10, {
      I22: num(RECT_I),
      I33: num(RECT_I),
      SECTION_TYPE: str("RECT"),
    }),
  ];
  const m = model({
    nodeCount: 12,
    coords: Array.from({ length: 12 * 3 }, (_, i) => i * 0.25),
    blocks: [
      block("Elements", 3, [1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10], 2, 9, [1, 2, 3, 4, 5, 6, 7, 9, 10]),
      block("Elements", 21, [20, 21], [10, 11, 11, 12], 2, 2, [2, 2]),
      block("Conditions", 3, [30, 31], [1, 2, 2, 3], 2, 2, [1, 4]),
      block("Geometries", 21, [40], [3, 4], 2, 1, [1]),
      block("Elements", 5, [50], [1, 2, 3], 3, 1),
      block("Elements", 3, [60], [4, 5], 2, 1),
    ],
    fields: [
      field("Conditional", "CROSS_AREA", [1, 4, 20, 30, 31, 5, 60], [0.09, 0.09, 0.09, 0.09, 0.09, 0.09, 0.09]),
      field("Elemental", "CROSS_AREA", [4, 5, 9, 60], [0.09, 0.01, 0.01, 0.09]),
    ],
    properties,
  });
  const base = checkDrawing(m, { fallbackDiameter: 0.02 }, "mixed properties");
  assert.equal(base.skipped, 0);
  assert.equal(base.profiles.length, 12, "Elements-only line cells");
  assert.equal(base.profiles[0].shape, 1);
  assert.equal(base.profiles[1].shape, 2);
  assert.equal(base.profiles[2].shape, 0, "missing inertias falls back to circle");
  assert.equal(base.profiles[3].shape, 0, "negative property area + field area, rect fails consistency");
  assert.equal(base.profiles[4].shape, 0);
  assert.equal(base.profiles[5].shape, 0);
  assert.equal(base.profiles[6].shape, 0);
  assert.equal(base.profiles[7].shape, 1, "duplicate property id: first shape, last area");
  assert.equal(base.profiles[8].shape, 1, "property shape plus Elemental field area");

  const withConditions = checkDrawing(m, { fallbackDiameter: 0.02, includeConditions: true }, "conditions and geometries");
  assert.equal(withConditions.profiles.length, 15);
  assert.equal(withConditions.equivalent >= base.equivalent, true);

  // Fallback diameter validation: missing, nonfinite, zero and negative -> 1.
  const bare = model({
    nodeCount: 2,
    coords: [0, 0, 0, 2, 0, 0],
    blocks: [block("Elements", 3, [1], [1, 2], 2, 1)],
  });
  for (const fallbackDiameter of [undefined, 0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
    const d = checkDrawing(bare, { fallbackDiameter }, `fallback ${String(fallbackDiameter)}`);
    equalNumber(d.profiles[0].h, 1, "fallback default diameter");
  }
  // Only Conditional field exists, and vector fields are ignored.
  checkDrawing(
    model({
      nodeCount: 2,
      coords: [0, 0, 0, 1, 0, 0],
      blocks: [block("Elements", 3, [1], [1, 2], 2, 1)],
      fields: [field("Conditional", "CROSS_AREA", [1], [0.04])],
    }),
    { fallbackDiameter: 0.5 },
    "conditional field fallback"
  );
  checkDrawing(
    model({
      nodeCount: 2,
      coords: [0, 0, 0, 1, 0, 0],
      blocks: [block("Elements", 3, [1], [1, 2], 2, 1)],
      fields: [field("Elemental", "CROSS_AREA", [1], [1, 2, 3], 3)],
    }),
    {},
    "vector area ignored"
  );
  // Property set with no values, missing property set, duplicate and non-finite
  // field ids, short values.
  checkDrawing(
    model({
      nodeCount: 4,
      coords: Array.from({ length: 12 }, (_, i) => i * 0.5),
      blocks: [
        block("Elements", 3, [1, 2], [1, 2, 2, 3], 2, 2, [99, 77]),
      ],
      fields: [field("Elemental", "CROSS_AREA", [1, 2, 1], [0.01, Number.NaN])],
      properties: [prop(1, {}), prop(2, { CROSS_AREA: num(0.25) })],
    }),
    { fallbackDiameter: 0.3 },
    "missing properties and short fields"
  );
  // Custom coordOf keeps TS path and matches TS.
  const coordOf = (id: number): readonly [number, number, number] | undefined =>
    id === 1 ? [0, 0, 0] : id === 2 ? [0, 0, 4] : id === 3 ? [2, 0, 4] : undefined;
  checkDrawing(
    model({
      nodeCount: 3,
      coords: [0, 0, 0, 1, 0, 0, 1, 1, 0],
      blocks: [block("Elements", 3, [1, 2], [1, 2, 2, 3], 2, 2, [1, 1])],
      properties: [prop(1, { CROSS_AREA: num(0.01), I22: num(RECT_I), I33: num(RECT_I), SECTION_TYPE: str("RECT") })],
    }),
    { fallbackDiameter: 0.2, coordOf },
    "coordOf fallback"
  );
});

test("buildBeamDrawing WASM matches TS for skips, malformed/short arrays, duplicates, stride and degenerate inputs", opts, () => {
  checkDrawing(
    model({
      nodeCount: 6,
      nodeIds: [1, 2, 3, 3, -1, 5],
      coords: [0, 0, 0, 0, 0, 0, 1, 0, 0, 4, 0, 0, Number.NaN, 0, 0, Number.POSITIVE_INFINITY, 0, 0],
      blocks: [
        block("Elements", 3, [1, 2, 3, 4, 5, 6], [1, 2, 1, 99, 3, 4, 3, 5, -1, 1, 5, 4], 2, 6),
      ],
    }),
    { fallbackDiameter: 0.25 },
    "skip edge cases"
  );
  checkDrawing(
    model({
      nodeCount: 4,
      coords: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
      blocks: [
        block("Elements", 3, [1, 2], [1, 2, 3, 4, 2, 3], 3, 5, [1, 2]),
        block("Elements", 3, [3], [1, 2, 3, 4], 0, 2, [5]),
        block("Elements", 3, [-2, -1], [1, 4], -1, 2),
      ],
      fields: [field("Elemental", "CROSS_AREA", [1, 1, -2], [0.01, 0.09, 0.25])],
      properties: [prop(1, { CROSS_AREA: num(0.04) }), prop(1, { CROSS_AREA: num(0.16) })],
    }),
    { fallbackDiameter: 0.7 },
    "malformed arrays and duplicates"
  );
  // Shape with non-finite inertias, zero entity/property ids, duplicate field
  // ids where the last row is non-finite.
  checkDrawing(
    model({
      nodeCount: 4,
      coords: Array.from({ length: 12 }, (_, i) => i * 0.3),
      blocks: [
        block("Elements", 3, [0, 2, 2], [1, 2, 2, 3, 3, 4], 2, 3, [0, 2, 4]),
      ],
      fields: [field("Elemental", "CROSS_AREA", [2, 2], [0.25, Number.POSITIVE_INFINITY])],
      properties: [
        prop(0, { CROSS_AREA: num(Number.NaN), SECTION_TYPE: str("I"), I22: num(Number.POSITIVE_INFINITY), I33: num(1) }),
        prop(2, { CROSS_AREA: num(0.25), SECTION_TYPE: str("I"), I22: num(Number.NaN), I33: num(1) }),
        prop(4, { CROSS_AREA: num(0), SECTION_TYPE: str("RECT"), I22: num(0), I33: num(0) }),
      ],
    }),
    { fallbackDiameter: 0.9 },
    "nonfinite property and field values"
  );
  checkDrawing(
    model({
      nodeCount: 5,
      nodeIds: [1, 2, 3],
      coords: [0, 0, 0, 1, 0],
      blocks: [block("Elements", 3, [1, 2], [1, 2, 3, 1], 2, 2)],
    }),
    {},
    "short nodes and coords"
  );
  checkDrawing(model({ nodeCount: 0, coords: [], blocks: [] }), {}, "empty");
  checkDrawing(
    model({ nodeCount: 2, blocks: [block("Elements", 5, [1], [1, 2], 2, 1)] }),
    {},
    "no line blocks"
  );
});

test("beamLocalAxes WASM matches TS for default frames, ANG_ROT, LOCAL_AXIS_2, block filtering and immutability", opts, () => {
  const m = model({
    nodeCount: 12,
    coords: [
      0, 0, 0,
      1, 0, 0,
      0, 0, 1,
      0, 0, 2,
      0, 1, 0,
      1, 2, 2,
      3, 0, 0,
      3, 4, 0,
      Number.NaN, 0, 0,
      1, 0, 0,
      0, 0, 0,
      0, 0, 0,
    ],
    blocks: [
      block("Elements", 3, [1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 1, 1], 2, 7, [1, 2, 2, 3, 4, 5, 99]),
      block("Elements", 21, [20, 21, 22], [10, 11, 9, 10, 11, 12], 2, 3, [1, 6, 1]),
      block("Conditions", 3, [30], [1, 3, 3, 5], 2, 1, [2]),
      block("Geometries", 21, [40], [5, 6], 2, 1, [2]),
      block("Elements", 5, [50], [1, 2, 3], 3, 1),
    ],
    properties: [
      prop(1, { ANG_ROT: num(0) }),
      prop(2, { ANG_ROT: num(Math.PI / 3) }),
      prop(3, { ANG_ROT: num(Number.NaN) }),
      prop(4, { ANG_ROT: num(-Math.PI / 4) }),
      prop(5, { ANG_ROT: num(0.5) }),
      prop(5, { ANG_ROT: num(-1.25) }),
      prop(6, { ANG_ROT: num(0.5) }),
      prop(6, { ANG_ROT: num(Number.NaN) }),
    ],
    fields: [
      field("Conditional", "LOCAL_AXIS_2", [30, 40, 1], [0, 1, 0, 1, 0, 0, 0, 0, 1]),
      field("Elemental", "LOCAL_AXIS_2", [1, 2, 3, 5, 2], [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1]),
    ],
  });
  const base = checkAxes(m, {}, "elements only");
  // Cell 1: given (1,0,0) parallel to +x -> fallback default, NOT unresolvable.
  // Cell 2: given (0,0,1) on +z beam -> alias/parallel -> fallback default.
  // Cell 3: given (0,1,0), beam +z -> z = x*y = z? x=(0,0,1) cross y=(0,1,0)=(-1,0,0), y re-orthogonalized.
  // Cell 7 has duplicate node 1 (zero length); quadratic cells include one
  // NaN-coordinate endpoint and one zero-length segment, both unresolvable.
  assert.equal(base.unresolvable, 3);
  assert.equal(base.order.length, 7);
  assert.equal(base.order[0].block, m.blocks[0]);
  assert.equal(base.order[0].index, 0);

  const withConditions = checkAxes(m, { includeConditions: true }, "with conditions");
  assert.equal(withConditions.order.length, 9);
  assert.equal(withConditions.unresolvable, 3);
  // Conditional LOCAL_AXIS_2 drives Conditions and Geometries; Elemental row 30 ignored.
  checkAxes(
    model({
      nodeCount: 3,
      coords: [0, 0, 0, 1, 0, 0, 0, 1, 0],
      blocks: [block("Conditions", 3, [1], [1, 2], 2, 1)],
      fields: [
        field("Elemental", "LOCAL_AXIS_2", [1], [0, 0, 1]),
        field("Conditional", "LOCAL_AXIS_2", [1], [0, 0, 1]),
      ],
    }),
    { includeConditions: true },
    "conditional axis field"
  );
  // LOCAL_AXIS_2 wrong component count and non-finite components fall back default.
  checkAxes(
    model({
      nodeCount: 2,
      coords: [0, 0, 0, 1, 0, 0],
      blocks: [block("Elements", 3, [1], [1, 2], 2, 1)],
      fields: [
        field("Elemental", "LOCAL_AXIS_2", [1], [1, 0, 0], 2),
        field("Conditional", "LOCAL_AXIS_2", [1], [0, 1, 0], 3),
      ],
    }),
    {},
    "wrong axis field components"
  );
  checkAxes(
    model({
      nodeCount: 2,
      coords: [0, 0, 0, 1, 0, 0],
      blocks: [block("Elements", 3, [1], [1, 2], 2, 1)],
      fields: [field("Elemental", "LOCAL_AXIS_2", [1], [Number.NaN, 0, 0, 0, Number.POSITIVE_INFINITY, 0, 0, 0, 0])],
    }),
    {},
    "nonfinite axis field"
  );
  // Custom coordOf falls back to TS path.
  const coordOf = (id: number): readonly [number, number, number] | undefined =>
    id === 1 ? [0, 0, 0] : id === 2 ? [0, 0, 5] : undefined;
  checkAxes(
    model({
      nodeCount: 2,
      coords: [0, 0, 0, 1, 0, 0],
      blocks: [block("Elements", 3, [1], [1, 2], 2, 1, [1])],
      properties: [prop(1, { ANG_ROT: num(0.7) })],
    }),
    { coordOf },
    "coordOf fallback"
  );
});

test("beamLocalAxes WASM matches TS for skips, short/duplicate arrays, stride, order mapping and malformed input", opts, () => {
  // Short node/coord arrays, missing endpoints, duplicate node ids, negative
  // and zero strides, duplicate ANG_ROT sets/field rows, short entity arrays.
  checkAxes(
    model({
      nodeCount: 5,
      nodeIds: [1, 2, 3],
      coords: [0, 0, 0, 1, 0],
      blocks: [
        block("Elements", 3, [1, 2], [1, 2, 3, 1], 2, 2, [1, 2]),
        block("Elements", 3, [3], [1, 2, 3, 4], 0, 2, [1]),
        block("Elements", 3, [-2, -1], [1, 2], -1, 2),
      ],
      fields: [field("Elemental", "LOCAL_AXIS_2", [1, 1, 2], [0, 1, 0, 1, 0, 0])],
      properties: [
        prop(1, { ANG_ROT: num(0.4) }),
        prop(1, { ANG_ROT: num(1.1) }),
        prop(2, { ANG_ROT: num(Number.POSITIVE_INFINITY) }),
      ],
    }),
    {},
    "malformed arrays and duplicates"
  );
  // Duplicate node ids resolve last row; -0 and infinities are invalid frames.
  checkAxes(
    model({
      nodeCount: 6,
      nodeIds: [1, 2, 3, 4, 2, 5],
      coords: [
        0, 0, 0,
        1, 0, 0,
        2, 0, 0,
        0, 1, 0,
        0, 2, 0,
        Number.POSITIVE_INFINITY, 0, 0,
      ],
      blocks: [
        block("Elements", 3, [1, 2, 3, 4, 5], [1, 2, 4, 5, 5, 3, 3, 6, 1, 1], 2, 5),
      ],
    }),
    {},
    "duplicate nodes and non-finite endpoints"
  );
  // Empty blocks, no line blocks, properties with non-numeric ANG_ROT.
  checkAxes(model({ nodeCount: 0, coords: [], blocks: [] }), {}, "empty");
  checkAxes(
    model({
      nodeCount: 2,
      coords: [0, 0, 0, 1, 0, 0],
      blocks: [block("Elements", 5, [1], [1, 2], 2, 1)],
      properties: [prop(1, { ANG_ROT: str("0.5") })],
    }),
    { includeConditions: true },
    "non-number ANG_ROT and no line blocks"
  );
});
