import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_PROBE_HEATMAP_CELLS,
  buildProbeSpaceTimeMap,
  checkProbeHeatmapBudget,
  parsePhysicalTimeLabel,
  pickProbeSpaceTimeCell,
} from "../parser/probeTimeMap";

test("checkProbeHeatmapBudget enforces 65,536-cell limit with suggested reductions (item 148)", () => {
  assert.equal(checkProbeHeatmapBudget(101, 50).ok, true);
  assert.equal(checkProbeHeatmapBudget(256, 256).ok, true);
  const over = checkProbeHeatmapBudget(500, 200);
  assert.equal(over.ok, false);
  assert.equal(over.cells, 100_000);
  assert.equal(over.limit, MAX_PROBE_HEATMAP_CELLS);
  assert.equal(over.suggestedPositions, Math.floor(MAX_PROBE_HEATMAP_CELLS / 200));
  assert.equal(over.suggestedSteps, Math.floor(MAX_PROBE_HEATMAP_CELLS / 500));
  assert.match(over.message ?? "", /65,536/);
});

test("parsePhysicalTimeLabel extracts physical time or returns null when unknown", () => {
  assert.equal(parsePhysicalTimeLabel("0.25"), 0.25);
  assert.equal(parsePhysicalTimeLabel("1e-3"), 1e-3);
  assert.equal(parsePhysicalTimeLabel("t=2.5"), 2.5);
  assert.equal(parsePhysicalTimeLabel("time_0.75"), 0.75);
  assert.equal(parsePhysicalTimeLabel("step_001"), null);
  assert.equal(parsePhysicalTimeLabel(""), null);
});

test("buildProbeSpaceTimeMap preserves uneven times, blanks gaps/errors, and maps clicks", () => {
  const map = buildProbeSpaceTimeMap([
    {
      label: "0.0",
      frameIndex: 0,
      result: {
        columns: ["T"],
        rows: [
          { distance: 0, position: [0, 0, 0], values: [10] },
          { distance: 1, position: [1, 0, 0], values: [0] },
          { distance: 2, position: [2, 0, 0], values: [null] },
        ],
      },
    },
    {
      label: "0.5",
      frameIndex: 1,
      error: "unreadable step",
    },
    {
      label: "2.0",
      frameIndex: 2,
      result: {
        columns: ["T"],
        rows: [
          { distance: 0, position: [0, 0, 0], values: [10] },
          { distance: 1, position: [1, 0, 0], values: [10] },
          { distance: 2, position: [2, 0, 0], values: [5] },
        ],
      },
    },
  ]);

  assert.equal(map.timeIsStepNumber, false);
  assert.equal(map.timeAxisLabel, "Time");
  assert.deepEqual(map.times, [0, 0.5, 2]);
  assert.deepEqual(map.distances, [0, 1, 2]);
  assert.deepEqual(map.values, [
    [10, 0, null],
    [null, null, null],
    [10, 10, 5],
  ]);

  const pick = pickProbeSpaceTimeCell(map, 2, 1)!;
  assert.equal(pick.frameIndex, 2);
  assert.equal(pick.time, 2);
  assert.equal(pick.distance, 1);
  assert.deepEqual(pick.position, [1, 0, 0]);
  assert.equal(pick.value, 10);
});

test("buildProbeSpaceTimeMap falls back to step numbers when physical time is unknown", () => {
  const map = buildProbeSpaceTimeMap([
    {
      label: "frame_a",
      frameIndex: 0,
      result: { columns: ["P"], rows: [{ distance: 0, position: [0, 0, 0], values: [1] }] },
    },
    {
      label: "frame_b",
      frameIndex: 1,
      result: { columns: ["P"], rows: [{ distance: 0, position: [0, 0, 0], values: [2] }] },
    },
  ]);
  assert.equal(map.timeIsStepNumber, true);
  assert.equal(map.timeAxisLabel, "Step");
  assert.deepEqual(map.times, [0, 1]);
});
