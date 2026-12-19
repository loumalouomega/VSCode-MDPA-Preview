/**
 * The generated still-air driver process (roadmap item 108).
 *
 * `ThermalFace` reads CONVECTION_COEFFICIENT from the element properties on
 * every assembly (pinned ConvectionDiffusionApplication), so a small process
 * written beside the case recomputes it between steps: it classifies the
 * part's faces at initialize (orientation class, characteristic length, area),
 * then each step takes the part's mean temperature, evaluates the same
 * correlations as `src/parser/stillAir.ts` (embedded below from the same
 * table), and writes the area-weighted coefficient back to the properties.
 * One coefficient per property set: faces of a part share it, so the process
 * blends the classes by area — stated, not hidden.
 */

import { AIR_TABLE } from "../parser/stillAir";

export const STILL_AIR_MODULE = "kkss_still_air";
export const STILL_AIR_PROCESS = "StillAirProcess";

export function stillAirProcessPy(): string {
  const rows = AIR_TABLE.map((r) => `    [${r[0]}, ${r[1]}, ${r[2]}, ${r[3]}, ${r[4]}],`).join("\n");
  return `import math

import KratosMultiphysics

# Still-air convection (roadmap item 108): per-step update of the
# CONVECTION_COEFFICIENT property from the part's mean temperature.
# Correlations mirror src/parser/stillAir.ts exactly (same air table):
# vertical = Churchill-Chu with Ra*cos(tilt); horizontal hot-up
# 0.54 Ra^1/4 / 0.15 Ra^1/3; hot-down 0.52 Ra^1/4.
_AIR = [
${rows}
]


def _air_props(film):
    t = min(400.0, max(250.0, film))
    hi = 1
    while hi < len(_AIR) - 1 and _AIR[hi][0] < t:
        hi += 1
    lo = _AIR[hi - 1]
    up = _AIR[hi]
    f = 0.0 if up[0] == lo[0] else (t - lo[0]) / (up[0] - lo[0])
    mix = lambda a, b: a + (b - a) * f
    return mix(lo[1], up[1]), mix(lo[2], up[2]), mix(lo[3], up[3]), mix(lo[4], up[4])


def _nusselt(cls, ra, pr, tilt):
    if not ra > 0:
        return 0.0
    if cls == "vertical":
        ra_t = ra * math.cos(tilt)
        if not ra_t > 0:
            return 0.0
        return (0.825 + (0.387 * ra_t ** (1.0 / 6.0)) / (1.0 + (0.492 / pr) ** (9.0 / 16.0)) ** (8.0 / 27.0)) ** 2
    if cls == "horizontalUp":
        return 0.54 * ra ** 0.25 if ra < 1e7 else 0.15 * ra ** (1.0 / 3.0)
    return 0.52 * ra ** 0.25


def _face_geometry(points):
    n = len(points)
    cx = sum(p[0] for p in points) / n
    cy = sum(p[1] for p in points) / n
    cz = sum(p[2] for p in points) / n
    area = 0.0
    perimeter = 0.0
    for i in range(n):
        a = points[i]
        b = points[(i + 1) % n]
        perimeter += math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2)
        ux, uy, uz = a[0] - cx, a[1] - cy, a[2] - cz
        vx, vy, vz = b[0] - cx, b[1] - cy, b[2] - cz
        area += 0.5 * math.sqrt((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2)
    return area, perimeter


class StillAirProcess(KratosMultiphysics.Process):
    def __init__(self, model, settings):
        KratosMultiphysics.Process.__init__(self)
        self.model_part = model[settings["model_part_name"].GetString()]
        self.ambient = settings["ambient_temperature"].GetDouble()
        gv = settings["gravity"].GetVector()
        self.gravity = [gv[0], gv[1], gv[2]]
        self.groups = {}

    def _classify(self):
        g = self.model_part.GetCommunicator().GetDataCommunicator()
        gl = math.sqrt(sum(v * v for v in self.gravity)) or 1.0
        up = [-v / gl for v in self.gravity]
        for cond in self.model_part.Conditions:
            geom = cond.GetGeometry()
            if len(geom) < 2:
                continue
            pts = [[geom[i].X, geom[i].Y, geom[i].Z] for i in range(len(geom))]
            area, perimeter = _face_geometry(pts)
            if area <= 0 or perimeter <= 0:
                continue
            if len(pts) >= 3:
                ux = [pts[1][j] - pts[0][j] for j in range(3)]
                vx = [pts[2][j] - pts[0][j] for j in range(3)]
                nrm = [ux[1] * vx[2] - ux[2] * vx[1], ux[2] * vx[0] - ux[0] * vx[2], ux[0] * vx[1] - ux[1] * vx[0]]
                ln = math.sqrt(sum(v * v for v in nrm))
                if ln <= 0:
                    continue
                nrm = [v / ln for v in nrm]
            else:
                continue  # line faces have no area in 3D; skip
            c = abs(nrm[0] * up[0] + nrm[1] * up[1] + nrm[2] * up[2])
            tilt = math.asin(min(1.0, c))
            if c < math.cos(math.radians(15.0)):
                cls = "vertical"
                lo = min(sum(p[j] * up[j] for j in range(3)) for p in pts)
                hi = max(sum(p[j] * up[j] for j in range(3)) for p in pts)
                char = hi - lo
            else:
                cls = "horizontal"  # resolved per step from the temperature sign
                char = area / perimeter
            props = cond.Properties
            self.groups.setdefault(props.Id, {"props": props, "faces": []})["faces"].append((area, char, cls, tilt, nrm, up))
        return g

    def ExecuteInitialize(self):
        self._classify()

    def ExecuteInitializeSolutionStep(self):
        temp = KratosMultiphysics.TEMPERATURE
        total = 0.0
        count = 0
        for node in self.model_part.Nodes:
            total += node.GetSolutionStepValue(temp)
            count += 1
        if count == 0:
            return
        t_mean = total / count
        film = 0.5 * (t_mean + self.ambient)
        nu, k_cond, alpha, pr = _air_props(film)
        beta = 1.0 / film
        gl = math.sqrt(sum(v * v for v in self.gravity)) or 9.81
        dt = t_mean - self.ambient
        for group in self.groups.values():
            weighted = 0.0
            area_sum = 0.0
            for area, char, cls, tilt, nrm, up in group["faces"]:
                if cls == "horizontal":
                    facing_up = (nrm[0] * up[0] + nrm[1] * up[1] + nrm[2] * up[2]) > 0
                    cls2 = "horizontalUp" if (dt > 0) == facing_up else "horizontalDown"
                else:
                    cls2 = cls
                ra = gl * beta * abs(dt) * char ** 3 / (nu * alpha) if char > 0 else 0.0
                h = _nusselt(cls2, ra, pr, tilt) * k_cond / char if char > 0 else 0.0
                weighted += area * h
                area_sum += area
            if area_sum > 0:
                props = group["props"]
                var = KratosMultiphysics.CONVECTION_COEFFICIENT
                if hasattr(props, "SetValue"):
                    props.SetValue(var, weighted / area_sum)
                else:
                    props[var] = weighted / area_sum


def Factory(settings, model):
    return StillAirProcess(model, settings["Parameters"])
`;
}
