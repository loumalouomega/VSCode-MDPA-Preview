import { test } from "node:test";
import assert from "node:assert/strict";
import {
  setElementRadius,
  setElementRadiusTs,
  type RadiusMode,
  type SetElementRadiusResult,
} from "../parser/setElementRadiusHost";
import type { EntityBlock, FieldData, MdpaModel, SubModelPart } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmSetElementRadius;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmSetElementRadius not built",
};

function near(a: number, b: number, where: string): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= 1e-13 * scale, `${where}: ${a} vs ${b}`);
}

function part(name: string, ids: {
  elements?: number[];
  conditions?: number[];
  nodes?: number[];
  geometries?: number[];
}, children: SubModelPart[] = []): SubModelPart {
  return {
    name,
    path: name,
    nodeIds: Int32Array.from(ids.nodes ?? []),
    elementIds: Int32Array.from(ids.elements ?? []),
    conditionIds: Int32Array.from(ids.conditions ?? []),
    geometryIds: Int32Array.from(ids.geometries ?? []),
    constraintIds: new Int32Array(0),
    children,
  };
}

function block(
  kind: EntityBlock["kind"],
  vtkCellType: number,
  entityIds: number[],
  name = "cells"
): EntityBlock {
  return {
    kind,
    name,
    vtkCellType,
    count: entityIds.length,
    stride: 1,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(entityIds),
  };
}

function model(opts: {
  blocks?: EntityBlock[];
  fields?: FieldData[];
  parts?: SubModelPart[];
  nodes?: number;
} = {}): MdpaModel {
  const nodes = opts.nodes ?? 4;
  return {
    nodeCount: nodes,
    nodeIds: Int32Array.from({ length: nodes }, (_, i) => i + 1),
    coords: new Float32Array(nodes * 3),
    blocks: opts.blocks ?? [block("Elements", 1, [1, 2, 3, 4])],
    subModelParts: opts.parts ?? [],
    meta: [],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    fields: opts.fields ?? [],
  };
}

function radiusField(ids: number[], values: number[], extra: Partial<FieldData> = {}): FieldData {
  return {
    kind: "Elemental",
    variable: "RADIUS",
    components: 1,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
    ...extra,
  };
}

function snapshot(m: MdpaModel): string {
  return JSON.stringify({
    blocks: m.blocks.map((b) => [Array.from(b.entityIds), Array.from(b.connectivity)]),
    fields: m.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      dimensions: f.dimensions,
      provenance: f.provenance,
    })),
  });
}

function compareResult(
  got: SetElementRadiusResult,
  want: SetElementRadiusResult,
  m: MdpaModel,
  label: string
): void {
  assert.equal(got.changed, want.changed, `${label}: changed`);
  assert.equal(got.created, want.created, `${label}: created`);
  assert.equal(got.model === m, want.model === m, `${label}: model identity for noop`);
  assert.equal(got.model.fields.length, want.model.fields.length, `${label}: fields length`);
  for (let fi = 0; fi < want.model.fields.length; fi++) {
    const g = got.model.fields[fi];
    const w = want.model.fields[fi];
    assert.equal(g.kind, w.kind, `${label}: field[${fi}].kind`);
    assert.equal(g.variable, w.variable, `${label}: field[${fi}].variable`);
    assert.equal(g.components, w.components, `${label}: field[${fi}].components`);
    assert.deepStrictEqual(g.dimensions, w.dimensions, `${label}: field[${fi}].dimensions`);
    assert.deepStrictEqual(Array.from(g.ids), Array.from(w.ids), `${label}: field[${fi}].ids`);
    assert.equal(g.values.length, w.values.length, `${label}: field[${fi}].values length`);
    for (let i = 0; i < w.values.length; i++) {
      near(g.values[i], w.values[i], `${label}: field[${fi}].values[${i}]`);
    }
  }
}

function check(
  m: MdpaModel,
  value: number,
  mode: RadiusMode,
  target: string | undefined,
  label: string
): SetElementRadiusResult {
  const before = snapshot(m);
  const got = setElementRadius(m, value, mode, target);
  const want = setElementRadiusTs(m, value, mode, target);
  compareResult(got, want, m, label);
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

test("setElementRadius WASM matches TS for create/overwrite/multiply, scoped targets, sphere-only filtering and replacement", opts, () => {
  const base = model({ nodes: 4 });
  const created = check(base, 0.25, "absolute", undefined, "absolute create");
  assert.equal(created.created, true);
  assert.equal(created.changed, 4);
  assert.equal(created.model.fields[0].kind, "Elemental");

  const varied = radiusField([1, 2, 3, 4], [0.5, 0.5, 0.25, 1]);
  const multiply = check(model({ nodes: 4, fields: [varied] }), 2, "multiply", undefined, "multiply");
  assert.equal(multiply.created, false);
  assert.equal(multiply.changed, 4);

  check(model({ nodes: 4, fields: [varied] }), 0.1, "absolute", undefined, "absolute overwrite");
  check(model({ nodes: 4 }), 2, "multiply", undefined, "multiply without field");

  // Target scopes by part and subtree, including condition ids.
  const parts = [
    part("bulk", { elements: [1, 2] }),
    part("outer", { elements: [3], conditions: [4] }, [part("inner", { elements: [4] })]),
  ];
  const all = model({ nodes: 4, fields: [varied], parts });
  check(all, 0.2, "absolute", "bulk", "target bulk");
  check(all, 0.2, "multiply", "outer", "target nested outer");
  check(all, 0.2, "absolute", "inner", "target nested inner");
  check(all, 0.2, "absolute", "missing", "missing target");
  check(all, 0.2, "absolute", "", "empty target is unscoped");

  // Non-sphere blocks and sphere blocks of other kinds.
  const blocks = [
    block("Elements", 5, [1, 2, 3]),
    block("Conditions", 1, [10, 11]),
    block("Elements", 1, [20, 21]),
    block("Geometries", 1, [30]),
  ];
  const mixed = check(model({ blocks, nodes: 4 }), 0.5, "absolute", undefined, "non-sphere filtering");
  assert.equal(mixed.changed, 5);
  check(model({ blocks: [block("Elements", 5, [1, 2])], nodes: 2 }), 0.5, "absolute", undefined, "no sphere blocks");

  // Reapplying replaces rather than stacking; unrelated fields survive.
  const other: FieldData = {
    kind: "Elemental",
    variable: "T",
    components: 1,
    ids: Int32Array.from([1]),
    values: Float64Array.from([9]),
  };
  const once = model({ nodes: 4, fields: [other] });
  const r1 = setElementRadius(once, 0.5, "absolute");
  const r2 = setElementRadius(r1.model, 0.9, "absolute");
  const ref1 = setElementRadiusTs(once, 0.5, "absolute");
  const ref2 = setElementRadiusTs(ref1.model, 0.9, "absolute");
  compareResult(r1, ref1, once, "replacement once");
  compareResult(r2, ref2, r1.model, "replacement twice");
  assert.equal(r2.model.fields.filter((f) => f.variable === "RADIUS").length, 1);
  assert.ok(r2.model.fields.some((f) => f.variable === "T"));
});

test("setElementRadius WASM matches TS for sorting, duplicate/negative ids, existing RADIUS preference, field filtering and short values", opts, () => {
  // Unsorted/duplicate sphere ids across blocks and scoped duplicates: output sorted ascending.
  const blocks = [
    block("Elements", 1, [5, -2, 5, 10], "a"),
    block("Conditions", 1, [1, 10, -2], "b"),
  ];
  const created = check(model({ blocks, nodes: 4 }), 3, "absolute", undefined, "duplicate ids creation");
  assert.deepStrictEqual(Array.from(created.model.fields[0].ids), [-2, 1, 5, 10]);

  // Existing field duplicates last-wins and extra standalone values stay in output.
  const existing = radiusField([5, 1, 5, 99], [1, 2, 4, 7]);
  const mult = check(model({ blocks, nodes: 4, fields: [existing] }), 2, "multiply", undefined, "multiply duplicates");
  assert.equal(mult.changed, 2);

  const duplicatePart = [part("scope", { elements: [5, 5, 1, 1] })];
  check(model({ blocks, nodes: 4, fields: [existing], parts: duplicatePart }), 2, "multiply", "scope", "duplicate scoped ids");

  // radiusField preference: Elemental, then Conditional, then Nodal scalar; vectors ignored.
  const elemVec: FieldData = radiusField([1], [100], { components: 3 });
  const cond = radiusField([1, 2], [3, 4], { kind: "Conditional" });
  const nodal = radiusField([1, 2], [5, 6], { kind: "Nodal" });
  const pref = model({ nodes: 4, fields: [elemVec, nodal, cond] });
  const prefOut = check(pref, 2, "multiply", undefined, "radius source preference");
  // Elemental vector was ignored for value source, Conditional scalar chosen;
  // the Elemental-kind vector RADIUS survives while all same-kind scalar targets are replaced.
  assert.equal(prefOut.changed, 2);

  // Same-kind scalar candidates filtered and replaced; other kind scalar preserved.
  const scalarNodal = radiusField([7], [8], { kind: "Nodal" });
  const scalarElemA = radiusField([1], [2]);
  const scalarElemB = radiusField([2], [3]);
  const filtered = check(model({ nodes: 4, fields: [scalarNodal, scalarElemA, scalarElemB] }), 5, "absolute", undefined, "same-kind field filter");
  assert.equal(filtered.model.fields.filter((f) => f.kind === "Elemental" && f.variable === "RADIUS").length, 1);
  assert.equal(filtered.model.fields.filter((f) => f.kind === "Nodal" && f.variable === "RADIUS").length, 1);

  // Unknown RADIUS vector only: absolute creates a scalar Elemental radius and
  // the filter removes the vector same-kind field.
  const onlyVector = model({ nodes: 4, fields: [radiusField([1, 2], [3, 4, 5, 6], { components: 2 })] });
  check(onlyVector, 1.5, "absolute", undefined, "absolute with vector RADIUS present");

  // Short existing values: undefined entries become NaN in output; multiply
  // skips them for changed counting while absolute overwrites them.
  const shortExisting = radiusField([1, 2, 3, 4], [2, 3]);
  check(model({ nodes: 4, fields: [shortExisting] }), 2, "multiply", undefined, "short values multiply");
  check(model({ nodes: 4, fields: [shortExisting] }), 2, "absolute", undefined, "short values absolute");
  // Extra existing values ignored.
  check(model({ nodes: 4, fields: [radiusField([1, 2], [2, 3, 9, 10])] }), 2, "multiply", undefined, "extra values multiply");

  // Non-finite existing values still multiply/change (unlike missing).
  const weird = radiusField([1, 2, 3], [Number.NaN, Number.POSITIVE_INFINITY, -0]);
  check(model({ nodes: 4, fields: [weird] }), 2, "multiply", undefined, "non-finite existing multiply");
});

test("setElementRadius WASM matches TS for invalid values, noop identity and untouched inputs", opts, () => {
  const base = model({ nodes: 4 });
  const wonky = model({ nodes: 4, blocks: [block("Elements", 1, [1, 2])] });
  for (const value of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    check(base, value, "absolute", undefined, `invalid value ${value}`);
    check(base, value, "multiply", undefined, `invalid value multiply ${value}`);
  }
  const noop = check(wonky, NaN, "absolute", undefined, "invalid noop identity");
  assert.equal(noop.changed, 0);
});
