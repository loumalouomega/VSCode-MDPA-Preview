#!/usr/bin/env node
// Upstream probe for the optimization thermal primal (former roadmap item 77).
// Confirms against a real Kratos Python whether OptimizationApplication exposes
// any thermal/ConvectionDiffusion response type, or whether its standalone
// point_temperature adjoint response is not a BaseResponseFunction accepted by
// OptimizationApplication's ResponsesController. Exit 0 = blocked-upstream
// state recorded; 1 = unexpected result or probe failure; 2 = environment error.
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

const args = process.argv.slice(2);
let python = process.env.KRATOS_PYTHON || "python3";
let outPath = path.join("/tmp", "thermal-response-probe.json");
let timeoutMs = 60000;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--python") python = args[++i];
  else if (a === "--out") outPath = args[++i];
  else if (a === "--timeout") timeoutMs = Math.max(5, Number(args[++i]) || 60) * 1000;
  else if (a === "--help" || a === "-h") {
    console.log("probe-thermal-response: check OptimizationApplication thermal response support (former item 77)");
    process.exit(0);
  } else {
    console.error(`probe-thermal-response: unknown flag "${a}"`);
    process.exit(2);
  }
}

const marker = "KKSS_THERMAL_PROBE ";
const script = `import ast, inspect, json, platform
import KratosMultiphysics as KM
from KratosMultiphysics.OptimizationApplication import responses_controller as rc
from KratosMultiphysics.OptimizationApplication.responses import analysis_based_response_function_factory as af
from KratosMultiphysics.OptimizationApplication.responses import analysis_free_response_function_factory as aff
from KratosMultiphysics.ConvectionDiffusionApplication.response_functions import convection_diffusion_response_function_factory as cf
from KratosMultiphysics.ConvectionDiffusionApplication.response_functions import convection_diffusion_response as cr

def compared_types(mod):
    tree = ast.parse(inspect.getsource(mod))
    out = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Compare) and isinstance(node.left, ast.Name) and node.left.id in ("response_type", "response_name"):
            for comp in node.comparators:
                if isinstance(comp, ast.Constant) and isinstance(comp.value, str):
                    out.add(comp.value)
    return sorted(out)

controller = rc.CreateController(KM.Parameters("[]"), KM.Model(), None, None)
supported = list(getattr(controller, "supported_responses", []))
out = {
    "python": platform.python_version(),
    "optimization_supported_responses": sorted(supported),
    "optimization_analysis_based_response_types": compared_types(af),
    "optimization_analysis_free_response_types": compared_types(aff),
    "convection_diffusion_response_types": compared_types(cf),
    "responses_controller_mentions_point_temperature": "point_temperature" in inspect.getsource(rc),
    "convection_response_is_optimization_base_response": "BaseResponseFunction" in inspect.getsource(cr),
}
print(${JSON.stringify(marker)} + json.dumps(out))
`;
const run = spawnSync(python, ["-c", script], { encoding: "utf8", timeout: timeoutMs });
if (run.error || run.status !== 0) {
  console.error(`probe-thermal-response: could not probe ${python}: ${run.error?.message ?? (run.stderr || run.stdout || `exit ${run.status}`).slice(-1200)}`);
  process.exit(2);
}
const line = (run.stdout || "").split(/\r?\n/).reverse().find((l) => l.startsWith(marker));
if (!line) {
  console.error("probe-thermal-response: no probe marker in stdout");
  process.exit(1);
}
const probe = JSON.parse(line.slice(marker.length));
const thermalInOptimization = probe.optimization_supported_responses.some((name) => /temp|thermal|heat|convection|diffusion/i.test(name));
const blockedUpstream = !thermalInOptimization && !probe.responses_controller_mentions_point_temperature &&
  !probe.convection_response_is_optimization_base_response && probe.convection_diffusion_response_types.includes("point_temperature");
const report = {
  command: `node scripts/verify-optimization-rom/probe-thermal-response.mjs --python ${python}`,
  probe,
  verdict: blockedUpstream ? "blocked-upstream" : "needs-review",
  reason: blockedUpstream
    ? "OptimizationApplication's ResponsesController exposes no thermal/ConvectionDiffusion response type; ConvectionDiffusionApplication's point_temperature response is a standalone AdjointResponseFunction, not an OptimizationApplication BaseResponseFunction."
    : "Probe found a thermal response path or changed upstream shape; review and implement the thermal primal instead of keeping it blocked.",
};
fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
process.exit(blockedUpstream ? 0 : 1);
