import type { FieldData } from "../types";

/** Kratos reads CONDENSED_DOF_LIST as a Vector even for a single index.
 * LOCAL_AXIS_2 also needs its explicit [3] size on the pinned reader.
 * Keep these blocks out of the generic scalar/array writer in both hosts.
 * CAD exports one rectangular block per vector width. Never merge them:
 * padding shorter rows with zero would release a translational DOF. */
export function separateBeamVectors(fields: FieldData[]): { fields: FieldData[]; suffix: string } {
  const isBeamVector = (f: FieldData) => f.kind === "Elemental" &&
    (f.variable === "CONDENSED_DOF_LIST" || f.variable === "LOCAL_AXIS_2");
  if (!fields.some(isBeamVector)) return { fields, suffix: "" };
  const lines: string[] = [];
  const remaining = fields.filter(f => {
    if (!isBeamVector(f)) return true;
    lines.push(`Begin ElementalData ${f.variable}`);
    for (let i = 0; i < f.ids.length; i++) {
      const row = f.values.subarray(i * f.components, (i + 1) * f.components);
      lines.push(`  ${f.ids[i]} [${f.components}](${row.join(",")})`);
    }
    lines.push("End ElementalData", "");
    return false;
  });
  return { fields: remaining, suffix: lines.join("\n") + "\n" };
}
