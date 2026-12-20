/**
 * Host-only dispatcher over `formulaSelect.ts`: boolean formula selection over
 * coordinates, nodal fields, components and globals runs in the Rust/WASM core
 * when present (roadmap item 87 follow-up), with the pure TypeScript
 * implementation as oracle/fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { formulaCellsKernel } from "./geomKernels";
import {
  formulaCells as formulaCellsWithKernel,
  formulaCellsTs,
  type FormulaCellsKernel,
  type FormulaRule,
  type FormulaSelection,
} from "./formulaSelect";

export { formulaCellsTs };
export type { FormulaCellsKernel, FormulaRule, FormulaSelection };

export function formulaCells(
  model: MdpaModel,
  expr: string,
  rule: FormulaRule = "all"
): FormulaSelection {
  const Ctor = loadMdpaWasm()?.WasmFormulaSelect;
  if (!Ctor) return formulaCellsTs(model, expr, rule);
  return wasmOrFallback(
    () =>
      formulaCellsWithKernel(
        model,
        expr,
        rule,
        formulaCellsKernel(Ctor)
      ),
    () => formulaCellsTs(model, expr, rule)
  );
}
