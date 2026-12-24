/**
 * Which field an embedder asks the viewer to show (`setFieldDisplay`): resolves
 * a variable name, component and colour range against the loaded fields.
 * Pure (no vscode / DOM), so the rules are tested in Node. Changes no data.
 */

export interface DisplayableField {
  key: string;
  kind: string;
  variable: string;
  components: number;
}

export interface FieldDisplayRequest {
  /** Variable name (case-insensitive), or `Kind:VARIABLE` when both Nodal and Elemental carry it. */
  field?: string;
  /** "magnitude", "x", "y", "z" or a 1-based component number. */
  component?: string | number;
  /** `[min, max]` in the shown unit, or null to go back to the data range. */
  range?: [number, number] | null;
}

export type FieldDisplayChoice =
  | { ok: true; key: string; component?: "mag" | number; range?: [number, number] | null }
  | { ok: false; message: string; available: string[] };

export function resolveFieldDisplay(fields: readonly DisplayableField[], request: FieldDisplayRequest, shown: string): FieldDisplayChoice {
  const names = fields.map((f) => `${f.variable} (${f.kind}, ${f.components === 1 ? "scalar" : `${f.components} components`})`);
  const refuse = (message: string): FieldDisplayChoice => ({ ok: false, message, available: names });
  if (fields.length === 0) return refuse("This mesh carries no fields.");
  let target: DisplayableField | undefined;
  if (request.field !== undefined) {
    const wanted = request.field.trim().toLowerCase();
    const matches = fields.filter((f) => f.key.toLowerCase() === wanted || f.variable.toLowerCase() === wanted);
    target = matches.find((f) => f.kind === "Nodal") ?? matches[0];
    if (!target) return refuse(`No field named "${request.field}".`);
  } else {
    target = fields.find((f) => f.key === shown);
    if (!target) return refuse("Name the field to show.");
  }
  let component: "mag" | number | undefined;
  if (request.component !== undefined) {
    const text = String(request.component).trim().toLowerCase();
    if (text === "magnitude" || text === "mag") component = "mag";
    else {
      const number = ["x", "y", "z"].includes(text) ? ["x", "y", "z"].indexOf(text) + 1 : Number(text);
      if (target.components === 1 || !Number.isInteger(number) || number < 1 || number > target.components) {
        return refuse(`${target.variable} has no component "${request.component}".`);
      }
      // The viewer counts components from 0.
      component = number - 1;
    }
  }
  const range = request.range;
  if (range && !(range.length === 2 && range.every((v) => Number.isFinite(v)) && range[0] < range[1])) {
    return refuse("A range is two finite numbers, minimum first.");
  }
  return { ok: true, key: target.key, ...(component !== undefined ? { component } : {}), ...(range !== undefined ? { range } : {}) };
}
