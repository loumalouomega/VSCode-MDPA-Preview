/**
 * Host-only dispatcher over `limitCheck.ts`: allowable map assembly, stress
 * tensor extraction and equivalent-stress comparison plus output buffers run in
 * the Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle/fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { limitCheckKernel } from "./geomKernels";
import {
  limitCheckModel as limitCheckModelWithKernel,
  limitCheckModelTs,
  LIMIT_CHECK_MEASURES,
  DEFAULT_SAFETY_FACTOR_CAP,
  exceedingUtilisationSeed,
  type LimitCheckKernel,
  type LimitCheckMeasure,
  type LimitCheckParams,
  type LimitCheckResult,
} from "./limitCheck";

export {
  limitCheckModelTs,
  LIMIT_CHECK_MEASURES,
  DEFAULT_SAFETY_FACTOR_CAP,
  exceedingUtilisationSeed,
};
export type {
  LimitCheckKernel,
  LimitCheckMeasure,
  LimitCheckParams,
  LimitCheckResult,
};

export function limitCheckModel(
  model: MdpaModel,
  params: LimitCheckParams
): { model: MdpaModel; result: LimitCheckResult } | { problem: string } {
  const Ctor = loadMdpaWasm()?.WasmLimitCheck;
  if (!Ctor) return limitCheckModelTs(model, params);
  return wasmOrFallback(
    () =>
      limitCheckModelWithKernel(
        model,
        params,
        limitCheckKernel(Ctor)
      ),
    () => limitCheckModelTs(model, params)
  );
}
