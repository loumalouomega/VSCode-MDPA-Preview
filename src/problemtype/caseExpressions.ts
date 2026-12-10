/**
 * Units and case parameters in problemtype forms (roadmap item 27).
 *
 * A numeric field may hold, instead of a number, an expression string:
 * a unit-suffixed literal (`10[mm]`, `20[degC]`, `2[bar]`), a parameter name
 * from the case's `Parameters` table (`L = 2[m]`), or arithmetic over those
 * (`2*L + 5[mm]`). It is resolved to a plain number in the field's declared
 * unit before anything is generated, so recipes and generated documents only
 * ever contain numbers. Rules:
 *
 *  - a unit literal fixes the expression's QUANTITY (length, time, stress, …);
 *    mixing two quantities in one expression is refused, and units are not
 *    multiplied or divided;
 *  - a quantity that does not match the field's unit is a `unit-mismatch`
 *    WARNING and the number is kept unconverted — typed values warn, they are
 *    never silently converted (the preset catalog's refusal rule is for presets);
 *  - an expression with no unit is read in the field's own unit;
 *  - temperature scales are affine, so `20[degC]` converts only as a whole
 *    value (to K, °C or °F), never inside arithmetic;
 *  - a bracket never contains a decimal comma, and numbers keep `.`.
 *
 * The grammar is `sizeExpr.ts`'s own parser (never `eval`). Pure module.
 */
import { parseSizeExpr } from "../parser/sizeExpr";
import { unitFactor, unitOfField } from "./materialCatalog";
import { caseEndTime } from "./caseTables";
import type { CaseState, FieldSpec, JsonValue, ProblemtypeDeclaration } from "./types";

export interface CaseParameter { name: string; expr: string }

const LITERAL = /(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)\s*\[([^\]]*)\]/g;
const TEMPERATURE: Record<string, { toK: (v: number) => number; fromK: (k: number) => number }> = {
  K: { toK: (v) => v, fromK: (k) => k },
  degC: { toK: (v) => v + 273.15, fromK: (k) => k - 273.15 },
  "°C": { toK: (v) => v + 273.15, fromK: (k) => k - 273.15 },
  degF: { toK: (v) => (v - 32) * 5 / 9 + 273.15, fromK: (k) => (k - 273.15) * 9 / 5 + 32 },
  "°F": { toK: (v) => (v - 32) * 5 / 9 + 273.15, fromK: (k) => (k - 273.15) * 9 / 5 + 32 },
};
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED = new Set(["pi", "e", "min", "max", "clamp", "abs", "sqrt", "sin", "cos", "tan", "exp", "log", "pow", "floor", "ceil", "round"]);

export interface Evaluated { value: number; quantity?: string; temperature?: boolean; unit?: string; /** The parameter's original name, for messages (the map is keyed lowercased). */ name?: string }

/** A canonical value for `value unit`, with its quantity; throws on an unknown unit. */
function literalValue(value: number, unit: string): Evaluated {
  const u = unit.trim();
  if (u.includes(",")) throw new Error(`the unit "[${u}]" contains a comma; use "." for decimals`);
  const t = TEMPERATURE[u];
  if (t) return { value: t.toK(value), quantity: "temperature", temperature: true, unit: u };
  const f = unitFactor(u);
  if (!f) throw new Error(`unknown unit "[${u}]"`);
  return { value: value * f.factor, quantity: f.quantity, unit: u };
}

/** Evaluates one expression to a canonical value (SI base of its quantity). */
function evaluate(text: string, params: Map<string, Evaluated>): Evaluated {
  const trimmed = text.trim();
  const literals: Evaluated[] = [];
  const replaced = trimmed.replace(LITERAL, (_m, num: string, unit: string) => {
    const lit = literalValue(Number(num), unit);
    literals.push(lit);
    return `(${lit.value})`;
  });
  const single = literals.length === 1 && trimmed.replace(LITERAL, "").trim() === "";
  if (literals.some((l) => l.temperature) && !single) throw new Error("a temperature scale offset (°C, °F) cannot be used inside arithmetic; convert it as a whole value");
  let compiled;
  try {
    compiled = parseSizeExpr(replaced, [...params.keys()]);
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : String(err));
  }
  const scope: Record<string, number> = {};
  const used: Evaluated[] = [...literals];
  for (const v of compiled.variablesUsed) {
    const p = params.get(v);
    if (!p) continue;
    scope[v] = p.value;
    if (p.quantity) used.push(p);
  }
  const quantities = new Set(used.map((u) => u.quantity));
  if (quantities.size > 1) throw new Error(`combines ${[...quantities].join(" and ")}; units are not multiplied or divided`);
  const value = compiled.evaluate(scope);
  if (!Number.isFinite(value)) throw new Error("does not evaluate to a finite number");
  const first = used[0];
  return { value, quantity: first?.quantity, temperature: first?.temperature && used.length === 1 };
}

/** Evaluates the parameter table in order (a parameter may use earlier ones). Throws on the first bad one. */
export function evaluateParameters(parameters: readonly CaseParameter[]): Map<string, Evaluated> {
  const out = new Map<string, Evaluated>();
  for (const p of parameters) {
    if (!NAME.test(p.name) || RESERVED.has(p.name.toLowerCase())) throw new Error(`Parameter "${p.name}" is not a usable name (letters, digits and _, not a function or constant).`);
    const key = p.name.toLowerCase();
    if (out.has(key)) throw new Error(`Parameter "${p.name}" is defined twice.`);
    try {
      const ev = evaluate(p.expr, out);
      out.set(key, { ...ev, name: p.name });
    } catch (err) {
      throw new Error(`Parameter "${p.name}": ${err instanceof Error ? err.message : String(err)}.`);
    }
  }
  return out;
}

export interface Resolved { value: number; warning?: string }

/** Resolves one field expression into the field's declared unit. */
export function resolveFieldExpression(text: string, targetUnit: string | undefined, params: Map<string, Evaluated>): Resolved {
  const ev = evaluate(text, params);
  if (!ev.quantity) return { value: ev.value };
  const targetTemp = targetUnit ? TEMPERATURE[targetUnit] : undefined;
  if (ev.quantity === "temperature" && targetTemp) return { value: targetTemp.fromK(ev.value) };
  const target = targetUnit && !targetTemp ? unitFactor(targetUnit) : undefined;
  if (target && target.quantity === ev.quantity) return { value: ev.value / target.factor };
  return {
    value: ev.value,
    warning: `unit-mismatch: "${text.trim()}" is a ${ev.quantity} but the field ${targetUnit ? `takes "${targetUnit}"` : "declares no unit"}; the number ${ev.value} was used unconverted.`,
  };
}

// --- Kratos functions of x, y, z, t (roadmap item 56) -------------------------
//
// A text on a temporal assignment field that does not resolve against the case
// parameters may be a function the solver parses (its `GenericFunctionUtility`
// sees x, y, z, t and nothing else). The pass-through rewrites unit literals
// into numbers in the field's unit — Kratos cannot read `2[kN]` — refuses one
// that also references a case parameter, and checks the result is finite at
// t = 0 and at the case's end time.

/** The variables a Kratos function may use. */
export const KRATOS_FUNCTION_VARS: readonly string[] = ["x", "y", "z", "t"];

export interface FunctionPlan {
  /** True when the free symbols are x/y/z/t (a function, whatever the wording). */
  free: boolean;
  /** The text to keep — literals rewritten into the field's unit. */
  text?: string;
  /** Non-finite at a sampled instant; the value is still written. */
  warnings?: string[];
  /** A refusal specific to the function form (mixing, temperature, quantities). */
  problem?: string;
}

/**
 * Classifies one text against the case parameters. `free` says whether the
 * free symbols are x/y/z/t at all; the caller words the refusal for a field
 * that takes no function. `params` are the resolved case parameters, so a
 * parameter named x or t shadows the Kratos variable (item 27 wins). The
 * finiteness check samples the instants given (t = 0 and the case's end time).
 */
export function kratosFunctionPlan(
  raw: string,
  fieldUnit: string | undefined,
  params: Map<string, Evaluated>,
  instants: readonly number[] = [0]
): FunctionPlan {
  const trimmed = raw.trim();
  // Literals become numbers in the field's unit: Kratos cannot parse `2[kN]`.
  let rewritten: string;
  try {
    rewritten = trimmed.replace(LITERAL, (_m, num: string, unit: string) => {
      const lit = literalValue(Number(num), unit);
      const targetTemp = fieldUnit ? TEMPERATURE[fieldUnit] : undefined;
      if (lit.temperature || targetTemp) {
        throw new Error(`a temperature scale (${unit}) cannot be written inside a function; give the value in the field's unit`);
      }
      const target = fieldUnit ? unitFactor(fieldUnit) : undefined;
      if (target && target.quantity === lit.quantity) return `(${lit.value / target.factor})`;
      return `(${lit.value})`;
    });
  } catch (err) {
    return { free: false, problem: err instanceof Error ? err.message : String(err) };
  }
  let compiled;
  try {
    compiled = parseSizeExpr(rewritten, [...params.keys(), ...KRATOS_FUNCTION_VARS]);
  } catch {
    // Bad syntax: the caller surfaces the ordinary resolution error.
    return { free: false };
  }
  const used = new Set(compiled.variablesUsed);
  const usedFree = KRATOS_FUNCTION_VARS.filter((v) => used.has(v));
  const usedParams = [...params.keys()].filter((p) => used.has(p));
  if (usedFree.length === 0) return { free: false };
  if (usedParams.length > 0) {
    const names = usedParams.map((p) => `"${params.get(p)?.name ?? p}"`);
    return {
      free: true,
      problem: `"${trimmed}" mixes the case parameters ${names.join(", ")} with ${usedFree.join(", ")}; a Kratos function sees only x, y, z, t`,
    };
  }
  // The literal quantities must not mix (item 27's rule inside the function).
  const quantities = new Set<string>();
  for (const m of trimmed.matchAll(LITERAL)) {
    try {
      const lit = literalValue(Number(m[1]), m[2]);
      if (lit.quantity) quantities.add(lit.quantity);
    } catch {
      // literalValue's own refusal is worded when the whole text is resolved;
      // here the rewritten text already parsed, so re-reading is safe.
    }
  }
  if (quantities.size > 1) {
    return { free: true, problem: `combines ${[...quantities].join(" and ")}; units are not multiplied or divided` };
  }
  // Finite at the sampled instants (x = y = z = 0); a warning, never a refusal:
  // a singular point away from the boundary is the user's judgement.
  const warnings: string[] = [];
  let fn;
  try {
    fn = parseSizeExpr(rewritten, KRATOS_FUNCTION_VARS);
  } catch (err) {
    return { free: true, problem: err instanceof Error ? err.message : String(err) };
  }
  for (const t of instants) {
    const value = fn.evaluate({ x: 0, y: 0, z: 0, t });
    if (!Number.isFinite(value)) warnings.push(`the function is not finite at t = ${t}`);
  }
  return { free: true, text: rewritten, warnings };
}

/**
 * Samples one function over [from, to] at x = y = z = 0 for the preview plot.
 * Returns undefined when the text is not a function (the plot draws nothing);
 * unit literals are rewritten into the field's unit first, like Generate does.
 */
export function sampleKratosFunction(
  raw: string,
  fieldUnit: string | undefined,
  params: Map<string, Evaluated>,
  from: number,
  to: number,
  samples: number
): { t: number; v: number }[] | undefined {
  const plan = kratosFunctionPlan(raw, fieldUnit, params, [0]);
  if (!plan.free || plan.problem || plan.text === undefined) return undefined;
  let fn;
  try {
    fn = parseSizeExpr(plan.text, KRATOS_FUNCTION_VARS);
  } catch {
    return undefined;
  }
  const out: { t: number; v: number }[] = [];
  for (let i = 0; i < samples; i++) {
    const t = from + ((to - from) * i) / Math.max(1, samples - 1);
    const v = fn.evaluate({ x: 0, y: 0, z: 0, t });
    if (!Number.isFinite(v)) return undefined;
    out.push({ t, v });
  }
  return out;
}

/**
 * What a numeric form input holds after the user types: a plain number stays a number (the
 * case file of a user who never types an expression is unchanged), anything else is kept as
 * the expression text for `resolveStateExpressions`. Blank means 0, like the old number input.
 */
export function parseNumericText(text: string): number | string {
  const t = text.trim();
  if (t === "") return 0;
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return Number(t);
  return t;
}

/** One line per parameter for the sidebar table: its value (canonical unit shown) or the reason it does not evaluate. */
export function previewParameters(parameters: readonly CaseParameter[]): { name: string; text: string; error: boolean }[] {
  const out: { name: string; text: string; error: boolean }[] = [];
  const done: CaseParameter[] = [];
  for (const p of parameters) {
    done.push(p);
    try {
      const ev = evaluateParameters(done).get(p.name.toLowerCase())!;
      out.push({ name: p.name, text: `= ${Number(ev.value.toPrecision(10))}${ev.quantity ? ` (${ev.quantity}, canonical unit)` : ""}`, error: false });
    } catch (err) {
      done.pop();
      out.push({ name: p.name, text: err instanceof Error ? err.message : String(err), error: true });
    }
  }
  return out;
}

const isNumeric = (f: FieldSpec): boolean => f.type === "number" || f.type === "int";

/**
 * Replaces every expression string in a numeric field of the state (sections,
 * assignments, materials, collection entries) with its resolved number.
 * On an assignment field that declares `temporal`, a text that does not
 * resolve may be a Kratos function of x, y, z, t: it is kept as a string
 * (roadmap item 56), refused when it mixes case parameters with x/y/z/t or
 * names another symbol, and checked for finiteness at t = 0 and the end time.
 * Elsewhere a free x/y/z/t symbol keeps item 27's refusal, worded for where
 * the field sits. Throws one refusal listing every bad expression; warnings
 * are returned.
 */
export function resolveStateExpressions(decl: ProblemtypeDeclaration, state: CaseState): { state: CaseState; warnings: string[] } {
  const params = evaluateParameters(state.parameters ?? []);
  const warnings: string[] = [];
  const problems: string[] = [];
  const resolveValues = (
    values: Record<string, JsonValue>,
    fields: readonly FieldSpec[],
    where: string,
    kind: "assignment" | "other" = "other",
    instants: readonly number[] = [0]
  ): Record<string, JsonValue> => {
    let copy: Record<string, JsonValue> | undefined;
    const keep = (id: string, v: JsonValue): void => {
      (copy ??= { ...values })[id] = v;
    };
    /** The pass-through decision for one text that did not resolve as a number. */
    const keepOrFail = (text: string, f: FieldSpec, label: string, original: unknown): void => {
      const plan = kratosFunctionPlan(text, unitOfField(f), params, instants);
      if (!plan.free) {
        problems.push(`${where} ${label}: ${original instanceof Error ? original.message : String(original)}.`);
        return;
      }
      if (plan.problem) {
        problems.push(`${where} ${label}: ${plan.problem}.`);
        return;
      }
      if (kind !== "assignment") {
        problems.push(`${where} ${label}: a Kratos function of x, y, z, t is only accepted on boundary values and loads.`);
        return;
      }
      if (!f.temporal) {
        problems.push(`${where} ${label}: a Kratos function of x, y, z, t is not accepted here — this field's process takes a constant.`);
        return;
      }
      keep(f.id, plan.text ?? text);
      for (const w of plan.warnings ?? []) warnings.push(`${where} ${label}: ${w}`);
    };
    for (const f of fields) {
      const v = values[f.id];
      // A vector3 holds three components, each a number, an expression (`[1[kN], "L/2", 0]`)
      // or — on a temporal field — a Kratos function per component (`["0.5*t", 0, 0]`).
      if (f.type === "vector3" && Array.isArray(v) && v.some((c) => typeof c === "string")) {
        const comps = v.map((c, i) => {
          if (typeof c !== "string" || c.trim() === "") return c;
          const label = `${f.label}[${"xyz"[i] ?? i}]`;
          try {
            const r = resolveFieldExpression(c.trim(), unitOfField(f), params);
            if (r.warning) warnings.push(`${where} ${label}: ${r.warning}`);
            return r.value;
          } catch (err) {
            const before = problems.length;
            keepOrFail(c.trim(), f, label, err);
            return problems.length > before ? c : (values[f.id] as JsonValue[])[i];
          }
        });
        keep(f.id, comps as JsonValue);
        continue;
      }
      if (typeof v !== "string" || !isNumeric(f)) continue;
      const t = v.trim();
      if (t === "") continue;
      try {
        const r = resolveFieldExpression(t, unitOfField(f), params);
        if (r.warning) warnings.push(`${where} ${f.label}: ${r.warning}`);
        keep(f.id, f.type === "int" ? Math.round(r.value) : r.value);
      } catch (err) {
        keepOrFail(t, f, f.label, err);
      }
    }
    return copy ?? values;
  };
  const out: CaseState = { ...state };
  out.values = Object.fromEntries(
    Object.entries(state.values).map(([sid, vals]) => {
      const section = decl.sections.find((s) => s.id === sid);
      return [sid, section ? resolveValues(vals, section.fields, section.label) : vals];
    })
  );
  // The instants the function check samples: t = 0 and the case's end time,
  // read from the now-resolved sections when a built-in declares one.
  const endTime = caseEndTime(decl, out.values);
  const instants: readonly number[] = endTime === undefined ? [0] : [...new Set([0, endTime])];
  out.assignments = state.assignments.map((a) => {
    const cond = decl.conditions.find((c) => c.id === a.conditionId);
    return cond ? { ...a, values: resolveValues(a.values, cond.fields ?? [], `${cond.label} on ${a.smpPath}:`, "assignment", instants) } : a;
  });
  out.materials = state.materials.map((m) => {
    const law = decl.materialLaws.find((l) => l.id === m.lawId);
    return law ? { ...m, values: resolveValues(m.values, law.variables, `${law.name || law.id} on ${m.smpPath}:`) } : m;
  });
  if (state.collections && decl.collections) {
    out.collections = Object.fromEntries(
      Object.entries(state.collections).map(([cid, entries]) => {
        const spec = decl.collections!.find((c) => c.id === cid);
        return [cid, entries.map((e) => {
          const type = spec?.entryTypes.find((t) => t.id === e.type);
          return type ? { ...e, values: resolveValues(e.values, type.fields, `${e.name}:`) } : e;
        })];
      })
    );
  }
  if (problems.length > 0) throw new Error(`The case has expression problems, so nothing was generated:\n- ${problems.join("\n- ")}`);
  return { state: out, warnings };
}
