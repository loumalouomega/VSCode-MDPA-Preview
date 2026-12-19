/** The Python module the generated driver imports when a live-monitor config is present. */
export const LIVE_MONITOR_PY = `import json
import math
import os

import KratosMultiphysics

LIVE_CONFIG = "kkss-live-monitors.json"
LIVE_OUTPUT = "kkss-live-monitors-v1.jsonl"


def _live_dir():
    return os.path.dirname(os.path.abspath(__file__))


def _finite(value):
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _tuple_values(value):
    if isinstance(value, (str, bytes)):
        return None
    try:
        vals = [float(value[i]) for i in range(len(value))]
    except (TypeError, IndexError, ValueError):
        f = _finite(value)
        return [f] if f is not None else None
    if not all(math.isfinite(v) for v in vals):
        return None
    return vals


def _sub(a, b):
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]


def _cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _norm(a):
    return math.sqrt(_dot(a, a))


def _vector_value(entity, var, historical=False):
    if historical:
        try:
            return entity.GetSolutionStepValue(var)
        except Exception:
            pass
    try:
        return entity.GetValue(var)
    except Exception:
        try:
            return entity.GetSolutionStepValue(var)
        except Exception:
            return None


class KkssLiveMonitors:
    """Writes solver-live monitor rows at the configured solver-step intervals.

    The records are the solver's own model-part values (not parsed logs or
    VTK-frame re-evaluation): history monitors read one entity's solution-step
    value; boundary metrics mirror the linear corner-facet quadrature of the
    saved-frame extractor, and region statistics cover the named entities.
    Unsupported monitor sources never write a fabricated value.
    """

    def __init__(self, stage):
        self.stage = stage
        self.monitors = []
        self._fallback_step = 0
        config_path = os.path.join(_live_dir(), LIVE_CONFIG)
        try:
            with open(config_path, "r", encoding="utf-8") as handle:
                config = json.load(handle)
        except FileNotFoundError:
            return
        if isinstance(config, dict) and isinstance(config.get("monitors"), list):
            self.monitors = [m for m in config["monitors"] if isinstance(m, dict) and m.get("id")]
        try:
            with open(os.path.join(_live_dir(), LIVE_OUTPUT), "w", encoding="utf-8") as handle:
                handle.write("")
        except OSError:
            pass

    def _root(self):
        try:
            return self.stage.GetComputingModelPart()
        except Exception:
            return self.stage._GetSolver().GetComputingModelPart()

    def _part(self, submodelpart):
        root = self._root()
        try:
            root_name = root.Name() if callable(root.Name) else str(root.Name)
        except Exception:
            root_name = getattr(root, "Name", "")
        if not submodelpart or submodelpart in (".", "mesh"):
            return root
        rel = str(submodelpart).replace("/", ".")
        candidates = [root_name + "." + rel if root_name else rel, rel]
        model = getattr(self.stage, "model", None)
        for name in candidates:
            if model is not None:
                try:
                    return model.GetModelPart(name)
                except Exception:
                    pass
            try:
                return root.GetSubModelPart(name)
            except Exception:
                pass
        raise RuntimeError('No SubModelPart "%s" (root %s)' % (submodelpart, root_name))

    def _variable(self, name):
        var = getattr(KratosMultiphysics, name, None)
        if var is None:
            var = KratosMultiphysics.KratosGlobals.GetVariable(name)
        return var

    def _collect(self, part, attribute):
        found = {}
        pending = [part]
        while pending:
            current = pending.pop()
            try:
                for entity in getattr(current, attribute):
                    found[entity.Id] = entity
            except Exception:
                pass
            try:
                for child in current.SubModelParts:
                    pending.append(child)
            except Exception:
                pass
        return found

    def _entity(self, kind, entity_id):
        root = self._root()
        if kind == "Nodal":
            return root.GetNode(int(entity_id))
        if kind == "Elemental":
            return root.GetElement(int(entity_id))
        return root.GetCondition(int(entity_id))

    def _history_values(self, spec):
        kind = spec.get("kind")
        var = self._variable(spec.get("variable", ""))
        entity = self._entity(kind, spec.get("entityId"))
        if entity is None:
            raise RuntimeError("%s %s is missing" % (kind, spec.get("entityId")))
        value = _vector_value(entity, var, historical=(kind == "Nodal"))
        if value is None:
            raise RuntimeError('No value for "%s"' % spec.get("variable"))
        values = _tuple_values(value)
        if values is None:
            raise RuntimeError('Non-finite value for "%s"' % spec.get("variable"))
        return values

    @staticmethod
    def _coordinates(condition):
        out = []
        for node in condition.GetNodes():
            out.append([float(node.X), float(node.Y), float(node.Z)])
        return out

    @staticmethod
    def _piece_points(coords, piece):
        return [coords[i] for i in piece]

    def _quadrature_values(self, spec, part):
        kind = spec.get("kind")
        var = self._variable(spec.get("variable", ""))
        entities = self._collect(part, "Conditions" if kind == "Conditional" else "Nodes")
        if kind == "Conditional":
            conditions = list(entities.values())
        else:
            conditions = []
            for condition in self._collect(part, "Conditions").values():
                conditions.append(condition)
        if not conditions:
            raise RuntimeError("The region has no Conditions; nodes alone do not define a boundary.")
        total = 0.0
        covered = 0.0
        for condition in conditions:
            coords = self._coordinates(condition)
            if len(coords) == 2:
                pieces = [[0, 1]]
                rules = [((1.0 - 1.0 / math.sqrt(3.0)) / 2.0, (1.0 + 1.0 / math.sqrt(3.0)) / 2.0), ((1.0 + 1.0 / math.sqrt(3.0)) / 2.0, (1.0 - 1.0 / math.sqrt(3.0)) / 2.0)]
            elif len(coords) == 3:
                pieces = [[0, 1, 2]]
                rules = [(2.0 / 3.0, 1.0 / 6.0, 1.0 / 6.0), (1.0 / 6.0, 2.0 / 3.0, 1.0 / 6.0), (1.0 / 6.0, 1.0 / 6.0, 2.0 / 3.0)]
            elif len(coords) == 4:
                pieces = [[0, 1, 2], [0, 2, 3]]
                rules = [(2.0 / 3.0, 1.0 / 6.0, 1.0 / 6.0), (1.0 / 6.0, 2.0 / 3.0, 1.0 / 6.0), (1.0 / 6.0, 1.0 / 6.0, 2.0 / 3.0)]
            else:
                raise RuntimeError("The solver-live boundary hook supports linear line/triangle/quad Conditions (got %d nodes)." % len(coords))
            if kind == "Conditional":
                conditional_value = _tuple_values(_vector_value(condition, var, historical=False))
                if conditional_value is None:
                    raise RuntimeError('No value for "%s" on condition %s' % (spec.get("variable"), condition.Id))
            else:
                node_values = []
                for node in condition.GetNodes():
                    value = _tuple_values(_vector_value(node, var, historical=True))
                    if value is None:
                        raise RuntimeError('No value for "%s" on node %s' % (spec.get("variable"), node.Id))
                    node_values.append(value)
            for piece in pieces:
                p = self._piece_points(coords, piece)
                if len(piece) == 2:
                    measure = math.sqrt(sum((p[1][d] - p[0][d]) ** 2 for d in range(3)))
                else:
                    measure = 0.5 * _norm(_cross(_sub(p[1], p[0]), _sub(p[2], p[0])))
                if not (measure > 0.0) or not math.isfinite(measure):
                    continue
                weight = measure / len(rules)
                for rule in rules:
                    if kind == "Conditional":
                        value = conditional_value[0] if len(conditional_value) == 1 else None
                        if value is None:
                            raise RuntimeError("Boundary monitors need a scalar Conditional field.")
                    else:
                        sample = [0.0] * len(node_values[piece[0]])
                        for local, shape in zip(piece, rule):
                            nv = node_values[local]
                            if len(nv) != len(sample):
                                raise RuntimeError("Field width changed across condition nodes.")
                            for k in range(len(sample)):
                                sample[k] += shape * nv[k]
                        if len(sample) != 1:
                            raise RuntimeError("Boundary mean/integral need a scalar Nodal field.")
                        value = sample[0]
                    total += value * weight
                    covered += weight
        if covered <= 0.0:
            raise RuntimeError("The boundary has no measurable area or length.")
        return [total / covered] if spec.get("operation") == "boundaryMean" else [total]

    def _region_values(self, spec):
        operation = spec.get("operation")
        if operation in ("boundaryMean", "boundaryIntegral"):
            return self._quadrature_values(spec, self._part(spec.get("submodelpart")))
        kind = spec.get("kind")
        var = self._variable(spec.get("variable", ""))
        part = self._part(spec.get("submodelpart"))
        attribute = "Nodes" if kind == "Nodal" else "Elements" if kind == "Elemental" else "Conditions"
        entities = self._collect(part, attribute)
        if kind == "Nodal" and not spec.get("submodelpart"):
            try:
                entities = {node.Id: node for node in self._root().Nodes}
            except Exception:
                pass
        component = spec.get("component")
        vector_sum = None
        values = []
        for entity in entities.values():
            value = _tuple_values(_vector_value(entity, var, historical=(kind == "Nodal")))
            if value is None:
                continue
            if operation == "sum":
                if vector_sum is None:
                    vector_sum = [0.0] * len(value)
                if len(vector_sum) != len(value):
                    raise RuntimeError("Field width changed while summing.")
                for k in range(len(value)):
                    vector_sum[k] += value[k]
                continue
            if len(value) == 1:
                scalar = value[0]
            elif component == "magnitude":
                scalar = math.sqrt(sum(v * v for v in value))
            elif isinstance(component, int):
                scalar = value[component]
            else:
                scalar = math.sqrt(sum(v * v for v in value))
            values.append(scalar)
        if operation == "sum":
            if vector_sum is None:
                raise RuntimeError('No values to sum for "%s".' % spec.get("variable"))
            return vector_sum
        if not values:
            raise RuntimeError('No values for "%s".' % spec.get("variable"))
        if operation == "mean":
            return [sum(values) / len(values)]
        if operation == "min":
            return [min(values)]
        if operation == "max":
            return [max(values)]
        raise RuntimeError('Unsupported live region operation "%s".' % operation)

    def _evaluate(self, spec):
        if spec.get("type") == "history":
            return self._history_values(spec)
        if spec.get("type") == "region":
            return self._region_values(spec)
        raise RuntimeError('Unsupported live monitor type "%s".' % spec.get("type"))

    def Write(self):
        if not self.monitors:
            return
        try:
            info = self._root().ProcessInfo
            step = int(info[KratosMultiphysics.STEP])
            time_value = float(info[KratosMultiphysics.TIME])
        except Exception:
            self._fallback_step += 1
            step = self._fallback_step
            time_value = float(getattr(self.stage, "time", step))
        for spec in self.monitors:
            try:
                interval = max(1, int(spec.get("interval", 1) or 1))
            except (TypeError, ValueError):
                interval = 1
            if step % interval != 0:
                continue
            row = {"version": 1, "monitor": spec.get("id"), "step": step, "time": time_value}
            try:
                row["values"] = self._evaluate(spec)
            except Exception as error:
                row["values"] = None
                row["error"] = str(error)
            with open(os.path.join(_live_dir(), LIVE_OUTPUT), "a", encoding="utf-8") as handle:
                handle.write(json.dumps(row, sort_keys=True, allow_nan=False) + "\\n")
                handle.flush()
`;
