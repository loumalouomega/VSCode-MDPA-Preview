import test from "node:test";
import assert from "node:assert/strict";
import { computeFieldHistogram, outsideCounts, valueFraction } from "../parser/fieldHistogram";
import type { FieldData } from "../parser/types";

function nodal(values: number[], ids?: number[]): FieldData {
  const useIds = ids ?? values.map((_, i) => i + 1);
  return {
    kind: "Nodal",
    variable: "T",
    components: 1,
    ids: Int32Array.from(useIds),
    values: Float64Array.from(values),
  };
}

test("a skewed field bins into the documented shape", () => {
  const h = computeFieldHistogram(nodal([0, 0, 0, 10]), "mag", 10);
  assert.equal(h.total, 4);
  assert.equal(h.gaps, 0);
  assert.equal(h.counts.length, 10);
  assert.equal(h.counts[0], 3);
  assert.equal(h.counts[9], 1);
  assert.deepEqual([h.min, h.max], [0, 10]);
  assert.equal(h.edges.length, 11);
});

test("non-finite values are gaps, never zeros", () => {
  const h = computeFieldHistogram(nodal([1, NaN, 2, Infinity]), "mag", 2);
  assert.equal(h.total, 2);
  assert.equal(h.gaps, 2);
  assert.equal(h.counts.reduce((a, b) => a + b, 0), 2);
});

test("outside counts split below and above an inclusive window", () => {
  const f = nodal([0, 1, 2, 3, 10]);
  assert.deepEqual(outsideCounts(f, "mag", 1, 3), { below: 1, above: 1 });
  assert.deepEqual(outsideCounts(f, "mag", 0, 10), { below: 0, above: 0 });
});

test("a constant field yields one bin, not a divide-by-zero", () => {
  const h = computeFieldHistogram(nodal([5, 5, 5]), "mag", 40);
  assert.deepEqual(h.counts, [3]);
  assert.equal(valueFraction(h.min, h.max, 5), 0);
});

test("valueFraction maps the data range to 0..1", () => {
  assert.equal(valueFraction(0, 10, 0), 0);
  assert.equal(valueFraction(0, 10, 10), 1);
  assert.equal(valueFraction(0, 10, 5), 0.5);
});

test("vector magnitude bins the lengths", () => {
  const f: FieldData = {
    kind: "Nodal",
    variable: "U",
    components: 2,
    ids: Int32Array.from([1, 2]),
    values: Float64Array.from([3, 4, 0, 0]),
  };
  const h = computeFieldHistogram(f, "mag", 5);
  assert.equal(h.total, 2);
  assert.deepEqual([h.min, h.max], [0, 5]);
});
