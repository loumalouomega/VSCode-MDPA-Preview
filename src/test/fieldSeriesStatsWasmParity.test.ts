import { test } from "node:test";
import assert from "node:assert/strict";
import {
  temporalStatisticsSeries,
  temporalStatisticsSeriesTs,
  type TemporalStatsResult,
  type TemporalStatsSpec,
} from "../parser/fieldSeriesStatsHost";
import type { SeriesStep } from "../parser/fieldSeries";
import type { FieldData, FieldDimensions, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmTemporalStats;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmTemporalStats not built",
};

function near(a: number, b: number, where: string, tol = 1e-12): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function model(
  fields: FieldData[],
  nodeCount = 8
): MdpaModel {
  return {
    nodeCount,
    nodeIds: Int32Array.from({ length: nodeCount }, (_, i) => i + 1),
    coords: new Float32Array(nodeCount * 3),
    blocks: [],
    subModelParts: [],
    meta: [],
    fields,
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

function field(
  ids: number[],
  values: number[],
  components = 1,
  extra: Partial<FieldData> = {}
): FieldData {
  return {
    kind: "Nodal",
    variable: "T",
    components,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
    ...extra,
  };
}

function step(
  label: string,
  frameIndex: number,
  m: MdpaModel | null
): SeriesStep {
  return {
    label,
    frameIndex,
    load: async () => m ?? model([]),
  };
}

function compare(
  got: TemporalStatsResult,
  want: TemporalStatsResult,
  label: string
): void {
  assert.equal(got.kind, want.kind, `${label}: kind`);
  assert.equal(got.variable, want.variable, `${label}: variable`);
  assert.equal(got.component, want.component, `${label}: component`);
  assert.equal(got.frameCount, want.frameCount, `${label}: frameCount`);
  assert.deepStrictEqual(got.times, want.times, `${label}: times`);
  assert.equal(got.gapCount, want.gapCount, `${label}: gapCount`);
  assert.equal(got.missingFieldFrames, want.missingFieldFrames, `${label}: missingFieldFrames`);
  assert.equal(got.summary, want.summary, `${label}: summary`);
  assert.equal(got.fields.length, want.fields.length, `${label}: fields length`);
  for (let fi = 0; fi < want.fields.length; fi++) {
    const g = got.fields[fi];
    const w = want.fields[fi];
    assert.equal(g.kind, w.kind, `${label}: field[${fi}].kind`);
    assert.equal(g.variable, w.variable, `${label}: field[${fi}].variable`);
    assert.equal(g.components, w.components, `${label}: field[${fi}].components`);
    assert.deepStrictEqual(g.dimensions, w.dimensions, `${label}: field[${fi}].dimensions`);
    assert.deepStrictEqual(Array.from(g.ids), Array.from(w.ids), `${label}: field[${fi}].ids`);
    assert.equal(g.values.length, w.values.length, `${label}: field[${fi}].values length`);
    for (let i = 0; i < w.values.length; i++) {
      near(g.values[i], w.values[i], `${label}: field[${fi}].values[${i}]`);
    }
  }
}

async function check(
  steps: SeriesStep[],
  spec: TemporalStatsSpec,
  label: string,
  options: {
    signal?: AbortSignal;
    onProgress?: (done: number, total: number, label: string) => void;
  } = {}
): Promise<TemporalStatsResult> {
  const got = await temporalStatisticsSeries(steps, spec, options);
  const want = await temporalStatisticsSeriesTs(steps, spec, options);
  compare(got, want, label);
  return got;
}

function snapshotModel(m: MdpaModel): string {
  return JSON.stringify(
    m.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
    }))
  );
}

test("temporal stats WASM matches TS for streaming frames, order, gaps, time weighting, prefixes and dimensions", opts, async () => {
  const dims: FieldDimensions = { exponents: [1, 0, 0, 0, 0, 0, 0], reference: "gauge" };
  const frames = [
    model([
      field([1, 2, 3], [1, 1, 0.5], 1, { dimensions: dims }),
      field([2, 1, 3], [0, -2, 4], 3),
    ]),
    model([field([2, 1, 4], [3, 4, 5], 1, { dimensions: { exponents: [0, 0, 0, 0, 0, 0, 0] } })]),
    // Missing target field: only a differently named / located field is present.
    model([
      field([1, 2], [9, 9], 1, { variable: "OTHER" }),
      { ...field([1], [9], 1), kind: "Elemental" },
    ]),
    model([
      field([3, 2, 1, 4], [2, Number.NaN, Number.POSITIVE_INFINITY, -1], 1),
      field([1, 2, 3], [4, 5, 6], 3),
    ]),
  ];
  const steps = [
    step("0", 10, frames[0]),
    step("0.5", 11, frames[1]),
    step("1", 12, frames[2]),
    step("2", 13, frames[3]),
  ];
  const before = frames.map(snapshotModel);
  const spec: TemporalStatsSpec = {
    kind: "Nodal",
    variable: "T",
    prefix: "STAT_",
  };
  const stats = await check(steps, spec, "scalar series");
  assert.equal(stats.frameCount, 4);
  assert.equal(stats.missingFieldFrames, 1);
  assert.equal(stats.gapCount > 0, true);
  assert.deepStrictEqual(stats.times, [0, 0.5, 1, 2]);
  assert.deepStrictEqual(
    stats.fields.map((f) => f.variable),
    ["STAT_min", "STAT_max", "STAT_timeOfMax", "STAT_mean", "STAT_std", "STAT_rms", "STAT_gaps"]
  );
  for (const name of ["STAT_min", "STAT_max", "STAT_mean", "STAT_std", "STAT_rms"]) {
    assert.deepStrictEqual(
      stats.fields.find((f) => f.variable === name)!.dimensions,
      dims
    );
  }
  assert.equal(stats.fields.find((f) => f.variable === "STAT_timeOfMax")!.dimensions, undefined);
  assert.equal(stats.fields.find((f) => f.variable === "STAT_gaps")!.dimensions, undefined);
  // First appearance order across frames [1, 2, 3] then 4.
  assert.deepStrictEqual(
    Array.from(stats.fields[0].ids),
    [1, 2, 3, 4]
  );
  // Output fields copy ids independently.
  assert.notEqual(stats.fields[0].ids, stats.fields[1].ids);
  for (let i = 0; i < before.length; i++) {
    assert.equal(snapshotModel(frames[i]), before[i], `frame[${i}] mutated`);
  }

  // Vector magnitude and component selection over the same frames.
  for (const component of ["mag", 0, 1, 2, 3, -1, 1.5, NaN] as const) {
    await check(
      steps,
      { kind: "Nodal", variable: "T", component },
      `component=${String(component)}`
    );
  }

  // A single-frame series uses weight 1 and falls back to frameIndex for
  // non-numeric/empty labels; first present frame supplies dimensions.
  const one = [
    step("", 42, model([field([7, 8], [3, 4], 1, { dimensions: dims })])),
    step("not-a-number", 5, model([field([7], [99], 1)])),
  ];
  await check(one, { kind: "Nodal", variable: "T", startFrame: 0, endFrame: 0 }, "single frame label fallback");
  await check(one, { kind: "Nodal", variable: "T", startFrame: 1, endFrame: 1 }, "single frame numeric fallback");
});

test("temporal stats WASM matches TS for duplicate ids, all-nonfinite rows, missing/extra arrays, abort and empty results", opts, async () => {
  const frames = [
    model([
      // Duplicate id 5 increments present twice in one frame.
      field([5, 5, 6], [1, 2, 3], 1),
      // Short values array: rows beyond the values are gaps.
      field([1, 2, 3], [4, 5], 1, { variable: "SHORT" }),
    ]),
    model([
      field([6, 5], [4, 5], 1),
      // Extra trailing values are ignored; rows stay 2.
      field([1], [6, 7, 8, 9], 1, { variable: "EXTRA" }),
    ]),
  ];
  const steps = [step("0", 0, frames[0]), step("1", 1, frames[1])];
  await check(steps, { kind: "Nodal", variable: "T" }, "duplicate ids");
  await check(steps, { kind: "Nodal", variable: "SHORT" }, "short values");
  await check(steps, { kind: "Nodal", variable: "EXTRA" }, "extra values");

  // All values non-finite / no rows: zero entities, seven empty outputs.
  const allBad = [
    step("0", 0, model([field([1, 2], [Number.NaN, Number.POSITIVE_INFINITY], 1)])),
    step("1", 1, model([field([], [], 1)])),
  ];
  const bad = await check(allBad, { kind: "Nodal", variable: "T" }, "all non-finite");
  assert.equal(bad.gapCount, 0);
  for (const f of bad.fields) {
    assert.equal(f.ids.length, 0);
    assert.equal(f.values.length, 0);
  }

  // Zero-row frames only.
  const emptyRows = [step("0", 0, model([field([], [], 1)]))];
  await check(emptyRows, { kind: "Nodal", variable: "T" }, "empty rows");

  // Pre-aborted signal processes no frames.
  const controller = new AbortController();
  controller.abort();
  const aborted = await check(
    steps,
    { kind: "Nodal", variable: "T" },
    "pre-aborted",
    { signal: controller.signal }
  );
  assert.equal(aborted.frameCount, 0);
  assert.deepStrictEqual(aborted.times, []);

  // Abort during the first onProgress: frame 0 still loads, then the loop breaks.
  const runMid = async (
    fn: typeof temporalStatisticsSeries
  ): Promise<TemporalStatsResult> => {
    const controller2 = new AbortController();
    return await fn(
      steps,
      { kind: "Nodal", variable: "T" },
      {
        signal: controller2.signal,
        onProgress: (done) => {
          if (done === 0) controller2.abort();
        },
      }
    );
  };
  const abortedMid = await runMid(temporalStatisticsSeries);
  const abortedMidWant = await runMid(temporalStatisticsSeriesTs);
  compare(abortedMid, abortedMidWant, "mid-aborted");
  assert.equal(abortedMid.frameCount, 1);
  assert.deepStrictEqual(abortedMid.times, [0]);
});

test("temporal stats WASM matches TS for components 0 and numeric selection on scalar fields, plus frame-window errors", opts, async () => {
  const frames = [
    model([field([1, 2, 3], [2, 4, 6], 0)]),
    model([field([1, 2], [3, 5], 1)]),
  ];
  const steps = [step("0", 0, frames[0]), step("0.25", 1, frames[1])];
  await check(steps, { kind: "Nodal", variable: "T" }, "components zero");
  await check(steps, { kind: "Nodal", variable: "T", component: 2 }, "scalar numeric component ignored");
  await check(steps, { kind: "Nodal", variable: "T", component: "mag" }, "scalar mag");

  const errCases: Array<[() => Promise<unknown>, () => Promise<unknown>]> = [
    [
      () => temporalStatisticsSeries([], { kind: "Nodal", variable: "T" }),
      () => temporalStatisticsSeriesTs([], { kind: "Nodal", variable: "T" }),
    ],
    [
      () => temporalStatisticsSeries(steps, { kind: "Nodal", variable: "T", startFrame: 2, endFrame: 1 }),
      () => temporalStatisticsSeriesTs(steps, { kind: "Nodal", variable: "T", startFrame: 2, endFrame: 1 }),
    ],
  ];
  for (let i = 0; i < errCases.length; i++) {
    let gotMsg = "";
    let wantMsg = "";
    await assert.rejects(errCases[i][0], (e: Error) => ((gotMsg = e.message), true));
    await assert.rejects(errCases[i][1], (e: Error) => ((wantMsg = e.message), true));
    assert.equal(gotMsg, wantMsg, `error[${i}]`);
  }
});
