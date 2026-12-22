/**
 * The default MainKratos.py written next to the generated ProjectParameters.json.
 * Ported from GiDInterface's kratos.gid/exec/MainKratos.py: reads the JSON,
 * imports the module named in parameters["analysis_stage"], derives the
 * AnalysisStage class name from the module name and runs the simulation
 * (with periodic stdout flushing so terminal output stays live under OpenMP).
 */

import { MULTISTAGE_WRAPPER_MODULE } from "./multistage";

/** The cooperative-stop check every driver shares: the launcher names a file and the run it addresses. */
export const STOP_REQUESTED_PY = `def StopRequested():
    # Cooperative stop: the launcher names a file (KRATOS_PREVIEW_STOP_FILE) and
    # the run it addresses (KRATOS_PREVIEW_RUN_ID). Only a file holding THIS
    # run's id counts, so a leftover from an earlier run cannot stop this one.
    # Standalone launches set neither variable and this is a no-op.
    stop_file = os.environ.get("KRATOS_PREVIEW_STOP_FILE")
    run_id = os.environ.get("KRATOS_PREVIEW_RUN_ID")
    if not stop_file or not run_id:
        return False
    try:
        with open(stop_file, "r") as handle:
            return handle.read().strip() == run_id
    except OSError:
        return False

`;

/**
 * Tracked terminal runs (roadmap item 70): the preamble every generated
 * driver runs so that a case started with `python MainKratos.py` in any
 * terminal appears in Kratos Runs. The extension never owns the process, so
 * the driver itself maintains the `<stem>.kratosrun.json` sidecar that
 * `RunManager.restore()` reads: a start record with its own pid and start
 * time, and the terminal record at exit. Signals are never sent from this
 * side; only the cooperative stop file is honoured.
 *
 * Identity handshake, all files beside the case (cwd), stdlib only:
 * - `.kratoslaunch.json`: written by the launcher for a tracked terminal run
 *   (run id, sidecar path, stop file, stem, argv). Claimed here by reading
 *   and deleting it, so a second starter cannot adopt the same launch.
 * - otherwise, exactly one `*.kratosrun.json` beside us means a person started
 *   the solver by hand: it is adopted with a fresh `manual-…` run id, keeping
 *   the sidecar's stem and argv. Anything else (no sidecar, several of them,
 *   or a sidecar whose record still reads live) runs untracked, exactly as
 *   before this contract existed.
 * A live pid is trusted only together with the start time read here from
 * /proc/<pid>/stat (field 22); a reused pid reads as orphaned, never running.
 * Killed from outside (SIGKILL, terminal closed) the driver never runs again,
 * so no terminal record is written and the run reads orphaned, not running.
 */
export const KRATOS_TRACKING_PY = `def KkssReadJsonFile(path):
    import json as _json
    try:
        with open(path, "r") as handle:
            value = _json.load(handle)
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def KkssWriteJsonFile(path, record):
    import json as _json
    import os as _os
    tmp = "%s.%d.tmp" % (path, _os.getpid())
    try:
        with open(tmp, "w") as handle:
            _json.dump(record, handle, indent=2)
            handle.write("\\n")
        _os.replace(tmp, path)
    except OSError:
        try:
            _os.remove(tmp)
        except OSError:
            pass


def KkssPidStartTicks(pid):
    try:
        with open("/proc/%d/stat" % pid, "r") as handle:
            text = handle.read()
        after = text.rsplit(")", 1)[1].split()
        ticks = int(after[19])
    except (OSError, ValueError, IndexError):
        return None
    return ticks if ticks >= 0 else None


def KkssPidAlive(pid):
    import os as _os
    try:
        _os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False


def KkssStopFileFor(sidecar_path):
    if sidecar_path.endswith(".kratosrun.json"):
        return sidecar_path[: -len(".kratosrun.json")] + ".kratosstop"
    return None


def KkssScriptHonoursStop():
    try:
        with open(__file__, "r") as handle:
            return "KRATOS_PREVIEW_STOP_FILE" in handle.read()
    except OSError:
        return False


def KkssTrackClaim():
    import glob as _glob
    import os as _os
    import uuid as _uuid
    launch = _os.path.join(_os.getcwd(), ".kratoslaunch.json")
    try:
        with open(launch, "r") as handle:
            import json as _json
            claim = _json.load(handle)
        try:
            _os.remove(launch)
        except OSError:
            pass
        if isinstance(claim, dict) and isinstance(claim.get("runId"), str) and claim["runId"]:
            sidecar = claim.get("sidecar")
            if isinstance(sidecar, str) and sidecar:
                return {
                    "sidecar": sidecar,
                    "runId": claim["runId"],
                    "stopFile": claim.get("stopFile") if isinstance(claim.get("stopFile"), str) else None,
                    "stem": claim.get("stem") if isinstance(claim.get("stem"), str) else "",
                    "argv": claim.get("argv") if isinstance(claim.get("argv"), list) else None,
                    "launchedBy": "extension",
                }
    except (OSError, ValueError):
        pass
    try:
        cands = sorted(_glob.glob(_os.path.join(_os.getcwd(), "*.kratosrun.json")))
    except OSError:
        return None
    if len(cands) != 1:
        return None
    existing = KkssReadJsonFile(cands[0])
    if not existing:
        return None
    # Hands off anything that might still belong to a live run: a record that
    # reads live with a live pid — or no pid to check, the detached maybe —
    # may still be owned, including a tracked terminal run whose driver has
    # not started yet. A live record with a dead pid is a corpse to take over.
    if existing.get("status") in ("running", "starting", "detached"):
        pid = existing.get("pid")
        if not isinstance(pid, int) or KkssPidAlive(pid):
            return None
    return {
        "sidecar": cands[0],
        "runId": "manual-%s" % _uuid.uuid4().hex[:12],
        "stopFile": None,
        "stem": existing.get("stem", ""),
        "argv": None,
        "launchedBy": "manual",
    }


def KkssTrackStart():
    import os as _os
    import time as _time
    claim = KkssTrackClaim()
    if claim is None:
        return None
    prev = KkssReadJsonFile(claim["sidecar"]) or {}
    pid = _os.getpid()
    stop = claim.get("stopFile")
    if not stop and KkssScriptHonoursStop():
        stop = KkssStopFileFor(claim["sidecar"])
    record = dict(prev)
    record.update({
        "version": 1,
        "runId": claim["runId"],
        "stem": claim.get("stem") or prev.get("stem", ""),
        "status": "running",
        "launchMode": "terminal",
        "argv": claim.get("argv") or prev.get("argv") or ["python", _os.path.basename(__file__)],
        "startedAt": int(_time.time() * 1000),
        "pid": pid,
        "selfReported": True,
        "launchedBy": claim.get("launchedBy", "manual"),
    })
    ticks = KkssPidStartTicks(pid)
    if ticks is not None:
        record["pidStartTicks"] = ticks
    if stop:
        record["stopSentinel"] = stop
        # The solver loop's own check reads these from the environment; a
        # terminal inherits nothing from the launcher, so the driver exports
        # what the launch file (or the sidecar-derived default) named. A stop
        # then finalizes at the step boundary instead of only at exit.
        _os.environ["KRATOS_PREVIEW_STOP_FILE"] = stop
        _os.environ["KRATOS_PREVIEW_RUN_ID"] = claim["runId"]
    for key in ("endedAt", "exitCode", "signal", "stopRung", "stopRequested"):
        record.pop(key, None)
    record["message"] = "Running in a terminal — tracked by its own driver."
    KkssWriteJsonFile(claim["sidecar"], record)
    return {"sidecar": claim["sidecar"], "runId": claim["runId"]}


def KkssTrackExit(ctx, outcome):
    import os as _os
    import time as _time
    # outcome is None when killed from outside (KeyboardInterrupt/SystemExit):
    # no terminal record, so the run reads orphaned rather than running.
    if ctx is None or outcome is None:
        return
    status, message, exitCode = outcome
    prev = KkssReadJsonFile(ctx["sidecar"])
    if not prev or prev.get("runId") != ctx["runId"]:
        return
    cancelled = False
    stop_file = prev.get("stopSentinel")
    if isinstance(stop_file, str) and stop_file:
        try:
            with open(stop_file, "r") as handle:
                wanted = handle.read().strip()
        except OSError:
            wanted = ""
        if wanted == ctx["runId"]:
            cancelled = True
            try:
                _os.remove(stop_file)
            except OSError:
                pass
    record = dict(prev)
    if cancelled:
        record["status"] = "cancelled"
        record["stopRung"] = "sentinel"
        record["message"] = "Stop requested — finalized at the step boundary."
        record.pop("exitCode", None)
        record.pop("signal", None)
    else:
        record["status"] = status
        record["exitCode"] = exitCode
        if message is not None:
            record["message"] = message
        else:
            record.pop("message", None)
    record["endedAt"] = int(_time.time() * 1000)
    KkssWriteJsonFile(ctx["sidecar"], record)
`;

export const MAIN_KRATOS_PY = `import sys
import os
import time
import importlib

import KratosMultiphysics

${STOP_REQUESTED_PY}${KRATOS_TRACKING_PY}def CreateAnalysisStageWithFlushInstance(cls, global_model, parameters):
    class AnalysisStageWithFlush(cls):

        def __init__(self, model, project_parameters, flush_frequency=10.0):
            super().__init__(model, project_parameters)
            self.flush_frequency = flush_frequency
            self.last_flush = time.time()
            sys.stdout.flush()

        def Initialize(self):
            super().Initialize()
            sys.stdout.flush()
            self._kkss_live_monitors = None
            try:
                _kkss_live_config = os.path.join(os.path.dirname(os.path.abspath(__file__)), "kkss-live-monitors.json")
                if os.path.exists(_kkss_live_config):
                    import kkss_live_monitors
                    self._kkss_live_monitors = kkss_live_monitors.KkssLiveMonitors(self)
            except Exception as _kkss_live_error:
                print("[live monitors unavailable] %s" % _kkss_live_error)
                sys.stdout.flush()

        def FinalizeSolutionStep(self):
            super().FinalizeSolutionStep()
            _kkss_live = getattr(self, "_kkss_live_monitors", None)
            if _kkss_live is not None:
                try:
                    _kkss_live.Write()
                except Exception as _kkss_live_error:
                    print("[live monitors unavailable] %s" % _kkss_live_error)
                    sys.stdout.flush()

            if self.parallel_type == "OpenMP":
                now = time.time()
                if now - self.last_flush > self.flush_frequency:
                    sys.stdout.flush()
                    self.last_flush = now

        def KeepAdvancingSolutionLoop(self):
            if not super().KeepAdvancingSolutionLoop():
                return False
            if StopRequested():
                # Leaving the loop here runs the normal Finalize, which closes
                # the last result file instead of truncating it.
                print("[stop requested - finalizing]")
                sys.stdout.flush()
                return False
            return True

    return AnalysisStageWithFlush(global_model, parameters)

if __name__ == "__main__":

    with open("ProjectParameters.json", 'r') as parameter_file:
        parameters = KratosMultiphysics.Parameters(parameter_file.read())

    analysis_stage_module_name = parameters["analysis_stage"].GetString()
    analysis_stage_class_name = analysis_stage_module_name.split('.')[-1]
    # Acronym stages: title-casing gives RansAnalysis, but the class is RANSAnalysis.
    analysis_stage_class_name = {"rans_analysis": "RANSAnalysis"}.get(
        analysis_stage_class_name,
        ''.join(x.title() for x in analysis_stage_class_name.split('_')))

    analysis_stage_module = importlib.import_module(analysis_stage_module_name)
    analysis_stage_class = getattr(analysis_stage_module, analysis_stage_class_name)

    global_model = KratosMultiphysics.Model()
    simulation = CreateAnalysisStageWithFlushInstance(analysis_stage_class, global_model, parameters)
    _kkss_track = KkssTrackStart()
    _kkss_outcome = None
    try:
        simulation.Run()
    except (KeyboardInterrupt, SystemExit):
        raise
    except Exception as _kkss_error:
        _kkss_outcome = ("failed", "%s: %s" % (type(_kkss_error).__name__, _kkss_error), 1)
        raise
    else:
        _kkss_outcome = ("finished", None, 0)
    finally:
        KkssTrackExit(_kkss_track, _kkss_outcome)
`;

/**
 * Present in every script that honours the cooperative stop sentinel. The
 * launchers look for it in the script on disk, so a case generated before the
 * contract existed is stopped from the signal rung instead of waiting out a
 * grace period it cannot answer.
 */
export const STOP_SENTINEL_MARKER = "KRATOS_PREVIEW_STOP_FILE";

export function scriptHonoursStopSentinel(scriptText: string): boolean {
  return scriptText.includes(STOP_SENTINEL_MARKER);
}




/** The driver text a declaration's `driverTemplate` names (absent: the standard MainKratos.py). */
export function driverTemplateScript(decl: { driverTemplate?: string; primaryDocumentName?: string }): string {
  switch (decl.driverTemplate) {
    case "fsi":
      return fsiMainKratosPy();
    case "cosim":
      return cosimMainKratosPy(decl.primaryDocumentName ?? "ProjectParameters.json");
    default:
      return MAIN_KRATOS_PY;
  }
}

export const DRIVER_TEMPLATES = ["standard", "fsi", "cosim"] as const;

/** The convergence adapters of the two coupled drivers (roadmap item 16). */
export const FSI_CONVERGENCE_ADAPTER = "kkss.fsi-convergence";
export const COSIM_CONVERGENCE_ADAPTER = "kkss.cosim-convergence";

/**
 * The record writer the coupled drivers share: the same v2 framing as the
 * structural adapter, written next to the driver, finite values only.
 */
const COUPLING_MONITOR_PY = `KKSS_CONVERGENCE_FILE = "kkss-convergence-v2.jsonl"


def KkssConvergencePath():
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), KKSS_CONVERGENCE_FILE)


def KkssResetConvergence():
    try:
        os.remove(KkssConvergencePath())
    except FileNotFoundError:
        pass


def KkssFinite(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) and value >= 0 else None


def KkssRuntime():
    try:
        version = KratosMultiphysics.KratosGlobals.Kernel.Version()
    except Exception:
        version = "unavailable"
    return {"kratosVersion": version, "pythonVersion": sys.version.split()[0]}


def KkssWriteRecord(adapter, record):
    record.update({"adapter": adapter, "version": 2})
    with open(KkssConvergencePath(), "a", encoding="utf-8") as monitor:
        monitor.write(json.dumps(record, sort_keys=True, allow_nan=False) + "\\n")
        monitor.flush()


def KkssCouplingRecord(step, time, converged, solver_result, criterion, residuals, iterations, parameters, definition, unavailable, error=None):
    # One coupled solve step. \`converged\` is the coupled solver's own answer
    # (None when no criterion was evaluated); \`residuals\` holds one value per
    # coupling iteration, None where it could not be read.
    record = {
        "event": "step",
        "iteration": int(step),
        "time": float(time),
        "converged": converged,
        "solverStepResult": solver_result,
        "analysisType": "coupled",
        "criterion": criterion,
        "residualDefinition": definition,
        "runtime": KkssRuntime(),
        "couplingResiduals": residuals,
    }
    if iterations is not None:
        record["nonlinearIteration"] = int(iterations)
    if parameters:
        record["criterionParameters"] = parameters
    last = residuals[-1] if residuals else None
    if last is not None:
        record["residual"] = last
    else:
        record["residualUnavailableReason"] = unavailable
    if error is not None:
        record["error"] = str(error)
    KkssWriteRecord(KKSS_ADAPTER, record)

`;

/**
 * Observes FSIApplication's coupling loop (PartitionedFSIBaseSolver at master):
 * `_CheckFSIConvergence(nl_it, residual_norm)` is called once per coupling
 * iteration and is the only place the interface residual is seen, so it is
 * wrapped on the solver instance; the residual is normalised the way the
 * solver logs it, |res|/sqrt(nDOFS).
 */
const FSI_OBSERVER_PY = `KKSS_ADAPTER = "${FSI_CONVERGENCE_ADAPTER}"


class KkssFsiObserver:
    def __init__(self, solver):
        self.solver = solver
        self.residuals = []
        self.wrapped = False
        original = getattr(solver, "_CheckFSIConvergence", None)
        if callable(original):
            def checked(nl_it, residual_norm, *args, **kwargs):
                result = original(nl_it, residual_norm, *args, **kwargs)
                self.residuals.append(self._normalised(residual_norm))
                return result
            solver._CheckFSIConvergence = checked
            self.wrapped = True

    def _normalised(self, residual_norm):
        try:
            dofs = self.solver._GetPartitionedFSIUtilities().GetInterfaceResidualSize(self.solver._GetStructureInterfaceSubmodelPart())
            return KkssFinite(float(residual_norm) / math.sqrt(dofs)) if dofs > 0 else None
        except Exception:
            return None

    def begin(self):
        self.residuals = []

    def parameters(self):
        out = {}
        try:
            coupling = self.solver.settings["coupling_settings"]
            if coupling.Has("nl_tol"):
                out["nl_tol"] = coupling["nl_tol"].GetDouble()
            if coupling.Has("nl_max_it"):
                out["nl_max_it"] = coupling["nl_max_it"].GetInt()
        except Exception:
            pass
        return out

`;

/**
 * Observes CoSimulationApplication's coupled solver: a strong solver holds
 * `convergence_criteria_list` (one wrapper per criterion, each calling its
 * criterion's `IsConverged(residual, current_data)` once per coupling
 * iteration); a weak solver has none and evaluates no criterion.
 */
const COSIM_OBSERVER_PY = `KKSS_ADAPTER = "${COSIM_CONVERGENCE_ADAPTER}"


class KkssCoSimObserver:
    def __init__(self, solver):
        self.solver = solver
        self.criteria = list(getattr(solver, "convergence_criteria_list", None) or [])
        self.strong = len(self.criteria) > 0
        self.begin()
        for index, wrapper in enumerate(self.criteria):
            outer = getattr(wrapper, "IsConverged", None)
            if callable(outer):
                def counted(*args, _index=index, _outer=outer, **kwargs):
                    if _index == 0:
                        self._close_iteration()
                        self.iterations += 1
                    return _outer(*args, **kwargs)
                wrapper.IsConverged = counted
            inner = getattr(wrapper, "conv_crit", None)
            original = getattr(inner, "IsConverged", None)
            if callable(original):
                def checked(residual, current_data, *args, _index=index, _original=original, **kwargs):
                    self._observe(_index, residual)
                    return _original(residual, current_data, *args, **kwargs)
                inner.IsConverged = checked

    def begin(self):
        self.iterations = 0
        self.residuals = []
        self.current = None

    def _observe(self, index, residual):
        try:
            import numpy
            values = numpy.asarray(residual, dtype=float)
            norm = KkssFinite(float(numpy.linalg.norm(values)) / math.sqrt(values.size)) if values.size else None
        except Exception:
            norm = None
        if norm is not None:
            self.current = norm if self.current is None else max(self.current, norm)

    def _close_iteration(self):
        if self.iterations > 0:
            self.residuals.append(self.current)
        self.current = None

    def collect(self):
        self._close_iteration()
        self.iterations, done = 0, self.iterations
        return done

    def parameters(self):
        out = {}
        count = getattr(self.solver, "num_coupling_iterations", None)
        if isinstance(count, int):
            out["num_coupling_iterations"] = count
        if self.criteria:
            inner = getattr(self.criteria[0], "conv_crit", None)
            for name in ("abs_tolerance", "rel_tolerance"):
                value = KkssFinite(getattr(inner, name, None))
                if value is not None:
                    out[name] = value
        return out

`;

const FSI_RESIDUAL_DEFINITION =
  "FSIApplication's interface displacement residual |res|/sqrt(nDOFS) at each coupling check (PartitionedFSIBaseSolver); residual is the last check. Physical units are undeclared.";
const COSIM_RESIDUAL_DEFINITION =
  "The largest |r|/sqrt(n) over the coupled solver's convergence criteria at each coupling iteration, r the change of the coupled interface data; residual is the last iteration. Physical units are undeclared.";

/**
 * The driver for a CoSimulation case (roadmap item 16): CoSimulationAnalysis with
 * the same cooperative stop as MAIN_KRATOS_PY, and one kkss-convergence-v2.jsonl
 * record per coupled step (adapter `kkss.cosim-convergence`). The stop is
 * checked after the base loop condition, so the end time still comes from
 * Kratos' own check. `primaryDocumentName` is the CoSimulation settings file the
 * driver reads.
 */
export function cosimMainKratosPy(primaryDocumentName: string): string {
  return `import sys
import os
import json
import math

import KratosMultiphysics
from KratosMultiphysics.CoSimulationApplication.co_simulation_analysis import CoSimulationAnalysis

${STOP_REQUESTED_PY}${KRATOS_TRACKING_PY}${COUPLING_MONITOR_PY}${COSIM_OBSERVER_PY}class CoSimulationAnalysisWithStop(CoSimulationAnalysis):

    def Initialize(self):
        super().Initialize()
        self._kkss_observer = KkssCoSimObserver(self._GetSolver())

    def SolveSolutionStep(self):
        observer = self._kkss_observer
        observer.begin()
        try:
            result = super().SolveSolutionStep()
        except Exception as error:
            self._kkss_write_step(observer, None, error)
            raise
        self._kkss_write_step(observer, result)
        return result

    def _kkss_write_step(self, observer, result, error=None):
        iterations = observer.collect()
        solver_result = result if isinstance(result, bool) else None
        if observer.strong:
            criterion = "relative_norm_previous_residual"
            converged = solver_result if error is None else None
            unavailable = "The coupled solver's criteria did not expose a readable residual."
        else:
            criterion = "none (weak coupling)"
            converged = None
            iterations = 1
            unavailable = "Weak coupling exchanges the interface data once per step and evaluates no convergence criterion."
        KkssCouplingRecord(self.step, self.time, converged, solver_result, criterion, observer.residuals, iterations,
                           observer.parameters(), ${JSON.stringify(COSIM_RESIDUAL_DEFINITION)}, unavailable, error)

    def Finalize(self):
        super().Finalize()
        KkssWriteRecord(KKSS_ADAPTER, {"event": "end", "completed": True})

    def KeepAdvancingSolutionLoop(self):
        if not super().KeepAdvancingSolutionLoop():
            return False
        if StopRequested():
            # Leaving the loop here runs the normal Finalize, which closes the
            # last result file instead of truncating it.
            print("[stop requested - finalizing]")
            sys.stdout.flush()
            return False
        return True

if __name__ == "__main__":

    KkssResetConvergence()

    with open(${JSON.stringify(primaryDocumentName)}, 'r') as parameter_file:
        parameters = KratosMultiphysics.Parameters(parameter_file.read())

    simulation = CoSimulationAnalysisWithStop(parameters)
    _kkss_track = KkssTrackStart()
    _kkss_outcome = None
    try:
        simulation.Run()
    except (KeyboardInterrupt, SystemExit):
        raise
    except Exception as _kkss_error:
        _kkss_outcome = ("failed", "%s: %s" % (type(_kkss_error).__name__, _kkss_error), 1)
        raise
    else:
        _kkss_outcome = ("finished", None, 0)
    finally:
        KkssTrackExit(_kkss_track, _kkss_outcome)
`;
}

/**
 * The driver for a DEM case (roadmap item 69): MAIN_KRATOS_PY over the DEM
 * analysis stage. The DEM document is flat (no `analysis_stage` key for the
 * standard template to derive the class from) and lives under
 * `ProjectParametersDEM.json`, so both are named outright — the stage class
 * and module are the ones GiDInterface's DEM MainKratos.py runs. The flush
 * subclass, tracking preamble and cooperative stop are the standard ones.
 */
export function demMainKratosPy(primaryDocumentName: string): string {
  return MAIN_KRATOS_PY
    .replace('with open("ProjectParameters.json", \'r\') as parameter_file:', `with open(${JSON.stringify(primaryDocumentName)}, 'r') as parameter_file:`)
    .replace('analysis_stage_module_name = parameters["analysis_stage"].GetString()', 'analysis_stage_module_name = "KratosMultiphysics.DEMApplication.DEM_analysis_stage"')
    .replace("analysis_stage_class_name = analysis_stage_module_name.split('.')[-1]", 'analysis_stage_class_name = "DEMAnalysisStage"')
    .replace(
      'analysis_stage_class_name = {"rans_analysis": "RANSAnalysis"}.get(\n        analysis_stage_class_name,\n        \'\'.join(x.title() for x in analysis_stage_class_name.split(\'_\')))',
      'analysis_stage_class_name = "DEMAnalysisStage"',
    );
}

/**
 * The driver for an FSI case (roadmap item 16): MAIN_KRATOS_PY over FsiAnalysis,
 * plus one kkss-convergence-v2.jsonl record per coupled step (adapter
 * `kkss.fsi-convergence`) carrying the coupling iterations and the interface
 * residual of each.
 */
export function fsiMainKratosPy(): string {
  return MAIN_KRATOS_PY.replace("import importlib", "import importlib\nimport json\nimport math")
    .replace(`${STOP_REQUESTED_PY}`, `${STOP_REQUESTED_PY}${COUPLING_MONITOR_PY}${FSI_OBSERVER_PY}`)
    .replace(
      `        def Initialize(self):
            super().Initialize()
            sys.stdout.flush()`,
      `        def Initialize(self):
            super().Initialize()
            self._kkss_observer = KkssFsiObserver(self._GetSolver())
            self._kkss_steps = 0
            sys.stdout.flush()

        def SolveSolutionStep(self):
            observer = self._kkss_observer
            observer.begin()
            self._kkss_steps += 1
            try:
                result = super().SolveSolutionStep()
            except Exception as error:
                self._kkss_write_step(observer, None, error)
                raise
            self._kkss_write_step(observer, result)
            return result

        def _kkss_write_step(self, observer, result, error=None):
            try:
                info = self._GetSolver().GetComputingModelPart().ProcessInfo
                step, time = int(info[KratosMultiphysics.STEP]), float(info[KratosMultiphysics.TIME])
            except Exception:
                step, time = self._kkss_steps, float(getattr(self, "time", 0.0))
            solver_result = result if isinstance(result, bool) else None
            converged = solver_result if error is None else None
            unavailable = ("The FSI solver did not expose a readable interface residual."
                           if observer.wrapped else
                           "This FSIApplication does not expose _CheckFSIConvergence, so the coupling residual cannot be observed.")
            KkssCouplingRecord(step, time, converged, solver_result, "fsi_interface_residual", observer.residuals,
                               len(observer.residuals) if observer.wrapped else None, observer.parameters(),
                               ${JSON.stringify(FSI_RESIDUAL_DEFINITION)}, unavailable, error)

        def Finalize(self):
            super().Finalize()
            KkssWriteRecord(KKSS_ADAPTER, {"event": "end", "completed": True})`
    )
    .replace(
      'if __name__ == "__main__":\n',
      'if __name__ == "__main__":\n\n    KkssResetConvergence()\n'
    );
}

/** Structural adapter v2 observes the real AnalysisStage solve hook. Residual
 * values come from the solver's ProcessInfo; absent values are never invented.
 * Linear strategies return a successful solve-step without evaluating a
 * convergence criterion, so that result is preserved separately while the
 * numerical convergence field remains unknown. */
export const STRUCTURAL_MAIN_KRATOS_PY = MAIN_KRATOS_PY
  .replace("import importlib", "import importlib\nimport json\nimport os\nimport math")
  .replace(
    'if __name__ == "__main__":',
    `if __name__ == "__main__":

    try:
        os.remove(os.path.join(os.path.dirname(__file__), "kkss-convergence-v2.jsonl"))
    except FileNotFoundError:
        pass`
  )
  .replace(
    "        def Initialize(self):",
    `        def SolveSolutionStep(self):
            try:
                solver_result = super().SolveSolutionStep()
            except Exception as error:
                self._kkss_write_convergence(None, None, error)
                raise
            solver = self._GetSolver()
            settings = solver.settings
            analysis_type = settings["analysis_type"].GetString() if settings.Has("analysis_type") else "unavailable"
            convergence = solver_result if analysis_type == "non_linear" and isinstance(solver_result, bool) else None
            self._kkss_write_convergence(convergence, solver_result if isinstance(solver_result, bool) else None)
            return solver_result

        def _kkss_monitor_record(self, record):
            record.update({"adapter": "kkss.structural-convergence", "version": 2})
            with open(os.path.join(os.path.dirname(__file__), "kkss-convergence-v2.jsonl"), "a", encoding="utf-8") as monitor:
                monitor.write(json.dumps(record, sort_keys=True, allow_nan=False) + "\\n")
                monitor.flush()

        def _kkss_write_convergence(self, converged, solver_result, error=None):
            solver = self._GetSolver()
            info = solver.GetComputingModelPart().ProcessInfo
            settings = solver.settings
            analysis_type = settings["analysis_type"].GetString() if settings.Has("analysis_type") else "unavailable"
            criterion = settings["convergence_criterion"].GetString() if settings.Has("convergence_criterion") else "unavailable"
            record = {
                "event": "step",
                "iteration": int(info[KratosMultiphysics.STEP]),
                "time": float(info[KratosMultiphysics.TIME]),
                "converged": converged,
                "solverStepResult": solver_result,
                "analysisType": analysis_type,
                "criterion": criterion,
                "residualDefinition": "For residual_criterion: Kratos ResidualCriteria L2 norm of the free-DOF RHS divided by active DOF count; convergence_ratio is current/reference norm. Physical units are undeclared.",
                "runtime": {"kratosVersion": KratosMultiphysics.KratosGlobals.Kernel.Version(), "pythonVersion": sys.version.split()[0]},
            }
            for name in ["residual_relative_tolerance", "residual_absolute_tolerance", "displacement_relative_tolerance", "displacement_absolute_tolerance", "max_iteration"]:
                if settings.Has(name):
                    record.setdefault("criterionParameters", {})[name] = settings[name].GetDouble() if name != "max_iteration" else settings[name].GetInt()
            # Only ResidualCriteria owns these ProcessInfo values. Other
            # criteria may leave old values from a prior step in place.
            residual_criterion = analysis_type == "non_linear" and criterion.lower() == "residual_criterion"
            variables = [("nonlinearIteration", "NL_ITERATION_NUMBER")]
            if residual_criterion:
                variables = [("residual", "RESIDUAL_NORM"), ("convergenceRatio", "CONVERGENCE_RATIO")] + variables
            for key, name in variables:
                variable = getattr(KratosMultiphysics, name, None)
                if variable is not None and info.Has(variable):
                    value = float(info[variable])
                    if math.isfinite(value) and value >= 0:
                        record[key] = int(value) if key == "nonlinearIteration" else value
            if "residual" not in record:
                if analysis_type == "linear":
                    record["residualUnavailableReason"] = "The linear strategy completed without evaluating an iterative convergence criterion."
                elif criterion.lower() != "residual_criterion":
                    record["residualUnavailableReason"] = "The selected convergence criterion does not publish a residual norm."
                else:
                    record["residualUnavailableReason"] = "The solver did not publish RESIDUAL_NORM for this step."
            if error is not None:
                record["error"] = str(error)
            self._kkss_monitor_record(record)

        def Finalize(self):
            super().Finalize()
            self._kkss_monitor_record({"event": "end", "completed": True})

        def Initialize(self):`
  );

/** True when the case carries a nodal temperature input (roadmap item 68): a
 * Temperature assignment or a material on a thermal law. The thermal laws read
 * nodal TEMPERATURE at the Gauss points, so the driver must declare it before
 * the mesh is read — the structural solver never adds it (probe, item 68). */
export function hasTemperatureInput(ctx: { assignments: { conditionId: string }[]; materials: { lawId: string }[] }): boolean {
  return (
    ctx.assignments.some((a) => a.conditionId === "temperature") ||
    ctx.materials.some((m) => m.lawId.startsWith("thermal_"))
  );
}

/** The structural driver for a case: the adapter above, plus a `_AddVariables`
 * override declaring TEMPERATURE when the case carries one (item 68). The
 * stage adds variables before importing the mesh, so NodalData/Assign values
 * land on a declared variable; cases without a temperature keep byte-identical
 * drivers. */
export function structuralMainKratosPy(ctx: {
  assignments: { conditionId: string }[];
  materials: { lawId: string }[];
}): string {
  if (!hasTemperatureInput(ctx)) return STRUCTURAL_MAIN_KRATOS_PY;
  return STRUCTURAL_MAIN_KRATOS_PY.replace(
    "        def FinalizeSolutionStep(self):",
    `        def _AddVariables(self):
            super()._AddVariables()
            self._GetSolver().main_model_part.AddNodalSolutionStepVariable(KratosMultiphysics.TEMPERATURE)

        def FinalizeSolutionStep(self):`
  );
}

/** Built-in adapters share framing and validation; policy is solver-specific.
 * Only a solver's published boolean and the owning criterion's ProcessInfo
 * values qualify as convergence evidence. Buffer warmup is not a solve. */
export const CONVERGENCE_ADAPTERS: Record<string, string> = {
  structural: 'kkss.structural-convergence', fluid: 'kkss.fluid-convergence',
  convectionDiffusion: 'kkss.thermal-convergence', potentialFlow: 'kkss.potential-flow-convergence',
  shallowWater: 'kkss.shallow-water-convergence',
  buoyancy: 'kkss.buoyancy-convergence', conjugateHeatTransfer: 'kkss.cht-convergence',
};
export const GENERIC_CONVERGENCE_ADAPTER = 'kkss.generic-convergence';
/** Built-ins that run the same solver settings as another and so share its monitor adapter. */
const ADAPTER_ALIASES: Record<string, string> = { embeddedFluid: 'fluid' };

/** The standard AnalysisStage driver with a generic convergence adapter, used
 * for user-defined problemtypes that do not supply their own driver. */
export function genericMonitoredMainScript(): string {
  return STRUCTURAL_MAIN_KRATOS_PY.replaceAll('kkss.structural-convergence', GENERIC_CONVERGENCE_ADAPTER);
}

/** The coupled fluid+thermal standard drivers (Buoyancy and CHT): both are
 * AnalysisStage implementations whose SolveSolutionStep returns a boolean
 * conjunction and publish no single residual norm. */
function coupledMainScript(adapter: string, criterion: string): string {
  return STRUCTURAL_MAIN_KRATOS_PY
    .replaceAll('kkss.structural-convergence', adapter)
    .replaceAll('settings["analysis_type"].GetString() if settings.Has("analysis_type") else "unavailable"', '"coupled"')
    .replaceAll('settings["convergence_criterion"].GetString() if settings.Has("convergence_criterion") else "unavailable"', JSON.stringify(criterion))
    .replace(
      'convergence = solver_result if analysis_type == "non_linear" and isinstance(solver_result, bool) else None',
      'convergence = solver_result if (analysis_type == "non_linear" or analysis_type == "coupled") and isinstance(solver_result, bool) else None'
    );
}

export function monitoredMainScript(id: string): string {
  const problemtype = ADAPTER_ALIASES[id] ?? id;
  if (problemtype === 'structural') return STRUCTURAL_MAIN_KRATOS_PY;
  if (problemtype === 'buoyancy') return coupledMainScript(CONVERGENCE_ADAPTERS.buoyancy, 'fluid_thermal_solvers');
  if (problemtype === 'conjugateHeatTransfer') return coupledMainScript(CONVERGENCE_ADAPTERS.conjugateHeatTransfer, 'temperature_coupling');
  const adapter = CONVERGENCE_ADAPTERS[problemtype];
  if (!adapter) return MAIN_KRATOS_PY;
  const analysis = problemtype === 'potentialFlow'
    ? 'solver._GetStrategyType() if callable(getattr(solver, "_GetStrategyType", None)) else "unavailable"'
    : problemtype === 'shallowWater'
      ? '"non_linear" if solver._TimeBufferIsInitialized() else "buffer_warmup"'
      : 'settings["analysis_type"].GetString() if settings.Has("analysis_type") else "unavailable"';
  const criterion = problemtype === 'fluid'
    ? '("residual_criterion" if settings["time_scheme"].GetString() == "steady" else "mixed_velocity_pressure") if settings.Has("time_scheme") else "unavailable"'
    : problemtype === 'shallowWater'
      ? '("residual_criterion" if settings["convergence_criterion"].GetString() == "residual" else "displacement_criterion")'
      : 'settings["convergence_criterion"].GetString() if settings.Has("convergence_criterion") else "unavailable"';
  return STRUCTURAL_MAIN_KRATOS_PY
    .replaceAll('kkss.structural-convergence', adapter)
    .replaceAll('settings["analysis_type"].GetString() if settings.Has("analysis_type") else "unavailable"', analysis)
    .replaceAll('settings["convergence_criterion"].GetString() if settings.Has("convergence_criterion") else "unavailable"', criterion)
    .replace('"max_iteration"]:', '"max_iteration", "maximum_iterations", "relative_tolerance", "absolute_tolerance", "relative_velocity_tolerance", "absolute_velocity_tolerance", "relative_pressure_tolerance", "absolute_pressure_tolerance"]:')
    .replace('name != "max_iteration"', 'name not in ("max_iteration", "maximum_iterations")');
}

/** File name of the optimization stop process module written beside the case. */
export const OPTIMIZATION_STOP_MODULE = "kkss_optimization_stop";

/**
 * The cooperative stop for an OptimizationApplication run. OptimizationAnalysis
 * has no solution-loop hook to override, but it builds every entry of
 * `processes.kratos_processes.<group>` through KratosProcessFactory (a user module
 * with no `kratos_module` is imported by name, so this file beside the case
 * is found from the run folder) and calls ExecuteInitializeSolutionStep on each at
 * the start of every optimization iteration (Algorithm._InitializeIteration).
 * Raising there leaves the algorithm between iterations; the driver catches it
 * and still calls Finalize, so the summary and the design-field output close.
 */
export const OPTIMIZATION_STOP_PY = `import os

import KratosMultiphysics


class StopRequestedError(Exception):
    """Raised between optimization iterations when the launcher asked this run to stop."""


${STOP_REQUESTED_PY}class OptimizationStopProcess(KratosMultiphysics.Process):

    def __init__(self, model, settings):
        KratosMultiphysics.Process.__init__(self)

    def ExecuteInitializeSolutionStep(self):
        if StopRequested():
            raise StopRequestedError("stop requested")


def Factory(settings, model):
    return OptimizationStopProcess(model, settings)
`;

/**
 * The driver for an OptimizationApplication case. It runs the same stages as
 * OptimizationAnalysis.Run (Initialize, Check, Solve, Finalize) itself, so a stop
 * raised between iterations by kkss_optimization_stop (which reads
 * KRATOS_PREVIEW_STOP_FILE / KRATOS_PREVIEW_RUN_ID) still reaches Finalize.
 */
export function optimizationMainKratosPy(primaryDocumentName: string): string {
  return `import sys

import KratosMultiphysics
import KratosMultiphysics.StructuralMechanicsApplication
from KratosMultiphysics.OptimizationApplication.optimization_analysis import OptimizationAnalysis

# Cooperative stop: ${OPTIMIZATION_STOP_MODULE}.py beside this script checks
# KRATOS_PREVIEW_STOP_FILE at the start of every optimization iteration.
from ${OPTIMIZATION_STOP_MODULE} import StopRequestedError

${KRATOS_TRACKING_PY}
if __name__ == "__main__":

    with open(${JSON.stringify(primaryDocumentName)}, 'r') as parameter_file:
        parameters = KratosMultiphysics.Parameters(parameter_file.read())

    model = KratosMultiphysics.Model()
    analysis = OptimizationAnalysis(model, parameters)
    analysis.Initialize()
    analysis.Check()
    _kkss_track = KkssTrackStart()
    _kkss_outcome = None
    try:
        try:
            analysis.GetAlgorithm().Solve()
        except StopRequestedError:
            print("[stop requested - finalizing]")
            sys.stdout.flush()
    except (KeyboardInterrupt, SystemExit):
        raise
    except Exception as _kkss_error:
        _kkss_outcome = ("failed", "%s: %s" % (type(_kkss_error).__name__, _kkss_error), 1)
        raise
    else:
        _kkss_outcome = ("finished", None, 0)
    finally:
        KkssTrackExit(_kkss_track, _kkss_outcome)
    analysis.Finalize()
`;
}

/** Files the ROM driver reads and writes beside the case. */
export const ROM_MANAGER_PARAMETERS = "RomManagerParameters.json";
export const ROM_SAMPLES = "RomSamples.json";
export const ROM_PROGRESS = "kkss-rom-progress.jsonl";
export const ROM_SUMMARY = "kkss-rom-summary-v1.json";

/**
 * The driver for a ROM case: RomApplication's RomManager over the case's own
 * ProjectParameters.json, with the sampled parameter values written into the
 * places RomSamples.json names (found at generate time by perturbation).
 *
 * - UpdateProjectParameters writes each path into the Parameters copy the
 *   manager hands it; UpdateMaterialParametersFile rewrites the materials file
 *   IN PLACE (that is the manager's contract), so the driver keeps the original
 *   bytes and restores them when the run ends, stopped or not.
 * - CustomizeSimulation (the four-argument form RomManager calls at master)
 *   adds the cooperative stop (KRATOS_PREVIEW_STOP_FILE / KRATOS_PREVIEW_RUN_ID)
 *   and one kkss-rom-progress.jsonl line per analysis start and end.
 * - kkss-rom-summary-v1.json records what rom_data/ holds afterwards, read from
 *   the files themselves.
 */
export function romMainKratosPy(): string {
  return `import sys
import os
import json
import time

import KratosMultiphysics
from KratosMultiphysics.RomApplication.rom_manager import RomManager

${STOP_REQUESTED_PY}${KRATOS_TRACKING_PY}class StopRequestedError(Exception):
    """Raised after the current analysis has finalized, so the manager stops starting new ones."""


def LoadJson(name):
    with open(name, "r") as handle:
        return json.load(handle)


samples = LoadJson(${JSON.stringify(ROM_SAMPLES)})
rom_manager_parameters = KratosMultiphysics.Parameters(json.dumps(LoadJson(${JSON.stringify(ROM_MANAGER_PARAMETERS)})))
run_counter = {"index": 0, "started": time.time()}


def SampleValue(parameter, x):
    return int(round(x)) if parameter.get("integer") else float(x)


def UpdateProjectParameters(parameters, mu=None):
    if mu is None:
        return parameters
    for parameter, x in zip(samples["parameters"], mu):
        value = SampleValue(parameter, x)
        for target in parameter["paths"]:
            if target["document"] != "parameters":
                continue
            node = parameters
            for key in target["path"]:
                node = node[key]
            if target["kind"] == "string":
                node.SetString(target["template"].replace("{mu}", repr(value)))
            elif isinstance(value, int):
                node.SetInt(value)
            else:
                node.SetDouble(value)
    return parameters


materials_original = {}


def UpdateMaterialParametersFile(materials_file_name=None, mu=None):
    if materials_file_name is None or mu is None:
        return
    targets = [(p, t) for p in samples["parameters"] for t in p["paths"] if t["document"] == "materials"]
    if not targets:
        return
    if materials_file_name not in materials_original:
        # Bytes, not text: text mode writes a carriage return before each
        # newline on Windows, so a restored file would no longer match the original.
        with open(materials_file_name, "rb") as handle:
            materials_original[materials_file_name] = handle.read()
    data = json.loads(materials_original[materials_file_name])
    values = dict((id(p), SampleValue(p, x)) for p, x in zip(samples["parameters"], mu))
    for parameter, target in targets:
        node = data
        for key in target["path"][:-1]:
            node = node[key]
        value = values[id(parameter)]
        last = target["path"][-1]
        node[last] = target["template"].replace("{mu}", repr(value)) if target["kind"] == "string" else value
    with open(materials_file_name, "w") as handle:
        json.dump(data, handle, indent=4)


def RestoreMaterials():
    for name, original in materials_original.items():
        with open(name, "wb") as handle:
            handle.write(original)


def RunLabel(cls, parameters):
    # The manager names each analysis' VTK output after its stage and sample
    # (Results/vtk_output_ROM_Fit3); without VTK output only the class is known.
    try:
        path = parameters["output_processes"]["vtk_output"][0]["Parameters"]["output_path"].GetString()
        return path.split("vtk_output_", 1)[-1]
    except Exception:
        return "ROM" if "Rom" in cls.__name__ else "FOM"


def Progress(record):
    record["time"] = time.time()
    with open(${JSON.stringify(ROM_PROGRESS)}, "a") as handle:
        handle.write(json.dumps(record) + "\\n")


def CustomizeSimulation(cls, global_model, parameters, mu=None):
    label = RunLabel(cls, parameters)

    class CustomSimulation(cls):

        def Initialize(self):
            if StopRequested():
                raise StopRequestedError()
            run_counter["index"] += 1
            self._kkss_index = run_counter["index"]
            self._kkss_started = time.time()
            Progress({"event": "start", "index": self._kkss_index, "label": label, "mu": list(mu) if mu is not None else None})
            super().Initialize()
            sys.stdout.flush()

        def KeepAdvancingSolutionLoop(self):
            if not super().KeepAdvancingSolutionLoop():
                return False
            if StopRequested():
                print("[stop requested - finalizing]")
                sys.stdout.flush()
                return False
            return True

        def Finalize(self):
            super().Finalize()
            Progress({"event": "end", "index": self._kkss_index, "label": label, "mu": list(mu) if mu is not None else None,
                      "elapsed": time.time() - self._kkss_started})
            if StopRequested():
                raise StopRequestedError()

    return CustomSimulation(global_model, parameters)


def WriteSummary(stopped, error=None):
    folder = rom_manager_parameters["ROM"]["rom_basis_output_folder"].GetString()
    name = rom_manager_parameters["ROM"]["rom_basis_output_name"].GetString()
    summary = {"version": 1, "stopped": stopped, "runs": run_counter["index"],
               "elapsed": time.time() - run_counter["started"],
               "train": len(samples["mu_train"]), "test": len(samples["mu_test"]),
               "stagesToTrain": rom_manager_parameters["rom_stages_to_train"].GetStringArray(),
               "stagesToTest": rom_manager_parameters["rom_stages_to_test"].GetStringArray()}
    if error is not None:
        summary["error"] = error
    try:
        rom = LoadJson(os.path.join(folder, name + ".json"))
        summary["numberOfRomDofs"] = rom.get("rom_settings", {}).get("number_of_rom_dofs")
        summary["projectionStrategy"] = rom.get("projection_strategy")
    except Exception:
        pass
    try:
        import numpy
        for key, file_name in (("hromElements", "HROM_ElementIds.npy"), ("hromConditions", "HROM_ConditionIds.npy")):
            file_path = os.path.join(folder, file_name)
            if os.path.exists(file_path):
                summary[key] = int(numpy.load(file_path).size)
        summary["singularValues"] = os.path.exists(os.path.join(folder, "SingularValuesVector.npy"))
    except Exception:
        pass
    with open(${JSON.stringify(ROM_SUMMARY)}, "w") as handle:
        json.dump(summary, handle, indent=2)


if __name__ == "__main__":

    rom_manager = RomManager("ProjectParameters.json", rom_manager_parameters, CustomizeSimulation,
                             UpdateProjectParameters, UpdateMaterialParametersFile, samples["mu_names"])
    stopped = False
    _kkss_track = KkssTrackStart()
    _kkss_outcome = None
    try:
        try:
            rom_manager.Fit(samples["mu_train"])
            if samples["mu_test"] and rom_manager_parameters["rom_stages_to_test"].size() > 0:
                rom_manager.Test(samples["mu_test"], samples["mu_train"])
            rom_manager.PrintErrors()
        except StopRequestedError:
            stopped = True
            print("[stop requested - the ROM database is partial]")
        finally:
            RestoreMaterials()
            WriteSummary(stopped)
    except (KeyboardInterrupt, SystemExit):
        raise
    except Exception as _kkss_error:
        _kkss_outcome = ("failed", "%s: %s" % (type(_kkss_error).__name__, _kkss_error), 1)
        raise
    else:
        _kkss_outcome = ("finished", None, 0)
    finally:
        KkssTrackExit(_kkss_track, _kkss_outcome)
    sys.stdout.flush()
`;
}

// --- multi-stage analyses (roadmap item 57) -----------------------------------

/**
 * The cooperative stop raised by a stage wrapper (`kkss_multistage_stages.py`)
 * after its stage has finalized, so the sequential orchestrator stops between
 * stages instead of running the next one. The driver catches it and exits 0:
 * a stopped multi-stage run finalizes the current stage and reads as partial.
 */
export const MULTISTAGE_STOP_ERROR = "KKSSStopRequested";

/**
 * The driver for a multi-stage case: the project file's `orchestrator` names
 * the registry entry, so no stage class is created here. The wrapper module
 * beside the case owns the per-stage convergence records and the stop check.
 */
export function multistageMainKratosPy(primaryDocumentName: string): string {
  return `import os
import sys

import KratosMultiphysics

${STOP_REQUESTED_PY}${KRATOS_TRACKING_PY}if __name__ == "__main__":

    try:
        os.remove(os.path.join(os.path.dirname(__file__), "kkss-convergence-v2.jsonl"))
    except FileNotFoundError:
        pass

    with open(${JSON.stringify(primaryDocumentName)}, 'r') as parameter_file:
        settings = KratosMultiphysics.Parameters(parameter_file.read())

    # The orchestrator and the project are core Kratos (python_scripts); the
    # stages' wrapper classes come from kkss_multistage_stages.py beside the case.
    from KratosMultiphysics.project import Project
    from KratosMultiphysics.orchestrators.sequential_orchestrator import SequentialOrchestrator
    from ${MULTISTAGE_WRAPPER_MODULE} import ${MULTISTAGE_STOP_ERROR}

    _kkss_track = KkssTrackStart()
    _kkss_outcome = None
    try:
        project = Project(settings)
        orchestrator = SequentialOrchestrator(project)
        # Kratos cannot add nodal variables once the mesh is read, and a later stage
        # may need more than the first (another solver). Building every stage once on
        # the still-empty model declares all of them up front.
        for stage_name in settings["orchestrator"]["settings"]["execution_list"].GetStringArray():
            orchestrator.CreateStage(stage_name)
        try:
            orchestrator.Run()
            print("[multi-stage run finished]")
        except ${MULTISTAGE_STOP_ERROR}:
            print("[stop requested - the multi-stage run stopped after the current stage]")
    except (KeyboardInterrupt, SystemExit):
        raise
    except Exception as _kkss_error:
        _kkss_outcome = ("failed", "%s: %s" % (type(_kkss_error).__name__, _kkss_error), 1)
        raise
    else:
        _kkss_outcome = ("finished", None, 0)
    finally:
        KkssTrackExit(_kkss_track, _kkss_outcome)
    sys.stdout.flush()
`;
}

/**
 * The per-stage analysis-stage wrapper the orchestrator instantiates: one
 * class per stage, each subclassing the real analysis stage and carrying the
 * same convergence monitor and cooperative stop the single-stage driver
 * installs, with the stage's name in every record. A stage whose
 * `KeepAdvancingSolutionLoop` sees the stop sentinel finalizes normally and
 * then raises, so the orchestrator stops between stages.
 *
 * The convergence code mirrors the monitored single-stage drivers
 * (`monitoredMainScript`): the same adapter framing, criterion expressions and
 * ProcessInfo reads, with the analysis/criterion text substituted per
 * problemtype exactly as that function does. An adapter this module does not
 * know (the coupled drivers write their own) is not offered stages.
 */
export function multistageWrapperPy(options: {
  analysisStage: string;
  stageClass: string;
  adapter: string;
  labels: readonly string[];
}): string {
  const { analysisStage, stageClass, adapter, labels } = options;
  const problemtype = Object.entries(CONVERGENCE_ADAPTERS).find(([, a]) => a === adapter)?.[0] ?? "structural";
  const analysis = problemtype === "potentialFlow"
    ? 'solver._GetStrategyType() if callable(getattr(solver, "_GetStrategyType", None)) else "unavailable"'
    : problemtype === "shallowWater"
      ? '"non_linear" if solver._TimeBufferIsInitialized() else "buffer_warmup"'
      : 'settings["analysis_type"].GetString() if settings.Has("analysis_type") else "unavailable"';
  const criterion = problemtype === "fluid"
    ? '("residual_criterion" if settings["time_scheme"].GetString() == "steady" else "mixed_velocity_pressure") if settings.Has("time_scheme") else "unavailable"'
    : problemtype === "shallowWater"
      ? '("residual_criterion" if settings["convergence_criterion"].GetString() == "residual" else "displacement_criterion")'
      : 'settings["convergence_criterion"].GetString() if settings.Has("convergence_criterion") else "unavailable"';
  const classes = labels
    .map((label, i) => `class ${stageClassOf(`stage_${i + 1}`)}(KKSSStageBase):
    _kkss_stage = ${JSON.stringify(label)}
`)
    .join("\n");
  const modules = labels.map((_, i) => `"stage_${i + 1}"`).join(", ");
  return `# Generated by the Kratos MDPA Preview case generator (roadmap item 57): one
# analysis-stage wrapper per stage of the multi-stage project. Each class
# subclasses the real analysis stage and carries the convergence monitor and
# the cooperative stop the single-stage driver installs, with the stage's name
# in every record. A stage that sees the stop sentinel finalizes normally and
# then raises, so the orchestrator stops between stages.
import importlib
import json
import math
import os
import sys
import time

import KratosMultiphysics

${STOP_REQUESTED_PY}
class KKSSStopRequested(Exception):
    """Raised after a stage finalized when the launcher asked the run to stop."""


_real_module = importlib.import_module(${JSON.stringify(analysisStage)})
_RealStage = getattr(_real_module, ${JSON.stringify(stageClass)})


class KKSSStageBase(_RealStage):
    """The monitored analysis stage of one multi-stage run."""

    _kkss_stage = "unknown"

    def Initialize(self):
        super().Initialize()
        sys.stdout.flush()

    def SolveSolutionStep(self):
        try:
            solver_result = super().SolveSolutionStep()
        except Exception as error:
            self._kkss_write_convergence(None, None, error)
            raise
        solver = self._GetSolver()
        settings = solver.settings
        analysis_type = ${analysis}
        convergence = solver_result if analysis_type == "non_linear" and isinstance(solver_result, bool) else None
        self._kkss_write_convergence(convergence, solver_result if isinstance(solver_result, bool) else None)
        return solver_result

    def KeepAdvancingSolutionLoop(self):
        if not super().KeepAdvancingSolutionLoop():
            return False
        if StopRequested():
            print("[stop requested - finalizing stage " + self._kkss_stage + "]")
            sys.stdout.flush()
            self._kkss_stopping = True
            return False
        return True

    def _kkss_monitor_record(self, record):
        record.update({"adapter": ${JSON.stringify(adapter)}, "version": 2, "stage": self._kkss_stage})
        with open(os.path.join(os.path.dirname(__file__), "kkss-convergence-v2.jsonl"), "a", encoding="utf-8") as monitor:
            monitor.write(json.dumps(record, sort_keys=True, allow_nan=False) + "\\n")
            monitor.flush()

    def _kkss_write_convergence(self, converged, solver_result, error=None):
        solver = self._GetSolver()
        info = solver.GetComputingModelPart().ProcessInfo
        settings = solver.settings
        analysis_type = ${analysis}
        criterion = ${criterion}
        record = {
            "event": "step",
            "iteration": int(info[KratosMultiphysics.STEP]),
            "time": float(info[KratosMultiphysics.TIME]),
            "converged": converged,
            "solverStepResult": solver_result,
            "analysisType": analysis_type,
            "criterion": criterion,
            "residualDefinition": "For residual_criterion: Kratos ResidualCriteria L2 norm of the free-DOF RHS divided by active DOF count; convergence_ratio is current/reference norm. Physical units are undeclared.",
            "runtime": {"kratosVersion": KratosMultiphysics.KratosGlobals.Kernel.Version(), "pythonVersion": sys.version.split()[0]},
        }
        for name in ["residual_relative_tolerance", "residual_absolute_tolerance", "displacement_relative_tolerance", "displacement_absolute_tolerance", "max_iteration"]:
            if settings.Has(name):
                record.setdefault("criterionParameters", {})[name] = settings[name].GetDouble() if name != "max_iteration" else settings[name].GetInt()
        # Only ResidualCriteria owns these ProcessInfo values. Other
        # criteria may leave old values from a prior step in place.
        residual_criterion = analysis_type == "non_linear" and criterion.lower() == "residual_criterion"
        variables = [("nonlinearIteration", "NL_ITERATION_NUMBER")]
        if residual_criterion:
            variables = [("residual", "RESIDUAL_NORM"), ("convergenceRatio", "CONVERGENCE_RATIO")] + variables
        for key, name in variables:
            variable = getattr(KratosMultiphysics, name, None)
            if variable is not None and info.Has(variable):
                value = float(info[variable])
                if math.isfinite(value) and value >= 0:
                    record[key] = int(value) if key == "nonlinearIteration" else value
        if "residual" not in record:
            if analysis_type == "linear":
                record["residualUnavailableReason"] = "The linear strategy completed without evaluating an iterative convergence criterion."
            elif criterion.lower() != "residual_criterion":
                record["residualUnavailableReason"] = "The selected convergence criterion does not publish a residual norm."
            else:
                record["residualUnavailableReason"] = "The solver did not publish RESIDUAL_NORM for this step."
        if error is not None:
            record["error"] = str(error)
        self._kkss_monitor_record(record)

    def Finalize(self):
        super().Finalize()
        self._kkss_monitor_record({"event": "end", "completed": True, "stopped": bool(getattr(self, "_kkss_stopping", False))})
        if getattr(self, "_kkss_stopping", False):
            raise KKSSStopRequested()


${classes}
# The orchestrator imports each stage's "analysis_stage" string as a module
# (kkss_multistage_stages.stage_<n>); every one of them is this file.
for _name in [${modules}]:
    sys.modules[__name__ + "." + _name] = sys.modules[__name__]
`;
}

/** The orchestrator's CamelCase rule: the class name it derives from a module tail. */
export function stageClassOf(moduleName: string): string {
  return "".concat(...moduleName.split("_").map((part) => (part ? part[0].toUpperCase() + part.slice(1) : "")));
}
