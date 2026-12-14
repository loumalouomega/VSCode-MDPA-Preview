import * as assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { exceedingUtilisationSeed, limitCheckModel } from "../parser/limitCheck";
import {
  applyOp,
  opRecordFromMessage,
  parseOpsJson,
  serializeOps,
} from "../parser/operations";
import { buildPlotPreset, worstUtilisationPreset } from "../parser/plot/presets";
import { resolveSeed } from "../parser/selectionCore";
import type { MdpaModel } from "../parser/types";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import { plotPreset } from "../mcp/tools";

function makeBeamModel(): MdpaModel {
  return {
    properties: [
      { id: 1, variables: { YOUNG_MODULUS: { kind: "number", value: 210e9 } }, tables: [] },
      { id: 2, variables: { YOUNG_MODULUS: { kind: "number", value: 70e9 } }, tables: [] },
    ],
    nodeIds: Int32Array.from([1, 2, 3, 4, 5, 6]),
    coords: Float32Array.from([
      0, 0, 0,
      1, 0, 0,
      1, 1, 0,
      0, 1, 0,
      2, 0, 0,
      2, 1, 0,
    ]),
    nodeCount: 6,
    blocks: [
      {
        kind: "Elements",
        name: "Element2D4N",
        entityIds: Int32Array.from([1, 2]),
        propertyIds: Int32Array.from([1, 2]),
        connectivity: Int32Array.from([1, 2, 3, 4, 2, 5, 6, 3]),
        count: 2,
        stride: 4,
      },
    ],
    subModelParts: [
      {
        name: "Root",
        path: "Root",
        nodeIds: Int32Array.from([1, 2, 3, 4]),
        elementIds: Int32Array.from([1]),
        conditionIds: Int32Array.from([]),
        geometryIds: Int32Array.from([]),
        constraintIds: Int32Array.from([]),
        children: [],
      },
      {
        name: "Tip",
        path: "Tip",
        nodeIds: Int32Array.from([2, 5, 6, 3]),
        elementIds: Int32Array.from([2]),
        conditionIds: Int32Array.from([]),
        geometryIds: Int32Array.from([]),
        constraintIds: Int32Array.from([]),
        children: [],
      },
    ],
    meta: [],
    is3D: false,
    fields: [
      {
        kind: "Elemental",
        variable: "CAUCHY_STRESS_TENSOR",
        components: 6,
        ids: Int32Array.from([1, 2]),
        // Element 1: uniaxial sigma_xx = 200 MPa (M*c/I) -> von Mises = 200 MPa
        // Element 2: uniaxial sigma_xx = 10 MPa -> von Mises = 10 MPa
        values: Float64Array.from([
          200e6, 0, 0, 0, 0, 0,
          10e6, 0, 0, 0, 0, 0,
        ]),
      },
    ],
    constraints: [],
    diagnostics: [],
    bounds: { min: [0, 0, 0], max: [2, 1, 0] },
  };
}

const VOIGT_3D = { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 } as const;

test("limitCheck matches allowable / (M*c/I) and caps unloaded regions with provenance", () => {
  const m = makeBeamModel();
  // Allowable 250 MPa on Root, 250 MPa on Tip:
  // Element 1: SF = 250/200 = 1.25, util = 0.8
  // Element 2: SF = 250/10 = 25 -> capped at 15, util = 10/250 = 0.04
  const out = limitCheckModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
    allowables: { Root: 250e6, Tip: 250e6 },
    cap: 15,
  });
  assert.ok(!("problem" in out), "problem" in out ? out.problem : "");
  const sf = out.model.fields.find((f) => f.variable === "SAFETY_FACTOR")!;
  const util = out.model.fields.find((f) => f.variable === "UTILISATION")!;
  assert.ok(sf && util);
  assert.equal(sf.kind, "Elemental");
  assert.ok(Math.abs(sf.values[0] - 1.25) < 1e-12);
  assert.equal(sf.values[1], 15);
  assert.ok(Math.abs(util.values[0] - 0.8) < 1e-12);
  assert.ok(Math.abs(util.values[1] - 0.04) < 1e-12);
  assert.equal(out.result.capped, 1);
  assert.equal(out.result.gaps, 0);
  assert.ok(sf.provenance?.includes("cap=15"));
  assert.ok(out.result.provenance.includes("cap=15"));
});

test("limitCheck leaves parts without allowable and zero-stress entities as NaN gaps", () => {
  const m = makeBeamModel();
  m.fields[0].values = Float64Array.from([
    0, 0, 0, 0, 0, 0, // zero stress on Element 1
    100e6, 0, 0, 0, 0, 0, // Element 2 has no allowable
  ]);
  const out = limitCheckModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
    allowables: { Root: 250e6 },
  });
  assert.ok(!("problem" in out));
  const sf = out.model.fields.find((f) => f.variable === "SAFETY_FACTOR")!;
  const util = out.model.fields.find((f) => f.variable === "UTILISATION")!;
  assert.ok(Number.isNaN(sf.values[0]), "zero equivalent stress must be NaN, not Infinity");
  assert.ok(Number.isNaN(util.values[0]), "zero equivalent stress must be NaN, not 0");
  assert.ok(Number.isNaN(sf.values[1]), "part without allowable must be NaN");
  assert.ok(Number.isNaN(util.values[1]), "part without allowable must be NaN");
  assert.equal(out.result.gaps, 2);
});

test("limitCheck supports propertiesAllowables, tresca/principalMax, and exceeding seed", () => {
  const m = makeBeamModel();
  m.fields[0].values = Float64Array.from([
    300e6, 0, 0, 0, 0, 0,
    100e6, 0, 0, 0, 0, 0,
  ]);
  const out = limitCheckModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
    measure: "tresca",
    propertiesAllowables: { "1": 250e6, "2": 250e6 },
  });
  assert.ok(!("problem" in out));
  assert.equal(out.result.exceeding, 1);

  const seed = exceedingUtilisationSeed("Elemental");
  const resolved = resolveSeed(out.model, seed);
  assert.deepEqual([...resolved.kinds.Elements], [1]);
});

test("limitCheck refuses invalid inputs by name", () => {
  const m = makeBeamModel();
  const noAllow = limitCheckModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
  });
  assert.ok("problem" in noAllow && /allowable/i.test(noAllow.problem));

  const badAllow = limitCheckModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
    allowables: { Root: -10 },
  });
  assert.ok("problem" in badAllow && /positive/i.test(badAllow.problem));

  const missingField = limitCheckModel(m, {
    variable: "NO_SUCH_FIELD",
    layout: VOIGT_3D,
    allowables: { Root: 100 },
  });
  assert.ok("problem" in missingField && /NO_SUCH_FIELD/.test(missingField.problem));
});

test("limitCheck round-trips through opRecordFromMessage, applyOp, and recipes", () => {
  const raw = {
    op: "limitCheck",
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
    measure: "vonMises",
    allowables: { Root: 250e6, Tip: 250e6 },
    cap: 15,
  };
  const rec = opRecordFromMessage(raw);
  assert.ok(rec && rec.op === "limitCheck");
  const json = serializeOps([rec], "beam.mdpa");
  const parsed = parseOpsJson(json);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.operations.length, 1);
  const applied = applyOp(makeBeamModel(), parsed.operations[0]);
  assert.ok(!applied.noop);
  assert.ok(applied.model.fields.some((f) => f.variable === "SAFETY_FACTOR"));
  assert.ok(applied.model.fields.some((f) => f.variable === "UTILISATION"));
});

test("worstUtilisation plot preset builds bar recipe and names worstPart", async () => {
  const m = makeBeamModel();
  const checked = limitCheckModel(m, {
    variable: "CAUCHY_STRESS_TENSOR",
    layout: VOIGT_3D,
    allowables: { Root: 250e6, Tip: 250e6 },
  });
  assert.ok(!("problem" in checked));

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "limit-check-"));
  const filePath = path.join(dir, "beam.mdpa");
  await fs.writeFile(filePath, writeMdpa(checked.model), "utf8");

  const recipe = worstUtilisationPreset({ path: filePath, regions: ["Root", "Tip"] });
  assert.equal(recipe.presentation.family, "bar");
  assert.deepEqual(
    buildPlotPreset("worstUtilisation", { path: filePath, regions: ["Root", "Tip"] }),
    recipe
  );

  const res = (await plotPreset({
    preset: "worstUtilisation",
    params: { path: filePath, regions: ["Root", "Tip"] },
    evaluate: true,
  })) as { worstPart?: { region: string; utilisation: number }; series: Array<{ name: string; points: Array<{ y: number }> }> };
  assert.equal(res.worstPart?.region, "Root");
  assert.ok(Math.abs((res.worstPart?.utilisation ?? 0) - 0.8) < 1e-6);

  await fs.rm(dir, { recursive: true, force: true });
});
