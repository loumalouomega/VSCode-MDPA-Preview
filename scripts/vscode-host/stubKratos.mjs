// A tiny stdlib-only stand-in for Kratos used by the packaged run checks
// (roadmap items 70 and 104). The generated MainKratos.py runs unmodified: the
// fake StructuralMechanicsAnalysis writes the same versioned convergence records
// the structural adapter emits, honours the cooperative stop sentinel through
// the real template loop, and finalizes on the way out. No Kratos is installed.
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const KRATOS_INIT = `import json

class _Value:
    def __init__(self, value):
        self.value = value
    def GetString(self):
        return str(self.value)
    def GetInt(self):
        return int(self.value)
    def GetDouble(self):
        return float(self.value)
    def GetBool(self):
        return bool(self.value)

class Parameters:
    def __init__(self, text):
        self.data = json.loads(text)
    def __getitem__(self, key):
        return _Value(self.data[key])

class Model:
    pass

class _Kernel:
    def Version(self):
        return "stub-kratos-10.4"

class _KratosGlobals:
    Kernel = _Kernel()

KratosGlobals = _KratosGlobals()

class _ParallelUtilities:
    @staticmethod
    def SetNumThreads(n):
        pass
    @staticmethod
    def GetNumThreads():
        return 1

ParallelUtilities = _ParallelUtilities()

STEP = "STEP"
TIME = "TIME"
NL_ITERATION_NUMBER = "NL_ITERATION_NUMBER"
RESIDUAL_NORM = "RESIDUAL_NORM"
CONVERGENCE_RATIO = "CONVERGENCE_RATIO"
`;

const STRUCTURAL_STAGE = `import os
import time

import KratosMultiphysics as K


class _Settings:
    def __init__(self):
        self.analysis_type = "non_linear"
        self.convergence_criterion = "residual_criterion"
    def Has(self, name):
        return name in ("analysis_type", "convergence_criterion")
    def __getitem__(self, name):
        if name == "analysis_type":
            return K._Value(self.analysis_type)
        if name == "convergence_criterion":
            return K._Value(self.convergence_criterion)
        return K._Value(0)


class _ProcessInfo:
    def __init__(self):
        self.data = {
            K.STEP: 0,
            K.TIME: 0.0,
            K.NL_ITERATION_NUMBER: 1,
            K.RESIDUAL_NORM: 0.0,
            K.CONVERGENCE_RATIO: 0.0,
        }
    def Has(self, name):
        return name in self.data
    def __getitem__(self, name):
        return self.data[name]


class _ModelPart:
    def __init__(self, info):
        self.ProcessInfo = info


class _Solver:
    def __init__(self, info):
        self.settings = _Settings()
        self.info = info
    def GetComputingModelPart(self):
        return _ModelPart(self.info)


class StructuralMechanicsAnalysis:
    parallel_type = "OpenMP"

    def __init__(self, model, parameters):
        self.model = model
        self.parameters = parameters
        self.step = 0
        self.time = 0.0
        self.max_steps = int(os.environ.get("KKSS_STUB_MAX_STEPS", "200"))
        self.sleep_seconds = float(os.environ.get("KKSS_STUB_SLEEP", "0.02"))
        self.diverge = os.environ.get("KKSS_STUB_DIVERGE", "0") == "1"
        self.info = _ProcessInfo()
        self.solver = _Solver(self.info)

    def _GetSolver(self):
        return self.solver

    def Initialize(self):
        self.started = time.time()

    def KeepAdvancingSolutionLoop(self):
        return self.step < self.max_steps

    def SolveSolutionStep(self):
        self.step += 1
        self.time += 0.1
        self.info.data[K.STEP] = self.step
        self.info.data[K.TIME] = self.time
        self.info.data[K.NL_ITERATION_NUMBER] = 1
        if self.diverge and self.step > 12:
            residual = 0.05 * (2.0 ** (self.step - 12))
        else:
            residual = 0.1 / float(self.step)
        self.info.data[K.RESIDUAL_NORM] = residual
        self.info.data[K.CONVERGENCE_RATIO] = residual
        if self.sleep_seconds > 0:
            time.sleep(self.sleep_seconds)
        return True

    def FinalizeSolutionStep(self):
        pass

    def Finalize(self):
        with open("finalized", "w") as handle:
            handle.write("yes\\n")

    def Run(self):
        try:
            os.remove("finalized")
        except OSError:
            pass
        self.Initialize()
        while self.KeepAdvancingSolutionLoop():
            self.SolveSolutionStep()
            self.FinalizeSolutionStep()
        self.Finalize()
`;

/**
 * Writes a fake Kratos package and a wrapper executable at `root/fake-python`
 * that runs the system python3 with the stubs on PYTHONPATH. Returns the
 * wrapper's absolute path (use it as kratos.pythonPath). The stub reads
 * KKSS_STUB_MAX_STEPS / KKSS_STUB_SLEEP / KKSS_STUB_DIVERGE from its environment.
 */
export function installStubKratos(root) {
  const stubs = join(root, "stubs");
  const pkg = join(stubs, "KratosMultiphysics");
  const app = join(pkg, "StructuralMechanicsApplication");
  mkdirSync(app, { recursive: true });
  writeFileSync(join(pkg, "__init__.py"), KRATOS_INIT);
  writeFileSync(join(app, "__init__.py"), "");
  writeFileSync(join(app, "structural_mechanics_analysis.py"), STRUCTURAL_STAGE);
  const wrapper = join(root, "fake-python");
  writeFileSync(
    wrapper,
    `#!/bin/sh\nexport PYTHONPATH='${stubs}'\nexec python3 "$@"\n`
  );
  chmodSync(wrapper, 0o755);
  return wrapper;
}
