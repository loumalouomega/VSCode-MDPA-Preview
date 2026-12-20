import { test } from "node:test";
import assert from "node:assert/strict";
import {
  explodeExpand,
  explodeExpandTs,
  type ExplodeResult,
  type ExplodeSpec,
} from "../parser/render/explodeDisplayHost";
import type { MdpaModel, SubModelPart } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmExplode;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmExplode not built",
};

function equalNumber(a: number, b: number, where: string): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= 1e-5 * scale, `${where}: ${a} vs ${b}`);
}

function part(name: string, elementIds: number[], conditionIds: number[] = [], geometryIds: number[] = []): SubModelPart {
  return {
    name,
    path: name,
    nodeIds: new Int32Array(0),
    elementIds: Int32Array.from(elementIds),
    conditionIds: Int32Array.from(conditionIds),
    geometryIds: Int32Array.from(geometryIds),
    constraintIds: new Int32Array(0),
    children: [],
  };
}

function snapshot(m: MdpaModel): string {
  return JSON.stringify({
    nodeCount: m.nodeCount,
    nodeIds: Array.from(m.nodeIds),
    coords: Array.from(m.coords),
    blocks: m.blocks.map((b) => ({
      kind: b.kind,
      name: b.name,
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
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
    })),
  });
}

function compare(got: ExplodeResult, want: ExplodeResult, label: string): void {
  assert.equal(got.parts, want.parts, `${label}: parts`);
  equalNumber(got.separation, want.separation, `${label}: separation`);
  assert.equal(got.nodeStride, want.nodeStride, `${label}: nodeStride`);
  assert.deepEqual(got.diagnostics, want.diagnostics, `${label}: diagnostics`);
  assert.equal(got.model.nodeCount, want.model.nodeCount, `${label}: nodeCount`);
  assert.equal(got.model.nodeIds.length, want.model.nodeIds.length, `${label}: nodeIds length`);
  assert.equal(got.model.coords.length, want.model.coords.length, `${label}: coords length`);
  for (let i = 0; i < want.model.nodeIds.length; i++) {
    assert.equal(got.model.nodeIds[i], want.model.nodeIds[i], `${label}: nodeIds[${i}]`);
  }
  for (let i = 0; i < want.model.coords.length; i++) {
    equalNumber(got.model.coords[i], want.model.coords[i], `${label}: coords[${i}]`);
  }
  for (let a = 0; a < 3; a++) {
    equalNumber(got.model.bounds.min[a], want.model.bounds.min[a], `${label}: min[${a}]`);
    equalNumber(got.model.bounds.max[a], want.model.bounds.max[a], `${label}: max[${a}]`);
  }
  assert.equal(got.model.blocks.length, want.model.blocks.length, `${label}: block count`);
  for (let bi = 0; bi < want.model.blocks.length; bi++) {
    const g = got.model.blocks[bi];
    const w = want.model.blocks[bi];
    assert.equal(g.kind, w.kind, `${label}: block[${bi}].kind`);
    assert.equal(g.name, w.name, `${label}: block[${bi}].name`);
    assert.deepEqual(Array.from(g.entityIds), Array.from(w.entityIds), `${label}: block[${bi}].entityIds`);
    assert.deepEqual(Array.from(g.connectivity), Array.from(w.connectivity), `${label}: block[${bi}].connectivity`);
    assert.deepEqual(g.propertyIds ? Array.from(g.propertyIds) : undefined, w.propertyIds ? Array.from(w.propertyIds) : undefined, `${label}: block[${bi}].propertyIds`);
  }
  assert.equal(got.model.fields.length, want.model.fields.length, `${label}: field count`);
  for (let fi = 0; fi < want.model.fields.length; fi++) {
    const g = got.model.fields[fi];
    const w = want.model.fields[fi];
    assert.equal(g.kind, w.kind, `${label}: field[${fi}].kind`);
    assert.equal(g.variable, w.variable, `${label}: field[${fi}].variable`);
    if (g.kind !== "Nodal") {
      assert.equal(g, w, `${label}: non-nodal field identity`);
      continue;
    }
    assert.deepEqual(Array.from(g.ids), Array.from(w.ids), `${label}: field[${fi}].ids`);
    assert.equal(g.values.length, w.values.length, `${label}: field[${fi}].values length`);
    for (let i = 0; i < w.values.length; i++) {
      equalNumber(g.values[i], w.values[i], `${label}: field[${fi}].values[${i}]`);
    }
    assert.deepEqual(g.fixed ? Array.from(g.fixed) : undefined, w.fixed ? Array.from(w.fixed) : undefined, `${label}: field[${fi}].fixed`);
  }
  for (let i = 1; i < got.model.nodeIds.length; i += Math.max(1, Math.floor(got.model.nodeIds.length / 97))) {
    const id = got.model.nodeIds[i];
    assert.equal(got.sourceNodeId(id), want.sourceNodeId(id), `${label}: sourceNodeId`);
  }
  const entitySample = want.model.blocks[0]?.entityIds[0];
  if (entitySample !== undefined) assert.equal(got.sourceEntityId(entitySample), want.sourceEntityId(entitySample), `${label}: sourceEntityId`);
}

function check(m: MdpaModel, spec: ExplodeSpec, label: string): ExplodeResult {
  const before = snapshot(m);
  const got = explodeExpand(m, spec);
  const want = explodeExpandTs(m, spec);
  compare(got, want, label);
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

function stripModel(extraParts = false): MdpaModel {
  const coords = Float32Array.from([
    0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0,
    2, 0, 0, 2, 1, 0, 3, 0, 0, 3, 1, 0,
  ]);
  const nodeIds = Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const parts = [part("A", [1]), part("B", [2]), part("C", [3])];
  if (extraParts) {
    parts.push(part("A2", [1, 2])); // duplicate entity listing: first part wins
    parts.push(part("Empty", []));
  }
  return {
    nodeCount: 8,
    nodeIds,
    coords,
    blocks: [
      {
        kind: "Elements",
        name: "Q",
        vtkCellType: 9,
        count: 3,
        stride: 4,
        entityIds: Int32Array.from([1, 2, 3]),
        propertyIds: new Int32Array([1, 1, 1]),
        connectivity: Int32Array.from([1, 3, 4, 2, 3, 5, 6, 4, 5, 7, 8, 6]),
      },
      {
        kind: "Conditions",
        name: "L",
        vtkCellType: 3,
        count: 1,
        stride: 2,
        entityIds: Int32Array.from([10]),
        connectivity: Int32Array.from([1, 2]),
      },
      {
        kind: "Geometries",
        name: "G",
        vtkCellType: 1,
        count: 1,
        stride: 1,
        entityIds: Int32Array.from([20]),
        connectivity: Int32Array.from([1]),
      },
    ],
    subModelParts: parts,
    meta: [],
    diagnostics: [],
    is3D: false,
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: nodeIds.slice(),
        values: Float64Array.from([0, 0, 1, 1, 2, 2, 3, 3]),
        fixed: Uint8Array.from([1, 0, 1, 0, 1, 0, 1, 0]),
      },
      {
        kind: "Nodal",
        variable: "V",
        components: 3,
        ids: nodeIds.slice(),
        values: Float64Array.from({ length: 24 }, (_, i) => i * 0.5),
      },
      {
        kind: "Elemental",
        variable: "CELL",
        components: 1,
        ids: Int32Array.from([1, 2, 3]),
        values: Float64Array.from([5, 6, 7]),
      },
    ],
    bounds: { min: [0, 0, 0], max: [3, 1, 0] },
  };
}

test("explodeExpand WASM matches TS for strips, first-part precedence, unassigned cells, fields, conditions/geometries and axes", opts, () => {
  // Add condition/geometry parts to exercise all three id spaces and unassigned cells.
  const m = stripModel(true);
  m.subModelParts = [part("A", [1], [10], [20]), part("B", [2]), part("C", [3])];
  const base = check(m, { factor: 1 }, "mixed kinds and duplicate parts");
  assert.equal(base.parts, 3);
  check(m, { factor: 1, axis: "x" }, "axis x");
  check(m, { factor: 1, axis: "y" }, "axis y");
  check(m, { factor: 1, axis: "z" }, "axis z");
  check(m, { factor: 2.5 }, "factor 2.5");
  check(m, { factor: 0 }, "factor 0 identity");
  check({ ...m, subModelParts: [] }, { factor: 1 }, "no parts identity");
  check({ ...m, blocks: [] }, { factor: 1 }, "no cell blocks identity");
  // Invalid factors throw the same message.
  for (const factor of [-1, 6, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => explodeExpand(m, { factor }), /factor must be between/);
    assert.throws(() => explodeExpandTs(m, { factor }), /factor must be between/);
  }
});

test("explodeExpand WASM matches TS for separation diagnostics, shared-node variants, malformed arrays and many-part fallback", opts, () => {
  const shared = stripModel(false);
  // Identical boxes for two parts: equal centres cannot be separated.
  const twoSame: MdpaModel = {
    ...shared,
    blocks: [
      {
        ...shared.blocks[0],
        count: 2,
        entityIds: Int32Array.from([1, 2]),
        propertyIds: new Int32Array([1, 1]),
        connectivity: Int32Array.from([1, 3, 4, 2, 1, 3, 4, 2]),
      },
    ],
    subModelParts: [part("A", [1]), part("B", [2])],
  };
  const diag = check(twoSame, { factor: 1 }, "overlapping parts diagnostic");
  assert.ok(diag.diagnostics.some((d) => d.includes("share a centre")));
  const diagAxis = check(twoSame, { factor: 1, axis: "y" }, "overlap axis diagnostic");
  assert.ok(diagAxis.diagnostics.some((d) => d.includes("along the chosen axis")));
  // Malformed short arrays fall back to TS and still match.
  const m = stripModel(false);
  check({ ...m, nodeIds: m.nodeIds.subarray(0, 3) }, { factor: 1 }, "short nodeIds fallback");
  check({ ...m, coords: m.coords.subarray(0, 9) }, { factor: 1 }, "short coords fallback");
  // More than 63 top parts falls back to the TS path.
  const many = stripModel(false);
  many.subModelParts = Array.from({ length: 64 }, (_, i) => part(`P${i}`, i === 0 ? [1] : []));
  check(many, { factor: 1 }, "many parts fallback");
});
