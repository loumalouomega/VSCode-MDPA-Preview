import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";
import {
  combineLoadCases,
  computeLoadEnvelope,
  computeMeshGeometryHash,
  detectNonlinearAnalysisType,
  prepareLiveCombine,
  type LoadedLoadCase,
} from "../parser/loadCaseCombine";
import { emptyViewState, serializeViewState, validateViewState } from "../parser/viewState";
import { toTemplate } from "../parser/viewTemplate";
import { VtkCellType } from "../parser/geometryMap";
import type { MdpaModel } from "../parser/types";
import { writeMeshFile } from "../parser/writers/meshWriter";
import { parseMeshFile } from "../parser/meshFileParser";
import { meshCombine } from "../mcp/tools";
import { runMeshAnalysis, WORKER_KINDS } from "../meshAnalysis";

function twoTriModel(dispValues: number[], shiftX = 0): MdpaModel {
  const coords = new Float32Array([
    0 + shiftX, 0, 0,
    1 + shiftX, 0, 0,
    1 + shiftX, 1, 0,
    0 + shiftX, 1, 0,
  ]);
  return {
    nodeIds: Int32Array.from([1, 2, 3, 4]),
    coords,
    nodeCount: 4,
    blocks: [
      {
        kind: "Elements",
        name: "Element2D3N",
        vtkCellType: VtkCellType.TRIANGLE,
        count: 2,
        stride: 3,
        entityIds: Int32Array.from([1, 2]),
        connectivity: Int32Array.from([1, 2, 3, 1, 3, 4]),
      },
    ],
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0 + shiftX, 0, 0], max: [1 + shiftX, 1, 0] },
    fields: [
      {
        kind: "Nodal",
        variable: "DISPLACEMENT",
        components: 3,
        ids: Int32Array.from([1, 2, 3, 4]),
        values: Float64Array.from(dispValues),
      },
    ],
  };
}

function asLoaded(label: string, filePath: string, model: MdpaModel, isNonlinear = false): LoadedLoadCase {
  return {
    label,
    path: filePath,
    model,
    meshHash: computeMeshGeometryHash(model),
    isNonlinear,
    analysisType: isNonlinear ? "non_linear" : "linear",
  };
}

test("linear combination 2*A + 3*B reproduces combined displacement and propagates gaps", () => {
  const mA = twoTriModel([1, 0, 0, 2, 0, 0, 3, 0, 0, Number.NaN, 0, 0]);
  const mB = twoTriModel([10, 1, 0, 20, 2, 0, 30, 3, 0, 40, 4, 0]);
  const cA = asLoaded("Case A", "a.vtu", mA);
  const cB = asLoaded("Case B", "b.vtu", mB);

  const res = combineLoadCases(
    mA,
    [
      { term: { path: "a.vtu", factor: 2 }, caseData: cA },
      { term: { path: "b.vtu", factor: 3 }, caseData: cB },
    ],
    { name: "2A+3B", terms: [{ path: "a.vtu", factor: 2 }, { path: "b.vtu", factor: 3 }] }
  );

  assert.equal(res.fields.length, 1);
  const disp = res.fields[0];
  assert.equal(disp.variable, "DISPLACEMENT");
  assert.equal(disp.values[0], 32); // 2*1 + 3*10
  assert.equal(disp.values[1], 3);  // 2*0 + 3*1
  assert.equal(disp.values[3], 64); // 2*2 + 3*20
  assert.ok(Number.isNaN(disp.values[9]), "gap at node 4 x must propagate as NaN");
  assert.equal(res.gaps, 1);
});

test("envelope max/min/absMax across three cases names the governing case at every node", () => {
  const m1 = twoTriModel([1, 0, 0, 5, 0, 0, -2, 0, 0, 0, 0, 0]);
  const m2 = twoTriModel([4, 0, 0, 2, 0, 0, -9, 0, 0, 0, 0, 0]);
  const m3 = twoTriModel([2, 0, 0, 3, 0, 0, 6, 0, 0, 0, 0, 0]);

  const envMax = computeLoadEnvelope(
    m1,
    [asLoaded("C1", "c1.vtu", m1), asLoaded("C2", "c2.vtu", m2), asLoaded("C3", "c3.vtu", m3)],
    { name: "EnvMax", mode: "absMax", sources: [{ path: "c1.vtu" }, { path: "c2.vtu" }, { path: "c3.vtu" }] }
  );

  assert.equal(envMax.fields.length, 1);
  assert.equal(envMax.governingFields.length, 1);
  const vals = envMax.fields[0].values;
  const gov = envMax.governingFields[0];
  assert.equal(gov.variable, "DISPLACEMENT_GOVERNING");
  // Node 1: max |x| is 4 from case 2
  assert.equal(vals[0], 4);
  assert.equal(gov.values[0], 2);
  // Node 2: max |x| is 5 from case 1
  assert.equal(vals[3], 5);
  assert.equal(gov.values[1], 1);
  // Node 3: max |x| is |-9|=9 from case 2
  assert.equal(vals[6], -9);
  assert.equal(gov.values[2], 2);
});

test("mismatched mesh is refused naming both hashes", () => {
  const m1 = twoTriModel([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 0);
  const m2 = twoTriModel([2, 0, 0, 2, 0, 0, 2, 0, 0, 2, 0, 0], 0.5);
  const h1 = computeMeshGeometryHash(m1);
  const h2 = computeMeshGeometryHash(m2);
  assert.notEqual(h1, h2);

  assert.throws(
    () =>
      combineLoadCases(
        m1,
        [
          { term: { path: "a.vtu", factor: 1 }, caseData: asLoaded("Case A", "a.vtu", m1) },
          { term: { path: "b.vtu", factor: 1 }, caseData: asLoaded("Case B", "b.vtu", m2) },
        ],
        { name: "Mismatch", terms: [{ path: "a.vtu", factor: 1 }, { path: "b.vtu", factor: 1 }] }
      ),
    (err: Error) => err.message.includes(h1) && err.message.includes(h2)
  );
});

test("detectNonlinearAnalysisType flags nonlinear solver settings", () => {
  assert.deepEqual(detectNonlinearAnalysisType({ solver_settings: { analysis_type: "non_linear" } }), {
    analysisType: "non_linear",
    isNonlinear: true,
  });
  assert.deepEqual(detectNonlinearAnalysisType({ solver_settings: { analysis_type: "linear" } }), {
    analysisType: "linear",
    isNonlinear: false,
  });
});

test("ViewState persists combinations and envelopes, and view templates strip them", () => {
  const v = emptyViewState();
  v.combinations = [{ name: "ULS", terms: [{ path: "dead.vtu", factor: 1.35 }, { path: "live.vtu", factor: 1.5 }] }];
  v.envelopes = [{ name: "MaxEnv", mode: "max", sources: [{ combination: "ULS" }] }];

  const raw = serializeViewState(v);
  const parsed = validateViewState(raw);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.view.combinations?.length, 1);
  assert.equal(parsed.view.combinations?.[0].terms[0].factor, 1.35);
  assert.equal(parsed.view.envelopes?.length, 1);
  assert.equal(parsed.view.envelopes?.[0].mode, "max");

  const tmpl = toTemplate(v, "Clean");
  assert.equal((tmpl.view as { combinations?: unknown }).combinations, undefined);
  assert.equal((tmpl.view as { envelopes?: unknown }).envelopes, undefined);
});

test("MCP mesh_combine and runMeshAnalysis loadCombine write derived mesh and emit nonlinear warning", async () => {
  assert.ok(WORKER_KINDS.has("loadCombine"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "load-combine-"));
  try {
    const caseADir = path.join(dir, "caseA");
    const caseBDir = path.join(dir, "caseB");
    fs.mkdirSync(caseADir, { recursive: true });
    fs.mkdirSync(caseBDir, { recursive: true });
    const pathA = path.join(caseADir, "resA.vtu");
    const pathB = path.join(caseBDir, "resB.vtu");
    const outPath = path.join(dir, "combined.vtu");

    const mA = twoTriModel([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
    const mB = twoTriModel([2, 0, 0, 2, 0, 0, 2, 0, 0, 2, 0, 0]);
    fs.writeFileSync(pathA, writeMeshFile(mA, ".vtu"), "utf8");
    fs.writeFileSync(pathB, writeMeshFile(mB, ".vtu"), "utf8");
    fs.writeFileSync(
      path.join(caseBDir, "ProjectParameters.json"),
      JSON.stringify({ solver_settings: { analysis_type: "non_linear" } }),
      "utf8"
    );

    const res = (await meshCombine({
      name: "2A+3B",
      terms: [
        { path: pathA, factor: 2 },
        { path: pathB, factor: 3 },
      ],
      outputPath: outPath,
    })) as { outputPath: string; linearityWarnings: string[]; baseHash: string };

    assert.ok(fs.existsSync(res.outputPath));
    assert.equal(res.linearityWarnings.length, 1);
    assert.ok(res.linearityWarnings[0].includes("non_linear"));

    const written = await parseMeshFile(res.outputPath);
    const disp = written.fields.find((f) => f.variable === "DISPLACEMENT")!;
    assert.equal(disp.values[0], 8); // 2*1 + 3*2

    const analysisReply = (await runMeshAnalysis(
      {
        type: "meshAnalysis",
        kind: "loadCombine",
        seq: 42,
        loadCombine: {
          mode: "envelope",
          def: { name: "Env", mode: "max", sources: [{ path: pathA }, { path: pathB }] },
        },
      },
      mA
    )) as { seq: number; loadCombineResult: { governingFields: Array<{ variable: string; values: Float64Array }> } };
    assert.equal(analysisReply.seq, 42);
    assert.equal(analysisReply.loadCombineResult.governingFields[0].variable, "DISPLACEMENT_GOVERNING");
    assert.equal(analysisReply.loadCombineResult.governingFields[0].values[0], 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function stressModel(tensor: number[]): MdpaModel {
  const model = twoTriModel(Array(12).fill(0));
  const mises = (t: number[]) =>
    Math.sqrt(0.5 * ((t[0] - t[1]) ** 2 + (t[1] - t[2]) ** 2 + (t[2] - t[0]) ** 2) + 3 * (t[3] ** 2 + t[4] ** 2 + t[5] ** 2));
  model.fields = [
    { kind: "Elemental", variable: "CAUCHY_STRESS_VECTOR", components: 6, ids: Int32Array.from([1, 2]), values: Float64Array.from([...tensor, ...tensor]) },
    { kind: "Elemental", variable: "VON_MISES_STRESS", components: 1, ids: Int32Array.from([1, 2]), values: Float64Array.from([mises(tensor), mises(tensor)]) },
  ];
  return model;
}

test("von Mises comes from the combined tensor, so opposite cases give zero stress", () => {
  const a = stressModel([100, 0, 0, 30, 0, 0]);
  const b = stressModel([-100, 0, 0, -30, 0, 0]);
  const loaded = [a, b].map((m, i) => ({ term: { path: `${i}.vtu`, factor: 1 }, caseData: asLoaded(`c${i}`, `${i}.vtu`, m) }));
  const res = combineLoadCases(a, loaded, { name: "cancel", terms: loaded.map((l) => l.term) });
  for (const f of res.fields) assert.ok(f.values.every((v) => v === 0), f.variable);
  assert.equal(res.fields.length, 2);
});

test("a derived quantity with no tensor is left out and named", () => {
  const a = stressModel([1, 0, 0, 0, 0, 0]);
  const loaded = [{ term: { path: "a.vtu", factor: 2 }, caseData: asLoaded("a", "a.vtu", a) }];
  const res = combineLoadCases(a, loaded, { name: "vm only", terms: [loaded[0].term], fields: ["VON_MISES_STRESS"] });
  assert.equal(res.fields.length, 0);
  assert.match(res.summary, /Left out.*VON_MISES_STRESS/);
});

test("the slider evaluation equals a fresh combination with the same factors", () => {
  const a = stressModel([100, 20, 0, 30, 0, 0]);
  const b = stressModel([-10, 40, 5, 0, 7, 0]);
  const load = (fa: number, fb: number) =>
    [a, b].map((m, i) => ({ term: { path: `${i}.vtu`, factor: i ? fb : fa }, caseData: asLoaded(`c${i}`, `${i}.vtu`, m) }));
  const run = (fa: number, fb: number) =>
    combineLoadCases(a, load(fa, fb), { name: "x", terms: load(fa, fb).map((l) => l.term) });
  const evaluate = prepareLiveCombine(run(1, 1).fields, [a.fields, b.fields]);
  assert.deepEqual(evaluate([1.25, -0.5]), run(1.25, -0.5).fields);
});
