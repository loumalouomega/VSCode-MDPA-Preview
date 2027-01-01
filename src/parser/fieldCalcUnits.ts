/**
 * Unit checking for the field calculator. Opt-in: it runs only when `units` is
 * given. A name takes part when its unit is stated (or the field itself records
 * its dimensions); inputs are converted to SI, adding different kinds of
 * quantity is refused, and a result that uses a name with no unit is reported as
 * unchecked, never as correct.
 *
 * `units` maps a variable name to a unit ("MPa"), or a new name to a number
 * with a unit ("250 MPa"), which makes it a constant of the formula.
 *
 * Pure module. The conversion is done by rewriting the expression, so the
 * TypeScript and WASM calculators stay unaware of units.
 */

import { scopeVariables } from "./fieldCalc";
import { describeExponents, DIMENSIONLESS, dimensionsEqual, exponentsForUnitName } from "./fieldDimensions";
import { globalScopeValues } from "./globalReduce";
import { expandRegionalScalars, mayHaveRegionalScalars } from "./regionalScalars";
import { parseSizeExpr, type ExprNode } from "kkss-common/sizeExpr";
import type { FieldBlockKind, MdpaModel } from "./types";

/** Factor to SI, keyed by the unit's lowercased spelling without spaces, `*`, `^` or dots. */
const FACTORS: Record<string, number> = {
  "1": 1, pa: 1, kpa: 1e3, mpa: 1e6, gpa: 1e9, bar: 1e5, mbar: 100, "n/m2": 1,
  m: 1, mm: 1e-3, cm: 1e-2, km: 1e3, in: 0.0254, ft: 0.3048, m2: 1, mm2: 1e-6, cm2: 1e-4, m3: 1, mm3: 1e-9, cm3: 1e-6,
  s: 1, ms: 1e-3, "m/s": 1, "mm/s": 1e-3, "km/h": 1 / 3.6, "m/s2": 1, "m2/s": 1, "m2/s2": 1, "mm2/s2": 1e-6,
  kg: 1, g: 1e-3, t: 1e3, "kg/m3": 1, "g/cm3": 1e3, pas: 1, mpas: 1e-3, k: 1, n: 1, kn: 1e3, j: 1, kj: 1e3, w: 1, kw: 1e3,
};

export interface Unit { factor: number; exponents: number[] }

/** A unit name, or an Error naming it. Celsius and Fahrenheit are refused: an offset cannot be a factor. */
export function parseUnit(text: string): Unit {
  const trimmed = text.trim();
  // mPa and MPa differ only in case, and so do ms and Ms.
  const key = trimmed.replace(/²/g, "2").replace(/³/g, "3").replace(/[\s*^·.]/g, "");
  if (/^mpa$/i.test(key) && key.startsWith("m")) throw new Error(`"${trimmed}" is ambiguous: write MPa for megapascal, or give the value in Pa.`);
  const name = key.toLowerCase();
  const exponents = exponentsForUnitName(name);
  const factor = FACTORS[name];
  if (!exponents || factor === undefined) throw new Error(`Unknown unit "${trimmed}".`);
  return { factor, exponents };
}

/** `A=Pa, yield=250 MPa` to a record. */
export function parseUnitsText(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of text.split(/[,;\n]/)) {
    if (!part.trim()) continue;
    const at = part.indexOf("=");
    if (at < 1 || !part.slice(at + 1).trim()) throw new Error(`Write units as name=unit, not "${part.trim()}".`);
    out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return out;
}

const same = (a: number[] | null, b: number[] | null, what: string): number[] | null => {
  if (a && b && !dimensionsEqual(a, b)) {
    throw new Error(`Incompatible units: cannot ${what} ${describeExponents(a)} and ${describeExponents(b)}.`);
  }
  return a && b ? a : null;
};

/** Exponents of an expression, or null when some part of it has no stated unit. */
function check(node: ExprNode, of: (name: string) => number[] | null): number[] | null {
  const none = [...DIMENSIONLESS];
  const zero = (n: ExprNode) => n.t === "num" && n.v === 0;
  const plain = (d: number[] | null, what: string) => {
    if (d && !dimensionsEqual(d, DIMENSIONLESS)) throw new Error(`${what} needs a number without units, not ${describeExponents(d)}.`);
    return d;
  };
  const power = (base: ExprNode, exponent: ExprNode): number[] | null => {
    plain(check(exponent, of), "An exponent");
    const d = check(base, of);
    if (!d || dimensionsEqual(d, DIMENSIONLESS)) return d;
    const sign = exponent.t === "unary" && exponent.op === "-" ? -1 : 1;
    const n = exponent.t === "unary" ? exponent.e : exponent;
    if (n.t !== "num") throw new Error("A quantity with units can only be raised to a number.");
    return d.map((v) => v * sign * n.v);
  };
  switch (node.t) {
    case "num":
    case "const":
      return none;
    case "var":
      return of(node.name);
    case "unary":
      return node.op === "!" ? (check(node.e, of), none) : check(node.e, of);
    case "binary": {
      if (node.op === "^") return power(node.l, node.r);
      const l = check(node.l, of), r = check(node.r, of);
      if (node.op === "&&" || node.op === "||") return none;
      if (node.op === "*" || node.op === "/") {
        return l && r ? l.map((v, i) => v + (node.op === "*" ? 1 : -1) * r[i]) : null;
      }
      // Zero fits any unit.
      const what = node.op === "+" ? "add" : node.op === "-" ? "subtract" : node.op === "%" ? "divide with remainder" : "compare";
      const both = zero(node.l) ? r : zero(node.r) ? l : same(l, r, what);
      return node.op === "+" || node.op === "-" || node.op === "%" ? both : none;
    }
    case "call": {
      if (node.name === "pow") return power(node.args[0], node.args[1]);
      const args = node.args.map((a) => check(a, of));
      if (node.name === "sqrt") return args[0] ? args[0].map((v) => v / 2) : null;
      if (["abs", "floor", "ceil", "round"].includes(node.name)) return args[0];
      if (["min", "max", "clamp"].includes(node.name)) {
        const real = args.filter((_, i) => !zero(node.args[i]));
        return real.length ? real.reduce((a, b) => same(a, b, "compare")) : none;
      }
      args.forEach((a) => plain(a, node.name));
      return none;
    }
  }
}

export interface UnitCheck {
  /** The expression to evaluate: names replaced by their SI values. */
  expr: string;
  /** "checked": every name has a unit and they agree. "unchecked": `missing` have none. */
  units: "checked" | "unchecked";
  exponents?: number[];
  missing: string[];
}

export function checkFormulaUnits(
  model: MdpaModel,
  expr: string,
  location: FieldBlockKind,
  units: Record<string, string>
): UnitCheck {
  if (mayHaveRegionalScalars(expr) && expandRegionalScalars(model, expr).expr !== expr) {
    throw new Error("Units cannot be checked in a formula with avg, int, max or min over a part.");
  }
  const fields = model.fields.filter((f) => f.kind === location);
  const vars = new Set(scopeVariables(fields, true, Object.keys(model.globals ?? {})));
  const stated = new Map<string, Unit>();
  const constants = new Map<string, { value: number; exponents: number[] }>();
  for (const [raw, text] of Object.entries(units)) {
    const name = raw.trim().toLowerCase();
    const number = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*(.*)$/.exec(text);
    if (number) {
      if (vars.has(name) || name === "pi" || name === "e") throw new Error(`"${raw}" is already a name of this mesh; give the constant another one.`);
      const unit = parseUnit(number[2] || "1");
      constants.set(name, { value: Number(number[1]) * unit.factor, exponents: unit.exponents });
    } else {
      // A vector's unit can be stated once, under the vector's own name.
      const targets = vars.has(name) ? [name] : ["x", "y", "z"].map((a) => `${name}_${a}`).filter((v) => vars.has(v));
      if (!targets.length) throw new Error(`There is no "${raw}" to give a unit to here.`);
      const unit = parseUnit(text);
      for (const target of targets) stated.set(target, unit);
    }
  }
  // What a field already records about itself; its numbers are SI.
  const recorded = new Map<string, number[]>();
  for (const f of fields) {
    if (!f.dimensions) continue;
    const base = f.variable.toLowerCase();
    for (const name of f.components === 1 ? [base] : ["x", "y", "z"].slice(0, f.components).map((a) => `${base}_${a}`)) {
      recorded.set(name, f.dimensions.exponents);
      const unit = stated.get(name);
      if (unit && !dimensionsEqual(unit.exponents, f.dimensions.exponents)) {
        throw new Error(`"${f.variable}" records ${describeExponents(f.dimensions.exponents)}, not ${describeExponents(unit.exponents)}.`);
      }
    }
  }
  const compiled = parseSizeExpr(expr, [...vars, ...constants.keys()]);
  const missing = new Set<string>();
  const exponents = check(compiled.program, (name) => {
    const found = constants.get(name)?.exponents ?? stated.get(name)?.exponents ?? recorded.get(name) ?? null;
    if (!found) missing.add(name);
    return found;
  });
  // A name is an identifier that neither follows a digit (the e of 1e5) nor calls a function.
  const rewritten = expr.replace(/(?<![0-9A-Za-z_.])[A-Za-z_][A-Za-z0-9_]*(?![A-Za-z0-9_])(?!\s*\()/g, (word) => {
    const name = word.toLowerCase();
    const constant = constants.get(name);
    if (constant) return `(${constant.value})`;
    const factor = stated.get(name)?.factor ?? 1;
    return factor === 1 ? word : `(${word}*${factor})`;
  });
  return exponents
    ? { expr: rewritten, units: "checked", exponents, missing: [] }
    : { expr: rewritten, units: "unchecked", missing: [...missing] };
}

/** The sentence the operation log and the preview both use. */
export function unitSentence(check: UnitCheck): string {
  if (check.units === "unchecked") return `Units not checked: no unit is stated for ${check.missing.join(", ")}.`;
  const label = describeExponents(check.exponents!);
  return label === "1" ? "Units checked: the result is dimensionless." : `Units checked: the result is in ${label}.`;
}
