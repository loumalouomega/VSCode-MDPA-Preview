import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { convectionDiffusion } from "../problemtype/builtins/convectionDiffusion";
import { defaultCaseState } from "../problemtype/api";
import { generateCase as genCase } from "../problemtype/generate";
import {
  airProperties,
  classifyFace,
  correlationRange,
  faceConvectionCoefficient,
  horizontalCharLen,
  rayleigh,
  verticalCharLen,
} from "../parser/stillAir";
import { stillAirProcessPy } from "../problemtype/stillAirDriver";
import type { CaseState } from "../problemtype/types";

test("air properties interpolate the table and clamp at the ends", () => {
  const p = airProperties(300);
  assert.ok(Math.abs(p.nu - 20.15e-6) < 1e-12);
  assert.ok(Math.abs(airProperties(100).nu - 14.8e-6) < 1e-12);
  assert.ok(Math.abs(airProperties(999).nu - 31.5e-6) < 1e-12);
});

test("vertical plate: Churchill-Chu against a hand calculation", () => {
  // 100 mm vertical plate, surface 320 K in 300 K air (film 310 K).
  const L = 0.1;
  const { ra, props } = rayleigh(L, 20, 310);
  // Hand values at 310 K from the standard table.
  const nu = 21.24e-6, alpha = 29.7e-6, k = 0.02692, pr = 0.706;
  const beta = 1 / 310;
  const raHand = (9.81 * beta * 20 * L ** 3) / (nu * alpha);
  assert.ok(Math.abs(ra - raHand) / raHand < 1e-9);
  assert.ok(Math.abs(props.nu - nu) < 1e-12 && Math.abs(props.k - k) < 1e-12);
  const nuHand = (0.825 + (0.387 * raHand ** (1 / 6)) / (1 + (0.492 / pr) ** (9 / 16)) ** (8 / 27)) ** 2;
  const hHand = (nuHand * k) / L;
  const { h } = faceConvectionCoefficient("vertical", L, 320, 300);
  assert.ok(Math.abs(h - hHand) / hHand < 1e-9, `h ${h} vs hand ${hHand}`);
});

test("horizontal branches and classification", () => {
  const g: [number, number, number] = [0, -9.81, 0];
  assert.equal(classifyFace([0, 1, 0], g, true), "horizontalUp");
  assert.equal(classifyFace([0, -1, 0], g, true), "horizontalDown");
  assert.equal(classifyFace([0, -1, 0], g, false), "horizontalUp"); // cold plate facing down ~ hot facing up
  assert.equal(classifyFace([1, 0, 0], g, true), "vertical");
  const up = faceConvectionCoefficient("horizontalUp", 0.025, 320, 300);
  const down = faceConvectionCoefficient("horizontalDown", 0.025, 320, 300);
  assert.ok(up.h > down.h);
  assert.ok(correlationRange("horizontalDown")[1] === 1e9);
});

test("characteristic lengths: A/P horizontal, gravity extent vertical", () => {
  const square: [number, number, number][] = [[0, 0, 0], [0.1, 0, 0], [0.1, 0, 0.1], [0, 0, 0.1]];
  assert.ok(Math.abs(horizontalCharLen(square) - 0.025) < 1e-12);
  const wall: [number, number, number][] = [[0, 0, 0], [0.1, 0, 0], [0.1, 0.2, 0], [0, 0.2, 0]];
  assert.ok(Math.abs(verticalCharLen(wall, [0, -9.81, 0]) - 0.2) < 1e-12);
});

const SQUARE = `Begin Properties 0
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
Begin SubModelPart Parts
  Begin SubModelPartNodes
  1
  2
  3
  4
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  End SubModelPartElements
End SubModelPart
`;
const model = parseMdpa(SQUARE) as unknown as import("../parser/types").MdpaModel;

function thermalState(stillAir: boolean): CaseState {
  const s = defaultCaseState(convectionDiffusion.decl);
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    {
      conditionId: "thermalFace",
      smpPath: "Parts",
      values: { ambientTemperature: 300, addRadiation: true, emissivity: 0.9, addConvection: true, convectionCoefficient: 5, ...(stillAir ? { stillAir: true, gravity: [0, -9.81, 0] } : {}) },
    },
  ];
  s.materials = [{ smpPath: "Parts", lawId: "thermal", values: { DENSITY: 1000, CONDUCTIVITY: 0.6, SPECIFIC_HEAT: 4184 } }];
  return s;
}

test("still-air assignments register the driver process and write its module", async () => {
  const out = await genCase(convectionDiffusion as never, model, thermalState(true), "case");
  const doc = JSON.parse(out.projectParameters) as { processes: { list_other_processes: { python_module: string; process_name: string; Parameters: Record<string, unknown> }[] } };
  const entry = doc.processes.list_other_processes.find((p) => p.python_module === "kkss_still_air")!;
  assert.equal(entry.process_name, "StillAirProcess");
  assert.equal(entry.Parameters.ambient_temperature, 300);
  const file = out.extraFiles.find((f) => f.name === "kkss_still_air.py")!;
  assert.match(file.content, /class StillAirProcess/);
  // Kratos' process factory receives the whole list entry: Factory must unwrap
  // its Parameters block and read the Condition's Properties attribute.
  assert.match(file.content, /return StillAirProcess\(model, settings\["Parameters"\]\)/);
  assert.match(file.content, /props = cond\.Properties/);
  assert.equal(file.content, stillAirProcessPy());
});

test("without still-air no driver process or module is written (byte-identical path)", async () => {
  const out = await genCase(convectionDiffusion as never, model, thermalState(false), "case");
  assert.equal(out.extraFiles.some((f) => f.name === "kkss_still_air.py"), false);
  assert.doesNotMatch(out.projectParameters, /kkss_still_air/);
});

test("still-air without convection refuses by name", async () => {
  const s = thermalState(true);
  s.assignments[1].values.addConvection = false;
  await assert.rejects(() => genCase(convectionDiffusion as never, model, s, "case"), /enable "Add ambient convection"/);
});
