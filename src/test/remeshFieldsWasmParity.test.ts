import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { remapFieldsOntoRemesh, remapFieldsOntoRemeshTs } from "../parser/remeshFieldsHost";
import type { RemapFieldsResult } from "../parser/remeshFields";
import type { FieldData, MdpaDiagnostic, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { icosphere } from "./fixtures/shapes";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmRemeshFields;
const opts = { skip: available ? false : "mdpa-core WASM with WasmRemeshFields not built" };

function near(a: number, b: number, label: string, tol = 1e-8): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

const PATCH = `Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
End Elements
Begin Conditions LineCondition2D2N
1 0 1 2
End Conditions
Begin NodalData D
1 0 0.0
2 0 1.0
3 0 1.0
4 0 0.0
End NodalData
Begin ElementalData E
1 2.5
2 2.5
End ElementalData
Begin ConditionalData C
1 7.0
End ConditionalData
`;
const patch = (): MdpaModel => parseMdpa(PATCH);

function emptyTarget(source: MdpaModel): MdpaModel {
  return { ...source, fields: [] };
}

function compareRemap(
  got: RemapFieldsResult,
  want: RemapFieldsResult,
  diagGot: MdpaDiagnostic[],
  diagWant: MdpaDiagnostic[],
  label: string
): void {
  assert.deepEqual(got.transferred, want.transferred, `${label}: transferred`);
  assert.deepEqual(got.dropped, want.dropped, `${label}: dropped`);
  assert.equal(got.fixedDropped, want.fixedDropped, `${label}: fixedDropped`);
  assert.equal(got.nearestFallbacks, want.nearestFallbacks, `${label}: nearestFallbacks`);
  assert.deepEqual(diagGot, diagWant, `${label}: diagnostics`);
  assert.equal(got.model.fields.length, want.model.fields.length, `${label}: fields length`);
  for (let i = 0; i < want.model.fields.length; i++) {
    const g = got.model.fields[i];
    const w = want.model.fields[i];
    assert.equal(g.kind, w.kind, `${label}: field[${i}].kind`);
    assert.equal(g.variable, w.variable, `${label}: field[${i}].variable`);
    assert.equal(g.components, w.components, `${label}: field[${i}].components`);
    assert.equal(g.ids.length, w.ids.length, `${label}: field[${i}].ids.length`);
    assert.equal(g.values.length, w.values.length, `${label}: field[${i}].values.length`);
    for (let k = 0; k < w.ids.length; k++) assert.equal(g.ids[k], w.ids[k], `${label}: field[${i}].ids[${k}]`);
    for (let k = 0; k < w.values.length; k++) near(g.values[k], w.values[k], `${label}: field[${i}].values[${k}]`);
  }
}

async function check(target: MdpaModel, source: MdpaModel, label: string): Promise<RemapFieldsResult> {
  const targetBefore = JSON.stringify(target);
  const sourceBefore = JSON.stringify(source);
  const diagGot: MdpaDiagnostic[] = [];
  const diagWant: MdpaDiagnostic[] = [];
  const got = await remapFieldsOntoRemesh(target, source, diagGot);
  const want = await remapFieldsOntoRemeshTs(target, source, diagWant);
  compareRemap(got, want, diagGot, diagWant, label);
  assert.equal(JSON.stringify(target), targetBefore, `${label}: target mutated`);
  assert.equal(JSON.stringify(source), sourceBefore, `${label}: source mutated`);
  return got;
}

function cellModel(
  vtkCellType: number,
  coords: number[][],
  connectivity: number[],
  stride: number,
  fieldComponents = 1
): MdpaModel {
  const nodeIds = Int32Array.from({ length: coords.length }, (_, i) => i + 1);
  const flat = new Float32Array(coords.length * 3);
  coords.forEach((p, i) => flat.set(p, i * 3));
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of coords) for (let a = 0; a < 3; a++) {
    if (p[a] < min[a]) min[a] = p[a];
    if (p[a] > max[a]) max[a] = p[a];
  }
  return {
    nodeCount: coords.length,
    nodeIds,
    coords: flat,
    blocks: [{ kind: "Elements", name: "Cell", vtkCellType, count: 1, stride, entityIds: Int32Array.from([1]), connectivity: Int32Array.from(connectivity) }],
    subModelParts: [],
    meta: [],
    fields: [{
      kind: "Nodal",
      variable: "F",
      components: fieldComponents,
      ids: Int32Array.from(nodeIds),
      values: Float64Array.from({ length: coords.length * fieldComponents }, (_, i) => 10 + i * 1.5 + (i % 3) * 0.25),
    }],
    diagnostics: [],
    is3D: true,
    bounds: { min, max },
  };
}

function sampleTarget(points: number[][]): MdpaModel {
  const nodeIds = Int32Array.from({ length: points.length }, (_, i) => i + 1);
  const coords = new Float32Array(points.length * 3);
  points.forEach((p, i) => coords.set(p, i * 3));
  return {
    nodeCount: points.length,
    nodeIds,
    coords,
    blocks: [],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [-1, -1, -1], max: [2, 2, 2] },
  };
}

test("remesh field WASM matches TS on an identical mesh for every field kind and fixity flags", opts, async () => {
  const source = patch();
  const r = await check(emptyTarget(source), source, "identical patch");
  assert.deepEqual(r.transferred.map((t) => t.name).sort(), ["Conditional:C", "Elemental:E", "Nodal:D"]);
  assert.equal(r.dropped.length, 0);
  assert.equal(r.fixedDropped, false);
  // Vertex snapping is bit-exact on an identical mesh.
  assert.deepEqual(r.model.fields.find((f) => f.variable === "D")!.ids, source.nodeIds);
  assert.deepEqual(r.model.fields.find((f) => f.variable === "D")!.values, source.fields.find((f) => f.variable === "D")!.values);
  assert.deepEqual(r.model.fields.find((f) => f.variable === "E")!.values, Float64Array.from([2.5, 2.5, 2.5]));
  assert.deepEqual(r.model.fields.find((f) => f.variable === "C")!.values, Float64Array.from([7]));

  const fixedSource: MdpaModel = {
    ...source,
    fields: source.fields.map((f) => f.kind === "Nodal" ? { ...f, fixed: Uint8Array.from([0, 1, 0, 0]) } : f),
  };
  const rf = await check(emptyTarget(fixedSource), fixedSource, "fixed flags");
  assert.equal(rf.fixedDropped, true);
  const zeroFixed: MdpaModel = {
    ...source,
    fields: source.fields.map((f) => f.kind === "Nodal" ? { ...f, fixed: Uint8Array.from([0, 0, 0, 0]) } : f),
  };
  const rz = await check(emptyTarget(zeroFixed), zeroFixed, "all-zero fixed flags");
  assert.equal(rz.fixedDropped, false);
});

test("remesh field WASM matches TS for field-less sources, sparse fields and nearest fallbacks", opts, async () => {
  const source = patch();
  const bare = emptyTarget(source);
  const noFields = await remapFieldsOntoRemesh(bare, bare);
  assert.equal(noFields.model, bare);
  assert.equal(noFields.transferred.length, 0);
  assert.equal(noFields.dropped.length, 0);

  // Sparse Elemental field: only element 2 carries E; nearest covered cell fills the rest.
  const sparseSource: MdpaModel = {
    ...source,
    fields: source.fields.filter((f) => f.variable !== "E").concat([{
      kind: "Elemental",
      variable: "E",
      components: 1,
      ids: Int32Array.from([2]),
      values: Float64Array.from([2.5]),
    }]),
  };
  const sparse = await check(emptyTarget(sparseSource), sparseSource, "sparse Elemental");
  assert.deepEqual(sparse.model.fields.find((f) => f.variable === "E")!.values, Float64Array.from([2.5, 2.5, 2.5]));

  // Move the target outside the source domain: nodal, elemental and conditional
  // queries take nearest fallbacks (and the Nodal branch clamps its weights).
  const shifted: MdpaModel = {
    ...emptyTarget(source),
    coords: Float32Array.from(source.coords, (v, i) => i % 3 === 0 ? v + 10 : v),
    bounds: { min: [10, 0, 0], max: [11, 1, 0] },
  };
  const far = await check(shifted, source, "shifted target nearest fallbacks");
  assert.ok(far.nearestFallbacks > 0, `expected nearest fallbacks, got ${far.nearestFallbacks}`);
  for (const f of far.model.fields) {
    assert.ok([...f.values].every(Number.isFinite), `${f.variable} has non-finite values`);
  }
});

test("remesh field WASM matches TS across cell decomposition tables and quadratic cells", opts, async () => {
  const cases: { name: string; model: MdpaModel; points: number[][] }[] = [
    { name: "tri3", model: cellModel(5, [[0, 0, 0], [1, 0, 0], [0, 1, 0]], [1, 2, 3], 3), points: [[0.2, 0.3, 0], [0.5, 0.2, 0]] },
    { name: "quad4", model: cellModel(9, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [1, 2, 3, 4], 4), points: [[0.2, 0.3, 0], [0.7, 0.6, 0]] },
    { name: "tet4", model: cellModel(10, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], [1, 2, 3, 4], 4), points: [[0.1, 0.1, 0.1], [0.2, 0.3, 0.1]] },
    { name: "pyramid5", model: cellModel(14, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, 1]], [1, 2, 3, 4, 5], 5), points: [[0.4, 0.5, 0.2], [0.5, 0.5, 0.5]] },
    { name: "wedge6", model: cellModel(13, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]], [1, 2, 3, 4, 5, 6], 6), points: [[1 / 3, 1 / 3, 0.5], [0.2, 0.2, 0.3]] },
    { name: "hex8", model: cellModel(12, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [1, 2, 3, 4, 5, 6, 7, 8], 8), points: [[0.2, 0.3, 0.4], [0.5, 0.5, 0.5]] },
    {
      name: "tri6",
      model: cellModel(22, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0]], [1, 2, 3, 4, 5, 6], 6),
      points: [[0.2, 0.2, 0], [0.3, 0.1, 0]],
    },
    {
      name: "quad8",
      model: cellModel(23, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0, 0], [1, 0.5, 0], [0.5, 1, 0], [0, 0.5, 0]], [1, 2, 3, 4, 5, 6, 7, 8], 8),
      points: [[0.3, 0.4, 0], [0.6, 0.2, 0]],
    },
    {
      name: "quad9",
      model: cellModel(28, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0, 0], [1, 0.5, 0], [0.5, 1, 0], [0, 0.5, 0], [0.5, 0.5, 0]], [1, 2, 3, 4, 5, 6, 7, 8, 9], 9),
      points: [[0.3, 0.4, 0], [0.6, 0.2, 0]],
    },
    {
      name: "tet10",
      model: cellModel(24, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0], [0, 0, 0.5], [0.5, 0, 0.5], [0, 0.5, 0.5]], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 10),
      points: [[0.1, 0.1, 0.1], [0.2, 0.2, 0.1]],
    },
    {
      name: "wedge15",
      model: cellModel(26, [
        [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1],
        [0.5, 0, 0], [0.5, 0.5, 0], [0, 0.5, 0], [0.5, 0, 1], [0.5, 0.5, 1], [0, 0.5, 1],
        [0, 0, 0.5], [1, 0, 0.5], [0, 1, 0.5],
      ], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 15),
      points: [[0.2, 0.2, 0.3], [0.25, 0.25, 0.6]],
    },
  ];
  for (const c of cases) {
    const target = sampleTarget(c.points);
    const report = await check(target, c.model, `${c.name} sampling`);
    assert.deepEqual(report.transferred.map((t) => t.name), ["Nodal:F"]);
    assert.equal(report.dropped.length, 0);
    assert.ok([...report.model.fields[0].values].every(Number.isFinite), `${c.name} finite values`);
  }

  // Surface mesh interpolated with signed triangle weights (source and target
  // on different icosphere subdivisions).
  const withZ = (m: MdpaModel): MdpaModel => ({
    ...m,
    fields: [{ kind: "Nodal", variable: "Z", components: 1, ids: m.nodeIds, values: Float64Array.from({ length: m.nodeCount }, (_, i) => m.coords[i * 3 + 2]) }],
  });
  const coarse = withZ(icosphere(1, 1));
  const fine = icosphere(1, 3);
  const surface = await check({ ...fine, fields: [] }, coarse, "icosphere surface transfer");
  assert.equal(surface.transferred.length, 1);
  assert.equal(surface.model.fields[0].ids.length, fine.nodeCount);
});

test("remesh field WASM matches TS dropped reasons and unsupported fields", opts, async () => {
  const source = patch();

  // Target has no Conditions block.
  const noConditions: MdpaModel = { ...source, blocks: source.blocks.filter((b) => b.kind !== "Conditions"), fields: [] };
  const rc = await check(noConditions, source, "target lacks Conditions");
  assert.equal(rc.dropped.length, 1);
  assert.match(rc.dropped[0].reason, /no Conditions to receive it/);

  // Target has no blocks: Nodal still maps onto target nodes, cell kinds drop.
  const nodesOnly: MdpaModel = { ...source, blocks: [], fields: [] };
  const rn = await check(nodesOnly, source, "target lacks blocks");
  assert.equal(rn.dropped.length, 2);
  assert.ok(rn.dropped.some((d) => /no cells to receive it/.test(d.reason)));
  assert.ok(rn.dropped.some((d) => /no Conditions to receive it/.test(d.reason)));

  // Unsupported field kind.
  const weird: MdpaModel = {
    ...source,
    fields: [...source.fields, { kind: "Weird" as never, variable: "W", components: 1, ids: Int32Array.from([1]), values: Float64Array.from([1]) }],
  };
  const rw = await check(emptyTarget(weird), weird, "unsupported field kind");
  assert.ok(rw.dropped.some((d) => d.name === "Weird:W" && d.reason === 'kind "Weird" has no mapping'));

  // Source field covering no cell entity id.
  const uncovered: MdpaModel = {
    ...source,
    fields: [{ kind: "Elemental", variable: "E", components: 1, ids: Int32Array.from([999]), values: Float64Array.from([1]) }],
  };
  const ru = await check(emptyTarget(uncovered), uncovered, "source covers no cell");
  assert.match(ru.dropped[0].reason, /source covers no cell with this field/);

  // Source has only 1D line conditions: no volume domain for Nodal/Elemental,
  // but the line surface still carries Conditional.
  const lineOnly: MdpaModel = {
    ...parseMdpa(`Begin Nodes
1 0 0 0
2 1 0 0
End Nodes
Begin Conditions LineCondition2D2N
1 0 1 2
End Conditions
Begin NodalData D
1 0 1
2 0 2
End NodalData
Begin ElementalData E
1 5
End ElementalData
Begin ConditionalData C
1 7
End ConditionalData
`),
  };
  const rl = await check(emptyTarget(lineOnly), lineOnly, "line-only source");
  assert.ok(rl.dropped.some((d) => d.name === "Nodal:D" && /no mappable domain cells/.test(d.reason)));
  assert.ok(rl.dropped.some((d) => d.name === "Elemental:E" && /no mappable domain cells/.test(d.reason)));
  assert.ok(rl.transferred.some((t) => t.name === "Conditional:C"));

  // Source has no Conditions at all, so a Conditional field cannot locate.
  const noSourceConditions: MdpaModel = { ...source, blocks: source.blocks.filter((b) => b.kind !== "Conditions"), fields: [source.fields.find((f) => f.kind === "Conditional")!] };
  const rsc = await check(emptyTarget(noSourceConditions), noSourceConditions, "source lacks Conditions");
  assert.match(rsc.dropped[0].reason, /source has no mappable Conditions/);

  // Sparse Nodal source: target node interpolates an uncovered source node -> NaN -> dropped.
  const sparseNodal: MdpaModel = {
    ...source,
    fields: [{ kind: "Nodal", variable: "D", components: 1, ids: Int32Array.from([1, 2]), values: Float64Array.from([1, 2]) }],
  };
  const rsn = await check(emptyTarget(sparseNodal), sparseNodal, "sparse Nodal missing coverage");
  assert.match(rsn.dropped[0].reason, /some nodes reference data the source does not cover/);

  // All target cell centroids non-finite: cell fields resolve nothing.
  const nanTarget: MdpaModel = {
    ...source,
    coords: Float32Array.from(source.coords, (v, i) => i % 3 === 1 ? NaN : v),
    fields: [],
  };
  const rnn = await check(nanTarget, source, "non-finite target centroids");
  assert.ok(rnn.dropped.some((d) => /no target cell resolved to a covered source cell/.test(d.reason)));
});

test("remesh field WASM matches TS for duplicate source fields and multi-component cell fields", opts, async () => {
  const source = patch();
  const extra: FieldData[] = [
    ...source.fields,
    { kind: "Nodal", variable: "D", components: 1, ids: Int32Array.from([1, 2, 3, 4]), values: Float64Array.from([5, 6, 7, 8]) },
    { kind: "Elemental", variable: "VEC", components: 2, ids: Int32Array.from([1, 2]), values: Float64Array.from([1, 2, 3, 4]) },
  ];
  const dupSource: MdpaModel = { ...source, fields: extra };
  const r = await check(emptyTarget(dupSource), dupSource, "duplicate Nodal and 2-component Elemental");
  assert.equal(r.transferred.filter((t) => t.name === "Nodal:D").length, 2);
  assert.deepEqual(r.model.fields.find((f) => f.variable === "VEC")!.values, Float64Array.from([1, 2, 3, 4, 1, 2]));
});
