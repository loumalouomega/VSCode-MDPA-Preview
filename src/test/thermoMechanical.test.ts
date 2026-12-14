import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { structural } from "../problemtype/builtins/structural";
import { defaultCaseState } from "../problemtype/api";
import { generateCase as genCase } from "../problemtype/generate";
import { resolveFieldSources } from "../problemtype/fieldSourceResolve";
import { hasTemperatureInput, structuralMainKratosPy } from "../problemtype/mainKratosTemplate";
import type { CaseState } from "../problemtype/types";

const SQUARE3D = `Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 1 0 1
7 1 1 1
8 0 1 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 5
2 0 2 3 4 6
3 0 3 4 6 7
4 0 3 5 4 8
5 0 2 5 6 3
End Elements
Begin SubModelPart Parts
  Begin SubModelPartNodes
  1
  2
  3
  4
  5
  6
  7
  8
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  2
  3
  4
  5
  End SubModelPartElements
End SubModelPart
`;
const model = parseMdpa(SQUARE3D) as unknown as import("../parser/types").MdpaModel;

function thermalState(): CaseState {
  const s = defaultCaseState(structural.decl);
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts", values: {} },
    { conditionId: "temperature", smpPath: "Parts", values: { value: 350, constrained: false } },
  ];
  s.materials = [{ smpPath: "Parts", lawId: "thermal_elastic_3d", values: {} }];
  return s;
}

test("constant temperature: materials carry the thermal keys, driver declares TEMPERATURE", async () => {
  const s = thermalState();
  const out = await genCase(structural as never, model, s, "case");
  const mats = JSON.parse(out.materials) as { properties: { Material: { Variables: Record<string, unknown>; constitutive_law: { name: string } } }[] };
  const m = mats.properties[0].Material;
  assert.equal(m.constitutive_law.name, "ThermalElasticIsotropic3D");
  assert.equal(m.Variables.THERMAL_EXPANSION_COEFFICIENT, 0.000012);
  assert.equal(m.Variables.REFERENCE_TEMPERATURE, 293.15);
  assert.match(out.mainScript, /AddNodalSolutionStepVariable\(KratosMultiphysics\.TEMPERATURE\)/);
  const doc = JSON.parse(out.projectParameters) as { processes: { constraints_process_list: { Parameters: { variable_name: string; value: number } }[] } };
  const proc = doc.processes.constraints_process_list.find((p) => p.Parameters.variable_name === "TEMPERATURE")!;
  assert.equal(proc.Parameters.value, 350);
});

test("without a temperature input the driver is byte-identical to the base", async () => {
  assert.equal(hasTemperatureInput({ assignments: [], materials: [] }), false);
  assert.equal(
    structuralMainKratosPy({ assignments: [], materials: [{ lawId: "linear_elastic_3d" }] }),
    structuralMainKratosPy({ assignments: [], materials: [] })
  );
  const s = defaultCaseState(structural.decl);
  s.assignments = [{ conditionId: "parts", smpPath: "Parts", values: {} }];
  s.materials = [{ smpPath: "Parts", lawId: "linear_elastic_3d", values: {} }];
  const out = await genCase(structural as never, model, s, "case");
  assert.doesNotMatch(out.mainScript, /KratosMultiphysics\.TEMPERATURE/);
});

test("thermal law without a Temperature assignment refuses by name", async () => {
  const s = thermalState();
  s.assignments = s.assignments.filter((a) => a.conditionId !== "temperature");
  await assert.rejects(() => genCase(structural as never, model, s, "case"), /assign a "Temperature" condition first/);
});

test("a negative expansion coefficient refuses by name", async () => {
  const s = thermalState();
  s.materials[0].values.THERMAL_EXPANSION_COEFFICIENT = -1e-5 as never;
  await assert.rejects(() => genCase(structural as never, model, s, "case"), /is negative/);
});

test("thermal law under an eigenvalue analysis refuses by name", async () => {
  const s = thermalState();
  (s.values.problem as Record<string, unknown>).solverType = "eigen_value";
  await assert.rejects(() => genCase(structural as never, model, s, "case"), /eigenvalue/);
});

test("field-source temperature lands as TEMPERATURE NodalData; the Assign is omitted", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "thermo-fs-"));
  try {
    const srcText = SQUARE3D + `Begin NodalData TEMPERATURE
1 0 300
2 0 310
3 0 320
4 0 330
5 0 340
6 0 350
7 0 360
8 0 370
End NodalData
`;
    fs.writeFileSync(path.join(dir, "thermal.mdpa"), srcText);
    const s = thermalState();
    (s.assignments[1].values as Record<string, never>).value = { fieldSource: { file: "thermal.mdpa", field: "TEMPERATURE", match: "same" } } as never;
    const resolved = await resolveFieldSources(dir, model, s, structural.decl);
    const t = resolved.model.fields.find((f) => f.kind === "Nodal" && f.variable === "TEMPERATURE")!;
    assert.deepEqual([...t.values], [300, 310, 320, 330, 340, 350, 360, 370]);
    const out = await genCase(structural as never, resolved.model, s, "case");
    const doc = JSON.parse(out.projectParameters) as { processes: { constraints_process_list: { Parameters: { variable_name: string } }[] } };
    assert.equal(doc.processes.constraints_process_list.some((p) => p.Parameters.variable_name === "TEMPERATURE"), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
