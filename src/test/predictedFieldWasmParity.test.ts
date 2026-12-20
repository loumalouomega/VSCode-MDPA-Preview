import { test } from "node:test";
import assert from "node:assert/strict";
import { comparePredictionModels } from "../parser/predictedFieldHost";
import { comparePredictionModelsTs, type PredictedComparison } from "../parser/predictedField";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import type { FieldData, MdpaModel } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmPredictionCompare;
const opts = { skip: available ? false : "mdpa-core WASM with WasmPredictionCompare not built" };

function near(a: number, b: number, label: string, tol = 1e-11): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function nearDeep(a: unknown, b: unknown, label: string): void {
  if (typeof a === "number" && typeof b === "number") return near(a, b, label);
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    assert.deepEqual(a, b, label);
    return;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    assert.ok(Array.isArray(a) && Array.isArray(b), `${label}: array shape`);
    assert.equal(a.length, b.length, `${label}: length`);
    for (let i = 0; i < a.length; i++) nearDeep(a[i], b[i], `${label}[${i}]`);
    return;
  }
  const ka = Object.keys(a as object).sort();
  const kb = Object.keys(b as object).sort();
  assert.deepEqual(ka, kb, `${label}: keys`);
  for (const k of ka) nearDeep((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${label}.${k}`);
}

function field(
  kind: FieldData["kind"],
  variable: string,
  components: number,
  ids: number[],
  values: number[]
): FieldData {
  return { kind, variable, components, ids: Int32Array.from(ids), values: Float64Array.from(values) };
}

function model(fieldData: FieldData, cellCount = 4): MdpaModel {
  return {
    nodeCount: 4,
    nodeIds: Int32Array.of(1, 2, 3, 4),
    coords: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1),
    blocks: cellCount > 0 ? [{
      kind: "Elements", name: "Tet4", vtkCellType: 10, count: cellCount, stride: 4,
      entityIds: Int32Array.from({ length: cellCount }, (_, i) => i + 1),
      connectivity: Int32Array.from({ length: cellCount * 4 }, (_, i) => (i % 4) + 1),
    }] : [],
    subModelParts: [],
    meta: [],
    fields: [fieldData],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

function check(
  reference: MdpaModel,
  predicted: MdpaModel,
  spec: Parameters<typeof comparePredictionModelsTs>[2],
  label: string
): PredictedComparison {
  const got = comparePredictionModels(reference, predicted, spec);
  const want = comparePredictionModelsTs(reference, predicted, spec);
  nearDeep(got, want, label);
  return got;
}

test("prediction comparison WASM matches TS for metrics, gaps, samples, limits and metadata", opts, () => {
  const ref = model(field("Nodal", "T", 3, [1, 2, 3, 4], [1, 2, 3, 4, 5, 6, 7, NaN, 9, 10, 11, 12]), 7);
  const pred = model(field("Nodal", "T_pred", 3, [1, 2, 4, 5, 2], [1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7, 8, 9.5, 20, 30, 40, 50, 60, 70]), 3);
  const base = { variable: "T", predictedVariable: "T_pred", referencePath: "/tmp/ref.mdpa", predictedPath: "/tmp/pred.vtu", predictedMeta: { convertedFromCompanionFormat: "zarr", companionWarnings: ["converted"] } };
  const r = check(ref, pred, base, "mixed");
  assert.equal(r.jsonLimit, 100);
  assert.equal(r.samples.length, 4);
  assert.equal(r.comparison.metrics?.matchedEntities, 3);
  check(ref, pred, { ...base, limit: 2 }, "limit 2");
  check(ref, pred, { ...base, limit: 0 }, "limit 0 clamped");
  check(ref, pred, { ...base, limit: 20000 }, "limit max");
  // Constant reference (R² null) and zero reference norm (relative L2 null).
  const cRef = model(field("Nodal", "C", 1, [1, 2], [5, 5]));
  const cPred = model(field("Nodal", "C_pred", 1, [1, 2], [6, 4]));
  const c = check(cRef, cPred, { variable: "C" }, "constant");
  assert.equal(c.comparison.metrics?.r2, null);
  const zRef = model(field("Nodal", "Z", 2, [1, 2], [0, 0, 0, 0]));
  const zPred = model(field("Nodal", "Z_pred", 2, [1, 2], [1, 2, 3, 4]));
  const z = check(zRef, zPred, { variable: "Z" }, "zero norm");
  assert.equal(z.comparison.metrics?.relativeL2, null);
  // No matched ids and all-nonfinite cases keep explicit reasons, no metrics.
  const noMatch = check(ref, model(field("Nodal", "T_pred", 3, [99], [1, 2, 3])), base, "no matched");
  assert.equal(noMatch.comparison.metrics, null);
  assert.equal(noMatch.comparison.comparable, false);
  const nonFinite = check(
    ref,
    model(field("Nodal", "T_pred", 3, [1], [NaN, Infinity, NaN])),
    base,
    "all nonfinite"
  );
  assert.equal(nonFinite.comparison.metrics, null);
  assert.equal(nonFinite.comparison.comparable, false);
});

test("prediction comparison WASM matches TS for Elemental/Conditional fields, duplicates and errors", opts, () => {
  const ref = model(field("Elemental", "P", 1, [1, 2, 2, 3], [1, 2, 5, 4]), 3);
  const pred = model(field("Elemental", "P_pred", 1, [1, 2, 3], [1.25, 2.5, 4]), 3);
  check(ref, pred, { variable: "P", kind: "Elemental" }, "elemental dup ref");
  const condRef = model(field("Conditional", "Q", 2, [1, 2], [1, 2, 3, 4]));
  const condPred = model(field("Conditional", "Q2", 2, [2, 1], [4, 3, 2, 1]));
  check(condRef, condPred, { variable: "Q", predictedVariable: "Q2", kind: "Conditional" }, "conditional");
  check(condRef, condPred, { variable: "Q", predictedVariable: "Q2", kind: "Conditional", limit: 1 }, "conditional limit");
  // Validation errors happen before the kernel and match TS.
  const checkThrow = (r: MdpaModel, p: MdpaModel, spec: Parameters<typeof comparePredictionModelsTs>[2], re: RegExp) => {
    assert.throws(() => comparePredictionModels(r, p, spec), re);
    assert.throws(() => comparePredictionModelsTs(r, p, spec), re);
  };
  checkThrow(ref, pred, { variable: "NOPE", kind: "Elemental" }, /Reference model has no Elemental field/);
  checkThrow(ref, pred, { variable: "P", kind: "Nodal" }, /Reference model has no Nodal field/);
  checkThrow(condRef, ref, { variable: "Q", kind: "Conditional", predictedVariable: "P" }, /Predicted model has no Conditional field/);
  const mismatch = model(field("Nodal", "T_pred", 2, [1], [1, 2]));
  const nRef = model(field("Nodal", "T", 3, [1], [1, 2, 3]));
  checkThrow(nRef, mismatch, { variable: "T", predictedVariable: "T_pred" }, /Field component mismatch/);
  const ambRef = model(field("Nodal", "A", 1, [1], [1]));
  ambRef.fields.push(field("Nodal", "A", 1, [1], [2]));
  checkThrow(ambRef, ambRef, { variable: "A" }, /ambiguous Nodal fields/);
});
