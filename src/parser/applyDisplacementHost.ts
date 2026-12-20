/**
 * Host-only dispatcher over `applyDisplacement.ts`: the nodal displacement
 * application and bounds recomputation run in the Rust/WASM core when present
 * (roadmap item 87 follow-up), with the pure TypeScript implementation as
 * oracle/fallback. Validation and inverted-cell reporting stay in TypeScript.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { applyDisplacementKernel } from "./geomKernels";
import {
  applyDisplacementModel as applyDisplacementModelWithKernel,
  applyDisplacementModelTs,
  checkApplyDisplacement,
  type ApplyDisplacementKernel,
  type ApplyDisplacementParams,
  type ApplyDisplacementResult,
} from "./applyDisplacement";

export { applyDisplacementModelTs, checkApplyDisplacement };
export type {
  ApplyDisplacementKernel,
  ApplyDisplacementParams,
  ApplyDisplacementResult,
};

export function applyDisplacementModel(
  model: MdpaModel,
  params: ApplyDisplacementParams
): { model: MdpaModel; result: ApplyDisplacementResult } | { problem: string } {
  const Ctor = loadMdpaWasm()?.WasmApplyDisplacement;
  if (!Ctor) return applyDisplacementModelTs(model, params);
  return wasmOrFallback(
    () =>
      applyDisplacementModelWithKernel(
        model,
        params,
        applyDisplacementKernel(Ctor)
      ),
    () => applyDisplacementModelTs(model, params)
  );
}
