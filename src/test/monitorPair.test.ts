import { test } from "node:test";
import assert from "node:assert/strict";

import { monitorPairPlot } from "../problemtype/monitorPair";
import type { MonitorResult } from "../problemtype/monitors";
import type { PlotTable } from "../parser/plot/types";

function result(id: string, name: string, rows: (number | string | null)[][], unit?: string): MonitorResult {
  const table: PlotTable = {
    columns: [
      { id: "time", label: "Time", type: typeof rows[0][0] === "number" ? "number" : "text" },
      { id: "frame", label: "Frame index", type: "number" },
      { id: "v0", label: "value", type: "number", ...(unit ? { unit } : {}) },
    ],
    rows,
    diagnostics: [],
  };
  return {
    def: { id, name, source: { type: "point", variable: "X", coordinates: [0, 0, 0] }, ...(unit ? { unit } : {}) },
    table,
  };
}

test("a linear force-displacement pair draws the expected line", () => {
  const reaction = result("r", "Reaction", [[0, 0, 0], [1, 1, 10], [2, 2, 20]], "N");
  const tip = result("d", "Tip disp", [[0, 0, 0], [1, 1, 1], [2, 2, 2]], "m");
  const { recipe, notes } = monitorPairPlot(reaction, tip, { basis: "step" });
  assert.deepEqual(recipe.series.length, 1);
  assert.equal(recipe.series[0].x, "x");
  assert.equal(recipe.series[0].y, "y");
  const table = (recipe.sources[0] as { table: PlotTable }).table;
  assert.deepEqual(table.rows, [
    [0, 0, 0],
    [1, 10, 1],
    [2, 20, 2],
  ]);
  // Slope 0.1 m of travel per N of reaction, read off the paired rows.
  const slope = ((table.rows[2][2] as number) - (table.rows[0][2] as number)) / ((table.rows[2][1] as number) - (table.rows[0][1] as number));
  assert.ok(Math.abs(slope - 0.1) < 1e-12);
  assert.match(recipe.presentation.xLabel ?? "", /Reaction/);
  assert.match(recipe.presentation.yLabel ?? "", /Tip disp/);
  assert.deepEqual(notes, []);
});

test("steps present in only one monitor are gaps, never zeros", () => {
  const reaction = result("r", "Reaction", [[0, 0, 0], [1, 1, 10], [2, 2, 20]]);
  const tip = result("d", "Tip disp", [[0, 0, 0], [2, 2, 2]]);
  const { recipe, notes } = monitorPairPlot(reaction, tip, { basis: "step" });
  const table = (recipe.sources[0] as { table: PlotTable }).table;
  assert.deepEqual(table.rows, [
    [0, 0, 0],
    [1, 10, null],
    [2, 20, 2],
  ]);
  assert.ok(notes.some((n) => /gap/.test(n)));
});

test("time pairing matches equal times and refuses step labels by name", () => {
  const a = result("a", "A", [[0.5, 0, 3], [1.5, 1, 7]]);
  const b = result("b", "B", [[0.5, 0, 1], [2.5, 2, 9]]);
  const { recipe } = monitorPairPlot(a, b, { basis: "time" });
  const table = (recipe.sources[0] as { table: PlotTable }).table;
  assert.deepEqual(table.rows, [
    [0.5, 3, 1],
    [1.5, 7, null],
    [2.5, null, 9],
  ]);
  const labels = result("l", "L", [["s0", 0, 3]]);
  assert.throws(() => monitorPairPlot(a, labels, { basis: "time" }), /pair by step/);
});

test("monitors with no shared axis and empty sides are refused by name", () => {
  const a = result("a", "A", [[0, 0, 1]]);
  const b = result("b", "B", [[5, 5, 2]]);
  assert.throws(() => monitorPairPlot(a, b, { basis: "step" }), /share no steps/);
  const empty: MonitorResult = {
    def: { id: "e", name: "Empty", source: { type: "point", variable: "X", coordinates: [0, 0, 0] } },
    table: {
      columns: [
        { id: "time", label: "Time", type: "number" },
        { id: "frame", label: "Frame index", type: "number" },
      ],
      rows: [],
      diagnostics: [],
    },
  };
  assert.throws(() => monitorPairPlot(a, empty), /no value column/);
});

test("units ride the axis labels", () => {
  const a = result("a", "Force", [[0, 0, 1]], "kN");
  const b = result("b", "Travel", [[0, 0, 2]], "mm");
  const { recipe } = monitorPairPlot(a, b, {});
  assert.match(recipe.presentation.xLabel ?? "", /\[kN\]/);
  assert.match(recipe.presentation.yLabel ?? "", /\[mm\]/);
});
