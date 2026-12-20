/**
 * Host-only dispatcher over `globalReduce.ts`: field value reductions and
 * derived globals run in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle/fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { globalReduceKernel } from "./geomKernels";
import {
  computeGlobal as computeGlobalWithKernel,
  computeGlobalTs,
  globalScopeValues as globalScopeValuesWithKernel,
  globalScopeValuesTs,
  globalValueCount as globalValueCountWithKernel,
  globalValueCountTs,
  reduceValues as reduceValuesWithKernel,
  reduceValuesTs,
  type GlobalReduceKernel,
  type GlobalReduction,
  type GlobalSpec,
} from "./globalReduce";

export {
  GLOBAL_REDUCTIONS,
  defaultGlobalName,
  computeGlobalTs,
  globalValueCountTs,
  globalScopeValuesTs,
  reduceValuesTs,
} from "./globalReduce";
export type { GlobalReduceKernel, GlobalReduction, GlobalSpec };

function activeKernel(): GlobalReduceKernel | null {
  const fn = loadMdpaWasm()?.reduceFieldValues;
  if (!fn) return null;
  return globalReduceKernel((rows, components, values, reduction) =>
    fn(rows, components, values, reduction)
  );
}

export function reduceValues(
  values: ArrayLike<number>,
  reduction: GlobalReduction
): number {
  const kernel = activeKernel();
  if (!kernel) return reduceValuesTs(values, reduction);
  return wasmOrFallback(
    () => reduceValuesWithKernel(values, reduction, kernel),
    () => reduceValuesTs(values, reduction)
  );
}

export function computeGlobal(model: MdpaModel, spec: GlobalSpec): number {
  const kernel = activeKernel();
  if (!kernel) return computeGlobalTs(model, spec);
  return wasmOrFallback(
    () => computeGlobalWithKernel(model, spec, kernel),
    () => computeGlobalTs(model, spec)
  );
}

export function globalValueCount(model: MdpaModel, spec: GlobalSpec): number {
  const kernel = activeKernel();
  if (!kernel) return globalValueCountTs(model, spec);
  return wasmOrFallback(
    () => globalValueCountWithKernel(model, spec, kernel),
    () => globalValueCountTs(model, spec)
  );
}

export function globalScopeValues(model: MdpaModel): Map<string, number> {
  const kernel = activeKernel();
  if (!kernel) return globalScopeValuesTs(model);
  return wasmOrFallback(
    () => globalScopeValuesWithKernel(model, kernel),
    () => globalScopeValuesTs(model)
  );
}
