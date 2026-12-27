import { geometry, actions, portalLoads, design, type Portal } from "./portal";
import { analyse } from "./analysis";
import type { GenContext } from "../types";

export function portalDriver(driver: string, ctx: Pick<GenContext, "domainSize" | "materials" | "values">) {
  if (!ctx.values.portal) return driver;
  const p: Portal = JSON.parse(String(ctx.values.portal)),
    model = geometry(p);
  const mass: Record<string, number> = {};
  for (const m of ctx.materials) mass[m.smpPath] = Number(m.values.DENSITY) * Number(m.values.CROSS_AREA);
  if (!p.spatial)
    for (const family of ["Ties", "Purlins", "Girts"])
      mass[family] = analyse(design(p, family)).properties.massPerLength;
  if (
    model.bars.some((b) => !(mass[b.group] > 0)) ||
    ctx.domainSize !== (p.spatial ? 3 : 2) ||
    ctx.values.elementBase !== (p.spatial ? "CrLinearBeamElement" : "LinearTimoshenkoBeamElement") ||
    ctx.values.solverType !== "static" ||
    ctx.values.analysisType !== "linear" ||
    ctx.values.timeStep !== 1 ||
    ctx.values.endTime !== actions(p).length
  )
    throw Error("Regenerate the portal with its full linear load sequence and material groups.");
  const data = { ...portalLoads(p, model, mass), cases: actions(p), params: p, ...model };
  const helper = String.raw`
_PORTAL = json.loads(${JSON.stringify(JSON.stringify(data))})
_BEAM_HEADER["portal"] = _PORTAL

def _apply_portal(part):
    km = KratosMultiphysics
    load = km.KratosGlobals.GetVariable("POINT_LOAD")
    case = _PORTAL["cases"][int(part.ProcessInfo[km.STEP])-1]
    if len(part.Elements) != len(_PORTAL["bars"]) or len(part.Nodes) != len(_PORTAL["nodes"]) or len(part.Conditions) != len(part.Nodes):
        raise RuntimeError("Regenerate the portal mesh and its load conditions")
    if part.ProcessInfo[km.STEP] == 1:
        for el in part.Elements:
            b = _PORTAL["bars"][el.Id-1]
            a, c = el.GetNodes()
            if [a.Id,c.Id] != [b["a"],b["b"]] or any(abs(x-y)>1e-8 for n in (a,c) for x,y in zip((n.X0,n.Y0,n.Z0),_PORTAL["nodes"][n.Id-1])):
                raise RuntimeError("Portal geometry changed. Regenerate the case.")
            if _PORTAL["params"]["spatial"] and b["family"] != "Braces":
                dx,dy = c.X0-a.X0,c.Y0-a.Y0
                axis = [-dy/b["length"],dx/b["length"],0.] if b["frame"] else [0.,1.,0.]
                el.SetValue(km.KratosGlobals.GetVariable("LOCAL_AXIS_2"), km.Array3(axis))
    for node in part.Nodes:
        for var in (km.DISPLACEMENT, km.ROTATION):
            node.SetSolutionStepValue(var,km.Array3([0.,0.,0.]))
    for cond in part.Conditions:
        node = cond.GetNodes()[0]
        v = km.Vector(3)
        for i in range(3):
            v[i] = sum(f*_PORTAL["loads"][key][node.Id-1][i] for key,f in case["factors"].items())
        cond.SetValue(load, v)

def _portal_frame(frame,part):
    km = KratosMultiphysics
    frame["case"] = _PORTAL["cases"][frame["step"]-1]["name"]
    frame["reactions"] = [{"node":i,"force":list(part.GetNode(i).GetSolutionStepValue(km.REACTION)),
                           "moment":list(part.GetNode(i).GetSolutionStepValue(km.KratosGlobals.GetVariable("REACTION_MOMENT")))}
                          for i in _PORTAL["supports"]]
    for m in frame["members"]:
        bar = _PORTAL["bars"][m["element"]-1]
        m.update({key:bar[key] for key in ("group","frame","bay")})
    print("Portal load case",frame["case"])
    _portal_collect(frame)

_PORTAL_ENVELOPE = {}
_PORTAL_SLS = []
_PORTAL_REACTIONS = []

def _portal_collect(frame):
    import csv
    name = frame["case"]
    p = _PORTAL["params"]
    labels = ["N","Vy","Vz","T","My","Mz"] if p["spatial"] else ["N","Vy","Mz"]
    u = {n["id"]:n["u"] for m in frame["members"] for n in m["nodes"]}
    if name.startswith("SLS_"):
        drift = max((u[i][0]**2+u[i][2]**2)**.5 for i in _PORTAL["eaves"])
        roof = max(abs(u[i][1]) for m in frame["members"] if "Rafters" in m["group"] for i in (n["id"] for n in m["nodes"]))
        _PORTAL_SLS.append([name,1000*drift,1000*roof,max(drift*p["drift"]/p["height"],roof*p["deflection"]/p["span"])])
    for r in frame["reactions"]:
        _PORTAL_REACTIONS.append([name,r["node"],*r["force"],*r["moment"]])
    for m in frame["members"]:
        for sample in m["samples"]:
            for key,v in zip(labels,sample["values"]):
                pair = _PORTAL_ENVELOPE.setdefault((m["group"],key),[(v,name,m["element"])]*2)
                if v<pair[0][0]: pair[0]=(v,name,m["element"])
                if v>pair[1][0]: pair[1]=(v,name,m["element"])
    if frame["step"] != len(_PORTAL["cases"]):
        return
    schedule = [[key,item["length"],item["mass"]] for key,item in _PORTAL["schedule"].items()]
    envelope = [[g,k,*lo,*hi] for (g,k),(lo,hi) in sorted(_PORTAL_ENVELOPE.items())]
    def path(key):
        return os.path.join(os.path.dirname(_BEAM_PATH),"portal-"+key)
    def table(key,title,columns,rows):
        with open(path(key+".csv"),"w",newline="",encoding="utf-8") as file:
            csv.writer(file).writerows([columns,*rows])
        def row(values,tag):
            return "<tr>"+"".join("<%s>%s</%s>"%(tag,format(x,".5g") if isinstance(x,float) else x,tag) for x in values)+"</tr>"
        return "<h2>"+title+"</h2><table>"+row(columns,"th")+"".join(row(r,"td") for r in rows)+"</table>"
    with open(path("report.html"),"w",encoding="utf-8") as file:
        file.write("""<!doctype html><meta charset=utf-8><title>Industrial portal</title>
        <style>body{font:15px system-ui;margin:4%;color:#142d40}th{background:#12475b;color:white}td,th{padding:.35em .6em;text-align:right}tr:nth-child(odd){background:#edf5f6}table{border-collapse:collapse;font-variant-numeric:tabular-nums}tr{break-inside:avoid}</style>
        <h1>Industrial portal · linear static analysis</h1>
        <p>Illustrative combinations only. Check stability, member resistance, connections and local design actions separately.</p>""")
        file.write("<p>Span %.3g m · eave drift limit %.3g mm · vertical roof limit %.3g mm. Ratios above 1 exceed a limit.</p>"%(p["span"],1000*p["height"]/p["drift"],1000*p["span"]/p["deflection"]))
        file.write(table("service","Serviceability",["Case","Drift mm","Roof mm","Max ratio"],_PORTAL_SLS))
        file.write(table("schedule","Modelled members",["Group","Length m","Mass kg"],schedule))
        file.write(table("envelopes","Sample extrema across all cases · N and N·m",["Group","Local","Min","Case","Element","Max","Case","Element"],envelope))
        file.write(table("reactions","Global reactions · N and N·m",["Case","Node","Fx","Fy","Fz","Mx","My","Mz"],_PORTAL_REACTIONS))

`;
  // Never publish a zero-load deck if the structural stage changes its hooks.
  const result = driver
    .replace("def _beam_start():", () => helper + "\ndef _beam_start():")
    .replace(
      "            try:\n                solver_result = super().SolveSolutionStep()",
      "            try:\n                _apply_portal(self._GetSolver().GetComputingModelPart())\n                solver_result = super().SolveSolutionStep()",
    )
    .replace('    if frame["members"]:', '    _portal_frame(frame,part)\n    if frame["members"]:')
    .replace(
      "        if False:",
      `        if _PORTAL["bars"][el.Id-1]["family"] == "Braces":
            axis = [nodes[1].X0-nodes[0].X0,nodes[1].Y0-nodes[0].Y0,nodes[1].Z0-nodes[0].Z0]
            du = nodes[1].GetSolutionStepValue(km.DISPLACEMENT) - nodes[0].GetSolutionStepValue(km.DISPLACEMENT)
            strain = sum(axis[i]*du[i] for i in range(3))/sum(v*v for v in axis)
            axial = strain*el.Properties[km.YOUNG_MODULUS]*el.Properties[km.KratosGlobals.GetVariable("CROSS_AREA")]
            forces = [[v]*len(points) for v in (axial,0,0,0,0,0)]
            source = "Linear truss EA strain"
        elif False:`,
    );
  if (
    !result.includes("_apply_portal(self._GetSolver()") ||
    !result.includes("    _portal_frame(frame,part)") ||
    !result.includes("def _apply_portal(part):") ||
    !result.includes("Linear truss EA strain")
  )
    throw Error("The generated analysis stage does not support portal loads.");
  return result;
}
