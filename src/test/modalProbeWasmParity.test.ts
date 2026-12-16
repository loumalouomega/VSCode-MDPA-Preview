import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpaTs } from "../parser/mdpaParser";
import { loadMdpaWasm } from "../parser/mdpaWasm";
import { collectModalMass, lumpedNodalMasses, lumpedNodalMassesTs, modalMassTable, modalMassTableTs } from "../parser/modalMass";
import { probeIntegrationPointsAlongPath, probeIntegrationPointsAlongPathTs } from "../parser/pathProbe";
import type { FieldData } from "../parser/types";

const core = loadMdpaWasm();
const opts = { skip: core?.WasmModalMass && core.nearestGauss ? false : "mdpa-core modal/probe exports unavailable" };
const fixture = () => parseMdpaTs(`Begin Properties 1
DENSITY 6
End Properties
Begin Nodes
17 0 0 0
2 1 0 0
3 0 1 0
50 0 0 1
101 0 0 -1
End Nodes
Begin Elements Element3D4N
9 1 2 17 3 50
10 2 17 2 3 101
End Elements`);
const field = (x: number): FieldData => ({
  kind: "Nodal", variable: "DISPLACEMENT", components: 3,
  ids: Int32Array.of(17, 2, 50, 3, 101, 999),
  values: Float64Array.from({ length: 18 }, (_, i) => i % 3 ? 0 : x),
});

test("lumped mass order, density overrides, missing nodes, band flags and normalisation", opts, () => {
  const model = fixture();
  const reference = lumpedNodalMassesTs(model, 3);
  assert.deepEqual([...lumpedNodalMasses(model, 3).masses], [...reference.masses]);
  assert.throws(() => lumpedNodalMasses(model), /No density for element 10/);
  const modes = [1 / Math.sqrt(reference.total), 0, 3].map((x, i) => ({
    field: field(x), label: `f=${i} Hz`, frameIndex: i,
  }));
  const options = { density: 3, band: [0, 1] as [number, number] };
  const expected = modalMassTableTs(model, modes, options);
  assert.equal(expected.rows[0].normalised, true);
  assert.deepEqual(modalMassTable(model, modes, options), expected);
});

test("reduce a frame before loading the next, including reused field storage", opts, async () => {
  const model = fixture();
  const shared = field(1);
  const steps = [1, 2, 3].map((x, frameIndex) => ({
    label: String(x), frameIndex, async load() {
      shared.values.set(field(x).values);
      return { ...model, fields: [shared] };
    },
  }));
  const expected = modalMassTableTs(model, steps.map(({ label, frameIndex }) =>
    ({ label, frameIndex, field: field(Number(label)) })), { density: 3 });
  const result = await collectModalMass(steps, { density: 3 });
  assert.deepEqual(result.modes, expected.rows);
  const controller = new AbortController();
  const cancelled = await collectModalMass(steps, { density: 3 }, {
    signal: controller.signal, onProgress() { controller.abort(); },
  });
  assert.equal(cancelled.cancelled, true);
  assert.deepEqual((await collectModalMass(steps, { density: 3 })).modes, expected.rows);
});

test("nearest Gauss indices preserve ties, gaps, nonfinite values and all components", opts, () => {
  const model = fixture();
  const count = 2048;
  const coords = Float32Array.from({ length: count * 3 }, (_, i) => ((i * 13) % 103) / 103);
  coords.set([0, 0, 0, 0, 0, 0, NaN, 0, 0]);
  const values = Float64Array.from({ length: count * 3 }, (_, i) => i);
  values[2] = NaN;
  model.integrationFields = [{
    coords, values, variable: "P", components: 3, elementIds: Int32Array.from({ length: count }, (_, i) => i),
    rule: { name: "test", elemType: "Tetrahedra", pointsPerElement: 1, naturalDim: 3 },
  }];
  const params = { points: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] as [number, number, number][], samples: 501, variable: "P" };
  const result = probeIntegrationPointsAlongPath(model, params);
  assert.deepEqual(result, probeIntegrationPointsAlongPathTs(model, params));
  assert.deepEqual(result.rows[0].values, [0, 1, null]);
  assert.ok(result.uncovered > 0);
  coords.fill(NaN);
  assert.equal(probeIntegrationPointsAlongPath(model, params).covered, 0);
});
