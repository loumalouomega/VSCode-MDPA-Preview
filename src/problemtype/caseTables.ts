// Time tables for case fields (roadmap item 56). Pure: no vscode, no DOM.
//
// A field that declares `table: true` may hold `{"table": "<pairs text>"}` —
// the text IS the state, like item 27's expression strings, so a half-typed
// value survives a reload. Rows are `time,value` pairs separated by `;` or a
// newline (so a pasted CSV works); the value column is in the field's declared
// unit and time is seconds. Kratos reads the finished table as a
// `{name: "csv_table", filename, …}` value object (`ReadCsvTableUtility` —
// `PiecewiseLinearTable.GetValue(current_time)`), which only the nodal assign
// processes accept: `assign_(vector_)variable_process` pass a component or
// `value` through verbatim, while the by-direction load processes and the
// scalar field process take a constant or a function of x, y, z, t and nothing
// else — a table there is refused by name (`resolveStateTables`).
//
// The generated CSV is a deterministic `extraFile` beside the case, so it is
// hashed into the preparation record and an isolated run generates it inside
// its own workspace. No solver run has exercised the CSV path yet.

import type { CaseState, FieldSpec, JsonValue, ProblemtypeDeclaration } from "./types";

/** The state form of a table-valued field: the pairs text inside a marker object. */
export interface TableValue {
  table: string;
  [k: string]: JsonValue;
}

/** A value holding a time table (the marker object, whatever its text). */
export function isTableValue(v: JsonValue | undefined): v is TableValue {
  return !!v && typeof v === "object" && !Array.isArray(v) && typeof (v as { table?: unknown }).table === "string";
}

const isFiniteNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * Parses the pairs text into rows, reporting the first problem with the row
 * named, so a refusal points at the line to fix. Rows are separated by `;` or
 * a newline; columns by a comma.
 */
export function parseTableText(raw: JsonValue | undefined): number[][] {
  if (!isTableValue(raw)) throw new Error("the value is not a time table");
  const text = raw.table.trim();
  if (text === "") throw new Error("the table is empty");
  const lines = text.split(/[;\n]/).map((l: string) => l.trim()).filter((l: string) => l !== "");
  if (lines.length < 2) throw new Error(`at least two time,value pairs are needed to interpolate (this one has ${lines.length})`);
  const rows: number[][] = [];
  lines.forEach((line: string, i: number) => {
    const pair = line.split(",").map((x: string) => x.trim());
    const n = Number(pair[0]);
    const v = Number(pair[1]);
    if (pair.length !== 2 || !isFiniteNumber(n) || !isFiniteNumber(v)) {
      throw new Error(`row ${i + 1} ("${line}") is not a "time,value" pair of finite numbers`);
    }
    rows.push([n, v]);
  });
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] <= rows[i - 1][0]) {
      throw new Error(
        `row ${i + 1} (t = ${rows[i][0]}) does not increase on row ${i} (t = ${rows[i - 1][0]}); Kratos interpolates a table, so the time column must strictly increase`
      );
    }
  }
  return rows;
}

/** The validation message for a table value, or undefined when it parses. */
export function tableValueProblem(raw: unknown): string | undefined {
  try {
    parseTableText(raw as JsonValue | undefined);
    return undefined;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

/** The CSV text of a table: a header-less two-column file, `.` decimals. */
export function tableToCsv(rows: number[][]): string {
  return rows.map(([t, v]) => `${t},${v}`).join("\n") + "\n";
}

/** Piecewise-linear sample of a table for the preview plot. */
export function sampleRows(rows: number[][], from: number, to: number, samples: number): { t: number; v: number }[] {
  const out: { t: number; v: number }[] = [];
  for (let i = 0; i < samples; i++) {
    const t = from + ((to - from) * i) / Math.max(1, samples - 1);
    out.push({ t, v: interpolateRows(rows, t) });
  }
  return out;
}

/** One editable grid row: both cells as text, plus whether they parse. */
export interface GridRow {
  input: string;
  output: string;
  ok: boolean;
}

/**
 * Splits a table's pairs text into grid rows, keeping malformed rows editable.
 * Rows are separated by `;` or a newline (a pasted CSV works); columns by a
 * comma — the same grammar `parseTableText` validates.
 */
export function tableRowsForGrid(raw: TableValue | undefined): GridRow[] {
  const text = raw && typeof raw.table === "string" ? raw.table : "";
  const lines = text.split(/[;\n]/).map((l) => l.trim()).filter((l) => l !== "");
  const rows: GridRow[] = lines.map((line) => {
    const pair = line.split(",").map((x) => x.trim());
    const ok = pair.length === 2 && pair.every((x) => x !== "" && Number.isFinite(Number(x)));
    return { input: pair[0] ?? "", output: pair[1] ?? "", ok };
  });
  return rows.length > 0 ? rows : [{ input: "", output: "", ok: false }];
}

/** Joins grid rows back to pairs text, skipping empty rows. */
export function gridRowsToText(rows: { input: string; output: string }[]): string {
  return rows
    .map((r) => `${r.input.trim()},${r.output.trim()}`)
    .filter((r) => r !== ",")
    .join("; ");
}

/** Kratos' `PiecewiseLinearTable.GetValue` clamps at the ends; so does this. */
export function interpolateRows(rows: number[][], t: number): number {
  if (rows.length === 0) return NaN;
  if (t <= rows[0][0]) return rows[0][1];
  const last = rows[rows.length - 1];
  if (t >= last[0]) return last[1];
  for (let i = 1; i < rows.length; i++) {
    if (t <= rows[i][0]) {
      const [t0, v0] = rows[i - 1];
      const [t1, v1] = rows[i];
      const f = (t - t0) / (t1 - t0);
      return v0 + f * (v1 - v0);
    }
  }
  return last[1];
}

export interface TableFile {
  /** Deterministic name beside the case, referenced by the generated process. */
  name: string;
  content: string;
}

export interface ResolvedTables {
  state: CaseState;
  tables: TableFile[];
  warnings: string[];
}

const isNumericField = (f: FieldSpec): boolean => f.type === "number" || f.type === "int" || f.type === "vector3";

/**
 * Converts every table value of the state into the Kratos CSV object the
 * process templates carry verbatim, validates each one (refusals name the
 * row), and returns the CSV files to write beside the case. The conversion is
 * deterministic in the state's assignment order, so regenerating reproduces
 * the same names and bytes. Runs after `resolveStateExpressions`, before the
 * hooks: the state the ports see already holds the `{name: "csv_table", …}`
 * form, so no port needs a copy of this.
 *
 * Tables are only meaningful on assignments (boundary values and loads): a
 * table value on a section field, a material variable or a collection entry
 * refuses, as does one on an assignment field whose process takes no table.
 */
export function resolveStateTables(
  decl: ProblemtypeDeclaration,
  state: CaseState,
  mdpaStem: string,
  endTime?: number
): ResolvedTables {
  const problems: string[] = [];
  const warnings: string[] = [];
  const tables: TableFile[] = [];
  const out: CaseState = { ...state };
  const counts = new Map<string, number>();

  /** Why a field takes no table, worded for where it sits. */
  const refusal = (kind: "section" | "material" | "collection" | "condition"): string =>
    kind === "condition"
      ? "takes no time table — its process reads a constant or a function of x, y, z, t (a table is only read on the nodal value processes)"
      : kind === "section"
        ? "takes no time table — solver settings are constants"
        : kind === "material"
          ? "takes no time table — a material value is a constant"
          : "takes no time table — collection entries are constants";

  const convert = (
    values: Record<string, JsonValue>,
    fields: readonly FieldSpec[],
    where: string,
    kind: "section" | "material" | "collection" | "condition",
    fileKey: string | undefined
  ): Record<string, JsonValue> | undefined => {
    let copy: Record<string, JsonValue> | undefined;
    /** One converted table: the CSV object replacing the marker in the state. */
    const convertTable = (f: FieldSpec, v: TableValue, axis: string): JsonValue => {
      const rows = parseTableText(v);
      const n = (counts.get(`${fileKey}\u0000${f.id}\u0000${axis}`) ?? 0) + 1;
      counts.set(`${fileKey}\u0000${f.id}\u0000${axis}`, n);
      const name = `${mdpaStem}.${fileKey}.${f.id}${axis ? `.${axis}` : ""}.${n}.csv`.replace(/[^A-Za-z0-9._-]/g, "_");
      tables.push({ name, content: tableToCsv(rows) });
      if (endTime !== undefined && rows[rows.length - 1][0] < endTime) {
        warnings.push(
          `${where} ${f.label}${axis ? `[${axis}]` : ""}: the table ends at t = ${rows[rows.length - 1][0]} but the case runs to ${endTime}; Kratos holds the last value from there.`
        );
      }
      return { name: "csv_table", filename: name, delimiter: ",", skiprows: 0 } as unknown as JsonValue;
    };
    for (const f of fields) {
      const v = values[f.id];
      if (v === undefined || !isNumericField(f)) continue;
      // A solver table (item 103) keeps its marker: the problemtype's
      // generator parses it into solver settings, so no CSV is generated
      // and no csv_table process value is written here.
      if (f.solverTable === true) continue;
      // A vector3 may hold a table per component (`[{"table": …}, 0, 0]`).
      if (f.type === "vector3" && Array.isArray(v) && v.some((c) => isTableValue(c))) {
        const comps = v.map((c, i) => {
          if (!isTableValue(c)) return c;
          if (kind !== "condition" || !f.table || fileKey === undefined) {
            problems.push(`${where} ${f.label}[${"xyz"[i] ?? i}]: ${refusal(kind)}.`);
            return c;
          }
          try {
            return convertTable(f, c, "xyz"[i] ?? String(i));
          } catch (err) {
            problems.push(`${where} ${f.label}[${"xyz"[i] ?? i}]: ${err instanceof Error ? err.message : String(err)}.`);
            return c;
          }
        });
        (copy ??= { ...values })[f.id] = comps as JsonValue;
        continue;
      }
      if (!isTableValue(v)) continue;
      if (kind !== "condition" || !f.table || fileKey === undefined) {
        problems.push(`${where} ${f.label}: ${refusal(kind)}.`);
        continue;
      }
      try {
        (copy ??= { ...values })[f.id] = convertTable(f, v, "");
      } catch (err) {
        problems.push(`${where} ${f.label}: ${err instanceof Error ? err.message : String(err)}.`);
      }
    }
    return copy;
  };

  for (const [sid, vals] of Object.entries(state.values)) {
    const section = decl.sections.find((s) => s.id === sid);
    if (!section) continue;
    const next = convert(vals, section.fields, section.label, "section", undefined);
    if (next) out.values = { ...out.values, [sid]: next };
  }
  out.assignments = state.assignments.map((a) => {
    const cond = decl.conditions.find((c) => c.id === a.conditionId);
    if (!cond) return a;
    const fileKey = `${cond.id}.${a.smpPath.split("/").filter(Boolean).pop() ?? a.smpPath}`;
    const next = convert(a.values, cond.fields ?? [], `${cond.label} on ${a.smpPath}:`, "condition", fileKey);
    return next ? { ...a, values: next } : a;
  });
  for (const m of state.materials) {
    const law = decl.materialLaws.find((l) => l.id === m.lawId);
    if (!law) continue;
    convert(m.values, law.variables, `${law.name || law.id} on ${m.smpPath}`, "material", undefined);
  }
  if (state.collections && decl.collections) {
    for (const [cid, entries] of Object.entries(state.collections)) {
      const spec = decl.collections.find((c) => c.id === cid);
      for (const e of entries) {
        const type = spec?.entryTypes.find((t) => t.id === e.type);
        if (type) convert(e.values, type.fields, `${e.name}:`, "collection", undefined);
      }
    }
  }
  if (problems.length > 0) throw new Error(`The case has table problems, so nothing was generated:\n- ${problems.join("\n- ")}`);
  return { state: out, tables, warnings };
}

/** Reads the case's end time from the resolved section values (absent = unknown). */
export function caseEndTime(decl: ProblemtypeDeclaration, values: Record<string, Record<string, JsonValue>>): number | undefined {
  for (const section of decl.sections) {
    const field = section.fields.find((f) => f.id === "endTime");
    if (!field) continue;
    const v = values[section.id]?.[field.id];
    if (isFiniteNumber(v)) return v;
  }
  return undefined;
}
