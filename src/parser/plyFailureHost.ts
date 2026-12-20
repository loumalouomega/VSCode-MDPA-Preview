/**
 * Host-only dispatcher over `plyFailure.ts`: tensor extraction, ply-angle
 * rotation and max-stress/Tsai-Wu/reserve index loops run in the Rust/WASM core
 * when present (roadmap item 87 follow-up), with the pure TypeScript
 * implementation as oracle/fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { plyFailureKernel } from "./geomKernels";
import {
  plyFailureModel as plyFailureModelWithKernel,
  plyFailureModelTs,
  type PlyFailureKernel,
  type PlyFailureParams,
  type PlyFailureResult,
  type PlyStrength,
} from "./plyFailure";

export { plyFailureModelTs };
export type { PlyFailureKernel, PlyFailureParams, PlyFailureResult, PlyStrength };

export function plyFailureModel(
  model: MdpaModel,
  params: PlyFailureParams
): { model: MdpaModel; result: PlyFailureResult } | { problem: string } {
  const Ctor = loadMdpaWasm()?.WasmPlyFailure;
  if (!Ctor) return plyFailureModelTs(model, params);
  return wasmOrFallback(
    () =>
      plyFailureModelWithKernel(model, params, plyFailureKernel(Ctor)),
    () => plyFailureModelTs(model, params)
  );
}
