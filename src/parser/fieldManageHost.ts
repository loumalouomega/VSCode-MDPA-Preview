/**
 * Host-only dispatcher over `fieldManage.ts`: field value conditioning
 * (clamp/normalize/standardize, component or magnitude scope, NaN
 * ignore/replace/fail) runs in the Rust/WASM core when present (roadmap item
 * 87 follow-up), with the pure TypeScript implementation as oracle/fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { conditionFieldKernel } from "./geomKernels";
import {
  conditionFieldModel as conditionFieldModelWithKernel,
  conditionFieldModelTs,
  type ConditionFieldKernel,
  type ConditionFieldParams,
  type ConditionFieldResult,
} from "./fieldManage";

export { conditionFieldModelTs };
export type { ConditionFieldKernel, ConditionFieldParams, ConditionFieldResult };

export function conditionFieldModel(
  model: MdpaModel,
  params: ConditionFieldParams
): ConditionFieldResult {
  const Ctor = loadMdpaWasm()?.WasmConditionField;
  if (!Ctor) return conditionFieldModelTs(model, params);
  return wasmOrFallback(
    () => conditionFieldModelWithKernel(model, params, conditionFieldKernel(Ctor)),
    () => conditionFieldModelTs(model, params)
  );
}
