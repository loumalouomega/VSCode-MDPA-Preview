import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { resolveSelection, RefineSelector } from "../parser/refineSelect";

// Five triangles in a strip, neighbours sharing an edge; values 0, 1, 1, 5, 9.
const strip = (values: (number | "")[]) =>
  parseMdpa(
    "Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\n4 1 1 0\n5 2 0 0\n6 2 1 0\n7 12 0 0\nEnd Nodes\n" +
      "Begin Elements Element2D3N\n1 0 1 2 3\n2 0 2 4 3\n3 0 2 5 4\n4 0 5 6 4\n5 0 5 7 6\nEnd Elements\n" +
      "Begin ElementalData E\n" +
      values.map((v, i) => (v === "" ? "" : `${i + 1} ${v}\n`)).join("") +
      "End ElementalData\n"
  );
const pick = (values: (number | "")[], extra: Partial<Extract<RefineSelector, { by: "field" }>>) => {
  const r = resolveSelection(strip(values), { by: "field", variable: "E", ...extra });
  return r.problem ?? [...r.cells.Elements].join(",");
};
const V = [0, 1, 1, 5, 9];

test("top share of cells takes every cell equal to the last one inside it", () => {
  assert.equal(pick(V, { criterion: "topPercent", value: 40 }), "4,5");
  assert.equal(pick(V, { criterion: "topPercent", value: 60 }), "2,3,4,5");
});

test("top share of the range, and above the mean by standard deviations", () => {
  assert.equal(pick(V, { criterion: "rangePercent", value: 50 }), "4,5");
  // mean 3.2, standard deviation 3.487
  assert.equal(pick(V, { criterion: "sigma", value: 1 }), "5");
  assert.equal(pick(V, { criterion: "sigma", value: 0 }), "4,5");
});

test("jumps to a neighbour; a constant field marks nothing", () => {
  assert.equal(pick(V, { criterion: "jump", value: 3 }), "3,4,5");
  for (const criterion of ["jump", "sigma", "rangePercent"] as const) {
    assert.match(pick([2, 2, 2, 2, 2], { criterion, value: 10 }), /^No Elements cell/, criterion);
  }
});

test("statistics refuse gaps unless skipped, and small cells are left alone", () => {
  const gap: (number | "")[] = [0, "", 1, 5, 9];
  assert.match(pick(gap, { criterion: "sigma", value: 0 }), /1 Elements cell\(s\) have no E value/);
  assert.equal(pick(gap, { criterion: "sigma", value: 0, skipGaps: true }), "4,5");
  assert.equal(pick(V, { compare: ">", value: 0, minSize: 2 }), "5");
});
