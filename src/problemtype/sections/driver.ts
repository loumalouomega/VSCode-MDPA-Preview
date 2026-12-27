import type { GenContext } from "../types";

// VTK cell averages lose the variation between integration points. Keep the
// native order and local signs. The header pins the profile to the solved run.
export function beamDriver(driver: string, ctx: Pick<GenContext, "domainSize" | "materials" | "values">) {
  const form = String(ctx.values.elementBase);
  if ((!form.includes("Timoshenko") && !ctx.values.portal) || !["static", "dynamic"].includes(String(ctx.values.solverType))) return driver;
  const nonlinear = form.startsWith("NonLinear"),
    d = ctx.domainSize;
  const sections = ctx.materials.map((m) => ({
    name: m.smpPath,
    design: m.values.sectionDesign ? JSON.parse(String(m.values.sectionDesign)) : null,
  }));
  const header = JSON.stringify(JSON.stringify({ version: 1, form, dimension: d, sections }));
  const hook = `
            _beam_write(self._GetSolver().GetComputingModelPart())`;
  const helpers = String.raw`
_BEAM_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "beam-results.jsonl")
_BEAM_HEADER = json.loads(${header})

def _beam_start():
    km = KratosMultiphysics
    with open(_BEAM_PATH, "w", encoding="utf-8") as file:
        file.write(json.dumps(_BEAM_HEADER, allow_nan=False) + "\n")
    if _BEAM_HEADER["form"].startswith("NonLinear"):
        name = _BEAM_HEADER["form"] + str(_BEAM_HEADER["dimension"]) + "D2N"
        probe = km.Model()
        part = probe.CreateModelPart("BeamProbe")
        part.CreateNewNode(1, 0., 0., 0.)
        part.CreateNewNode(2, 1., 0., 0.)
        try:
            part.CreateNewElement(name, 1, [1,2], part.CreateNewProperties(1))
        except RuntimeError as err:
            raise RuntimeError(name + " is unavailable. Select a Kratos build with nonlinear Timoshenko beams or choose a linear formulation explicitly.") from err

def _beam_write(part):
    km = KratosMultiphysics
    info = part.ProcessInfo
    frame = {"step": int(info[km.STEP]), "time": float(info[km.TIME]), "members": []}
    for el in part.Elements:
        nodes = list(el.GetNodes())
        if len(nodes) != 2:
            continue
        def read(name):
            return list(el.CalculateOnIntegrationPoints(km.KratosGlobals.GetVariable(name), info))
        points = el.GetIntegrationPoints()
        names = ${d === 2 ? '["AXIAL_FORCE", "SHEAR_FORCE", "BENDING_MOMENT"]' : '["AXIAL_FORCE", "SHEAR_FORCE_Y", "SHEAR_FORCE_Z", "BENDING_MOMENT_X", "BENDING_MOMENT_Y", "BENDING_MOMENT_Z"]'}
        source = "Kratos"
        if ${nonlinear && d === 3 ? "True" : "False"}:
            def prop(key):
                return el.Properties[km.KratosGlobals.GetVariable(key)]
            E = prop("YOUNG_MODULUS")
            G = E / (2*(1+prop("POISSON_RATIO")))
            stiffness = [E*prop("CROSS_AREA"), G*prop("AREA_EFFECTIVE_Y"), G*prop("AREA_EFFECTIVE_Z"), G*prop("IT"), E*prop("I22"), E*prop("I33")]
            strains = ["AXIAL_STRAIN","SHEAR_STRAIN_Y","SHEAR_STRAIN_Z","BENDING_STRAIN_X","BENDING_STRAIN_Y","BENDING_STRAIN_Z"]
            forces = [[k*v for v in read(key)] for key,k in zip(strains,stiffness)]
            source = "Elastic recovery from Kratos generalized strains"
        else:
            forces = ${form === "CrLinearBeamElement" ? 'list(zip(*read("FORCE"))) + list(zip(*read("MOMENT")))' : '[read(name) for name in names]'}
        if not points or any(len(v)!=len(points) for v in forces):
            raise RuntimeError("Missing beam integration-point values for element " + str(el.Id))
        frame["members"].append({
            "element": el.Id, "property": el.Properties.Id, "source": source,
            "nodes": [{"id": n.Id, "x": [n.X0,n.Y0,n.Z0], "u": list(n.GetSolutionStepValue(km.DISPLACEMENT)),
                       "r": list(n.GetSolutionStepValue(km.ROTATION))} for n in nodes],
            "samples": [{"x":list(x), "values":[v[i] for v in forces]} for i,x in enumerate(points)]
        })
    if frame["members"]:
        with open(_BEAM_PATH, "a", encoding="utf-8") as file:
            file.write(json.dumps(frame,allow_nan=False)+"\n")

`;
  if (form.includes("Curved")) return driver;
  return driver
    .replace("def CreateAnalysisStageWithFlushInstance", () => helpers + "def CreateAnalysisStageWithFlushInstance")
    .replace(
      "    global_model = KratosMultiphysics.Model()",
      "    _beam_start()\n    global_model = KratosMultiphysics.Model()",
    )
    .replace("            super().FinalizeSolutionStep()", "            super().FinalizeSolutionStep()" + hook);
}
