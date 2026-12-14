import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { adviseElementSize, adviseWavelengthSize } from "../problemtype/sizeAdvice";
import { yPlusAt } from "../problemtype/windTunnel/estimate";
import { parseMdpa } from "../parser/mdpaParser";
import { generateCase } from "../problemtype/generate";
import { defaultCaseState } from "../problemtype/api";
import { fluid } from "../problemtype/builtins/fluid";
import { parseHandoff } from "../problemtype/handoff";
import { publishRecommendedSize } from "../problemtype/handoffFile";

const air = [{ smpPath: "Fluid", lawId: "newtonian", values: { DENSITY: 1.2, DYNAMIC_VISCOSITY: 1.8e-5 } }];

test("fluid wall rule: the recommended height gives the target y+ back, with its inputs shown (item 33)", () => {
  const a = adviseElementSize("fluid", { refVelocity: 10 }, air, [0, 0, 0], [1, 0.2, 0.2], 30)!;
  assert.equal(a.rule, "wall-y-plus");
  assert.deepEqual(a.inputs, { velocity: 10, density: 1.2, dynamicViscosity: 1.8e-5, referenceLength: 1, targetYPlus: 30 });
  const back = yPlusAt({ speed: 10, density: 1.2, viscosity: 1.8e-5 }, 1, a.firstCellHeight);
  assert.ok(Math.abs(back - 30) / 30 < 1e-9);
  assert.ok(a.layers >= 1);
});

test("no rule or a missing input publishes nothing rather than a guess", () => {
  assert.equal(adviseElementSize("structural", { refVelocity: 10 }, air, [0, 0, 0], [1, 1, 1]), undefined);
  assert.equal(adviseElementSize("fluid", { refVelocity: 0 }, air, [0, 0, 0], [1, 1, 1]), undefined);
  assert.equal(adviseElementSize("fluid", { refVelocity: 10 }, [], [0, 0, 0], [1, 1, 1]), undefined);
  assert.equal(adviseElementSize("fluid", { refVelocity: 10 }, air, [0, 0, 0], [0, 0, 0]), undefined);
});

test("wall rule at the tutorial target y+ = 33 reproduces 33 within tolerance (item 33 remainder)", () => {
  // No recorded tutorial wall row exists in this repo (searched GiDInterface
  // examples and our docs), so the check is the analytic round-trip at the
  // tutorial's target: flat-plate air at 10 m/s over a 1 m plate.
  const a = adviseElementSize("fluid", { refVelocity: 10 }, air, [0, 0, 0], [1, 0.2, 0.2], 33)!;
  const back = yPlusAt({ speed: 10, density: 1.2, viscosity: 1.8e-5 }, 1, a.firstCellHeight);
  assert.ok(Math.abs(back - 33) / 33 < 0.2, `y+ back ${back}`);
});

const TET_MDPA = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
End Elements
Begin SubModelPart Solid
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

test("generateCase carries the recommendation; publishRecommendedSize merges without clobbering (item 33 remainder)", async () => {
  const state = defaultCaseState(fluid.decl);
  state.assignments = [{ conditionId: "parts", smpPath: "Solid", values: {} }];
  state.materials = [{ smpPath: "Solid", lawId: "newtonian_3d", values: { DENSITY: 1.2, DYNAMIC_VISCOSITY: 1.8e-5 } }];
  const section = fluid.decl.sections.find((s) => s.fields.some((f) => f.id === "refVelocity"))!;
  state.values[section.id] = { ...state.values[section.id], refVelocity: 10 };
  const out = await generateCase(fluid, parseMdpa(TET_MDPA), state, "cavity");
  assert.ok(out.recommendedSize, "wall rule applies to a fluid case with velocity and material");
  assert.equal(out.recommendedSize!.rule, "wall-y-plus");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-publish-"));
  try {
    const mesh = path.join(dir, "mesh.mdpa");
    fs.writeFileSync(mesh, "mesh");
    // No manifest: nothing is fabricated.
    assert.equal(publishRecommendedSize(mesh, { value: 0.01, rule: "wall-y-plus" }).published, false);
    assert.equal(fs.existsSync(mesh + ".handoff.json"), false);
    // Existing manifest: merged, foreign keys preserved, parseable by our reader.
    fs.writeFileSync(mesh + ".handoff.json", JSON.stringify({ kind: "cad-preview-handoff", version: 1, custom: { keep: true } }));
    const r = publishRecommendedSize(mesh, { value: out.recommendedSize!.firstCellHeight, rule: "wall-y-plus" });
    assert.equal(r.published, true);
    const merged = JSON.parse(fs.readFileSync(mesh + ".handoff.json", "utf8")) as Record<string, unknown>;
    assert.deepEqual(merged.custom, { keep: true });
    assert.ok(Math.abs((merged.recommendedElementSize as number) - out.recommendedSize!.firstCellHeight) < 1e-15);
    assert.equal(merged.recommendedSizeRule, "wall-y-plus");
    assert.equal(parseHandoff(JSON.stringify({ ...merged, outputs: [], parts: [], source: { sha256: "x" } }))?.recommendedSizeRule, "wall-y-plus");
    // Garbage manifest: left untouched.
    fs.writeFileSync(mesh + ".handoff.json", "not json{");
    assert.equal(publishRecommendedSize(mesh, { value: 0.02, rule: "wall-y-plus" }).published, false);
    assert.equal(fs.readFileSync(mesh + ".handoff.json", "utf8"), "not json{");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("wavelength rule: h <= lambda/5, from a wavelength or from c/f, nothing inferred (item 33)", () => {
  const a = adviseWavelengthSize({ wavelength: 2 })!;
  assert.equal(a.maxElementSize, 0.4);
  const b = adviseWavelengthSize({ frequency: 100, waveSpeed: 340 }, 10)!;
  assert.ok(Math.abs(b.maxElementSize - 0.34) < 1e-12);
  assert.deepEqual(b.inputs, { wavelength: 3.4, pointsPerWavelength: 10, frequency: 100, waveSpeed: 340 });
  assert.equal(adviseWavelengthSize({}), undefined);
  assert.equal(adviseWavelengthSize({ frequency: 100 }), undefined);
  assert.equal(adviseWavelengthSize({ wavelength: -1 }), undefined);
  assert.equal(adviseWavelengthSize({ wavelength: 2 }, 0), undefined);
});
