// Run after npm run build:tests. Includes transfers, index construction and row assembly.
import assert from "node:assert/strict";
import * as modal from "../../out/parser/modalMass.js";
import * as probe from "../../out/parser/pathProbe.js";
import { loadMdpaWasm } from "../../out/parser/mdpaWasm.js";

const n = Number(process.argv[2] ?? 1_000_000);
const nodeIds = Int32Array.from({ length: n + 3 }, (_, i) => i + 1);
const coords = new Float32Array(nodeIds.length * 3);
coords.set([0, 0, 0, 1, 0, 0, 0, 1, 0]);
const connectivity = new Int32Array(n * 4);
const points = new Float32Array(n * 3);
let seed = 42;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
for (let i = 0; i < n; i++) {
  for (let k = 0; k < 3; k++) points[3 * i + k] = random();
  connectivity.set([1, 2, 3, i + 4], i * 4);
}
coords.set(points, 9);
const model = {
  nodeCount: nodeIds.length, nodeIds, coords,
  blocks: [{ kind: "Elements", vtkCellType: 10, count: n, stride: 4, name: "Tet",
    entityIds: nodeIds.subarray(0, n), connectivity }],
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  integrationFields: [{ variable: "P", components: 1, coords: points, values: Float64Array.from(nodeIds.subarray(0, n)) }],
};
const field = { ids: nodeIds, components: 3, values: Float64Array.from(coords) };
const modes = Array.from({ length: 5 }, (_, frameIndex) => ({ field, label: "mode", frameIndex }));
const params = { points: [[0, 0, 0], [1, 1, 1]], samples: 1001, variable: "P" };
function measure(fn) {
  const start = performance.now();
  const result = fn();
  return { result, ms: performance.now() - start };
}
const core = loadMdpaWasm();
for (const [label, ts, fast, args] of [
  ["lumped", modal.lumpedNodalMassesTs, modal.lumpedNodalMasses, [model, 1]],
  ["modal", modal.modalMassTableTs, modal.modalMassTable, [model, modes, { density: 1 }]],
  ["probe", probe.probeIntegrationPointsAlongPathTs, probe.probeIntegrationPointsAlongPath, [model, params]],
]) {
  const a = measure(() => ts(...args));
  console.log(label, n, "TS ms", a.ms.toFixed(1));
  assert.ok(ts);
  assert.ok(core?.WasmModalMass && core?.nearestGauss);
  const b = measure(() => fast(...args));
  assert.deepEqual(b.result, a.result);
  console.log(label, "Wasm ms", b.ms.toFixed(1), "speedup", (a.ms / b.ms).toFixed(2));
}
