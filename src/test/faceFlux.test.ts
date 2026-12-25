import { test } from "node:test";
import assert from "node:assert/strict";
import { isolateFaceFlux } from "../problemtype/faceFlux";

const flux = { python_module: "assign_scalar_variable_process", Parameters: { model_part_name: "Thermal.Hot", variable_name: "FACE_HEAT_FLUX" } };
const exchange = { python_module: "apply_thermal_face_process", Parameters: { model_part_name: "Thermal.Air" } };
const document = (solver_type: string) => ({
  solver_settings: { solver_type },
  processes: { constraints_process_list: [structuredClone(flux), structuredClone(exchange)] },
});

test("faces without flux or exchange are switched off beside the flux process", () => {
  const out = document("stationary");
  assert.ok(isolateFaceFlux(out, []));
  const added = out.processes.constraints_process_list[2] as unknown as { Parameters: Record<string, unknown> };
  assert.deepEqual(added.Parameters, { model_part_name: "Thermal", face_model_part_names: ["Thermal.Hot", "Thermal.Air"] });
});

test("a case without a face flux is untouched, and a conjugate one only warns", () => {
  const none = { solver_settings: { solver_type: "stationary" }, processes: { constraints_process_list: [structuredClone(exchange)] } };
  assert.equal(isolateFaceFlux(none, []), false);
  assert.equal(none.processes.constraints_process_list.length, 1);
  const warnings: string[] = [];
  assert.equal(isolateFaceFlux(document("conjugate_heat_transfer"), warnings), false);
  assert.equal(warnings.length, 1);
});
