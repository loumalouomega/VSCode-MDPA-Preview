import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { structural } from "../problemtype/builtins/structural";
import { defaultCaseState } from "../problemtype/api";
import { isFieldVisible } from "../problemtype/layout";
import { planCaseMesh } from "../problemtype/caseMesh";
import { generateCase as genCase } from "../problemtype/generate";
import { emitDiscreteConditions } from "../problemtype/emitDiscreteConditions";
import { frequencyResponseTable, frequencyResponseRecipe } from "../parser/frequencyResponse";
import type { CaseState } from "../problemtype/types";

const SQUARE = `Begin Properties 1
DENSITY 1000
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
End Nodes
Begin Elements Element3D8N
1 1 1 2 3 4 1 2 3 4
End Elements
Begin SubModelPart Parts
  Begin SubModelPartNodes
  1
  2
  3
  4
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  End SubModelPartElements
End SubModelPart
`;
const model = parseMdpa(`Begin Properties 1
DENSITY 1000
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 1
4 0 1 1
5 0 0 1
6 1 0 1
7 1 1 0
8 0 1 0
End Nodes
Begin Elements Element3D8N
1 1 1 2 7 8 5 6 3 4
End Elements
Begin SubModelPart Parts
  Begin SubModelPartNodes
  1
  2
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  End SubModelPartElements
End SubModelPart
`) as unknown as import("../parser/types").MdpaModel;

function harmState(assignments: CaseState["assignments"]): CaseState {
  const s = defaultCaseState(structural.decl);
  (s.values.problem as Record<string, unknown>).solverType = "harmonic_analysis";
  (s.values.problem as Record<string, unknown>).harmonicType = "modal";
  (s.values.problem as Record<string, unknown>).rayleighAlpha = 0.5;
  (s.values.problem as Record<string, unknown>).rayleighBeta = 0.01;
  s.assignments = [{ conditionId: "parts", smpPath: "Parts", values: {} }, ...assignments];
  s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: {} }];
  return s;
}

test("base excitation emits mass-scaled POINT_LOAD rows summing to -M·a", () => {
  const r = emitDiscreteConditions(model, [
    { smpPath: "Parts", conditionId: "baseExcitation", values: { axis: "y", amplitude: 0.5, amplitudeUnit: "g" } },
  ], { domainSize: 3, rotationDofs: false });
  assert.equal(r.added.length, 1);
  const f = r.model.fields.find((x) => x.variable === "POINT_LOAD")!;
  assert.ok(f);
  const sumY = f.values.reduce((a, v, i) => (i % 3 === 1 ? a + v : a), 0);
  // Total volume 1 m³ × density 1000 × (0.5 g = 4.903325) with sign -.
  assert.ok(Math.abs(sumY + 1000 * 4.903325) < 1, `sumY ${sumY}`);
  assert.ok(r.model.blocks.some((b) => b.name === "PointLoadCondition3D1N"));
  assert.ok(r.model.subModelParts.some((p) => p.path === "PartsBaseExcitation"));
});

test("harmonic sweep mapping: frequency range becomes the time stepping", async () => {
  const s = harmState([
    { conditionId: "baseExcitation", smpPath: "Parts", values: { axis: "z", amplitude: 1, amplitudeUnit: "g", frequencyMin: 1, frequencyMax: 11, frequencyPoints: 11 } },
  ]);
  const out = await genCase(structural as never, model, s, "case");
  // A single-stage modal harmonic case composes an eigen pre-stage (the modal
  // strategy reads its modes from the shared model part), and the sweep
  // range lands in TIME as angular frequency omega = 2*pi*f: the strategy's
  // factor is lambda - TIME^2 against eigenvalues lambda = omega^2.
  const doc = JSON.parse(out.projectParameters) as {
    stages: Record<string, { stage_settings: { problem_data: { start_time: number; end_time: number }; solver_settings: { time_stepping: { time_step: number } } } }>;
  };
  assert.deepEqual(Object.keys(doc.stages).sort(), ["eigen", "harmonic"]);
  const harmonic = doc.stages["harmonic"].stage_settings;
  // The stage starts one step early: Kratos solves at start_time + dt first,
  // so start_time = wMin - dt lands the first/final steps on wMin/wMax.
  assert.ok(Math.abs(harmonic.problem_data.start_time - 0) < 1e-9);
  assert.ok(Math.abs(harmonic.problem_data.end_time - 22 * Math.PI) < 1e-9);
  assert.ok(Math.abs(harmonic.solver_settings.time_stepping.time_step - 2 * Math.PI) < 1e-9);
});

test("base excitation refuses without harmonic analysis, damping, or a valid range", async () => {
  const noHarm = harmState([
    { conditionId: "baseExcitation", smpPath: "Parts", values: { axis: "z", amplitude: 1, frequencyMin: 0, frequencyMax: 10, frequencyPoints: 5 } },
  ]);
  (noHarm.values.problem as Record<string, unknown>).solverType = "static";
  await assert.rejects(() => genCase(structural as never, model, noHarm, "case"), /needs a harmonic analysis/);

  const undamped = harmState([
    { conditionId: "baseExcitation", smpPath: "Parts", values: { axis: "z", amplitude: 1, frequencyMin: 0, frequencyMax: 10, frequencyPoints: 5 } },
  ]);
  (undamped.values.problem as Record<string, unknown>).rayleighAlpha = 0;
  (undamped.values.problem as Record<string, unknown>).rayleighBeta = 0;
  await assert.rejects(() => genCase(structural as never, model, undamped, "case"), /no damping is set/);

  const badRange = harmState([
    { conditionId: "baseExcitation", smpPath: "Parts", values: { axis: "z", amplitude: 1, frequencyMin: 10, frequencyMax: 5, frequencyPoints: 5 } },
  ]);
  await assert.rejects(() => genCase(structural as never, model, badRange, "case"), /frequency range/);
});

test("Rayleigh damping fields are visible for harmonic analysis as well as dynamic", () => {
  const problem = structural.decl.sections.find((s) => s.id === "problem")!;
  const alpha = problem.fields.find((f) => f.id === "rayleighAlpha")!;
  const beta = problem.fields.find((f) => f.id === "rayleighBeta")!;
  for (const solverType of ["dynamic", "harmonic_analysis"]) {
    assert.equal(isFieldVisible(alpha, { solverType }), true, `${solverType} alpha`);
    assert.equal(isFieldVisible(beta, { solverType }), true, `${solverType} beta`);
  }
  for (const solverType of ["static", "eigen_value"]) {
    assert.equal(isFieldVisible(alpha, { solverType }), false, `${solverType} alpha`);
    assert.equal(isFieldVisible(beta, { solverType }), false, `${solverType} beta`);
  }
});

test("planCaseMesh forces a case copy carrying the base-excitation sibling", () => {
  // SQUARE3D-style hex model with density in Properties.
  const s = harmState([
    { conditionId: "baseExcitation", smpPath: "Parts", values: { axis: "x", amplitude: 0.2, amplitudeUnit: "g", frequencyMin: 0, frequencyMax: 10, frequencyPoints: 11 } },
  ]);
  const plan = planCaseMesh(structural as never, model, s, "case", true);
  assert.equal(plan.shouldWriteMesh, true);
  assert.ok(plan.caseModel.fields.some((f) => f.variable === "POINT_LOAD"));
});

function pairFrame(label: string, frameIndex: number, amp: number) {
  const mk = (variable: string, v: number) => ({
    kind: "Nodal" as const, variable, components: 3,
    ids: Int32Array.from([1, 2]), values: Float64Array.from([0, v, 0, 0, v * 0.5, 0]),
  });
  const m = {
    ...model,
    fields: [mk("DISPLACEMENT_REAL", amp), mk("DISPLACEMENT_IMAG", amp * 0.5)],
  } as unknown as import("../parser/types").MdpaModel;
  return { label, frameIndex, model: m };
}

function modalFrame(label: string, frameIndex: number, amp: number, phase: number) {
  const mk = (variable: string, v: number) => ({
    kind: "Nodal" as const, variable, components: 3,
    ids: Int32Array.from([1, 2]), values: Float64Array.from([0, v, 0, 0, v * 0.5, 0]),
  });
  const m = {
    ...model,
    fields: [mk("DISPLACEMENT", amp), mk("REACTION", phase)],
  } as unknown as import("../parser/types").MdpaModel;
  return { label, frameIndex, model: m };
}

test("frequency peaks read a modal amplitude/phase series (DISPLACEMENT + REACTION phase)", () => {
  // Bare numeric labels are TIME = omega (the modal strategy sweeps angular
  // frequency); DISPLACEMENT carries signed magnitudes and REACTION the
  // per-component phase, as ModalHarmonicAnalysisStrategy writes them.
  const frames = [
    modalFrame(String(2 * Math.PI * 1), 0, 0.001, 0),
    modalFrame(String(2 * Math.PI * 2), 1, 0.025, -Math.PI / 2),
    modalFrame(String(2 * Math.PI * 3), 2, 0.002, -Math.PI),
  ];
  const results = frequencyResponseTable(frames, { eigenFrequencies: [2] });
  const r = results[0];
  assert.ok(Math.abs((r.rows[1].frequencyHz ?? 0) - 2) < 1e-9);
  assert.ok(Math.abs((r.rows[1].displacementPeak ?? 0) - 0.025) < 1e-12);
  assert.ok(Math.abs((r.rows[1].phasePeakRad ?? 0) + Math.PI / 2) < 1e-12);
  assert.equal(r.peak?.frameIndex, 1);
  assert.ok(r.notes.some((n) => n.includes("Amplitude/phase series")));
  const { recipe } = frequencyResponseRecipe(results);
  assert.ok(recipe.series.some((s) => s.y === "displacementPeak:(whole mesh)"));
  // Explicit frequencies (VTK step labels carry no time) override labels.
  const stepped = [modalFrame("7", 0, 0.001, 0), modalFrame("8", 1, 0.025, -Math.PI / 2)];
  const r2 = frequencyResponseTable(stepped, { frequencies: [100, 200] });
  assert.equal(r2[0].rows[0].frequencyHz, 100);
  assert.equal(r2[0].rows[1].frequencyHz, 200);
  assert.equal(r2[0].peak?.frameIndex, 1);
});

test("frequency peaks: displacement, acceleration ω²·|u|, resonance amplification", () => {
  const frames = [
    pairFrame("f=1 Hz", 0, 0.001),
    pairFrame("f=2 Hz", 1, 0.025), // resonance: 25x the 1 Hz response
    pairFrame("f=3 Hz", 2, 0.002),
  ];
  const results = frequencyResponseTable(frames, { eigenFrequencies: [2] });
  assert.equal(results.length, 1);
  const r = results[0];
  assert.equal(r.rows[1].frequencyHz, 2);
  assert.ok(Math.abs((r.rows[1].displacementPeak ?? 0) - 0.025 * Math.sqrt(1.25)) < 1e-12);
  assert.ok(Math.abs((r.rows[1].accelerationPeak ?? 0) - (2 * Math.PI * 2) ** 2 * 0.025 * Math.sqrt(1.25)) < 1e-9);
  assert.equal(r.peak?.frameIndex, 1);
  assert.equal(r.rows[1].nearestEigenHz, 2);
  assert.equal(r.beyondHighestMode, true); // 3 Hz > highest known 2 Hz
  const { recipe } = frequencyResponseRecipe(results);
  assert.equal(recipe.presentation.xScale, "log");
  assert.equal(recipe.presentation.yScale, "log");
  assert.ok(recipe.series.length >= 2);
});
