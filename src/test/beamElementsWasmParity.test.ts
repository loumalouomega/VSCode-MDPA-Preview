import { test } from "node:test";
import assert from "node:assert/strict";
import {
  beamStats,
  beamStatsTs,
  defaultBeamRadius,
  defaultBeamRadiusTs,
  type BeamStats,
} from "../parser/beamElementsHost";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import type { PropertySet } from "../parser/propertiesParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() &&
  !!loadMdpaWasm()?.WasmBeamStats &&
  !!loadMdpaWasm()?.WasmDefaultBeamRadius;
const opts = {
  skip: available ? false : "mdpa-core WASM with beam kernels not built",
};

function equalNumber(a: number, b: number, where: string): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= 1e-12 * scale, `${where}: ${a} vs ${b}`);
}

function compareStats(got: BeamStats, want: BeamStats, label: string): void {
  for (const key of ["blocks", "cells", "withSection", "elementsWithSection"] as const) {
    assert.equal(got[key], want[key], `${label}: ${key}`);
  }
  equalNumber(got.radiusMin, want.radiusMin, `${label}: radiusMin`);
  equalNumber(got.radiusMax, want.radiusMax, `${label}: radiusMax`);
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
      ids: Array.from(b.entityIds),
      conn: Array.from(b.connectivity),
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

function checkStats(m: MdpaModel, label: string): BeamStats {
  const before = snapshot(m);
  const got = beamStats(m);
  const want = beamStatsTs(m);
  compareStats(got, want, label);
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

function checkRadius(m: MdpaModel, label: string): number {
  const before = snapshot(m);
  const got = defaultBeamRadius(m);
  const want = defaultBeamRadiusTs(m);
  equalNumber(got, want, label);
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

function prop(id: number, value: unknown): PropertySet {
  return {
    id,
    variables: {
      CROSS_AREA:
        value === undefined
          ? { kind: "string", value: "nope" }
          : { kind: "number", value: value as number },
    },
    tables: [],
  };
}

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

test("beamStats WASM matches TS for property/field precedence, invalid areas, line block filtering and array edge cases", opts, () => {
  const base = model({
    blocks: [
      block("Elements", 3, [1, 2, 3], [1, 2], 2, 3, [1, 2, 3]),
      block("Conditions", 21, [4, 5], [1, 2], 2, 2, [1]),
      block("Geometries", 5, [9], [1, 2], 2, 1, [1]),
      block("Elements", 12, [10], [1, 2], 2, 1, [1]),
    ],
    fields: [
      field("Conditional", "CROSS_AREA", [1, 2], [0.5, 0.04]),
      field("Elemental", "CROSS_AREA", [1, 2, 2, 4], [0.01, 0.02, 0.03, Number.NaN]),
    ],
    properties: [prop(1, 0.0201), prop(2, 0), prop(3, -2)],
  });
  const stats = checkStats(base, "mixed precedence");
  assert.equal(stats.blocks, 2);
  assert.equal(stats.cells, 5);
  // Property 1 wins on cells 1/4/5; property 2 (0) falls to field; property 3 (-2) falls to field.
  assert.equal(stats.withSection, 3);
  assert.equal(stats.elementsWithSection, 2);

  // Elemental preference over Conditional and vector/unrelated fields ignored.
  const pref = model({
    blocks: [block("Elements", 3, [1, 2], [1, 2], 2, 2, [7])],
    fields: [
      field("Conditional", "CROSS_AREA", [1, 2], [9, 9]),
      field("Elemental", "CROSS_AREA", [1, 2], [0.04, 4], 1),
      field("Elemental", "CROSS_AREA_OTHER", [1, 2], [99, 99]),
    ],
    properties: [prop(7, undefined)],
  });
  checkStats(pref, "elemental preference");
  const vector = model({
    blocks: [block("Elements", 3, [1, 2], [1, 2], 2, 2)],
    fields: [field("Elemental", "CROSS_AREA", [1, 2], [1, 2, 3, 4, 5, 6], 3)],
  });
  const vout = checkStats(vector, "vector CROSS_AREA ignored");
  assert.equal(vout.withSection, 0);

  // Short field/entity/property arrays, duplicate field ids last wins, negative ids,
  // missing properties and count exceeding entityIds/connectivity lengths.
  checkStats(
    model({
      nodeCount: 4,
      blocks: [
        block("Elements", 3, [1, 2], [1, 2], 2, 5, [1, 2]),
        block("Conditions", 21, [-2, -1], [1, 2], 2, 2),
      ],
      fields: [field("Elemental", "CROSS_AREA", [1, 2, 1, -2], [0.01, 0.02, 0.03])],
      properties: [prop(1, Number.NaN), prop(2, 0.09)],
    }),
    "short arrays and duplicates"
  );

  // Huge/invalid property values and fallback when propertyIds is absent/empty.
  const propEdge = model({
    blocks: [
      block("Elements", 3, [1, 2], [1, 2], 2, 2, [1]),
      block("Elements", 3, [3], [1, 2], 2, 1),
    ],
    fields: [field("Elemental", "CROSS_AREA", [1, 2, 3], [0.5, Number.POSITIVE_INFINITY, -1])],
    properties: [prop(1, 0.0201)],
  });
  checkStats(propEdge, "property edge/fallback");

  // No line blocks / no section sources / non-finite field values.
  checkStats(
    model({ blocks: [block("Elements", 5, [1], [1, 2], 2, 1)], fields: [field("Elemental", "CROSS_AREA", [1], [1])] }),
    "no line blocks"
  );
  checkStats(
    model({
      blocks: [block("Elements", 3, [1, 2], [1, 2], 2, 2)],
      fields: [field("Elemental", "CROSS_AREA", [1, 2], [NaN, Infinity])],
    }),
    "no usable section"
  );
  // Duplicate property ids: last property set wins in the wrapper map.
  checkStats(
    model({
      blocks: [block("Elements", 3, [1], [1, 2], 2, 1, [1])],
      properties: [prop(1, 0.01), prop(1, 0.09)],
    }),
    "duplicate property id"
  );
});

test("defaultBeamRadius WASM matches TS for lengths, block kinds, quadratic edges, stride, skips, duplicate nodes and fallbacks", opts, () => {
  const coords = [
    0, 0, 0,
    3, 4, 0,
    0, 0, 2,
    10, 10, 10,
    2, 0, 0,
  ];
  const m = model({
    nodeCount: 5,
    coords,
    blocks: [
      // Elements frame + conditions + geometries: all line blocks measured.
      block("Elements", 3, [1], [1, 2], 2, 1),
      block("Elements", 21, [2, 3], [2, 1, 1, 3], 2, 2),
      block("Conditions", 3, [4], [1, 3], 2, 1),
      block("Geometries", 3, [5], [3, 99], 2, 1),
      block("Elements", 5, [6], [1, 2], 2, 1),
    ],
  });
  const r = checkRadius(m, "mixed line blocks");
  // Lengths [5, 5, 2, 2, skipped missing] -> sorted [2,2,5,5], upper median 5 => 0.25.
  equalNumber(r, 5 / 20, "median upper middle");

  // Stride 3 reads connectivity[i*stride] and +1 (drops trailing entries).
  checkRadius(
    model({
      nodeCount: 3,
      coords: [0, 0, 0, 2, 0, 0, 2, 2, 0],
      blocks: [block("Elements", 3, [1, 2], [1, 2, 3, 2, 3, 1], 3, 2)],
    }),
    "stride 3"
  );
  // Zero-length, missing endpoints and missing nodes are skipped; empty model falls back.
  const zero = checkRadius(
    model({
      nodeCount: 2,
      coords: [0, 0, 0, 0, 0, 0],
      blocks: [block("Elements", 3, [1], [1, 2], 2, 1)],
    }),
    "zero length fallback"
  );
  assert.ok(Number.isFinite(zero) && zero > 0);
  for (const bad of [
    model({ nodeCount: 4, blocks: [block("Elements", 3, [1], [1, 99], 2, 1)] }),
    model({ nodeCount: 0, coords: [], blocks: [] }),
    model({
      nodeCount: 2,
      fields: [],
      blocks: [],
      coords: [0, 0, 0, 1, 0, 0],
    }),
  ]) {
    const v = checkRadius(bad, "fallback");
    assert.ok(Number.isFinite(v) && v > 0);
  }
  // Non-finite bounds use fallback 1.
  const nonFinite = { ...model({ nodeCount: 2, blocks: [block("Elements", 3, [1], [1, 2], 2, 1)] }) };
  nonFinite.bounds = { min: [NaN, 0, 0], max: [1, 1, 1] };
  checkRadius(nonFinite, "non-finite bounds");

  // Duplicate node ids: last coordinate row wins.
  checkRadius(
    model({
      nodeCount: 4,
      nodeIds: [1, 2, 3, 1],
      coords: [0, 0, 0, 1, 0, 0, 0, 1, 0, 9, 9, 9],
      blocks: [block("Elements", 3, [1], [1, 2], 2, 1)],
    }),
    "duplicate node ids"
  );
  // Short coords/connectivity/style malformed strides fall back to TS shapes.
  const malformed = model({
    nodeCount: 3,
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    blocks: [block("Elements", 3, [1], [1, 2], -1, 1)],
  });
  checkRadius(malformed, "malformed stride");
});

test("beam kernels match TS refusal/empty kinds and leave inputs untouched", opts, () => {
  const empty = model({ nodeCount: 0, coords: [], blocks: [] });
  checkStats(empty, "empty beam stats");
  checkRadius(empty, "empty radius");
  // Field values short/extra and field ids duplicates.
  checkStats(
    model({
      nodeCount: 2,
      blocks: [block("Elements", 3, [1, 2, 3], [1, 2], 2, 3)],
      fields: [field("Elemental", "CROSS_AREA", [1, 2, 1], [0.04])],
    }),
    "short field values"
  );
  checkStats(
    model({
      nodeCount: 2,
      blocks: [block("Elements", 3, [1, 2], [1, 2], 2, 2)],
      fields: [field("Elemental", "CROSS_AREA", [1, 2], [0.04, 0.09, 0.16])],
    }),
    "extra field values"
  );
});
