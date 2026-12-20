import { test } from "node:test";
import assert from "node:assert/strict";
import {
  frequencyResponseTable,
  frequencyResponseTableTs,
  type FrequencyFrame,
  type FrequencyRegionResult,
} from "../parser/frequencyResponseHost";
import type { FieldData, MdpaModel, SubModelPart } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmFrequencyPeak;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmFrequencyPeak not built",
};

function near(a: number, b: number, where: string, tol = 1e-12): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function part(name: string, nodes: number[], elements: number[] = []): SubModelPart {
  return {
    name,
    path: name,
    nodeIds: Int32Array.from(nodes),
    elementIds: Int32Array.from(elements),
    conditionIds: new Int32Array(0),
    geometryIds: new Int32Array(0),
    constraintIds: new Int32Array(0),
    children: [],
  };
}

function model(fields: FieldData[], nodes = 4, parts: SubModelPart[] = []): MdpaModel {
  return {
    nodeCount: nodes,
    nodeIds: Int32Array.from({ length: nodes }, (_, i) => i + 1),
    coords: new Float32Array(nodes * 3),
    blocks: [],
    subModelParts: parts,
    meta: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    fields,
  };
}

function fieldOf(
  variable: string,
  components: number,
  ids: number[],
  values: number[],
  kind: FieldData["kind"] = "Nodal"
): FieldData {
  return {
    kind,
    variable,
    components,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
  };
}

function pairFrame(label: string, frameIndex: number, amp: number, fields?: FieldData[], parts: SubModelPart[] = []): FrequencyFrame {
  const mk = (variable: string, v: number): FieldData =>
    fieldOf(variable, 3, [1, 2], [0, v, 0, 0, v * 0.5, 0]);
  return {
    label,
    frameIndex,
    model: model(fields ?? [
      mk("DISPLACEMENT_REAL", amp),
      mk("DISPLACEMENT_IMAG", amp * 0.5),
    ], 4, parts),
  };
}

function modalFrame(label: string, frameIndex: number, amp: number, phase: number): FrequencyFrame {
  return {
    label,
    frameIndex,
    model: model([
      fieldOf("DISPLACEMENT", 3, [1, 2], [0, amp, 0, 0, amp * 0.5, 0]),
      fieldOf("REACTION", 3, [1, 2], [0, phase, 0, 0, phase * 0.25, 0]),
    ]),
  };
}

function compareResults(got: FrequencyRegionResult[], want: FrequencyRegionResult[], label: string): void {
  assert.equal(got.length, want.length, `${label}: result count`);
  for (let ri = 0; ri < want.length; ri++) {
    const g = got[ri];
    const w = want[ri];
    assert.equal(g.region, w.region, `${label}: region[${ri}]`);
    assert.equal(g.beyondHighestMode, w.beyondHighestMode, `${label}: beyondHighestMode[${ri}]`);
    assert.deepStrictEqual(g.notes, w.notes, `${label}: notes[${ri}]`);
    assert.equal(g.rows.length, w.rows.length, `${label}: rows length[${ri}]`);
    for (let i = 0; i < w.rows.length; i++) {
      const gr = g.rows[i];
      const wr = w.rows[i];
      assert.deepStrictEqual(Object.keys(gr).sort(), Object.keys(wr).sort(), `${label}: row[${ri},${i}] keys`);
      assert.equal(gr.label, wr.label, `${label}: row[${ri},${i}].label`);
      assert.equal(gr.frameIndex, wr.frameIndex, `${label}: row[${ri},${i}].frameIndex`);
      if (wr.frequencyHz === undefined) assert.equal(gr.frequencyHz, undefined);
      else near(gr.frequencyHz!, wr.frequencyHz, `${label}: row[${ri},${i}].frequencyHz`);
      if (wr.displacementPeak !== undefined) near(gr.displacementPeak!, wr.displacementPeak, `${label}: row[${ri},${i}].disp`);
      if (wr.accelerationPeak !== undefined) near(gr.accelerationPeak!, wr.accelerationPeak, `${label}: row[${ri},${i}].accel`);
      if (wr.phasePeakRad !== undefined) near(gr.phasePeakRad!, wr.phasePeakRad, `${label}: row[${ri},${i}].phase`);
      if (wr.vonMisesPeak !== undefined) near(gr.vonMisesPeak!, wr.vonMisesPeak, `${label}: row[${ri},${i}].vm`);
      if (wr.nearestEigenHz !== undefined) near(gr.nearestEigenHz!, wr.nearestEigenHz, `${label}: row[${ri},${i}].eigen`);
    }
    assert.equal(!!g.peak, !!w.peak, `${label}: peak presence[${ri}]`);
    if (g.peak && w.peak) {
      assert.equal(g.peak.label, w.peak.label, `${label}: peak label`);
      assert.equal(g.peak.frameIndex, w.peak.frameIndex, `${label}: peak frame`);
    }
  }
}

function snapshot(frames: FrequencyFrame[]): string {
  return JSON.stringify(
    frames.map((fr) => ({
      label: fr.label,
      frameIndex: fr.frameIndex,
      nodeIds: Array.from(fr.model.nodeIds),
      coords: Array.from(fr.model.coords),
      parts: fr.model.subModelParts,
      fields: fr.model.fields.map((f) => ({
        kind: f.kind,
        variable: f.variable,
        components: f.components,
        ids: Array.from(f.ids),
        values: Array.from(f.values),
      })),
    }))
  );
}

function check(
  frames: FrequencyFrame[],
  options: Parameters<typeof frequencyResponseTable>[1],
  label: string
): FrequencyRegionResult[] {
  const before = snapshot(frames);
  const got = frequencyResponseTable(frames, options);
  const want = frequencyResponseTableTs(frames, options);
  compareResults(got, want, label);
  assert.equal(snapshot(frames), before, `${label}: input mutated`);
  return got;
}

test("frequencyResponseTable WASM matches TS for pair/modal sweeps, labels, regions, eigenfrequencies and missing frames", opts, () => {
  const pairFrames = [
    pairFrame("f=1 Hz", 0, 0.001),
    pairFrame("f=2 Hz", 1, 0.025),
    pairFrame("f=3 Hz", 2, 0.002),
  ];
  check(pairFrames, { eigenFrequencies: [2] }, "pair sweep");
  check(pairFrames, { frequencies: [100, 200, 300] }, "explicit frequencies");
  check(pairFrames, { variable: "DISPLACEMENT", shear: "engineering" }, "pair explicit variable");

  const modalFrames = [
    modalFrame(String(2 * Math.PI * 1), 0, 0.001, 0),
    modalFrame(String(2 * Math.PI * 2), 1, 0.025, -Math.PI / 2),
    modalFrame(String(2 * Math.PI * 3), 2, 0.002, -Math.PI),
  ];
  check(modalFrames, { eigenFrequencies: [2] }, "modal sweep");
  check(modalFrames, { frequencies: [100, 200, 300] }, "modal explicit frequencies");
  check(
    [modalFrame("7", 0, 0.001, 0), modalFrame("8", 1, 0.025, -Math.PI / 2)],
    { frequencies: [100, 200] },
    "modal stepped"
  );

  // Regions use SubModelPart node sets and include missing/empty parts.
  const parts = [
    part("Left", [1], [1]),
    part("Empty", []),
    part("MissingNodes", [99, 100]),
  ];
  const regionFrames = pairFrames.map((fr, i) => ({
    ...fr,
    model: { ...fr.model, subModelParts: parts },
  }));
  const regions = check(regionFrames, { regions: ["Left", "Empty", "MissingNodes", "Absent"] }, "regions");
  assert.equal(regions.length, 4);
  assert.equal(regions[3].region, "Absent");
  assert.equal(regions[3].rows[0].displacementPeak, 0);

  // A frame missing the displacement field is skipped with a note.
  const missingFrame: FrequencyFrame = {
    label: "missing",
    frameIndex: 3,
    model: model([]),
  };
  const skipped = check([...pairFrames, missingFrame], {}, "missing frame");
  assert.ok(skipped[0].notes.some((n) => n.includes("no \"DISPLACEMENT_REAL\" field")));

  // A frame whose variable changes pair name falls back to the original pair
  // and is skipped with a note when that original field is absent.
  const renamed = pairFrame("f=4 Hz", 3, 0.0005);
  renamed.model = model([
    fieldOf("ALT_RE", 3, [1, 2], [1, 2, 3, 4, 5, 6]),
    fieldOf("ALT_IM", 3, [1, 2], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]),
  ]);
  const fallback = check([...pairFrames, renamed], {}, "renamed frame fallback");
  assert.ok(fallback[0].notes.some((n) => n.includes('Frame "f=4 Hz": no "DISPLACEMENT_REAL" field')));
});

test("frequencyResponseTable WASM matches TS for component mismatch, sparse/NaN fields, phase edge cases, stress layout and refusals", opts, () => {
  // re has 3 components, im has 2 (component c=2 spills into next row in TS);
  // missing ids, short values, NaN rows and phase mismatch all follow TS.
  const oddFields = [
    fieldOf("U_REAL", 3, [1, 2, 3, 3], [1, Number.NaN, 3, 2, 3, 4, 5]),
    fieldOf("U_IMAG", 2, [1, 3], [4, 5, 6, 7]),
    fieldOf("PHASE", 2, [1, 2, 3], [0.1, 0.2, Number.NaN, 0.4]),
  ];
  const oddFrames = [
    { label: "f=1 Hz", frameIndex: 0, model: model(oddFields) },
    { label: "f=2 Hz", frameIndex: 1, model: model(oddFields) },
  ];
  check(oddFrames, {}, "odd fields");
  const phaseFrames = [
    modalFrame("f=1 Hz", 0, 0.001, 0),
    modalFrame("f=2 Hz", 1, 0.025, Number.POSITIVE_INFINITY),
    modalFrame("f=3 Hz", 2, 0.03, Number.NaN),
  ];
  check(phaseFrames, {}, "non-finite modal phases");

  // Region membership with duplicate ids and missing ids in the subpart.
  const partWithDup = model(oddFields, 4, [part("P", [1, 1, 99, 3], [])]);
  check(
    [
      { label: "f=1 Hz", frameIndex: 0, model: partWithDup },
      { label: "f=2 Hz", frameIndex: 1, model: partWithDup },
    ],
    { regions: ["P"] },
    "region duplicates"
  );

  // Stress/von Mises branch still runs through the TS layout/tensor code.
  const stressFields = [
    ...pairFrame("f=1 Hz", 0, 0.1).model.fields,
    fieldOf("STRESS_REAL", 6, [1, 2], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], "Elemental"),
    fieldOf("STRESS_IMAG", 6, [1, 2], [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], "Elemental"),
  ];
  const stressFrame: FrequencyFrame = {
    label: "f=1 Hz",
    frameIndex: 0,
    model: model(stressFields, 4, [part("P", [1, 2], [1, 3])]),
  };
  const layout = { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 };
  check([stressFrame], { stressVariable: "STRESS", layout, regions: ["P"] }, "stress layout");
  check([stressFrame], { stressVariable: "STRESS", layout, shear: "engineering" }, "stress shear");

  // Validation/refusals are identical between host and TS paths.
  for (const [framesArg, options, label] of [
    [[], {}, "no frames"],
    [[pairFrame("f=1 Hz", 0, 0.1)], { variable: "NOPE" }, "missing variable"],
    [[pairFrame("f=1 Hz", 0, 0.1)], { stressVariable: "STRESS" }, "stress sans layout"],
    [[pairFrame("f=1 Hz", 0, 0.1)], { stressVariable: "STRESS", layout: { xx: 0 } as never }, "invalid layout"],
  ] as Array<[FrequencyFrame[], Parameters<typeof frequencyResponseTable>[1], string]>) {
    let gotMsg = "";
    let wantMsg = "";
    assert.throws(() => frequencyResponseTable(framesArg, options), (e: Error) => ((gotMsg = e.message), true));
    assert.throws(() => frequencyResponseTableTs(framesArg, options), (e: Error) => ((wantMsg = e.message), true));
    assert.equal(gotMsg, wantMsg, label);
  }
});

test("frequencyResponseTable WASM matches TS for peak ties, zero/negative images, empty regions and immutability", opts, () => {
  // Equal amplitudes: strict > keeps the first peak; zero image and zero real
  // values produce zero peaks.
  const tieFrames = [
    { label: "f=1 Hz", frameIndex: 0, model: model([
      fieldOf("U_REAL", 3, [1, 2], [1, 0, 0, 1, 0, 0]),
      fieldOf("U_IMAG", 3, [1, 2], [0, 0, 0, 0, 0, 0]),
    ]) },
    { label: "f=2 Hz", frameIndex: 1, model: model([
      fieldOf("U_REAL", 3, [1, 2], [1, 0, 0, 1, 0, 0]),
      fieldOf("U_IMAG", 3, [1, 2], [0, 0, 0, 0, 0, 0]),
    ]) },
  ];
  check(tieFrames, {}, "peak ties");
  const zeroFrames = [
    { label: "f=0 Hz", frameIndex: 0, model: model([
      fieldOf("U_REAL", 3, [1, 2], [0, 0, 0, 0, 0, 0]),
      fieldOf("U_IMAG", 3, [1, 2], [0, 0, 0, 0, 0, 0]),
    ]) },
    { label: "f=1 Hz", frameIndex: 1, model: model([
      fieldOf("U_REAL", 3, [1, 2], [0, 0, 0, 0, 0, 0]),
      fieldOf("U_IMAG", 3, [1, 2], [0, 0, 0, 0, 0, 0]),
    ]) },
  ];
  const zero = check(zeroFrames, {}, "zero amplitudes");
  assert.equal(zero[0].rows[0].displacementPeak, 0);
  assert.equal(zero[0].rows[0].accelerationPeak, 0);
  assert.equal(zero[0].peak?.frameIndex, 0);

  // Empty region row + every row peak undefined? Empty region gives peak row 0
  // still present with zero displacement; no undefined causing a crash.
  const regionless = model(
    [fieldOf("U_REAL", 1, [1], [5]), fieldOf("U_IMAG", 1, [1], [0])],
    1,
    [part("Empty", [])]
  );
  check(
    [{ label: "f=1 Hz", frameIndex: 0, model: regionless }],
    { regions: ["Empty"] },
    "empty region"
  );
});
