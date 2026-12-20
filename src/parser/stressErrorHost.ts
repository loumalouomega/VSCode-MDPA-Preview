/**
 * Host-only dispatcher over `stressError.ts`: runs the structural stress-error
 * recovery and energy-norm pass in the Rust/WASM core when present (roadmap
 * item 87 follow-up), with the pure TypeScript implementation as oracle and
 * fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { stressErrorKernel } from "./geomKernels";
import {
  estimateStressErrorModel as estimateStressErrorModelTs,
  type ElasticMaterial,
  type StressErrorParams,
  type StressErrorResult,
} from "./stressError";

export { estimateStressErrorModelTs, type ElasticMaterial, type StressErrorParams, type StressErrorResult };

export function estimateStressErrorModel(model: MdpaModel, params: StressErrorParams): StressErrorResult {
  const Ctor = loadMdpaWasm()?.WasmStressError;
  if (!Ctor) return estimateStressErrorModelTs(model, params);
  return wasmOrFallback(
    () => estimateStressErrorModelTs(model, params, stressErrorKernel(Ctor)),
    () => estimateStressErrorModelTs(model, params)
  );
}
