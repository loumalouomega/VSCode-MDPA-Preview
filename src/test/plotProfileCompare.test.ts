import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { compareProfiles } from "../parser/plot/profileCompare";
import { buildPlotPreset } from "../parser/plot/presets";
import { validatePlotRecipe } from "../parser/plot/recipe";
import { plotPreset } from "../mcp/tools";
import type { PlotPoint, PlotSeriesData, ProfileComparison } from "../parser/plot/types";

const column = { id: "distance", label: "Distance", type: "number" as const };
const series = (id: string, pairs: [number, number | null][]): PlotSeriesData => {
  const points: PlotPoint[] = pairs.map(([x, y]) => ({ x, y }));
  return { id, name: id, xColumn: column, yColumn: column, originalXColumn: column, originalYColumn: column, points, original: points, diagnostics: [], statistics: {} as PlotSeriesData["statistics"] };
};

test("a constant offset gives L2 = max = offset, on differently sampled curves", () => {
  const base = series("a", [[0, 0], [0.5, 1], [1, 2]]);
  const other = series("b", [[0, 0.25], [0.2, 0.65], [0.7, 1.65], [1, 2.25]]);
  const c = compareProfiles(base, other);
  assert.equal(c.pairs, 3);
  assert.ok(Math.abs(c.l2! - 0.25) < 1e-12);
  assert.ok(Math.abs(c.maxAbs! - 0.25) < 1e-12);
  assert.ok(Math.abs(c.meanAbs! - 0.25) < 1e-12);
  assert.ok(Math.abs(c.relativeL2! - 0.25 / Math.sqrt((0.5 * (0 + 1) / 2 + 0.5 * (1 + 4) / 2))) < 1e-12);
});

test("a gap on either curve is excluded, never interpolated across", () => {
  const base = series("a", [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]);
  const other = series("b", [[0, 1], [1, null], [2, 3], [3, 3], [4, 3]]);
  const c = compareProfiles(base, other);
  assert.equal(c.pairs, 4, "x = 1 is a gap; 0 is covered by its own one-point run");
  assert.equal(c.skipped, 1);
  assert.equal(c.coveredLength, 2);
  assert.equal(c.l2, 2);
});

test("differing units and disjoint coverage are refused with a reason", () => {
  const base = series("a", [[0, 1], [1, 1]]);
  const units = series("b", [[0, 1], [1, 1]]);
  units.yColumn = { ...column, unit: "m" };
  assert.match(compareProfiles(base, units).message!, /Units differ/);
  assert.match(compareProfiles(base, series("c", [[5, 1], [6, 1]])).message!, /never cover/);
});

test("the preset rejects too few curves and an unknown baseline, and recipes validate the baseline", () => {
  const line: [number, number, number][] = [[0, 0, 0], [1, 0, 0]];
  assert.throws(() => buildPlotPreset("profileComparison", { results: [{ path: "a.vtk" }], variable: "T", points: line }), /at least two curves/);
  assert.throws(() => buildPlotPreset("profileComparison", { results: [{ path: "a" }, { path: "b" }], variable: "T", points: line, baseline: 7 }), /Unknown baseline/);
  const recipe = buildPlotPreset("profileComparison", { results: [{ path: "a" }, { path: "b" }], variable: "T", points: line });
  assert.deepEqual(recipe.presentation.compare, { baseline: "profile1" });
  assert.throws(() => validatePlotRecipe({ ...recipe, presentation: { ...recipe.presentation, compare: { baseline: "nope" } } }), /baseline/);
});

const mesh = (offset: number): string => `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
End Elements
Begin NodalData TEMPERATURE
1 0 ${offset}
2 0 ${1 + offset}
3 0 ${1 + offset}
4 0 ${offset}
End NodalData
`;

test("plot_preset profileComparison samples two meshes and a reference CSV against an analytic field", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "profile-"));
  try {
    fs.writeFileSync(path.join(dir, "a.mdpa"), mesh(0));
    fs.writeFileSync(path.join(dir, "b.mdpa"), mesh(0.5));
    // T(s) = s along y = 0.5; the reference is exact.
    fs.writeFileSync(path.join(dir, "ref.csv"), "s,T\n0,0\n0.25,0.25\n0.5,0.5\n1,1\n");
    const reply = (await plotPreset({
      preset: "profileComparison",
      params: {
        results: [{ path: path.join(dir, "a.mdpa") }, { path: path.join(dir, "b.mdpa") }],
        variable: "TEMPERATURE",
        points: [[0, 0.5, 0], [1, 0.5, 0]],
        samples: 11,
        reference: { path: path.join(dir, "ref.csv"), x: "c0", y: "c1", label: "Experiment" },
      },
      evaluate: true,
    })) as { comparisons: ProfileComparison[]; diagnostics: string[] };
    assert.equal(reply.comparisons.length, 2, reply.diagnostics.join(" | "));
    const by = Object.fromEntries(reply.comparisons.map((c) => [c.name, c]));
    assert.ok(by["a.mdpa"].maxAbs! < 1e-6, JSON.stringify(by["a.mdpa"]));
    assert.ok(Math.abs(by["b.mdpa"].l2! - 0.5) < 1e-6, JSON.stringify(by["b.mdpa"]));
    assert.equal(reply.comparisons[0].baselineName, "Experiment");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
