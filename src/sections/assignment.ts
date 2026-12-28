import { analyse, type Analysis } from "./analysis";
import type { Section } from "./profile";
type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export function sectionValues(s: Section, a = analyse(s)) {
  const { IT, ...values } = a.variables;
  return { ...values, TORSIONAL_INERTIA: IT, sectionShape: "custom", sectionDesign: JSON.stringify(s) };
}

export function assignmentCheck(a: Analysis, dim: number) {
  const p = a.properties;
  if (Math.abs(p.EI23) > 1e-5 * Math.sqrt(p.EI22 * p.EI33))
    throw Error("Rotate the section to its elastic principal axes before assignment.");
  if (
    dim === 3 &&
    (Math.abs(a.shearCoupling) > 0.01 || Math.hypot(p.ey - p.shearY, p.ez - p.shearZ) > 0.01 * Math.sqrt(p.A))
  )
    throw Error(
      "This section needs coupled shear or an eccentric shear centre. The selected 3D beam law cannot represent it.",
    );
}

// A saved design owns the scalar fields. Detect stale manual edits instead of silently overriding them.
export function beamLaw(
  form: string,
  dim: number,
  v: Record<string, JsonValue>,
  raw: Record<string, JsonValue>,
  dynamic: boolean,
) {
  const timo = form.includes("Timoshenko");
  if (raw.sectionDesign !== undefined) {
    if (typeof raw.sectionDesign !== "string") throw Error("Malformed section snapshot");
    const s: Section = JSON.parse(raw.sectionDesign),
      a = analyse(s);
    assignmentCheck(a, dim);
    if (dynamic && new Set(s.regions.map((r) => r.material)).size > 1)
      throw Error("Composite rotary inertia requires a dedicated dynamic section law.");
    const snapshot = sectionValues(s, a);
    for (const [key, value] of Object.entries(snapshot)) {
      if (key === "sectionDesign") continue;
      if (
        typeof value === "number" &&
        typeof raw[key] === "number" &&
        Math.abs(raw[key] - value) <= 1e-7 * Math.abs(value)
      )
        continue;
      if (raw[key] !== value) throw Error("Section snapshot differs from " + key + ". Reapply or detach the design.");
    }
  }
  if (!timo) {
    delete v.AREA_EFFECTIVE_Y;
    delete v.AREA_EFFECTIVE_Z;
    return "BeamConstitutiveLaw";
  }
  for (const key of dim === 2 ? ["AREA_EFFECTIVE_Y"] : ["AREA_EFFECTIVE_Y", "AREA_EFFECTIVE_Z"]) {
    const area = Number(v[key]);
    if (area === 0 && ["rectangle", "circle"].includes(String(raw.sectionShape)))
      v[key] = Number(v.CROSS_AREA) * (raw.sectionShape === "circle" ? 0.9 : 5 / 6);
    else if (!(area > 0 && Number.isFinite(area)))
      throw Error("Set " + key + " or apply a calculated section in Section Designer.");
  }
  if (dim === 3) {
    v.IT = v.TORSIONAL_INERTIA;
    delete v.TORSIONAL_INERTIA;
  }
  return dim === 3 ? "TimoshenkoBeamElasticConstitutiveLaw3D" : "TimoshenkoBeamElasticConstitutiveLaw";
}
