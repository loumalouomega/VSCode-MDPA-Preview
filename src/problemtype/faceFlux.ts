// A face heat flux. ThermalFace reads FACE_HEAT_FLUX from the nodes, so it is
// written there; a face beside the loaded one shares its edge nodes and would
// take part of the flux, so every face with no flux or exchange of its own is
// switched off (it contributes nothing otherwise).

import type { JsonObject, JsonValue } from "./types";

export const FACE_FLUX_MODULE = "kkss_face_flux";

interface Process {
  python_module?: string;
  Parameters?: { model_part_name?: string; variable_name?: string };
}

/** Adds the switch-off process beside the flux processes; true when it did. */
export function isolateFaceFlux(document: JsonObject, warnings: string[]): boolean {
  const lists = Object.values((document.processes ?? {}) as Record<string, unknown>).filter(Array.isArray) as Process[][];
  const fluxList = lists.find((list) => list.some((p) => p.Parameters?.variable_name === "FACE_HEAT_FLUX"));
  if (!fluxList) return false;
  if ((document.solver_settings as JsonObject).solver_type === "conjugate_heat_transfer") {
    // The coupling passes its own flux through faces this cannot tell apart.
    warnings.push("Face heat flux in a conjugate heat transfer case: faces that share an edge with the loaded one receive part of it.");
    return false;
  }
  const faces = lists
    .flat()
    .filter((p) => p.Parameters?.variable_name === "FACE_HEAT_FLUX" || p.python_module === "apply_thermal_face_process")
    .map((p) => String(p.Parameters!.model_part_name));
  for (const root of new Set(faces.map((name) => name.split(".")[0]))) {
    fluxList.push({
      python_module: FACE_FLUX_MODULE,
      process_name: "IsolateFaceFlux",
      Parameters: { model_part_name: root, face_model_part_names: [...new Set(faces.filter((n) => n.split(".")[0] === root))] },
    } as unknown as Process & { [key: string]: JsonValue });
  }
  return true;
}

export function faceFluxProcessPy(): string {
  return `import KratosMultiphysics


def Factory(settings, model):
    return IsolateFaceFlux(model, settings["Parameters"])


class IsolateFaceFlux(KratosMultiphysics.Process):
    """Switches off the boundary faces that carry no flux or exchange of their own."""

    def __init__(self, model, settings):
        super().__init__()
        self.model = model
        self.root = settings["model_part_name"].GetString()
        self.faces = [name.GetString() for name in settings["face_model_part_names"].values()]

    def ExecuteInitialize(self):
        keep = {c.Id for name in self.faces for c in self.model[name].Conditions}
        for condition in self.model[self.root].Conditions:
            if condition.Id not in keep:
                condition.Set(KratosMultiphysics.ACTIVE, False)
`;
}
