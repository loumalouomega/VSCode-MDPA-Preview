import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { temporalStatisticsSeries } from "../parser/fieldSeriesStats";
import { runSeriesScan } from "../seriesScanJob";
import type { SeriesStep } from "../parser/fieldSeries";
import { evaluatePlot } from "../parser/plot/numerics";
import { emptyPlotRecipe } from "../parser/plot/recipe";
import { meshFieldSeries } from "../mcp/tools";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import { flowDuct } from "./fixtures/shapes";

const close = (a: number, b: number, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (diff ${Math.abs(a - b)})`);

function sineSteps(freqHz: number, periods: number, samplesPerPeriod: number, dropFrame?: number): SeriesStep[] {
  const base = flowDuct();
  const total = periods * samplesPerPeriod;
  const dt = 1 / (freqHz * samplesPerPeriod);
  const steps: SeriesStep[] = [];
  for (let k = 0; k < total; k++) {
    if (k === dropFrame) continue;
    const t = k * dt;
    const val = Math.sin(2 * Math.PI * freqHz * t);
    steps.push({
      label: String(t),
      frameIndex: k,
      load: async () => {
        const m = flowDuct();
        m.fields.push({
          kind: "Nodal",
          variable: "TEMP",
          components: 1,
          ids: new Int32Array(base.nodeIds),
          values: new Float64Array(base.nodeIds.length).fill(val),
        });
        return m;
      },
    });
  }
  return steps;
}

test("sin(2*pi*f*t) over 10 periods gives max=1, mean=0, rms=1/sqrt(2) and temporal stats via runSeriesScan", async () => {
  const steps = sineSteps(5, 10, 40); // 400 frames, f = 5 Hz
  const stats = await temporalStatisticsSeries(steps, { kind: "Nodal", variable: "TEMP" });
  assert.equal(stats.frameCount, 400);
  assert.equal(stats.gapCount, 0);

  const fMax = stats.fields.find((f) => f.variable === "TEMP_max")!;
  const fMean = stats.fields.find((f) => f.variable === "TEMP_mean")!;
  const fRms = stats.fields.find((f) => f.variable === "TEMP_rms")!;
  const fStd = stats.fields.find((f) => f.variable === "TEMP_std")!;

  for (let i = 0; i < fMax.ids.length; i++) {
    close(fMax.values[i], 1, 1e-6);
    close(fMean.values[i], 0, 5e-3);
    close(fRms.values[i], 1 / Math.SQRT2, 5e-3);
    close(fStd.values[i], 1 / Math.SQRT2, 5e-3);
  }

  const viaScan = await runSeriesScan(steps, { kind: "stats", spec: { kind: "Nodal", variable: "TEMP" } });
  assert.equal("fields" in viaScan, true);
});

test("missing frame still produces statistics with gap counted, and spectrum refuses non-uniform sampling", async () => {
  const steps = sineSteps(5, 10, 20, 47); // drop frame 47 -> non-uniform dt
  const stats = await temporalStatisticsSeries(steps, { kind: "Nodal", variable: "TEMP" });
  assert.equal(stats.frameCount, 199);

  // Also test an entity absent from one frame
  const base = flowDuct();
  const droppedNodeId = base.nodeIds[0];
  const stepsWithNodeGap: SeriesStep[] = [0, 1, 2, 3].map((k) => ({
    label: String(k * 0.1),
    frameIndex: k,
    load: async () => {
      const m = flowDuct();
      const ids = k === 2 ? base.nodeIds.slice(1) : base.nodeIds;
      m.fields.push({
        kind: "Nodal",
        variable: "TEMP",
        components: 1,
        ids: new Int32Array(ids),
        values: new Float64Array(ids.length).fill(k + 1),
      });
      return m;
    },
  }));
  const gapStats = await temporalStatisticsSeries(stepsWithNodeGap, { kind: "Nodal", variable: "TEMP" });
  assert.equal(gapStats.gapCount, 1);
  const gapsField = gapStats.fields.find((f) => f.variable === "TEMP_gaps")!;
  const idx = gapsField.ids.indexOf(droppedNodeId);
  assert.equal(gapsField.values[idx], 1);

  // Spectrum on non-uniform table (missing frame 47) is refused with measured spread
  const recipe = emptyPlotRecipe();
  const rows = steps.map((s) => [Number(s.label), Math.sin(2 * Math.PI * 5 * Number(s.label))]);
  const table = {
    columns: [
      { id: "t", label: "Time", type: "number" as const, unit: "s" },
      { id: "y", label: "Signal", type: "number" as const, unit: "Pa" },
    ],
    rows,
    diagnostics: [] as string[],
  };
  recipe.sources.push({
    id: "sig",
    type: "inline",
    table,
  });
  recipe.series.push({
    id: "spec",
    source: "sig",
    name: "Spectrum",
    x: "t",
    y: "y",
    transforms: [{ op: "spectrum", mode: "amplitude", window: "rectangular" }],
  });
  const refused = evaluatePlot(recipe, { sig: table });
  assert.equal(refused.partial, true);
  assert.equal(refused.series.length, 0);
  assert.match(refused.diagnostics.join("\n"), /uniform sampling.*spread/i);
});

test("spectrum transform finds single spectral peak at f within one bin (rectangular and Hann)", async () => {
  const f = 5;
  const dt = 1 / 200; // 200 Hz sampling, 2 seconds -> df = 0.5 Hz, bin 10 = 5 Hz exact
  const n = 400;
  const rows = Array.from({ length: n }, (_, k) => [k * dt, Math.sin(2 * Math.PI * f * k * dt)]);

  for (const window of ["rectangular", "hann"] as const) {
    const recipe = emptyPlotRecipe();
    const table = {
      columns: [
        { id: "t", label: "Time", type: "number" as const, unit: "s" },
        { id: "y", label: "Signal", type: "number" as const, unit: "Pa" },
      ],
      rows,
      diagnostics: [] as string[],
    };
    recipe.sources.push({
      id: "sig",
      type: "inline",
      table,
    });
    recipe.series.push({
      id: "spec",
      source: "sig",
      name: "Spectrum",
      x: "t",
      y: "y",
      transforms: [{ op: "spectrum", mode: "amplitude", window }],
    });
    const ds = evaluatePlot(recipe, { sig: table });
    const s = ds.series[0];
    assert.ok(s.spectrum);
    assert.equal(s.xColumn.unit, "Hz");
    assert.ok(s.spectrum.peaks.length >= 1);
    close(s.spectrum.peaks[0].frequency, f, s.spectrum.df);
    close(s.spectrum.peaks[0].value, 1, 0.02);
  }
});

test("MCP mesh_field_series with statistics=true computes temporal stats across files", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "series-stats-"));
  try {
    const base = flowDuct();
    for (let k = 0; k < 4; k++) {
      const m = flowDuct();
      m.fields.push({
        kind: "Nodal",
        variable: "PRESSURE",
        components: 1,
        ids: new Int32Array(base.nodeIds),
        values: new Float64Array(base.nodeIds.length).fill((k + 1) * 10),
      });
      fs.writeFileSync(path.join(tmpDir, `case_0_${k}.mdpa`), writeMdpa(m), "utf8");
    }
    const res = (await meshFieldSeries({
      path: path.join(tmpDir, "case_0_0.mdpa"),
      entityType: "Node",
      entityId: base.nodeIds[0],
      variable: "PRESSURE",
      statistics: true,
    })) as { frameCount: number; gapCount: number; entityStatistics: { min: number; max: number; timeOfMax: number; mean: number } };
    assert.equal(res.frameCount, 4);
    assert.equal(res.gapCount, 0);
    close(res.entityStatistics.min, 10, 1e-9);
    close(res.entityStatistics.max, 40, 1e-9);
    close(res.entityStatistics.timeOfMax, 3, 1e-9);
    close(res.entityStatistics.mean, 25, 1e-9);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
