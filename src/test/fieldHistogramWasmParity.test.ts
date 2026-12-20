import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeFieldHistogram,
  computeFieldHistogramTs,
  outsideCounts,
  valueFraction,
  type FieldComponent,
  type FieldHistogram,
} from "../parser/fieldHistogramHost";
import type { FieldData } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmFieldHistogram;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmFieldHistogram not built",
};

function compare(
  got: FieldHistogram,
  want: FieldHistogram,
  label: string
): void {
  assert.equal(got.total, want.total, `${label}: total`);
  assert.equal(got.gaps, want.gaps, `${label}: gaps`);
  assert.equal(got.counts.length, want.counts.length, `${label}: counts length`);
  assert.equal(got.edges.length, want.edges.length, `${label}: edges length`);
  for (let i = 0; i < want.counts.length; i++) {
    assert.equal(got.counts[i], want.counts[i], `${label}: counts[${i}]`);
  }
  for (let i = 0; i < want.edges.length; i++) {
    const g = got.edges[i];
    const w = want.edges[i];
    if (Number.isNaN(g) && Number.isNaN(w)) continue;
    if (g === w) continue;
    const scale = Math.max(1, Math.abs(g), Math.abs(w));
    assert.ok(Math.abs(g - w) <= 1e-14 * scale, `${label}: edges[${i}] ${g} vs ${w}`);
  }
  for (const key of ["min", "max"] as const) {
    const g = got[key];
    const w = want[key];
    if (Number.isNaN(g) && Number.isNaN(w)) continue;
    if (g === w) continue;
    const scale = Math.max(1, Math.abs(g), Math.abs(w));
    assert.ok(Math.abs(g - w) <= 1e-14 * scale, `${label}: ${key} ${g} vs ${w}`);
  }
}

function check(
  field: FieldData,
  component: FieldComponent,
  bins: number | undefined,
  label: string
): FieldHistogram {
  const beforeIds = Array.from(field.ids);
  const beforeValues = Array.from(field.values);
  const got =
    bins === undefined
      ? computeFieldHistogram(field, component)
      : computeFieldHistogram(field, component, bins);
  const want =
    bins === undefined
      ? computeFieldHistogramTs(field, component)
      : computeFieldHistogramTs(field, component, bins);
  compare(got, want, label);
  assert.deepStrictEqual(Array.from(field.ids), beforeIds, `${label}: ids mutated`);
  assert.deepStrictEqual(Array.from(field.values), beforeValues, `${label}: values mutated`);
  return got;
}

function field(
  components: number,
  ids: number[],
  values: number[],
  extra: Partial<FieldData> = {}
): FieldData {
  return {
    kind: "Nodal",
    variable: "F",
    components,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
    ...extra,
  };
}

test("field histogram WASM matches TS for scalar/vector components, magnitudes, gaps and bin clamps", opts, () => {
  const scalar = field(1, [1, 2, 3, 4, 5, 6, 7], [
    0, 5, 0, 10, Number.NaN, Number.POSITIVE_INFINITY, -2.5,
  ]);
  for (const bins of [undefined, 1, 2, 10, 40, 200, 0, -5, 2.7, NaN, Infinity, -Infinity]) {
    check(scalar, "mag", bins, `scalar bins=${String(bins)}`);
    check(scalar, 0, bins, `scalar component bins=${String(bins)}`);
  }
  // Skewed values hit first/last bin clamps.
  const skewed = field(1, [1, 2, 3, 4], [0, 0, 0, 10]);
  const h = check(skewed, "mag", 10, "skewed");
  assert.equal(h.counts[0], 3);
  assert.equal(h.counts[9], 1);

  const vec = field(3, [10, 20, 30, 40], [
    3, 4, 0,
    0, 0, 0,
    Number.NaN, 1, 2,
    -6, 8, 10,
  ]);
  for (const component of ["mag", 0, 1, 2, 3, -1, 1.5, NaN] as FieldComponent[]) {
    for (const bins of [5, 40]) {
      check(vec, component, bins, `vector component=${String(component)} bins=${bins}`);
    }
  }
  const mag = check(vec, "mag", 5, "vector magnitude");
  assert.equal(mag.total, 3);
  assert.equal(mag.gaps, 1);
  assert.equal(mag.min, 0);
  assert.equal(mag.max, Math.sqrt(200));

  // Components 0 behaves as a scalar field (the c <= 1 branch).
  const zeroComp = field(0, [1, 2, 3], [4, 9, 2]);
  check(zeroComp, "mag", 4, "components=0");
  check(zeroComp, 7, 4, "components=0 numeric component");

  // Out-of-range numeric component is a constant zero for every row, even
  // over rows whose stored values are non-finite.
  const badValues = field(2, [1, 2, 3], [Number.NaN, 1, 5, Number.NaN, 7, 8]);
  const outOfRange = check(badValues, 5, 40, "out-of-range component");
  assert.equal(outOfRange.total, 3);
  assert.equal(outOfRange.gaps, 0);
  assert.deepStrictEqual(outOfRange.edges, [0, 0]);
  assert.deepStrictEqual(outOfRange.counts, [3]);

  // Negative in-range component reads the preceding flat slot (same as TS).
  check(badValues, -1, 40, "negative component");
  check(field(2, [1, 2, 3], [1.5, 2.5, 3.5, 4.5, 5.5, 6.5]), 0.5, 40, "fractional component");
});

test("field histogram WASM matches TS for constants, empty fields, short/extra arrays and bin replacement", opts, () => {
  const constant = field(1, [1, 2, 3, 4], [5, 5, 5, 5]);
  for (const bins of [1, 40, 200]) {
    const h = check(constant, "mag", bins, `constant bins=${bins}`);
    assert.deepStrictEqual(h.counts, [4]);
    assert.deepStrictEqual(h.edges, [5, 5]);
  }

  const allBad = field(1, [1, 2, 3], [NaN, Infinity, -Infinity]);
  for (const bins of [1, 40]) {
    const h = check(allBad, "mag", bins, `all non-finite bins=${bins}`);
    assert.equal(h.total, 0);
    assert.equal(h.gaps, 3);
    assert.deepStrictEqual(h.edges, [0, 0]);
    assert.deepStrictEqual(h.counts, [0]);
  }

  const empty = field(1, [], []);
  const eh = check(empty, "mag", 40, "empty rows");
  assert.equal(eh.total, 0);
  assert.equal(eh.gaps, 0);
  assert.deepStrictEqual(eh.edges, [0, 0]);
  assert.deepStrictEqual(eh.counts, [0]);

  // Rows past the stored values count as gaps; trailing values are ignored.
  const shortScalar = field(1, [1, 2, 3, 4, 5], [1, 5, 3]);
  check(shortScalar, "mag", 4, "short scalar values");
  const extraScalar = field(1, [1, 2], [7, 8, 9, 10]);
  check(extraScalar, "mag", 4, "extra scalar values");
  const shortVec = field(3, [1, 2, 3, 4], [1, 2, 3, 4, 5]);
  check(shortVec, "mag", 4, "short vector values");
  check(shortVec, 2, 4, "short vector component");
  const extraVec = field(3, [1, 2], [1, 2, 3, 4, 5, 6, 99, 98, 97]);
  check(extraVec, "mag", 4, "extra vector values");
  check(extraVec, 1, 4, "extra vector component");

  // Large finite values with a finite span still bin without overflow.
  const large = field(1, [1, 2, 3], [-1e300, 0, 1e300]);
  check(large, "mag", 7, "large finite values");

  // Distribution helpers stay pure and unchanged.
  assert.deepStrictEqual(outsideCounts(scalarForHelpers(), "mag", 1, 3), { below: 1, above: 1 });
  assert.equal(valueFraction(0, 10, 5), 0.5);
  assert.equal(valueFraction(5, 5, 5), 0);
});

function scalarForHelpers(): FieldData {
  return field(1, [1, 2, 3, 4, 5], [0, 1, 2, 3, 10]);
}
