import { test } from "node:test";
import assert from "node:assert/strict";
import { transferFieldModel } from "../parser/transferField";
import { parseMdpa } from "../parser/mdpaParser";

/** Unit quads in a row, with an optional uniform nodal field or per-cell values. */
const mesh = (spans: [number, number][], opts: { nodal?: number; cells?: number[] } = {}) => {
  let nodes = "", elements = "", nodal = "", cells = "";
  spans.forEach(([a, b], i) => {
    const k = 4 * i;
    [[a, 0], [b, 0], [b, 1], [a, 1]].forEach(([x, y], j) => {
      nodes += `${k + j + 1} ${x} ${y} 0\n`;
      if (opts.nodal !== undefined) nodal += `${k + j + 1} 0 ${opts.nodal}\n`;
    });
    elements += `${i + 1} 0 ${k + 1} ${k + 2} ${k + 3} ${k + 4}\n`;
    if (opts.cells) cells += `${i + 1} ${opts.cells[i]}\n`;
  });
  return parseMdpa(
    `Begin Nodes\n${nodes}End Nodes\nBegin Elements Element2D4N\n${elements}End Elements\n` +
      (nodal ? `Begin NodalData T\n${nodal}End NodalData\n` : "") +
      (cells ? `Begin ElementalData Q\n${cells}End ElementalData\n` : "")
  );
};
const field = (r: Awaited<ReturnType<typeof transferFieldModel>>, name: string) => {
  const f = r.model.fields.find((x) => x.variable === name)!;
  return { ids: Array.from(f.ids), values: Array.from(f.values, (v) => +v.toFixed(2)) };
};

test("values are averaged over the covered part, and uncovered cells have none", async () => {
  const target = mesh([[0, 1], [2, 3]]);
  const source = mesh([[0, 0.125], [0.125, 0.875]], { cells: [4, 100] });
  const r = await transferFieldModel(target, source);
  assert.deepEqual(field(r, "Q"), { ids: [1], values: [86.29] });
  assert.equal(r.report[0].preserve, "range");
  assert.equal(r.report[0].uncovered, 1);
  assert.deepEqual([r.report[0].sourceMin, r.report[0].sourceMax], [4, 100]);
  const filled = await transferFieldModel(target, source, { fill: -1 });
  assert.deepEqual(field(filled, "Q"), { ids: [1, 2], values: [86.29, -1] });

  // MEDCoupling documented case (item 139): values 4 and 100 with overlaps 0.125 and 0.75
  // give 75.5 in total-preserving mode beside 86.29 in range-preserving mode.
  const total = await transferFieldModel(target, source, { preserve: "total" });
  assert.deepEqual(field(total, "Q"), { ids: [1], values: [75.5] });
  assert.equal(total.report[0].preserve, "total");
  assert.ok(Math.abs(total.report[0].sourceTotal - 75.5) < 1e-6);
  assert.ok(Math.abs(total.report[0].targetTotal - 75.5) < 1e-6);
});

test("suggestTransferPreserve only hints for source-like names without deciding", async () => {
  const { suggestTransferPreserve } = await import("../parser/transferField");
  assert.equal(suggestTransferPreserve("HEAT_SOURCE"), "total");
  assert.equal(suggestTransferPreserve("MASS"), "total");
  assert.equal(suggestTransferPreserve("TEMPERATURE"), undefined);
});

test("a uniform nodal field stays uniform on a partly overlapping mesh", async () => {
  const r = await transferFieldModel(mesh([[0, 1], [1, 2], [3, 4]]), mesh([[0, 1]], { nodal: 5 }));
  const f = field(r, "T");
  assert.ok(f.values.every((v) => v === 5), String(f.values));
  assert.equal(r.report[0].uncovered, 12 - f.ids.length);
  assert.ok(f.ids.length > 0 && f.ids.length < 12);
});

test("no sidebar form names an icon that does not exist", async () => {
  const { SIDEBAR_HTML } = await import("../webviewChrome");
  assert.doesNotMatch(SIDEBAR_HTML, />undefined</);
  assert.doesNotMatch(SIDEBAR_HTML, /chevron"><\/span>undefined/);
});
