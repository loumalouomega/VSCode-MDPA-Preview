import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePlot } from "../parser/plot/numerics";
import { parseMdpa } from "../parser/mdpaParser";
import { collectPlotHistorySteps } from "../parser/plot/sources";
import { plotFigure } from "../parser/plot/figure";
import { femPlotContext } from "../parser/plot/fem";
import { compactPlotTitle, plotLegend, resolveLinkedReview } from "../parser/plot/linkedReview";
import { matchPlotTime } from "../parser/plot/timeCursor";
import type { PlotDataset, PlotRecipe, PlotTable } from "../parser/plot/types";

const run = {
  recordPath: "/saved/.kkss-execution.json",
  runId: "run-cycle",
  ownerId: "engine-mount-study",
  requestId: "request-cycle",
  receiptRevision: `sha256:${"a".repeat(64)}`,
  sourceRevision: `sha256:${"b".repeat(64)}`,
};
const path = "/saved/Run_0_0.vtk";
const times = [0, 0.5, 1, 1.5, 2, 2.5, 3];
const displacements = [0, 1, 2, 3, 2, 0.5, 0];
const reactions: (number | null)[] = [0, 5, 10, 15, 8, null, 1];

function fixture(options: { times?: number[]; mapping?: boolean; reaction?: (number | null)[] } = {}) {
  const table: PlotTable = {
    columns: [
      { id: "time", label: "Physical time", type: "number", unit: "s", domain: "physicalTime" },
      { id: "frame", label: "Frame index", type: "number", domain: "frameIndex" },
      { id: "disp", label: "DISPLACEMENT_X", type: "number", unit: "mm" },
      { id: "reaction", label: "REACTION_Y", type: "number", unit: "N" },
    ],
    rows: times.map((time, frameIndex) => [time, frameIndex, displacements[frameIndex], (options.reaction ?? reactions)[frameIndex]]),
    origins: times.map((time, frameIndex) => ({
      source: "owned",
      frameIndex,
      time,
      timeUnit: "s",
      runId: run.runId,
      sourceRevision: run.sourceRevision,
      entityKind: "Nodes" as const,
      entityId: 1,
    })),
    diagnostics: [],
  };
  const recipe: PlotRecipe = {
    version: 1,
    sources: [{
      id: "owned",
      type: "history",
      path,
      kind: "Nodal",
      entityId: 1,
      variable: "REACTION",
      ...(options.mapping === false ? {} : { times: options.times ?? times }),
      timeUnit: "s",
      run,
    }],
    series: [{ id: "curve", source: "owned", name: "Reaction vs displacement", x: "disp", y: "reaction", color: "#4e9af1" }],
    presentation: { family: "line", title: "Engine mount · load–unload reaction" },
  };
  const dataset: PlotDataset = evaluatePlot(recipe, { owned: table });
  return { recipe, dataset, table };
}

const theme = { fg: "#ccc", bg: "#111", font: "sans-serif", palette: ["#4e9af1", "#f29d49"] };

test("shared physical-time matching is exact/nearest, tolerance-bound and tie-safe", () => {
  assert.deepEqual(matchPlotTime([0, 0.5, 1], 0.5, "exact", 0), { matched: true, index: 1 });
  assert.deepEqual(matchPlotTime([0, 1, 2], 1.4, "nearest", 0.6), { matched: true, index: 1 });
  assert.equal(matchPlotTime([0, 1, 2], 1.4, "nearest", 0.3).matched, false);
  assert.equal(matchPlotTime([0, 2], 1, "nearest", 0.6).matched, false, "equal-distance nearest is refused");
  assert.equal(matchPlotTime([1, 1], 1, "exact", 0).matched, false, "duplicate exact times are ambiguous");
  assert.equal(matchPlotTime([0], NaN, "exact", 0).matched, false);
  assert.match(matchPlotTime([0, 2], 1, "nearest", 1).diagnostic ?? "", /ambiguous/);
});

test("linked review moves the marker by the owning run's physical time, not by a repeated X displacement", () => {
  const { dataset } = fixture();
  const load = resolveLinkedReview(dataset, { path, frameIndex: 2, hasTimeline: true, stepLabel: "frame-2", stepLabelKind: "step" });
  assert.equal(load.active, true);
  assert.equal(load.status, "ready");
  assert.equal(load.field, "REACTION");
  assert.equal(load.component, "Y");
  assert.deepEqual(load.time, { value: 1, unit: "s" });
  assert.deepEqual(load.value, { value: 10, unit: "N" });
  assert.equal(load.point?.x, 2);
  assert.equal(load.point?.y, 10);
  assert.equal(load.origin?.frameIndex, 2);
  assert.equal(load.canJump, true);

  const unload = resolveLinkedReview(dataset, { path, frameIndex: 4, hasTimeline: true, stepLabel: "frame-4", stepLabelKind: "step" });
  assert.equal(unload.status, "ready");
  assert.equal(unload.point?.x, 2, "the unload branch passes through the same displacement");
  assert.equal(unload.point?.y, 8, "the reaction is selected from the owning run's time, not the first point at x = 2");
  assert.deepEqual(unload.time, { value: 2, unit: "s" });
  assert.deepEqual(unload.value, { value: 8, unit: "N" });
  assert.equal(unload.origin?.frameIndex, 4);
});

test("linked review uses the explicit physical-time context for in-file runs and refuses unit mismatches", () => {
  const { recipe, dataset } = fixture({ mapping: false });
  const timed = resolveLinkedReview(dataset, { path, frameIndex: 2, hasTimeline: true, stepLabel: "1", stepLabelKind: "time", time: 1, timeUnit: "s" });
  assert.equal(timed.status, "ready");
  assert.deepEqual(timed.value, { value: 10, unit: "N" });

  (recipe.sources[0] as { timeUnit?: string }).timeUnit = "ms";
  const mismatch = resolveLinkedReview({ ...dataset, recipe }, { path, frameIndex: 2, hasTimeline: true, stepLabel: "1", stepLabelKind: "time", time: 1, timeUnit: "s" });
  assert.equal(mismatch.status, "unresolved");
  assert.equal(mismatch.canJump, false);
  assert.match(mismatch.reason ?? "", /units differ/);
});

test("linked review shows a gap for missing data and disables jumping when time cannot be resolved", () => {
  const { dataset } = fixture();
  const gap = resolveLinkedReview(dataset, { path, frameIndex: 5, hasTimeline: true, stepLabel: "frame-5", stepLabelKind: "step" });
  assert.equal(gap.status, "gap");
  assert.equal(gap.value.value, null);
  assert.match(gap.reason ?? "", /gap/i);
  assert.equal(gap.canJump, true, "the recorded sample still belongs to a matching frame");

  // A fresh fixture without a physical-time mapping cannot resolve a non-time frame label.
  const { recipe, dataset: unmapped } = fixture({ mapping: false });
  const missing = resolveLinkedReview({ ...unmapped, recipe: { ...unmapped.recipe, sources: recipe.sources } }, { path, frameIndex: 2, hasTimeline: true, stepLabel: "frame-2", stepLabelKind: "step" });
  assert.equal(missing.status, "unresolved");
  assert.equal(missing.canJump, false);
  assert.match(missing.reason ?? "", /Physical time cannot be resolved/);

  const outside = resolveLinkedReview(dataset, { path, frameIndex: 99, hasTimeline: true, stepLabel: "99", stepLabelKind: "step" });
  assert.equal(outside.status, "unresolved");
  assert.equal(outside.canJump, false);

  const mismatched = fixture({ times: [0, 0.5, 1.25, 1.5, 2, 2.5, 3] });
  const noSample = resolveLinkedReview(mismatched.dataset, { path, frameIndex: 2, hasTimeline: true, stepLabel: "frame-2", stepLabelKind: "step" });
  assert.equal(noSample.status, "unresolved");
  assert.equal(noSample.canJump, false);
  assert.match(noSample.reason ?? "", /No physical time matched/);
});

test("linked review leaves unrelated previews and non-run series untouched", () => {
  const { dataset } = fixture();
  assert.equal(resolveLinkedReview(dataset, { path: "/other/preview.vtk", frameIndex: 2, hasTimeline: true }).active, false);
  assert.equal(resolveLinkedReview(dataset, undefined, "curve").active, false);
  const inlineRecipe = { ...dataset.recipe, sources: [{ id: "inline", type: "inline" as const, table: fixture().table }], series: [{ id: "s", source: "inline", name: "Table", x: "disp", y: "reaction" }] };
  const inlineDataset: PlotDataset = { ...dataset, recipe: inlineRecipe, series: [{ ...dataset.series[0], id: "s" }] };
  assert.equal(resolveLinkedReview(inlineDataset, { path, frameIndex: 2, hasTimeline: true }).active, false);
  const second = { ...dataset.recipe.series[0], id: "unbound", source: "inline" };
  assert.equal(resolveLinkedReview({ ...dataset, recipe: { ...dataset.recipe, series: [...dataset.recipe.series, second], sources: [...dataset.recipe.sources, { id: "inline", type: "inline" as const, table: fixture().table }] } }, { path, frameIndex: 2, hasTimeline: true }, "unbound").active, false);
});

test("plotFigure adds a distinct linked marker trace only when asked and keeps the default figure unchanged", () => {
  const { dataset } = fixture();
  const linked = resolveLinkedReview(dataset, { path, frameIndex: 2, hasTimeline: true, stepLabel: "frame-2", stepLabelKind: "step" });
  const plain = plotFigure(dataset, theme);
  assert.equal(plain.traces.length, 1);
  assert.equal(plain.layout.showlegend, true);
  assert.equal("marker" in plain.traces[0] ? plain.traces[0].marker.symbol : undefined, "circle");

  const linkedFigure = plotFigure(dataset, theme, { marker: { seriesId: linked.dataSeriesId!, point: linked.point! }, externalLegend: true });
  assert.equal(linkedFigure.traces.length, 2);
  assert.equal(linkedFigure.layout.showlegend, false);
  const marker = linkedFigure.traces[1] as any;
  assert.equal(marker.mode, "markers");
  assert.equal(marker.showlegend, false);
  assert.deepEqual(marker.x, [2]);
  assert.deepEqual(marker.y, [10]);
  assert.equal(marker.marker.symbol, "diamond");
  assert.equal(marker.customdata[0].origin.frameIndex, 2);
  assert.equal(marker.customdata[0].origin.time, 1);
  assert.equal(marker.customdata[0].origin.runId, run.runId);
  const seriesWithDiamond = { ...dataset, recipe: { ...dataset.recipe, series: [{ ...dataset.recipe.series[0], marker: "diamond" as const }] } };
  const distinct = plotFigure(seriesWithDiamond, theme, { marker: { seriesId: linked.dataSeriesId!, point: linked.point! } });
  assert.equal((distinct.traces[1] as any).marker.symbol, "cross");
});

test("legend title shortens while units and the full title stay available", () => {
  const { dataset, recipe } = fixture();
  assert.equal(compactPlotTitle("Pressure profiles · fixed and following"), "Pressure profiles…");
  const legend = plotLegend(dataset, recipe);
  assert.equal(legend.title, "Engine mount · load–unload reaction");
  assert.notEqual(legend.compactTitle, legend.title);
  assert.ok(legend.compactTitle.endsWith("…") && legend.compactTitle.length < legend.title.length);
  assert.deepEqual(legend.items.map((item) => [item.name, item.unit, item.visible]), [["Reaction vs displacement", "N", true]]);
  assert.equal(plotLegend(undefined, recipe).items[0].unit, "unknown");
});

test("plot context carries provider timing fields without changing existing callers", () => {
  const base = femPlotContext("x", undefined);
  assert.equal(base.time, undefined);
  assert.equal(base.stepLabelKind, undefined);
  const timed = femPlotContext("x", undefined, 2, true, undefined, { time: 1, timeUnit: "s", stepLabel: "1", stepLabelKind: "time" });
  assert.deepEqual({ time: timed.time, timeUnit: timed.timeUnit, stepLabel: timed.stepLabel, stepLabelKind: timed.stepLabelKind }, { time: 1, timeUnit: "s", stepLabel: "1", stepLabelKind: "time" });
});

test("history collection records the supplied physical time and unit on each origin", async () => {
  const model = parseMdpa("Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\nEnd Nodes\nBegin Elements Element2D3N\n1 0 1 2 3\nEnd Elements\nBegin NodalData REACTION\n1 0 5\n2 0 10\n3 0 15\nEnd NodalData\n");
  const source = { id: "owned", type: "history" as const, path, kind: "Nodal" as const, entityId: 1, variable: "REACTION", times: [0.25], timeUnit: "s", run };
  const tables = await collectPlotHistorySteps([source], [{ label: "0", frameIndex: 0, load: async () => model }], false);
  assert.equal(tables.owned.origins?.[0].time, 0.25);
  assert.equal(tables.owned.origins?.[0].timeUnit, "s");
  assert.equal(tables.owned.origins?.[0].frameIndex, 0);
});
