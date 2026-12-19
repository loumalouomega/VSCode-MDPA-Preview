import { test } from "node:test";
import assert from "node:assert/strict";
import { integrateRevolved } from "../parser/revolvedIntegrateHost";
import { integrateRevolvedTs } from "../parser/revolvedIntegrate";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import type { FieldIntegral } from "../parser/fieldIntegrate";
import type { MdpaModel, SubModelPart } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmRevolvedIntegrate;
const opts = { skip: available ? false : "mdpa-core WASM with WasmRevolvedIntegrate not built" };

function near(a: number, b: number, label: string, tol = 1e-11): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function compareIntegrals(got: FieldIntegral[], want: FieldIntegral[], label: string): void {
  assert.equal(got.length, want.length, `${label} length`);
  for (let f = 0; f < want.length; f++) {
    const g = got[f];
    const w = want[f];
    assert.equal(g.variable, w.variable, `${label} variable`);
    assert.equal(g.components, w.components, `${label} components`);
    assert.equal(g.revolvedAbout, w.revolvedAbout, `${label} revolvedAbout`);
    const cmpTotals = (gt: FieldIntegral["domain"], wt: FieldIntegral["domain"], where: string) => {
      assert.equal(gt.numCells, wt.numCells, `${where} numCells`);
      assert.equal(gt.numSkipped, wt.numSkipped, `${where} numSkipped`);
      for (let k = 0; k < w.components; k++) {
        near(gt.total[k], wt.total[k], `${where} total[${k}]`);
        near(gt.mean[k], wt.mean[k], `${where} mean[${k}]`);
        near(gt.measure[k], wt.measure[k], `${where} measure[${k}]`);
      }
      assert.equal(gt.total.length, wt.total.length, `${where} total length`);
      assert.equal(gt.mean.length, wt.mean.length, `${where} mean length`);
      assert.equal(gt.measure.length, wt.measure.length, `${where} measure length`);
    };
    cmpTotals(g.domain, w.domain, `${label}/${w.variable}/domain`);
    assert.equal(g.regions.length, w.regions.length, `${label}/${w.variable}/regions length`);
    for (let r = 0; r < w.regions.length; r++) {
      assert.equal(g.regions[r].name, w.regions[r].name, `${label}/${w.variable}/region name`);
      cmpTotals(g.regions[r], w.regions[r], `${label}/${w.variable}/${w.regions[r].name}`);
    }
  }
}

function part(path: string, elements: number[], conditions: number[] = [], children: SubModelPart[] = []): SubModelPart {
  return {
    name: path.split("/").pop()!,
    path,
    nodeIds: new Int32Array(0),
    elementIds: Int32Array.from(elements),
    conditionIds: Int32Array.from(conditions),
    geometryIds: new Int32Array(0),
    constraintIds: new Int32Array(0),
    children,
  };
}

const RECT = `Begin Nodes
1 0 0 0
2 2 0 0
3 2 1.5 0
4 0 1.5 0
5 2 3 0
6 0 3 0
End Nodes
Begin Elements Element2D4N
1 0 1 2 3 4
2 0 4 3 5 6
End Elements
Begin ElementalData DENSITY
1 1.0
2 2.0
End ElementalData
Begin NodalData PHI
1 0 1.0
2 0 2.0
3 0 3.0
4 0 4.0
5 0 5.0
6 0 6.0
End NodalData
`;

async function check(
  model: MdpaModel,
  variables: string[],
  axis: unknown,
  label: string
): Promise<void> {
  const got = await integrateRevolved(model, variables, axis);
  const want = await integrateRevolvedTs(model, variables, axis);
  compareIntegrals(got, want, label);
}

test("revolved integrate WASM matches TS for quad Elements, Elemental/Nodal fields and part regions", opts, async () => {
  const model = parseMdpaTs(RECT);
  await check(model, [], "y", "all y");
  await check(model, [], "x", "all x");
  await check(model, ["DENSITY"], "y", "density");
  await check(model, [" PHI "], "y", "phi trimmed");
  model.subModelParts = [
    part("Body", [1], [], [
      part("Body/Child", [2], []),
      part("Body/Dup", [1, 2], []),
    ]),
    part("Empty", []),
    part("Body/Child", [1], []),
  ];
  await check(model, [], "y", "parts y");
  await check(model, ["DENSITY", "PHI"], "x", "parts x");
});

test("revolved integrate WASM matches TS for line Conditions, multi-component fields and gaps", opts, async () => {
  const model: MdpaModel = {
    nodeCount: 4,
    nodeIds: Int32Array.of(1, 2, 3, 4),
    coords: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 2, 0, 2, 2, 0),
    blocks: [
      {
        kind: "Conditions", name: "LineCond", vtkCellType: 3, count: 2, stride: 2,
        entityIds: Int32Array.of(10, 11), propertyIds: Int32Array.of(0, 0),
        connectivity: Int32Array.of(1, 2, 1, 3),
      },
      {
        kind: "Conditions", name: "LineCond", vtkCellType: 21, count: 1, stride: 3,
        entityIds: Int32Array.of(12), propertyIds: Int32Array.of(0),
        connectivity: Int32Array.of(1, 2, 4),
      },
    ],
    subModelParts: [part("Boundary", [10, 12], [10, 11])],
    meta: [],
    fields: [
      {
        kind: "Conditional", variable: "LOAD", components: 2,
        ids: Int32Array.of(10, 11, 12, 13),
        values: Float64Array.of(1, 2, NaN, 4, 5, 6, 7, 8),
      },
      {
        kind: "Nodal", variable: "TEMP", components: 2,
        ids: Int32Array.of(1, 2, 3, 4),
        values: Float64Array.of(10, 1, 20, NaN, 30, 3, 40, 4),
      },
    ],
    diagnostics: [], is3D: false, bounds: { min: [0, 0, 0], max: [2, 2, 0] },
  };
  await check(model, [], "y", "line y");
  await check(model, ["TEMP"], "x", "line x nodal");
  // With a quad Element of higher dimension present, only top-dimension Elements are weighted.
  const mixed = parseMdpaTs(RECT);
  mixed.blocks.push({
    kind: "Conditions", name: "EdgeCond", vtkCellType: 3, count: 1, stride: 2,
    entityIds: Int32Array.of(100, 101), propertyIds: Int32Array.of(0, 0),
    connectivity: Int32Array.of(1, 2, 2, 3),
  });
  mixed.fields.push({
    kind: "Conditional", variable: "EDGE", components: 1,
    ids: Int32Array.of(100), values: Float64Array.of(4),
  });
  await check(mixed, [], "y", "mixed dimensions");
});

test("revolved integrate WASM validates axes, planarity, crossing and volumes like TS", opts, async () => {
  const model = parseMdpaTs(RECT);
  const checkReject = async (m: MdpaModel, axis: unknown, re: RegExp): Promise<void> => {
    await assert.rejects(() => integrateRevolved(m, [], axis), re);
    await assert.rejects(() => integrateRevolvedTs(m, [], axis), re);
  };
  await checkReject(model, "z", /revolveAbout must be "x" or "y"/);
  const planar = parseMdpaTs(RECT);
  planar.coords[2] = 0.5;
  await checkReject(planar, "y", /planar xy mesh/);
  const crossing = parseMdpaTs(RECT);
  crossing.coords[0] = -1;
  await checkReject(crossing, "y", /crosses the axis of revolution/);
  const crossingX = parseMdpaTs(RECT);
  crossingX.coords[1] = -2;
  await checkReject(crossingX, "x", /revolveAbout "x": node 1 has y < 0/);
  const volume = parseMdpaTs(RECT);
  volume.blocks.push({
    kind: "Elements", name: "Tet4", vtkCellType: 10, count: 0, stride: 4,
    entityIds: new Int32Array(0), connectivity: new Int32Array(0),
  });
  await checkReject(volume, "y", /volume cells/);
});
